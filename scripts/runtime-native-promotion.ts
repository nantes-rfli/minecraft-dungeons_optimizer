import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BOOTS_TIMING_SCOPE, calculateBootsNativeTiming } from '../src/domain/bootsNativeTiming.ts'
import bootSupport from '../research/runtime/artifact-native-timing-support.json' with { type: 'json' }
import {
  nativeContractSha256, requireNativeContract, verifyNativeHoldout,
  type BuildEvidence, type NativeClaim, type NativeContractReview, type NativeHoldout, type NativeResult, type ObservedNativeOutput,
} from '../src/research/deterministicNativeAdoption.ts'
import type { PromotionArtifact, PromotionBundle, PromotionRegressionResult } from '../src/research/runtimePromotion.ts'

const root = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)))
export const nativeRegistryPath = 'research/runtime/deterministic-native-adoption.json'
const bootsModule = 'src/core/bootsNativeTiming.ts'
const promotionScopePath = 'research/runtime/artifact-native-timing-support.json'
const bootsEvaluatorFiles = ['src/domain/bootsNativeTiming.ts', 'src/domain/artifactNativeTiming.ts', 'research/domain/artifact-native-timing.json']

interface NativeAdoptionRegistry {
  readonly schemaVersion: 1
  readonly builds: readonly PromotionArtifact[]
  readonly claims: readonly NativeClaim[]
}

interface ProductRegression extends PromotionRegressionResult {
  readonly native?: {
    readonly claimContractSha256: string
    readonly author: string
    readonly harness: 'playwright'
    readonly passedAt: string
    readonly testsPassed: number
    readonly spec: PromotionArtifact
    readonly testedArtifacts: readonly PromotionArtifact[]
  }
}

export function readPromotionPin(pin: PromotionArtifact): Buffer {
  assert(/^[a-f0-9]{64}$/.test(pin.sha256) && !path.isAbsolute(pin.path)
    && !pin.path.includes('\\') && !pin.path.includes('..'), `Invalid promotion artifact pin: ${pin.path}`)
  const realPath = fs.realpathSync(path.join(root, pin.path))
  assert(realPath.startsWith(`${root}${path.sep}`), `Promotion artifact escapes the repository: ${pin.path}`)
  const contents = fs.readFileSync(realPath)
  assert.equal(createHash('sha256').update(contents).digest('hex'), pin.sha256, `${pin.path}: artifact drift`)
  return contents
}

function fromBinary32(bits: string | undefined) {
  if (bits === undefined) return undefined
  assert(/^[a-f0-9]{8}$/.test(bits), 'Invalid holdout binary32 encoding')
  return Buffer.from(bits, 'hex').readFloatBE()
}

function evaluateBoots(claim: NativeClaim, input: Readonly<Partial<Record<string, string>>>): ObservedNativeOutput {
  assert(claim.contract.consumer.module === bootsModule && claim.contract.consumer.exportName === 'calculateBootsTiming', `${claim.id}: no audited consumer adapter`)
  assert(claim.contract.output.format === 'binary32' && claim.contract.output.unit === 'seconds', `${claim.id}: output type or unit mismatch`)
  const request = {
    ...claim.contract.scope,
    ...Object.fromEntries(Object.keys(BOOTS_TIMING_SCOPE)
      .filter((name) => Object.hasOwn(input, name)).map((name) => [name, input[name]])),
    internalPowerBits: input.internalPowerBits,
    statusDurationMagnitude: fromBinary32(input.statusDurationMagnitudeBits),
    cooldown: { multiplier: fromBinary32(input.multiplierBits), overrideSeconds: fromBinary32(input.overrideSecondsBits) },
  }
  assert(Object.keys(input).every((name) => Object.hasOwn(BOOTS_TIMING_SCOPE, name)
    || ['internalPowerBits', 'statusDurationMagnitudeBits', 'multiplierBits', 'overrideSecondsBits'].includes(name)), 'Unrecognized holdout input')
  const result = calculateBootsNativeTiming(request)
  const key = claim.contract.consumer.resultKey
  assert(key === 'customDuration' || key === 'cooldownGetter', `${claim.id}: unknown consumer result`)
  const fields = key === 'customDuration' ? ['internalPowerBits', 'statusDurationMagnitude'] : ['cooldown.multiplier', 'cooldown.overrideSeconds']
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name), fields, `${claim.id}: input names or order mismatch`)
  const output = result[key]
  if (output.state !== 'known') return { state: output.state }
  const bits = Buffer.alloc(4)
  bits.writeFloatBE(output.seconds)
  assert('consumer' in output, `${claim.id}: Application result has no terminal`)
  const terminals = {
    'positive-status-duration-on-owner': 'status-duration-mod-calculation-return',
    'ordinary-item-getter': 'ordinary-item-cooldown-getter-return',
  } as const
  const terminal = terminals[output.consumer as keyof typeof terminals]
  assert(terminal, `${claim.id}: unmapped Application terminal ${output.consumer}`)
  return { state: 'known', terminal, bits: bits.toString('hex') }
}

