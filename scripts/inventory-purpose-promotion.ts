import assert from 'node:assert/strict'
import bundleRecord from '../research/runtime/inventory-purpose-bundle.json' with { type: 'json' }
import coverage from '../research/runtime/inventory-purpose-coverage.json' with { type: 'json' }
import support from '../research/runtime/inventory-purpose-support.json' with { type: 'json' }
import { CARD_COMPARISON_EFFECTS, CARD_SINGLE_SEAT_EFFECTS } from '../src/core/purpose/cardEffectSupport.ts'
import { INVENTORY_PURPOSE_EFFECTS, INVENTORY_PURPOSE_REVISION, INVENTORY_PURPOSE_SURFACE, OWNED_CARD_DIFFERENCE_EFFECTS, OWNED_CARD_DIFFERENCE_REVISION } from '../src/core/purpose/inventoryPurposeSupport.ts'
import { CARD_EFFECT_GAME_VERSION, equipmentCardCoverage } from '../src/domain/equipmentCardEffects.ts'
import { PROMOTION_ARTIFACT_KINDS, type PromotionArtifact } from '../src/research/runtimePromotion.ts'
import { readPromotionPin } from './runtime-native-promotion.ts'

const paths = {
  runtime: 'src/core/purpose/inventoryPurpose.ts',
  'support-manifest': 'research/runtime/inventory-purpose-support.json',
  explanation: 'docs/inventory-purpose.md',
  coverage: 'research/runtime/inventory-purpose-coverage.json',
  regression: 'e2e/inventory-purpose.spec.ts',
} as const

const differencePaths = { ...paths, regression: 'e2e/owned-card-difference.spec.ts' } as const

const dependencies = [
  'src/domain/equipmentCardEffects.ts',
  'src/core/purpose/cardEffects.ts',
  'src/core/purpose/cardEffectSupport.ts',
  'research/runtime/card-effect-purpose-support.json',
  'research/runtime/card-effect-purpose-review.json',
  'research/runtime/card-effect-purpose-bundle.json',
]
const productPaths = [...Object.values(paths), ...dependencies,
  'src/core/purpose/inventoryPurposeSupport.ts',
  'src/screens/InventoryPurposePage.tsx', 'src/screens/cardPurposePresentation.ts',
  'src/app/routes.ts', 'src/app/AppShell.tsx', 'src/screens/PurposeEvaluationPage.tsx',
  'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts',
  'src/data/equipmentCatalog.ts', 'src/data/enchantmentCatalog.ts',
]

interface Bundle {
  readonly revision: string
  readonly surface: string
  readonly effectIds: readonly string[]
  readonly artifacts: Readonly<Record<keyof typeof paths, PromotionArtifact>>
  readonly review: {
    readonly gameVersion: string
    readonly reviewer: string
    readonly implementer: string
    readonly reviewedAt: string
    readonly evidence: readonly PromotionArtifact[]
    readonly decision: string
  }
  readonly regression: {
    readonly harness: string
    readonly author: string
    readonly runner: string
    readonly passedAt: string
    readonly testsPassed: number
    readonly testedArtifacts: readonly PromotionArtifact[]
  }
  readonly rollback: { readonly strategy: string; readonly note: string }
}

const sorted = (values: readonly string[]) => [...values].sort()

function verifyInventoryPurposePins(pins: readonly PromotionArtifact[], expected: readonly string[]) {
  assert.deepEqual(sorted(pins.map(({ path }) => path)), sorted(expected), 'Inventory purpose pin paths drift')
  for (const pin of pins) readPromotionPin(pin)
}

