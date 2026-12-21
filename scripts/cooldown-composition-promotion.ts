import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { COOLDOWN_COMPOSITION_GRANTS, COOLDOWN_COMPOSITION_SURFACE } from '../src/core/purpose/cooldownCompositionSupport.ts'
import { ENCHANT_COMPOSITION_GRANTS } from '../src/core/purpose/enchantCompositionSupport.ts'
import { cardEquipmentIsObtainable } from '../src/domain/equipmentCardEffects.ts'
import {
  COOLDOWN_ARTIFACT_BASES, COOLDOWN_GETTER_ARTIFACT_IDS, cooldownBits, cooldownFromBits,
  cooldownLevelNative, cooldownCardNative, cooldownFormatterNative, cooldownCompositionNative,
  type CooldownResult,
} from '../src/domain/cooldownComposition.ts'
import type { NativeClaim, NativeHoldout, NativeResult, ObservedNativeOutput } from '../src/research/deterministicNativeAdoption.ts'
import type { PromotionArtifact, PromotionBundle } from '../src/research/runtimePromotion.ts'

export const cooldownCompositionModule = 'src/core/purpose/cooldownComposition.ts'
const families = ['level', 'card', 'formatter', 'composition'] as const
type Family = typeof families[number]
const context = 'windows-x64-cooldown-composition-ordinary'
const paths = {
  'support-manifest': 'research/runtime/cooldown-composition-support.json',
  explanation: 'docs/cooldown-composition.md', coverage: 'research/runtime/cooldown-composition-coverage.json',
  regression: 'e2e/cooldown-composition.spec.ts',
} as const
const checksum = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const isBits = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}$/.test(value)
function record(value: unknown, fields: readonly string[]): asserts value is Record<string, unknown> {
  assert(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length
    && fields.every((field) => Object.hasOwn(value, field)))
}
function levelOutput(value: unknown) {
  const output = value as { multiplierBits: string; divisionBits: string; cardPercent?: number }
  record(output, output.cardPercent === undefined ? ['multiplierBits', 'divisionBits'] : ['multiplierBits', 'divisionBits', 'cardPercent'])
  assert(isBits(output.multiplierBits) && isBits(output.divisionBits) && (output.cardPercent === undefined || Number.isInteger(output.cardPercent)))
  return checksum([output.multiplierBits, output.divisionBits, output.cardPercent ?? null])
}
function cardOutput(value: unknown) {
  record(value, ['baseSecondsBits', 'cardSeconds'])
  assert(isBits(value.baseSecondsBits) && Number.isInteger(value.cardSeconds))
  return checksum([value.baseSecondsBits, value.cardSeconds])
}
function formatterArgumentBits(kind: 'integer' | 'fractional', value: number) {
  if (kind === 'integer') {
    const out = Buffer.alloc(4)
    out.writeInt32BE(value)
    return out.toString('hex')
  }
  const out = Buffer.alloc(8)
  out.writeDoubleBE(value)
  return out.toString('hex')
}
function formatterOutput(value: unknown) {
  const output = value as { visible: boolean; formatterKind?: 'integer' | 'fractional'; cardSeconds?: number }
  record(output, output.visible ? ['visible', 'formatterKind', 'cardSeconds'] : ['visible'])
  assert(typeof output.visible === 'boolean')
  if (!output.visible) return checksum([false, null, null])
  assert((output.formatterKind === 'integer' || output.formatterKind === 'fractional') && Number.isFinite(output.cardSeconds))
  return checksum([true, output.formatterKind, formatterArgumentBits(output.formatterKind, output.cardSeconds!)])
}
function compositionOutput(value: unknown) {
  record(value, ['multiplierBits', 'secondsBits'])
  assert(isBits(value.multiplierBits) && isBits(value.secondsBits))
  return checksum([value.multiplierBits, value.secondsBits])
}
interface Definition {
  readonly fields: readonly string[]
  readonly terminal: string
  readonly unit: string
  readonly exportName: string
  readonly evaluate: (input: unknown) => CooldownResult<unknown>
  readonly output: (value: unknown) => string
}
export const cooldownContracts: Record<Family, Definition> = {
  level: { fields: ['level'], terminal: 'cooldown-celerity-level-and-description', unit: 'binary32-multiplier-division-and-percent',
    exportName: 'cooldownLevelNative', evaluate: cooldownLevelNative, output: levelOutput },
  card: { fields: ['artifactId'], terminal: 'cooldown-artifact-catalog-and-description', unit: 'binary32-base-seconds-and-integer-argument',
    exportName: 'cooldownCardNative', evaluate: cooldownCardNative, output: cardOutput },
  formatter: { fields: ['seconds'], terminal: 'cooldown-native-description-argument', unit: 'formatter-kind-and-numeric-argument',
    exportName: 'cooldownFormatterNative', evaluate: cooldownFormatterNative, output: formatterOutput },
  composition: { fields: ['artifactId', 'records', 'overrideSeconds'], terminal: 'cooldown-division-and-named-ordinary-getter',
    unit: 'binary32-attribute-and-getter-seconds', exportName: 'cooldownCompositionNative', evaluate: cooldownCompositionNative, output: compositionOutput },
}
function familyOf(claim: NativeClaim): Family {
  const family = families.find((item) => item === claim.contract.scope.cooldownMechanicId)
  assert(family, `${claim.id}: invalid cooldown mechanic scope`)
  const definition = cooldownContracts[family]
  assert(claim.contract.scope.context === context && claim.contract.output.format === 'cooldown-records-sha256'
    && claim.contract.output.unit === definition.unit && claim.contract.terminal === definition.terminal
    && claim.contract.consumer.module === cooldownCompositionModule && claim.contract.consumer.surface === COOLDOWN_COMPOSITION_SURFACE
    && claim.contract.consumer.resultKey === family && claim.contract.consumer.exportName === definition.exportName)
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name), definition.fields)
  return family
}
export function evaluateCooldownCompositionEvidence(claim: NativeClaim, input: unknown): ObservedNativeOutput {
  const definition = cooldownContracts[familyOf(claim)]
  const result = definition.evaluate(input)
  return result.status === 'known' ? { state: 'known', terminal: definition.terminal, bits: definition.output(result.value) }
    : { state: result.status }
}

