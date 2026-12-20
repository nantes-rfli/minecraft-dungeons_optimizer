import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { SOUL_COMPOSITION_GRANTS, SOUL_COMPOSITION_SURFACE } from '../src/core/purpose/soulCompositionSupport.ts'
import { ENCHANT_COMPOSITION_GRANTS } from '../src/core/purpose/enchantCompositionSupport.ts'
import {
  soulCaptureNative, soulSiphonNative, soulGatheringNative, soulArtifactGateNative, soulAffectorNative,
  type SoulResult, SOUL_ARTIFACTS, SOUL_GATHERING_CONTRIBUTIONS, type SoulArtifact,
} from '../src/domain/soulComposition.ts'
import type { NativeClaim, NativeHoldout, NativeResult, ObservedNativeOutput } from '../src/research/deterministicNativeAdoption.ts'
import type { PromotionArtifact, PromotionBundle } from '../src/research/runtimePromotion.ts'

export const soulCompositionModule = 'src/core/purpose/soulComposition.ts'
const families = ['capture', 'siphon', 'gathering', 'gate', 'affector'] as const
type Family = typeof families[number]
const context = 'windows-x64-soul-composition-ordinary'
const paths = {
  'support-manifest': 'research/runtime/soul-composition-support.json',
  explanation: 'docs/soul-composition.md', coverage: 'research/runtime/soul-composition-coverage.json',
  regression: 'e2e/soul-composition.spec.ts',
} as const

const checksum = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
function floatBits(value: unknown) {
  assert(typeof value === 'number' && Number.isFinite(value))
  const buffer = Buffer.alloc(4)
  buffer.writeFloatBE(value)
  return buffer.toString('hex')
}
function intBits(value: unknown) {
  assert(typeof value === 'number' && Number.isInteger(value))
  const buffer = Buffer.alloc(4)
  buffer.writeInt32BE(value)
  return buffer.toString('hex')
}
function record(value: unknown, fields: readonly string[]): asserts value is Record<string, unknown> {
  assert(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length
    && fields.every((field) => Object.hasOwn(value, field)))
}
function captureOutput(value: unknown) {
  record(value, ['perApplication', 'balances', 'integerCounts'])
  assert(Array.isArray(value.balances) && Array.isArray(value.integerCounts) && value.balances.length === value.integerCounts.length
    && value.integerCounts.every((entry) => Number.isInteger(entry) && entry >= 0))
  return checksum([floatBits(value.perApplication), value.balances.map(floatBits), value.integerCounts])
}
function siphonOutput(value: unknown) {
  record(value, ['nextSeed', 'low23', 'success', 'requested'])
  assert(Number.isInteger(value.nextSeed) && Number.isInteger(value.low23) && typeof value.success === 'boolean' && Number.isInteger(value.requested))
  return checksum([value.nextSeed, value.low23, value.success, value.requested])
}
function gatheringOutput(value: unknown) {
  record(value, ['gathering', 'multiplier'])
  return checksum([floatBits(value.gathering), floatBits(value.multiplier)])
}
function gateOutput(value: unknown) {
  record(value, ['canUse', 'checkedSouls'])
  assert(typeof value.canUse === 'boolean' && typeof value.checkedSouls === 'boolean')
  return checksum([value.canUse, value.checkedSouls])
}

