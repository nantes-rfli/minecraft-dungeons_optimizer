import support from '../../../research/runtime/inventory-purpose-support.json' with { type: 'json' }
import { OBSERVED_ARMOR_CARD_HEALTH, MELEE_CARD_DAMAGE, RANGED_CARD_DAMAGE } from '../../domain/equipmentCardEffects.ts'
import { CARD_COMPARISON_EFFECTS, CARD_EFFECT_GRANTS } from './cardEffectSupport.ts'

export const INVENTORY_PURPOSE_REVISION = 'owned-card-purpose-inventory-v1'
export const INVENTORY_PURPOSE_SURFACE = '/purpose/inventory'
export const INVENTORY_PURPOSE_EFFECTS = support.schemaVersion === 1 && support.revision === INVENTORY_PURPOSE_REVISION
  && Array.isArray(support.effectIds)
  ? CARD_EFFECT_GRANTS.filter((effectId) => (support.effectIds as readonly string[]).includes(effectId))
  : []

export const OWNED_CARD_DIFFERENCE_REVISION = 'owned-card-difference-v1'
export const OWNED_CARD_DIFFERENCE_AXES = [MELEE_CARD_DAMAGE, RANGED_CARD_DAMAGE, OBSERVED_ARMOR_CARD_HEALTH] as const
type OwnedCardDifferenceEffect = (typeof OWNED_CARD_DIFFERENCE_AXES)[number]
const difference = (support as { cardDifference?: { revision?: unknown; effectIds?: unknown } }).cardDifference
export const OWNED_CARD_DIFFERENCE_EFFECTS: readonly OwnedCardDifferenceEffect[] =
  difference?.revision === OWNED_CARD_DIFFERENCE_REVISION && Array.isArray(difference.effectIds)
    && difference.effectIds.length === OWNED_CARD_DIFFERENCE_AXES.length
    && OWNED_CARD_DIFFERENCE_AXES.every((id) => (difference.effectIds as unknown[]).includes(id))
    ? OWNED_CARD_DIFFERENCE_AXES.filter((id) => INVENTORY_PURPOSE_EFFECTS.includes(id) && CARD_COMPARISON_EFFECTS.includes(id))
    : []
