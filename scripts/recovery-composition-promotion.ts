import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { RECOVERY_COMPOSITION_GRANTS } from '../src/core/purpose/recoveryCompositionSupport.ts'
import { ENCHANT_COMPOSITION_GRANTS } from '../src/core/purpose/enchantCompositionSupport.ts'
import {
  recoveryBits, recoveryFromBits, recoveryRequestNative, recoveryApplyNative, recoverySequenceNative,
  type RecoveryRequest, type RecoveryResult, type RecoverySequenceResult, type RecoveryWrite,
} from '../src/domain/recoveryComposition.ts'
import type { NativeClaim, NativeHoldout, NativeResult, ObservedNativeOutput } from '../src/research/deterministicNativeAdoption.ts'
import type { PromotionArtifact, PromotionBundle } from '../src/research/runtimePromotion.ts'

export const recoveryCompositionModule = 'src/core/purpose/recoveryComposition.ts'
const families = ['request', 'apply', 'sequence'] as const
type Family = typeof families[number]
const context = 'windows-x64-recovery-composition-ordinary'
const surface = '/purpose/inventory'
const evidencePath = 'research/native/recovery-composition-adoption'
const paths = {
  'support-manifest': 'research/runtime/recovery-composition-support.json', explanation: 'docs/recovery-composition.md',
  coverage: 'research/runtime/recovery-composition-coverage.json', regression: 'e2e/recovery-composition.spec.ts',
} as const
const checksum = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const bits = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}$/.test(value)
function record(value: unknown, fields: readonly string[]): asserts value is Record<string, unknown> {
  assert(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length
    && fields.every((field) => Object.hasOwn(value, field)))
}
function requestOutput(value: unknown) {
  const output = value as { requested: boolean; rawBits?: string; setByCallerBits?: string }
  record(output, output.requested ? ['requested', 'rawBits', 'setByCallerBits'] : ['requested'])
  assert(typeof output.requested === 'boolean' && (!output.requested || bits(output.rawBits) && bits(output.setByCallerBits)))
  return checksum(output.requested ? [true, output.rawBits, output.setByCallerBits] : [false])
}
function applyOutput(value: unknown) {
  record(value, ['customBits', 'proposedBits', 'afterBits'])
  assert([value.customBits, value.proposedBits, value.afterBits].every(bits))
  return checksum([value.customBits, value.proposedBits, value.afterBits])
}
function sequenceOutput(value: unknown) {
  record(value, ['events', 'afterBits'])
  assert(Array.isArray(value.events) && value.events.length > 0 && bits(value.afterBits))
  const seen = new Set<string>()
  const ordered = value.events.map((step: Record<string, unknown>) => {
    record(step, step.requested ? ['id', 'requested', 'rawBits', 'setByCallerBits', 'customBits', 'proposedBits', 'afterBits'] : ['id', 'requested', 'afterBits'])
    assert(typeof step.id === 'string' && !seen.has(step.id) && typeof step.requested === 'boolean' && bits(step.afterBits))
    seen.add(step.id)
    if (!step.requested) return [step.id, false, step.afterBits]
    assert([step.rawBits, step.setByCallerBits, step.customBits, step.proposedBits].every(bits))
    return [step.id, true, step.rawBits, step.setByCallerBits, step.customBits, step.proposedBits, step.afterBits]
  })
  assert.equal(value.afterBits, value.events.at(-1).afterBits)
  return checksum([ordered, value.afterBits])
}
interface Definition {
  readonly fields: readonly string[]
  readonly terminal: string
  readonly unit: string
  readonly exportName: string
  readonly evaluate: (input: unknown) => RecoveryResult<unknown>
  readonly output: (value: unknown) => string
}
export const recoveryContracts: Record<Family, Definition> = {
  request: { fields: ['kind', 'tier', 'role', 'ownerCurrent', 'ownerMax', 'victimCurrent', 'victimMax'], terminal: 'recovery-role3-normal-request-setbycaller',
    unit: 'request-state-and-optional-binary32-health-amounts', exportName: 'recoveryRequestNative', evaluate: recoveryRequestNative, output: requestOutput },
  apply: { fields: ['ownerCurrent', 'ownerMax', 'setByCaller', 'multiplier'], terminal: 'recovery-target-snapshot-and-health-write',
    unit: 'binary32-custom-proposed-and-written-health', exportName: 'recoveryApplyNative', evaluate: recoveryApplyNative, output: applyOutput },
  sequence: { fields: ['ownerCurrent', 'ownerMax', 'events'], terminal: 'recovery-ordered-conditional-health-writes',
    unit: 'ordered-request-and-binary32-health-steps', exportName: 'recoverySequenceNative', evaluate: recoverySequenceNative, output: sequenceOutput },
}
function familyOf(claim: NativeClaim) {
  const family = families.find((item) => item === claim.contract.scope.recoveryMechanicId)
  assert(family, `${claim.id}: invalid recovery mechanic scope`)
  const definition = recoveryContracts[family]
  assert(claim.contract.scope.context === context && claim.contract.output.format === 'recovery-records-sha256'
    && claim.contract.output.unit === definition.unit && claim.contract.terminal === definition.terminal
    && claim.contract.consumer.module === recoveryCompositionModule && claim.contract.consumer.surface === surface
    && claim.contract.consumer.resultKey === family && claim.contract.consumer.exportName === definition.exportName)
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name), definition.fields)
  return family
}
export function evaluateRecoveryCompositionEvidence(claim: NativeClaim, input: unknown): ObservedNativeOutput {
  const definition = recoveryContracts[familyOf(claim)]
  const result = definition.evaluate(input)
  return result.status === 'known' ? { state: 'known', terminal: definition.terminal, bits: definition.output(result.value) } : { state: result.status }
}
type Scope = Pick<NativeResult, 'gameVersion' | 'build' | 'platform'>
type Status = 'known' | 'unknown' | 'unsupported'
interface FrozenRow { readonly id: string; readonly group: 'required-domain-reconstruction' | 'independent-holdout' | 'contract-guard'; readonly input: Readonly<Record<string, unknown>>; readonly expectedStatus: Status }
interface Frozen { readonly schemaVersion: 1; readonly frozenAt: string; readonly author: string; readonly baseline: string; readonly scope: Scope & Record<Family | 'classification', string>; readonly cases: Record<Family, FrozenRow[]> }
interface ReplayCase { readonly id: string; readonly status: Status; readonly value?: unknown; readonly trace?: unknown }
interface Replay { readonly schemaVersion: 1; readonly holdoutSha256: string; readonly sourceProofSha256: string; readonly cases: Record<Family, ReplayCase[]> }
type Attestation = Scope & Pick<NativeResult, 'schemaVersion' | 'holdoutFrozenAt' | 'startedAt' | 'verifiedAt' | 'holdoutSha256' | 'oracleSha256'> & {
  readonly frozenCommit: string; readonly nativeExecutor: string; readonly sourceProofSha256: string; readonly oracleResultSha256: string; readonly replay: PromotionArtifact
}
type SourceProof = Scope & {
  readonly authenticatedBuildPath: string; readonly authenticatedBuildSha256: string; readonly releaseIndexSha256: string; readonly manifestSha256: string;
  readonly originalExecutable: { sha256: string }; readonly mappedImageSha256: string; readonly originalPaks: Record<string, { sha256: string }>;
  readonly members: Record<string, { sha256: string }>;
  readonly machineRunner: PromotionArtifact;
  readonly nativeBinding: Record<string, unknown>;
}
type Trace = Record<string, unknown>
const F = Math.fround
const asNumber = (record: Trace, key: string) => record[key] as number
function requestTrace(input: Trace, trace: Trace, value?: RecoveryRequest) {
  const leech = input.kind === 'leeching'
  const owner = F(asNumber(input, 'ownerCurrent'))
  const maximum = F(asNumber(input, 'ownerMax'))
  const ownerBits = recoveryBits(owner)
  const maxBits = recoveryBits(maximum)
  assert.equal(trace.enchantmentId, leech ? 12 : input.kind === 'anima-melee' ? 16 : 61)
  assert.equal(trace.ownerCurrentBits, ownerBits)
  assert.equal(trace.ownerMaxBits, maxBits)
  assert.equal(trace.role, 3)
  assert.equal(trace.resolvedTier, input.tier)
  const active = leech ? F(asNumber(input, 'victimCurrent')) <= 0 : owner < maximum
  assert.equal(trace.callbackRva, leech ? 'a67440' : 'a2ba60')
  assert.equal(trace.bindingRva, leech ? '328d508' : 'a2c5c2')
  assert.equal(trace.terminalRva, leech ? active ? 'a6777e' : 'a6779a' : active ? '98950b' : 'a2bbb1')
  const base = F(leech ? .05 : input.kind === 'anima-melee' ? .02 : .04)
  if (leech) {
    assert.equal(trace.victimCurrentBits, recoveryBits(asNumber(input, 'victimCurrent')))
    assert.equal(trace.victimMaxBits, recoveryBits(asNumber(input, 'victimMax')))
    assert.equal(trace.targetDead, active)
    assert.equal(trace.observedRole, active ? 3 : null)
    assert.equal(trace.preApplyNotification, active && owner < maximum)
    if (active) assert.deepEqual(trace.explicitMaxHealthReads, [['owner', maxBits], ['victim', trace.victimMaxBits]])
  } else {
    assert.equal(trace.appliedFactorBaseBits, recoveryBits(base))
    assert.equal(trace.directHealEntered, active)
    assert.equal(trace.directHealPassedLivingRoleGuard, active)
    assert.deepEqual(trace.explicitMaxHealthReads, Array.from({ length: active ? 3 : 1 }, () => ['owner', maxBits]))
  }
  if (value) assert.equal(value.requested, active)
  if (!active) return
  assert.equal(trace.ownerFull, owner >= maximum)
  const coefficient = F(F(F(.02) * (asNumber(input, 'tier') - 1)) + base)
  const raw = F(coefficient * (leech ? F(asNumber(input, 'victimMax')) : maximum))
  const setByCaller = leech ? raw : F(Math.min(F(owner + raw), maximum) - owner)
  const rawBits = recoveryBits(raw)
  const setBits = recoveryBits(setByCaller)
  assert.equal(trace.coefficientBits, recoveryBits(coefficient))
  assert.equal(trace.rawBits, rawBits)
  if (!leech) {
    assert.deepEqual(trace.directCurrentReadBits, [ownerBits, ownerBits])
    assert.equal(trace.preMultiplierCappedAmountBits, setBits)
    assert.equal(trace.setByCallerBits, setBits)
  }
  if (value?.requested) assert.deepEqual([value.rawBits, value.setByCallerBits], [rawBits, setBits])
  if (!value) assert(raw === 0 || Math.abs(raw) < 2 ** -126)
}
function writeTrace(input: Trace, trace: Trace, value?: RecoveryWrite) {
  const owner = F(asNumber(input, 'ownerCurrent'))
  const maximum = F(asNumber(input, 'ownerMax'))
  const amount = F(asNumber(input, 'setByCaller'))
  const multiplier = F(asNumber(input, 'multiplier'))
  const custom = F(amount * multiplier)
  assert.equal(trace.ownerCurrentBits, recoveryBits(owner))
  assert.equal(trace.ownerMaxBits, recoveryBits(maximum))
  assert.equal(trace.setByCallerBits, recoveryBits(amount))
  assert.equal(trace.keyedSpecReadBits, trace.setByCallerBits)
  assert.equal(trace.receiveHealingMultiplierBits, recoveryBits(multiplier))
  assert.equal(trace.capturedMultiplierBits, trace.receiveHealingMultiplierBits)
  assert.equal(trace.targetSnapshotCaptured, true)
  assert.equal(trace.captureRva, '7b0101')
  assert.equal(trace.setterRva, '1230d67')
  assert.equal(trace.customBits, recoveryBits(custom))
  if (!value) {
    assert(amount > 0 && multiplier > 0 && (custom === 0 || Math.abs(custom) < 2 ** -126))
    assert.equal(trace.floatWriteReached, undefined)
    return
  }
  assert.equal(trace.stackedModifierBits, trace.customBits)
  const proposed = F(owner + custom)
  const written = Math.min(proposed, maximum)
  assert.equal(trace.proposedBits, recoveryBits(proposed))
  assert.equal(trace.floatWriteReached, true)
  assert.equal(trace.capActivated, proposed > maximum)
  assert.deepEqual(value, { customBits: trace.customBits, proposedBits: trace.proposedBits, afterBits: recoveryBits(written) })
  assert.equal(trace.binary32WriteBits, value.afterBits)
}
function sequenceTrace(input: Trace, trace: Trace, value: RecoverySequenceResult) {
  const events = input.events as Trace[]
  const steps = trace.events as Trace[]
  assert(Array.isArray(steps) && steps.length === events.length && value.events.length === events.length)
  const ownerMax = asNumber(input, 'ownerMax')
  let before = recoveryBits(asNumber(input, 'ownerCurrent'))
  for (const [index, event] of events.entries()) {
    const step = steps[index]!
    const outcome = value.events[index]!
    assert.equal(step.id, event.id)
    assert.equal(outcome.id, event.id)
    assert.equal(step.beforeBits, before)
    const ownerCurrent = recoveryFromBits(before)
    if (event.kind === 'health-observation') {
      assert.equal(step.ownerCurrentReadBits, recoveryBits(asNumber(event, 'current')))
      assert.equal(step.request, undefined)
      assert.equal(step.apply, undefined)
      assert.equal(outcome.requested, false)
      assert.equal(outcome.afterBits, step.ownerCurrentReadBits)
    } else {
      requestTrace({ ...event, ownerCurrent, ownerMax }, step.request as Trace, outcome)
      if (outcome.requested) {
        const { customBits, proposedBits, afterBits } = outcome
        writeTrace({ ownerCurrent, ownerMax, setByCaller: recoveryFromBits(outcome.setByCallerBits), multiplier: event.multiplier },
          step.apply as Trace, { customBits, proposedBits, afterBits })
      } else {
        assert.equal(step.apply, undefined)
        assert.equal(outcome.afterBits, before)
      }
    }
    before = outcome.afterBits
  }
  assert.equal(value.afterBits, before)
}
function verifyTrace(family: Family, input: Trace, replay: ReplayCase) {
  const trace = replay.trace as Trace
  if (replay.status === 'known') {
    assert(trace && typeof trace === 'object')
    if (family === 'request') requestTrace(input, trace, replay.value as RecoveryRequest)
    if (family === 'apply') writeTrace(input, trace, replay.value as RecoveryWrite)
    if (family === 'sequence') sequenceTrace(input, trace, replay.value as RecoverySequenceResult)
  } else if (replay.id === 'request-non-normal-raw') requestTrace(input, trace)
  else if (['apply-multiply-subnormal', 'apply-multiply-underflow'].includes(replay.id)) writeTrace(input, trace)
}
export function normalizeRecoveryEvidence(claim: NativeClaim, holdoutBytes: Buffer, resultBytes: Buffer,
  readPin: (pin: PromotionArtifact) => Buffer): { holdout: NativeHoldout; result: NativeResult } {
  const family = familyOf(claim)
  const definition = recoveryContracts[family]
  const frozen = JSON.parse(holdoutBytes.toString()) as Frozen
  const attestation = JSON.parse(resultBytes.toString()) as Attestation
  assert(claim.evidence?.holdout.path === `${evidencePath}/holdout.json` && claim.evidence.oracle.path === `${evidencePath}/oracle.py`
    && claim.evidence.result.path === `${evidencePath}/r3-replay-attestation.json` && claim.buildSource === `${evidencePath}/authenticated-build.json`
    && attestation.replay.path === `${evidencePath}/oracle-result.json` && frozen.baseline === '05fe4b79d320f2982a6aaa549fceedb4572c1573'
    && attestation.frozenCommit === 'b110f0c9842d7f0671d7413fcf9c1f1526cc64de'
    && frozen.frozenAt === attestation.holdoutFrozenAt && frozen.author === attestation.nativeExecutor, `${claim.id}: unexpected recovery evidence origin`)
  const raw = JSON.parse(readPin(attestation.replay).toString()) as Replay
  const proof = JSON.parse(readPin({ path: `${evidencePath}/source-proof.json`, sha256: attestation.sourceProofSha256 }).toString()) as SourceProof
  readPin({ path: proof.authenticatedBuildPath, sha256: proof.authenticatedBuildSha256 })
  assert.equal(proof.machineRunner.path, 'research/native/soul-composition-adoption/oracle.py')
  readPin(proof.machineRunner)
  const binding = proof.nativeBinding
  assert.equal(binding.sharedSetByCallerKeyRva, '0x4484498')
  assert.equal(binding.receiveHealingAttributeRva, '0x4484d30')
  assert.equal(binding.healthAttributeRva, '0x4484a88')
  assert.equal(binding.customCalculator, '0x7b0090')
  assert.equal(binding.healthPreWrite, '0x7cebc0')
  assert.equal(binding.floatPropertyWrite, '0x1230d60')
  assert.equal(binding.captureDescriptorFlags, '0x101')
  assert.deepEqual(binding.healModifierOperation, { leeching: 0, anima: 0 })
  assert.equal((binding.heartstealer as Trace).fixedRecordBits, '0c00000001000000000000000000000002000000')
  assert(attestation.oracleResultSha256 === attestation.replay.sha256 && raw.holdoutSha256 === attestation.holdoutSha256
    && raw.sourceProofSha256 === attestation.sourceProofSha256 && frozen.schemaVersion === 1 && raw.schemaVersion === 1 && attestation.schemaVersion === 1)
  const scope = { gameVersion: frozen.scope.gameVersion, build: frozen.scope.build, platform: frozen.scope.platform, context, recoveryMechanicId: family }
  assert.deepEqual([proof.gameVersion, proof.build, proof.platform], [scope.gameVersion, scope.build, scope.platform])
  assert.deepEqual([attestation.gameVersion, attestation.build, attestation.platform], [scope.gameVersion, scope.build, scope.platform])
  const sourceSha256 = {
    releaseIndex: proof.releaseIndexSha256, manifest: proof.manifestSha256, originalExecutable: proof.originalExecutable.sha256,
    recoveredImage: proof.mappedImageSha256,
    ...Object.fromEntries(Object.entries(proof.originalPaks).map(([name, record]) => [name, record.sha256])),
    ...Object.fromEntries(Object.entries(proof.members).map(([name, record]) => [name, record.sha256])),
  }
  const fixed = frozen.cases[family]
  const actual = raw.cases[family]
  assert.equal(fixed.length, actual.length)
  assert.equal(new Set(actual.map((row) => row.id)).size, actual.length)
  const trials = fixed.map((row) => {
    const result = actual.find((other) => other.id === row.id)
    assert(result && row.expectedStatus === result.status, `${claim.id}/${row.id}: Native boundary mismatch`)
    verifyTrace(family, row.input, result)
    return { case: { id: row.id, claim: claim.holdoutGroup, input: row.input }, result, publicReconstruction: row.group === 'required-domain-reconstruction' }
  })
  const published = trials.filter(({ publicReconstruction }) => publicReconstruction)
  assert.equal(published.length, { request: 9, apply: 2, sequence: 2 }[family])
  for (const { case: input, result } of published) {
    assert.equal(result.status, 'known')
    assert.deepEqual(evaluateRecoveryCompositionEvidence(claim, input.input), { state: 'known', terminal: definition.terminal, bits: definition.output(result.value) })
  }
  const independent = trials.filter(({ publicReconstruction }) => !publicReconstruction)
  return {
    holdout: { schemaVersion: 1, ...scope, criteria: { native: frozen.scope[family], guards: frozen.scope.classification },
      nativeCases: independent.filter(({ result }) => result.status === 'known').map(({ case: row }) => ({ ...row, boundary: frozen.scope[family] })),
      guardCases: independent.flatMap(({ case: row, result }) => result.status === 'known' ? [] : [{ ...row, state: result.status }]) },
    result: { schemaVersion: 1, ...scope, verifier: attestation.nativeExecutor, startedAt: attestation.startedAt, verifiedAt: attestation.verifiedAt,
      holdoutFrozenAt: attestation.holdoutFrozenAt, holdoutSha256: attestation.holdoutSha256, oracleSha256: attestation.oracleSha256, sourceSha256,
      outputs: independent.flatMap(({ case: row, result }) => result.status === 'known'
        ? [{ id: row.id, claim: row.claim, terminal: definition.terminal, bits: definition.output(result.value) }] : []) },
  }
}
export const recoveryCompositionGrants = () => families.flatMap((family) => {
  const id = RECOVERY_COMPOSITION_GRANTS[family]
  return id ? [{ module: recoveryCompositionModule, id, resultKey: family, key: 'recoveryMechanicId' as const, identity: family }] : []
})
export function requireRecoveryCompositionGrant(claim: NativeClaim, bundle: PromotionBundle,
  conditionalCoverage: (claim: NativeClaim, bundle: PromotionBundle, grants: readonly string[]) => void) {
  assert.equal(RECOVERY_COMPOSITION_GRANTS[familyOf(claim)], claim.id)
  const grants = recoveryCompositionGrants()
  assert(grants.length === families.length && ENCHANT_COMPOSITION_GRANTS.enumeration && ENCHANT_COMPOSITION_GRANTS.aggregation)
  for (const key of Object.keys(paths) as (keyof typeof paths)[]) assert.equal(bundle.artifacts[key].path, paths[key])
  conditionalCoverage(claim, bundle, grants.map(({ id }) => id))
}
