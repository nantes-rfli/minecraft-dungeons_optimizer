import { ADDITIONAL_ARTIFACT_TIMING_SCOPE, calculateAdditionalArtifactNativeTiming } from './additionalArtifactNativeTiming.ts'

export const SHADOW_MANUAL_CANCEL_SCOPE = {
  ...ADDITIONAL_ARTIFACT_TIMING_SCOPE,
  artifactId: 'shadow-shifter',
  context: 'windows-x64-shadow-accepted-manual-cancel-provider',
} as const
export const SHADOW_MANUAL_CANCEL_TERMINAL = 'shadow-manual-cancel-cooldown-provider-seconds'
export const SHADOW_MANUAL_CANCEL_FIELDS = [
  'savedCooldownSeconds', 'remainingTimerSeconds', 'cooldownMultiplier', 'cooldownOverrideSeconds',
  'manualCancelContextConfirmed',
] as const

type ShadowManualCancelField = (typeof SHADOW_MANUAL_CANCEL_FIELDS)[number]
export type ShadowManualCancelRequest = Readonly<Partial<
  Record<keyof typeof SHADOW_MANUAL_CANCEL_SCOPE | ShadowManualCancelField, unknown>
>>

const minNormalF32 = 2 ** -126
const refundFactor = Math.fround(1 - Math.fround(0.4))

function supportedSeconds(seconds: number) {
  return Number.isFinite(seconds) && (seconds === 0 || seconds >= minNormalF32)
}

function nonnegativeSeconds(value: unknown) {
  if (typeof value !== 'number') return undefined
  const rounded = Math.fround(value)
  return supportedSeconds(rounded) && (rounded !== 0 || value === 0) ? rounded : undefined
}

export function calculateShadowManualCancelNative(request: ShadowManualCancelRequest) {
  if (Object.entries(SHADOW_MANUAL_CANCEL_SCOPE).some(([name, value]) => {
    const actual = request[name as keyof typeof SHADOW_MANUAL_CANCEL_SCOPE]
    return actual !== undefined && actual !== value
  }) || (request.manualCancelContextConfirmed !== undefined && request.manualCancelContextConfirmed !== true)) {
    return { state: 'unsupported', reason: 'outside-reviewed-manual-cancel-context' } as const
  }
  if (Object.keys(SHADOW_MANUAL_CANCEL_SCOPE).some((name) => request[name as keyof typeof SHADOW_MANUAL_CANCEL_SCOPE] === undefined)
    || SHADOW_MANUAL_CANCEL_FIELDS.some((name) => request[name] === undefined)) {
    return { state: 'unknown', reason: 'missing-manual-cancel-inputs' } as const
  }

  const saved = nonnegativeSeconds(request.savedCooldownSeconds)
  const remaining = nonnegativeSeconds(request.remainingTimerSeconds)
  if (saved === undefined || remaining === undefined) {
    return { state: 'unsupported', reason: 'timer-input-outside-reference-domain' } as const
  }

  const current = calculateAdditionalArtifactNativeTiming({
    ...ADDITIONAL_ARTIFACT_TIMING_SCOPE,
    artifactId: SHADOW_MANUAL_CANCEL_SCOPE.artifactId,
    cooldown: { multiplier: request.cooldownMultiplier, overrideSeconds: request.cooldownOverrideSeconds },
  }).cooldownCandidate
  if (current.state !== 'known') return current

  const seconds = remaining >= Math.fround(saved * 0.5) ? Math.fround(current.seconds * refundFactor) : current.seconds
  if (!supportedSeconds(seconds)) return { state: 'unsupported', reason: 'provider-seconds-outside-reference-domain' } as const
  return { state: 'known', terminal: SHADOW_MANUAL_CANCEL_TERMINAL, seconds } as const
}