type Scope = Pick<NativeResult, 'gameVersion' | 'build' | 'platform'>
type HoldoutRow = { readonly id: string; readonly input: Readonly<Record<string, unknown>>; readonly expectedStatus: 'known' | 'unknown' | 'unsupported'; readonly origin?: string }
interface Frozen {
  readonly schemaVersion: 1
  readonly baseline: string
  readonly frozenAt: string
  readonly scope: Scope & Readonly<Record<Family | 'classification', string>>
  readonly cases: Readonly<Record<Family, readonly HoldoutRow[]>>
  readonly eligible: { readonly card: readonly string[]; readonly composition: readonly string[] }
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
  readonly supplementalOrderSensitivity: {
    readonly artifactId: string
    readonly rows: readonly { readonly level: number; readonly guardFirst: Supplement; readonly coolDownFirst: Supplement }[]
  }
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
  readonly referenceUcrt: { readonly sha256: string }
  readonly referenceCrtForwarder: { readonly sha256: string }
  readonly originalPaks: Readonly<Record<string, { readonly sha256: string }>>
  readonly members: Readonly<Record<string, { readonly sha256: string }>>
}
const evidencePath = 'research/native/cooldown-composition-adoption'

type DivisionInput = { readonly kind: 'cool-down' | 'guard'; readonly level?: number; readonly qualified: boolean }
type Supplement = { readonly value: { readonly multiplierBits: string; readonly secondsBits: string }; readonly denominatorProgression: readonly string[] }
const F = Math.fround

