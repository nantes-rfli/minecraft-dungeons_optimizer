import support from '../../../research/runtime/artifact-purpose-timing-support.json' with { type: 'json' }
import {
  ADDITIONAL_ARTIFACT_TIMING_SCOPE, calculateAdditionalArtifactNativeTiming,
} from '../../domain/additionalArtifactNativeTiming.ts'
import type { BoundInput, PurposeEvaluation, PurposeScope } from './types.ts'

export const ARTIFACT_PURPOSE_METRIC = 'artifact-nominal-timing'
export const ARTIFACT_PURPOSE_REVISION = 'artifact-nominal-timing/v1'
export const ARTIFACT_PURPOSE_SURFACE = '/purpose'

export const ARTIFACT_PURPOSE_PROFILES = {
  'gong-of-weakening': {
    duration: {
      output: 'customDuration',
      terminal: 'gong-negative-custom-duration-return',
      label: '対象の Negative Custom duration',
      premise: '同じ Gong と所有者の既定経路で、Weaken の spec と Duration のキーを照合し、適格な対象の有効 Negative Status Duration を確認した',
    },
    cooldown: {
      output: 'cooldownCandidate',
      terminal: 'ordinary-item-cooldown-getter-return',
      label: '通常 cooldown getter',
      premise: '同じ Gong と所有者の既定発動で、対象・効果の処理境界を越え、保存値を使わない通常 getter が所有者の有効属性を読む経路を確認した',
    },
  },
  'shadow-shifter': {
    duration: {
      output: 'customDuration',
      terminal: 'shadow-positive-custom-duration-return',
      label: '自己の Positive Custom duration',
      premise: '同じ Shadow Shifter と所有者の初回発動で、所有者・Soul 条件を満たし、自己効果 spec の Duration のキーと所有者の有効 Positive Status Duration を確認した',
    },
    cooldown: {
      output: 'cooldownCandidate',
      terminal: 'shadow-initial-cooldown-candidate-store',
      label: '初回保存 cooldown 候補',
      premise: '同じ Shadow Shifter と所有者の初回発動が受理され、自己効果呼び出し後に通常 getter が所有者の有効属性を読み、その値が装備に保存される経路を確認した',
    },
  },
  'totem-of-shielding': {
    duration: {
      output: 'durationInput',
      terminal: 'shield-actor-duration-write',
      label: '解決済み盾 Actor のタイマー入力',
      premise: '同じ Totem と所有者の既定配置に成功し、既定の盾 Actor が解決され、同じ Totem の内部 ItemPower がその Actor に渡る経路を確認した',
    },
    cooldown: {
      output: 'cooldownCandidate',
      terminal: 'ordinary-item-cooldown-getter-return',
      label: '通常 cooldown getter',
      premise: '同じ Totem と所有者の既定発動で、配置・効果の処理境界を満たし、保存値を使わない通常 getter が所有者の有効属性を読む経路を確認した',
    },
  },
} as const

export type ArtifactPurposeId = keyof typeof ARTIFACT_PURPOSE_PROFILES
type TimingRole = 'duration' | 'cooldown'
type Candidate = { readonly kind: 'catalog'; readonly artifactId: ArtifactPurposeId }
type Definition = (typeof ARTIFACT_PURPOSE_PROFILES)[ArtifactPurposeId][TimingRole]

export interface ArtifactPurposeGrant {
  readonly metricId: typeof ARTIFACT_PURPOSE_METRIC
  readonly artifactId: ArtifactPurposeId
  readonly output: Definition['output']
  readonly claimId: string
  readonly claimEvidence: string
  readonly nativeContractSha256: string
  readonly consumerRevision: string
  readonly surface: typeof ARTIFACT_PURPOSE_SURFACE
}

export const ARTIFACT_PURPOSE_GRANTS = (support.grants as readonly ArtifactPurposeGrant[])
  .filter((grant) => grant.metricId === ARTIFACT_PURPOSE_METRIC && grant.consumerRevision === ARTIFACT_PURPOSE_REVISION
    && grant.surface === ARTIFACT_PURPOSE_SURFACE && Object.hasOwn(ARTIFACT_PURPOSE_PROFILES, grant.artifactId))

export interface ArtifactPurposeConditions {
  readonly scope?: PurposeScope
  readonly artifactId: ArtifactPurposeId
  readonly durationPath?: boolean
  readonly cooldownPath?: boolean
  readonly internalPowerBits?: string
  readonly statusDurationMagnitude?: number
  readonly cooldownMultiplier?: number
  readonly cooldownOverrideSeconds?: number
  readonly minimumDurationSeconds?: number
  readonly maximumCooldownSeconds?: number
}

export type ArtifactTimingEvaluation = PurposeEvaluation<typeof ARTIFACT_PURPOSE_METRIC, Definition['terminal'],
  Candidate, ArtifactPurposeConditions, { readonly requirement: 'met' | 'unmet' | 'unspecified' }>

const bits = new DataView(new ArrayBuffer(4))
function binary32Bits(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return undefined
  bits.setFloat32(0, value)
  return bits.getUint32(0).toString(16).padStart(8, '0')
}

