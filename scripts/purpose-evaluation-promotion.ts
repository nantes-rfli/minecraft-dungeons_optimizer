import assert from 'node:assert/strict'
import adoption from '../research/runtime/purpose-evaluation-adoption.json' with { type: 'json' }
import product from '../research/runtime/purpose-evaluation-bundles.json' with { type: 'json' }
import support from '../research/runtime/purpose-evaluation-support.json' with { type: 'json' }
import coverage from '../research/runtime/arrow-budget-purpose-coverage.json' with { type: 'json' }
import bootsSupport from '../research/runtime/boots-purpose-support.json' with { type: 'json' }
import bootsCoverage from '../research/runtime/boots-purpose-coverage.json' with { type: 'json' }
import inventorySupport from '../research/runtime/arrow-inventory-purpose-support.json' with { type: 'json' }
import inventoryCoverage from '../research/runtime/arrow-inventory-purpose-coverage.json' with { type: 'json' }
import artifactSupport from '../research/runtime/artifact-purpose-timing-support.json' with { type: 'json' }
import artifactCoverage from '../research/runtime/artifact-purpose-timing-coverage.json' with { type: 'json' }
import native from '../research/runtime/deterministic-native-adoption.json' with { type: 'json' }
import {
  ARROW_BUDGET_CANDIDATES, ARROW_BUDGET_GRANTS, ARROW_BUDGET_METRIC, ARROW_BUDGET_REVISION,
  ARROW_BUDGET_SCOPE, ARROW_BUDGET_SURFACE, ARROW_BUDGET_TERMINAL, type ArrowBudgetGrant,
} from '../src/core/purpose/arrowBudget.ts'
import {
  BOOTS_PURPOSE_GRANTS, BOOTS_PURPOSE_ID, BOOTS_PURPOSE_REVISION, BOOTS_PURPOSE_SURFACE, BOOTS_PURPOSE_TERMINALS, type BootsPurposeGrant,
} from '../src/core/purpose/bootsTiming.ts'
import {
  ARROW_INVENTORY_FIXED_REVISION, ARROW_INVENTORY_GRANTS, ARROW_INVENTORY_METRIC, ARROW_INVENTORY_REVISION, ARROW_INVENTORY_SURFACE, type ArrowInventoryGrant,
} from '../src/core/purpose/arrowInventory.ts'
import {
  ARTIFACT_PURPOSE_GRANTS, ARTIFACT_PURPOSE_METRIC, ARTIFACT_PURPOSE_PROFILES, ARTIFACT_PURPOSE_REVISION, ARTIFACT_PURPOSE_SURFACE, type ArtifactPurposeGrant,
} from '../src/core/purpose/artifactTiming.ts'
import { ADDITIONAL_ARTIFACT_TIMING_SCOPE } from '../src/domain/additionalArtifactNativeTiming.ts'
import { BOOTS_TIMING_SCOPE } from '../src/domain/bootsNativeTiming.ts'
import { ARMOR_ARROW_PICKUP_SCOPE } from '../src/domain/armorArrowPickup.ts'
import { nativeContractSha256, type NativeClaim, type NativeContractReview } from '../src/research/deterministicNativeAdoption.ts'
import { PROMOTION_ARTIFACT_KINDS, type PromotionArtifact, type PromotionArtifactKind } from '../src/research/runtimePromotion.ts'
import { nativeRegistryPath, readPromotionPin } from './runtime-native-promotion.ts'

const arrowPaths = {
  runtime: 'src/core/purpose/arrowBudget.ts',
  'support-manifest': 'research/runtime/purpose-evaluation-support.json',
  explanation: 'docs/purpose-evaluation.md',
  coverage: 'research/runtime/arrow-budget-purpose-coverage.json',
} as const
const bootsPaths = {
  runtime: 'src/core/purpose/bootsTiming.ts',
  'support-manifest': 'research/runtime/boots-purpose-support.json',
  explanation: 'docs/boots-purpose-evaluation.md',
  coverage: 'research/runtime/boots-purpose-coverage.json',
} as const

const inventoryPaths = {
  runtime: 'src/core/purpose/arrowInventory.ts',
  'support-manifest': 'research/runtime/arrow-inventory-purpose-support.json',
  explanation: 'docs/arrow-inventory-purpose.md',
  coverage: 'research/runtime/arrow-inventory-purpose-coverage.json',
} as const

