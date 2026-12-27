import { resolveEnchantment } from '../../data/enchantmentCatalog'
import { fixedEquipmentCardEffects } from '../../domain/equipmentCardEffects'
import {
  selectEmeraldDropNative as selectNative, emeraldQuantityNative as quantityNative, luckyExplorerNative as luckyNative,
  expectedEmeraldUnits, type EmeraldExpectationInput, type EmeraldExpectation,
} from '../../domain/emeraldComposition'
import type { InventoryGridItem } from '../../inventory/gridPresentation'
import { enumerateNativeEnchantments, aggregateNativeEnchantments, enumerateEnchantUpgrades, hasCompleteEnchantPositions, MAX_ENCHANT_POINT_BALANCE,
  type EnchantTarget, type EnchantUpgradeChange, type EnchantUpgradeVariant } from './enchantComposition'
import { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport'
import { EMERALD_COMPOSITION_GRANTS } from './emeraldCompositionSupport'
import type { InventoryCardCandidate } from './inventoryPurpose'
import { REQUIRED_SLOTS, canonicalLoadoutSeats, duplicateLoadoutIds, loadoutEquipmentIssue } from './purposeLoadouts'

export { EMERALD_COMPOSITION_GRANTS }
const grantUnavailable = { status: 'unknown', reason: 'grant-unavailable' } as const

export function selectEmeraldDropNative(input: unknown) {
  return EMERALD_COMPOSITION_GRANTS.selection ? selectNative(input) : grantUnavailable
}
export function emeraldQuantityNative(input: unknown) {
  return EMERALD_COMPOSITION_GRANTS.quantity ? quantityNative(input) : grantUnavailable
}
export function luckyExplorerNative(input: unknown) {
  return EMERALD_COMPOSITION_GRANTS.lucky ? luckyNative(input) : grantUnavailable
}

const tracked = {
  prospector: { id: 4, card: 'emerald-drop-bonus' },
  looting: { id: 3, card: 'looting-consumable-drop-bonus' },
  'lucky-explorer': { id: 135, card: 'exploration-emeralds' },
} as const
type Tracked = keyof typeof tracked
const targetNames = Object.keys(tracked) as Tracked[]
const canonical = (id: string) => resolveEnchantment(id)?.id ?? id
const isTracked = (id: string): id is Tracked => Object.hasOwn(tracked, id)
const validTier = (tier: unknown): tier is 1 | 2 | 3 => tier === 1 || tier === 2 || tier === 3

export interface EmeraldEffectFact {
  readonly enchantmentId: Tracked
  readonly tier: number
  readonly source: 'normal' | 'built-in' | 'gilded'
}
type HeldReason = 'identity' | 'seats' | 'unrecorded' | 'gold' | 'source' | 'aggregation' | 'confirmation'
export type EmeraldCandidate = {
  readonly item: InventoryGridItem
  readonly legal: boolean
  readonly facts: readonly EmeraldEffectFact[]
  readonly signature: string
  readonly projection?: Readonly<{ prospector: number; looting: number; lucky: number }>
  readonly reason?: HeldReason
}
export interface EmeraldLoadout {
  readonly items: readonly EmeraldCandidate[]
  readonly exact: EmeraldExpectation
  readonly possibleBest: boolean
  readonly upgrade?: { readonly points: number; readonly items: readonly (readonly EnchantUpgradeChange[])[] }
}
export interface EmeraldSearchResult {
  readonly status: 'evaluated'
  readonly legalCount: bigint
  readonly evaluatedCount: bigint
  readonly heldCount: bigint
  readonly outOfScopeCount: bigint
  readonly uncheckedCount: bigint
  readonly possibleBestCount: bigint
  readonly results: readonly EmeraldLoadout[]
  readonly retained: ReadonlyMap<string, EmeraldLoadout>
  readonly heldItems: readonly EmeraldCandidate[]
  readonly upgrades?: { readonly affordableCount: bigint; readonly held: ReadonlyMap<string, EmeraldUpgradeHold> }
}

export const MAX_EMERALD_LOADOUTS = 50_000
export const MAX_EMERALD_EXAMPLES = 24
export const MAX_EMERALD_POINT_BUDGET = MAX_ENCHANT_POINT_BALANCE
const MAX_EMERALD_UPGRADE_VARIANTS = 50_000
const upgradeTargets = new Set<EnchantTarget>(['prospector', 'looting'])
type EmeraldUpgradeHold = 'positions' | 'confirmation' | 'limit'
export interface EmeraldUpgradeOptions { readonly budget?: number; readonly confirmedItems: ReadonlyMap<string, string> }

/** A complete attested card with an open or advanceable selected target position. */
export function emeraldCanUpgrade(candidate: EmeraldCandidate): boolean {
  if (!ENCHANT_COMPOSITION_GRANTS.selection || candidate.reason || !candidate.projection || !hasCompleteEnchantPositions(candidate.item)) return false
  const { enchantmentSlots: slots } = ownedCandidate(candidate.item)
  return slots.some(({ candidates, selected }) => candidates.some((id) => upgradeTargets.has(id as EnchantTarget)
    && (!selected || selected.enchantmentId === id && selected.tier < 3)))
}

export function emeraldUpgradeConfirmation(candidate: EmeraldCandidate): string {
  return JSON.stringify(['prospector-looting-upgrade', candidate.signature])
}

function ownedCandidate(item: InventoryGridItem): InventoryCardCandidate {
  return canonicalLoadoutSeats({
    kind: 'owned', instanceId: item.instanceId, category: item.category, equipmentId: item.catalogId,
    powerLevel: item.powerLevel, enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment,
    unrecordedEnchantments: (item.gilded && !item.gildedEnchantment)
      || (!item.enchantmentSlots.length && item.researchEnchantmentIds.length > 0),
  })
}

function permanentFacts(item: InventoryGridItem): readonly EmeraldEffectFact[] | undefined {
  const result: EmeraldEffectFact[] = []
  for (const enchantmentId of targetNames) {
    const catalog = item.catalog.builtInEnchantments.filter((entry) => canonical(entry.enchantmentId) === enchantmentId)
      .map((entry) => entry.tier)
    const evidence = fixedEquipmentCardEffects(tracked[enchantmentId].card, item.category, item.catalogId)
      .filter((entry) => entry.source === 'built-in').map((entry) => entry.tier)
    if (catalog.length && evidence.length && (catalog.length !== evidence.length || catalog.some((tier, index) => tier !== evidence[index]))) return
    const tiers = catalog.length ? catalog : evidence
    for (const tier of tiers) {
      if (!validTier(tier)) return
      result.push({ enchantmentId, tier, source: 'built-in' })
    }
  }
  return result
}

export function emeraldCandidates(inventory: readonly InventoryGridItem[]): EmeraldCandidate[] {
  const duplicates = duplicateLoadoutIds(inventory)
  return inventory.filter((item) => item.category !== 'artifact').map((item) => {
    const owned = ownedCandidate(item)
    const signature = JSON.stringify([item.category, item.catalogId, item.powerLevel, item.gilded, item.gildedEnchantment, item.enchantmentSlots, item.researchEnchantmentIds])
    const common = { item, signature, facts: [] as EmeraldEffectFact[] }
    const issue = duplicates.has(item.instanceId) ? 'identity' : loadoutEquipmentIssue(owned)
    // These checks distinguish withheld facts from explicitly empty selections.
    if (item.gilded && !item.gildedEnchantment) return { ...common, legal: false, reason: 'gold' }
    if (issue) return { ...common, legal: false, reason: issue }
    const selected = owned.enchantmentSlots.flatMap(({ selected }) => selected ?? [])
    const represented = new Set([
      ...selected.map((seat) => seat.enchantmentId),
      ...(owned.gilded ? [owned.gilded.enchantmentId] : []),
    ])
    if (item.researchEnchantmentIds.some((id) => isTracked(canonical(id)) && !represented.has(canonical(id)))) {
      return { ...common, legal: true, reason: 'unrecorded' }
    }
    const normal = selected.flatMap(({ enchantmentId, tier }): EmeraldEffectFact[] =>
      isTracked(enchantmentId) ? [{ enchantmentId, tier, source: 'normal' }] : [])
    const permanent = permanentFacts(item)
    if (!permanent) return { ...common, facts: normal, legal: true, reason: 'source' }
    const gold = owned.gilded && isTracked(owned.gilded.enchantmentId)
      ? { enchantmentId: owned.gilded.enchantmentId, tier: owned.gilded.tier, source: 'gilded' as const } : undefined
    const facts = [...normal, ...permanent, ...(gold ? [gold] : [])]
    // Only tracked IDs affect this normal-context Level projection. Investment
    // and the source byte for the already verified gold Tier are synthetic
    // fields immaterial to the returned Level; they never alter owned records.
    const row = (fact: EmeraldEffectFact) => [tracked[fact.enchantmentId].id, fact.tier, 0, 0]
    const enumeration = enumerateNativeEnchantments({
      generated: normal.map(row), permanent: permanent.map((fact) => [...row(fact), 0]),
      gilded: gold !== undefined, gold: gold ? row(gold) : undefined,
    })
    if (enumeration.status !== 'known') return { ...common, facts, legal: true, reason: 'aggregation' }
    const aggregation = aggregateNativeEnchantments({
      incoming: enumeration.value.rows.map(([id, level, source]) => [id, level, source]), instance: 1, existing: [],
    })
    if (aggregation.status !== 'known' || new Set(aggregation.value.objects.map(([id]) => id)).size !== aggregation.value.objects.length) {
      return { ...common, facts, legal: true, reason: 'aggregation' }
    }
    const level = (id: number) => aggregation.value.objects.find(([current]) => current === id)?.[1] ?? 0
    const projection = { prospector: level(4), looting: level(3), lucky: level(135) }
    if (projection.prospector > 9 || projection.looting > 9 || projection.lucky > 3) {
      return { ...common, facts, legal: true, reason: 'aggregation' }
    }
    return { ...common, facts, legal: true, projection }
  })
}

type Scenario = Omit<EmeraldExpectationInput, 'prospector' | 'looting' | 'luckyTier'>
function hasOnlyFields(value: unknown, fields: readonly string[]): boolean {
  return typeof value === 'object' && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
    && Reflect.ownKeys(value).every((key) => typeof key === 'string' && fields.includes(key))
}
interface PlannedCandidate extends EnchantUpgradeVariant { readonly base: EmeraldCandidate }
function plannedGroups(groups: readonly (readonly EmeraldCandidate[])[], plan: EmeraldUpgradeOptions | undefined, budget: number) {
  const held = new Map<string, EmeraldUpgradeHold>()
  let capacity = MAX_EMERALD_UPGRADE_VARIANTS
  const variants = groups.map((group) => group.flatMap((candidate): PlannedCandidate[] => {
    const base: PlannedCandidate = { base: candidate, points: 0, changes: [], slots: candidate.item.enchantmentSlots }
    if (!plan || budget === 0) return [base]
    const { instanceId } = candidate.item
    if (!hasCompleteEnchantPositions(candidate.item)) { held.set(instanceId, 'positions'); return [base] }
    if (!emeraldCanUpgrade(candidate)) return [base]
    if (plan.confirmedItems.get(instanceId) !== emeraldUpgradeConfirmation(candidate)) { held.set(instanceId, 'confirmation'); return [base] }
    if (capacity === 0) { held.set(instanceId, 'limit'); return [base] }
    const all = enumerateEnchantUpgrades(candidate.item, upgradeTargets, budget)
    if (!all) { held.set(instanceId, 'positions'); return [base] }
    const added = all.filter(({ points }) => points > 0)
    if (added.length > capacity) held.set(instanceId, 'limit')
    const admitted = added.slice(0, capacity)
    capacity -= admitted.length
    return [base, ...admitted.map((entry) => ({ ...entry, base: candidate }))]
  }).sort((a, b) => a.points - b.points))
  return { variants, held }
}
function countAffordable(groups: readonly (readonly PlannedCandidate[])[], budget: number) {
  let totals = new Map([[0, 1n]])
  for (const group of groups) {
    const histogram = new Map<number, bigint>()
    for (const { points } of group) histogram.set(points, (histogram.get(points) ?? 0n) + 1n)
    const next = new Map<number, bigint>()
    for (const [point, count] of totals) for (const [cost, choices] of histogram) {
      const total = point + cost
      if (total <= budget) next.set(total, (next.get(total) ?? 0n) + count * choices)
    }
    totals = next
  }
  return [...totals.values()].reduce((sum, count) => sum + count, 0n)
}
export function searchEmeraldComposition(
  inventory: readonly EmeraldCandidate[], scenario: Scenario, confirmed: boolean, confirmations: ReadonlyMap<string, string>,
  plan?: EmeraldUpgradeOptions,
): EmeraldSearchResult | { readonly status: 'unknown' | 'unsupported'; readonly reason: string } {
  if (Object.values(EMERALD_COMPOSITION_GRANTS).some((claim) => !claim)
    || !ENCHANT_COMPOSITION_GRANTS.enumeration || !ENCHANT_COMPOSITION_GRANTS.aggregation
    || plan && !ENCHANT_COMPOSITION_GRANTS.selection) return grantUnavailable
  if (!confirmed) return { status: 'unknown', reason: 'scenario-unconfirmed' }
  if (scenario === undefined || scenario === null) return { status: 'unknown', reason: 'missing-scenario' }
  if (!hasOnlyFields(scenario, ['eligibleDrops', 'notifications', 'profile', 'history'])) return { status: 'unsupported', reason: 'scenario-fields' }
  if (plan !== undefined) {
    if (!hasOnlyFields(plan, ['budget', 'confirmedItems'])) return { status: 'unsupported', reason: 'point-plan-input' }
    if (plan.budget === undefined || plan.budget === null || plan.confirmedItems === undefined || plan.confirmedItems === null)
      return { status: 'unknown', reason: 'missing-point-plan-input' }
    if (!(plan.confirmedItems instanceof Map)) return { status: 'unsupported', reason: 'point-plan-input' }
  }
  const budget = plan?.budget ?? 0
  if (!Number.isInteger(budget) || budget < 0 || budget > MAX_EMERALD_POINT_BUDGET || Object.is(budget, -0))
    return { status: 'unsupported', reason: 'point-budget-range' }
  // Explicitly empty contributions validate scenario fields only.
  const validated = expectedEmeraldUnits({ ...scenario, prospector: [], looting: [], luckyTier: 0 })
  if (validated.status !== 'known') return validated
  const assessed = inventory.map((candidate): EmeraldCandidate =>
    candidate.reason || confirmations.get(candidate.item.instanceId) === candidate.signature
      ? candidate : { ...candidate, reason: 'confirmation' })
  const groups = REQUIRED_SLOTS.map((category) => assessed.filter((entry) => entry.item.category === category && entry.legal))
  const confirmedGroups = groups.map((group) => group.filter((entry) => entry.projection && !entry.reason))
  const multiply = (sets: readonly (readonly EmeraldCandidate[])[]) => sets.reduce((total, group) => total * BigInt(group.length), 1n)
  const legalCount = multiply(groups)
  const confirmedCount = multiply(confirmedGroups)
  const { variants, held } = plannedGroups(confirmedGroups, plan, budget)
  const affordableCount = plan ? countAffordable(variants, budget) : confirmedCount
  const scored: Omit<EmeraldLoadout, 'possibleBest'>[] = []
  const expectations = new Map<string, EmeraldExpectation>()
  const projected = new Map<PlannedCandidate, EmeraldCandidate>()
  function candidateFor(variant: PlannedCandidate): EmeraldCandidate {
    if (variant.points === 0) return variant.base
    const cached = projected.get(variant)
    if (cached) return cached
    const [candidate] = emeraldCandidates([{ ...variant.base.item, enchantmentSlots: variant.slots }])
    projected.set(variant, candidate!)
    return candidate!
  }
  let visited = 0n
  let outOfScopeCount = 0n
  const hasCompleteLoadout = variants.every((group) => group.length > 0)
  search: for (const melee of hasCompleteLoadout ? variants[0]! : []) {
    for (const ranged of variants[1]!) {
      if (melee.points + ranged.points > budget) break
      for (const armor of variants[2]!) {
        const points = melee.points + ranged.points + armor.points
        if (points > budget) break
        if (visited >= BigInt(MAX_EMERALD_LOADOUTS)) break search
        ++visited
        const pairings = [melee, ranged, armor]
        const items = pairings.map(candidateFor)
        const contributions = items.flatMap(({ projection, reason }) => projection && !reason ? [projection] : [])
        if (contributions.length !== REQUIRED_SLOTS.length) { ++outOfScopeCount; continue }
        // Per-item grouped levels are independent objects across equipment.
        const prospector = contributions.map((entry) => entry.prospector).filter((tier) => tier > 0)
        const looting = contributions.map((entry) => entry.looting).filter((tier) => tier > 0)
        const lucky = contributions.map((entry) => entry.lucky).filter((tier) => tier > 0)
        if (looting.length > 1 || lucky.length > 1) { ++outOfScopeCount; continue }
        const signature = JSON.stringify([prospector, looting, lucky])
        let exact = expectations.get(signature)
        if (!exact) {
          const result = expectedEmeraldUnits({ ...scenario, prospector, looting, luckyTier: lucky[0] ?? 0 })
          if (result.status !== 'known') { ++outOfScopeCount; continue }
          exact = result.value
          expectations.set(signature, exact)
        }
        scored.push({ items, exact, ...(plan ? { upgrade: { points, items: pairings.map(({ changes }) => changes) } } : {}) })
      }
    }
  }
  const highestLower = scored.reduce((maximum, row) => row.exact.lowerNumerator > maximum ? row.exact.lowerNumerator : maximum, 0n)
  const ranked: EmeraldLoadout[] = scored.map((row) => ({ ...row, possibleBest: row.exact.upperNumerator >= highestLower }))
    .sort((a, b) => {
      if (a.exact.lowerNumerator !== b.exact.lowerNumerator) return a.exact.lowerNumerator > b.exact.lowerNumerator ? -1 : 1
      if (a.exact.upperNumerator !== b.exact.upperNumerator) return a.exact.upperNumerator > b.exact.upperNumerator ? -1 : 1
      return (a.upgrade?.points ?? 0) - (b.upgrade?.points ?? 0)
    })
  const retained = new Map<string, EmeraldLoadout>()
  for (const row of ranked.filter((entry) => entry.possibleBest)) for (const { item } of row.items) {
    if (!retained.has(item.instanceId)) retained.set(item.instanceId, row)
  }
  return {
    status: 'evaluated', legalCount, evaluatedCount: BigInt(scored.length), heldCount: legalCount - confirmedCount,
    outOfScopeCount, uncheckedCount: affordableCount - visited,
    possibleBestCount: BigInt(ranked.filter((entry) => entry.possibleBest).length),
    results: ranked.slice(0, MAX_EMERALD_EXAMPLES), retained, heldItems: assessed.filter((item) => item.reason),
    ...(plan ? { upgrades: { affordableCount, held } } : {}),
  }
}
