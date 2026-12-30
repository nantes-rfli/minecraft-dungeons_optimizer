import { describe, expect, it } from 'vitest'
import dossier from '../research/native/boots-timing-adoption/authenticated-build.json'
import fixture from '../research/native/boots-timing-adoption/boots-native-holdout.json'
import nativeRun from '../research/native/boots-timing-adoption/boots-native-oracle-result.json'
import nativeContractReview from '../research/native/boots-timing-adoption/boots-native-contract-review.json'
import registry from '../research/runtime/deterministic-native-adoption.json'
import bundles from '../research/runtime/runtime-promotion-bundles.json'
import regressions from '../research/runtime/runtime-promotion-regression.json'
import { resolveNativeProductRegressions, type NativeProductRegressionArtifact } from '../scripts/native-product-regression-runs'
import { readPromotionPin, requireNativeProductRegression } from '../scripts/runtime-native-promotion'
import {
  requireConsistentBuildSources, requireNativeContract, verifyNativeHoldout,
  type NativeClaim, type NativeContractReview, type NativeHoldout, type NativeResult,
} from '../src/research/deterministicNativeAdoption'
import type { PromotionBundle } from '../src/research/runtimePromotion'

const claim = registry.claims[0]! as NativeClaim
const holdout = fixture as NativeHoldout
const result = nativeRun as NativeResult
const review = nativeContractReview as NativeContractReview
const bundle = bundles[0]! as PromotionBundle
const regression = resolveNativeProductRegressions(regressions as NativeProductRegressionArtifact).find(({ targetId }) => targetId === claim.id)!
const evaluate = () => { throw new Error('The mismatched evidence reached the evaluator') }

