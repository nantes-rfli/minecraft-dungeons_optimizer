import { CARD_COMPARISON_EFFECTS, CARD_EFFECT_GRANTS, CARD_SINGLE_SEAT_EFFECTS } from './cardEffectSupport'
import {
  ARMOR_CARD_HEALTH_EVIDENCE, CARD_EFFECTS, CARD_EFFECT_GAME_VERSION, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, canCompareRepeatedCardEnchant, cardEquipmentIsObtainable, enchantmentCardEffect,
  fixedEquipmentCardEffects, hasPublishedCooldownConflict, isArmorCardHealthCandidate, isPublishedCooldownCandidate,
  isWeaponCardDamageReading, isWeaponUtilityCardEffect, weaponCardProfile, type WeaponCardDamage,
  type CardEffectFact, type CardEffectId,
} from '../../domain/equipmentCardEffects.ts'
import { getEquipmentCatalogEntry, type EquipmentCatalogEntry } from '../../data/equipmentCatalog'
import type { EquipmentCategory, EnchantmentTier, OwnedEnchantmentSlot } from '../types'

interface CardEquipment {
  readonly category: EquipmentCategory
  readonly equipmentId: string
}

interface OwnedCardBinding { readonly instanceId: string; readonly powerLevel: number }

interface WeaponDamageObservation {
  readonly equipmentId: string
  readonly reading: WeaponCardDamage
  readonly owned?: OwnedCardBinding
}

interface ArmorCardHealthObservation {
  readonly armorId: string
  readonly hitPoints: number
  readonly owned?: OwnedCardBinding
}

interface SeatedEnchantment {
  readonly enchantmentId: string
  readonly tier: EnchantmentTier
}

export type CardEffectCandidate = CardEquipment & (
  | { readonly kind: 'catalog' }
  | { readonly kind: 'trial'; readonly enchantment?: SeatedEnchantment; readonly enchantments?: readonly SeatedEnchantment[]; readonly gilded?: SeatedEnchantment; readonly healthObservation?: ArmorCardHealthObservation; readonly weaponDamageObservation?: WeaponDamageObservation }
  | {
    readonly kind: 'owned'
    readonly instanceId: string
    readonly powerLevel?: number
    readonly healthObservation?: ArmorCardHealthObservation
    readonly weaponDamageObservation?: WeaponDamageObservation
    readonly enchantmentSlots: readonly OwnedEnchantmentSlot<string>[]
    readonly gilded?: SeatedEnchantment
  }
)

export type CardEffectResult =
  | { readonly state: 'known'; readonly value: number; readonly facts: readonly CardEffectFact[]; readonly meetsRequirement: boolean | undefined; readonly displayedDamage?: WeaponCardDamage }
  | { readonly state: 'unknown' | 'unsupported'; readonly confirmedFacts?: readonly CardEffectFact[]; readonly reason: 'grant' | 'enchant-slots-unconfirmed' | 'no-confirmed-property' | 'health-observation-missing' | 'health-observation-mismatch' | 'health-observation-invalid' | 'damage-observation-missing' | 'damage-observation-invalid' | 'damage-observation-mismatch' | 'conflicting-source' | 'version' | 'threshold' | 'equipment' }

export function cardEnchantForEquipment(effectId: CardEffectId, equipment: EquipmentCatalogEntry, compareSlots = false): string | undefined {
  const effect = CARD_EFFECTS[effectId]
  if (!('enchantment' in effect) || 'fixedOnly' in effect || !effect.enchantment.categories.includes(equipment.category)) return
  const excludesFixed = compareSlots || isWeaponUtilityCardEffect(effectId) || (equipment.category === 'melee' && effectId === 'emerald-drop-bonus')
  if (excludesFixed && fixedEquipmentCardEffects(effectId, equipment.category, equipment.id).some(({ source }) => source === 'built-in')) return
  if ((effect.enchantment.id === 'anima-conduit' || effect.enchantment.id === 'soul-siphon') && !equipment.soulGear) return
  return effect.enchantment.id
}

function cardBindingMatches(candidate: CardEffectCandidate, binding: OwnedCardBinding | undefined): boolean {
  return candidate.kind === 'owned'
    ? Boolean(binding && binding.instanceId === candidate.instanceId && binding.powerLevel === candidate.powerLevel
      && Number.isInteger(binding.powerLevel) && binding.powerLevel >= 1)
    : binding === undefined
}

export interface CardEffectRequest {
  readonly effectId: CardEffectId
  readonly gameVersion: string
  readonly minimum?: number
  readonly maximum?: number
  readonly damageFormat?: WeaponCardDamage['format']
  readonly compareSlots?: true
}

