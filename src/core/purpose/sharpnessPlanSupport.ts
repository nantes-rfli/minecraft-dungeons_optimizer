import support from '../../../research/runtime/sharpness-plan-support.json' with { type: 'json' }
import { isDamageMeleeId } from '../../domain/damageComposition.ts'
import { DAMAGE_COMPOSITION_GRANTS } from './damageCompositionSupport.ts'
import { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport.ts'

export const SHARPNESS_PLAN_REVISION = 'sharpness-single-hit-plan-v1'
export const SHARPNESS_PLAN_SURFACE = '/purpose/inventory'
export const SHARPNESS_PLAN_CLAIMS = [
  'enchant.equipment.enumerated-records',
  'enchant.equipment.normal-context-aggregation',
  'enchant.selection.next-normal-tier',
  'damage.composition.coefficient',
  'damage.composition.signed-hit',
] as const
export const SHARPNESS_PLAN_WEAPONS = ['soul-knife', 'eternal-knife', 'truthseeker'] as const
const parents = [
  ENCHANT_COMPOSITION_GRANTS.enumeration, ENCHANT_COMPOSITION_GRANTS.aggregation, ENCHANT_COMPOSITION_GRANTS.selection,
  DAMAGE_COMPOSITION_GRANTS.coefficient, DAMAGE_COMPOSITION_GRANTS.hit,
]

export function hasSharpnessPlanGrant(manifest: unknown) {
  const value = manifest as Partial<typeof support> | null | undefined
  return value?.schemaVersion === 1 && value.revision === SHARPNESS_PLAN_REVISION && value.surface === SHARPNESS_PLAN_SURFACE
    && Array.isArray(value.claims) && value.claims.length === SHARPNESS_PLAN_CLAIMS.length
    && Array.isArray(value.equipmentIds) && value.equipmentIds.length === SHARPNESS_PLAN_WEAPONS.length
    && SHARPNESS_PLAN_WEAPONS.every((id, index) => value.equipmentIds?.[index] === id && isDamageMeleeId(id))
    && SHARPNESS_PLAN_CLAIMS.every((claim, index) => value.claims?.[index] === claim && parents[index] === claim)
}

export const SHARPNESS_PLAN_ENABLED = hasSharpnessPlanGrant(support)
