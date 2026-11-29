import { describe, expect, it } from 'vitest'
import dossier from '../research/native/boots-timing-adoption/authenticated-build.json'
import fixture from '../research/native/boots-timing-adoption/boots-native-holdout.json'
import nativeRun from '../research/native/boots-timing-adoption/boots-native-oracle-result.json'
import registry from '../research/runtime/deterministic-native-adoption.json'
import bundles from '../research/runtime/runtime-promotion-bundles.json'
import regressions from '../research/runtime/runtime-promotion-regression.json'
import { readPromotionPin, requireNativeProductRegression } from '../scripts/runtime-native-promotion'
import {
  requireNativeContract, verifyNativeHoldout,
  type NativeClaim, type NativeHoldout, type NativeResult,
} from '../src/research/deterministicNativeAdoption'
import type { PromotionBundle } from '../src/research/runtimePromotion'

const claim = registry.claims[0]! as NativeClaim
const holdout = fixture as NativeHoldout
const result = nativeRun as NativeResult
const bundle = bundles[0]! as PromotionBundle
const regression = regressions.targets[1]! as Parameters<typeof requireNativeProductRegression>[1]
const evaluate = () => { throw new Error('The mismatched evidence reached the evaluator') }

describe('deterministic Native Evidence gates', () => {
  it('requires a build match, input contract and resolved derivation parents', () => {
    expect(() => requireNativeContract(claim, { ...dossier, build: 'other' })).toThrow('source build mismatch')
    expect(() => requireNativeContract({ ...claim, contract: { ...claim.contract, inputs: [] } }, dossier)).toThrow('incomplete input contract')
    expect(() => requireNativeContract(claim, {
      ...dossier,
      derived: { ...dossier.derived, recoveredImage: { ...dossier.derived.recoveredImage, parents: ['unverified'] } },
    })).toThrow('missing derivation provenance')
  })

  it('requires held status for a conflict and preserves the reason', () => {
    const conflicted = { ...claim, decision: { ...claim.decision, conflict: 'open' as const } }
    expect(() => requireNativeContract(conflicted, dossier)).toThrow('accepted with conflict')
    expect(() => requireNativeContract({
      ...conflicted,
      decision: { ...conflicted.decision, outcome: 'held', blockers: ['source-drift'] },
    }, dossier)).not.toThrow()
  })

  it('fails before evaluation if source provenance or version drifts', () => {
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, gameVersion: '1.16.0.0' }, evaluate))
      .toThrow('oracle scope mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, {
      ...result, sourceSha256: { ...result.sourceSha256, originalExecutable: '0'.repeat(64) },
    }, evaluate)).toThrow('oracle source drift')
  })

  it('rejects copied or late holdouts and a changed oracle', () => {
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, holdoutSha256: '0'.repeat(64) }, evaluate))
      .toThrow('oracle or holdout mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, startedAt: result.holdoutFrozenAt }, evaluate))
      .toThrow('frozen before verification')
    expect(() => verifyNativeHoldout({
      ...claim, evidence: { ...claim.evidence!, verifier: claim.evidence!.implementer },
    }, dossier, holdout, { ...result, verifier: claim.evidence!.implementer }, evaluate))
      .toThrow('independent verifier required')
  })

  it('rejects output bits from a different Native terminal or result drift', () => {
    const wrongTerminal = result.outputs.map((item, index) => index === 0 ? { ...item, terminal: 'unrelated' } : item)
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, outputs: wrongTerminal }, evaluate))
      .toThrow('oracle terminal or bits mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, result, () => ({
      state: 'known', terminal: claim.contract.terminal, bits: '00000000',
    }))).toThrow('Native output mismatch')
  })

  it('requires an independent Product spec with the same claim contract and artifact hashes', () => {
    expect(() => requireNativeProductRegression(claim, {
      ...regression, native: { ...regression.native!, claimContractSha256: '0'.repeat(64) },
    }, bundle)).toThrow('Product regression contract mismatch')
    expect(() => requireNativeProductRegression(claim, {
      ...regression, native: { ...regression.native!, author: result.verifier },
    }, bundle)).toThrow('independent authorship')
    expect(() => requireNativeProductRegression(claim, {
      ...regression, native: { ...regression.native!, testedArtifacts: [] },
    }, bundle)).toThrow('tested Product artifacts mismatch')
    expect(() => readPromotionPin({ ...bundle.artifacts.runtime, sha256: '0'.repeat(64) })).toThrow('artifact drift')
  })
})