export function evaluateCardEffect(
  candidate: CardEffectCandidate, request: CardEffectRequest,
): CardEffectResult {
  const { effectId, gameVersion, minimum, maximum } = request
  if (gameVersion !== CARD_EFFECT_GAME_VERSION) return { state: 'unsupported', reason: 'version' }
  if (!CARD_EFFECT_GRANTS.includes(effectId) || (request.compareSlots && !CARD_COMPARISON_EFFECTS.includes(effectId))) return { state: 'unknown', reason: 'grant' }
  const cooldown = effectId === PUBLISHED_ARTIFACT_COOLDOWN
  const threshold = cooldown ? maximum : minimum
  const mismatchedThreshold = cooldown ? minimum : maximum
  if (mismatchedThreshold !== undefined || (threshold !== undefined
    && (!Number.isFinite(threshold) || threshold < 0 || CARD_EFFECTS[effectId].unit === 'property'))) {
    return { state: 'unsupported', reason: 'threshold' }
  }
  const equipment = getEquipmentCatalogEntry(candidate.category, candidate.equipmentId)
  const { category, equipmentId, kind } = candidate
  const eligibleExistingArtifact = cooldown && category === 'artifact' && kind === 'owned' && isPublishedCooldownCandidate(equipmentId)
  if (!equipment || (cooldown && category !== 'artifact')
    || (!eligibleExistingArtifact && !cardEquipmentIsObtainable(category, equipmentId))) return { state: 'unsupported', reason: 'equipment' }
  const effect = CARD_EFFECTS[effectId]
  if ('weaponCategory' in effect) {
    const profile = category === effect.weaponCategory ? weaponCardProfile(category, equipmentId) : undefined
    if (!profile) return { state: 'unsupported', reason: 'equipment' }
    const observation = kind === 'catalog' ? undefined : candidate.weaponDamageObservation
    if (!observation || !request.damageFormat) return { state: 'unknown', reason: 'damage-observation-missing' }
    if (!observation.reading) return { state: 'unsupported', reason: 'damage-observation-invalid' }
    if (observation.equipmentId !== equipmentId || !cardBindingMatches(candidate, observation.owned)
      || observation.reading.format !== request.damageFormat) return { state: 'unknown', reason: 'damage-observation-mismatch' }
    const displayedDamage = observation.reading
    if (!isWeaponCardDamageReading(displayedDamage)) return { state: 'unsupported', reason: 'damage-observation-invalid' }
    const value = displayedDamage.lower
    return { state: 'known', value, displayedDamage, meetsRequirement: minimum === undefined ? undefined : value >= minimum,
      facts: [{ value, source: 'observation', evidence: [profile.evidence] }] }
  }
  if (effectId === OBSERVED_ARMOR_CARD_HEALTH) {
    if (category !== 'armor' || !isArmorCardHealthCandidate(equipmentId)) return { state: 'unsupported', reason: 'equipment' }
    const observation = kind === 'catalog' ? undefined : candidate.healthObservation
    if (!observation) return { state: 'unknown', reason: 'health-observation-missing' }
    if (observation.armorId !== equipmentId || !cardBindingMatches(candidate, observation.owned)) {
      return { state: 'unknown', reason: 'health-observation-mismatch' }
    }
    const value = observation.hitPoints
    if (!Number.isFinite(value) || value < 0) return { state: 'unsupported', reason: 'health-observation-invalid' }
    return {
      state: 'known', value, meetsRequirement: minimum === undefined ? undefined : value >= minimum,
      facts: [{ value, source: 'observation', evidence: [`${ARMOR_CARD_HEALTH_EVIDENCE}#/runtimePolicy`] }],
    }
  }
  if (cooldown && hasPublishedCooldownConflict(equipmentId)) return { state: 'unknown', reason: 'conflicting-source' }
  const facts = fixedEquipmentCardEffects(effectId, candidate.category, candidate.equipmentId)
  const strictSlots = request.compareSlots || isWeaponUtilityCardEffect(effectId) || effectId === 'ranged-soul-siphon-spawn' || effectId === 'ranged-soul-pickup-healing'
  if (strictSlots && hasUnconfirmedEnchantSlots(candidate, effectId, facts)) {
    return { state: 'unknown', reason: 'enchant-slots-unconfirmed', confirmedFacts: facts }
  }
  const applicableEnchant = cardEnchantForEquipment(effectId, equipment, request.compareSlots)
  const add = (enchantment: { readonly enchantmentId: string; readonly tier?: number }, source: 'selected' | 'gilded' | 'trial') => {
    if (enchantment.tier === undefined || enchantment.enchantmentId !== applicableEnchant) return
    const fact = enchantmentCardEffect(effectId, candidate.category, enchantment.enchantmentId, enchantment.tier, source)
    if (fact) facts.push(fact)
  }
  if (candidate.kind === 'owned') {
    for (const { selected, candidates } of candidate.enchantmentSlots) {
      if (selected && candidates.includes(selected.enchantmentId)) add(selected, 'selected')
    }
    if (candidate.gilded) add(candidate.gilded, 'gilded')
  }
  if (candidate.kind === 'trial') {
    if (candidate.enchantment) add(candidate.enchantment, 'trial')
    if (request.compareSlots) {
      for (const enchantment of candidate.enchantments ?? []) add(enchantment, 'trial')
      if (candidate.gilded) add(candidate.gilded, 'gilded')
    }
  }
  if (!facts.length) return { state: 'unknown', reason: 'no-confirmed-property' }
  const value = Math.max(...facts.map((fact) => fact.value))
  const meetsRequirement = threshold === undefined ? undefined : cooldown ? value <= threshold : value >= threshold
  return { state: 'known', value, facts, meetsRequirement }
}

