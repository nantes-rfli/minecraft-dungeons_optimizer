import { getEquipmentCatalogEntry } from '../../data/equipmentCatalog'
import { damageFromBits, type DamageMeleeId } from '../../domain/damageComposition'
import type { InventoryGridItem } from '../../inventory/gridPresentation'
import { damageCandidates, damageHitNative, searchDamageComposition, type DamageScenario } from './damageComposition'
import { resolveDamageEquipmentScope, type RequiredDamageEquipment } from './damageEquipmentScope'
import { DAMAGE_TRIAL_ENABLED, DAMAGE_TRIAL_WEAPONS } from './damageTrialSupport'
import { aggregateNativeEnchantments, enumerateNativeEnchantments } from './enchantComposition'
import { loadoutEquipmentIssue } from './purposeLoadouts'

interface TrialContext {
  readonly current: Readonly<Required<RequiredDamageEquipment>>
  readonly required?: RequiredDamageEquipment
  readonly scenario: DamageScenario
  readonly confirmed: boolean
  readonly confirmations: ReadonlyMap<string, string>
  readonly armorConfirmations: ReadonlyMap<string, string>
}

const held = { status: 'held' } as const
const fixedEffect = { 'soul-knife': undefined, 'eternal-knife': 'soul-siphon', truthseeker: 'committed' } satisfies Record<DamageMeleeId, string | undefined>

function readTrial(input: unknown) {
  if (!input || typeof input !== 'object' || Object.getPrototypeOf(input) !== Object.prototype
    || Reflect.ownKeys(input).length !== 3
    || !['catalogId', 'sharpnessTier', 'confirmed'].every((key) => Object.hasOwn(input, key))) return
  const { catalogId, sharpnessTier, confirmed } = input as Record<string, unknown>
  const id = DAMAGE_TRIAL_WEAPONS.find((id) => id === catalogId)
  if (!id || confirmed !== true || Object.is(sharpnessTier, -0)
    || (sharpnessTier !== 0 && sharpnessTier !== 1 && sharpnessTier !== 2 && sharpnessTier !== 3)) return
  return { id, sharpnessTier } as const
}

export function compareDamageTrial(inventory: readonly InventoryGridItem[], trial: unknown, context: TrialContext) {
  const { current, required, scenario, confirmed, confirmations, armorConfirmations } = context
  if (!DAMAGE_TRIAL_ENABLED || scenario.attack !== 'melee' || required?.weaponId !== undefined
    || (required?.armorId !== undefined && required.armorId !== current.armorId)) return held
  const selection = readTrial(trial)
  if (!selection) return held

  const { id, sharpnessTier } = selection
  const catalog = getEquipmentCatalogEntry('melee', id)
  const expected = fixedEffect[id]
  if (!catalog || catalog.intrinsicProperties.length !== 0 || catalog.builtInEnchantments.length !== (expected ? 1 : 0)
    || (expected && !catalog.builtInEnchantments.some((effect) => effect.enchantmentId === expected && effect.tier === 1))) return held
  if (loadoutEquipmentIssue({ kind: 'trial', category: 'melee', equipmentId: id,
    enchantments: sharpnessTier === 0 ? [] : [{ enchantmentId: 'sharpness', tier: sharpnessTier }] })) return held

  const scoped = resolveDamageEquipmentScope(damageCandidates(inventory), 'melee', current)
  if (!scoped.candidates || !scoped.weapon || !scoped.armor) return held
  const before = searchDamageComposition(scoped.candidates, scenario, confirmed, confirmations, armorConfirmations, new Map())
  if (before.status !== 'evaluated' || !before.results[0]) return held

  const records = enumerateNativeEnchantments({
    generated: sharpnessTier === 0 ? [] : [[1, sharpnessTier, 0, 0]], permanent: [], gilded: false,
  })
  if (records.status !== 'known') return held
  const aggregate = aggregateNativeEnchantments({
    incoming: records.value.rows.map(([id, level, source]) => [id, level, source]), instance: 1, existing: [],
  })
  if (aggregate.status !== 'known') return held
  const active = aggregate.value.objects
  if (active.length !== (sharpnessTier === 0 ? 0 : 1) || (active[0] && (active[0][0] !== 1 || active[0][1] !== sharpnessTier))) return held

  // This limited trial has at most one attack record and one pre-modifier, so
  // every admitted order is equivalent on the trial side. The baseline keeps
  // its original bounded range even when it contains two pre-modifiers.
  const currentBuild = before.results[0]
  const hit = damageHitNative({
    attack: 'melee', base: 140, itemPowerMagnitude: currentBuild.mRange[0], increase: scenario.increase, directCue: scenario.directCue,
    records: active.map(([, level]) => ({ kind: 'sharpness', level, qualified: true })),
    preModifiers: id === 'truthseeker' ? [{ kind: 'committed', current: scenario.current, maximum: scenario.maximum }] : [],
  })
  if (hit.status !== 'known') return held
  return {
    status: 'compared', current: currentBuild, trial: { id, name: catalog.name.ja ?? catalog.name.en,
      raw: -damageFromBits(hit.value.signedCustomBits), hud: hit.value.hudInteger },
  } as const
}
