import { ARTIFACT_NATIVE_TIMING_REFERENCE, calculateConditionalArtifactTiming } from './artifactNativeTiming.ts'

export const ADDITIONAL_ARTIFACT_TIMING_SCOPE = {
  ...ARTIFACT_NATIVE_TIMING_REFERENCE,
  platform: 'windows-x64',
} as const

export const ADDITIONAL_ARTIFACT_TIMING_IDS = ['gong-of-weakening', 'shadow-shifter', 'enchanters-tome', 'totem-of-shielding'] as const
export type AdditionalArtifactTimingId = (typeof ADDITIONAL_ARTIFACT_TIMING_IDS)[number]
export const ADDITIONAL_ARTIFACT_TIMING_RESULTS = ['durationInput', 'customDuration', 'cooldownCandidate'] as const
export type AdditionalArtifactTimingResult = (typeof ADDITIONAL_ARTIFACT_TIMING_RESULTS)[number]

export interface AdditionalArtifactTimingRequest {
  readonly artifactId?: string
  readonly gameVersion?: string
  readonly build?: string
  readonly platform?: string
  readonly context?: string
  readonly internalPowerBits?: unknown
  readonly statusDurationMagnitude?: unknown
  readonly cooldown?: { readonly multiplier?: unknown; readonly overrideSeconds?: unknown }
}

function scopeError(state: 'unknown' | 'unsupported', reason: string) {
  const output = { state, reason }
  return { durationInput: output, customDuration: output, cooldownCandidate: output }
}

export function calculateAdditionalArtifactNativeTiming(request: AdditionalArtifactTimingRequest) {
  if (request.artifactId === undefined || request.platform === undefined) {
    return scopeError('unknown', 'missing-artifact-or-platform')
  }
  if (request.platform !== ADDITIONAL_ARTIFACT_TIMING_SCOPE.platform
    || !ADDITIONAL_ARTIFACT_TIMING_IDS.some((id) => id === request.artifactId)) {
    return scopeError('unsupported', 'outside-reviewed-artifact-or-platform')
  }
  const result = calculateConditionalArtifactTiming(request)
  if (result.state !== 'reference') return scopeError(result.state, result.reason)
  return {
    durationInput: result.durationInput,
    customDuration: result.customStatusDuration,
    cooldownCandidate: result.cooldownCandidate,
  }
}
