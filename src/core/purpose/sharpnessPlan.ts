import type { InventoryGridItem } from '../../inventory/gridPresentation'
import { damageCandidates, searchDamageComposition, MAX_DAMAGE_COMBINATIONS, type DamageBuild, type DamageCandidate, type DamageScenario } from './damageComposition'
import { resolveDamageEquipmentScope } from './damageEquipmentScope'
import { enumerateEnchantUpgrades, MAX_ENCHANT_POINT_BALANCE, type EnchantTarget, type EnchantUpgradeVariant } from './enchantComposition'

import { SHARPNESS_PLAN_ENABLED, SHARPNESS_PLAN_WEAPONS } from './sharpnessPlanSupport'

export { SHARPNESS_PLAN_ENABLED }
export const isSharpnessPlanWeapon = (item: InventoryGridItem) => item.category === 'melee' && SHARPNESS_PLAN_WEAPONS.some((id) => id === item.catalogId)
const targets = new Set<EnchantTarget>(['sharpness'])
// Each of three slots has at most one Sharpness choice and four Tier states.
const MAX_PAID_PLANS = 4 ** 3 - 1

export interface SharpnessPlanInput {
  readonly weaponId: string
  readonly armorId: string
  readonly balance?: number
  readonly confirmedUpgrade: boolean
  readonly scenario: DamageScenario
  readonly confirmedScenario: boolean
  readonly confirmations: ReadonlyMap<string, string>
  readonly armorConfirmations: ReadonlyMap<string, string>
}
interface SharpnessPlanRow extends Pick<EnchantUpgradeVariant, 'points' | 'changes'> {
  readonly hit: DamageBuild
}
type SharpnessPlanResult =
  | { readonly status: 'held'; readonly reason: 'grant' | 'scope' | 'baseline' }
  | { readonly status: 'compared'; readonly baseline: DamageBuild; readonly paid: readonly SharpnessPlanRow[]
      readonly pending?: 'budget' | 'confirmation' | 'positions'
      readonly heldCount: number; readonly uncheckedCount: number }

export function compareSharpnessPlan(items: readonly InventoryGridItem[], input: SharpnessPlanInput): SharpnessPlanResult {
  if (!SHARPNESS_PLAN_ENABLED) return { status: 'held', reason: 'grant' }
  if (input.scenario.attack !== 'melee') return { status: 'held', reason: 'scope' }

  // Use the original inventory so a hypothetical copy cannot bypass duplicate,
  // identity, effect, or exact-card confirmation checks on the owned item.
  const { candidates, weapon, armor } = resolveDamageEquipmentScope(damageCandidates(items), 'melee', input)
  if (!weapon || !armor || !isSharpnessPlanWeapon(weapon.item)) return { status: 'held', reason: 'scope' }
  if (!candidates) return { status: 'held', reason: 'baseline' }
  return compareSharpnessPair(weapon, armor, input)
}

function compareSharpnessPair(weapon: DamageCandidate, armor: DamageCandidate, input: Omit<SharpnessPlanInput, 'weaponId' | 'armorId'>): SharpnessPlanResult {
  const { scenario, confirmedScenario, confirmations, armorConfirmations, balance, confirmedUpgrade } = input
  const score = (candidate: typeof weapon, attested: ReadonlyMap<string, string>) => {
    const result = searchDamageComposition([candidate, armor], scenario, confirmedScenario, attested, armorConfirmations, new Map())
    return result.status === 'evaluated' ? result.results[0] : undefined
  }
  const baseline = score(weapon, confirmations)
  if (!baseline) return { status: 'held', reason: 'baseline' }
  const current = { status: 'compared', baseline, paid: [], heldCount: 0, uncheckedCount: 0 } as const
  if (balance === undefined || !Number.isInteger(balance) || balance < 0 || balance > MAX_ENCHANT_POINT_BALANCE || Object.is(balance, -0))
    return { ...current, pending: 'budget' }
  if (!confirmedUpgrade) return { ...current, pending: 'confirmation' }

  const variants = enumerateEnchantUpgrades(weapon.item, targets, balance)
  if (!variants) return { ...current, pending: 'positions' }
  const options = variants.filter(({ points }) => points > 0)
  const paid: SharpnessPlanRow[] = []
  let heldCount = 0
  const attested = new Map([[armor.item.instanceId, armor.signature]])
  for (const { slots, points, changes } of options.slice(0, MAX_PAID_PLANS)) {
    const [variant] = damageCandidates([{ ...weapon.item, enchantmentSlots: slots }])
    // The new signature is authorized only in this local simulation. No
    // confirmation is stored or transferred back to the user's actual card.
    if (!variant?.projection || variant.projection.level <= baseline.level
      || variant.projection.unchanting !== weapon.projection?.unchanting || variant.projection.committed !== weapon.projection?.committed) {
      heldCount++
      continue
    }
    attested.set(weapon.item.instanceId, variant.signature)
    const hit = score(variant, attested)
    if (hit) paid.push({ points, changes, hit })
    else heldCount++
  }
  paid.sort((a, b) => a.points - b.points)
  return { status: 'compared', baseline, paid, heldCount, uncheckedCount: Math.max(0, options.length - MAX_PAID_PLANS) }
}

