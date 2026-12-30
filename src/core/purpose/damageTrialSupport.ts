import support from '../../../research/runtime/damage-trial-support.json' with { type: 'json' }
import { isDamageMeleeId } from '../../domain/damageComposition.ts'
import { MELEE_PRIMARY_LUNGE_GRANTS } from '../meleePrimaryLunge.ts'
import { DAMAGE_COMPOSITION_GRANTS } from './damageCompositionSupport.ts'
import { ENCHANT_COMPOSITION_GRANTS } from './enchantCompositionSupport.ts'

export const DAMAGE_TRIAL_REVISION = 'primary-lunge-trial-v1'
export const DAMAGE_TRIAL_SURFACE = '/purpose/inventory'
export const DAMAGE_TRIAL_WEAPONS = ['soul-knife', 'eternal-knife', 'truthseeker'] as const
export const DAMAGE_TRIAL_CLAIMS = [
  'enchant.equipment.enumerated-records',
  'enchant.equipment.normal-context-aggregation',
  'damage.composition.coefficient',
  'damage.composition.signed-hit',
  'melee.soul-knife.ordinary-primary-lunge-custom-magnitude',
  'melee.eternal-knife.ordinary-primary-lunge-custom-magnitude',
  'melee.truthseeker.ordinary-primary-lunge-custom-magnitude',
] as const

const parents = [
  ENCHANT_COMPOSITION_GRANTS.enumeration, ENCHANT_COMPOSITION_GRANTS.aggregation,
  DAMAGE_COMPOSITION_GRANTS.coefficient, DAMAGE_COMPOSITION_GRANTS.hit,
  ...DAMAGE_TRIAL_WEAPONS.map((id) => MELEE_PRIMARY_LUNGE_GRANTS.find((entry) => entry.id === id)?.claimId),
]

export function hasDamageTrialGrant(manifest: unknown) {
  const value = manifest as Partial<typeof support> | null | undefined
  return value?.schemaVersion === 1 && value.revision === DAMAGE_TRIAL_REVISION && value.surface === DAMAGE_TRIAL_SURFACE
    && Array.isArray(value.equipmentIds) && value.equipmentIds.length === DAMAGE_TRIAL_WEAPONS.length
    && DAMAGE_TRIAL_WEAPONS.every((id, index) => value.equipmentIds?.[index] === id && isDamageMeleeId(id))
    && Array.isArray(value.claims) && value.claims.length === DAMAGE_TRIAL_CLAIMS.length
    && DAMAGE_TRIAL_CLAIMS.every((id, index) => value.claims?.[index] === id && parents[index] === id)
}

export const DAMAGE_TRIAL_ENABLED = hasDamageTrialGrant(support)