const artifactPaths = {
  runtime: 'src/core/purpose/artifactTiming.ts',
  'support-manifest': 'research/runtime/artifact-purpose-timing-support.json',
  explanation: 'docs/artifact-purpose-timing.md',
  coverage: 'research/runtime/artifact-purpose-timing-coverage.json',
} as const

type PurposeGrant = ArrowBudgetGrant | BootsPurposeGrant | ArrowInventoryGrant | ArtifactPurposeGrant

interface PurposeProduct {
  readonly metricId: string
  readonly revision: string
  readonly surface: '/purpose' | '/purpose/armor'
  readonly support: { readonly schemaVersion: number; readonly grants: readonly unknown[] }
  readonly grants: readonly PurposeGrant[]
  readonly coverage: typeof coverage | typeof bootsCoverage | typeof inventoryCoverage | typeof artifactCoverage
  readonly paths: Readonly<Record<Exclude<PromotionArtifactKind, 'regression'>, string>>
  readonly testedFiles: readonly string[]
}

const testedPurposeShell = ['src/core/purpose/types.ts', 'src/screens/PurposeEvaluationPage.tsx', 'src/screens/purposeEvaluation.module.css',
  'src/app/AppShell.tsx', 'src/app/routes.ts']
const products: readonly PurposeProduct[] = [{
  metricId: ARROW_BUDGET_METRIC, revision: ARROW_BUDGET_REVISION, surface: ARROW_BUDGET_SURFACE,
  support, grants: ARROW_BUDGET_GRANTS, coverage, paths: arrowPaths, testedFiles: testedPurposeShell,
}, {
  metricId: BOOTS_PURPOSE_ID, revision: BOOTS_PURPOSE_REVISION, surface: BOOTS_PURPOSE_SURFACE,
  support: bootsSupport, grants: BOOTS_PURPOSE_GRANTS, coverage: bootsCoverage, paths: bootsPaths,
  testedFiles: [...testedPurposeShell, 'src/screens/BootsPurposeTiming.tsx', 'src/views/nativeTimingPresentation.ts'],
}, {
  metricId: ARROW_INVENTORY_METRIC, revision: ARROW_INVENTORY_REVISION, surface: ARROW_INVENTORY_SURFACE,
  support: inventorySupport, grants: ARROW_INVENTORY_GRANTS, coverage: inventoryCoverage, paths: inventoryPaths,
  testedFiles: [...testedPurposeShell, arrowPaths.runtime, arrowPaths['support-manifest'], 'src/screens/ArrowBudgetInventoryPage.tsx',
    'src/components/InventoryReadinessPanel.tsx', 'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts'],
}, {
  metricId: ARTIFACT_PURPOSE_METRIC, revision: ARTIFACT_PURPOSE_REVISION, surface: ARTIFACT_PURPOSE_SURFACE,
  support: artifactSupport, grants: ARTIFACT_PURPOSE_GRANTS, coverage: artifactCoverage, paths: artifactPaths,
  testedFiles: [...testedPurposeShell, 'src/screens/ArtifactPurposeTiming.tsx', 'src/views/nativeTimingPresentation.ts'],
}]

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
    readonly runner?: string
    readonly harness: 'playwright-chromium'
    readonly passedAt: string
    readonly testsPassed: number
    readonly testedArtifacts: readonly PromotionArtifact[]
  }
}

const idSet = (ids: readonly string[]) => [...new Set(ids)].sort()

