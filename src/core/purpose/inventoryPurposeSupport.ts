import support from '../../../research/runtime/inventory-purpose-support.json' with { type: 'json' }
import { CARD_EFFECT_GRANTS } from './cardEffectSupport.ts'

export const INVENTORY_PURPOSE_REVISION = 'owned-card-purpose-inventory-v1'
export const INVENTORY_PURPOSE_SURFACE = '/purpose/inventory'
export const INVENTORY_PURPOSE_EFFECTS = support.schemaVersion === 1 && support.revision === INVENTORY_PURPOSE_REVISION
  && Array.isArray(support.effectIds)
  ? CARD_EFFECT_GRANTS.filter((effectId) => (support.effectIds as readonly string[]).includes(effectId))
  : []