interface Definition {
  readonly fields: readonly string[]
  readonly terminal: string
  readonly format: string
  readonly unit: string
  readonly exportName: string
  readonly evaluate: (input: unknown) => SoulResult<unknown>
  readonly output: (value: unknown) => string
}
export const soulContracts: Record<Family, Definition> = {
  capture: {
    fields: ['gathering', 'multiplier', 'start', 'maximum', 'applications'], terminal: 'soul-capture-apply-clamp-and-integer-read',
    format: 'soul-records-sha256', unit: 'binary32-soul-balances-and-integer-reads', exportName: 'soulCaptureNative',
    evaluate: soulCaptureNative, output: captureOutput,
  },
  siphon: {
    fields: ['tier', 'seed', 'role', 'soulComponent'], terminal: 'soul-siphon-stream-and-generation-requests',
    format: 'soul-records-sha256', unit: 'stream-seed-23-bit-draw-and-count', exportName: 'soulSiphonNative',
    evaluate: soulSiphonNative, output: siphonOutput,
  },
  gathering: {
    fields: ['contributions'], terminal: 'soul-qualified-gathering-and-multiplier', format: 'soul-records-sha256',
    unit: 'binary32-gathering-and-multiplier', exportName: 'soulGatheringNative', evaluate: soulGatheringNative, output: gatheringOutput,
  },
  gate: {
    fields: ['artifact', 'slot', 'souls', 'cooldownCounts', 'role', 'owner', 'bypass'], terminal: 'soul-artifact-normal-use-predicate',
    format: 'soul-records-sha256', unit: 'predicate-and-integer-read-branch', exportName: 'soulArtifactGateNative',
    evaluate: soulArtifactGateNative, output: gateOutput,
  },
  affector: {
    fields: ['count', 'multiplier'], terminal: 'soul-generation-count-after-affector', format: 'int32', unit: 'request-count',
    exportName: 'soulAffectorNative', evaluate: soulAffectorNative, output: intBits,
  },
}
function familyOf(claim: NativeClaim): Family {
  const family = families.find((item) => item === claim.contract.scope.soulMechanicId)
  assert(family, `${claim.id}: invalid Soul mechanic scope`)
  const definition = soulContracts[family]
  assert(claim.contract.scope.context === context && claim.contract.output.format === definition.format
    && claim.contract.output.unit === definition.unit && claim.contract.terminal === definition.terminal
    && claim.contract.consumer.module === soulCompositionModule && claim.contract.consumer.surface === SOUL_COMPOSITION_SURFACE
    && claim.contract.consumer.resultKey === family && claim.contract.consumer.exportName === definition.exportName)
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name), definition.fields)
  return family
}
export function evaluateSoulCompositionEvidence(claim: NativeClaim, input: unknown): ObservedNativeOutput {
  const definition = soulContracts[familyOf(claim)]
  const result = definition.evaluate(input)
  return result.status === 'known' ? { state: 'known', terminal: definition.terminal, bits: definition.output(result.value) }
    : { state: result.status }
}

type Scope = Pick<NativeResult, 'gameVersion' | 'build' | 'platform'>
type HoldoutRow = { readonly id: string; readonly input: Readonly<Record<string, unknown>>; readonly expectedStatus: 'known' | 'unknown' | 'unsupported' }
interface Frozen {
  readonly schemaVersion: 1
  readonly baseline: string
  readonly frozenAt: string
  readonly scope: Scope & Readonly<Record<Family | 'classification', string>>
  readonly cases: Readonly<Record<Family, readonly HoldoutRow[]>>
  readonly eligibleContributions: Readonly<Record<'melee' | 'ranged' | 'artifact' | 'effects', readonly string[]>>
}
interface ReplayCase {
  readonly id: string
  readonly status: 'known' | 'unknown' | 'unsupported'
  readonly value?: unknown
  readonly trace?: unknown
}
interface Replay {
  readonly schemaVersion: 1
  readonly holdoutSha256: string
  readonly sourceProofSha256: string
  readonly cases: Readonly<Record<Family, readonly ReplayCase[]>>
}
type Attestation = Scope & Pick<NativeResult, 'schemaVersion' | 'holdoutFrozenAt' | 'startedAt' | 'verifiedAt' | 'holdoutSha256' | 'oracleSha256'> & {
  readonly frozenCommit: string
  readonly nativeExecutor: string
  readonly sourceProofSha256: string
  readonly oracleResultSha256: string
  readonly replay: PromotionArtifact
}
type SourceProof = Scope & {
  readonly authenticatedBuildPath: string
  readonly authenticatedBuildSha256: string
  readonly releaseIndexSha256: string
  readonly manifestSha256: string
  readonly originalExecutable: { readonly sha256: string }
  readonly mappedImageSha256: string
  readonly originalPaks: Readonly<Record<string, { readonly sha256: string }>>
  readonly members: Readonly<Record<string, { readonly sha256: string }>>
}
const evidencePath = 'research/native/soul-composition-adoption'