describe('deterministic Native Evidence gates', () => {
  it('rejects conflicting digests for the same source in a distribution build', () => {
    expect(() => requireConsistentBuildSources([dossier, dossier])).not.toThrow()
    expect(() => requireConsistentBuildSources([dossier, {
      ...dossier, originals: { ...dossier.originals, manifest: { ...dossier.originals.manifest, sha256: '0'.repeat(64) } },
    }])).toThrow('conflicting Native source manifest')
  })

  it('requires a build match, input contract and resolved derivation parents', () => {
    expect(() => requireNativeContract(claim, { ...dossier, build: 'other' })).toThrow('source build mismatch')
    expect(() => requireNativeContract({ ...claim, contract: { ...claim.contract, inputs: [] } }, dossier)).toThrow('incomplete input contract')
    expect(() => requireNativeContract(claim, {
      ...dossier,
      derived: { ...dossier.derived, recoveredImage: { ...dossier.derived.recoveredImage, parents: ['unverified'] } },
    })).toThrow('missing derivation provenance')
  })

  it('keeps ordered enchant record digests out of existing scalar contracts', () => {
    expect(() => requireNativeContract({
      ...claim,
      contract: { ...claim.contract, output: { ...claim.contract.output, format: 'enchant-records-sha256' } },
    }, dossier)).toThrow('enchant record checksums require an explicit enchant scope')
  })

  it('keeps Emerald record digests out of existing scalar contracts', () => {
    expect(() => requireNativeContract({
      ...claim,
      contract: { ...claim.contract, output: { ...claim.contract.output, format: 'emerald-records-sha256' } },
    }, dossier)).toThrow('Emerald record checksums require an explicit Emerald scope')
  })

  it('keeps Soul record checksums out of existing scalar contracts', () => {
    expect(() => requireNativeContract({
      ...claim,
      contract: { ...claim.contract, output: { ...claim.contract.output, format: 'soul-records-sha256' } },
    }, dossier)).toThrow('Soul record checksums require an explicit Soul scope')
  })

  it('keeps cooldown record checksums out of existing scalar contracts', () => {
    expect(() => requireNativeContract({
      ...claim,
      contract: { ...claim.contract, output: { ...claim.contract.output, format: 'cooldown-records-sha256' } },
    }, dossier)).toThrow('cooldown record checksums require an explicit cooldown scope')
  })

  it('keeps damage record checksums out of existing scalar contracts', () => {
    expect(() => requireNativeContract({ ...claim, contract: { ...claim.contract, output: { ...claim.contract.output, format: 'damage-records-sha256' } } }, dossier))
      .toThrow('damage record checksums require an explicit damage scope')
  })

  it('keeps recovery record checksums out of existing scalar contracts', () => {
    expect(() => requireNativeContract({ ...claim, contract: { ...claim.contract, output: { ...claim.contract.output, format: 'recovery-records-sha256' } } }, dossier))
      .toThrow('recovery record checksums require an explicit recovery scope')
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
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, gameVersion: '1.16.0.0' }, review, evaluate))
      .toThrow('oracle scope mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, artifactId: 'totem-of-shielding' }, review, evaluate))
      .toThrow('oracle scope mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, rangedId: 'bow' }, review, evaluate))
      .toThrow('oracle scope mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, meleeId: 'soul-knife' }, review, evaluate))
      .toThrow('oracle scope mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, {
      ...result, sourceSha256: { ...result.sourceSha256, originalExecutable: '0'.repeat(64) },
    }, review, evaluate)).toThrow('oracle source drift')
  })

  it('rejects copied or late holdouts and a changed oracle', () => {
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, holdoutSha256: '0'.repeat(64) }, review, evaluate))
      .toThrow('oracle or holdout mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, startedAt: result.holdoutFrozenAt }, review, evaluate))
      .toThrow('frozen before verification')
    expect(() => verifyNativeHoldout({
      ...claim, evidence: { ...claim.evidence!, verifier: claim.evidence!.implementer },
    }, dossier, holdout, { ...result, verifier: claim.evidence!.implementer }, review, evaluate))
      .toThrow('independent verifier required')
  })

  it('rejects an oracle that reuses an evaluator by path or by content', () => {
    const evidence = claim.evidence!
    const evaluator = evidence.evaluator[0]!
    const samePath = { ...evidence.oracle, path: evaluator.path }
    const sameContent = { ...evidence.oracle, sha256: evaluator.sha256 }
    for (const oracle of [samePath, sameContent]) {
      expect(() => verifyNativeHoldout(
        { ...claim, evidence: { ...evidence, oracle } }, dossier, holdout,
        { ...result, oracleSha256: oracle.sha256 }, review, evaluate,
      )).toThrow('oracle or holdout mismatch')
    }
  })

  it('rejects an input contract change even when the holdout and Product accept the old input cases', () => {
    const [power, ...rest] = claim.contract.inputs
    const changed = { ...claim, contract: {
      ...claim.contract,
      inputs: [{ ...power!, format: 'decimal integer', range: 'all uint32 values' }, ...rest],
    } }
    expect(() => verifyNativeHoldout(changed, dossier, holdout, result, review, evaluate))
      .toThrow('independent Native contract review mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, result, {
      ...review, verifier: claim.evidence!.implementer,
    }, evaluate)).toThrow('independent Native contract review mismatch')
  })

  it('rejects output bits from a different Native terminal or result drift', () => {
    const wrongTerminal = result.outputs.map((item, index) => index === 0 ? { ...item, terminal: 'unrelated' } : item)
    expect(() => verifyNativeHoldout(claim, dossier, holdout, { ...result, outputs: wrongTerminal }, review, evaluate))
      .toThrow('oracle terminal or bits mismatch')
    expect(() => verifyNativeHoldout(claim, dossier, holdout, result, review, () => ({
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
    const spec = claim.evidence!.evaluator[0]!
    expect(() => requireNativeProductRegression(claim, {
      ...regression, sourceRef: spec.path, native: { ...regression.native!, spec },
    }, { ...bundle, artifacts: { ...bundle.artifacts, regression: spec } })).toThrow('reuses Native validation evidence')
    expect(() => requireNativeProductRegression(claim, {
      ...regression, sourceRef: 'not-a-suite.ts', native: {
        ...regression.native!, spec: { ...regression.native!.spec, path: 'not-a-suite.ts' },
      },
    }, bundle)).toThrow('must be a Playwright e2e spec')
    expect(() => requireNativeProductRegression(claim, {
      ...regression, native: { ...regression.native!, testedArtifacts: [] },
    }, bundle)).toThrow('tested Product artifacts mismatch')
    expect(() => readPromotionPin({ ...bundle.artifacts.runtime, sha256: '0'.repeat(64) })).toThrow('artifact drift')
  })
})