function hasUnconfirmedEnchantSlots(
  candidate: CardEffectCandidate, effectId: CardEffectId, fixedFacts: readonly CardEffectFact[],
): boolean {
  if (candidate.kind === 'catalog') return false
  const effect = CARD_EFFECTS[effectId]
  if (!('enchantment' in effect)) return false
  const enchantmentId = effect.enchantment.id
  const regular = candidate.kind === 'trial' ? [candidate.enchantment, ...(candidate.enchantments ?? [])]
    : candidate.enchantmentSlots.map(({ selected }) => selected)
  const matching = [...regular, candidate.gilded].filter((entry) => entry?.enchantmentId === enchantmentId)
  return (candidate.kind === 'trial' && regular.filter(Boolean).length > 3)
    || (matching.length > 0 && fixedFacts.some(({ source }) => source === 'built-in'))
    || (matching.length > 1 && !canCompareRepeatedCardEnchant(enchantmentId))
    || matching.some((entry) => !enchantmentCardEffect(effectId, candidate.category, enchantmentId, entry?.tier ?? 0, 'selected'))
    || (candidate.kind === 'owned' && candidate.enchantmentSlots.some(({ selected, candidates }) =>
      selected?.enchantmentId === enchantmentId && !candidates.includes(enchantmentId)))
}

type CardEffectPairOrder = 'left' | 'right' | 'equal' | 'tradeoff' | 'unresolved'
type ComparableCardResult = Extract<CardEffectResult, { readonly state: 'known' }>

function compareObservedRanges(left: WeaponCardDamage, right: WeaponCardDamage): readonly number[] | undefined {
  if (left.format !== 'range' || right.format !== 'range') return
  if (left.lower === right.lower && left.upper === right.upper) return [0]
  if (left.lower > right.upper) return [1]
  if (right.lower > left.upper) return [-1]
}

function compareDeclaredFacts(left: ComparableCardResult, right: ComparableCardResult): readonly number[] | undefined {
  const sortedFacts = (result: ComparableCardResult) => result.facts
    .map(({ source, value }) => ({ source: source === 'trial' ? 'selected' : source, value }))
    .sort((a, b) => a.source.localeCompare(b.source) || a.value - b.value)
  const a = sortedFacts(left)
  const b = sortedFacts(right)
  if (a.length !== b.length || a.some((fact, index) => fact.source !== b[index]?.source)) return
  return a.map((fact, index) => Math.sign(fact.value - b[index]!.value))
}

export function compareCardEffectPair(
  left: CardEffectCandidate, right: CardEffectCandidate, requests: readonly CardEffectRequest[],
): CardEffectPairOrder {
  if (left.category !== right.category || requests.length === 0 || requests.length > 3
    || new Set(requests.map(({ effectId }) => effectId)).size !== requests.length
    || requests.some(({ effectId }) => !CARD_COMPARISON_EFFECTS.includes(effectId))) return 'unresolved'

  if (left.category === 'ranged') {
    const mode = weaponCardProfile('ranged', left.equipmentId)?.firingMode
    if (!mode || mode !== weaponCardProfile('ranged', right.equipmentId)?.firingMode) return 'unresolved'
  }
  const signs: number[] = []
  for (const request of requests) {
    const a = evaluateCardEffect(left, { ...request, compareSlots: true })
    const b = evaluateCardEffect(right, { ...request, compareSlots: true })
    if (a.state !== 'known' || b.state !== 'known') return 'unresolved'
    const oneEnchantmentEach = CARD_SINGLE_SEAT_EFFECTS.includes(request.effectId)
      && a.facts.length === 1 && a.facts[0]?.tier !== undefined && b.facts.length === 1 && b.facts[0]?.tier !== undefined
    if (oneEnchantmentEach) {
      signs.push(Math.sign(a.value - b.value))
      continue
    }
    if (requests.length === 1 && (a.facts.length < 2 || b.facts.length < 2)) return 'unresolved'
    const comparison = a.displayedDamage?.format === 'range' && b.displayedDamage?.format === 'range'
      ? compareObservedRanges(a.displayedDamage, b.displayedDamage)
      : compareDeclaredFacts(a, b)
    if (!comparison) return 'unresolved'
    signs.push(...comparison)
  }

  const better = signs.some((sign) => sign > 0)
  const worse = signs.some((sign) => sign < 0)
  return better ? (worse ? 'tradeoff' : 'left') : (worse ? 'right' : 'equal')
}
