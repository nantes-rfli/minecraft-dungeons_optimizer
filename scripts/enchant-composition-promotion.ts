import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { ENCHANT_COMPOSITION_GRANTS } from '../src/core/purpose/enchantCompositionSupport.ts'
import { advanceNativeEnchant, aggregateNativeEnchantments, enumerateNativeEnchantments } from '../src/domain/enchantComposition.ts'
import type { NativeClaim, NativeHoldout, NativeResult, ObservedNativeOutput } from '../src/research/deterministicNativeAdoption.ts'
import type { PromotionArtifact, PromotionBundle } from '../src/research/runtimePromotion.ts'

export const enchantCompositionModule = 'src/core/purpose/enchantComposition.ts'
const source = 'research/native/enchant-composition-validation'
const families = ['enumeration', 'aggregation', 'selection'] as const
type Family = typeof families[number]
type ReplayFamily = Exclude<Family, 'aggregation'> | 'dispatch'
const surface = '/inventory'
const paths = {
  'support-manifest': 'research/runtime/enchant-composition-support.json',
  explanation: 'docs/enchant-composition.md',
  coverage: 'research/runtime/enchant-composition-coverage.json',
  regression: 'e2e/enchant-composition.spec.ts',
} as const
const nativeContracts = {
  enumeration: {
    fields: ['generated', 'permanent', 'gilded', 'gold'],
    exportName: 'enumerateNativeEnchantments',
    terminal: 'enchant-item-data-enumeration-return',
    evaluate(input: Readonly<Record<string, unknown>>) {
      const result = enumerateNativeEnchantments(input)
      return result.status === 'known' ? [result.value.rows] : result.status
    },
    values: (row: Record<string, unknown>) => [row.rows],
  },
  aggregation: {
    fields: ['incoming', 'instance', 'existing'],
    exportName: 'aggregateNativeEnchantments',
    terminal: 'enchant-normal-context-object-records',
    evaluate(input: Readonly<Record<string, unknown>>) {
      const result = aggregateNativeEnchantments(input)
      return result.status === 'known' ? [result.value.objects, result.value.operations, result.value.callbacks] : result.status
    },
    values: (row: Record<string, unknown>) => [row.objects, row.operations, row.callbacks],
  },
  selection: {
    fields: ['position', 'balance', 'spent', 'gilded', 'owner', 'positions'],
    exportName: 'advanceNativeEnchant',
    terminal: 'enchant-next-normal-tier-records',
    evaluate(input: Readonly<Record<string, unknown>>) {
      const result = advanceNativeEnchant(input)
      return result.status === 'known' ? [result.value.canEnchant, result.value.rows] : result.status
    },
    values: (row: Record<string, unknown>) => [row.canEnchant, row.rows],
  },
} as const

const orderedHash = (rows: readonly unknown[]) => createHash('sha256').update(JSON.stringify(rows)).digest('hex')

function contractFamily(claim: NativeClaim): Family {
  const family = families.find((key) => key === claim.contract.scope.enchantMechanicId)
  assert(family, `${claim.id}: unrecognized enchant mechanic`)
  const contract = nativeContracts[family]
  assert(claim.contract.scope.context === 'windows-x64-native-enchant-composition'
    && claim.contract.output.format === 'enchant-records-sha256'
    && claim.contract.output.unit === 'ordered-native-records'
    && claim.contract.consumer.surface === surface
    && claim.contract.consumer.module === enchantCompositionModule
    && claim.contract.consumer.resultKey === family
    && claim.contract.consumer.exportName === contract.exportName
    && claim.contract.terminal === contract.terminal, `${claim.id}: unrecognized enchant contract or terminal`)
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name), contract.fields)
  return family
}

export function evaluateEnchantComposition(claim: NativeClaim, input: Readonly<Record<string, unknown>>): ObservedNativeOutput {
  const family = contractFamily(claim)
  const contract = nativeContracts[family]
  assert(Object.keys(input).every((name) => contract.fields.some((field) => field === name)))
  const value = contract.evaluate(input)
  return typeof value === 'string' ? { state: value } : { state: 'known', terminal: contract.terminal, bits: orderedHash(value) }
}

type FrozenCases = Readonly<Record<ReplayFamily, readonly (readonly [string, ...unknown[]])[]>> & {
  readonly schemaVersion: 1
  readonly gameVersion: string
  readonly build: string
  readonly platform: string
  readonly criteria: Record<string, string>
  readonly rejection: readonly (readonly [ReplayFamily, number, number, unknown, 'unknown' | 'unsupported' | 'supported'])[]
}
type ReplayAttestation = Omit<NativeResult, 'context' | 'outputs'> & {
  readonly frozenCommit: string
  readonly replay: PromotionArtifact
}
type ActualReplay = Readonly<Record<ReplayFamily, readonly (Record<string, unknown> & { readonly case: string })[]>> & {
  readonly holdoutSha256: string
  readonly executableSha256: string
  readonly imageSha256: string
  readonly inputBoundary: ReadonlyArray<{ readonly family: ReplayFamily; readonly index: number; readonly field: number; readonly classification: string }>
}

