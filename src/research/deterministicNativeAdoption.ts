import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import type { AdoptionOutcome, PromotionArtifact } from './runtimePromotion.ts'

interface NativeBuildScope {
  readonly gameVersion: string
  readonly build: string
  readonly platform: string
  readonly context: string
}

export type NativeScope = NativeBuildScope & (
  | { readonly artifactId: string; readonly armorId?: never; readonly rangedId?: never; readonly meleeId?: never; readonly enchantMechanicId?: never; readonly emeraldMechanicId?: never; readonly soulMechanicId?: never; readonly cooldownMechanicId?: never; readonly damageMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly armorId: string; readonly artifactId?: never; readonly rangedId?: never; readonly meleeId?: never; readonly enchantMechanicId?: never; readonly emeraldMechanicId?: never; readonly soulMechanicId?: never; readonly cooldownMechanicId?: never; readonly damageMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly rangedId: string; readonly artifactId?: never; readonly armorId?: never; readonly meleeId?: never; readonly enchantMechanicId?: never; readonly emeraldMechanicId?: never; readonly soulMechanicId?: never; readonly cooldownMechanicId?: never; readonly damageMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly meleeId: string; readonly artifactId?: never; readonly armorId?: never; readonly rangedId?: never; readonly enchantMechanicId?: never; readonly emeraldMechanicId?: never; readonly soulMechanicId?: never; readonly cooldownMechanicId?: never; readonly damageMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly enchantMechanicId: 'enumeration' | 'aggregation' | 'selection'; readonly artifactId?: never; readonly armorId?: never; readonly rangedId?: never; readonly meleeId?: never; readonly emeraldMechanicId?: never; readonly soulMechanicId?: never; readonly cooldownMechanicId?: never; readonly damageMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly emeraldMechanicId: 'selection' | 'quantity' | 'lucky'; readonly artifactId?: never; readonly armorId?: never; readonly rangedId?: never; readonly meleeId?: never; readonly enchantMechanicId?: never; readonly soulMechanicId?: never; readonly cooldownMechanicId?: never; readonly damageMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly soulMechanicId: 'capture' | 'siphon' | 'gathering' | 'gate' | 'affector'; readonly artifactId?: never; readonly armorId?: never; readonly rangedId?: never; readonly meleeId?: never; readonly enchantMechanicId?: never; readonly emeraldMechanicId?: never; readonly cooldownMechanicId?: never; readonly damageMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly cooldownMechanicId: 'level' | 'card' | 'formatter' | 'composition'; readonly artifactId?: never; readonly armorId?: never; readonly rangedId?: never; readonly meleeId?: never; readonly enchantMechanicId?: never; readonly emeraldMechanicId?: never; readonly soulMechanicId?: never; readonly damageMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly damageMechanicId: 'coefficient' | 'hit' | 'card' | 'inverse' | 'guardian'; readonly artifactId?: never; readonly armorId?: never; readonly rangedId?: never; readonly meleeId?: never; readonly enchantMechanicId?: never; readonly emeraldMechanicId?: never; readonly soulMechanicId?: never; readonly cooldownMechanicId?: never; readonly recoveryMechanicId?: never }
  | { readonly recoveryMechanicId: 'request' | 'apply' | 'sequence'; readonly artifactId?: never; readonly armorId?: never; readonly rangedId?: never; readonly meleeId?: never; readonly enchantMechanicId?: never; readonly emeraldMechanicId?: never; readonly soulMechanicId?: never; readonly cooldownMechanicId?: never; readonly damageMechanicId?: never }
)

export interface NativeContract {
  readonly scope: NativeScope
  readonly inputs: readonly { readonly name: string; readonly format: string; readonly unit: string; readonly range: string }[]
  readonly terminal: string
  readonly output: { readonly format: string; readonly unit: string }
  readonly path: readonly string[]
  readonly branches: readonly string[]
  readonly externalDependencies: readonly string[]
  readonly sources: readonly string[]
  readonly consumer: { readonly module: string; readonly exportName: string; readonly resultKey: string; readonly surface: string }
  readonly unknown: readonly string[]
  readonly unsupported: readonly string[]
}

