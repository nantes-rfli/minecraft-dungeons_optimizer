import { INVENTORY_PURPOSE_EFFECTS, OWNED_CARD_DIFFERENCE_EFFECTS } from './inventoryPurposeSupport'
import { CARD_COMPARISON_EFFECTS, CARD_EFFECT_GRANTS } from './cardEffectSupport'
import { cardEnchantForEquipment, compareCardEffectPair, evaluateCardEffect, type CardEffectCandidate, type CardEffectRequest, type CardEffectResult } from './cardEffects'
import {
  CARD_EFFECT_GAME_VERSION, CARD_EFFECT_IDS, CARD_EFFECTS, MELEE_CARD_DAMAGE, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, RANGED_CARD_DAMAGE,
  canCompareRepeatedCardEnchant, enchantmentCardEffect, fixedEquipmentCardEffects, weaponCardProfile, type CardEffectId, type CardEffectPurpose,
} from '../../domain/equipmentCardEffects'
import { getEquipmentCatalogEntry } from '../../data/equipmentCatalog'
import { resolveEnchantment } from '../../data/enchantmentCatalog'
import type { EquipmentCategory } from '../types'

export type InventoryCardCandidate = Extract<CardEffectCandidate, { kind: 'owned' }> & {
  readonly unrecordedEnchantments?: boolean
}
type TrialCardCandidate = Extract<CardEffectCandidate, { kind: 'trial' }>
type KnownCardResult = Extract<CardEffectResult, { state: 'known' }>
type Order = ReturnType<typeof compareCardEffectPair>

interface CardReading {
  readonly effectId: CardEffectId
  readonly result: CardEffectResult
}

interface ItemPurpose {
  readonly readings: readonly CardReading[]
  readonly known: readonly CardEffectId[]
  readonly comparisonKey?: string
  readonly requests: readonly CardEffectRequest[]
}

export interface InventoryPurposeComparison {
  readonly checked: number
  readonly comparable: number
  readonly tradeoffs: number
  readonly betterThan?: string
  readonly dominatedBy?: string
}

export interface InventoryPurposeItem extends ItemPurpose {
  readonly item: InventoryCardCandidate
  readonly comparison: InventoryPurposeComparison
}

interface OwnedCardDifference {
  readonly leftId: string
  readonly rightId: string
  readonly effectId: (typeof OWNED_CARD_DIFFERENCE_EFFECTS)[number]
  readonly left: KnownCardResult
  readonly right: KnownCardResult
  readonly higher?: 'left' | 'right'
  readonly difference?: number
}

export interface InventoryPurposeResult {
  readonly cardDifferences?: { readonly count: number; readonly examples: readonly OwnedCardDifference[] }
  readonly items: readonly InventoryPurposeItem[]
  readonly totalPairs: number
  readonly checkedPairs: number
  readonly comparablePairs: number
  readonly trial?: ItemPurpose & {
    readonly comparison: InventoryPurposeComparison
    readonly improvesFrontier?: string
    readonly comparisonWithheld: boolean
  }
}

const MAX_PAIRS_PER_PURPOSE = 12_000
const CARD_DIFFERENCE_FIRING_MODES = new Set(['chargeable', 'single-shot', 'rapid-fire', 'burst', 'wind-up'])

function appliesToCategory(id: CardEffectId, category: EquipmentCategory): boolean {
  if (id === PUBLISHED_ARTIFACT_COOLDOWN) return category === 'artifact'
  if (id === OBSERVED_ARMOR_CARD_HEALTH) return category === 'armor'
  if (id === 'flat-soul-gathering') return category !== 'artifact'
  const effect = CARD_EFFECTS[id]
  if ('weaponCategory' in effect) return category === effect.weaponCategory
  if ('armor' in effect) return category === 'armor'
  return 'enchantment' in effect && effect.enchantment.categories.includes(category)
}

