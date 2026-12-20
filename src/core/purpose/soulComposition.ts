import { resolveEnchantment } from '../../data/enchantmentCatalog'
import { fixedEquipmentCardEffects } from '../../domain/equipmentCardEffects'
import { SOUL_GATHERING_CONTRIBUTIONS, soulCaptureNative as capture, soulSiphonNative as siphon,
  soulGatheringNative as gather, soulArtifactGateNative as gate, soulAffectorNative as affector,
  prepareSoulScenario, evaluateSoulComposition, type SoulCompositionEvaluation, type SoulContribution, type SoulScenario,
  type SoulArtifact, type SoulUnavailable,
} from '../../domain/soulComposition'
import type { InventoryGridItem } from '../../inventory/gridPresentation'
import type { InventoryCardCandidate } from './inventoryPurpose'
import { REQUIRED_SLOTS, canonicalLoadoutSeats, duplicateLoadoutIds, loadoutEquipmentIssue } from './purposeLoadouts'
import { aggregateNativeEnchantments, enumerateNativeEnchantments } from './enchantComposition'
import { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport'
import { SOUL_COMPOSITION_GRANTS } from './soulCompositionSupport'

export { SOUL_COMPOSITION_GRANTS }
const unavailable = { status: 'unknown', reason: 'grant-unavailable' } as const
export function soulCaptureNative(input: unknown) { return SOUL_COMPOSITION_GRANTS.capture ? capture(input) : unavailable }
export function soulSiphonNative(input: unknown) { return SOUL_COMPOSITION_GRANTS.siphon ? siphon(input) : unavailable }
export function soulGatheringNative(input: unknown) { return SOUL_COMPOSITION_GRANTS.gathering ? gather(input) : unavailable }
export function soulArtifactGateNative(input: unknown) { return SOUL_COMPOSITION_GRANTS.gate ? gate(input) : unavailable }
export function soulAffectorNative(input: unknown) { return SOUL_COMPOSITION_GRANTS.affector ? affector(input) : unavailable }

const tracked = ['soul-siphon', 'anima-conduit'] as const
type Tracked = typeof tracked[number]
const applies = (id: string): id is Tracked => tracked.some((target) => target === id)
const canonical = (id: string) => resolveEnchantment(id)?.id ?? id
const isTier = (tier: unknown): tier is 1 | 2 | 3 => tier === 1 || tier === 2 || tier === 3
const nativeId = (id: Tracked, ranged: boolean) => id === 'soul-siphon' ? 22 : ranged ? 61 : 16
const nameToContribution = (id: Tracked, ranged: boolean): SoulContribution => id === 'soul-siphon' ? id : ranged ? 'anima-conduit-ranged' : 'anima-conduit-melee'

export interface SoulEffectFact {
  readonly contribution: SoulContribution
  readonly source: 'base' | 'armor' | 'normal' | 'built-in' | 'gilded'
  readonly tier?: 1 | 2 | 3
}
type HoldReason = 'identity' | 'seats' | 'gold' | 'unrecorded' | 'base' | 'source' | 'aggregation' | 'confirmation'
export interface SoulCandidate {
  readonly item: InventoryGridItem
  readonly legal: boolean
  readonly signature: string
  readonly facts: readonly SoulEffectFact[]
  readonly baseCondition?: 'zero' | 'standard-boost'
  readonly projection?: { readonly contributions: readonly SoulContribution[]; readonly siphonTier: 0 | 1 | 2 | 3 }
  readonly reason?: HoldReason
}
export interface SoulLoadout {
  readonly items: readonly SoulCandidate[]
  readonly evaluation: SoulCompositionEvaluation
  readonly recommended: boolean
}
export interface SoulSearchResult {
  readonly status: 'evaluated'
  readonly legalCount: bigint
  readonly evaluatedCount: bigint
  readonly heldCount: bigint
  readonly outOfScopeCount: bigint
  readonly uncheckedCount: bigint
  readonly recommendedCount: bigint
  readonly results: readonly SoulLoadout[]
  readonly retained: ReadonlyMap<string, SoulLoadout>
  readonly heldItems: readonly SoulCandidate[]
}
export const MAX_SOUL_LOADOUTS = 50_000
export const MAX_SOUL_EXAMPLES = 24
export type SoulArtifactCount = 1 | 2 | 3

function ownedCandidate(item: InventoryGridItem): InventoryCardCandidate {
  return canonicalLoadoutSeats({
    kind: 'owned', instanceId: item.instanceId, category: item.category, equipmentId: item.catalogId,
    powerLevel: item.powerLevel, enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment,
    unrecordedEnchantments: (item.gilded && !item.gildedEnchantment)
      || (!item.enchantmentSlots.length && item.researchEnchantmentIds.length > 0),
  })
}

function baseFacts(item: InventoryGridItem): { facts: SoulEffectFact[]; baseCondition?: SoulCandidate['baseCondition'] } | undefined {
  if (Object.hasOwn(SOUL_GATHERING_CONTRIBUTIONS, item.catalogId)) {
    return { facts: [{ contribution: item.catalogId as SoulContribution, source: 'base' }] }
  }
  const flat = fixedEquipmentCardEffects('flat-soul-gathering', item.category, item.catalogId)
  if (flat.length || item.catalog.soulGear && item.category !== 'armor') return
  if (item.category !== 'armor') return { facts: [], baseCondition: 'zero' }
  const boost = fixedEquipmentCardEffects('soul-gathering-bonus', item.category, item.catalogId)
  if (boost.length === 1 && boost[0]?.value === 50) return { facts: [{ contribution: 'soul-gathering-boost', source: 'armor' }], baseCondition: 'standard-boost' }
  if (boost.length || item.catalog.intrinsicProperties.some(({ kind }) => kind === 'soul-gathering')) return
  return { facts: [], baseCondition: 'zero' }
}

function fixedEnchantments(item: InventoryGridItem): SoulEffectFact[] | undefined {
  const facts: SoulEffectFact[] = []
  const ranged = item.category === 'ranged'
  for (const id of tracked) {
    const catalog = item.catalog.builtInEnchantments.filter(({ enchantmentId }) => canonical(enchantmentId) === id).map(({ tier }) => tier)
    const cardEffect = id === 'soul-siphon' ? (ranged ? 'ranged-soul-siphon-spawn' : 'soul-siphon-pickups')
      : (ranged ? 'ranged-soul-pickup-healing' : 'soul-pickup-healing')
    const card = fixedEquipmentCardEffects(cardEffect, item.category, item.catalogId)
      .filter(({ source }) => source === 'built-in').map(({ tier }) => tier)
    if (catalog.length && card.length && (catalog.length !== card.length || catalog.some((level, index) => level !== card[index]))) return
    for (const tier of catalog.length ? catalog : card) {
      if (!isTier(tier) || item.category !== 'melee' && item.category !== 'ranged') return
      facts.push({ source: 'built-in', contribution: nameToContribution(id, ranged), tier })
    }
  }
  return facts
}

function projectedEnchantments(items: readonly SoulEffectFact[], item: InventoryGridItem): SoulCandidate['projection'] {
  const ranged = item.category === 'ranged'
  const enchantments = items.filter((fact) => fact.tier !== undefined)
  const idOf = (fact: SoulEffectFact) => nativeId(fact.contribution === 'soul-siphon' ? 'soul-siphon' : 'anima-conduit', ranged)
  const row = (fact: SoulEffectFact) => [idOf(fact), fact.tier!, 0, 0]
  const gold = enchantments.find((fact) => fact.source === 'gilded')
  const enumerated = enumerateNativeEnchantments({
    generated: enchantments.filter(({ source }) => source === 'normal').map(row),
    permanent: enchantments.filter(({ source }) => source === 'built-in').map((fact) => [...row(fact), 0]),
    gilded: gold !== undefined, gold: gold ? row(gold) : undefined,
  })
  if (enumerated.status !== 'known') return
  const aggregated = aggregateNativeEnchantments({
    incoming: enumerated.value.rows.map(([id, level, source]) => [id, level, source]), instance: 1, existing: [],
  })
  if (aggregated.status !== 'known' || aggregated.value.objects.length !== enchantments.length
    || new Set(aggregated.value.objects.map(([id]) => id)).size !== aggregated.value.objects.length) return
  const siphonTier = aggregated.value.objects.find(([id]) => id === 22)?.[1] ?? 0
  if (siphonTier !== 0 && !isTier(siphonTier)) return
  return { contributions: items.map(({ contribution }) => contribution), siphonTier }
}

export function soulCandidates(inventory: readonly InventoryGridItem[]): SoulCandidate[] {
  const duplicateIds = duplicateLoadoutIds(inventory)
  return inventory.map((item) => {
    const owned = ownedCandidate(item)
    const signature = JSON.stringify([item.category, item.catalogId, item.powerLevel, item.gilded, item.gildedEnchantment, item.enchantmentSlots, item.researchEnchantmentIds])
    const common = { item, signature, facts: [] as SoulEffectFact[] }
    if (item.gilded && !item.gildedEnchantment) return { ...common, legal: false, reason: 'gold' }
    const issue = duplicateIds.has(item.instanceId) ? 'identity' : loadoutEquipmentIssue(owned)
    if (issue) return { ...common, legal: false, reason: issue }
    const selected = owned.enchantmentSlots.flatMap(({ selected }) => selected ?? [])
    const represented = new Set([...selected.map(({ enchantmentId }) => enchantmentId), ...(owned.gilded ? [owned.gilded.enchantmentId] : [])])
    if (item.researchEnchantmentIds.some((id) => applies(canonical(id)) && !represented.has(canonical(id)))) return { ...common, legal: true, reason: 'unrecorded' }
    const base = baseFacts(item)
    if (!base) return { ...common, legal: true, reason: 'base' }
    const permanent = fixedEnchantments(item)
    if (!permanent) return { ...common, facts: base.facts, legal: true, reason: 'source' }
    const ranged = item.category === 'ranged'
    const normal = selected.flatMap(({ enchantmentId, tier }): SoulEffectFact[] => applies(enchantmentId)
      ? [{ contribution: nameToContribution(enchantmentId, ranged), source: 'normal', tier }] : [])
    const gilded = owned.gilded && applies(owned.gilded.enchantmentId)
      ? [{ contribution: nameToContribution(owned.gilded.enchantmentId, ranged), source: 'gilded' as const, tier: owned.gilded.tier }] : []
    const facts = [...base.facts, ...normal, ...permanent, ...gilded]
    const projection = projectedEnchantments(facts, item)
    return projection ? { ...common, facts, baseCondition: base.baseCondition, legal: true, projection } : { ...common, facts, legal: true, reason: 'aggregation' }
  })
}

function artifactGroups(items: readonly SoulCandidate[], target: SoulArtifact) {
  const goals: SoulCandidate[] = []
  const groups = new Map<string, SoulCandidate[]>()
  for (const item of items.filter(({ item }) => item.category === 'artifact')) {
    if (item.item.catalogId === target) goals.push(item)
    else {
      const group = groups.get(item.item.catalogId)
      if (group) group.push(item)
      else groups.set(item.item.catalogId, [item])
    }
  }
  return { goals, groups: [...groups.values()] }
}

function countArtifactSets(artifacts: ReturnType<typeof artifactGroups>, count: SoulArtifactCount) {
  const totals = [1n, 0n, 0n]
  for (const group of artifacts.groups) {
    for (let n = count - 1; n > 0; n--) totals[n] = totals[n]! + totals[n - 1]! * BigInt(group.length)
  }
  return BigInt(artifacts.goals.length) * totals[count - 1]!
}

function* companionSets(groups: readonly (readonly SoulCandidate[])[], count: number, start = 0): Generator<readonly SoulCandidate[]> {
  if (count === 0) { yield []; return }
  for (let i = start; i <= groups.length - count; i++) {
    for (const item of groups[i]!) for (const remaining of companionSets(groups, count - 1, i + 1)) yield [item, ...remaining]
  }
}

const compare = (a: SoulCompositionEvaluation, b: SoulCompositionEvaluation) => a.readyStates === b.readyStates
  ? a.balanceHalfUnitsSum === b.balanceHalfUnitsSum ? 0 : a.balanceHalfUnitsSum > b.balanceHalfUnitsSum ? -1 : 1
  : b.readyStates - a.readyStates

export function searchSoulComposition(inventory: readonly SoulCandidate[], scenario: SoulScenario, artifactCount: SoulArtifactCount,
  confirmed: boolean, confirmations: ReadonlyMap<string, string>, baseConfirmations: ReadonlyMap<string, string>): SoulSearchResult | SoulUnavailable {
  if (Object.values(SOUL_COMPOSITION_GRANTS).some((id) => !id) || !ENCHANT_COMPOSITION_GRANTS.enumeration || !ENCHANT_COMPOSITION_GRANTS.aggregation) return unavailable
  if (!confirmed) return { status: 'unknown', reason: 'scenario-unconfirmed' }
  if (artifactCount !== 1 && artifactCount !== 2 && artifactCount !== 3) return { status: 'unsupported', reason: 'artifact-count' }
  const prepared = prepareSoulScenario(scenario)
  if (prepared.status !== 'known') return prepared
  const context = prepared.value
  const assessed = inventory.map((candidate): SoulCandidate => {
    const id = candidate.item.instanceId
    const confirmedEffects = confirmations.get(id) === candidate.signature
    const confirmedBase = !candidate.baseCondition || baseConfirmations.get(id) === candidate.signature
    return candidate.reason || confirmedEffects && confirmedBase ? candidate : { ...candidate, reason: 'confirmation' }
  })
  const legal = assessed.filter(({ legal }) => legal)
  const confirmedItems = legal.filter(({ reason, projection }) => !reason && projection)
  const slots = (items: readonly SoulCandidate[]) => REQUIRED_SLOTS.map((slot) => items.filter(({ item }) => item.category === slot))
  const count = (items: readonly SoulCandidate[]) => slots(items).reduce((total, group) => total * BigInt(group.length),
    countArtifactSets(artifactGroups(items, context.target), artifactCount))
  const legalCount = count(legal)
  const confirmedCount = count(confirmedItems)
  const [melees, ranged, armors] = slots(confirmedItems)
  const artifacts = artifactGroups(confirmedItems, context.target)
  const scored: { items: readonly SoulCandidate[]; evaluation: SoulCompositionEvaluation }[] = []
  const cache = new Map<string, SoulCompositionEvaluation>()
  let visited = 0n
  let outOfScopeCount = 0n
  search: for (const melee of melees!) for (const range of ranged!) for (const armor of armors!) for (const goal of artifacts.goals) {
    for (const companions of companionSets(artifacts.groups, artifactCount - 1)) {
      if (visited >= BigInt(MAX_SOUL_LOADOUTS)) break search
      visited++
      const items = [melee, range, armor, goal, ...companions]
      const contributions = items.flatMap(({ projection }) => projection!.contributions)
      const siphons = items.flatMap(({ projection }) => projection!.siphonTier ? [projection!.siphonTier] : [])
      // Multiple active Siphon objects require event-specific stream/eligibility semantics.
      if (siphons.length > 1 || new Set(contributions).size !== contributions.length) { outOfScopeCount++; continue }
      const gathering = soulGatheringNative({ contributions: contributions.map((id) => [id, true]) })
      if (gathering.status !== 'known' || (gathering.value.multiplier !== 1 && gathering.value.multiplier !== 1.5)) { outOfScopeCount++; continue }
      const key = JSON.stringify([gathering.value.gathering, gathering.value.multiplier, siphons[0] ?? 0])
      let evaluation = cache.get(key)
      if (!evaluation) {
        const result = evaluateSoulComposition(context, gathering.value.gathering, gathering.value.multiplier, siphons[0] ?? 0)
        if (result.status !== 'known') { outOfScopeCount++; continue }
        evaluation = result.value
        cache.set(key, evaluation)
      }
      scored.push({ items, evaluation })
    }
  }
  scored.sort((a, b) => compare(a.evaluation, b.evaluation))
  const best = scored[0]?.evaluation
  const ranked = scored.map((row): SoulLoadout => ({ ...row, recommended: !!best && compare(row.evaluation, best) === 0 }))
  const retained = new Map<string, SoulLoadout>()
  for (const row of ranked) {
    if (!row.recommended) break
    for (const { item } of row.items) if (!retained.has(item.instanceId)) retained.set(item.instanceId, row)
  }
  return { status: 'evaluated', legalCount, evaluatedCount: BigInt(scored.length), heldCount: legalCount - confirmedCount,
    outOfScopeCount, uncheckedCount: confirmedCount - visited, recommendedCount: BigInt(ranked.filter(({ recommended }) => recommended).length),
    results: ranked.slice(0, MAX_SOUL_EXAMPLES), retained, heldItems: assessed.filter(({ reason }) => reason) }
}