export function requireInventoryPurposePromotion() {
  const effects = INVENTORY_PURPOSE_EFFECTS
  const differenceEffects = OWNED_CARD_DIFFERENCE_EFFECTS
  const differenceGrant = (support as { cardDifference?: unknown }).cardDifference
  const differenceCoverage = differenceEffects.length ? { revision: OWNED_CARD_DIFFERENCE_REVISION, effectIds: differenceEffects } : undefined
  assert.deepEqual(differenceGrant, differenceCoverage, 'Owned card difference grant differs from its approved parent scope')
  assert.equal(support.schemaVersion, 1, 'Unknown Inventory purpose support schema')
  assert.equal(support.revision, INVENTORY_PURPOSE_REVISION, 'Inventory purpose support revision drift')
  assert.deepEqual(sorted(support.effectIds), sorted(effects), 'Inventory purposes cannot activate effects beyond their parent grants')
  assert.deepEqual(coverage, {
    schemaVersion: 1,
    revision: INVENTORY_PURPOSE_REVISION,
    surface: INVENTORY_PURPOSE_SURFACE,
    ...equipmentCardCoverage(effects),
    comparisonEffectIds: effects.filter((id) => CARD_COMPARISON_EFFECTS.includes(id)),
    singleSeatEffectIds: effects.filter((id) => CARD_SINGLE_SEAT_EFFECTS.includes(id)),
    ...(differenceCoverage ? { cardDifference: differenceCoverage } : {}),
  }, 'Inventory purpose coverage drift')

  assert.equal(bundleRecord.schemaVersion, 1, 'Unknown Inventory purpose bundle schema')
  const { bundle, cardDifference } = bundleRecord as { bundle: Bundle | null; cardDifference?: Bundle }
  if (differenceCoverage) {
    requireInventoryBundle(cardDifference, differenceEffects, OWNED_CARD_DIFFERENCE_REVISION, differencePaths,
      [...productPaths.filter((file) => file !== paths.regression), differencePaths.regression])
  } else {
    assert.equal(cardDifference, undefined, 'Withdraw the owned card difference bundle with its grant')
  }
  if (!effects.length) {
    assert.equal(bundle, null, 'Withdraw the Inventory purpose bundle with the grant')
    return 0
  }
  requireInventoryBundle(bundle, effects, INVENTORY_PURPOSE_REVISION, paths, productPaths)
  return effects.length
}

function requireInventoryBundle(bundle: Bundle | null | undefined, effects: readonly string[], revision: string,
  bundlePaths: Readonly<Record<keyof typeof paths, string>>, requiredProductPaths: readonly string[]) {
  assert.ok(bundle && bundle.revision === revision && bundle.surface === INVENTORY_PURPOSE_SURFACE
    && bundle.rollback.strategy === 'revert-commit' && bundle.rollback.note.trim(), 'Inventory purpose grants require an atomic bundle')
  assert.deepEqual(sorted(bundle.effectIds), sorted(effects), 'Inventory purpose grants and bundle differ')

  const { review, regression } = bundle
  assert.ok(review.decision === 'accepted' && review.gameVersion === CARD_EFFECT_GAME_VERSION
    && review.reviewer.trim() && review.implementer.trim() && review.reviewer !== review.implementer
    && Number.isFinite(Date.parse(review.reviewedAt)), 'Independent Inventory purpose R3 decision required')
  verifyInventoryPurposePins(review.evidence, [bundlePaths.runtime, bundlePaths.explanation, ...dependencies])
  for (const kind of PROMOTION_ARTIFACT_KINDS) {
    const pin: PromotionArtifact = bundle.artifacts[kind]
    assert.equal(pin.path, bundlePaths[kind], 'Inventory purpose promotion artifact path drift')
    readPromotionPin(pin)
  }
  assert.ok(regression.harness === 'playwright-chromium' && regression.author.trim() && regression.runner.trim()
    && ![review.reviewer, review.implementer].includes(regression.author)
    && ![review.reviewer, review.implementer].includes(regression.runner)
    && Number.isFinite(Date.parse(regression.passedAt)) && Number.isSafeInteger(regression.testsPassed)
    && regression.testsPassed > 0, 'Independent Inventory purpose Product regression required')
  verifyInventoryPurposePins(regression.testedArtifacts, requiredProductPaths)
}