export interface NativeClaim {
  readonly id: string
  readonly kind: 'deterministic-native'
  readonly buildSource: string
  readonly contract: NativeContract
  readonly holdoutGroup: string
  readonly decision: {
    readonly outcome: AdoptionOutcome
    readonly blockers: readonly string[]
    readonly basis: string
    readonly conflict: 'clear' | 'open'
  }
  readonly evidence: {
    readonly method: 'native-oracle' | 'independent-evaluator'
    readonly implementer: string
    readonly verifier: string
    readonly frozenAt: string
    readonly evaluator: readonly PromotionArtifact[]
    readonly holdout: PromotionArtifact
    readonly oracle: PromotionArtifact
    readonly result: PromotionArtifact
    readonly contractReview: PromotionArtifact
  } | null
}

export interface BuildEvidence {
  readonly gameVersion: string
  readonly build: string
  readonly platform: string
  readonly originals: Readonly<Record<string, { readonly locator: string; readonly sha256: string; readonly authentication: string }>>
  readonly derived: Readonly<Record<string, { readonly locator: string; readonly sha256: string; readonly parents: readonly string[]; readonly method: string }>>
  readonly records: readonly PromotionArtifact[]
}

interface HoldoutCase {
  readonly id: string
  readonly claim: string
  readonly input: Readonly<Partial<Record<string, unknown>>>
}

export type NativeHoldout = NativeScope & {
  readonly schemaVersion: 1
  readonly criteria: { readonly native: string; readonly guards: string }
  readonly nativeCases: readonly (HoldoutCase & { readonly boundary: string })[]
  readonly guardCases: readonly (HoldoutCase & { readonly state: 'unknown' | 'unsupported' })[]
}

export interface NativeResult {
  readonly schemaVersion: 1
  readonly artifactId?: string
  readonly armorId?: string
  readonly rangedId?: string
  readonly meleeId?: string
  readonly enchantMechanicId?: NativeScope['enchantMechanicId']
  readonly emeraldMechanicId?: NativeScope['emeraldMechanicId']
  readonly soulMechanicId?: NativeScope['soulMechanicId']
  readonly cooldownMechanicId?: NativeScope['cooldownMechanicId']
  readonly damageMechanicId?: NativeScope['damageMechanicId']
  readonly recoveryMechanicId?: NativeScope['recoveryMechanicId']
  readonly gameVersion: string
  readonly build: string
  readonly platform: string
  readonly context: string
  readonly verifier: string
  readonly startedAt: string
  readonly verifiedAt: string
  readonly holdoutFrozenAt: string
  readonly holdoutSha256: string
  readonly oracleSha256: string
  readonly sourceSha256: Readonly<Record<string, string | Readonly<Record<string, string>>>>
  readonly outputs: readonly { readonly id: string; readonly claim: string; readonly terminal: string; readonly bits: string }[]
}

export interface NativeContractReview {
  readonly schemaVersion: 1
  readonly verifier: string
  readonly reviewedAt: string
  readonly resultSha256: string
  readonly claims: readonly { readonly id: string; readonly contractSha256: string }[]
}

export type ObservedNativeOutput =
  | { readonly state: 'known'; readonly terminal: string; readonly bits: string }
  | { readonly state: 'unknown' | 'unsupported' }

export function nativeContractSha256(contract: NativeContract): string {
  return createHash('sha256').update(JSON.stringify(contract)).digest('hex')
}

const sha256 = /^[a-f0-9]{64}$/
const wordBits = /^[a-f0-9]{8}$/
const text = (value: unknown): value is string => typeof value === 'string' && Boolean(value.trim())
const entries = (values: readonly string[]) => values.length > 0 && values.every(text) && new Set(values).size === values.length

type ReleaseScope = Pick<NativeScope, 'gameVersion' | 'build' | 'platform'>

function sameRelease(expected: ReleaseScope, actual: ReleaseScope) {
  return expected.gameVersion === actual.gameVersion && expected.build === actual.build && expected.platform === actual.platform
}

