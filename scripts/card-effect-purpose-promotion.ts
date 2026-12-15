import assert from 'node:assert/strict'
import support from '../research/runtime/card-effect-purpose-support.json' with { type: 'json' }
import coverage from '../research/runtime/card-effect-purpose-coverage.json' with { type: 'json' }
import adoption from '../research/runtime/card-effect-purpose-review.json' with { type: 'json' }
import product from '../research/runtime/card-effect-purpose-bundle.json' with { type: 'json' }
import { CARD_COMPARISON_EFFECTS, CARD_COMPARISON_REVISION, CARD_EFFECT_GRANTS, CARD_EFFECT_REVISION, CARD_EFFECT_SURFACE, CARD_SINGLE_SEAT_COMPARISON_REVISION, CARD_SINGLE_SEAT_EFFECTS } from '../src/core/purpose/cardEffectSupport.ts'
import { CARD_EFFECT_GAME_VERSION, CARD_EFFECT_SOURCE_PATHS, PUBLISHED_ARTIFACT_COOLDOWN, equipmentCardCoverage } from '../src/domain/equipmentCardEffects.ts'
import { PROMOTION_ARTIFACT_KINDS, type PromotionArtifact } from '../src/research/runtimePromotion.ts'
import { readPromotionPin } from './runtime-native-promotion.ts'

const paths = {
  runtime: 'src/core/purpose/cardEffects.ts',
  'support-manifest': 'research/runtime/card-effect-purpose-support.json',
  explanation: 'docs/card-effect-purpose.md',
  coverage: 'research/runtime/card-effect-purpose-coverage.json',
  regression: 'e2e/card-effect-purpose.spec.ts',
} as const
const domainPath = 'src/domain/equipmentCardEffects.ts'
const supportAdapterPath = 'src/core/purpose/cardEffectSupport.ts'
const adoptionPath = 'research/runtime/card-effect-purpose-review.json'
const productPaths = [
  ...Object.values(paths), domainPath, supportAdapterPath, 'src/screens/CardEffectPurposePage.tsx', 'src/screens/cardPurposePresentation.ts',
  'src/app/routes.ts', 'src/app/AppShell.tsx', 'src/screens/PurposeEvaluationPage.tsx',
  'src/screens/purposeEvaluation.module.css', 'src/components/InventoryGameGrid.tsx', 'src/inventory/gridPresentation.ts',
  'src/inventory/storage.ts', 'src/data/equipmentCatalog.ts', 'src/data/enchantmentCatalog.ts',
]

interface ComparisonGrant {
  readonly revision: string
  readonly effectIds: readonly string[]
}

interface ComparisonScope {
  readonly comparison?: ComparisonGrant | null
  readonly singleSeatComparison?: ComparisonGrant | null
}

const sorted = (values: readonly string[]) => [...values].sort()

function verifyPins(pins: readonly PromotionArtifact[], expected: readonly string[]) {
  assert.deepEqual(sorted(pins.map(({ path }) => path)), sorted(expected), 'Card effect purpose pin paths drift')
  for (const pin of pins) readPromotionPin(pin)
}