function divisionTrace(records: readonly DivisionInput[]) {
  let denominator = F(1)
  const denominatorProgression = [cooldownBits(denominator)]
  const divisionRecords = records.map((record) => {
    const level = record.kind === 'cool-down' ? cooldownLevelNative({ level: record.level }) : undefined
    const magnitude = record.kind === 'guard' ? F(1 / F(0.6)) : level?.status === 'known' ? cooldownFromBits(level.value.divisionBits) : NaN
    assert(Number.isFinite(magnitude))
    if (record.qualified) denominator = F(F(denominator + magnitude) - F(1))
    denominatorProgression.push(cooldownBits(denominator))
    return { kind: record.kind, qualified: record.qualified, inputMagnitudeBits: cooldownBits(magnitude), stackedMagnitudeBits: cooldownBits(magnitude) }
  })
  return { denominatorProgression, divisionRecords, denominatorBits: cooldownBits(denominator) }
}
function formatterTrace(seconds: number, visible: boolean, output: { formatterKind?: 'integer' | 'fractional'; cardSeconds?: number }, trace: unknown) {
  const observed = trace as { inputBits: string; formatterKind?: string; template?: string; argumentBits?: string; terminalRva: string;
    comparisonInputBits?: string; comparisonRoundTripBits?: string; roundedCandidate?: number; cardSeconds?: number }
  assert.equal(observed.inputBits, cooldownBits(seconds))
  if (!visible) {
    assert.equal(observed.terminalRva, '0xaf4b77')
    assert.equal(observed.formatterKind, undefined)
    return
  }
  const value = F(seconds)
  const doubled = F(F(value + value) + F(0.5))
  const floor = Math.floor(doubled)
  const fraction = doubled - floor
  const integerArgument = (fraction > 0.5 || fraction === 0.5 && floor % 2 ? floor + 1 : floor) >> 1
  assert.equal(observed.roundedCandidate, integerArgument)
  assert.equal(observed.comparisonInputBits, cooldownBits(value))
  assert.equal(observed.comparisonRoundTripBits, cooldownBits(integerArgument))
  assert.equal(observed.formatterKind, output.formatterKind)
  assert.equal(observed.template, output.formatterKind === 'integer' ? '%i' : '%.1f')
  assert.equal(observed.terminalRva, output.formatterKind === 'integer' ? '0xc86b7b' : '0xc86d7c')
  assert.equal(observed.cardSeconds, output.cardSeconds)
  assert.equal(observed.argumentBits, formatterArgumentBits(output.formatterKind!, output.cardSeconds!))
}
function verifyReplayTrace(family: Family, input: HoldoutRow['input'], row: ReplayCase) {
  if (family === 'level') {
    const value = row.value as { multiplierBits: string; divisionBits: string; cardPercent?: number }
    const trace = row.trace as { powf: { baseBits: string; exponentBits: string }; multiplierBits: string; specDivisionBits: string;
      specKeyRva: string; cardSign?: string; cardPercent?: number }
    assert.deepEqual(trace.powf, { baseBits: cooldownBits(F(0.85)), exponentBits: cooldownBits(F(F((input.level as number) * F(0.85)) + F(0.4))) })
    assert.equal(trace.multiplierBits, value.multiplierBits)
    assert.equal(trace.specDivisionBits, value.divisionBits)
    assert.equal(trace.specKeyRva, '0x44ac388')
    assert.equal(trace.cardPercent, value.cardPercent)
    assert.equal(trace.cardSign, value.cardPercent === undefined ? undefined : '-')
  } else if (family === 'card') {
    const value = row.value as { baseSecondsBits: string; cardSeconds: number }
    const trace = row.trace as { baseBits: string; format: unknown }
    assert.equal(trace.baseBits, value.baseSecondsBits)
    formatterTrace(cooldownFromBits(value.baseSecondsBits), true, { formatterKind: 'integer', cardSeconds: value.cardSeconds }, trace.format)
  } else if (family === 'formatter') {
    const value = row.value as { visible: boolean; formatterKind?: 'integer' | 'fractional'; cardSeconds?: number }
    formatterTrace(input.seconds as number, value.visible, value, row.trace)
  } else if (family === 'composition') {
    const value = row.value as { multiplierBits: string; secondsBits: string }
    const trace = row.trace as { baseBits: string; route: string; attributeReads: string[]; overrideApplied: boolean;
      unoverriddenSecondsBits: string; overrideBits: string; getterReturnSeen: boolean; callerTerminalRva: string;
      denominatorProgression: string[]; numeratorBits: string; denominatorBits: string; divisionRecords: unknown[];
      multiplierBits: string; getterSecondsBits: string }
    assert(isBits(value.multiplierBits) && isBits(value.secondsBits))
    const artifactId = input.artifactId as keyof typeof COOLDOWN_ARTIFACT_BASES
    const ordered = divisionTrace(input.records as DivisionInput[])
    assert.deepEqual(trace.divisionRecords, ordered.divisionRecords)
    assert.deepEqual(trace.denominatorProgression, ordered.denominatorProgression)
    assert.equal(trace.denominatorBits, ordered.denominatorBits)
    assert.equal(trace.numeratorBits, cooldownBits(1))
    assert.equal(trace.multiplierBits, value.multiplierBits)
    assert.equal(trace.getterSecondsBits, value.secondsBits)
    const base = COOLDOWN_ARTIFACT_BASES[artifactId]
    const product = F(base * cooldownFromBits(value.multiplierBits))
    const override = F(input.overrideSeconds as number)
    assert.equal(trace.baseBits, cooldownBits(base))
    assert.equal(trace.unoverriddenSecondsBits, cooldownBits(product))
    assert.equal(trace.overrideBits, cooldownBits(override))
    assert.equal(trace.overrideApplied, override > 0 && override < product)
    const targeting = artifactId === 'lightning-rod' || artifactId === 'enchanters-tome'
    assert.equal(trace.route, targeting ? 'targeting-end' : 'ordinary')
    assert.equal(trace.callerTerminalRva, targeting ? '0x862db4' : '0xae8d12')
    assert.deepEqual(trace.attributeReads, ['multiplier', 'override'])
    assert.equal(trace.getterReturnSeen, true)
  }
}
function verifySupplement(raw: Replay['supplementalOrderSensitivity']) {
  assert.equal(raw.artifactId, 'boots-of-swiftness')
  assert.deepEqual(raw.rows.map(({ level }) => level), Array.from({ length: 12 }, (_, index) => index + 1))
  for (const { level, guardFirst, coolDownFirst } of raw.rows) {
    const records: DivisionInput[] = [{ kind: 'guard', qualified: true }, { kind: 'cool-down', level, qualified: true }]
    for (const [ordered, expected] of [[records, guardFirst], [[...records].reverse(), coolDownFirst]] as const) {
      const value = cooldownCompositionNative({ artifactId: raw.artifactId, records: ordered, overrideSeconds: 0 })
      assert.deepEqual(value, { status: 'known', value: expected.value })
      assert.deepEqual(divisionTrace(ordered).denominatorProgression, expected.denominatorProgression)
    }
  }
}
export function normalizeCooldownEvidence(claim: NativeClaim, holdoutBytes: Buffer, resultBytes: Buffer,
  readPin: (pin: PromotionArtifact) => Buffer): { holdout: NativeHoldout; result: NativeResult } {
  const family = familyOf(claim)
  const definition = cooldownContracts[family]
  const frozen = JSON.parse(holdoutBytes.toString()) as Frozen
  const attestation = JSON.parse(resultBytes.toString()) as Attestation
  assert(claim.evidence?.holdout.path === `${evidencePath}/holdout.json` && claim.evidence.oracle.path === `${evidencePath}/oracle.py`
    && claim.evidence.result.path === `${evidencePath}/r3-replay-attestation.json`
    && claim.buildSource === `${evidencePath}/authenticated-build.json`
    && attestation.replay.path === `${evidencePath}/oracle-result.json`
    && frozen.baseline === 'f99e1fd3a8ce6ec445d3e5edcca77bc85fdcc361'
    && attestation.frozenCommit === '4d185c640dfe9f4dcf8050c19a4f4662d6f475d5'
    && frozen.frozenAt === attestation.holdoutFrozenAt, `${claim.id}: unexpected cooldown evidence origin`)
  const raw = JSON.parse(readPin(attestation.replay).toString()) as Replay
  const proof = JSON.parse(readPin({ path: `${evidencePath}/source-proof.json`, sha256: attestation.sourceProofSha256 }).toString()) as SourceProof
  readPin({ path: proof.authenticatedBuildPath, sha256: proof.authenticatedBuildSha256 })
  assert(attestation.oracleResultSha256 === attestation.replay.sha256 && raw.holdoutSha256 === attestation.holdoutSha256
    && raw.sourceProofSha256 === attestation.sourceProofSha256 && frozen.schemaVersion === 1 && raw.schemaVersion === 1 && attestation.schemaVersion === 1,
  `${claim.id}: cooldown replay pin mismatch`)
  const scope = { gameVersion: frozen.scope.gameVersion, build: frozen.scope.build, platform: frozen.scope.platform, context, cooldownMechanicId: family }
  assert.deepEqual([proof.gameVersion, proof.build, proof.platform], [scope.gameVersion, scope.build, scope.platform])
  assert.deepEqual([attestation.gameVersion, attestation.build, attestation.platform], [scope.gameVersion, scope.build, scope.platform])
  assert.deepEqual([...frozen.eligible.card].sort(), Object.keys(COOLDOWN_ARTIFACT_BASES).sort())
  assert.deepEqual([...frozen.eligible.composition].sort(), [...COOLDOWN_GETTER_ARTIFACT_IDS].sort())
  const sourceSha256 = {
    releaseIndex: proof.releaseIndexSha256, manifest: proof.manifestSha256, originalExecutable: proof.originalExecutable.sha256,
    recoveredImage: proof.mappedImageSha256, referenceUcrt: proof.referenceUcrt.sha256, referenceCrtForwarder: proof.referenceCrtForwarder.sha256,
    ...Object.fromEntries(Object.entries(proof.originalPaks).map(([name, record]) => [name, record.sha256])),
    ...Object.fromEntries(Object.entries(proof.members).map(([name, record]) => [name, record.sha256])),
  }
  if (family === 'composition') verifySupplement(raw.supplementalOrderSensitivity)
  const fixed = frozen.cases[family]
  const actual = raw.cases[family]
  assert.equal(fixed.length, actual.length)
  assert.equal(new Set(actual.map((row) => row.id)).size, actual.length)
  const trials = fixed.map((row) => {
    const result = actual.find((other) => other.id === row.id)
    assert(result && result.status === row.expectedStatus, `${claim.id}: original classification mismatch for ${row.id}`)
    if (result.status === 'known') verifyReplayTrace(family, row.input, result)
    const publicReconstruction = row.origin === 'public-domain reconstruction by independent original instructions'
      || row.origin === 'public catalog regression re-read from source'
    return { case: { id: row.id, claim: claim.holdoutGroup, input: row.input }, result, publicReconstruction }
  })
  // Published discrete Levels and named catalogue constants are independently
  // reconstructed from the original but are not unused holdout inputs.
  const published = trials.filter(({ publicReconstruction }) => publicReconstruction)
  assert.equal(published.length, family === 'level' ? 9 : family === 'card' ? 7 : 0)
  for (const { case: input, result } of published) {
    assert.equal(result.status, 'known')
    assert.deepEqual(evaluateCooldownCompositionEvidence(claim, input.input), {
      state: 'known', terminal: definition.terminal, bits: definition.output(result.value),
    }, `${claim.id}/${input.id}: published-domain source reconstruction mismatch`)
  }
  const independent = trials.filter(({ publicReconstruction }) => !publicReconstruction)
  return {
    holdout: {
      schemaVersion: 1, ...scope, criteria: { native: frozen.scope[family], guards: frozen.scope.classification },
      nativeCases: independent.filter(({ result }) => result.status === 'known').map((entry) => ({ ...entry.case, boundary: frozen.scope[family] })),
      guardCases: independent.flatMap(({ case: input, result }) => result.status === 'known' ? [] : [{ ...input, state: result.status }]),
    },
    result: {
      schemaVersion: 1, ...scope, verifier: attestation.nativeExecutor, startedAt: attestation.startedAt,
      verifiedAt: attestation.verifiedAt, holdoutFrozenAt: attestation.holdoutFrozenAt,
      holdoutSha256: attestation.holdoutSha256, oracleSha256: attestation.oracleSha256, sourceSha256,
      outputs: independent.flatMap(({ case: input, result }) => result.status === 'known'
        ? [{ id: input.id, claim: input.claim, terminal: definition.terminal, bits: definition.output(result.value) }] : []),
    },
  }
}