function sameScope(expected: NativeScope, actual: NativeScope) {
  return sameRelease(expected, actual) && expected.artifactId === actual.artifactId
    && expected.armorId === actual.armorId && expected.rangedId === actual.rangedId
    && expected.meleeId === actual.meleeId && expected.enchantMechanicId === actual.enchantMechanicId && expected.emeraldMechanicId === actual.emeraldMechanicId
    && expected.soulMechanicId === actual.soulMechanicId && expected.cooldownMechanicId === actual.cooldownMechanicId && expected.damageMechanicId === actual.damageMechanicId
    && expected.recoveryMechanicId === actual.recoveryMechanicId
    && expected.context === actual.context
}

export function requireConsistentBuildSources(builds: readonly BuildEvidence[]) {
  const releaseDigests = new Map<string, Map<string, string>>()
  for (const build of builds) {
    const release = JSON.stringify([build.gameVersion, build.build, build.platform])
    const digests = releaseDigests.get(release) ?? new Map<string, string>()
    releaseDigests.set(release, digests)
    for (const [kind, records] of [['original', build.originals], ['derived', build.derived]] as const) {
      for (const [id, record] of Object.entries(records)) {
        const digest = `${kind}:${record.sha256}`
        assert(!digests.has(id) || digests.get(id) === digest, `${build.build}: conflicting Native source ${id}`)
        digests.set(id, digest)
      }
    }
  }
}

export function requireNativeContract(claim: NativeClaim, sources: BuildEvidence) {
  const contract = claim.contract
  assert(claim.kind === 'deterministic-native' && /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(claim.id) && text(claim.buildSource), 'Invalid Native claim ID, kind or source reference')
  assert(Object.values(contract.scope).length === 5 && Object.values(contract.scope).every(text) && sameRelease(contract.scope, sources), `${claim.id}: source build mismatch`)
  assert([contract.scope.artifactId, contract.scope.armorId, contract.scope.rangedId, contract.scope.meleeId, contract.scope.enchantMechanicId, contract.scope.emeraldMechanicId, contract.scope.soulMechanicId, contract.scope.cooldownMechanicId, contract.scope.damageMechanicId, contract.scope.recoveryMechanicId].filter(text).length === 1,
    `${claim.id}: one equipment, enchant, Emerald, Soul, cooldown, damage or recovery mechanic identity is required`)
  assert(Boolean(contract.scope.enchantMechanicId) === (contract.output.format === 'enchant-records-sha256')
    && (contract.scope.enchantMechanicId === undefined
      || ['enumeration', 'aggregation', 'selection'].includes(contract.scope.enchantMechanicId)),
    `${claim.id}: enchant record checksums require an explicit enchant scope`)
  assert((contract.scope.emeraldMechanicId === 'selection' || contract.scope.emeraldMechanicId === 'lucky')
      === (contract.output.format === 'emerald-records-sha256')
    && (contract.scope.emeraldMechanicId === undefined || ['selection', 'quantity', 'lucky'].includes(contract.scope.emeraldMechanicId))
    && (contract.scope.emeraldMechanicId !== 'quantity' || contract.output.format === 'int32'),
    `${claim.id}: Emerald record checksums require an explicit Emerald scope`)
  assert((contract.scope.soulMechanicId !== undefined && contract.scope.soulMechanicId !== 'affector') === (contract.output.format === 'soul-records-sha256')
    && (contract.scope.soulMechanicId === undefined || ['capture', 'siphon', 'gathering', 'gate', 'affector'].includes(contract.scope.soulMechanicId))
    && (contract.scope.soulMechanicId !== 'affector' || contract.output.format === 'int32'),
    `${claim.id}: Soul record checksums require an explicit Soul scope`)
  assert((contract.scope.cooldownMechanicId !== undefined) === (contract.output.format === 'cooldown-records-sha256')
    && (contract.scope.cooldownMechanicId === undefined || ['level', 'card', 'formatter', 'composition'].includes(contract.scope.cooldownMechanicId)),
    `${claim.id}: cooldown record checksums require an explicit cooldown scope`)
  assert((contract.scope.damageMechanicId !== undefined) === (contract.output.format === 'damage-records-sha256')
    && (contract.scope.damageMechanicId === undefined || ['coefficient', 'hit', 'card', 'inverse', 'guardian'].includes(contract.scope.damageMechanicId)),
    `${claim.id}: damage record checksums require an explicit damage scope`)
  assert((contract.scope.recoveryMechanicId !== undefined) === (contract.output.format === 'recovery-records-sha256')
    && (contract.scope.recoveryMechanicId === undefined || ['request', 'apply', 'sequence'].includes(contract.scope.recoveryMechanicId)),
    `${claim.id}: recovery record checksums require an explicit recovery scope`)
  assert(contract.inputs.length && entries(contract.inputs.map((input) => input.name))
    && contract.inputs.every((input) => [input.format, input.unit, input.range].every(text)), `${claim.id}: incomplete input contract`)
  assert(text(contract.terminal) && text(contract.output.format) && text(contract.output.unit)
    && entries(contract.path) && entries(contract.branches) && entries(contract.externalDependencies), `${claim.id}: incomplete Native path`)
  assert([contract.consumer.module, contract.consumer.exportName, contract.consumer.resultKey, contract.consumer.surface].every(text)
    && entries(contract.unknown) && entries(contract.unsupported), `${claim.id}: incomplete consumer or support boundary`)
  assert(['accepted', 'held', 'rejected'].includes(claim.decision.outcome)
    && ['clear', 'open'].includes(claim.decision.conflict) && text(claim.decision.basis), `${claim.id}: invalid AdoptionDecision`)
  assert(entries(contract.sources), `${claim.id}: source inventory is missing`)
  assert(['releaseIndex', 'manifest', 'originalExecutable'].every((id) => contract.sources.includes(id) && Object.hasOwn(sources.originals, id)),
    `${claim.id}: missing publisher or executable authentication`)
  for (const id of contract.sources) {
    const original = Object.hasOwn(sources.originals, id) && sources.originals[id]
    const derived = Object.hasOwn(sources.derived, id) && sources.derived[id]
    assert(Boolean(original) !== Boolean(derived), `${claim.id}: ambiguous or unknown source ${id}`)
    if (original) assert(text(original.locator) && sha256.test(original.sha256) && text(original.authentication), `${claim.id}: unauthenticated original ${id}`)
    if (derived) assert(text(derived.locator) && sha256.test(derived.sha256) && text(derived.method) && entries(derived.parents)
      && derived.parents.every((parent) => contract.sources.includes(parent) && Object.hasOwn(sources.originals, parent)), `${claim.id}: missing derivation provenance ${id}`)
  }

  if (claim.decision.outcome === 'accepted') {
    assert(claim.decision.conflict === 'clear' && claim.decision.blockers.length === 0 && claim.evidence, `${claim.id}: accepted with conflict, blockers or absent evidence`)
  } else {
    assert(entries(claim.decision.blockers), `${claim.id}: held or rejected claim requires a reason`)
  }
}