function evaluatePurpose(
  item: InventoryCardCandidate | TrialCardCandidate, effects: readonly CardEffectId[],
): ItemPurpose {
  const readings: CardReading[] = []
  const requests: CardEffectRequest[] = []
  const known: CardEffectId[] = []
  for (const effectId of effects) {
    if (!appliesToCategory(effectId, item.category)) continue
    const effect = CARD_EFFECTS[effectId]
    const request: CardEffectRequest = { effectId, gameVersion: CARD_EFFECT_GAME_VERSION,
      damageFormat: effectId === MELEE_CARD_DAMAGE || effectId === RANGED_CARD_DAMAGE
        ? item.weaponDamageObservation?.reading.format : undefined }
    let result = evaluateCardEffect(item, { ...request, compareSlots: CARD_COMPARISON_EFFECTS.includes(effectId) || undefined })
    if (item.kind === 'owned' && 'enchantment' in effect && !('fixedOnly' in effect)
      && (item.unrecordedEnchantments || item.enchantmentSlots.some(({ candidates, selected }) =>
        !selected && candidates.includes(effect.enchantment.id)))
      && (result.state === 'known' || (result.state === 'unknown' && result.reason === 'no-confirmed-property'))) {
      result = { state: 'unknown', reason: 'enchant-slots-unconfirmed', confirmedFacts: result.state === 'known' ? result.facts : undefined }
    }
    readings.push({ effectId, result })
    if (result.state === 'known') {
      known.push(effectId)
      requests.push(request)
    }
  }

  const mode = item.category === 'ranged' ? weaponCardProfile('ranged', item.equipmentId)?.firingMode : undefined
  // Keep every known axis, including ones with no grant for pair comparison.
  // Profiles with different known axes never eliminate each other.
  const blocksComparison = readings.some(({ result }) => result.state !== 'known'
    && (result.reason === 'enchant-slots-unconfirmed'
      || result.reason === 'damage-observation-invalid' || result.reason === 'damage-observation-mismatch'
      || result.reason === 'health-observation-invalid' || result.reason === 'health-observation-mismatch'))
  const comparisonKey = known.length && !blocksComparison && (item.category !== 'ranged' || mode)
    ? JSON.stringify([item.category, mode, requests.map(({ effectId, damageFormat }) => [effectId, damageFormat])])
    : undefined
  return { readings, requests, known, comparisonKey }
}

function comparePurpose(left: CardEffectCandidate, right: CardEffectCandidate, profile: ItemPurpose): Order {
  if (profile.known.includes(PUBLISHED_ARTIFACT_COOLDOWN)) return 'unresolved'
  const requests = profile.requests
  if (requests.length < 4) return compareCardEffectPair(left, right, requests)

  // Compare overlapping pairs when the profile has more than three axes.
  // An unresolved axis in any pair makes the whole comparison unresolved.
  let better = false
  let worse = false
  for (let index = 1; index < requests.length; index++) {
    const order = compareCardEffectPair(left, right, [requests[index - 1]!, requests[index]!])
    if (order === 'unresolved') return order
    better ||= order === 'left' || order === 'tradeoff'
    worse ||= order === 'right' || order === 'tradeoff'
  }
  return better ? (worse ? 'tradeoff' : 'left') : (worse ? 'right' : 'equal')
}

interface MutableComparison {
  checked: number
  comparable: number
  tradeoffs: number
  betterThan?: string
  dominatedBy?: string
}

function recordOrder(comparison: MutableComparison, order: Order, otherId: string) {
  comparison.checked++
  if (order === 'unresolved') return
  comparison.comparable++
  if (order === 'tradeoff') comparison.tradeoffs++
  if (order === 'left') comparison.betterThan ??= otherId
  if (order === 'right') comparison.dominatedBy ??= otherId
}

const emptyComparison = (): MutableComparison => ({ checked: 0, comparable: 0, tradeoffs: 0 })

function reverseOrder(order: Order): Order {
  return order === 'left' ? 'right' : order === 'right' ? 'left' : order
}

function trialSeatsConfirmed(trial: TrialCardCandidate, grantedEffects: readonly CardEffectId[]): boolean {
  const equipment = getEquipmentCatalogEntry(trial.category, trial.equipmentId)
  if (!equipment) return false

  const ordinary = [...(trial.enchantment ? [trial.enchantment] : []), ...(trial.enchantments ?? [])]
  if (ordinary.length > 3) return false
  const seats = [
    ...ordinary.map((seat) => ({ ...seat, source: 'trial' as const })),
    ...(trial.gilded ? [{ ...trial.gilded, source: 'gilded' as const }] : []),
  ]
  const used = new Set<string>()
  return seats.every(({ enchantmentId, tier, source }) => {
    if (used.has(enchantmentId) && !canCompareRepeatedCardEnchant(enchantmentId)) return false
    used.add(enchantmentId)
    const availability = resolveEnchantment(enchantmentId)?.availability
    const eligible = source === 'gilded' ? availability?.gilded : availability?.normalSlot
    return Boolean(eligible && grantedEffects.some((id) => cardEnchantForEquipment(id, equipment, true) === enchantmentId
      && enchantmentCardEffect(id, trial.category, enchantmentId, tier, source)))
  })
}

