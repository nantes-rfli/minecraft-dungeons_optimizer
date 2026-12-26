import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { DAMAGE_COMPOSITION_GRANTS } from '../src/core/purpose/damageCompositionSupport.ts'
import { ENCHANT_COMPOSITION_GRANTS } from '../src/core/purpose/enchantCompositionSupport.ts'
import {
  damageBits, damageFromBits, damageCoefficientNative, damageHitNative, damageCardNative, damageCardInverseNative, guardianSuperchargeNative,
  type DamageResult,
} from '../src/domain/damageComposition.ts'
import type { NativeClaim, NativeHoldout, NativeResult, ObservedNativeOutput } from '../src/research/deterministicNativeAdoption.ts'
import type { PromotionArtifact, PromotionBundle } from '../src/research/runtimePromotion.ts'

export const damageCompositionModule = 'src/core/purpose/damageComposition.ts'
const families = ['coefficient', 'hit', 'card', 'inverse', 'guardian'] as const
type Family = typeof families[number]
const context = 'windows-x64-damage-composition-ordinary'
const evidencePath = 'research/native/damage-composition-adoption'
const surface = '/purpose/inventory'
const paths = {
  'support-manifest': 'research/runtime/damage-composition-support.json', explanation: 'docs/damage-composition.md',
  coverage: 'research/runtime/damage-composition-coverage.json', regression: 'e2e/damage-composition.spec.ts',
} as const
const checksum = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const isBits = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}$/.test(value)
function record(value: unknown, fields: readonly string[]): asserts value is Record<string, unknown> {
  assert(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length
    && fields.every((field) => Object.hasOwn(value, field)))
}
function coefficientOutput(value: unknown) {
  record(value, ['multiplierBits'])
  assert(isBits(value.multiplierBits))
  return checksum([value.multiplierBits])
}
function hitOutput(value: unknown) {
  const output = value as { preHitBits: string; channelBits: string; signedCustomBits: string; hudInteger?: number }
  record(output, output.hudInteger === undefined ? ['preHitBits', 'channelBits', 'signedCustomBits'] : ['preHitBits', 'channelBits', 'signedCustomBits', 'hudInteger'])
  assert([output.preHitBits, output.channelBits, output.signedCustomBits].every(isBits))
  assert(output.hudInteger === undefined || Number.isInteger(output.hudInteger) && output.hudInteger >= 0 && output.hudInteger <= 0x7fffffff)
  return checksum([output.preHitBits, output.channelBits, output.signedCustomBits, output.hudInteger ?? null])
}
function cardOutput(value: unknown) {
  record(value, ['readings'])
  assert(Array.isArray(value.readings) && [1, 2].includes(value.readings.length) && value.readings.every((n) => Number.isInteger(n) && n >= 0 && n <= 0x7fffffff))
  return checksum(value.readings)
}
function inverseOutput(value: unknown) {
  const output = value as { state: string; minBits?: string; maxBits?: string; count?: number }
  record(output, output.state === 'empty' ? ['state'] : ['state', 'minBits', 'maxBits', 'count'])
  if (output.state === 'empty') return checksum(['empty'])
  assert(output.state === 'bounded' && isBits(output.minBits) && isBits(output.maxBits)
    && output.count === Number.parseInt(output.maxBits, 16) - Number.parseInt(output.minBits, 16) + 1 && output.count > 0)
  return checksum(['bounded', output.minBits, output.maxBits, output.count])
}
function guardianOutput(value: unknown) {
  record(value, ['fixedTier', 'rarity', 'multiplierBits', 'chargedBaseBits', 'auxBits'])
  assert(value.fixedTier === 1 && value.rarity === 2 && [value.multiplierBits, value.chargedBaseBits, value.auxBits].every(isBits))
  return checksum([value.fixedTier, value.rarity, value.multiplierBits, value.chargedBaseBits, value.auxBits])
}
interface Definition {
  readonly fields: readonly string[]
  readonly terminal: string
  readonly unit: string
  readonly exportName: string
  readonly evaluate: (input: unknown) => DamageResult<unknown>
  readonly output: (value: unknown) => string
}
export const damageContracts: Record<Family, Definition> = {
  coefficient: { fields: ['kind', 'level', 'role'], terminal: 'damage-resolved-spec-coefficient', unit: 'binary32-multiplier', exportName: 'damageCoefficientNative', evaluate: damageCoefficientNative, output: coefficientOutput },
  hit: { fields: ['attack', 'base', 'itemPowerMagnitude', 'increase', 'records', 'preModifiers', 'directCue'], terminal: 'damage-signed-custom-magnitude-and-conditional-direct-cue', unit: 'binary32-prehit-channel-signed-custom-and-optional-hud-integer', exportName: 'damageHitNative', evaluate: damageHitNative, output: hitOutput },
  card: { fields: ['weaponId', 'itemPowerMagnitudeBits'], terminal: 'damage-neutral-card-formatter', unit: 'integer-card-readings', exportName: 'damageCardNative', evaluate: damageCardNative, output: cardOutput },
  inverse: { fields: ['weaponId', 'readings'], terminal: 'damage-neutral-card-exact-binary32-preimage', unit: 'empty-or-inclusive-binary32-word-interval-and-count', exportName: 'damageCardInverseNative', evaluate: damageCardInverseNative, output: inverseOutput },
  guardian: { fields: ['tier', 'role', 'charged', 'base', 'chargeMultiplier', 'aux'], terminal: 'damage-guardian-fixed-tier-and-supercharge-callback', unit: 'fixed-tier-rarity-and-three-binary32-words', exportName: 'guardianSuperchargeNative', evaluate: guardianSuperchargeNative, output: guardianOutput },
}
function familyOf(claim: NativeClaim) {
  const family = families.find((item) => item === claim.contract.scope.damageMechanicId)
  assert(family, `${claim.id}: invalid damage mechanic scope`)
  const definition = damageContracts[family]
  assert(claim.contract.scope.context === context && claim.contract.output.format === 'damage-records-sha256'
    && claim.contract.output.unit === definition.unit && claim.contract.terminal === definition.terminal
    && claim.contract.consumer.module === damageCompositionModule && claim.contract.consumer.surface === surface
    && claim.contract.consumer.resultKey === family && claim.contract.consumer.exportName === definition.exportName)
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name), definition.fields)
  return family
}
export function evaluateDamageCompositionEvidence(claim: NativeClaim, input: unknown): ObservedNativeOutput {
  const definition = damageContracts[familyOf(claim)]
  const result = definition.evaluate(input)
  return result.status === 'known' ? { state: 'known', terminal: definition.terminal, bits: definition.output(result.value) } : { state: result.status }
}
type Scope = Pick<NativeResult, 'gameVersion' | 'build' | 'platform'>
interface FrozenRow { id: string; group: 'required-domain-reconstruction' | 'independent-holdout' | 'contract-guard'; input: Readonly<Record<string, unknown>> }
interface Frozen { schemaVersion: 1; frozenAt: string; author: string; scope: Scope & Record<Family | 'classification', string>; cases: Record<Family, FrozenRow[]> }
interface ReplayCase { id: string; status: 'known' | 'unknown' | 'unsupported'; value?: unknown; trace?: unknown }
interface Replay { schemaVersion: 1; holdoutSha256: string; sourceProofSha256: string; cases: Record<Family, ReplayCase[]> }
type Attestation = Scope & Pick<NativeResult, 'schemaVersion' | 'holdoutFrozenAt' | 'startedAt' | 'verifiedAt' | 'holdoutSha256' | 'oracleSha256'> & {
  frozenCommit: string; nativeExecutor: string; sourceProofSha256: string; oracleResultSha256: string; replay: PromotionArtifact
}
type SourceProof = Scope & {
  authenticatedBuildPath: string; authenticatedBuildSha256: string; releaseIndexSha256: string; manifestSha256: string; originalExecutable: { sha256: string };
  mappedImageSha256: string; referenceUcrt: { sha256: string }; referenceCrtForwarder: { sha256: string };
  originalPaks: Record<string, { sha256: string }>; members: Record<string, { sha256: string }>;
  rangedSourceReader: { path: string; sha256: string; rawEvidenceSha256: string; receiptSha256: string; verifiedSourcePins: Record<string, string> };
  referenceSdk: { readerPath: string; readerSha256: string };
}
const F = Math.fround
const captureReads = ['7af7c3', '7aef90', '7af053', '7af538', '7cf3ac', '7b0408', '7b0427', '7b0446'].map((rva) => [rva, 1])
function verifyHitTrace(input: FrozenRow['input'], trace: Record<string, unknown>, value?: Record<string, unknown>) {
  assert.deepEqual(trace.captureReads, captureReads)
  assert.equal(trace.baseBits, damageBits(input.base as number))
  assert.equal(trace.increaseBits, damageBits(input.increase as number))
  assert.equal(trace.powerMagnitudeBits, damageBits(input.itemPowerMagnitude as number))
  assert.equal(trace.stackedPowerBits, trace.powerMagnitudeBits)
  const q = F(F(1 + F(input.itemPowerMagnitude as number)) - F(1))
  assert.equal(trace.powerChannelBits, damageBits(q))
  assert.equal(trace.targetBits, damageBits(1))
  const records = input.records as { kind: string; level: number; qualified: boolean }[]
  const magnitudes = records.map(({ kind, level }) => {
    const result = damageCoefficientNative({ kind, level, role: 3 })
    assert(result.status === 'known'); return result.value.multiplierBits
  })
  assert.deepEqual(trace.recordMagnitudeBits, magnitudes)
  assert.deepEqual(trace.stackedRecordBits, magnitudes)
  assert.deepEqual(trace.qualifiedRecords, records.map(({ qualified }) => qualified))
  let channel = F(1)
  for (const [index, record] of records.entries()) if (record.qualified) channel = F(F(channel + damageFromBits(magnitudes[index]!)) - F(1))
  assert.equal(trace.channelBits, damageBits(channel))
  const modifiers = input.preModifiers as Record<string, unknown>[]
  assert(Array.isArray(trace.preModifiers) && trace.preModifiers.length === modifiers.length)
  let preHit = F(-(input.base as number))
  for (const [index, modifier] of modifiers.entries()) {
    const observed = trace.preModifiers[index] as Record<string, unknown>
    assert.equal(observed.kind, modifier.kind)
    assert.equal(observed.beforeBits, damageBits(preHit))
    if (modifier.kind === 'unchanting') {
      const applied = modifier.role === 3 && modifier.gearMatches === true && modifier.targetResolved === true && modifier.targetIsMob === true && modifier.enchanted === true
      assert.equal(observed.applied, applied)
      assert.equal(observed.tier, modifier.tier)
      if (applied) preHit = F(preHit * F(1.25 + F(.25 * (modifier.tier as number))))
    } else {
      const ratio = F(F(modifier.current as number) / F(modifier.maximum as number))
      const coefficient = F(1 + F(F(1 - ratio) * F(.5)))
      assert.equal(observed.currentBits, damageBits(modifier.current as number))
      assert.equal(observed.maximumBits, damageBits(modifier.maximum as number))
      assert.equal(observed.ratioBits, damageBits(ratio))
      assert.equal(observed.coefficientBits, damageBits(coefficient))
      preHit = F(preHit * coefficient)
    }
    assert.equal(observed.afterBits, damageBits(preHit))
  }
  const signedCustomBits = damageBits(F(F(q * F(preHit - F(input.increase as number))) * channel))
  assert.equal(trace.signedCustomBits, signedCustomBits)
  if (value) {
    assert.equal(value.preHitBits, damageBits(preHit))
    assert.equal(value.channelBits, trace.channelBits)
    assert.equal(value.signedCustomBits, signedCustomBits)
    assert.equal(value.hudInteger, trace.nativeHudI32)
  } else assert.equal(trace.nativeHudI32, -2147483648)
}
function verifyReplayTrace(family: Family, input: FrozenRow['input'], row: ReplayCase) {
  const trace = row.trace as Record<string, unknown>
  const value = row.value as Record<string, unknown>
  assert(trace && typeof trace === 'object')
  switch (family) {
    case 'coefficient':
      if (trace.id === 11) assert.equal(trace.writtenBits, value.multiplierBits)
      else { assert.equal(trace.specWrittenBits, value.multiplierBits); assert.equal(trace.specReadBits, value.multiplierBits); assert.equal(trace.sdkPowfCalls, 1) }
      break
    case 'hit':
      verifyHitTrace(input, trace, value)
      break
    case 'card':
      assert.deepEqual(trace.formatterReads, value.readings)
      assert(Array.isArray(trace.sourceStatBits) && trace.sourceStatBits.every(isBits))
      assert.equal(trace.magnitudeBits, input.itemPowerMagnitudeBits)
      break
    case 'inverse':
      assert.deepEqual(trace.domainInclusive, ['3f800000', '4b800000'])
      assert(typeof trace.nativeQueries === 'number' && trace.nativeQueries > 0 && Array.isArray(trace.perStatNeighbors))
      assert(Array.isArray(trace.intersectionEndpointReads))
      for (const [bits, observed] of trace.intersectionEndpointReads as [string, number[]][]) {
        const evaluated = damageCardNative({ weaponId: input.weaponId, itemPowerMagnitudeBits: bits })
        assert.deepEqual(evaluated, { status: 'known', value: { readings: observed } })
      }
      for (const [stat, neighbors] of trace.perStatNeighbors.entries()) {
        assert(Array.isArray(neighbors))
        for (const [bits, reading] of neighbors as [string, number][]) {
          const evaluated = damageCardNative({ weaponId: input.weaponId, itemPowerMagnitudeBits: bits })
          assert(evaluated.status === 'known'); assert.equal(evaluated.value.readings[stat], reading)
        }
      }
      if (value.state === 'bounded') {
        for (const endpoint of [value.minBits, value.maxBits]) {
          const observed: [string, number[]] | undefined = (trace.intersectionEndpointReads as [string, number[]][]).find(([bits]) => bits === endpoint)
          assert(observed); assert.deepEqual(observed[1], input.readings)
        }
      }
      break
    case 'guardian':
      assert.equal(trace.fixedTier, value.fixedTier)
      assert.equal(trace.rarity, value.rarity)
      assert.equal(trace.enchantmentId, 66)
      assert.deepEqual(trace.bothMultiplierReadBits, trace.callbackEnabled ? [value.multiplierBits, value.multiplierBits] : [])
      break
  }
}
export function normalizeDamageEvidence(claim: NativeClaim, holdoutBytes: Buffer, resultBytes: Buffer,
  readPin: (pin: PromotionArtifact) => Buffer): { holdout: NativeHoldout; result: NativeResult } {
  const family = familyOf(claim)
  const definition = damageContracts[family]
  const frozen = JSON.parse(holdoutBytes.toString()) as Frozen
  const attestation = JSON.parse(resultBytes.toString()) as Attestation
  assert(claim.evidence?.holdout.path === `${evidencePath}/holdout.json` && claim.evidence.oracle.path === `${evidencePath}/oracle.py`
    && claim.evidence.result.path === `${evidencePath}/r3-replay-attestation.json` && claim.buildSource === `${evidencePath}/authenticated-build.json`
    && attestation.replay.path === `${evidencePath}/oracle-result.json` && attestation.frozenCommit === '8bc22f745530d694e42eb1624137607c465a087d'
    && frozen.frozenAt === attestation.holdoutFrozenAt && frozen.author === attestation.nativeExecutor, `${claim.id}: unexpected damage evidence origin`)
  const raw = JSON.parse(readPin(attestation.replay).toString()) as Replay
  const proof = JSON.parse(readPin({ path: `${evidencePath}/source-proof.json`, sha256: attestation.sourceProofSha256 }).toString()) as SourceProof
  readPin({ path: proof.authenticatedBuildPath, sha256: proof.authenticatedBuildSha256 })
  assert(attestation.oracleResultSha256 === attestation.replay.sha256 && raw.holdoutSha256 === attestation.holdoutSha256
    && raw.sourceProofSha256 === attestation.sourceProofSha256 && frozen.schemaVersion === 1 && raw.schemaVersion === 1 && attestation.schemaVersion === 1)
  const scope = { gameVersion: frozen.scope.gameVersion, build: frozen.scope.build, platform: frozen.scope.platform, context, damageMechanicId: family }
  assert.deepEqual([proof.gameVersion, proof.build, proof.platform], [scope.gameVersion, scope.build, scope.platform])
  assert.deepEqual([attestation.gameVersion, attestation.build, attestation.platform], [scope.gameVersion, scope.build, scope.platform])
  readPin({ path: proof.rangedSourceReader.path, sha256: proof.rangedSourceReader.sha256 })
  readPin({ path: 'research/native/ranged-20261031/raw-evidence.json', sha256: proof.rangedSourceReader.rawEvidenceSha256 })
  readPin({ path: 'research/native/ranged-custom-magnitude-adoption/ranged-magnitude-source-read.json', sha256: proof.rangedSourceReader.receiptSha256 })
  readPin({ path: proof.referenceSdk.readerPath, sha256: proof.referenceSdk.readerSha256 })
  const sourceSha256: Record<string, string> = {
    ...proof.rangedSourceReader.verifiedSourcePins,
    releaseIndex: proof.releaseIndexSha256, manifest: proof.manifestSha256, originalExecutable: proof.originalExecutable.sha256,
    recoveredImage: proof.mappedImageSha256, referenceUcrt: proof.referenceUcrt.sha256, referenceCrtForwarder: proof.referenceCrtForwarder.sha256,
    ...Object.fromEntries(Object.entries(proof.originalPaks).map(([name, record]) => [name, record.sha256])),
    ...Object.fromEntries(Object.entries(proof.members).map(([name, record]) => [name, record.sha256])),
  }
  for (const [name, digest] of Object.entries(proof.rangedSourceReader.verifiedSourcePins)) assert.equal(sourceSha256[name], digest)
  const fixed = frozen.cases[family]
  const actual = raw.cases[family]
  assert.equal(fixed.length, actual.length)
  assert.equal(new Set(actual.map((row) => row.id)).size, actual.length)
  const trials = fixed.map((row) => {
    const result = actual.find((other) => other.id === row.id)
    assert(result && ['known', 'unknown', 'unsupported'].includes(result.status))
    if (row.group === 'contract-guard') assert.notEqual(result.status, 'known')
    if (result.status === 'known') verifyReplayTrace(family, row.input, result)
    if (family === 'hit' && row.id === 'hit-overflow-hud') {
      assert.equal(result.status, 'unsupported'); verifyHitTrace(row.input, result.trace as Record<string, unknown>)
    }
    return { case: { id: row.id, claim: claim.holdoutGroup, input: row.input }, result, publicReconstruction: row.group === 'required-domain-reconstruction' }
  })
  const published = trials.filter(({ publicReconstruction }) => publicReconstruction)
  assert.equal(published.length, { coefficient: 10, hit: 0, card: 10, inverse: 5, guardian: 0 }[family])
  for (const { case: input, result } of published) {
    assert.equal(result.status, 'known')
    assert.deepEqual(evaluateDamageCompositionEvidence(claim, input.input), { state: 'known', terminal: definition.terminal, bits: definition.output(result.value) })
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
export const damageCompositionGrants = () => families.flatMap((family) => {
  const id = DAMAGE_COMPOSITION_GRANTS[family]
  return id ? [{ module: damageCompositionModule, id, resultKey: family, key: 'damageMechanicId' as const, identity: family }] : []
})
export function requireDamageCompositionGrant(claim: NativeClaim, bundle: PromotionBundle,
  conditionalCoverage: (claim: NativeClaim, bundle: PromotionBundle, grants: readonly string[]) => void) {
  assert.equal(DAMAGE_COMPOSITION_GRANTS[familyOf(claim)], claim.id)
  const grants = damageCompositionGrants()
  assert(grants.length === families.length && ENCHANT_COMPOSITION_GRANTS.enumeration && ENCHANT_COMPOSITION_GRANTS.aggregation)
  for (const key of Object.keys(paths) as (keyof typeof paths)[]) assert.equal(bundle.artifacts[key].path, paths[key])
  conditionalCoverage(claim, bundle, grants.map(({ id }) => id))
}
