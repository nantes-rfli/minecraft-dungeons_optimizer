import support from '../../research/runtime/ranged-custom-magnitude-support.json' with { type: 'json' }
import {
  calculateRangedCustomMagnitudeNative, isReviewedRangedMagnitudeId, RANGED_CUSTOM_MAGNITUDE_MODES,
  type RangedCustomMagnitudeRequest,
} from '../domain/rangedCustomMagnitude.ts'

type RangedMagnitudeId = keyof typeof RANGED_CUSTOM_MAGNITUDE_MODES
type ShotMode = (typeof RANGED_CUSTOM_MAGNITUDE_MODES)[RangedMagnitudeId][number]

interface RangedMagnitudeGrant {
  readonly id: RangedMagnitudeId
  readonly name: string
  readonly modes: readonly ShotMode[]
  readonly claimId: string
}

export const RANGED_CUSTOM_MAGNITUDE_GRANTS = support.entries as readonly RangedMagnitudeGrant[]

export function calculateRangedCustomMagnitude(request: RangedCustomMagnitudeRequest) {
  if (isReviewedRangedMagnitudeId(request.rangedId)
    && !RANGED_CUSTOM_MAGNITUDE_GRANTS.some((grant) => grant.id === request.rangedId)) {
    return { state: 'unknown', reason: 'claim-not-promoted' } as const
  }
  return calculateRangedCustomMagnitudeNative(request)
}