export const cooldownCompositionGrants = () => families.flatMap((family) => {
  const id = COOLDOWN_COMPOSITION_GRANTS[family]
  return id ? [{ module: cooldownCompositionModule, id, resultKey: family, key: 'cooldownMechanicId' as const, identity: family }] : []
})
export function requireCooldownCompositionGrant(claim: NativeClaim, bundle: PromotionBundle,
  conditionalCoverage: (claim: NativeClaim, bundle: PromotionBundle, grants: readonly string[]) => void,
  readPin: (pin: PromotionArtifact) => Buffer) {
  const family = familyOf(claim)
  assert.equal(COOLDOWN_COMPOSITION_GRANTS[family], claim.id)
  const grants = cooldownCompositionGrants()
  assert(grants.length === families.length && ENCHANT_COMPOSITION_GRANTS.enumeration && ENCHANT_COMPOSITION_GRANTS.aggregation,
    'Cooldown composition requires the four dependent grants and confirmed Enchant projection')
  for (const key of Object.keys(paths) as (keyof typeof paths)[]) assert.equal(bundle.artifacts[key].path, paths[key])
  conditionalCoverage(claim, bundle, grants.map(({ id }) => id))
  const coverage = JSON.parse(readPin(bundle.artifacts.coverage).toString()) as { equipment: string[] }
  assert.deepEqual([...coverage.equipment].sort(), Object.keys(COOLDOWN_ARTIFACT_BASES).sort(), 'Cooldown artifact purpose coverage mismatch')
  assert(coverage.equipment.every((id) => cardEquipmentIsObtainable('artifact', id))
    && COOLDOWN_GETTER_ARTIFACT_IDS.every((id) => coverage.equipment.includes(id)), 'Cooldown coverage includes ineligible artifacts')
}
