import { resolveEnchantment } from '../../data/enchantmentCatalog'
import { fixedEquipmentCardEffects } from '../../domain/equipmentCardEffects'
import {
  selectEmeraldDropNative as selectNative, emeraldQuantityNative as quantityNative, luckyExplorerNative as luckyNative,
  expectedEmeraldUnits, type EmeraldExpectationInput, type EmeraldExpectation,
} from '../../domain/emeraldComposition'
import type { InventoryGridItem } from '../../inventory/gridPresentation'
import { enumerateNativeEnchantments, aggregateNativeEnchantments } from './enchantComposition'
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
}

export const MAX_EMERALD_LOADOUTS = 50_000
export const MAX_EMERALD_EXAMPLES = 24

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
export function searchEmeraldComposition(
  inventory: readonly EmeraldCandidate[], scenario: Scenario, confirmed: boolean, confirmations: ReadonlyMap<string, string>,
): EmeraldSearchResult | { readonly status: 'unknown' | 'unsupported'; readonly reason: string } {
  if (Object.values(EMERALD_COMPOSITION_GRANTS).some((claim) => !claim)
    || !ENCHANT_COMPOSITION_GRANTS.enumeration || !ENCHANT_COMPOSITION_GRANTS.aggregation) return grantUnavailable
  if (!confirmed) return { status: 'unknown', reason: 'scenario-unconfirmed' }
  // The explicit empty contribution lists validate common scenario inputs;
  // no score from this check is used for an owned item or an unknown effect.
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
  const scored: { items: readonly EmeraldCandidate[]; exact: EmeraldExpectation }[] = []
  const cache = new Map<string, EmeraldExpectation>()
  let visited = 0n
  let outOfScopeCount = 0n
  search: for (const melee of confirmedGroups[0]!) {
    for (const ranged of confirmedGroups[1]!) {
      for (const armor of confirmedGroups[2]!) {
        if (visited >= BigInt(MAX_EMERALD_LOADOUTS)) break search
        ++visited
        const items = [melee, ranged, armor]
        const contributions = items.map((entry) => entry.projection!)
        // Each item's verified merged effect is a separate draw. An explicitly
        // absent effect contributes no draw. Multiple Looting objects or
        // multiple Lucky objects lie outside the reviewed scenario.
        const prospector = contributions.map((entry) => entry.prospector).filter((tier) => tier > 0)
        const looting = contributions.map((entry) => entry.looting).filter((tier) => tier > 0)
        const lucky = contributions.map((entry) => entry.lucky).filter((tier) => tier > 0)
        if (looting.length > 1 || lucky.length > 1) { ++outOfScopeCount; continue }
        const signature = JSON.stringify([prospector, looting, lucky])
        let exact = cache.get(signature)
        if (!exact) {
          const result = expectedEmeraldUnits({ ...scenario, prospector, looting, luckyTier: lucky[0] ?? 0 })
          if (result.status !== 'known') { ++outOfScopeCount; continue }
          exact = result.value
          cache.set(signature, exact)
        }
        scored.push({ items, exact })
      }
    }
  }
  const highestLower = scored.reduce((maximum, row) => row.exact.lowerNumerator > maximum ? row.exact.lowerNumerator : maximum, 0n)
  const ranked: EmeraldLoadout[] = scored.map((row) => ({ ...row, possibleBest: row.exact.upperNumerator >= highestLower }))
    .sort((a, b) => {
      if (a.exact.lowerNumerator !== b.exact.lowerNumerator) return a.exact.lowerNumerator > b.exact.lowerNumerator ? -1 : 1
      if (a.exact.upperNumerator !== b.exact.upperNumerator) return a.exact.upperNumerator > b.exact.upperNumerator ? -1 : 1
      return 0
    })
  const retained = new Map<string, EmeraldLoadout>()
  for (const row of ranked.filter((entry) => entry.possibleBest)) for (const { item } of row.items) {
    if (!retained.has(item.instanceId)) retained.set(item.instanceId, row)
  }
  return {
    status: 'evaluated', legalCount, evaluatedCount: BigInt(scored.length), heldCount: legalCount - confirmedCount,
    outOfScopeCount, uncheckedCount: confirmedCount - visited,
    possibleBestCount: BigInt(ranked.filter((entry) => entry.possibleBest).length),
    results: ranked.slice(0, MAX_EMERALD_EXAMPLES), retained, heldItems: assessed.filter((item) => item.reason),
  }
}
