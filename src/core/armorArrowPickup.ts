import support from '../../research/runtime/armor-arrow-pickup-support.json' with { type: 'json' }
import {
  ARMOR_ARROW_PICKUP_SCOPE,
  calculateArmorArrowPickupNative,
  type ArmorArrowPickupId, type ArmorArrowPickupRequest,
} from '../domain/armorArrowPickup.ts'

interface ArmorArrowPickupGrant {
  readonly id: ArmorArrowPickupId
  readonly name: string
  readonly claimId: string
}

export { ARMOR_ARROW_PICKUP_SCOPE }
export const ARMOR_ARROW_PICKUP_GRANTS = support.entries as readonly ArmorArrowPickupGrant[]

export function calculateArmorArrowPickup(request: ArmorArrowPickupRequest) {
  const result = calculateArmorArrowPickupNative(request)
  if (result.state !== 'known') return result
  if (!ARMOR_ARROW_PICKUP_GRANTS.some((grant) => grant.id === request.armorId)) {
    return { state: 'unknown', reason: 'claim-not-promoted' } as const
  }
  return result
}
