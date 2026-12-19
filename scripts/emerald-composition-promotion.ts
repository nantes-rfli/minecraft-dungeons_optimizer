import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { EMERALD_COMPOSITION_GRANTS } from '../src/core/purpose/emeraldCompositionSupport.ts'
import { ENCHANT_COMPOSITION_GRANTS } from '../src/core/purpose/enchantCompositionSupport.ts'
import {
  selectEmeraldDropNativeEvidence, emeraldQuantityNative, luckyExplorerNative,
} from '../src/domain/emeraldComposition.ts'
import type { NativeClaim, NativeHoldout, NativeResult, ObservedNativeOutput } from '../src/research/deterministicNativeAdoption.ts'
import type { PromotionArtifact, PromotionBundle } from '../src/research/runtimePromotion.ts'

export const emeraldCompositionModule = 'src/core/purpose/emeraldComposition.ts'
const source = 'research/native/emerald-composition-adoption'
const families = ['selection', 'quantity', 'lucky'] as const
type Family = typeof families[number]
const surface = '/purpose/inventory'
const context = 'windows-x64-emerald-composition-ordinary'
const paths = {
  'support-manifest': 'research/runtime/emerald-composition-support.json',
  explanation: 'docs/emerald-composition.md',
  coverage: 'research/runtime/emerald-composition-coverage.json',
  regression: 'e2e/emerald-composition.spec.ts',
} as const

const checksum = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
function floatBits(value: number) {
  const buffer = Buffer.alloc(4)
  buffer.writeFloatBE(value)
  return buffer.toString('hex')
}
function integerBits(value: unknown) {
  assert(typeof value === 'number' && Number.isInteger(value))
  const buffer = Buffer.alloc(4)
  buffer.writeInt32BE(value)
  return buffer.toString('hex')
}

const contracts = {
  selection: {
    fields: ['prospector', 'looting', 'history', 'draws'], terminal: 'emerald-ordered-drop-record-selection',
    format: 'emerald-records-sha256', unit: 'ordered-records-and-binary32-thresholds', exportName: 'selectEmeraldDropNative',
    evaluate(input: unknown) {
      const result = selectEmeraldDropNativeEvidence(input)
      return result.status === 'known'
        ? { state: 'known' as const, terminal: this.terminal, bits: checksum([result.value.records, result.value.drawsUsed,
          result.value.thresholds.map((pair) => pair.map(floatBits))]) }
        : { state: result.status }
    },
    output(row: ReplayCase) {
      assert(row.value && typeof row.value === 'object' && !Array.isArray(row.value))
      const value = row.value as { records: unknown[]; drawsUsed: number }
      const trace = row.trace as { thresholds: readonly (readonly [string, number, string, string])[] }
      assert(trace.thresholds.length === value.drawsUsed && trace.thresholds.every((entry) =>
        entry.length === 4 && /^[a-f0-9]{8}$/.test(entry[2]) && /^[a-f0-9]{8}$/.test(entry[3])))
      return checksum([value.records, value.drawsUsed, trace.thresholds.map((entry) => [entry[2], entry[3]])])
    },
  },
  quantity: {
    fields: ['draw', 'profile'], terminal: 'emerald-record-quantity', format: 'int32',
    unit: 'emerald-units', exportName: 'emeraldQuantityNative',
    evaluate(input: unknown) {
      const result = emeraldQuantityNative(input)
      return result.status === 'known' ? { state: 'known' as const, terminal: this.terminal, bits: integerBits(result.value) }
        : { state: result.status }
    },
    output(row: ReplayCase) { return integerBits(row.value) },
  },
  lucky: {
    fields: ['tier', 'notifications', 'draws'], terminal: 'emerald-lucky-generation-requests',
    format: 'emerald-records-sha256', unit: 'ordered-notification-unit-requests', exportName: 'luckyExplorerNative',
    evaluate(input: unknown) {
      const result = luckyExplorerNative(input)
      return result.status === 'known' ? { state: 'known' as const, terminal: this.terminal, bits: checksum(result.value) }
        : { state: result.status }
    },
    output(row: ReplayCase) { return checksum(row.value) },
  },
} as const

function familyOf(claim: NativeClaim): Family {
  const family = families.find((item) => item === claim.contract.scope.emeraldMechanicId)
  assert(family, `${claim.id}: invalid Emerald mechanic scope`)
  const contract = contracts[family]
  assert(claim.contract.scope.context === context && claim.contract.output.format === contract.format
    && claim.contract.output.unit === contract.unit && claim.contract.terminal === contract.terminal
    && claim.contract.consumer.module === emeraldCompositionModule && claim.contract.consumer.surface === surface
    && claim.contract.consumer.resultKey === family && claim.contract.consumer.exportName === contract.exportName)
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name), contract.fields)
  return family
}
export function evaluateEmeraldComposition(claim: NativeClaim, input: unknown): ObservedNativeOutput {
  return contracts[familyOf(claim)].evaluate(input)
}

