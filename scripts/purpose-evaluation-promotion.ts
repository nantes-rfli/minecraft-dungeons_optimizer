import assert from 'node:assert/strict'
import adoption from '../research/runtime/purpose-evaluation-adoption.json' with { type: 'json' }
import product from '../research/runtime/purpose-evaluation-bundles.json' with { type: 'json' }
import support from '../research/runtime/purpose-evaluation-support.json' with { type: 'json' }
import coverage from '../research/runtime/arrow-budget-purpose-coverage.json' with { type: 'json' }
import native from '../research/runtime/deterministic-native-adoption.json' with { type: 'json' }
import {
  ARROW_BUDGET_CANDIDATES, ARROW_BUDGET_GRANTS, ARROW_BUDGET_METRIC, ARROW_BUDGET_REVISION,
  ARROW_BUDGET_SCOPE, ARROW_BUDGET_SURFACE, ARROW_BUDGET_TERMINAL, type ArrowBudgetGrant,
} from '../src/core/purpose/arrowBudget.ts'
import { ARMOR_ARROW_PICKUP_SCOPE } from '../src/domain/armorArrowPickup.ts'
import { nativeContractSha256, type NativeClaim, type NativeContractReview } from '../src/research/deterministicNativeAdoption.ts'
import { PROMOTION_ARTIFACT_KINDS, type PromotionArtifact, type PromotionArtifactKind } from '../src/research/runtimePromotion.ts'
import { nativeRegistryPath, readPromotionPin } from './runtime-native-promotion.ts'

const runtimePath = 'src/core/purpose/arrowBudget.ts'
const artifactPaths = {
  runtime: runtimePath,
  'support-manifest': 'research/runtime/purpose-evaluation-support.json',
  explanation: 'docs/purpose-evaluation.md',
  coverage: 'research/runtime/arrow-budget-purpose-coverage.json',
} as const

interface PurposeDecision {
  readonly claimId: string
  readonly metricId: string
  readonly outcome: 'accepted' | 'held'
  readonly consumerRevision: string
  readonly reviewer: string
  readonly implementer: string
  readonly nativeContractSha256: string
  readonly nativeResultSha256: string
  readonly review: PromotionArtifact
}

interface PurposeBundle {
  readonly metricId: string
  readonly consumerRevision: string
  readonly surface: string
  readonly claimIds: readonly string[]
  readonly artifacts: Readonly<Record<PromotionArtifactKind, PromotionArtifact>>
  readonly rollback: { readonly strategy: 'revert-commit'; readonly note: string }
  readonly regression: {
    readonly author: string
    readonly harness: 'playwright-chromium'
    readonly passedAt: string
    readonly testsPassed: number
    readonly testedArtifacts: readonly PromotionArtifact[]
  }
}

const idSet = (ids: readonly string[]) => [...new Set(ids)].sort()

function requireReviewedArrowGrant(grant: ArrowBudgetGrant, decision: PurposeDecision, claims: readonly NativeClaim[]) {
  const nativeIndex = claims.findIndex((claim) => claim.id === grant.claimId)
  const claim = claims[nativeIndex]
  assert(claim?.evidence && claim.decision.outcome === 'accepted' && claim.decision.blockers.length === 0,
    `${grant.claimId}: purpose grant requires an accepted Native claim`)
  assert(ARROW_BUDGET_CANDIDATES.includes(grant.armorId) && claim.contract.scope.armorId === grant.armorId
    && claim.contract.scope.context === ARMOR_ARROW_PICKUP_SCOPE.context
    && Object.entries(ARROW_BUDGET_SCOPE).every(([key, value]) => claim.contract.scope[key as keyof typeof ARROW_BUDGET_SCOPE] === value)
    && claim.contract.terminal === ARROW_BUDGET_TERMINAL && claim.contract.output.unit === 'arrows'
    && claim.contract.output.format === 'int32' && claim.contract.inputs.some((input) => input.name === 'afterBaseBeforeBonus')
    && grant.claimEvidence === `${nativeRegistryPath}#/claims/${nativeIndex}`,
  `${grant.claimId}: incompatible Native claim scope`)
  assert(decision.metricId === grant.metricId && decision.claimId === grant.claimId && decision.outcome === 'accepted'
    && decision.consumerRevision === grant.consumerRevision
    && decision.nativeContractSha256 === grant.nativeContractSha256
    && decision.nativeContractSha256 === nativeContractSha256(claim.contract)
    && decision.nativeResultSha256 === claim.evidence.result.sha256,
  `${grant.claimId}: independent review does not cover this Native contract and consumer`)
  assert(decision.reviewer.trim() && decision.implementer.trim() && decision.reviewer !== decision.implementer,
    `${grant.claimId}: purpose review must be independent`)
  const review = JSON.parse(readPromotionPin(decision.review).toString()) as {
    readonly schemaVersion: 1
    readonly outcome: 'accepted'
    readonly reviewer: string
    readonly consumerRevision: string
    readonly metricId: string
    readonly surface: string
    readonly reviewedAt: string
    readonly acceptedClaims: Readonly<Record<string, { readonly nativeContractSha256: string; readonly nativeResultSha256: string }>>
    readonly reviewedRuntime: PromotionArtifact
    readonly reviewedExplanation: PromotionArtifact
  }
  assert(review.schemaVersion === 1 && review.outcome === 'accepted'
    && review.reviewer === decision.reviewer && review.consumerRevision === grant.consumerRevision
    && review.metricId === grant.metricId && review.surface === grant.surface && Number.isFinite(Date.parse(review.reviewedAt))
    && review.acceptedClaims[grant.claimId]?.nativeContractSha256 === decision.nativeContractSha256
    && review.acceptedClaims[grant.claimId]?.nativeResultSha256 === decision.nativeResultSha256
    && review.reviewedRuntime.path === runtimePath && review.reviewedExplanation.path === artifactPaths.explanation,
  `${grant.claimId}: purpose review record differs from the accepted scope`)
  readPromotionPin(review.reviewedRuntime)
  readPromotionPin(review.reviewedExplanation)
  return claim.evidence
}