function matchesNativeScope(grant: PurposeGrant, claim: NativeClaim) {
  const contract = claim.contract
  if (grant.metricId === ARROW_BUDGET_METRIC || grant.metricId === ARROW_INVENTORY_METRIC) {
    return ARROW_BUDGET_CANDIDATES.includes(grant.armorId) && contract.scope.armorId === grant.armorId
      && contract.scope.context === ARMOR_ARROW_PICKUP_SCOPE.context
      && Object.entries(ARROW_BUDGET_SCOPE).every(([key, value]) => contract.scope[key as keyof typeof ARROW_BUDGET_SCOPE] === value)
      && contract.terminal === ARROW_BUDGET_TERMINAL && contract.output.unit === 'arrows'
      && contract.output.format === 'int32' && contract.inputs.some((input) => input.name === 'afterBaseBeforeBonus')
  }
  if (grant.metricId === ARTIFACT_PURPOSE_METRIC) {
    const parts = Object.values(ARTIFACT_PURPOSE_PROFILES[grant.artifactId])
    return parts.some((part) => part.output === grant.output && part.terminal === contract.terminal)
      && Object.entries(ADDITIONAL_ARTIFACT_TIMING_SCOPE).every(([key, value]) => contract.scope[key as keyof typeof ADDITIONAL_ARTIFACT_TIMING_SCOPE] === value)
      && contract.scope.artifactId === grant.artifactId && contract.consumer.resultKey === grant.output
      && contract.output.unit === 'seconds' && contract.output.format === 'binary32'
  }
  return Object.entries(BOOTS_TIMING_SCOPE).every(([key, value]) => contract.scope[key as keyof typeof BOOTS_TIMING_SCOPE] === value)
    && contract.terminal === BOOTS_PURPOSE_TERMINALS[grant.output] && contract.consumer.resultKey === grant.output
    && contract.output.unit === 'seconds' && contract.output.format === 'binary32'
}

function requireReviewedGrant(grant: PurposeGrant, decision: PurposeDecision, product: PurposeProduct, claims: readonly NativeClaim[]) {
  const nativeIndex = claims.findIndex((claim) => claim.id === grant.claimId)
  const claim = claims[nativeIndex]
  assert(claim?.evidence && claim.decision.outcome === 'accepted' && claim.decision.blockers.length === 0,
    `${grant.claimId}: purpose grant requires an accepted Native claim`)
  if (grant.metricId === ARROW_INVENTORY_METRIC) {
    assert(ARROW_BUDGET_GRANTS.some((fixed) => fixed.armorId === grant.armorId && fixed.claimId === grant.claimId
      && fixed.nativeContractSha256 === grant.nativeContractSha256 && fixed.consumerRevision === ARROW_INVENTORY_FIXED_REVISION), `${grant.claimId}: inventory purpose requires the matching fixed purpose grant`)
  }
  assert(matchesNativeScope(grant, claim) && grant.claimEvidence === `${nativeRegistryPath}#/claims/${nativeIndex}`,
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
    readonly fixedPurposeDependency?: { readonly consumerRevision: string; readonly runtime: PromotionArtifact }
  }
  assert(review.schemaVersion === 1 && review.outcome === 'accepted'
    && review.reviewer === decision.reviewer && review.consumerRevision === grant.consumerRevision
    && review.metricId === grant.metricId && review.surface === grant.surface && Number.isFinite(Date.parse(review.reviewedAt))
    && review.acceptedClaims[grant.claimId]?.nativeContractSha256 === decision.nativeContractSha256
    && review.acceptedClaims[grant.claimId]?.nativeResultSha256 === decision.nativeResultSha256
    && review.reviewedRuntime.path === product.paths.runtime && review.reviewedExplanation.path === product.paths.explanation,
  `${grant.claimId}: purpose review record differs from the accepted scope`)
  readPromotionPin(review.reviewedRuntime)
  readPromotionPin(review.reviewedExplanation)
  if (grant.metricId === ARROW_INVENTORY_METRIC) {
    const fixed = review.fixedPurposeDependency
    assert(fixed?.consumerRevision === ARROW_INVENTORY_FIXED_REVISION && fixed.runtime.path === arrowPaths.runtime,
      `${grant.claimId}: range review must pin the approved fixed budget revision`)
    readPromotionPin(fixed.runtime)
  }
  return claim.evidence
}

