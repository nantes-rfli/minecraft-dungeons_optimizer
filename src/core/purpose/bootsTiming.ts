import support from '../../../research/runtime/boots-purpose-support.json' with { type: 'json' }
import { BOOTS_TIMING_SCOPE, calculateBootsNativeTiming } from '../../domain/bootsNativeTiming.ts'
import type { BoundInput, PurposeEvaluation, PurposeScope } from './types.ts'

export const BOOTS_PURPOSE_ID = 'boots-nominal-timing'
export const BOOTS_PURPOSE_REVISION = 'boots-nominal-timing/v1'
export const BOOTS_PURPOSE_SURFACE = '/purpose'
export const BOOTS_PURPOSE_TERMINALS = {
  customDuration: 'status-duration-mod-calculation-return',
  cooldownGetter: 'ordinary-item-cooldown-getter-return',
} as const

type TimingMetric = keyof typeof BOOTS_PURPOSE_TERMINALS
const candidate = { kind: 'catalog', artifactId: BOOTS_TIMING_SCOPE.artifactId } as const

export interface BootsPurposeGrant {
  readonly metricId: typeof BOOTS_PURPOSE_ID
  readonly artifactId: typeof BOOTS_TIMING_SCOPE.artifactId
  readonly output: TimingMetric
  readonly claimId: string
  readonly claimEvidence: string
  readonly nativeContractSha256: string
  readonly consumerRevision: string
  readonly surface: typeof BOOTS_PURPOSE_SURFACE
}

export const BOOTS_PURPOSE_GRANTS = (support.grants as readonly BootsPurposeGrant[])
  .filter((grant) => grant.metricId === BOOTS_PURPOSE_ID && grant.consumerRevision === BOOTS_PURPOSE_REVISION
    && grant.surface === BOOTS_PURPOSE_SURFACE && grant.artifactId === candidate.artifactId)

export interface BootsPurposeConditions {
  readonly scope?: PurposeScope
  /** Binds the verified default route and effective attributes to the same hypothetical Boots and owner. */
  readonly boundRoute?: boolean
  readonly internalPowerBits?: string
  readonly statusDurationMagnitude?: number
  readonly cooldownMultiplier?: number
  readonly cooldownOverrideSeconds?: number
  readonly minimumDurationSeconds?: number
  readonly maximumGetterSeconds?: number
}

export type BootsTimingEvaluation = PurposeEvaluation<typeof BOOTS_PURPOSE_ID, (typeof BOOTS_PURPOSE_TERMINALS)[TimingMetric],
  typeof candidate, BootsPurposeConditions, { readonly requirement: 'met' | 'unmet' | 'unspecified' }>

const bitsView = new DataView(new ArrayBuffer(4))
function asBinary32Bits(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return undefined
  bitsView.setFloat32(0, value)
  return bitsView.getUint32(0).toString(16).padStart(8, '0')
}

function timingResult(
  metric: TimingMetric,
  conditions: BootsPurposeConditions,
  native: ReturnType<typeof calculateBootsNativeTiming>[TimingMetric],
): BootsTimingEvaluation {
  const duration = metric === 'customDuration'
  const threshold = duration ? conditions.minimumDurationSeconds : conditions.maximumGetterSeconds
  const dependencies: readonly BoundInput[] = [
    { id: 'boundRoute', terminal: 'same-owner-boots-default-route', unit: 'predicate', role: 'user-assumption', value: conditions.boundRoute },
    ...(duration ? [
      { id: 'internalPowerBits', terminal: 'boot-item-power-at-duration-calculation', unit: 'binary32', role: 'user-assumption', value: conditions.internalPowerBits },
      { id: 'statusDurationMagnitude', terminal: 'owner-effective-positive-status-duration', unit: 'multiplier', role: 'user-assumption',
        value: conditions.statusDurationMagnitude, binary32Bits: asBinary32Bits(conditions.statusDurationMagnitude) },
    ] as const : [
      { id: 'cooldownMultiplier', terminal: 'owner-effective-item-cooldown-multiplier', unit: 'multiplier', role: 'user-assumption',
        value: conditions.cooldownMultiplier, binary32Bits: asBinary32Bits(conditions.cooldownMultiplier) },
      { id: 'cooldownOverrideSeconds', terminal: 'owner-effective-item-cooldown-override', unit: 'seconds', role: 'user-assumption',
        value: conditions.cooldownOverrideSeconds, binary32Bits: asBinary32Bits(conditions.cooldownOverrideSeconds) },
    ] as const),
    { id: duration ? 'minimumDurationSeconds' : 'maximumGetterSeconds',
      terminal: 'user-nominal-time-requirement', unit: 'seconds', role: 'user-assumption', value: threshold },
  ]
  const grant = BOOTS_PURPOSE_GRANTS.find((item) => item.output === metric)
  const evaluation = {
    metricId: BOOTS_PURPOSE_ID,
    terminalId: BOOTS_PURPOSE_TERMINALS[metric],
    unit: 'seconds',
    modelRevision: BOOTS_PURPOSE_REVISION,
    condition: {
      scope: conditions.scope, candidate, direction: duration ? 'maximize' : 'minimize', tactics: 'fixed',
      window: 'one-reviewed-native-return', inputs: conditions,
    },
    dependencies,
    assumptions: dependencies.filter((input) => input.value !== undefined).map((input) => input.id),
    claimEvidence: grant ? [grant.claimEvidence] : [],
  } as const
  if (!grant) return { ...evaluation, result: { state: 'unknown', reasons: ['purpose-grant-unavailable'] } }
  if (conditions.boundRoute === false) return { ...evaluation, result: { state: 'unsupported', reasons: ['outside-reviewed-route'] } }
  if (native.state !== 'known') return { ...evaluation, result: { state: native.state, reasons: [native.reason] } }
  if (threshold !== undefined && (!Number.isFinite(threshold) || threshold < 0)) {
    return { ...evaluation, result: { state: 'unsupported', reasons: ['invalid-time-requirement'] } }
  }
  const requirement = threshold === undefined ? 'unspecified'
    : (duration ? native.seconds >= threshold : native.seconds <= threshold) ? 'met' : 'unmet'
  return {
    ...evaluation,
    result: {
      state: 'known', value: native.seconds, binary32Bits: asBinary32Bits(native.seconds), requirement,
      proof: {
        method: 'native-binary32',
        formula: duration ? 'binary32 Custom duration return >= specified minimum' : 'binary32 cooldown getter return <= specified maximum',
        consumerRevision: grant.consumerRevision, claimId: grant.claimId, nativeContractSha256: grant.nativeContractSha256,
      },
    },
  }
}

export function evaluateBootsForPurpose(conditions: BootsPurposeConditions) {
  const native = calculateBootsNativeTiming({
    ...conditions.scope,
    context: conditions.boundRoute === true ? BOOTS_TIMING_SCOPE.context : undefined,
    artifactId: candidate.artifactId,
    internalPowerBits: conditions.internalPowerBits,
    statusDurationMagnitude: conditions.statusDurationMagnitude,
    cooldown: { multiplier: conditions.cooldownMultiplier, overrideSeconds: conditions.cooldownOverrideSeconds },
  })
  return {
    customDuration: timingResult('customDuration', conditions, native.customDuration),
    cooldownGetter: timingResult('cooldownGetter', conditions, native.cooldownGetter),
  }
}
