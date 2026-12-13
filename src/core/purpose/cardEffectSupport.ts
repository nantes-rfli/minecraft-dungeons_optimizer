import support from '../../../research/runtime/card-effect-purpose-support.json' with { type: 'json' }
import { CARD_EFFECT_IDS } from '../../domain/equipmentCardEffects.ts'

export const CARD_EFFECT_REVISION = 'equipment-card-effect-v1'
export const CARD_EFFECT_SURFACE = '/purpose/card'
export const CARD_EFFECT_GRANTS = support.schemaVersion === 1 && support.revision === CARD_EFFECT_REVISION
  ? CARD_EFFECT_IDS.filter((effectId) => (support.effectIds as readonly string[]).includes(effectId)) : []