export function requireCardEffectPurposePromotion() {
  const effectIds = CARD_EFFECT_GRANTS
  const canonicalCoverage = equipmentCardCoverage(effectIds)
  const recordedComparison = (support as ComparisonScope).comparison
  const comparison = recordedComparison ? {
    revision: CARD_COMPARISON_REVISION, effectIds: CARD_COMPARISON_EFFECTS,
  } : null
  assert.deepEqual(recordedComparison ?? null, comparison, 'Invalid or duplicate card effect comparison grants')
  assert.ok(!comparison || (comparison.effectIds.length > 1 && !comparison.effectIds.includes(PUBLISHED_ARTIFACT_COOLDOWN)),
    'Card effect comparison needs multiple eligible grants')
  assert.deepEqual((adoption as ComparisonScope).comparison ?? null, comparison, 'Card effect comparison R3 decision drift')
  const recordedSingleSeat = (support as ComparisonScope).singleSeatComparison
  const singleSeatComparison = recordedSingleSeat ? {
    revision: CARD_SINGLE_SEAT_COMPARISON_REVISION, effectIds: CARD_SINGLE_SEAT_EFFECTS,
  } : null
  assert.deepEqual(recordedSingleSeat ?? null, singleSeatComparison, 'Invalid or duplicate single enchantment seat grants')
  assert.ok(!singleSeatComparison || singleSeatComparison.effectIds.length > 0, 'Remove empty single enchantment seat scope')
  assert.deepEqual((adoption as ComparisonScope).singleSeatComparison ?? null, singleSeatComparison, 'Single seat R3 decision drift')
  assert.equal(support.schemaVersion, 1, 'Unknown card effect support schema')
  assert.equal(support.revision, CARD_EFFECT_REVISION, 'Card effect support revision drift')
  assert.deepEqual(sorted(support.effectIds), sorted(effectIds), 'Invalid or duplicate card effect grants')
  assert.deepEqual(coverage, {
    schemaVersion: 1, revision: CARD_EFFECT_REVISION, surface: CARD_EFFECT_SURFACE,
    ...canonicalCoverage, comparisonEffectIds: CARD_COMPARISON_EFFECTS, singleSeatEffectIds: CARD_SINGLE_SEAT_EFFECTS,
  }, 'Card effect purpose coverage drift')
  assert.ok(adoption.schemaVersion === 1 && adoption.revision === CARD_EFFECT_REVISION
    && adoption.gameVersion === CARD_EFFECT_GAME_VERSION && adoption.surface === CARD_EFFECT_SURFACE
    && adoption.reviewer.trim() && adoption.implementer.trim() && adoption.reviewer !== adoption.implementer
    && Number.isFinite(Date.parse(adoption.reviewedAt)), 'Independent card effect R3 record is invalid')
  assert.deepEqual(sorted(adoption.acceptedEffectIds), sorted(effectIds), 'Card effect grants and R3 decisions differ')
  if (effectIds.length === 0) {
    assert.equal(product.bundle, null, 'Remove the card effect bundle when all grants are withdrawn')
    return 0
  }
  verifyPins(adoption.sources, CARD_EFFECT_SOURCE_PATHS)
  verifyPins(adoption.reviewedArtifacts, [paths.runtime, paths.explanation, domainPath])
  const bundle = product.bundle
  assert.ok(product.schemaVersion === 1 && bundle && bundle.revision === CARD_EFFECT_REVISION
    && bundle.surface === CARD_EFFECT_SURFACE && bundle.rollback.strategy === 'revert-commit'
    && bundle.rollback.note.trim(), 'Card effect grants require an atomic bundle')
  assert.deepEqual((bundle as ComparisonScope).comparison ?? null, comparison, 'Card effect comparison P3B scope drift')
  assert.deepEqual(sorted(bundle.effectIds), sorted(effectIds), 'Card effect bundle does not match grants')
  assert.deepEqual((bundle as ComparisonScope).singleSeatComparison ?? null, singleSeatComparison, 'Single seat P3B scope drift')
  assert.equal(bundle.independentReview.path, adoptionPath, 'Card effect bundle review path drift')
  readPromotionPin(bundle.independentReview)
  for (const kind of PROMOTION_ARTIFACT_KINDS) {
    const pin = bundle.artifacts[kind]
    assert.equal(pin.path, paths[kind], 'Card effect purpose artifact path drift')
    readPromotionPin(pin)
  }
  const regression = bundle.regression
  assert.ok(regression.harness === 'playwright-chromium' && regression.author.trim() && regression.runner.trim()
    && ![adoption.reviewer, adoption.implementer].includes(regression.author)
    && ![adoption.reviewer, adoption.implementer].includes(regression.runner)
    && Number.isFinite(Date.parse(regression.passedAt)) && Number.isSafeInteger(regression.testsPassed)
    && regression.testsPassed > 0, 'Card effect product regression is invalid or lacks independence')
  verifyPins(regression.testedArtifacts, productPaths)
  return effectIds.length
}
