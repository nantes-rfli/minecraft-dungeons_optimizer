import support from '../../research/runtime/gong-search-radius-support.json' with { type: 'json' }
import { calculateGongSearchRadiusNative, type GongSearchRadiusRequest } from '../domain/gongSearchRadius.ts'

export const GONG_SEARCH_RADIUS_GRANT = support.claimId ? support : null

export function calculateGongSearchRadius(request: GongSearchRadiusRequest) {
  if (!GONG_SEARCH_RADIUS_GRANT) return { state: 'unknown', reason: 'claim-not-promoted' } as const
  return calculateGongSearchRadiusNative(request)
}