export const MAX_SHARPNESS_TARGET_WEAPONS = Math.floor(MAX_DAMAGE_COMBINATIONS / (MAX_PAID_PLANS + 1))
const MAX_TARGET_EXAMPLES = 24

export interface SharpnessTargetInput extends Omit<SharpnessPlanInput, 'weaponId' | 'confirmedUpgrade'> {
  readonly selectedWeapons: ReadonlyMap<string, string>
  readonly fixedArmorId?: string
  readonly fixedWeaponId?: string
  readonly target?: number
}

interface SharpnessTargetRow extends SharpnessPlanRow {
  readonly current: DamageBuild
}

export function searchSharpnessTarget(items: readonly InventoryGridItem[], input: SharpnessTargetInput) {
  const { scenario, selectedWeapons, target, balance } = input
  if (!SHARPNESS_PLAN_ENABLED || !input.confirmedScenario || scenario.attack !== 'melee' || typeof scenario.directCue !== 'boolean'
    || input.fixedWeaponId !== undefined || (input.fixedArmorId !== undefined && input.armorId !== input.fixedArmorId)
    || !selectedWeapons.size || target === undefined || !Number.isFinite(target) || target <= 0
    || (scenario.directCue && (!Number.isSafeInteger(target) || target > 0x7fffffff))
    || balance === undefined || !Number.isInteger(balance) || balance < 0 || balance > MAX_ENCHANT_POINT_BALANCE || Object.is(balance, -0))
    return { status: 'held' } as const

  // Do not project a shortened inventory. Duplicate IDs must stay invalid even
  // when a duplicate falls outside the requested weapon set or attack category.
  const candidates = damageCandidates(items)
  const { armor, candidates: scoped } = resolveDamageEquipmentScope(candidates, 'melee', { armorId: input.armorId })
  if (!armor || !scoped || input.armorConfirmations.get(armor.item.instanceId) !== armor.signature)
    return { status: 'held' } as const
  const weapons = new Map(candidates.filter(({ item, legal }) => legal && isSharpnessPlanWeapon(item))
    .map((candidate) => [candidate.item.instanceId, candidate]))
  let examinedWeapons = 0, heldWeapons = 0, heldPlans = 0, uncheckedPlans = 0, evaluatedPlans = 0
  let minimumPoints: number | undefined
  let minimumCount = 0
  const rows: SharpnessTargetRow[] = []
  const contingentByCost = new Map<number, number>()

  for (const [id, signature] of selectedWeapons) {
    if (examinedWeapons >= MAX_SHARPNESS_TARGET_WEAPONS) break
    examinedWeapons++
    const weapon = weapons.get(id)
    if (!weapon || weapon.signature !== signature) { heldWeapons++; continue }
    const report = compareSharpnessPair(weapon, armor, { ...input, confirmedUpgrade: true })
    if (report.status !== 'compared') { heldWeapons++; continue }
    if (balance > 0 && report.pending) heldWeapons++
    heldPlans += report.heldCount
    uncheckedPlans += report.uncheckedCount
    for (const plan of [{ points: 0, changes: [], hit: report.baseline }, ...report.paid]) {
      const range = scenario.directCue ? plan.hit.hud : plan.hit.raw
      if (!range) { heldPlans++; continue }
      evaluatedPlans++
      const [lo, hi] = range
      if (hi < target) continue
      if (lo < target) {
        contingentByCost.set(plan.points, (contingentByCost.get(plan.points) ?? 0) + 1)
        continue
      }
      if (minimumPoints === undefined || plan.points < minimumPoints) {
        minimumPoints = plan.points
        minimumCount = 0
        rows.length = 0
      }
      if (plan.points === minimumPoints) {
        minimumCount++
        if (rows.length < MAX_TARGET_EXAMPLES) rows.push({ ...plan, current: report.baseline })
      }
    }
  }

  let contingentCount = 0, cheaperContingent = 0
  for (const [points, count] of contingentByCost) {
    contingentCount += count
    if (minimumPoints === undefined || points < minimumPoints) cheaperContingent += count
  }
  return {
    status: 'compared', minimumPoints, minimumCount, rows, evaluatedPlans, heldWeapons, heldPlans, uncheckedPlans,
    uncheckedWeapons: selectedWeapons.size - examinedWeapons, contingentCount, cheaperContingent,
  } as const
}