function verifyReplayTrace(family: Family, input: HoldoutRow['input'], row: ReplayCase) {
  if (family === 'capture') {
    const value = row.value as { perApplication: number; balances: number[]; integerCounts: number[] }
    const trace = row.trace as { captureInputBits: string[]; perApplicationBits: string; balanceBits: string[]; candidateBeforeClampBits: string[]; integerReadout: number[] }
    assert.deepEqual(trace.captureInputBits, [input.gathering, input.multiplier, input.start, input.maximum].map(floatBits))
    assert.equal(trace.perApplicationBits, floatBits(value.perApplication))
    assert.deepEqual(trace.balanceBits, value.balances.map(floatBits))
    assert.deepEqual(trace.integerReadout, value.integerCounts)
    let balance = Math.fround(input.start as number)
    const candidates = value.balances.map((next) => {
      const bits = floatBits(Math.fround(balance + value.perApplication))
      balance = next
      return bits
    })
    assert.deepEqual(trace.candidateBeforeClampBits, candidates)
  } else if (family === 'siphon') {
    const value = row.value as { low23: number; requested: number }
    const trace = row.trace as { decision: { randomBits: string; thresholdBits: string }; requested: number }
    assert.equal(trace.decision.randomBits, floatBits(value.low23 / 8388608))
    assert.equal(trace.decision.thresholdBits, floatBits(0.2))
    assert.equal(trace.requested, value.requested)
  } else if (family === 'gathering') {
    const value = row.value as { gathering: number; multiplier: number }
    const trace = row.trace as { gatheringBits: string; multiplierBits: string }
    assert.equal(trace.gatheringBits, floatBits(value.gathering))
    assert.equal(trace.multiplierBits, floatBits(value.multiplier))
  } else if (family === 'gate') {
    const value = row.value as { checkedSouls: boolean }
    const trace = row.trace as { soulsInputBits: string; thresholdBits?: string; integerComparisonBits?: string; integerReadout?: number }
    assert.equal(trace.soulsInputBits, floatBits(input.souls))
    if (value.checkedSouls) {
      const integer = Math.trunc(Math.fround(input.souls as number))
      assert.equal(trace.thresholdBits, floatBits(SOUL_ARTIFACTS[input.artifact as SoulArtifact]))
      assert.equal(trace.integerReadout, integer)
      assert.equal(trace.integerComparisonBits, floatBits(integer))
    } else assert(trace.thresholdBits === undefined && trace.integerComparisonBits === undefined && trace.integerReadout === undefined)
  } else if (family === 'affector') {
    const trace = row.trace as { integerStore: number; requestedCallbacks: number; entryValue: number }
    assert.equal(trace.integerStore, row.value)
    assert.equal(trace.requestedCallbacks, row.value)
    assert.equal(trace.entryValue, input.multiplier)
  }
}
export function normalizeSoulEvidence(claim: NativeClaim, holdoutBytes: Buffer, resultBytes: Buffer,
  readPin: (pin: PromotionArtifact) => Buffer): { holdout: NativeHoldout; result: NativeResult } {
  const family = familyOf(claim)
  const definition = soulContracts[family]
  const frozen = JSON.parse(holdoutBytes.toString()) as Frozen
  const attestation = JSON.parse(resultBytes.toString()) as Attestation
  assert(claim.evidence?.holdout.path === `${evidencePath}/holdout.json` && claim.evidence.oracle.path === `${evidencePath}/oracle.py`
    && claim.evidence.result.path === `${evidencePath}/r3-replay-attestation.json`
    && claim.buildSource === `${evidencePath}/authenticated-build.json`
    && attestation.replay.path === `${evidencePath}/oracle-result.json`
    && frozen.baseline === '412245e038ac56bbd51e4bcc832c7b7b8226c1e7'
    && attestation.frozenCommit === '3a7d99ffc702b78317a011442c0792a80e12a625'
    && frozen.frozenAt === attestation.holdoutFrozenAt, `${claim.id}: unexpected Soul evidence origin`)
  const raw = JSON.parse(readPin(attestation.replay).toString()) as Replay
  const proof = JSON.parse(readPin({ path: `${evidencePath}/source-proof.json`, sha256: attestation.sourceProofSha256 }).toString()) as SourceProof
  readPin({ path: proof.authenticatedBuildPath, sha256: proof.authenticatedBuildSha256 })
  assert(attestation.oracleResultSha256 === attestation.replay.sha256 && raw.holdoutSha256 === attestation.holdoutSha256
    && raw.sourceProofSha256 === attestation.sourceProofSha256 && frozen.schemaVersion === 1 && raw.schemaVersion === 1
    && attestation.schemaVersion === 1,
  `${claim.id}: Soul replay pin mismatch`)
  const scope = { gameVersion: frozen.scope.gameVersion, build: frozen.scope.build, platform: frozen.scope.platform, context, soulMechanicId: family }
  assert.deepEqual([proof.gameVersion, proof.build, proof.platform], [scope.gameVersion, scope.build, scope.platform])
  assert.deepEqual([attestation.gameVersion, attestation.build, attestation.platform], [scope.gameVersion, scope.build, scope.platform])
  assert.deepEqual(Object.values(frozen.eligibleContributions).flat().sort(), Object.keys(SOUL_GATHERING_CONTRIBUTIONS).sort(),
    'Soul contribution identity population mismatch')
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
    assert(result && result.status === row.expectedStatus, `${claim.id}: original classification mismatch for ${row.id}`)
    if (result.status === 'known') verifyReplayTrace(family, row.input, result)
    return { case: { id: row.id, claim: claim.holdoutGroup, input: row.input }, result }
  })
  return {
    holdout: {
      schemaVersion: 1, ...scope, criteria: { native: frozen.scope[family], guards: frozen.scope.classification },
      nativeCases: trials.filter(({ result }) => result.status === 'known').map((entry) => ({ ...entry.case, boundary: frozen.scope[family] })),
      guardCases: trials.flatMap(({ case: input, result }) => result.status === 'known' ? [] : [{ ...input, state: result.status }]),
    },
    result: {
      schemaVersion: 1, ...scope, verifier: attestation.nativeExecutor, startedAt: attestation.startedAt,
      verifiedAt: attestation.verifiedAt, holdoutFrozenAt: attestation.holdoutFrozenAt,
      holdoutSha256: attestation.holdoutSha256, oracleSha256: attestation.oracleSha256, sourceSha256,
      outputs: trials.flatMap(({ case: input, result }) => result.status === 'known'
        ? [{ id: input.id, claim: input.claim, terminal: definition.terminal, bits: definition.output(result.value) }] : []),
    },
  }
}

export const soulCompositionGrants = () => families.flatMap((family) => {
  const id = SOUL_COMPOSITION_GRANTS[family]
  return id ? [{ module: soulCompositionModule, id, resultKey: family, key: 'soulMechanicId' as const, identity: family }] : []
})
export function requireSoulCompositionGrant(claim: NativeClaim, bundle: PromotionBundle,
  conditionalCoverage: (claim: NativeClaim, bundle: PromotionBundle, grants: readonly string[]) => void) {
  const family = familyOf(claim)
  assert.equal(SOUL_COMPOSITION_GRANTS[family], claim.id)
  const grants = soulCompositionGrants()
  assert(grants.length === families.length && ENCHANT_COMPOSITION_GRANTS.enumeration && ENCHANT_COMPOSITION_GRANTS.aggregation,
    'Soul composition requires the five dependent grants and confirmed Enchant projection')
  for (const key of Object.keys(paths) as (keyof typeof paths)[]) assert.equal(bundle.artifacts[key].path, paths[key])
  conditionalCoverage(claim, bundle, grants.map(({ id }) => id))
}