export function normalizeEnchantEvidence(
  claim: NativeClaim, holdoutBytes: Buffer, resultBytes: Buffer, readPin: (pin: PromotionArtifact) => Buffer,
): { holdout: NativeHoldout; result: NativeResult } {
  const family = contractFamily(claim)
  const rawFamily = family === 'aggregation' ? 'dispatch' : family
  const contract = nativeContracts[family]
  const frozen = JSON.parse(holdoutBytes.toString()) as FrozenCases
  const attestation = JSON.parse(resultBytes.toString()) as ReplayAttestation
  assert(claim.evidence?.holdout.path === `${source}/holdout.json` && claim.evidence.oracle.path === `${source}/oracle.py`
    && claim.evidence.result.path === `${source}/r3-replay-attestation.json`
    && attestation.replay.path === `${source}/oracle-result.json`
    && attestation.frozenCommit === '5ba8771fa908774777b8bbbe5f1668ecb49d2288', `${claim.id}: unexpected enchant evidence origin`)
  const raw = JSON.parse(readPin(attestation.replay).toString()) as ActualReplay
  assert(frozen.schemaVersion === 1 && raw.holdoutSha256 === attestation.holdoutSha256
    && raw.executableSha256 === attestation.sourceSha256.originalExecutable && raw.imageSha256 === attestation.sourceSha256.recoveredImage,
  `${claim.id}: replay/source mismatch`)
  const scope = { gameVersion: frozen.gameVersion, build: frozen.build, platform: frozen.platform, context: claim.contract.scope.context, enchantMechanicId: family }
  const makeInput = (row: readonly unknown[]) => Object.fromEntries(contract.fields.map((name, index) => [name, row[index + 1]]))
  const nativeCases = frozen[rawFamily].map((row) => ({ id: row[0], claim: claim.holdoutGroup, input: makeInput(row), boundary: frozen.criteria[rawFamily] ?? '' }))
  const outputs = raw[rawFamily].map((row) => ({ id: row.case, claim: claim.holdoutGroup, terminal: contract.terminal, bits: orderedHash(contract.values(row)) }))
  const guardCases = frozen.rejection.flatMap(([table, index, field, replacement, state], guardIndex) => {
    if (table !== rawFamily) return []
    const row = frozen[rawFamily][index]
    assert(row && field > 0 && field <= contract.fields.length)
    assert(raw.inputBoundary.some((guard) => guard.family === rawFamily && guard.index === index && guard.field === field
      && guard.classification === state), `${claim.id}: pre-execution boundary result mismatch`)
    const overridden = [...row]
    overridden[field] = replacement
    const id = `guard-${guardIndex}-${row[0]}`
    const input = makeInput(overridden)
    if (state === 'supported') {
      // The false gilding flag ignores the record even when the supplied same-row decoy was present.
      assert(family === 'enumeration' && field === 4 && replacement === null && row[3] === false)
      const baseline = outputs.find((output) => output.id === row[0])
      assert(baseline, `${claim.id}: missing native false-flag control`)
      nativeCases.push({ id, claim: claim.holdoutGroup, input, boundary: 'Explicit non-gilded control with ignored gold record omitted.' })
      outputs.push({ ...baseline, id })
      return []
    }
    return [{ id, claim: claim.holdoutGroup, input, state }]
  })
  return {
    holdout: { schemaVersion: 1, ...scope, criteria: { native: frozen.criteria[rawFamily] ?? '', guards: frozen.criteria.rejection ?? '' }, nativeCases, guardCases },
    result: { ...attestation, enchantMechanicId: family, context: scope.context, outputs },
  }
}

export const enchantCompositionGrants = () => families.flatMap((family) => {
  const id = ENCHANT_COMPOSITION_GRANTS[family]
  return id ? [{ module: enchantCompositionModule, id, resultKey: family, key: 'enchantMechanicId' as const, identity: family }] : []
})

export function requireEnchantCompositionGrant(
  claim: NativeClaim, bundle: PromotionBundle, conditionalCoverage: (claim: NativeClaim, bundle: PromotionBundle, grants: readonly string[]) => void,
) {
  const family = contractFamily(claim)
  assert.equal(ENCHANT_COMPOSITION_GRANTS[family], claim.id, `${claim.id}: missing or mismatched runtime grant`)
  const grants = enchantCompositionGrants()
  assert.equal(grants.length, families.length, 'Enchant composition requires its three dependent grants together')
  for (const key of Object.keys(paths) as (keyof typeof paths)[]) {
    assert.equal(bundle.artifacts[key].path, paths[key], `${claim.id}: misbound ${key}`)
  }
  conditionalCoverage(claim, bundle, grants.map(({ id }) => id))
}
