import support from '../../research/runtime/shadow-manual-cancel-support.json' with { type: 'json' }
import { calculateShadowManualCancelNative, type ShadowManualCancelRequest } from '../domain/shadowManualCancel.ts'

export const SHADOW_MANUAL_CANCEL_GRANT = support.claimId ? support : null

export function calculateShadowManualCancel(request: ShadowManualCancelRequest) {
  if (!SHADOW_MANUAL_CANCEL_GRANT) return { state: 'unknown', reason: 'claim-not-promoted' } as const
  return calculateShadowManualCancelNative(request)
}
