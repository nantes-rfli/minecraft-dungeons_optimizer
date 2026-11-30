import support from '../../research/runtime/qualified-item-cooldown-support.json' with { type: 'json' }
import {
  QUALIFIED_ITEM_COOLDOWN_IDS, QUALIFIED_ITEM_COOLDOWN_SCOPE, calculateQualifiedItemCooldownNative,
  type QualifiedItemCooldownRequest,
} from '../domain/qualifiedItemCooldown.ts'

interface CooldownGrant {
  readonly id: (typeof QUALIFIED_ITEM_COOLDOWN_IDS)[number]
  readonly name: string
  readonly claimId: string
}

export { QUALIFIED_ITEM_COOLDOWN_SCOPE }
export const QUALIFIED_ITEM_COOLDOWN_GRANTS = support.entries as readonly CooldownGrant[]

export function calculateQualifiedItemCooldown(request: QualifiedItemCooldownRequest) {
  if (QUALIFIED_ITEM_COOLDOWN_IDS.some((id) => id === request.artifactId)
    && !QUALIFIED_ITEM_COOLDOWN_GRANTS.some((grant) => grant.id === request.artifactId)) {
    return { state: 'unknown', reason: 'claim-not-promoted' } as const
  }
  return calculateQualifiedItemCooldownNative(request)
}
