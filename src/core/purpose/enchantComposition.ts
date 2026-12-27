import { resolveEnchantment } from '../../data/enchantmentCatalog'
import { fixedEquipmentCardEffects } from '../../domain/equipmentCardEffects'
import {
  advanceNativeEnchant as advance, aggregateNativeEnchantments as aggregate, enumerateNativeEnchantments as enumerate,
  NATIVE_SELECTABLE_ENCHANTMENTS,
} from '../../domain/enchantComposition'
import type { InventoryGridItem } from '../../inventory/gridPresentation'
import type { EnchantmentTier } from '../types'
import type { InventoryCardCandidate } from './inventoryPurpose'
import { canonicalLoadoutSeats, duplicateLoadoutIds, loadoutEquipmentIssue, REQUIRED_SLOTS } from './purposeLoadouts'
import { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport.ts'

export { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport.ts'

export type EnchantTarget = keyof typeof NATIVE_SELECTABLE_ENCHANTMENTS
export const MAX_ENCHANT_POINT_BALANCE = 1_000
const grantUnavailable = { status: 'unknown', reason: 'grant-unavailable' } as const

export function enumerateNativeEnchantments(input: unknown) {
  return ENCHANT_COMPOSITION_GRANTS.enumeration ? enumerate(input) : grantUnavailable
}

export function aggregateNativeEnchantments(input: unknown) {
  return ENCHANT_COMPOSITION_GRANTS.aggregation ? aggregate(input) : grantUnavailable
}

export function advanceNativeEnchant(input: unknown) {
  return ENCHANT_COMPOSITION_GRANTS.selection ? advance(input) : grantUnavailable
}

const fixedCardEffect = {
  sharpness: 'sharpness-melee-damage-bonus', looting: 'looting-consumable-drop-bonus',
  prospector: 'emerald-drop-bonus', 'critical-hit': 'critical-hit-trigger-chance',
} as const

type Change = { readonly slot: number; readonly from: number; readonly to: number }
export interface EnchantUpgradeChange extends Change { readonly enchantmentId: EnchantTarget; readonly points: number }
export interface EnchantUpgradeVariant {
  readonly slots: InventoryCardCandidate['enchantmentSlots']
  readonly points: number
  readonly changes: readonly EnchantUpgradeChange[]
}
export interface EnchantPlan {
  readonly points: number
  readonly level: number
  readonly changes: readonly Change[]
}
export interface EnchantItemPlans {
  readonly item: InventoryGridItem
  readonly baseline: number
  readonly best: EnchantPlan
  readonly plans: readonly EnchantPlan[]
  readonly meetsGoal: boolean
  readonly companions: readonly InventoryGridItem[]
  readonly companionCombinations: bigint
}
export type EnchantHoldReason = 'identity' | 'seats' | 'gold' | 'confirmation' | 'positions' | 'projection'
interface Held { readonly item: InventoryGridItem; readonly reason: EnchantHoldReason }
interface EnchantSearch {
  readonly status: 'evaluated'
  readonly rows: readonly EnchantItemPlans[]
  readonly held: readonly Held[]
  readonly unavailable: readonly (typeof REQUIRED_SLOTS)[number][]
  readonly targetItems: number
  readonly legalCount: bigint
  readonly affordablePlans: number
  readonly satisfyingPlans: number
  readonly satisfyingLoadouts: bigint
}

type Variant = EnchantUpgradeVariant & { readonly positions: readonly (readonly [number, number, number])[] }

const toTier = (level: number): EnchantmentTier | undefined => level === 1 || level === 2 || level === 3 ? level : undefined
const nativeId = (id: EnchantTarget) => NATIVE_SELECTABLE_ENCHANTMENTS[id]

export function enchantTargetApplies(item: InventoryGridItem, target: EnchantTarget) {
  return item.category !== 'artifact' && resolveEnchantment(target)?.applicableCategories.includes(item.category) === true
}

/** Attest only the exact normal candidates/Tiers and gold state presented for this saved item. */
export function enchantItemConfirmation(item: InventoryGridItem, target: EnchantTarget) {
  return JSON.stringify([target, item.category, item.catalogId, item.gilded, item.gildedEnchantment, item.enchantmentSlots, item.researchEnchantmentIds])
}

function asLoadoutItem(item: InventoryGridItem): InventoryCardCandidate {
  return canonicalLoadoutSeats({
    kind: 'owned', instanceId: item.instanceId, category: item.category, equipmentId: item.catalogId,
    powerLevel: item.powerLevel, enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment,
    unrecordedEnchantments: (item.gilded && !item.gildedEnchantment) || (!item.enchantmentSlots.length && item.researchEnchantmentIds.length > 0),
  })
}

export function hasCompleteEnchantPositions(item: InventoryGridItem) {
  return item.enchantmentSlots.length === 3 && item.enchantmentSlots.every(({ candidates, selected }) => {
    const choices = candidates.map(resolveEnchantment)
    return choices.length === 3 && new Set(choices.map((choice) => choice?.id)).size === 3
      && choices.every((choice) => item.category !== 'artifact' && choice?.availability.normalSlot
        && choice.applicableCategories.includes(item.category) && (!choice.soulGearOnly || item.catalog.soulGear))
      && (!selected || (toTier(selected.tier) !== undefined
        && choices.some((choice) => choice?.id === resolveEnchantment(selected.enchantmentId)?.id)))
  })
}

export function targetPermanentLevels(item: InventoryGridItem, target: EnchantTarget) {
  const catalog = item.catalog.builtInEnchantments
    .filter(({ enchantmentId }) => resolveEnchantment(enchantmentId)?.id === target)
    .map(({ tier }) => tier)
  // Some fixed enchantments (including native Prospector I) are covered by the
  // owned card evidence rather than the equipment catalog's fixed effect list.
  const card = fixedEquipmentCardEffects(fixedCardEffect[target], item.category, item.catalogId)
    .filter(({ source }) => source === 'built-in').map(({ tier }) => tier)
  if (catalog.length && card.length && (catalog.length !== card.length || catalog.some((tier, i) => tier !== card[i]))) return
  const levels = catalog.length ? catalog : card
  if (levels.some((level) => level === undefined || toTier(level) === undefined)) return
  return levels as EnchantmentTier[]
}

function targetLevel(variant: Variant, target: EnchantTarget, permanent: readonly EnchantmentTier[], gold: EnchantmentTier | undefined) {
  // Only records of the requested ID can affect its normal-context aggregation.
  // Invested points and gold source are immaterial to Level and are never read
  // from this projection as properties of the owned item.
  const id = nativeId(target)
  const generated = variant.slots.flatMap(({ selected }) => selected?.enchantmentId === target ? [[id, selected.tier, 0, 0]] : [])
  const records = enumerateNativeEnchantments({
    generated, permanent: permanent.map((tier) => [id, tier, 0, 0, 0]),
    gilded: gold !== undefined, gold: gold === undefined ? undefined : [id, gold, 0, 0],
  })
  if (records.status !== 'known') return
  const active = aggregateNativeEnchantments({
    incoming: records.value.rows.map(([enchantId, level, source]) => [enchantId, level, source]),
    instance: 1, existing: [],
  })
  if (active.status !== 'known' || active.value.objects.length > 1) return
  return active.value.objects[0]?.[1] ?? 0
}

function itemVariants(item: InventoryCardCandidate, targets: ReadonlySet<EnchantTarget>, balance: number): Variant[] {
  const advanceable = (id: string): id is EnchantTarget => targets.has(id as EnchantTarget)
  // Unrelated positions participate in sibling locks only. A scratch investment
  // selects the incremental branch, exposing the additional point cost without
  // inferring prior investments for any individual item.
  const positions = item.enchantmentSlots.flatMap(({ candidates, selected }) => candidates.map((candidate) =>
    [advanceable(candidate) ? nativeId(candidate) : NATIVE_SELECTABLE_ENCHANTMENTS.sharpness,
      selected?.enchantmentId === candidate ? selected.tier : 0, 1] as const))
  let variants: Variant[] = [{ positions, slots: item.enchantmentSlots, points: 0, changes: [] }]
  for (const [slot, { candidates }] of item.enchantmentSlots.entries()) {
    const choices = candidates.flatMap((candidate, index) => advanceable(candidate) ? [{ candidate, position: slot * 3 + index }] : [])
    if (!choices.length) continue
    variants = variants.flatMap((start) => {
      const next = [start]
      for (const { candidate, position } of choices) {
        const from = start.positions[position]![1]
        let previous = start
        for (let i = from; i < 3; i++) {
          const advanced = advanceNativeEnchant({
            position, positions: previous.positions, balance, spent: previous.points, gilded: item.gilded ? 1 : 0, owner: true,
          })
          if (advanced.status !== 'known' || !advanced.value.canEnchant) break
          const [, level, , invested] = advanced.value.rows[position]!
          const tier = toTier(level)!
          const points = previous.points + invested - previous.positions[position]![2]
          const updated: Variant = {
            positions: advanced.value.rows.map(([enchantId, tier, , invested]) => [enchantId, tier, invested] as const),
            slots: start.slots.map((row, index) => slot === index ? { ...row, selected: { enchantmentId: candidate, tier } } : row),
            points, changes: [...start.changes, { slot: slot + 1, from, to: level, enchantmentId: candidate, points: points - start.points }],
          }
          next.push(updated)
          previous = updated
        }
      }
      return next
    })
  }
  return variants
}

/** Legality and exact position transitions for a caller-attested, current card. */
export function enumerateEnchantUpgrades(item: InventoryGridItem, targets: ReadonlySet<EnchantTarget>, balance: number): readonly EnchantUpgradeVariant[] | undefined {
  if (!ENCHANT_COMPOSITION_GRANTS.selection || !Number.isInteger(balance) || balance < 0 || balance > MAX_ENCHANT_POINT_BALANCE
    || [...targets].some((target) => !Object.hasOwn(NATIVE_SELECTABLE_ENCHANTMENTS, target))
    || !hasCompleteEnchantPositions(item) || item.gilded && !item.gildedEnchantment) return
  const owned = asLoadoutItem(item)
  if (loadoutEquipmentIssue(owned)) return
  return itemVariants(owned, targets, balance).filter(({ slots }) => !loadoutEquipmentIssue({ ...owned, enchantmentSlots: slots }))
}

export function searchEnchantComposition(inventory: readonly InventoryGridItem[], options: {
  readonly target: EnchantTarget
  readonly balance?: number
  readonly minimumLevel?: number
  readonly confirmed: boolean
  readonly confirmedItems: ReadonlyMap<string, string>
}): EnchantSearch | { readonly status: 'unknown' | 'unsupported'; readonly reason: 'grant' | 'conditions' | 'range' } {
  if (Object.values(ENCHANT_COMPOSITION_GRANTS).some((claim) => claim === undefined)) return { status: 'unknown', reason: 'grant' }
  const { target, balance, minimumLevel, confirmed, confirmedItems } = options
  if (!confirmed || balance === undefined || minimumLevel === undefined) return { status: 'unknown', reason: 'conditions' }
  if (!Object.hasOwn(NATIVE_SELECTABLE_ENCHANTMENTS, target) || !Number.isInteger(balance) || balance < 0 || balance > MAX_ENCHANT_POINT_BALANCE
    || !Number.isInteger(minimumLevel) || minimumLevel < 1 || minimumLevel > 12) return { status: 'unsupported', reason: 'range' }

  const duplicateIds = duplicateLoadoutIds(inventory)
  const entries = inventory.map((item) => {
    const owned = asLoadoutItem(item)
    const issue = duplicateIds.has(item.instanceId) ? 'identity' as const : loadoutEquipmentIssue(owned)
    return { item, owned, issue }
  })
  const legal = entries.filter(({ issue }) => issue === undefined)
  const groups = REQUIRED_SLOTS.map((category) => legal.filter(({ item }) => item.category === category).map(({ item }) => item))
  const legalCount = groups.reduce((count, group) => count * BigInt(group.length), 1n)
  const targets = entries.filter(({ item }) => enchantTargetApplies(item, target))
  const rows: EnchantItemPlans[] = []
  const held: Held[] = []
  const qualifyingBaselines = new Set<string>()
  let upgradedLoadouts = 0n
  let satisfyingPlans = 0
  let affordablePlans = 0

  for (const { item, owned, issue } of targets) {
    const permanent = targetPermanentLevels(item, target)
    let hold: EnchantHoldReason | undefined = issue
    if (item.gilded && !item.gildedEnchantment && issue !== 'identity') hold = 'gold'
    if (!hold && permanent === undefined) hold = 'projection'
    if (!hold && !hasCompleteEnchantPositions(item)) hold = 'positions'
    if (!hold && confirmedItems.get(item.instanceId) !== enchantItemConfirmation(item, target)) hold = 'confirmation'
    if (hold || permanent === undefined) {
      held.push({ item, reason: hold ?? 'projection' })
      continue
    }
    const gold = owned.gilded?.enchantmentId === target ? owned.gilded.tier : undefined
    const variants = itemVariants(owned, new Set([target]), balance)
      .filter(({ slots }) => !loadoutEquipmentIssue({ ...owned, enchantmentSlots: slots }))
      .map((variant) => ({ points: variant.points, changes: variant.changes.map(({ slot, from, to }) => ({ slot, from, to })), level: targetLevel(variant, target, permanent, gold) }))
    if (variants.length === 0 || variants.some(({ level }) => level === undefined)) {
      held.push({ item, reason: 'projection' })
      continue
    }
    const plans = variants as EnchantPlan[]
    const baseline = plans[0]!.level
    const reaching = plans.filter(({ level }) => level >= minimumLevel)
    const otherGroups = groups.filter((_, index) => REQUIRED_SLOTS[index] !== item.category)
    const companions = otherGroups.flatMap((group) => group.slice(0, 1))
    const companionCombinations = otherGroups.reduce((count, group) => count * BigInt(group.length), 1n)
    const chosen = reaching.length ? [...reaching].sort((a, b) => a.points - b.points || b.level - a.level)
      : [...plans].sort((a, b) => b.level - a.level || a.points - b.points)
    affordablePlans += plans.length
    satisfyingPlans += reaching.length
    if (baseline >= minimumLevel) qualifyingBaselines.add(item.instanceId)
    upgradedLoadouts += BigInt(reaching.filter(({ changes }) => changes.length > 0).length) * companionCombinations
    rows.push({ item, baseline, best: chosen[0]!, plans, meetsGoal: reaching.length > 0, companions, companionCombinations })
  }

  // A zero-point plan can qualify through multiple members of the same
  // loadout. Count the union by subtracting builds with no baseline qualifier.
  const withNoQualifyingBaseline = groups.reduce((count, group) =>
    count * BigInt(group.filter(({ instanceId }) => !qualifyingBaselines.has(instanceId)).length), 1n)
  const satisfyingLoadouts = upgradedLoadouts + legalCount - withNoQualifyingBaseline
  return {
    status: 'evaluated', legalCount, targetItems: targets.length, affordablePlans, satisfyingPlans, satisfyingLoadouts, held,
    unavailable: REQUIRED_SLOTS.filter((_, index) => groups[index]!.length === 0),
    rows: rows.sort((a, b) => Number(b.meetsGoal && b.companionCombinations > 0n) - Number(a.meetsGoal && a.companionCombinations > 0n)
      || Number(b.meetsGoal) - Number(a.meetsGoal)
      || (a.meetsGoal && b.meetsGoal ? a.best.points - b.best.points : b.best.level - a.best.level)),
  }
}
