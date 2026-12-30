import type { InventoryGridItem } from '../../inventory/gridPresentation'
import { damageCandidates, searchDamageComposition, type DamageBuild, type DamageScenario } from './damageComposition'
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
  const { scenario, confirmedScenario, confirmations, armorConfirmations, balance, confirmedUpgrade } = input
  if (scenario.attack !== 'melee') return { status: 'held', reason: 'scope' }

  // Use the original inventory so a hypothetical copy cannot bypass duplicate,
  // identity, effect, or exact-card confirmation checks on the owned item.
  const { candidates, weapon, armor } = resolveDamageEquipmentScope(damageCandidates(items), 'melee', input)
  if (!weapon || !armor || !isSharpnessPlanWeapon(weapon.item)) return { status: 'held', reason: 'scope' }
  if (!candidates) return { status: 'held', reason: 'baseline' }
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
  const attested = new Map(confirmations)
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