export function requireNativeProductRegression(claim: NativeClaim, regression: ProductRegression, bundle?: PromotionBundle) {
  if (regression.status !== 'passed') {
    assert(!regression.native && !bundle, `${claim.id}: unpassed Product regression cannot carry a promotion`)
    return
  }
  const evidence = claim.evidence
  assert(claim.decision.outcome === 'accepted' && evidence && bundle, `${claim.id}: passed Product regression needs accepted Native evidence and an atomic bundle`)
  const record = regression.native
  assert(record && regression.targetId === claim.id && regression.gameVersion === claim.contract.scope.gameVersion
    && record.claimContractSha256 === nativeContractSha256(claim.contract), `${claim.id}: Product regression contract mismatch`)
  assert(record.author.trim() && record.author !== evidence.implementer && record.author !== evidence.verifier,
    `${claim.id}: Product regression must have independent authorship`)
  assert(Number.isFinite(Date.parse(record.passedAt)) && Number.isInteger(record.testsPassed) && record.testsPassed > 0,
    `${claim.id}: Product regression has no run result`)
  const researchArtifacts = [evidence.oracle, evidence.holdout, evidence.result, evidence.contractReview, ...evidence.evaluator]
  assert(regression.sourceRef === record.spec.path
    && researchArtifacts.every((pin) => record.spec.path !== pin.path && record.spec.sha256 !== pin.sha256),
    `${claim.id}: Product regression reuses Native validation evidence`)
  assert(record.harness === 'playwright' && /^e2e\/[a-z0-9][\w.-]*\.spec\.ts$/.test(record.spec.path),
    `${claim.id}: Product regression must be a Playwright e2e spec`)
  assert.deepEqual(bundle.artifacts.regression, record.spec, `${claim.id}: regression bundle pin mismatch`)
  assert(bundle.artifacts.runtime.path === claim.contract.consumer.module, `${claim.id}: Product consumer bundle mismatch`)
  const productArtifacts = [bundle.artifacts.runtime, bundle.artifacts['support-manifest'], bundle.artifacts.explanation, bundle.artifacts.coverage]
  assert(new Set([...productArtifacts, record.spec].map(({ path }) => path)).size === 5, `${claim.id}: atomic artifacts must use distinct paths`)
  assert(new Set(record.testedArtifacts.map(({ path }) => path)).size === record.testedArtifacts.length
    && [...productArtifacts, ...evidence.evaluator].every((expected) => record.testedArtifacts
      .some((actual) => actual.path === expected.path && actual.sha256 === expected.sha256)),
  `${claim.id}: tested Product artifacts mismatch`)
  for (const pin of [...record.testedArtifacts, record.spec]) readPromotionPin(pin)
}

function requireBootsGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === promotionScopePath, `${claim.id}: Boots support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  assert(support.schemaVersion === 1 && Object.keys(BOOTS_TIMING_SCOPE).every((key) => Object.hasOwn(support, key)
    && support[key] === claim.contract.scope[key as keyof typeof BOOTS_TIMING_SCOPE])
    && support.surface === claim.contract.consumer.surface && support.claims[claim.contract.consumer.resultKey] === claim.id,
    `${claim.id}: support manifest binding mismatch`)
  const coverage = JSON.parse(readPromotionPin(bundle.artifacts.coverage).toString())
  assert(coverage.schemaVersion === 1 && coverage.surface === claim.contract.consumer.surface
    && coverage.claims.includes(claim.id) && coverage.catalogEquipmentAdded === 0 && coverage.observedInputsRemoved === 0,
    `${claim.id}: claim coverage must stay within the conditional calculator`)
}

const adapters = new Map([[bootsModule, {
  evaluate: evaluateBoots,
  evaluatorFiles: bootsEvaluatorFiles,
  requireGrant: requireBootsGrant,
}]])

export function loadNativeAdoptions(regressions: readonly ProductRegression[], promotions: readonly PromotionBundle[]) {
  const registry = JSON.parse(fs.readFileSync(path.join(root, nativeRegistryPath), 'utf8')) as NativeAdoptionRegistry
  assert.equal(registry.schemaVersion, 1)
  assert.equal(new Set(registry.claims.map((claim) => claim.id)).size, registry.claims.length, 'Duplicate deterministic Native claim')
  const activeBootsGrants = Object.entries(bootSupport.claims)
  for (const [resultKey, id] of activeBootsGrants) {
    assert(registry.claims.some((claim) => claim.id === id && claim.contract.consumer.resultKey === resultKey
      && claim.contract.consumer.module === bootsModule) && promotions.some((item) => item.targetId === id), `${id}: active Product grant lacks a Native promotion`)
  }
  const builds = registry.builds.map((pin) => {
    const source = JSON.parse(readPromotionPin(pin).toString()) as BuildEvidence
    assert(source.records.length, 'Authenticated release requires provenance records')
    for (const record of source.records) readPromotionPin(record)
    return source
  })
  return registry.claims.map((claim, index) => {
    const scope = claim.contract.scope
    const matchingBuilds = builds.filter((build) => build.gameVersion === scope.gameVersion && build.build === scope.build && build.platform === scope.platform)
    assert(matchingBuilds.length === 1 && matchingBuilds[0], `${claim.id}: missing or ambiguous authenticated release`)
    const source = matchingBuilds[0]
    requireNativeContract(claim, source)
    const adapter = adapters.get(claim.contract.consumer.module)
    if (claim.decision.outcome === 'accepted') {
      assert(adapter && claim.evidence, `${claim.id}: missing Native evidence or audited adapter`)
      assert.deepEqual(claim.evidence.evaluator.map((pin) => pin.path), adapter.evaluatorFiles, `${claim.id}: input evaluator binding mismatch`)
      for (const pin of claim.evidence.evaluator) readPromotionPin(pin)
      readPromotionPin(claim.evidence.oracle)
      const holdout = JSON.parse(readPromotionPin(claim.evidence.holdout).toString()) as NativeHoldout
      const result = JSON.parse(readPromotionPin(claim.evidence.result).toString()) as NativeResult
      const review = JSON.parse(readPromotionPin(claim.evidence.contractReview).toString()) as NativeContractReview
      verifyNativeHoldout(claim, source, holdout, result, review, (input) => adapter.evaluate(claim, input))
    }
    const regression = regressions.find((record) => record.targetId === claim.id)
    assert(regression, `${claim.id}: regression result missing`)
    const bundle = promotions.find((entry) => entry.targetId === claim.id)
    requireNativeProductRegression(claim, regression, bundle)
    if (bundle) {
      assert(adapter, `${claim.id}: missing Product adapter`)
      adapter.requireGrant(claim, bundle)
    }
    return {
      targetId: claim.id,
      targetKind: 'mechanic' as const,
      decisionRef: `${nativeRegistryPath}#/claims/${index}/decision`,
      outcome: claim.decision.outcome,
      gameVersion: scope.gameVersion,
      valueStatus: claim.decision.outcome === 'accepted' ? 'known' as const : 'unknown' as const,
      blockers: claim.decision.blockers,
    }
  })
}
