import support from '../../research/runtime/melee-primary-lunge-support.json' with { type: 'json' }
import {
  calculateMeleePrimaryLungeNative, isMeleePrimaryLungeId, type MeleePrimaryLungeId, type MeleePrimaryLungeRequest,
} from '../domain/meleePrimaryLunge.ts'

interface MeleePrimaryLungeGrant {
  readonly id: MeleePrimaryLungeId
  readonly name: string
  readonly claimId: string
}

export const MELEE_PRIMARY_LUNGE_GRANTS = support.entries as readonly MeleePrimaryLungeGrant[]

export function calculateMeleePrimaryLunge(request: MeleePrimaryLungeRequest) {
  if (isMeleePrimaryLungeId(request.meleeId) && !MELEE_PRIMARY_LUNGE_GRANTS.some((grant) => grant.id === request.meleeId)) {
    return { state: 'unknown', reason: 'claim-not-promoted' } as const
  }
  return calculateMeleePrimaryLungeNative(request)
}
