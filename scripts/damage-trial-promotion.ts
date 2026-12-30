import assert from 'node:assert/strict'
import coverage from '../research/runtime/damage-trial-coverage.json' with { type: 'json' }
import bundle from '../research/runtime/damage-trial-bundle.json' with { type: 'json' }
import { DAMAGE_TRIAL_CLAIMS, DAMAGE_TRIAL_ENABLED, DAMAGE_TRIAL_REVISION, DAMAGE_TRIAL_SURFACE, DAMAGE_TRIAL_WEAPONS } from '../src/core/purpose/damageTrialSupport.ts'
import type { RuntimePromotionManifest } from '../src/research/runtimePromotion.ts'
import { requireLimitedDamageCompositionBundle } from './limited-damage-composition-bundle.ts'

const paths = {
  runtime: 'src/core/purpose/damageTrial.ts',
  'support-manifest': 'research/runtime/damage-trial-support.json',
  explanation: 'docs/damage-trial.md',
  coverage: 'research/runtime/damage-trial-coverage.json',
  regression: 'e2e/damage-trial.spec.ts',
} as const
const dependencies = [
  'src/core/purpose/damageTrialSupport.ts', 'src/core/purpose/damageEquipmentScope.ts', 'src/core/purpose/purposeLoadouts.ts',
  'src/core/purpose/damageComposition.ts', 'src/core/purpose/damageCompositionSupport.ts',
  'src/core/purpose/enchantComposition.ts', 'src/core/purpose/enchantCompositionSupport.ts',
  'src/core/meleePrimaryLunge.ts', 'src/domain/damageComposition.ts', 'src/domain/enchantComposition.ts',
  'research/runtime/damage-composition-support.json', 'research/runtime/enchant-composition-support.json',
  'research/runtime/melee-primary-lunge-support.json', 'src/data/equipmentCatalog.ts',
]

export function requireDamageTrialPromotion(manifest: RuntimePromotionManifest) {
  assert(DAMAGE_TRIAL_ENABLED, 'Damage trial requires its exact support scope and active parent grants')
  assert.deepEqual(coverage, {
    schemaVersion: 1, revision: DAMAGE_TRIAL_REVISION, surface: DAMAGE_TRIAL_SURFACE, equipmentIds: DAMAGE_TRIAL_WEAPONS,
    trial: 'ungilded primary Lunge with explicit no normal choice or one normal Sharpness tier',
    comparison: 'one evaluated melee pair and the same confirmed armor under the same primary Lunge scenario',
    sharpnessTiers: [0, 1, 2, 3], catalogEquipmentAdded: 0, nativeClaimsAdded: 0, savedFieldsAdded: 0,
  }, 'Damage trial coverage drift')
  requireLimitedDamageCompositionBundle(manifest, bundle, {
    revision: DAMAGE_TRIAL_REVISION, surface: DAMAGE_TRIAL_SURFACE, claims: DAMAGE_TRIAL_CLAIMS, paths,
    reviewPaths: [...dependencies, paths.runtime, paths.explanation, paths['support-manifest']],
    productPaths: [...dependencies, paths.runtime, paths.regression, paths['support-manifest'], 'playwright.config.ts',
      'src/screens/InventoryDamageTrial.tsx', 'src/screens/InventoryDamageComposition.tsx', 'src/screens/damagePresentation.ts'],
  })
}