function hasValidRecordedSeats(item: InventoryCardCandidate, applicableEffects: readonly CardEffectId[]): boolean {
  const { category, equipmentId, enchantmentSlots } = item
  if (item.unrecordedEnchantments || enchantmentSlots.length > 3 || category === 'artifact') return false
  const equipment = getEquipmentCatalogEntry(category, equipmentId)
  if (!equipment) return false

  const relevant = new Set(applicableEffects.flatMap((id) => {
    const effect = CARD_EFFECTS[id]
    return 'enchantment' in effect ? [effect.enchantment.id] : []
  }))
  const used = new Set<string>()
  const validSeat = (seat: NonNullable<InventoryCardCandidate['gilded']>, location: 'gilded' | 'normalSlot') => {
    const definition = resolveEnchantment(seat.enchantmentId)
    if (!definition?.availability[location] || !definition.applicableCategories.includes(category)
      || definition.soulGearOnly && !equipment.soulGear || ![1, 2, 3].includes(seat.tier)) return false
    const { id } = definition
    // Legacy card evaluation reads literal IDs. Do not let an alias hide a second axis.
    if (relevant.has(id) && id !== seat.enchantmentId || used.has(id) && !canCompareRepeatedCardEnchant(id)) return false
    if (equipment.builtInEnchantments.some(({ enchantmentId }) => resolveEnchantment(enchantmentId)?.id === id)
      || CARD_EFFECT_IDS.some((effectId) => {
        const effect = CARD_EFFECTS[effectId]
        return 'enchantment' in effect && effect.enchantment.id === id
          && fixedEquipmentCardEffects(effectId, category, equipmentId).some(({ source }) => source === 'built-in')
      })) return false
    used.add(id)
    return true
  }

  for (const { selected, candidates } of enchantmentSlots) {
    if (selected) {
      if (!candidates.includes(selected.enchantmentId) || !validSeat(selected, 'normalSlot')) return false
    } else if (candidates.some((id) => relevant.has(resolveEnchantment(id)?.id ?? id))) {
      return false
    }
  }
  return !item.gilded || validSeat(item.gilded, 'gilded')
}

type OwnedCardAxis = { readonly effectId: OwnedCardDifference['effectId']; readonly reading: KnownCardResult }

function ownedCardAxis(entry: InventoryPurposeItem, activeEffects: readonly CardEffectId[]): OwnedCardAxis | undefined {
  const { item, known } = entry
  if (item.kind !== 'owned' || !item.instanceId.trim() || !entry.comparisonKey || known.length !== 1) return
  const effectId = OWNED_CARD_DIFFERENCE_EFFECTS.find((id) => id === known[0])
  if (!effectId) return
  if (item.category === 'ranged') {
    const mode = weaponCardProfile(item.category, item.equipmentId)?.firingMode
    if (!mode || !CARD_DIFFERENCE_FIRING_MODES.has(mode)) return
  }
  const applicableEffects = CARD_EFFECT_IDS.filter((id) =>
    CARD_EFFECTS[id].purpose === CARD_EFFECTS[effectId].purpose && appliesToCategory(id, item.category))
  // Withdrawing an axis must not expose a previously multi-effect pair.
  if (!applicableEffects.every((id) => activeEffects.includes(id) && INVENTORY_PURPOSE_EFFECTS.includes(id) && CARD_COMPARISON_EFFECTS.includes(id))
    || !hasValidRecordedSeats(item, applicableEffects)) return
  const reading = entry.readings.find((reading) => reading.effectId === effectId)?.result
  if (reading?.state === 'known' && reading.facts.length === 1 && reading.facts[0]?.source === 'observation') {
    return { effectId, reading }
  }
}

function compareOwnedCardReadings(
  a: InventoryCardCandidate, b: InventoryCardCandidate, aAxis: OwnedCardAxis | undefined, bAxis: OwnedCardAxis | undefined,
): OwnedCardDifference | undefined {
  if (!aAxis || !bAxis || a.category !== b.category || a.equipmentId !== b.equipmentId || aAxis.effectId !== bAxis.effectId) return
  const { effectId, reading: left } = aAxis
  const { reading: right } = bAxis
  if (left.displayedDamage?.format !== right.displayedDamage?.format) return
  const leftUpper = left.displayedDamage?.format === 'range' ? left.displayedDamage.upper : left.value
  const rightUpper = right.displayedDamage?.format === 'range' ? right.displayedDamage.upper : right.value
  const result = { leftId: a.instanceId, rightId: b.instanceId, effectId, left, right }
  if (left.value === right.value && leftUpper === rightUpper) return result
  if (left.value > rightUpper) return { ...result, higher: 'left', difference: left.value - rightUpper }
  if (right.value > leftUpper) return { ...result, higher: 'right', difference: right.value - leftUpper }
}

