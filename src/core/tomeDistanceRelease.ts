import support from '../../research/runtime/tome-distance-release-support.json' with { type: 'json' }
import { calculateTomeDistanceReleaseNative, type TomeDistanceReleaseRequest } from '../domain/tomeDistanceRelease.ts'

export const TOME_DISTANCE_RELEASE_GRANT = support.claimId ? support : null

export function calculateTomeDistanceRelease(request: TomeDistanceReleaseRequest) {
  if (!TOME_DISTANCE_RELEASE_GRANT) return { state: 'unknown', reason: 'claim-not-promoted' } as const
  return calculateTomeDistanceReleaseNative(request)
}
