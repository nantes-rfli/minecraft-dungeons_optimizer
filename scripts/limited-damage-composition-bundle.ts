import assert from 'node:assert/strict'
import { DAMAGE_COMPOSITION_SCOPE } from '../src/domain/damageComposition.ts'
import { PROMOTION_ARTIFACT_KINDS, type PromotionArtifact, type PromotionArtifactKind, type RuntimePromotionManifest } from '../src/research/runtimePromotion.ts'
import { readPromotionPin } from './runtime-native-promotion.ts'

interface ProductScopeBundle {
  readonly revision: string
  readonly surface: string
  readonly claims: readonly string[]
  readonly artifacts: Readonly<Record<PromotionArtifactKind, PromotionArtifact>>
  readonly review: {
    readonly decision: string
    readonly reviewer: string
    readonly implementer: string
    readonly reviewedAt: string
    readonly scope: Readonly<Record<string, string>>
    readonly evidence: readonly PromotionArtifact[]
  }
  readonly regression: {
    readonly author: string
    readonly runner: string
    readonly harness: string
    readonly passedAt: string
    readonly testsPassed: number
    readonly testedArtifacts: readonly PromotionArtifact[]
  }
  readonly rollback: { readonly strategy: string; readonly note: string }
}
interface ProductScopeRequirements {
  readonly revision: string
  readonly surface: string
  readonly claims: readonly string[]
  readonly paths: Readonly<Record<PromotionArtifactKind, string>>
  readonly reviewPaths: readonly string[]
  readonly productPaths: readonly string[]
}

function validatePins(pins: readonly PromotionArtifact[], expected: readonly string[], revision: string) {
  const paths = pins.map(({ path }) => path)
  assert.equal(new Set(paths).size, paths.length, `${revision}: duplicate pin`)
  assert(expected.every((path) => paths.includes(path)), `${revision}: required pin paths incomplete`)
  for (const pin of pins) readPromotionPin(pin)
}

export function requireLimitedDamageCompositionBundle(
  manifest: RuntimePromotionManifest, record: { readonly schemaVersion: number; readonly bundle: ProductScopeBundle },
  scope: ProductScopeRequirements,
) {
  const { revision, surface, claims, paths, reviewPaths, productPaths } = scope
  assert.equal(record.schemaVersion, 1, `${revision}: unknown bundle schema`)
  const bundle = record.bundle
  assert.equal(bundle.revision, revision)
  assert.equal(bundle.surface, surface)
  assert.equal(bundle.rollback.strategy, 'revert-commit')
  assert(bundle.rollback.note.trim())
  assert.deepEqual(bundle.claims, claims)
  for (const id of claims) {
    assert(manifest.candidates.some((claim) => claim.targetId === id && claim.eligibility.status === 'eligible')
      && manifest.promotions.some((promotion) => promotion.targetId === id && promotion.supportLevel === 'limited'),
    `${revision}: parent is not adopted and promoted: ${id}`)
  }
  const { review, regression } = bundle
  assert.deepEqual(review.scope, DAMAGE_COMPOSITION_SCOPE)
  assert(review.decision === 'accepted' && review.reviewer.trim() && review.implementer.trim()
    && review.reviewer !== review.implementer && Number.isFinite(Date.parse(review.reviewedAt)),
  `${revision}: independent scope review required`)
  validatePins(review.evidence, reviewPaths, revision)
  for (const kind of PROMOTION_ARTIFACT_KINDS) {
    const pin = bundle.artifacts[kind]
    assert.equal(pin.path, paths[kind], `${revision}: atomic artifact path drift`)
    readPromotionPin(pin)
  }
  assert(regression.harness === 'playwright-chromium' && regression.author.trim() && regression.runner.trim()
    && ![review.reviewer, review.implementer].includes(regression.author)
    && ![review.reviewer, review.implementer].includes(regression.runner)
    && Number.isFinite(Date.parse(regression.passedAt)) && Number.isSafeInteger(regression.testsPassed)
    && regression.testsPassed > 0, `${revision}: independent Product regression required`)
  validatePins(regression.testedArtifacts, productPaths, revision)
}
