import { resolveEnchantment } from '../../data/enchantmentCatalog'
import { fixedEquipmentCardEffects } from '../../domain/equipmentCardEffects'
import { DAMAGE_RANGED_PROFILES, DAMAGE_MELEE_IDS, damageFromBits, damageCoefficientNative as coefficient, damageHitNative as hit,
  damageCardNative as card, damageCardInverseNative as inverse, guardianSuperchargeNative as guardian,
  type DamageRangedId, type DamageRangedMode, type DamageUnavailable, type AttackRecord, type AttackRewrite,
} from '../../domain/damageComposition'
import type { InventoryGridItem } from '../../inventory/gridPresentation'
import type { InventoryCardCandidate } from './inventoryPurpose'
import { canonicalLoadoutSeats, duplicateLoadoutIds, loadoutEquipmentIssue } from './purposeLoadouts'
import { aggregateNativeEnchantments, enumerateNativeEnchantments } from './enchantComposition'
import { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport'
import { DAMAGE_COMPOSITION_GRANTS } from './damageCompositionSupport'
export { DAMAGE_COMPOSITION_GRANTS }
const unavailable = { status: 'unknown', reason: 'grant-unavailable' } as const
export function damageCoefficientNative(input: unknown) { return DAMAGE_COMPOSITION_GRANTS.coefficient ? coefficient(input) : unavailable }
export function damageHitNative(input: unknown) { return DAMAGE_COMPOSITION_GRANTS.hit && DAMAGE_COMPOSITION_GRANTS.coefficient ? hit(input) : unavailable }
export function damageCardNative(input: unknown) { return DAMAGE_COMPOSITION_GRANTS.card ? card(input) : unavailable }
export function damageCardInverseNative(input: unknown) { return DAMAGE_COMPOSITION_GRANTS.inverse && DAMAGE_COMPOSITION_GRANTS.card ? inverse(input) : unavailable }
export function guardianSuperchargeNative(input: unknown) { return DAMAGE_COMPOSITION_GRANTS.guardian ? guardian(input) : unavailable }
const canon = (id: string) => resolveEnchantment(id)?.id ?? id
const isTier = (tier: unknown): tier is 1 | 2 | 3 => tier === 1 || tier === 2 || tier === 3
const tracked = ['sharpness', 'power', 'unchanting', 'supercharge'] as const
type Enchant = typeof tracked[number]
const trackedId = (id: string): id is Enchant => tracked.some((item) => item === id)
// These effects do not change the direct single-hit magnitude in the explicitly confirmed scenario.
const independentEffects = new Set([
  'anima-conduit', 'artifact-charge', 'chains', 'cooldown-shot', 'deflect', 'explorer', 'food-reserves',
  'freezing', 'gravity', 'guarding-strike', 'health-synergy', 'infinity', 'leeching', 'life-boost', 'looting',
  'luck-of-the-sea', 'lucky-explorer', 'multi-roll', 'potion-barrier', 'prospector', 'protection', 'punch',
  'radiance', 'radiance-shot', 'rapid-fire', 'recycler', 'refreshment', 'roll-charge', 'rush', 'snowball',
  'soul-siphon', 'soul-speed', 'speed-synergy', 'stunning', 'surprise-gift', 'swiftfooted', 'tempo-theft',
  'cool-down', 'acrobat', 'bag-of-souls',
])
const standardRangedArmor = new Set(['hunter-s-armor', 'archer-s-armor', 'phantom-armor', 'frost-bite'])
const fixedCard = { sharpness: 'sharpness-melee-damage-bonus', power: 'power-arrow-damage-bonus', unchanting: 'unchanting-eligible-damage-bonus' } as const
export interface DamageFact { readonly id: Enchant; readonly tier: 1 | 2 | 3; readonly source: 'normal' | 'built-in' | 'gilded' }
type Reason = 'identity' | 'seats' | 'gold' | 'unrecorded' | 'source' | 'aggregation' | 'profile' | 'effect' | 'confirmation' | 'card' | 'health'
export interface DamageCandidate {
  readonly item: InventoryGridItem; readonly signature: string; readonly legal: boolean; readonly facts: readonly DamageFact[]
  readonly projection?: { readonly level: number; readonly unchanting: number; readonly committed: boolean }
  readonly armor?: { readonly rangedBoost: boolean; readonly meleeBlocked: boolean; readonly rangedBlocked: boolean }; readonly guardian?: boolean; readonly reason?: Reason
}
function ownedCandidate(item: InventoryGridItem): InventoryCardCandidate {
  return canonicalLoadoutSeats({ kind: 'owned', instanceId: item.instanceId, category: item.category, equipmentId: item.catalogId,
    powerLevel: item.powerLevel, enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment,
    unrecordedEnchantments: (item.gilded && !item.gildedEnchantment) || (!item.enchantmentSlots.length && item.researchEnchantmentIds.length > 0) })
}
function fixedFacts(item: InventoryGridItem): DamageFact[] | undefined {
  const facts: DamageFact[] = []
  for (const id of tracked) {
    const fromCatalog = item.catalog.builtInEnchantments.filter(({ enchantmentId }) => canon(enchantmentId) === id).map(({ tier }) => tier)
    const fromCard = id === 'supercharge' ? [] : fixedEquipmentCardEffects(fixedCard[id], item.category, item.catalogId)
      .filter(({ source }) => source === 'built-in').map(({ tier }) => tier)
    if (fromCatalog.length && fromCard.length && (fromCatalog.length !== fromCard.length || fromCatalog.some((tier, i) => tier !== fromCard[i]))) return
    for (const tier of fromCatalog.length ? fromCatalog : fromCard) {
      if (!isTier(tier)) return
      facts.push({ id, tier, source: 'built-in' })
    }
  }
  return facts
}
function levelFor(facts: readonly DamageFact[], id: 'power' | 'sharpness') {
  const nativeId = id === 'power' ? 51 : 1
  const selected = facts.filter((fact) => fact.id === id)
  const row = (fact: DamageFact) => [nativeId, fact.tier, 0, 0]
  const gold = selected.find(({ source }) => source === 'gilded')
  const enumeration = enumerateNativeEnchantments({ generated: selected.filter(({ source }) => source === 'normal').map(row),
    permanent: selected.filter(({ source }) => source === 'built-in').map((fact) => [...row(fact), 0]), gilded: gold !== undefined, gold: gold ? row(gold) : undefined })
  if (enumeration.status !== 'known') return
  const aggregation = aggregateNativeEnchantments({ incoming: enumeration.value.rows.map(([id, level, source]) => [id, level, source]), instance: 1, existing: [] })
  if (aggregation.status !== 'known' || aggregation.value.objects.length > 1) return
  const level = aggregation.value.objects[0]?.[1] ?? 0
  if (level >= 0 && level <= (id === 'power' ? 3 : 12)) return level
}
export function damageCandidates(items: readonly InventoryGridItem[]): DamageCandidate[] {
  const duplicates = duplicateLoadoutIds(items)
  return items.filter((item) => item.category !== 'artifact').map((item) => {
    const owned = ownedCandidate(item)
    const signature = JSON.stringify([item.category, item.catalogId, item.powerLevel, item.gilded, item.gildedEnchantment, item.enchantmentSlots, item.researchEnchantmentIds])
    const common = { item, signature, facts: [] as DamageFact[] }
    if (item.gilded && !item.gildedEnchantment) return { ...common, legal: false, reason: 'gold' }
    const issue = duplicates.has(item.instanceId) ? 'identity' : loadoutEquipmentIssue(owned)
    if (issue) return { ...common, legal: false, reason: issue }
    const selected = owned.enchantmentSlots.flatMap(({ selected }) => selected ?? [])
    const represented = new Set([...selected.map(({ enchantmentId }) => enchantmentId), ...(owned.gilded ? [owned.gilded.enchantmentId] : [])])
    if (item.researchEnchantmentIds.some((id) => !represented.has(canon(id)))) return { ...common, legal: true, reason: 'unrecorded' }
    if (item.category === 'armor') {
      const properties = item.catalog.intrinsicProperties
      const boosts = properties.filter(({ kind }) => kind === 'ranged-damage')
      const boostConfirmed = boosts.length === 1 && boosts[0]?.raw.trim().toLowerCase() === '+30% ranged damage' && standardRangedArmor.has(item.catalogId)
      const fixed = item.catalog.builtInEnchantments.map(({ enchantmentId }) => canon(enchantmentId))
      if ([...represented, ...fixed].some((id) => !independentEffects.has(id))
          || properties.some(({ kind, raw }) => kind === 'weapon-damage-aura' || kind === 'other' && raw === 'Varies')) return { ...common, legal: true, reason: 'effect' }
      return { ...common, legal: true, armor: { rangedBoost: boostConfirmed,
        rangedBlocked: boosts.length !== 0 && !boostConfirmed || standardRangedArmor.has(item.catalogId) && !boostConfirmed,
        meleeBlocked: properties.some(({ kind }) => kind === 'melee-damage') } }
    }
    if (item.catalogId === 'guardian-bow') return { ...common, legal: true, guardian: true, reason: 'profile' }
    if (item.category === 'ranged' ? !Object.hasOwn(DAMAGE_RANGED_PROFILES, item.catalogId) : !DAMAGE_MELEE_IDS.some((id) => id === item.catalogId))
      return { ...common, legal: true, reason: 'profile' }
    const accepted = item.category === 'melee' ? ['sharpness', 'unchanting'] : ['power', 'unchanting']
    if ([...represented].some((id) => !accepted.includes(id) && !independentEffects.has(id))
        || item.catalog.builtInEnchantments.some(({ enchantmentId, tier }) => {
          const id = canon(enchantmentId)
          return !trackedId(id) && !independentEffects.has(id) && !(item.catalogId === 'truthseeker' && id === 'committed' && tier === 1)
        })) return { ...common, legal: true, reason: 'effect' }
    const fixed = fixedFacts(item)
    if (!fixed) return { ...common, legal: true, reason: 'source' }
    const regular = selected.flatMap(({ enchantmentId, tier }): DamageFact[] => trackedId(enchantmentId) ? [{ id: enchantmentId, tier, source: 'normal' }] : [])
    const gold = owned.gilded && trackedId(owned.gilded.enchantmentId) ? [{ id: owned.gilded.enchantmentId, tier: owned.gilded.tier, source: 'gilded' as const }] : []
    const facts = [...regular, ...fixed, ...gold]
    if (fixed.length || facts.some(({ id }) => id === 'supercharge')) return { ...common, legal: true, facts, reason: 'effect' }
    const level = levelFor(facts, item.category === 'melee' ? 'sharpness' : 'power')
    const unchanting = facts.filter(({ id }) => id === 'unchanting')
    if (level === undefined || unchanting.length > 1) return { ...common, facts, legal: true, reason: 'aggregation' }
    return { ...common, facts, legal: true, projection: { level, unchanting: unchanting[0]?.tier ?? 0, committed: item.catalogId === 'truthseeker' } }
  })
}
export function damageCandidateReason(candidate: DamageCandidate, attack: unknown): Reason | undefined {
  return candidate.reason ?? (candidate.armor && (attack === 'melee' ? candidate.armor.meleeBlocked : candidate.armor.rangedBlocked) ? 'effect' : undefined)
}
export type DamageOrder = 'bounded' | 'forward' | 'reverse'
export interface DamageScenario { readonly attack?: unknown; readonly mode?: unknown; readonly enchanted?: unknown; readonly increase?: unknown; readonly m?: unknown;
  readonly current?: unknown; readonly maximum?: unknown; readonly order?: unknown; readonly directCue?: unknown }
export interface DamageReading { readonly signature: string; readonly readings: readonly (number | undefined)[]; readonly confirmed: boolean }
export interface DamageBuild {
  readonly items: readonly [DamageCandidate, DamageCandidate]; readonly level: number; readonly mRange: readonly [number, number]; readonly inverseCount?: number
  readonly raw: readonly [number, number]; readonly hud?: readonly [number, number]; readonly recommended: boolean
}
export interface DamageSearch { readonly status: 'evaluated'; readonly legalCount: bigint; readonly evaluatedCount: bigint; readonly heldCount: bigint;
  readonly outOfScopeCount: bigint; readonly uncheckedCount: bigint; readonly recommendedCount: bigint; readonly results: readonly DamageBuild[];
  readonly retained: ReadonlyMap<string, DamageBuild>; readonly heldItems: readonly DamageCandidate[] }
export const MAX_DAMAGE_COMBINATIONS = 50_000
const valid = (value: unknown, lo: number, hi: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= lo && value <= hi && !Object.is(value, -0)
const extent = (values: number[]): [number, number] => [Math.min(...values), Math.max(...values)]
function ordered<T>(records: T[], order: DamageOrder) { return order === 'bounded' ? [records, [...records].reverse()] : [order === 'forward' ? records : [...records].reverse()] }
function modeBase(id: string, mode: DamageRangedMode): number | undefined {
  return (DAMAGE_RANGED_PROFILES[id as DamageRangedId]?.hit as Partial<Record<DamageRangedMode, number>> | undefined)?.[mode]
}
export function guardianRecordValue() { return guardianSuperchargeNative({ tier: 1, role: 3, charged: true, base: 1, chargeMultiplier: 1, aux: 1 }) }
export function searchDamageComposition(candidates: readonly DamageCandidate[], scenario: unknown, confirmed: boolean,
  confirmations: ReadonlyMap<string, string>, armorConfirmations: ReadonlyMap<string, string>, cards: ReadonlyMap<string, DamageReading>): DamageSearch | DamageUnavailable {
  if (Object.values(DAMAGE_COMPOSITION_GRANTS).some((id) => !id) || !ENCHANT_COMPOSITION_GRANTS.enumeration || !ENCHANT_COMPOSITION_GRANTS.aggregation) return unavailable
  if (!confirmed || scenario === undefined || scenario === null) return { status: 'unknown', reason: 'missing-condition' }
  if (typeof scenario !== 'object' || (Object.getPrototypeOf(scenario) !== Object.prototype && Object.getPrototypeOf(scenario) !== null)
    || !Reflect.ownKeys(scenario).every((key) => typeof key === 'string' && ['attack','mode','enchanted','increase','m','current','maximum','order','directCue'].includes(key))) return { status: 'unsupported', reason: 'scenario-fields' }
  const { attack, mode, enchanted, increase, m, current, maximum, order, directCue } = scenario as DamageScenario
  if ([attack, enchanted, increase, order, directCue].some((value) => value === undefined || value === null) || (attack === 'ranged' && mode === undefined) || (attack === 'melee' && m === undefined)) return { status: 'unknown', reason: 'missing-condition' }
  if ((attack !== 'melee' && attack !== 'ranged') || typeof enchanted !== 'boolean' || typeof directCue !== 'boolean' || !valid(increase, 0, 1000)
    || (order !== 'bounded' && order !== 'forward' && order !== 'reverse') || (attack === 'ranged' && (typeof mode !== 'string' || !['uncharged','charged','single'].includes(mode) || m !== undefined || current !== undefined || maximum !== undefined))
    || (attack === 'melee' && (mode !== undefined || !valid(m, 1, 2 ** 24)))) return { status: 'unsupported', reason: 'scenario-range' }
  const relevant = candidates.filter(({ item }) => item.category === attack || item.category === 'armor')
  const assessed = relevant.map((candidate): DamageCandidate => {
    const reason = damageCandidateReason(candidate, attack)
    if (reason) return { ...candidate, reason }
    if (candidate.projection?.committed && (typeof maximum !== 'number' || !valid(maximum, Number.MIN_VALUE, 2 ** 30) || !valid(current, 0, maximum)))
      return { ...candidate, reason: 'health' }
    const { item, signature } = candidate
    if (confirmations.get(item.instanceId) !== signature || item.category === 'armor' && armorConfirmations.get(item.instanceId) !== signature) return { ...candidate, reason: 'confirmation' }
    if (item.category === 'ranged') {
      const reading = cards.get(item.instanceId)
      if (!reading?.confirmed || reading.signature !== signature || reading.readings.some((value) => value === undefined)) return { ...candidate, reason: 'card' }
    }
    return candidate
  })
  const legal = assessed.filter(({ legal }) => legal)
  const weapons = legal.filter(({ item }) => item.category === attack)
  const armors = legal.filter(({ item }) => item.category === 'armor')
  const confirmedWeapons = weapons.filter(({ projection, reason }) => projection && !reason)
  const confirmedArmors = armors.filter(({ armor, reason }) => armor && !reason)
  const legalCount = BigInt(weapons.length) * BigInt(armors.length), confirmedCount = BigInt(confirmedWeapons.length) * BigInt(confirmedArmors.length)
  const scored: Omit<DamageBuild, 'recommended'>[] = []
  let visited = 0n, outOfScopeCount = 0n
  const inverseCache = new Map<string, ReturnType<typeof damageCardInverseNative>>()
  search: for (const weapon of confirmedWeapons) for (const armor of confirmedArmors) {
    if (visited >= BigInt(MAX_DAMAGE_COMBINATIONS)) break search
    visited++
    const projection = weapon.projection!
    const base = attack === 'melee' ? 140 : modeBase(weapon.item.catalogId, mode as DamageRangedMode)
    if (base === undefined) { outOfScopeCount++; continue }
    let reading = inverseCache.get(weapon.item.instanceId)
    if (attack === 'ranged' && !reading) {
      reading = damageCardInverseNative({ weaponId: weapon.item.catalogId, readings: cards.get(weapon.item.instanceId)!.readings })
      inverseCache.set(weapon.item.instanceId, reading)
    }
    if (reading && (reading.status !== 'known' || reading.value.state !== 'bounded')) { outOfScopeCount++; continue }
    const range: [number, number] = reading?.status === 'known' && reading.value.state === 'bounded' ? [damageFromBits(reading.value.minBits), damageFromBits(reading.value.maxBits)] : [m as number, m as number]
    const inverseCount = reading?.status === 'known' && reading.value.state === 'bounded' ? reading.value.count : undefined
    const records: AttackRecord[] = [...(projection.level ? [{ kind: attack === 'melee' ? 'sharpness' as const : 'power' as const, level: projection.level, qualified: true }] : []),
      ...(attack === 'ranged' && armor.armor!.rangedBoost ? [{ kind: 'ranged-armor' as const, level: 1, qualified: true }] : [])]
    const pre: AttackRewrite[] = [...(projection.unchanting ? [{ kind: 'unchanting' as const, tier: projection.unchanting, role: 3, gearMatches: true, targetResolved: true, targetIsMob: true, enchanted }] : [])]
    if (projection.committed) {
      if (!valid(maximum, Number.MIN_VALUE, 2 ** 30) || !valid(current, 0, maximum)) { outOfScopeCount++; continue }
      pre.push({ kind: 'committed', current, maximum })
    }
    const raw: number[] = [], hud: number[] = []
    let failed = false
    for (const scalar of range) for (const rec of ordered(records, order)) for (const rewrites of ordered(pre, order)) {
      const outcome = damageHitNative({ attack, base, itemPowerMagnitude: scalar, increase, records: rec, preModifiers: rewrites, directCue })
      if (outcome.status !== 'known') { failed = true; continue }
      raw.push(-damageFromBits(outcome.value.signedCustomBits)); if (outcome.value.hudInteger !== undefined) hud.push(outcome.value.hudInteger)
    }
    if (failed || !raw.length) { outOfScopeCount++; continue }
    scored.push({ items: [weapon, armor], level: projection.level, mRange: range, ...(inverseCount === undefined ? {} : { inverseCount }), raw: extent(raw), ...(directCue ? { hud: extent(hud) } : {}) })
  }
  const score = (row: Omit<DamageBuild, 'recommended'>) => row.hud ?? row.raw
  const highestLower = scored.reduce((max, row) => Math.max(max, score(row)[0]), 0)
  const ranked = scored.map((row): DamageBuild => ({ ...row, recommended: score(row)[1] >= highestLower })).sort((a,b) => score(b)[0]-score(a)[0] || score(b)[1]-score(a)[1])
  const retained = new Map<string, DamageBuild>()
  for (const row of ranked) if (row.recommended) for (const { item } of row.items) if (!retained.has(item.instanceId)) retained.set(item.instanceId,row)
  return { status: 'evaluated', legalCount, evaluatedCount: BigInt(scored.length), heldCount: legalCount-confirmedCount, outOfScopeCount,
    uncheckedCount: confirmedCount-visited, recommendedCount: BigInt(ranked.filter(({ recommended }) => recommended).length), results: ranked.slice(0,24), retained, heldItems: assessed.filter(({ reason }) => reason) }
}
