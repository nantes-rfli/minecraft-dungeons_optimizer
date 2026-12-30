import assert from 'node:assert/strict'
import {
  RUNTIME_PROMOTION_REGRESSION_SCHEMA_VERSION,
  type PromotionArtifact, type PromotionRegressionResult, type RuntimePromotionRegressionArtifact,
} from '../src/research/runtimePromotion.ts'

interface NativeProductRun {
  readonly author: string
  readonly harness: 'playwright'
  readonly passedAt: string
  readonly testsPassed: number
  readonly spec: PromotionArtifact
  readonly testedArtifacts: readonly PromotionArtifact[]
}
type ClaimContract = { readonly claimContractSha256: string }
type ProductRegressionLink = ClaimContract & { readonly runId: string }
export type ProductRegression = PromotionRegressionResult & { readonly native?: ClaimContract & NativeProductRun }
export interface NativeProductRegressionArtifact extends RuntimePromotionRegressionArtifact {
  readonly nativeRuns: Readonly<Record<string, NativeProductRun>>
  readonly targets: readonly (PromotionRegressionResult & { readonly native?: ProductRegressionLink })[]
}

const runFields = ['author', 'harness', 'passedAt', 'testsPassed', 'spec', 'testedArtifacts'] as const
const validId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const digest = /^[a-f0-9]{64}$/

export function resolveNativeProductRegressions(artifact: NativeProductRegressionArtifact): readonly ProductRegression[] {
  assert.equal(artifact.schemaVersion, RUNTIME_PROMOTION_REGRESSION_SCHEMA_VERSION, 'Unknown Product regression source schema')
  const { nativeRuns, targets } = artifact
  assert(nativeRuns && typeof nativeRuns === 'object' && !Array.isArray(nativeRuns), 'Missing Native Product runs')
  for (const [runId, run] of Object.entries(nativeRuns)) {
    assert(validId.test(runId) && run && typeof run === 'object' && Object.keys(run).length === runFields.length
      && runFields.every((key) => Object.hasOwn(run, key)) && Array.isArray(run.testedArtifacts),
    `Invalid Native Product run: ${runId}`)
  }
  const used = new Set<string>()
  const resolved = targets.map(({ native, ...target }): ProductRegression => {
    if (native === undefined) return target
    const { targetId, status } = target
    assert(status === 'passed' && native && typeof native === 'object' && Object.keys(native).length === 2
      && Object.hasOwn(native, 'claimContractSha256') && typeof native.claimContractSha256 === 'string' && digest.test(native.claimContractSha256)
      && Object.hasOwn(native, 'runId') && typeof native.runId === 'string' && validId.test(native.runId),
    `${targetId}: invalid Native Product run link`)
    const { claimContractSha256, runId } = native
    assert(Object.hasOwn(nativeRuns, runId), `${targetId}: missing Native Product run ${runId}`)
    used.add(runId)
    return { ...target, native: { claimContractSha256, ...nativeRuns[runId]! } }
  })
  for (const runId of Object.keys(nativeRuns)) assert(used.has(runId), `Orphan Native Product run: ${runId}`)
  return resolved
}