type Scope = Pick<NativeResult, 'gameVersion' | 'build' | 'platform'>
type HoldoutRow = { readonly id: string; readonly input: Readonly<Record<string, unknown>>; readonly expectedStatus: 'known' | 'unknown' | 'unsupported' }
interface Frozen {
  readonly schemaVersion: 1
  readonly baseline: string
  readonly frozenAt: string
  readonly scope: Scope & Readonly<Record<Family | 'classification', string>>
  readonly cases: Readonly<Record<Family, readonly HoldoutRow[]>>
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
  readonly exhaustiveQuantityBase: { readonly profile: readonly number[]; readonly draws: number; readonly returnedCounts: Record<string, number> }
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

function verifyQuantityPopulation(raw: Replay['exhaustiveQuantityBase']) {
  assert.deepEqual(raw.profile, [1, 1])
  assert.equal(raw.draws, 32768)
  const counts: Record<number, number> = {}
  for (let draw = 0; draw < raw.draws; draw++) {
    const actual = emeraldQuantityNative({ draw, profile: raw.profile })
    assert(actual.status === 'known')
    counts[actual.value] = (counts[actual.value] ?? 0) + 1
  }
  assert.deepEqual(counts, raw.returnedCounts, 'Emerald exhaustive base quantity histogram mismatch')
}

export function normalizeEmeraldEvidence(
  claim: NativeClaim, holdoutBytes: Buffer, resultBytes: Buffer, readPin: (pin: PromotionArtifact) => Buffer,
): { holdout: NativeHoldout; result: NativeResult } {
  const family = familyOf(claim)
  const contract = contracts[family]
  const frozen = JSON.parse(holdoutBytes.toString()) as Frozen
  const attestation = JSON.parse(resultBytes.toString()) as Attestation
  assert(claim.evidence?.holdout.path === `${source}/holdout.json` && claim.evidence.oracle.path === `${source}/oracle.py`
    && claim.evidence.result.path === `${source}/r3-replay-attestation.json`
    && claim.buildSource === `${source}/authenticated-build.json`
    && attestation.replay.path === `${source}/oracle-result.json`
    && frozen.baseline === '66e4e6ccafacb614b8e9a379ac46b02863dfc236'
    && attestation.frozenCommit === '130b925e849eeead9037604e5187d13793344de9'
    && frozen.frozenAt === attestation.holdoutFrozenAt, `${claim.id}: unexpected Emerald evidence origin`)
  const raw = JSON.parse(readPin(attestation.replay).toString()) as Replay
  const proof = JSON.parse(readPin({ path: `${source}/source-proof.json`, sha256: attestation.sourceProofSha256 }).toString()) as SourceProof
  readPin({ path: proof.authenticatedBuildPath, sha256: proof.authenticatedBuildSha256 })
  assert(attestation.oracleResultSha256 === attestation.replay.sha256 && raw.holdoutSha256 === attestation.holdoutSha256
    && raw.sourceProofSha256 === attestation.sourceProofSha256 && frozen.schemaVersion === 1 && raw.schemaVersion === 1,
  `${claim.id}: Emerald replay pin mismatch`)
  const scope = { gameVersion: frozen.scope.gameVersion, build: frozen.scope.build, platform: frozen.scope.platform,
    context, emeraldMechanicId: family }
  assert.deepEqual([proof.gameVersion, proof.build, proof.platform], [scope.gameVersion, scope.build, scope.platform])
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
    return { case: { id: row.id, claim: claim.holdoutGroup, input: row.input }, result }
  })
  if (family === 'quantity') verifyQuantityPopulation(raw.exhaustiveQuantityBase)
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
        ? [{ id: input.id, claim: input.claim, terminal: contract.terminal, bits: contract.output(result) }] : []),
    },
  }
}

export const emeraldCompositionGrants = () => families.flatMap((family) => {
  const id = EMERALD_COMPOSITION_GRANTS[family]
  return id ? [{ module: emeraldCompositionModule, id, resultKey: family, key: 'emeraldMechanicId' as const, identity: family }] : []
})

export function requireEmeraldCompositionGrant(
  claim: NativeClaim, bundle: PromotionBundle, conditionalCoverage: (claim: NativeClaim, bundle: PromotionBundle, grants: readonly string[]) => void,
) {
  const family = familyOf(claim)
  assert.equal(EMERALD_COMPOSITION_GRANTS[family], claim.id)
  const grants = emeraldCompositionGrants()
  assert(grants.length === families.length && ENCHANT_COMPOSITION_GRANTS.enumeration && ENCHANT_COMPOSITION_GRANTS.aggregation,
    'Emerald composition requires the three dependent grants and confirmed Enchant projection')
  for (const key of Object.keys(paths) as (keyof typeof paths)[]) assert.equal(bundle.artifacts[key].path, paths[key])
  conditionalCoverage(claim, bundle, grants.map(({ id }) => id))
}
