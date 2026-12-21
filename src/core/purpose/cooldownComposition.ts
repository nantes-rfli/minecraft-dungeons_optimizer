import { resolveEnchantment } from '../../data/enchantmentCatalog'
import { fixedEquipmentCardEffects } from '../../domain/equipmentCardEffects'
import { COOLDOWN_ARTIFACT_BASES, isCooldownGetterArtifact, cooldownFromBits, cooldownLevelNative as level, cooldownCardNative as card,
  cooldownFormatterNative as formatter, cooldownCompositionNative as compose,
  type CooldownArtifactId, type CooldownRecord, type CooldownUnavailable } from '../../domain/cooldownComposition'
import type { InventoryGridItem } from '../../inventory/gridPresentation'
import type { InventoryCardCandidate } from './inventoryPurpose'
import { canonicalLoadoutSeats, duplicateLoadoutIds, loadoutEquipmentIssue } from './purposeLoadouts'
import { aggregateNativeEnchantments, enumerateNativeEnchantments } from './enchantComposition'
import { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport'
import { COOLDOWN_COMPOSITION_GRANTS } from './cooldownCompositionSupport'

export { COOLDOWN_COMPOSITION_GRANTS }
const unavailable = { status: 'unknown', reason: 'grant-unavailable' } as const
export function cooldownLevelNative(input: unknown) { return COOLDOWN_COMPOSITION_GRANTS.level ? level(input) : unavailable }
export function cooldownCardNative(input: unknown) { return COOLDOWN_COMPOSITION_GRANTS.card && COOLDOWN_COMPOSITION_GRANTS.formatter ? card(input) : unavailable }
export function cooldownFormatterNative(input: unknown) { return COOLDOWN_COMPOSITION_GRANTS.formatter ? formatter(input) : unavailable }
export function cooldownCompositionNative(input: unknown) { return COOLDOWN_COMPOSITION_GRANTS.composition ? compose(input) : unavailable }

export const COOLDOWN_ARTIFACT_IDS = Object.keys(COOLDOWN_ARTIFACT_BASES) as CooldownArtifactId[]
const nativeId = 94
const targetId = 'cool-down'
const isTier = (tier: unknown): tier is 1 | 2 | 3 => tier === 1 || tier === 2 || tier === 3
const canonical = (id: string) => resolveEnchantment(id)?.id ?? id
const isArtifact = (id: unknown): id is CooldownArtifactId => typeof id === 'string' && Object.hasOwn(COOLDOWN_ARTIFACT_BASES, id)

export interface CooldownFact {
  readonly tier: 1 | 2 | 3
  readonly source: 'normal' | 'built-in' | 'gilded'
}
type HoldReason = 'identity' | 'seats' | 'gold' | 'unrecorded' | 'source' | 'aggregation' | 'base' | 'confirmation'
export interface CooldownCandidate {
  readonly item: InventoryGridItem
  readonly legal: boolean
  readonly signature: string
  readonly facts: readonly CooldownFact[]
  readonly armor?: { readonly level: number; readonly guard: boolean }
  readonly baseSeconds?: number
  readonly reason?: HoldReason
}
export interface CooldownLoadout {
  readonly items: readonly [CooldownCandidate, CooldownCandidate]
  readonly level: number
  readonly baseSeconds: number
  readonly multiplier: readonly [number, number]
  readonly seconds: readonly [number, number]
  readonly requirement: 'met' | 'unmet' | 'uncertain' | 'unspecified'
  readonly recommended: boolean
}
export interface CooldownSearchResult {
  readonly status: 'evaluated'
  readonly legalCount: bigint
  readonly evaluatedCount: bigint
  readonly heldCount: bigint
  readonly outOfScopeCount: bigint
  readonly uncheckedCount: bigint
  readonly recommendedCount: bigint
  readonly results: readonly CooldownLoadout[]
  readonly retained: ReadonlyMap<string, CooldownLoadout>
  readonly heldItems: readonly CooldownCandidate[]
}
export const MAX_COOLDOWN_LOADOUTS = 50_000
export const MAX_COOLDOWN_EXAMPLES = 24
export const COOLDOWN_ORDERS = ['guard-first', 'enchant-first', 'bounded'] as const
export type CooldownOrder = typeof COOLDOWN_ORDERS[number]

function ownedCandidate(item: InventoryGridItem): InventoryCardCandidate {
  return canonicalLoadoutSeats({
    kind: 'owned', instanceId: item.instanceId, category: item.category, equipmentId: item.catalogId,
    powerLevel: item.powerLevel, enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment,
    unrecordedEnchantments: (item.gilded && !item.gildedEnchantment) || (!item.enchantmentSlots.length && item.researchEnchantmentIds.length > 0),
  })
}

function permanentLevels(item: InventoryGridItem): CooldownFact[] | undefined {
  const catalog = item.catalog.builtInEnchantments.filter(({ enchantmentId }) => canonical(enchantmentId) === targetId).map(({ tier }) => tier)
  const card = fixedEquipmentCardEffects('enchant-artifact-cooldown', item.category, item.catalogId)
    .filter(({ source }) => source === 'built-in').map(({ tier }) => tier)
  if (catalog.length && card.length && (catalog.length !== card.length || catalog.some((level, index) => level !== card[index]))) return
  const levels = catalog.length ? catalog : card
  if (!levels.every(isTier)) return
  return levels.map((tier) => ({ tier, source: 'built-in' }))
}

function guardProperty(item: InventoryGridItem): boolean | undefined {
  const facts = fixedEquipmentCardEffects('armor-artifact-cooldown', item.category, item.catalogId)
  if (facts.length === 1 && facts[0]?.value === 40) return true
  if (facts.length > 0 || item.catalog.intrinsicProperties.some(({ kind }) => kind === 'artifact-cooldown')) return
  return false
}

function aggregatedLevel(facts: readonly CooldownFact[]): number | undefined {
  const row = ({ tier }: CooldownFact) => [nativeId, tier, 0, 0]
  const gilded = facts.find(({ source }) => source === 'gilded')
  const enumerated = enumerateNativeEnchantments({
    generated: facts.filter(({ source }) => source === 'normal').map(row),
    permanent: facts.filter(({ source }) => source === 'built-in').map((fact) => [...row(fact), 0]),
    gilded: gilded !== undefined, gold: gilded ? row(gilded) : undefined,
  })
  if (enumerated.status !== 'known') return
  const aggregated = aggregateNativeEnchantments({
    incoming: enumerated.value.rows.map(([id, level, source]) => [id, level, source]), instance: 1, existing: [],
  })
  if (aggregated.status !== 'known' || aggregated.value.objects.length > 1) return
  const level = aggregated.value.objects[0]?.[1] ?? 0
  if (Number.isInteger(level) && level >= 0 && level <= 12) return level
}

export function cooldownCandidates(inventory: readonly InventoryGridItem[]): CooldownCandidate[] {
  const duplicates = duplicateLoadoutIds(inventory)
  return inventory.filter(({ category }) => category === 'armor' || category === 'artifact').map((item) => {
    const owned = ownedCandidate(item)
    const signature = JSON.stringify([item.category, item.catalogId, item.powerLevel, item.gilded, item.gildedEnchantment, item.enchantmentSlots, item.researchEnchantmentIds])
    const common = { item, signature, facts: [] as CooldownFact[] }
    if (item.gilded && !item.gildedEnchantment) return { ...common, legal: false, reason: 'gold' }
    const issue = duplicates.has(item.instanceId) ? 'identity' : loadoutEquipmentIssue(owned)
    if (issue) return { ...common, legal: false, reason: issue }
    if (item.category === 'artifact') {
      const result = cooldownCardNative({ artifactId: item.catalogId })
      return result.status === 'known' ? { ...common, legal: true, baseSeconds: cooldownFromBits(result.value.baseSecondsBits) }
        : { ...common, legal: true, reason: 'base' }
    }
    const selected = owned.enchantmentSlots.flatMap(({ selected }) => selected ?? [])
    const represented = new Set([...selected.map(({ enchantmentId }) => enchantmentId), ...(owned.gilded ? [owned.gilded.enchantmentId] : [])])
    if (item.researchEnchantmentIds.some((id) => canonical(id) === targetId && !represented.has(targetId))) return { ...common, legal: true, reason: 'unrecorded' }
    const fixed = permanentLevels(item)
    const guard = guardProperty(item)
    if (!fixed || guard === undefined) return { ...common, legal: true, reason: 'source' }
    const normal = selected.flatMap(({ enchantmentId, tier }): CooldownFact[] => enchantmentId === targetId ? [{ tier, source: 'normal' }] : [])
    const gilded = owned.gilded?.enchantmentId === targetId ? [{ tier: owned.gilded.tier, source: 'gilded' as const }] : []
    const facts = [...normal, ...fixed, ...gilded]
    const level = aggregatedLevel(facts)
    return level === undefined ? { ...common, facts, legal: true, reason: 'aggregation' } : { ...common, facts, legal: true, armor: { level, guard } }
  })
}

function compareComposition(artifact: CooldownArtifactId, level: number, guard: boolean, override: number, order: CooldownOrder) {
  const records: CooldownRecord[] = [
    ...(guard ? [{ kind: 'guard' as const, qualified: true }] : []),
    ...(level ? [{ kind: 'cool-down' as const, level, qualified: true }] : []),
  ]
  const alternatives = order === 'bounded' ? [records, [...records].reverse()]
    : [order === 'guard-first' ? records : [...records].reverse()]
  const values = alternatives.map((rows) => cooldownCompositionNative({ artifactId: artifact, records: rows, overrideSeconds: override }))
  const unavailable = values.find((result) => result.status !== 'known')
  if (unavailable) return unavailable
  const knownValues = values.map((result) => {
    if (result.status !== 'known') throw new Error('Unexpected unavailable result')
    return { multiplier: cooldownFromBits(result.value.multiplierBits), seconds: cooldownFromBits(result.value.secondsBits) }
  })
  const extent = (values: number[]): [number, number] => [Math.min(...values), Math.max(...values)]
  return { status: 'known' as const, multiplier: extent(knownValues.map(({ multiplier }) => multiplier)), seconds: extent(knownValues.map(({ seconds }) => seconds)) }
}

export interface CooldownScenario { readonly target?: unknown; readonly override?: unknown; readonly order?: unknown; readonly maximum?: unknown }
function validSeconds(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000 && !Object.is(value, -0)
}

export function searchCooldownComposition(inventory: readonly CooldownCandidate[], scenario: unknown, confirmed: boolean,
  confirmations: ReadonlyMap<string, string>, armorConfirmations: ReadonlyMap<string, string>): CooldownSearchResult | CooldownUnavailable {
  if (Object.values(COOLDOWN_COMPOSITION_GRANTS).some((id) => !id) || !ENCHANT_COMPOSITION_GRANTS.enumeration || !ENCHANT_COMPOSITION_GRANTS.aggregation) return unavailable
  if (!confirmed) return { status: 'unknown', reason: 'scenario-unconfirmed' }
  if (scenario === undefined || scenario === null) return { status: 'unknown', reason: 'missing-condition' }
  if (typeof scenario !== 'object' || (Object.getPrototypeOf(scenario) !== Object.prototype && Object.getPrototypeOf(scenario) !== null)
    || !Reflect.ownKeys(scenario).every((key) => typeof key === 'string' && ['target', 'override', 'order', 'maximum'].includes(key)))
    return { status: 'unsupported', reason: 'scenario-field-range' }
  const { target, override, order, maximum } = scenario as CooldownScenario
  if ([target, override, order].some((value) => value === undefined || value === null)) return { status: 'unknown', reason: 'missing-condition' }
  if (!isArtifact(target) || !validSeconds(override) || (override !== 0 && Math.fround(override) === 0) || !COOLDOWN_ORDERS.some((option) => order === option)
    || (maximum !== undefined && !validSeconds(maximum))) return { status: 'unsupported', reason: 'scenario-range' }
  if (!isCooldownGetterArtifact(target)) return { status: 'unsupported', reason: 'getter-path-unreviewed' }
  const relevant = inventory.filter(({ item }) => item.category === 'armor' || item.catalogId === target)
  const assessed = relevant.map((candidate): CooldownCandidate => {
    const id = candidate.item.instanceId
    const confirmedArmor = candidate.item.category !== 'armor' || armorConfirmations.get(id) === candidate.signature
    const confirmedEffects = confirmations.get(id) === candidate.signature
    return candidate.reason || confirmedEffects && confirmedArmor ? candidate : { ...candidate, reason: 'confirmation' }
  })
  const legal = assessed.filter(({ legal }) => legal)
  const armors = legal.filter(({ item }) => item.category === 'armor')
  const artifacts = legal.filter(({ item }) => item.category === 'artifact')
  const confirmedArmors = armors.filter(({ armor, reason }) => armor && !reason)
  const confirmedArtifacts = artifacts.filter(({ baseSeconds, reason }) => baseSeconds !== undefined && !reason)
  const legalCount = BigInt(armors.length) * BigInt(artifacts.length)
  const confirmedCount = BigInt(confirmedArmors.length) * BigInt(confirmedArtifacts.length)
  let visited = 0n
  let outOfScopeCount = 0n
  const scored: Omit<CooldownLoadout, 'recommended'>[] = []
  const cache = new Map<string, ReturnType<typeof compareComposition>>()
  search: for (const armor of confirmedArmors) for (const artifact of confirmedArtifacts) {
    if (visited >= BigInt(MAX_COOLDOWN_LOADOUTS)) break search
    visited++
    const projection = armor.armor!
    const key = JSON.stringify(projection)
    let calculation = cache.get(key)
    if (!calculation) {
      calculation = compareComposition(target, projection.level, projection.guard, override, order as CooldownOrder)
      cache.set(key, calculation)
    }
    if (calculation.status !== 'known') { outOfScopeCount++; continue }
    const { multiplier, seconds } = calculation
    const requirement = maximum === undefined ? 'unspecified' : seconds[1] <= maximum ? 'met' : seconds[0] > maximum ? 'unmet' : 'uncertain'
    scored.push({ items: [armor, artifact], baseSeconds: artifact.baseSeconds!, level: projection.level, multiplier, seconds, requirement })
  }
  const shortestUpper = scored.reduce((minimum, row) => Math.min(minimum, row.seconds[1]), Infinity)
  const ranked = scored.map((row): CooldownLoadout => ({ ...row, recommended: row.seconds[0] <= shortestUpper }))
    .sort((a, b) => a.seconds[1] - b.seconds[1] || a.seconds[0] - b.seconds[0])
  const retained = new Map<string, CooldownLoadout>()
  for (const row of ranked) if (row.recommended) for (const { item } of row.items) if (!retained.has(item.instanceId)) retained.set(item.instanceId, row)
  return { status: 'evaluated', legalCount, evaluatedCount: BigInt(scored.length), heldCount: legalCount - confirmedCount,
    outOfScopeCount, uncheckedCount: confirmedCount - visited, recommendedCount: BigInt(ranked.filter(({ recommended }) => recommended).length),
    results: ranked.slice(0, MAX_COOLDOWN_EXAMPLES), retained, heldItems: assessed.filter(({ reason }) => reason) }
}
