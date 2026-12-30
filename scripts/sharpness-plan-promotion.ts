import assert from 'node:assert/strict'
import coverage from '../research/runtime/sharpness-plan-coverage.json' with { type: 'json' }
import bundleRecord from '../research/runtime/sharpness-plan-bundle.json' with { type: 'json' }
import { DAMAGE_COMPOSITION_SCOPE } from '../src/domain/damageComposition.ts'
import {
  SHARPNESS_PLAN_CLAIMS, SHARPNESS_PLAN_ENABLED, SHARPNESS_PLAN_REVISION, SHARPNESS_PLAN_SURFACE, SHARPNESS_PLAN_WEAPONS,
} from '../src/core/purpose/sharpnessPlanSupport.ts'
import { PROMOTION_ARTIFACT_KINDS, type PromotionArtifact, type RuntimePromotionManifest } from '../src/research/runtimePromotion.ts'
import { readPromotionPin } from './runtime-native-promotion.ts'

const paths = {
  runtime: 'src/core/purpose/sharpnessPlan.ts',
  'support-manifest': 'research/runtime/sharpness-plan-support.json',
  explanation: 'docs/sharpness-single-hit-plan.md',
  coverage: 'research/runtime/sharpness-plan-coverage.json',
  regression: 'e2e/sharpness-plan.spec.ts',
} as const
const dependencies = [
  'src/core/purpose/sharpnessPlanSupport.ts', 'src/core/purpose/damageEquipmentScope.ts', 'src/screens/damagePresentation.ts',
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
  'e2e/damage-composition.spec.ts', 'e2e/recovery-composition.spec.ts', 'e2e/required-damage-equipment.spec.ts', 'e2e/damage-exclusion-comparison.spec.ts',
]

function validatePins(pins: readonly PromotionArtifact[], expected: readonly string[]) {
  const paths = pins.map(({ path }) => path)
  assert.equal(new Set(paths).size, paths.length, 'Duplicate Sharpness plan pin')
  assert(expected.every((path) => paths.includes(path)), 'Sharpness plan pin paths incomplete')
  for (const pin of pins) readPromotionPin(pin)
}

export function requireSharpnessPlanPromotion(manifest: RuntimePromotionManifest) {
  assert.equal(bundleRecord.schemaVersion, 1, 'Unknown Sharpness plan bundle schema')
  const bundle = bundleRecord.bundle
  assert(SHARPNESS_PLAN_ENABLED, 'Sharpness plan requires its exact support scope and active parent grants')
  assert.deepEqual(coverage, {
    schemaVersion: 1, revision: SHARPNESS_PLAN_REVISION, surface: SHARPNESS_PLAN_SURFACE, equipmentIds: SHARPNESS_PLAN_WEAPONS,
    comparison: 'one confirmed owned weapon and one confirmed armor under the same primary Lunge scenario',
    enchant: 'sharpness', positionCount: 9, extraPointBudget: [0, 1000], catalogEquipmentAdded: 0, nativeClaimsAdded: 0, savedFieldsAdded: 0,
  }, 'Sharpness plan coverage drift')
  assert.equal(bundle.revision, SHARPNESS_PLAN_REVISION)
  assert.equal(bundle.surface, SHARPNESS_PLAN_SURFACE)
  assert.equal(bundle.rollback.strategy, 'revert-commit')
  assert(bundle.rollback.note.trim())
  assert.deepEqual(bundle.claims, SHARPNESS_PLAN_CLAIMS)
  for (const id of SHARPNESS_PLAN_CLAIMS) {
    assert(manifest.candidates.some((claim) => claim.targetId === id && claim.eligibility.status === 'eligible')
      && manifest.promotions.some((promotion) => promotion.targetId === id && promotion.supportLevel === 'limited'),
    `Sharpness plan parent is not adopted and promoted: ${id}`)
  }
  const { review, regression } = bundle
  assert.deepEqual(review.scope, DAMAGE_COMPOSITION_SCOPE)
  assert(review.decision === 'accepted' && review.reviewer.trim() && review.implementer.trim()
    && review.reviewer !== review.implementer && Number.isFinite(Date.parse(review.reviewedAt)),
  'Independent Sharpness plan review required')
  validatePins(review.evidence, reviewPaths)
  for (const kind of PROMOTION_ARTIFACT_KINDS) {
    const pin = bundle.artifacts[kind]
    assert.equal(pin.path, paths[kind], 'Sharpness plan artifact path drift')
    readPromotionPin(pin)
  }
  assert(regression.harness === 'playwright-chromium' && regression.author.trim() && regression.runner.trim()
    && ![review.reviewer, review.implementer].includes(regression.author)
    && ![review.reviewer, review.implementer].includes(regression.runner)
    && Number.isFinite(Date.parse(regression.passedAt)) && Number.isSafeInteger(regression.testsPassed)
    && regression.testsPassed > 0, 'Independent Sharpness plan Product regression required')
  validatePins(regression.testedArtifacts, productPaths)
}