function evaluateTiming(
  role: TimingRole,
  conditions: ArtifactPurposeConditions,
  source: ReturnType<typeof calculateAdditionalArtifactNativeTiming>,
): ArtifactTimingEvaluation {
  const profile = ARTIFACT_PURPOSE_PROFILES[conditions.artifactId][role]
  const isDuration = role === 'duration'
  const boundPath = isDuration ? conditions.durationPath : conditions.cooldownPath
  const threshold = isDuration ? conditions.minimumDurationSeconds : conditions.maximumCooldownSeconds
  const native = source[profile.output]
  const grant = ARTIFACT_PURPOSE_GRANTS.find((item) => item.artifactId === conditions.artifactId && item.output === profile.output)
  const dependencies: BoundInput[] = [{
    id: isDuration ? 'durationPath' : 'cooldownPath', terminal: profile.terminal,
    unit: 'predicate', role: 'user-assumption', value: boundPath,
  }]
  if (isDuration) {
    dependencies.push({ id: 'internalPowerBits', terminal: 'item-power-binary32', unit: 'binary32',
      role: 'user-assumption', value: conditions.internalPowerBits })
    if (profile.output === 'customDuration') {
      const terminal = conditions.artifactId === 'gong-of-weakening' ? 'target-effective-negative-duration' : 'owner-effective-positive-duration'
      dependencies.push({ id: 'statusDurationMagnitude', terminal, unit: 'multiplier', role: 'user-assumption',
        value: conditions.statusDurationMagnitude, binary32Bits: binary32Bits(conditions.statusDurationMagnitude) })
    }
  } else {
    dependencies.push(
      { id: 'cooldownMultiplier', terminal: 'owner-effective-item-cooldown-multiplier', unit: 'multiplier', role: 'user-assumption',
        value: conditions.cooldownMultiplier, binary32Bits: binary32Bits(conditions.cooldownMultiplier) },
      { id: 'cooldownOverrideSeconds', terminal: 'owner-effective-item-cooldown-override', unit: 'seconds', role: 'user-assumption',
        value: conditions.cooldownOverrideSeconds, binary32Bits: binary32Bits(conditions.cooldownOverrideSeconds) },
    )
  }
  dependencies.push({ id: isDuration ? 'minimumDurationSeconds' : 'maximumCooldownSeconds', terminal: 'user-nominal-time-requirement',
    unit: 'seconds', role: 'user-assumption', value: threshold })
  const evaluation = {
    metricId: ARTIFACT_PURPOSE_METRIC, terminalId: profile.terminal, unit: 'seconds', modelRevision: ARTIFACT_PURPOSE_REVISION,
    condition: {
      scope: conditions.scope, candidate: { kind: 'catalog', artifactId: conditions.artifactId },
      direction: isDuration ? 'maximize' : 'minimize', tactics: 'fixed',
      window: 'one-reviewed-native-return-or-store', inputs: conditions,
    },
    dependencies,
    assumptions: dependencies.filter((input) => input.value !== undefined).map((input) => input.id),
    claimEvidence: grant ? [grant.claimEvidence] : [],
  } as const
  if (!grant) return { ...evaluation, result: { state: 'unknown', reasons: ['purpose-grant-unavailable'] } }
  if (boundPath !== true) return { ...evaluation, result: {
    state: boundPath === false ? 'unsupported' : 'unknown', reasons: ['required-path-not-established'],
  } }
  if (native.state !== 'known') return { ...evaluation, result: { state: native.state, reasons: [native.reason] } }
  if (threshold !== undefined && (!Number.isFinite(threshold) || threshold < 0)) {
    return { ...evaluation, result: { state: 'unsupported', reasons: ['invalid-time-requirement'] } }
  }
  const met = threshold !== undefined && (isDuration ? native.seconds >= threshold : native.seconds <= threshold)
  return {
    ...evaluation,
    result: {
      state: 'known', value: native.seconds, binary32Bits: binary32Bits(native.seconds),
      requirement: threshold === undefined ? 'unspecified' : met ? 'met' : 'unmet',
      proof: {
        method: 'native-binary32', formula: isDuration ? 'binary32 terminal >= specified minimum' : 'binary32 terminal <= specified maximum',
        consumerRevision: grant.consumerRevision, claimId: grant.claimId, nativeContractSha256: grant.nativeContractSha256,
      },
    },
  }
}

export function evaluateArtifactTimingForPurpose(conditions: ArtifactPurposeConditions) {
  const native = calculateAdditionalArtifactNativeTiming({
    ...conditions.scope, artifactId: conditions.artifactId,
    context: ADDITIONAL_ARTIFACT_TIMING_SCOPE.context,
    internalPowerBits: conditions.internalPowerBits,
    statusDurationMagnitude: conditions.statusDurationMagnitude,
    cooldown: { multiplier: conditions.cooldownMultiplier, overrideSeconds: conditions.cooldownOverrideSeconds },
  })
  return { duration: evaluateTiming('duration', conditions, native), cooldown: evaluateTiming('cooldown', conditions, native) }
}