export function evaluateInventoryPurpose(
  inventory: readonly InventoryCardCandidate[], purpose: CardEffectPurpose,
  grantedEffects: readonly CardEffectId[], trial?: TrialCardCandidate, comparisonBudget = MAX_PAIRS_PER_PURPOSE, includeCardDifferences = false,
): InventoryPurposeResult {
  const activeEffects = CARD_EFFECT_GRANTS.filter((effectId) => grantedEffects.includes(effectId))
  const effects = activeEffects.filter((effectId) => CARD_EFFECTS[effectId].purpose === purpose)
  const items = inventory.map((item) => ({ item, ...evaluatePurpose(item, effects), comparison: emptyComparison() }))
  const groups = new Map<string, typeof items>()
  for (const entry of items) {
    if (!entry.comparisonKey) continue
    const group = groups.get(entry.comparisonKey)
    if (group) group.push(entry)
    else groups.set(entry.comparisonKey, [entry])
  }

  const cardDifferences = includeCardDifferences && OWNED_CARD_DIFFERENCE_EFFECTS.some((id) => effects.includes(id))
    ? { count: 0, examples: [] as OwnedCardDifference[] }
    : undefined
  const seenIds = new Set<string>()
  const duplicateIds = new Set<string>()
  if (cardDifferences) for (const { instanceId } of inventory) {
    if (seenIds.has(instanceId)) duplicateIds.add(instanceId)
    seenIds.add(instanceId)
  }

  const cardAxes = new Map<InventoryPurposeItem, OwnedCardAxis>()
  if (cardDifferences) for (const entry of items) {
    if (duplicateIds.has(entry.item.instanceId)) continue
    const axis = ownedCardAxis(entry, activeEffects)
    if (axis) cardAxes.set(entry, axis)
  }

  let totalPairs = 0
  let checkedPairs = 0
  let comparablePairs = 0
  for (const group of groups.values()) {
    totalPairs += group.length * (group.length - 1) / 2
    for (let index = 0; index < group.length && checkedPairs < comparisonBudget; index++) {
      const left = group[index]!
      for (let other = index + 1; other < group.length && checkedPairs < comparisonBudget; other++) {
        const right = group[other]!
        const order = comparePurpose(left.item, right.item, left)
        recordOrder(left.comparison, order, right.item.instanceId)
        recordOrder(right.comparison, reverseOrder(order), left.item.instanceId)
        checkedPairs++
        if (order !== 'unresolved') comparablePairs++
        else if (cardDifferences) {
          const difference = compareOwnedCardReadings(left.item, right.item, cardAxes.get(left), cardAxes.get(right))
          if (difference) {
            cardDifferences.count++
            if (cardDifferences.examples.length < 20) cardDifferences.examples.push(difference)
          }
        }
      }
    }
  }

  const ownedResult = { items, totalPairs, checkedPairs, comparablePairs, ...(cardDifferences ? { cardDifferences } : {}) }
  if (!trial) return ownedResult
  const profile = evaluatePurpose(trial, effects)
  const comparison = emptyComparison()
  let improvesFrontier: string | undefined
  const comparisonWithheld = !trialSeatsConfirmed(trial, activeEffects)
  const peers = !comparisonWithheld && profile.comparisonKey ? groups.get(profile.comparisonKey) ?? [] : []
  for (const peer of peers) {
    const order = comparePurpose(trial, peer.item, profile)
    recordOrder(comparison, order, peer.item.instanceId)
    if (order === 'left' && !peer.comparison.dominatedBy) improvesFrontier ??= peer.item.instanceId
  }
  // A positive pair is still a witness. A frontier improvement needs the
  // owned search to finish and no observed owned card to dominate the trial.
  if (checkedPairs < totalPairs || comparison.dominatedBy) improvesFrontier = undefined
  return { ...ownedResult, trial: { ...profile, comparison, comparisonWithheld, improvesFrontier } }
}

export function knownPurposeFacts(readings: readonly CardReading[]) {
  return readings.flatMap<{ effectId: CardEffectId; fact: KnownCardResult['facts'][number]; displayedDamage: KnownCardResult['displayedDamage'] }>(({ effectId, result }) => {
    const knownResult: KnownCardResult | undefined = result.state === 'known' ? result : undefined
    return (knownResult?.facts ?? (result.state === 'unknown' ? result.confirmedFacts : undefined) ?? [])
      .map((fact) => ({ effectId, fact, displayedDamage: knownResult?.displayedDamage }))
  })
}

export function observedPurposeEffect(category: EquipmentCategory): CardEffectId | undefined {
  if (category === 'armor') return OBSERVED_ARMOR_CARD_HEALTH
  if (category === 'melee') return MELEE_CARD_DAMAGE
  if (category === 'ranged') return RANGED_CARD_DAMAGE
}