export function requirePurposeEvaluationPromotions() {
  assert(adoption.schemaVersion === 1 && product.schemaVersion === 1 && support.schemaVersion === 1 && coverage.schemaVersion === 1,
    'Unknown purpose promotion schema')
  assert(ARROW_BUDGET_GRANTS.length === support.grants.length
    && idSet(ARROW_BUDGET_GRANTS.map(({ armorId }) => armorId)).length === ARROW_BUDGET_GRANTS.length,
  'Unknown, stale, or duplicate purpose grants')
  const ids = ARROW_BUDGET_GRANTS.map(({ claimId }) => claimId)
  assert(idSet(ids).length === ids.length, 'Duplicate Native claim in purpose scope')
  assert(coverage.metricId === ARROW_BUDGET_METRIC && coverage.surface === ARROW_BUDGET_SURFACE
    && coverage.optimizerEquipmentAdded === 0 && coverage.observedInputsRemoved === 0,
  'Arrow budget must preserve existing Optimizer scope and observation inputs')
  assert.deepEqual(coverage.equipment, ARROW_BUDGET_GRANTS.map(({ armorId }) => armorId), 'Purpose coverage drift')

  const decisions = adoption.decisions as readonly PurposeDecision[]
  assert(decisions.every((decision) => decision.metricId === ARROW_BUDGET_METRIC && ['accepted', 'held'].includes(decision.outcome))
    && idSet(decisions.map(({ claimId }) => claimId)).length === decisions.length, 'Unknown or duplicate purpose decision')
  assert.deepEqual(idSet(decisions.filter(({ outcome }) => outcome === 'accepted').map(({ claimId }) => claimId)),
    idSet(ids), 'Accepted purpose decisions and grants differ')
  const bundles = product.bundles as readonly PurposeBundle[]
  assert.equal(bundles.length, ids.length > 0 ? 1 : 0, 'Purpose grants require an atomic bundle')
  if (ids.length === 0) return 0

  const bundle = bundles[0]
  assert(bundle && bundle.metricId === ARROW_BUDGET_METRIC && bundle.surface === ARROW_BUDGET_SURFACE
    && bundle.consumerRevision === ARROW_BUDGET_REVISION, 'Purpose bundle scope mismatch')
  assert.deepEqual([...bundle.claimIds].sort(), idSet(ids), 'Purpose bundle claim coverage mismatch')
  assert(bundle.rollback.strategy === 'revert-commit' && bundle.rollback.note.trim(), 'Purpose bundle needs a rollback record')
  for (const [kind, expectedPath] of Object.entries(artifactPaths)) {
    assert.equal(bundle.artifacts[kind as keyof typeof artifactPaths].path, expectedPath, `Purpose ${kind} path mismatch`)
  }
  assert(/^e2e\/[a-z0-9][\w.-]*\.spec\.ts$/.test(bundle.artifacts.regression.path), 'Purpose regression must be a Playwright spec')
  for (const kind of PROMOTION_ARTIFACT_KINDS) readPromotionPin(bundle.artifacts[kind])
  const { regression } = bundle
  assert(regression.harness === 'playwright-chromium' && regression.author.trim() && Number.isFinite(Date.parse(regression.passedAt))
    && Number.isInteger(regression.testsPassed) && regression.testsPassed > 0, 'Purpose regression needs an independent result')
  assert(idSet(regression.testedArtifacts.map(({ path }) => path)).length === regression.testedArtifacts.length,
    'Duplicate tested purpose artifact')
  for (const pin of regression.testedArtifacts) readPromotionPin(pin)
  for (const expected of Object.values(bundle.artifacts)) {
    assert(regression.testedArtifacts.some((pin) => pin.path === expected.path && pin.sha256 === expected.sha256),
      `${expected.path}: Product regression did not pin the promoted artifact`)
  }
  for (const path of ['src/core/purpose/types.ts', 'src/screens/PurposeEvaluationPage.tsx', 'src/screens/purposeEvaluation.module.css',
    'src/app/AppShell.tsx', 'src/app/routes.ts']) {
    assert(regression.testedArtifacts.some((pin) => pin.path === path), `${path}: missing from Product regression`)
  }
  for (const grant of ARROW_BUDGET_GRANTS) {
    const decision = decisions.find(({ claimId }) => claimId === grant.claimId)
    assert(decision, `${grant.claimId}: missing purpose decision`)
    const evidence = requireReviewedArrowGrant(grant, decision, native.claims as readonly NativeClaim[])
    assert(evidence.evaluator.every((nativePin) => regression.testedArtifacts.some((pin) =>
      pin.path === nativePin.path && pin.sha256 === nativePin.sha256)), `${grant.claimId}: Product regression did not pin the Native evaluator`)
    const nativeReview = JSON.parse(readPromotionPin(evidence.contractReview).toString()) as NativeContractReview
    assert(![decision.reviewer, decision.implementer, evidence.implementer, evidence.verifier, nativeReview.verifier].includes(regression.author),
      `${grant.claimId}: Product regression authorship is not independent`)
    for (const research of [evidence.oracle, evidence.holdout, evidence.result, evidence.contractReview, ...evidence.evaluator, decision.review]) {
      assert(bundle.artifacts.regression.path !== research.path && bundle.artifacts.regression.sha256 !== research.sha256,
        `${grant.claimId}: Product regression reuses Research Evidence`)
    }
  }
  return ids.length
}
