import { resolveEnchantment } from '../../data/enchantmentCatalog'
import { fixedEquipmentCardEffects } from '../../domain/equipmentCardEffects'
import {
  MAX_RECOVERY_HEALTH, RECOVERY_KINDS, prepareRecoverySequence, recoveryBits, recoveryFromBits,
  recoveryRequestNative as request, recoveryApplyNative as apply, recoverySequenceNative as sequence,
  type RecoveryEvent, type RecoveryKind, type RecoveryStep, type RecoveryTier, type RecoveryUnavailable,
} from '../../domain/recoveryComposition'
import type { InventoryGridItem } from '../../inventory/gridPresentation'
import { aggregateNativeEnchantments, enumerateNativeEnchantments } from './enchantComposition'
import { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport'
import { canonicalLoadoutSeats, duplicateLoadoutIds, loadoutEquipmentIssue } from './purposeLoadouts'
import { RECOVERY_COMPOSITION_GRANTS } from './recoveryCompositionSupport'

export { RECOVERY_COMPOSITION_GRANTS } from './recoveryCompositionSupport'
const unavailable = { status: 'unknown', reason: 'grant-unavailable' } as const
export function recoveryRequestNative(input: unknown) { return RECOVERY_COMPOSITION_GRANTS.request ? request(input) : unavailable }
export function recoveryApplyNative(input: unknown) { return RECOVERY_COMPOSITION_GRANTS.apply ? apply(input) : unavailable }
export function recoverySequenceNative(input: unknown) {
  return Object.values(RECOVERY_COMPOSITION_GRANTS).every(Boolean) ? sequence(input) : unavailable
}
const nativeIds = { leeching: 12, 'anima-melee': 16, 'anima-ranged': 61 } as const
const isTier = (level: unknown): level is RecoveryTier => level === 1 || level === 2 || level === 3
const canonical = (id: string) => resolveEnchantment(id)?.id ?? id
const enchantIds = ['leeching', 'anima-conduit'] as const
const relevantEnchant = (id: string) => enchantIds.some((target) => target === id)
const kindOf = (id: string, category: string): RecoveryKind => id === 'leeching' ? 'leeching' : category === 'melee' ? 'anima-melee' : 'anima-ranged'
const cardEffects = { leeching: 'leeching-max-health-fraction', 'anima-melee': 'soul-pickup-healing', 'anima-ranged': 'ranged-soul-pickup-healing' } as const

type Hold = 'identity' | 'seats' | 'gold' | 'unrecorded' | 'source' | 'aggregation' | 'confirmation'
export interface RecoveryFact { readonly kind: RecoveryKind; readonly tier: RecoveryTier; readonly source: 'normal' | 'built-in' | 'gilded' }
export interface RecoveryCandidate {
  readonly item: InventoryGridItem
  readonly signature: string
  readonly legal: boolean
  readonly facts: readonly RecoveryFact[]
  readonly tiers?: Readonly<Partial<Record<RecoveryKind, RecoveryTier>>>
  readonly reason?: Hold
}
function fixedFacts(item: InventoryGridItem): RecoveryFact[] | undefined {
  const facts: RecoveryFact[] = []
  for (const enchantment of enchantIds) {
    const kind = kindOf(enchantment, item.category)
    const catalog = item.catalog.builtInEnchantments.filter(({ enchantmentId }) => canonical(enchantmentId) === enchantment).map(({ tier }) => tier)
    const card = fixedEquipmentCardEffects(cardEffects[kind], item.category, item.catalogId)
      .filter(({ source }) => source === 'built-in').map(({ tier }) => tier)
    if (catalog.length && card.length && (catalog.length !== card.length || catalog.some((tier, index) => tier !== card[index]))) return
    for (const tier of (catalog.length ? catalog : card)) {
      if (!isTier(tier) || kind === 'leeching' && item.category !== 'melee') return
      facts.push({ kind, tier, source: 'built-in' })
    }
  }
  return facts
}
function projectTiers(facts: readonly RecoveryFact[]): RecoveryCandidate['tiers'] {
  const gold = facts.find(({ source }) => source === 'gilded')
  const row = ({ kind, tier }: RecoveryFact) => [nativeIds[kind], tier, 0, 0]
  const enumerated = enumerateNativeEnchantments({ generated: facts.filter(({ source }) => source === 'normal').map(row),
    permanent: facts.filter(({ source }) => source === 'built-in').map((fact) => [...row(fact), 0]),
    gilded: !!gold, gold: gold ? [nativeIds[gold.kind], gold.tier, 3, 0] : undefined })
  if (enumerated.status !== 'known') return
  const aggregated = aggregateNativeEnchantments({ incoming: enumerated.value.rows.map(([id, level, source]) => [id, level, source]), instance: 1, existing: [] })
  if (aggregated.status !== 'known') return
  const targets: Partial<Record<RecoveryKind, RecoveryTier>> = {}
  for (const [id, level] of aggregated.value.objects) {
    const kind = RECOVERY_KINDS.find((key) => nativeIds[key] === id)
    if (!kind || targets[kind] !== undefined || !isTier(level)) return
    targets[kind] = level
  }
  return targets
}
export function recoveryCandidates(items: readonly InventoryGridItem[]): RecoveryCandidate[] {
  const duplicates = duplicateLoadoutIds(items)
  return items.filter(({ category }) => category === 'melee' || category === 'ranged').map((item) => {
    const signature = JSON.stringify([item.category, item.catalogId, item.powerLevel, item.gilded, item.gildedEnchantment, item.enchantmentSlots, item.researchEnchantmentIds])
    const common = { item, signature, facts: [] as RecoveryFact[] }
    if (item.gilded && !item.gildedEnchantment) return { ...common, legal: false, reason: 'gold' }
    const owned = canonicalLoadoutSeats({ kind: 'owned', instanceId: item.instanceId, category: item.category, equipmentId: item.catalogId,
      powerLevel: item.powerLevel, enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment })
    const issue = duplicates.has(item.instanceId) ? 'identity' : loadoutEquipmentIssue(owned)
    if (issue) return { ...common, legal: false, reason: issue }
    const selected = owned.enchantmentSlots.flatMap(({ selected }) => selected ?? [])
    const represented = new Set([...selected.map(({ enchantmentId }) => enchantmentId), ...(owned.gilded ? [owned.gilded.enchantmentId] : [])])
    if (item.researchEnchantmentIds.some((id) => !represented.has(canonical(id)))) return { ...common, legal: true, reason: 'unrecorded' }
    const permanent = fixedFacts(item)
    if (!permanent) return { ...common, legal: true, reason: 'source' }
    const regular: RecoveryFact[] = selected.flatMap(({ enchantmentId, tier }) => relevantEnchant(enchantmentId)
      ? [{ kind: kindOf(enchantmentId, item.category), tier, source: 'normal' }] : [])
    const facts = [...regular, ...permanent]
    if (owned.gilded && relevantEnchant(owned.gilded.enchantmentId)) facts.push({ kind: kindOf(owned.gilded.enchantmentId, item.category), tier: owned.gilded.tier, source: 'gilded' })
    const tiers = projectTiers(facts)
    return tiers ? { ...common, facts, legal: true, tiers } : { ...common, facts, legal: true, reason: 'aggregation' }
  })
}

export type RecoveryDisplayStep = RecoveryStep & { readonly resultKind: 'observation' | 'absent' | 'recovery' }
export interface RecoveryBuild {
  readonly items: readonly [RecoveryCandidate, RecoveryCandidate]
  readonly events: readonly RecoveryDisplayStep[]
  readonly after: number
  readonly recommended: boolean
}
export interface RecoverySearch {
  readonly status: 'evaluated'
  readonly legalCount: bigint
  readonly evaluatedCount: bigint
  readonly heldCount: bigint
  readonly outOfScopeCount: bigint
  readonly uncheckedCount: bigint
  readonly thresholdCount: bigint
  readonly recommendedCount: bigint
  readonly results: readonly RecoveryBuild[]
  readonly retained: ReadonlyMap<string, RecoveryBuild>
  readonly heldItems: readonly RecoveryCandidate[]
}
export const MAX_RECOVERY_BUILDS = 50_000
const EXAMPLES = 24
export const MAX_RECOVERY_INPUT_EVENTS = 16

export function searchRecoveryComposition(candidates: readonly RecoveryCandidate[], scenario: unknown,
  confirmed: boolean, confirmations: ReadonlyMap<string, string>, targetHealth?: unknown): RecoverySearch | RecoveryUnavailable {
  if (!Object.values(RECOVERY_COMPOSITION_GRANTS).every(Boolean) || !ENCHANT_COMPOSITION_GRANTS.enumeration || !ENCHANT_COMPOSITION_GRANTS.aggregation) return unavailable
  if (!confirmed || scenario === undefined) return { status: 'unknown', reason: 'unconfirmed-scenario' }
  const parsed = prepareRecoverySequence(scenario)
  if (parsed.status !== 'known') return parsed
  const { ownerCurrent, ownerMax, events } = parsed.value
  if (events.length > MAX_RECOVERY_INPUT_EVENTS || !events.some(({ kind }) => kind !== 'health-observation'))
    return { status: 'unsupported', reason: 'scenario-event-range' }
  if (targetHealth !== undefined && (typeof targetHealth !== 'number' || !Number.isFinite(targetHealth) || targetHealth < 0
    || targetHealth > MAX_RECOVERY_HEALTH || Object.is(targetHealth, -0))) return { status: 'unsupported', reason: 'target-health-range' }
  const assessed = candidates.map((candidate): RecoveryCandidate => candidate.reason || confirmations.get(candidate.item.instanceId) === candidate.signature
    ? candidate : { ...candidate, reason: 'confirmation' })
  const melee = assessed.filter(({ item, legal }) => legal && item.category === 'melee')
  const ranged = assessed.filter(({ item, legal }) => legal && item.category === 'ranged')
  const eligibleMelee = melee.filter(({ reason, tiers }) => !reason && tiers)
  const eligibleRanged = ranged.filter(({ reason, tiers }) => !reason && tiers)
  const legalCount = BigInt(melee.length) * BigInt(ranged.length)
  const eligibleCount = BigInt(eligibleMelee.length) * BigInt(eligibleRanged.length)
  type Scored = Omit<RecoveryBuild, 'recommended'>
  const cache = new Map<string, Omit<Scored, 'items'> | null>()
  const scored: Scored[] = []
  let visited = 0n
  let outside = 0n
  search: for (const close of eligibleMelee) for (const distance of eligibleRanged) {
    if (visited >= BigInt(MAX_RECOVERY_BUILDS)) break search
    visited++
    const tiers = { ...close.tiers, ...distance.tiers }
    const key = RECOVERY_KINDS.map((kind) => tiers[kind] ?? 0).join(',')
    let result = cache.get(key)
    if (result === undefined) {
      const grantedEvents = events.flatMap<RecoveryEvent>((event) => {
        if (event.kind === 'health-observation') return [event]
        const tier = tiers[event.kind]
        return tier ? [{ ...event, tier }] : []
      })
      const evaluated = grantedEvents.length ? recoverySequenceNative({ ownerCurrent, ownerMax, events: grantedEvents })
        : { status: 'known' as const, value: { afterBits: recoveryBits(ownerCurrent), events: [] } }
      if (evaluated.status !== 'known') result = null
      else {
        const byId = new Map(evaluated.value.events.map((step) => [step.id, step]))
        let lastBits = recoveryBits(ownerCurrent)
        const displayed = events.map((event): RecoveryDisplayStep => {
          const step = byId.get(event.id)
          if (!step) return { id: event.id, requested: false, afterBits: lastBits, resultKind: 'absent' }
          lastBits = step.afterBits
          return { ...step, resultKind: event.kind === 'health-observation' ? 'observation' : 'recovery' }
        })
        result = { events: displayed, after: recoveryFromBits(evaluated.value.afterBits) }
      }
      cache.set(key, result)
    }
    if (!result) { outside++; continue }
    scored.push({ items: [close, distance], ...result })
  }
  const reaches = ({ after }: Scored) => targetHealth === undefined || after >= targetHealth
  const highest = scored.reduce((best, row) => reaches(row) ? Math.max(best, row.after) : best, -Infinity)
  const ranked = scored.map((row): RecoveryBuild => ({ ...row, recommended: reaches(row) && row.after === highest })).sort((a, b) => b.after - a.after)
  const retained = new Map<string, RecoveryBuild>()
  for (const build of ranked) if (build.recommended) for (const { item } of build.items) if (!retained.has(item.instanceId)) retained.set(item.instanceId, build)
  return { status: 'evaluated', legalCount, evaluatedCount: BigInt(scored.length), heldCount: legalCount - eligibleCount, outOfScopeCount: outside,
    uncheckedCount: eligibleCount - visited, thresholdCount: BigInt(scored.filter(reaches).length), recommendedCount: BigInt(ranked.filter(({ recommended }) => recommended).length),
    results: ranked.slice(0, EXAMPLES), retained, heldItems: assessed.filter(({ reason }) => reason) }
}
