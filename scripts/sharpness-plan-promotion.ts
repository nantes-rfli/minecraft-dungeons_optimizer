import assert from 'node:assert/strict'
import coverage from '../research/runtime/sharpness-plan-coverage.json' with { type: 'json' }
import bundleRecord from '../research/runtime/sharpness-plan-bundle.json' with { type: 'json' }
import {
  SHARPNESS_PLAN_CLAIMS, SHARPNESS_PLAN_ENABLED, SHARPNESS_PLAN_REVISION, SHARPNESS_PLAN_SURFACE, SHARPNESS_PLAN_WEAPONS,
} from '../src/core/purpose/sharpnessPlanSupport.ts'
import type { RuntimePromotionManifest } from '../src/research/runtimePromotion.ts'
import { requireLimitedDamageCompositionBundle } from './limited-damage-composition-bundle.ts'

const paths = {
  runtime: 'src/core/purpose/sharpnessPlan.ts',
  'support-manifest': 'research/runtime/sharpness-plan-support.json',
  explanation: 'docs/sharpness-single-hit-plan.md',
  coverage: 'research/runtime/sharpness-plan-coverage.json',
  regression: 'e2e/sharpness-plan.spec.ts',
} as const
const dependencies = [
  'src/core/purpose/sharpnessPlanSupport.ts', 'src/core/purpose/damageEquipmentScope.ts', 'src/screens/damagePresentation.ts', 'src/screens/SharpnessCardSlots.tsx', 'src/screens/InventorySharpnessTarget.tsx',
  'src/core/purpose/damageComposition.ts', 'src/core/purpose/damageCompositionSupport.ts',
  'src/core/purpose/enchantComposition.ts', 'src/core/purpose/enchantCompositionSupport.ts',
  'src/domain/damageComposition.ts', 'src/domain/enchantComposition.ts',
  'research/runtime/damage-composition-support.json', 'research/runtime/enchant-composition-support.json',
]
const reviewPaths = [paths.runtime, paths.explanation, paths['support-manifest'], ...dependencies]
const productPaths = [
  paths.runtime, paths['support-manifest'], paths.regression,
  ...dependencies.filter((path) => path !== 'research/runtime/enchant-composition-support.json'),
  'src/core/purpose/purposeLoadouts.ts',
  'src/screens/InventorySharpnessPlan.tsx', 'src/screens/InventoryDamageComposition.tsx', 'src/screens/InventoryDamageExclusion.tsx', 'src/screens/InventoryPurposePage.tsx',
  'src/inventory/gridPresentation.ts', 'playwright.config.ts',
  'e2e/damage-composition.spec.ts', 'e2e/recovery-composition.spec.ts', 'e2e/required-damage-equipment.spec.ts', 'e2e/damage-exclusion-comparison.spec.ts', 'e2e/sharpness-budget-target.spec.ts',
]

export function requireSharpnessPlanPromotion(manifest: RuntimePromotionManifest) {
  assert(SHARPNESS_PLAN_ENABLED, 'Sharpness plan requires its exact support scope and active parent grants')
  assert.deepEqual(coverage, {
    schemaVersion: 1, revision: SHARPNESS_PLAN_REVISION, surface: SHARPNESS_PLAN_SURFACE, equipmentIds: SHARPNESS_PLAN_WEAPONS,
    comparison: 'one confirmed owned weapon and one confirmed armor under the same primary Lunge scenario',
    targetSearch: { sameConfirmedArmor: true, maxWeapons: 781, maxExamples: 24, guarantee: 'lower-endpoint-at-least-target' },
    enchant: 'sharpness', positionCount: 9, extraPointBudget: [0, 1000], catalogEquipmentAdded: 0, nativeClaimsAdded: 0, savedFieldsAdded: 0,
  }, 'Sharpness plan coverage drift')
  requireLimitedDamageCompositionBundle(manifest, bundleRecord, {
    revision: SHARPNESS_PLAN_REVISION, surface: SHARPNESS_PLAN_SURFACE, claims: SHARPNESS_PLAN_CLAIMS, paths, reviewPaths, productPaths,
  })
}
