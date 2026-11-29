import { ARTIFACT_NATIVE_TIMING_REFERENCE, calculateConditionalArtifactTiming } from './artifactNativeTiming.ts'

export const BOOTS_TIMING_SCOPE = {
  artifactId: 'boots-of-swiftness',
  platform: 'windows-x64',
  ...ARTIFACT_NATIVE_TIMING_REFERENCE,
} as const

export interface BootsTimingRequest {
  readonly artifactId?: string
  readonly gameVersion?: string
  readonly build?: string
  readonly platform?: string
  readonly context?: string
  readonly internalPowerBits?: unknown
  readonly statusDurationMagnitude?: unknown
  readonly cooldown?: { readonly multiplier?: unknown; readonly overrideSeconds?: unknown }
}

type TimingOutput =
  | { readonly state: 'known'; readonly seconds: number }
  | { readonly state: 'unknown' | 'unsupported'; readonly reason: string }

function both(output: TimingOutput) {
  return { customDuration: output, cooldownGetter: output }
}

export function calculateBootsNativeTiming(request: BootsTimingRequest) {
  const scope = BOOTS_TIMING_SCOPE
  if (Object.keys(scope).some((key) => request[key as keyof typeof scope] === undefined)) {
    return both({ state: 'unknown', reason: 'missing-reviewed-scope' })
  }
  if (Object.entries(scope).some(([key, value]) => request[key as keyof typeof scope] !== value)) {
    return both({ state: 'unsupported', reason: 'outside-reviewed-scope' })
  }
  const result = calculateConditionalArtifactTiming(request)
  if (result.state !== 'reference') return both(result)
  return { customDuration: result.customStatusDuration, cooldownGetter: result.cooldownCandidate }
}
