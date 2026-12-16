import support from '../../../research/runtime/loadout-purpose-support.json' with { type: 'json' }
import { INVENTORY_PURPOSE_EFFECTS } from './inventoryPurposeSupport.ts'

export const LOADOUT_PURPOSE_REVISION = 'owned-card-loadouts-v1'
export const LOADOUT_PURPOSE_EFFECTS = support.schemaVersion === 1 && support.revision === LOADOUT_PURPOSE_REVISION
  && Array.isArray(support.effectIds)
  ? INVENTORY_PURPOSE_EFFECTS.filter((id) => (support.effectIds as readonly string[]).includes(id))
  : []
