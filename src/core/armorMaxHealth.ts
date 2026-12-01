import support from '../../research/runtime/armor-max-health-support.json' with { type: 'json' }
import {
  ARMOR_MAX_HEALTH_IDS, ARMOR_MAX_HEALTH_PROVIDER, ARMOR_MAX_HEALTH_SCOPE, calculateArmorMaxHealthNative,
  type ArmorMaxHealthRequest,
} from '../domain/armorMaxHealth.ts'

interface ArmorMaxHealthGrant {
  readonly id: (typeof ARMOR_MAX_HEALTH_IDS)[number]
  readonly name: string
  readonly claimId: string
}

export { ARMOR_MAX_HEALTH_PROVIDER, ARMOR_MAX_HEALTH_SCOPE }
export const ARMOR_MAX_HEALTH_GRANTS = support.entries as readonly ArmorMaxHealthGrant[]

export function calculateArmorMaxHealth(request: ArmorMaxHealthRequest) {
  if (ARMOR_MAX_HEALTH_IDS.some((id) => id === request.armorId)
    && !ARMOR_MAX_HEALTH_GRANTS.some((grant) => grant.id === request.armorId)) {
    return { state: 'unknown', reason: 'claim-not-promoted' } as const
  }
  return calculateArmorMaxHealthNative(request)
}