function requirePurposeProduct(
  purpose: PurposeProduct, allDecisions: readonly PurposeDecision[], allBundles: readonly PurposeBundle[],
) {
  const { metricId, revision, surface, coverage, grants, paths } = purpose
  assert(purpose.support.schemaVersion === 1 && coverage.schemaVersion === 1,
    'Unknown purpose promotion schema')
  const resultIds = grants.map((grant) => 'armorId' in grant ? grant.armorId : `${grant.artifactId}:${grant.output}`)
  const equipment = [...new Set(grants.map((grant) => 'armorId' in grant ? grant.armorId : grant.artifactId))]
  assert(grants.length === purpose.support.grants.length && idSet(resultIds).length === grants.length,
    'Unknown, stale, or duplicate purpose grants')
  const ids = grants.map(({ claimId }) => claimId)
  assert(idSet(ids).length === ids.length, 'Duplicate Native claim in purpose scope')
  assert(coverage.metricId === metricId && coverage.surface === surface
    && coverage.optimizerEquipmentAdded === 0 && coverage.observedInputsRemoved === 0,
    'Purpose coverage must preserve existing Optimizer scope and observation inputs')
  assert.deepEqual(coverage.equipment, equipment, 'Purpose coverage drift')
  const decisions = allDecisions.filter((entry) => entry.metricId === metricId)
  assert(idSet(decisions.map(({ claimId }) => claimId)).length === decisions.length, 'Duplicate purpose decision')
  assert.deepEqual(idSet(decisions.filter(({ outcome }) => outcome === 'accepted').map(({ claimId }) => claimId)),
    idSet(ids), 'Accepted purpose decisions and grants differ')
  const bundles = allBundles.filter((entry) => entry.metricId === metricId)
  assert.equal(bundles.length, ids.length > 0 ? 1 : 0, 'Purpose grants require an atomic bundle')
  if (ids.length === 0) return 0

  const bundle = bundles[0]
  assert(bundle && bundle.surface === surface && bundle.consumerRevision === revision, 'Purpose bundle scope mismatch')
  assert.deepEqual([...bundle.claimIds].sort(), idSet(ids), 'Purpose bundle claim coverage mismatch')
  assert(bundle.rollback.strategy === 'revert-commit' && bundle.rollback.note.trim(), 'Purpose bundle needs a rollback record')
  for (const [kind, expectedPath] of Object.entries(paths)) {
    assert.equal(bundle.artifacts[kind as keyof typeof paths].path, expectedPath, `Purpose ${kind} path mismatch`)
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
  for (const path of purpose.testedFiles) {
    assert(regression.testedArtifacts.some((pin) => pin.path === path), `${path}: missing from Product regression`)
  }
  for (const grant of grants) {
    const decision = decisions.find(({ claimId }) => claimId === grant.claimId)
    assert(decision, `${grant.claimId}: missing purpose decision`)
    const evidence = requireReviewedGrant(grant, decision, purpose, native.claims as readonly NativeClaim[])
    assert(evidence.evaluator.every((nativePin) => regression.testedArtifacts.some((pin) =>
      pin.path === nativePin.path && pin.sha256 === nativePin.sha256)), `${grant.claimId}: Product regression did not pin the Native evaluator`)
    const nativeReview = JSON.parse(readPromotionPin(evidence.contractReview).toString()) as NativeContractReview
    const evidenceActors = [decision.reviewer, decision.implementer, evidence.implementer, evidence.verifier, nativeReview.verifier]
    assert(!evidenceActors.includes(regression.author), `${grant.claimId}: Product regression authorship is not independent`)
    assert(regression.runner === undefined || (regression.runner.trim() && !evidenceActors.includes(regression.runner)),
      `${grant.claimId}: Product regression runner is not independent`)
    for (const research of [evidence.oracle, evidence.holdout, evidence.result, evidence.contractReview, ...evidence.evaluator, decision.review]) {
      assert(bundle.artifacts.regression.path !== research.path && bundle.artifacts.regression.sha256 !== research.sha256,
        `${grant.claimId}: Product regression reuses Research Evidence`)
    }
  }
  return ids.length
}

export function requirePurposeEvaluationPromotions() {
  assert(adoption.schemaVersion === 1 && product.schemaVersion === 1, 'Unknown purpose promotion schema')
  const decisions = adoption.decisions as readonly PurposeDecision[]
  const bundles = product.bundles as readonly PurposeBundle[]
  assert(decisions.every((entry) => products.some(({ metricId }) => metricId === entry.metricId)
    && ['accepted', 'held'].includes(entry.outcome)), 'Unknown purpose decision')
  assert(bundles.every((entry) => products.some(({ metricId }) => metricId === entry.metricId)), 'Unknown purpose bundle')
  return products.reduce((count, purpose) => count + requirePurposeProduct(purpose, decisions, bundles), 0)
}
