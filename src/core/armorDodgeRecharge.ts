import support from '../../research/runtime/armor-dodge-recharge-support.json' with { type: 'json' }
import {
  ARMOR_DODGE_RECHARGE_IDS, ARMOR_DODGE_RECHARGE_SCOPE, calculateArmorDodgeRechargeNative,
  type ArmorDodgeRechargeRequest,
} from '../domain/armorDodgeRecharge.ts'

interface ArmorDodgeRechargeGrant {
  readonly id: (typeof ARMOR_DODGE_RECHARGE_IDS)[number]
  readonly name: string
  readonly claimId: string
}

export { ARMOR_DODGE_RECHARGE_SCOPE }
export const ARMOR_DODGE_RECHARGE_GRANTS = support.entries as readonly ArmorDodgeRechargeGrant[]

export function calculateArmorDodgeRecharge(request: ArmorDodgeRechargeRequest) {
  if (ARMOR_DODGE_RECHARGE_IDS.some((id) => id === request.armorId)
    && !ARMOR_DODGE_RECHARGE_GRANTS.some((grant) => grant.id === request.armorId)) {
    return { state: 'unknown', reason: 'claim-not-promoted' } as const
  }
  return calculateArmorDodgeRechargeNative(request)
}
