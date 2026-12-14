import support from '../../../research/runtime/card-effect-purpose-support.json' with { type: 'json' }
import { CARD_EFFECT_IDS, CARD_EFFECTS, PUBLISHED_ARTIFACT_COOLDOWN } from '../../domain/equipmentCardEffects.ts'

export const CARD_EFFECT_REVISION = 'equipment-card-effect-v1'
export const CARD_EFFECT_SURFACE = '/purpose/card'
export const CARD_EFFECT_GRANTS = support.schemaVersion === 1 && support.revision === CARD_EFFECT_REVISION
  ? CARD_EFFECT_IDS.filter((effectId) => (support.effectIds as readonly string[]).includes(effectId)) : []

export const HAS_PUBLISHED_ARTIFACT_COOLDOWN = CARD_EFFECT_GRANTS.includes(PUBLISHED_ARTIFACT_COOLDOWN)

export const CARD_COMPARISON_REVISION = 'declared-card-effects-v1'
const comparison = (support as { comparison?: { revision: string; effectIds: readonly string[] } }).comparison
export const CARD_COMPARISON_EFFECTS = comparison?.revision === CARD_COMPARISON_REVISION && Array.isArray(comparison.effectIds)
  ? CARD_EFFECT_GRANTS.filter((effectId) => comparison.effectIds.includes(effectId)) : []

export const CARD_SINGLE_SEAT_COMPARISON_REVISION = 'same-enchantment-tier-v1'
const singleSeatComparison = (support as { singleSeatComparison?: { revision: string; effectIds: readonly string[] } }).singleSeatComparison
export const CARD_SINGLE_SEAT_EFFECTS = singleSeatComparison?.revision === CARD_SINGLE_SEAT_COMPARISON_REVISION && Array.isArray(singleSeatComparison.effectIds)
  ? CARD_COMPARISON_EFFECTS.filter((id) => {
    const effect = CARD_EFFECTS[id]
    return 'enchantment' in effect && !('fixedOnly' in effect) && singleSeatComparison.effectIds.includes(id)
  }) : []