export function verifyNativeHoldout(
  claim: NativeClaim, sources: BuildEvidence, holdout: NativeHoldout, result: NativeResult, review: NativeContractReview,
  evaluate: (input: HoldoutCase['input']) => ObservedNativeOutput,
) {
  requireNativeContract(claim, sources)
  const evidence = claim.evidence
  assert(evidence && ['native-oracle', 'independent-evaluator'].includes(evidence.method)
    && text(evidence.implementer) && text(evidence.verifier) && evidence.implementer !== evidence.verifier
    && evidence.verifier === result.verifier, `${claim.id}: independent verifier required`)
  const independent = [evidence.holdout, evidence.oracle, evidence.result, evidence.contractReview]
  assert(new Set([...independent.map(({ path }) => path), claim.contract.consumer.module]).size === independent.length + 1
    && new Set(independent.map(({ sha256 }) => sha256)).size === independent.length
    && evidence.evaluator.length > 0
    && evidence.evaluator.every((pin) => independent.every((record) => pin.path !== record.path && pin.sha256 !== record.sha256))
    && result.holdoutSha256 === evidence.holdout.sha256 && result.oracleSha256 === evidence.oracle.sha256, `${claim.id}: oracle or holdout mismatch`)
  const frozen = Date.parse(evidence.frozenAt)
  const started = Date.parse(result.startedAt)
  const verified = Date.parse(result.verifiedAt)
  assert(evidence.frozenAt === result.holdoutFrozenAt && frozen < started && started <= verified
    && text(holdout.criteria.native) && text(holdout.criteria.guards), `${claim.id}: holdout criteria must be frozen before verification`)
  assert(review.schemaVersion === 1 && text(review.verifier) && review.verifier !== evidence.implementer
    && Date.parse(review.reviewedAt) >= verified
    && review.resultSha256 === evidence.result.sha256 && entries(review.claims.map(({ id }) => id))
    && review.claims.find(({ id }) => id === claim.id)?.contractSha256 === nativeContractSha256(claim.contract),
  `${claim.id}: independent Native contract review mismatch`)
  assert(holdout.schemaVersion === 1 && result.schemaVersion === 1
    && sameScope(claim.contract.scope, holdout) && sameRelease(claim.contract.scope, result)
    && (result.artifactId === undefined || result.artifactId === claim.contract.scope.artifactId)
    && (result.armorId === undefined || result.armorId === claim.contract.scope.armorId)
    && result.rangedId === claim.contract.scope.rangedId
    && result.meleeId === claim.contract.scope.meleeId
    && result.enchantMechanicId === claim.contract.scope.enchantMechanicId
    && result.emeraldMechanicId === claim.contract.scope.emeraldMechanicId
    && result.soulMechanicId === claim.contract.scope.soulMechanicId
    && result.cooldownMechanicId === claim.contract.scope.cooldownMechanicId
    && result.damageMechanicId === claim.contract.scope.damageMechanicId
    && result.recoveryMechanicId === claim.contract.scope.recoveryMechanicId
    && claim.contract.scope.context === result.context, `${claim.id}: holdout or oracle scope mismatch`)
  const digests = Object.entries(result.sourceSha256)
    .flatMap(([id, digest]) => typeof digest === 'string' ? [[id, digest] as const] : Object.entries(digest))
  assert(entries(digests.map(([id]) => id)), `${claim.id}: repeated source digest`)
  const sourceDigests = Object.fromEntries(digests)
  for (const id of claim.contract.sources) {
    assert(sourceDigests[id] === (sources.originals[id] ?? sources.derived[id])?.sha256, `${claim.id}: oracle source drift for ${id}`)
  }

  const nativeCases = holdout.nativeCases.filter((row) => row.claim === claim.holdoutGroup)
  const guardCases = holdout.guardCases.filter((row) => row.claim === claim.holdoutGroup)
  const outputs = result.outputs.filter((row) => row.claim === claim.holdoutGroup)
  assert(entries([...holdout.nativeCases, ...holdout.guardCases].map((row) => row.id))
    && entries(result.outputs.map((row) => row.id)), `${claim.id}: repeated or missing holdout case ID`)
  assert(nativeCases.length > 0 && nativeCases.every((row) => text(row.boundary)) && nativeCases.length === outputs.length
    && guardCases.some((row) => row.state === 'unknown') && guardCases.some((row) => row.state === 'unsupported'), `${claim.id}: incomplete holdout across output and boundary cases`)
  for (const row of nativeCases) {
    const output = outputs.find((item) => item.id === row.id)
    const encoding = ['enchant-records-sha256', 'emerald-records-sha256', 'soul-records-sha256', 'cooldown-records-sha256', 'damage-records-sha256', 'recovery-records-sha256'].includes(claim.contract.output.format) ? sha256 : wordBits
    assert(output?.terminal === claim.contract.terminal && encoding.test(output.bits), `${claim.id}/${row.id}: oracle terminal or bits mismatch`)
    assert.deepEqual(evaluate(row.input), { state: 'known', terminal: output.terminal, bits: output.bits }, `${claim.id}/${row.id}: Native output mismatch`)
  }
  for (const row of guardCases) {
    assert(['unknown', 'unsupported'].includes(row.state), `${claim.id}/${row.id}: invalid guard expectation`)
    assert.deepEqual(evaluate(row.input), { state: row.state }, `${claim.id}/${row.id}: scope guard mismatch`)
  }
}
