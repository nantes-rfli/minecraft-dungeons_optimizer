import support from '../../research/runtime/additional-artifact-timing-support.json' with { type: 'json' }
import {
  ADDITIONAL_ARTIFACT_TIMING_IDS, ADDITIONAL_ARTIFACT_TIMING_SCOPE,
  calculateAdditionalArtifactNativeTiming,
  type AdditionalArtifactTimingId, type AdditionalArtifactTimingRequest, type AdditionalArtifactTimingResult,
} from '../domain/additionalArtifactNativeTiming.ts'

interface TimingGrant {
  readonly id: AdditionalArtifactTimingId
  readonly name: string
  readonly scopeNote: string
  readonly outputs: Readonly<Partial<Record<AdditionalArtifactTimingResult, { readonly claimId: string; readonly label: string }>>>
}

export { ADDITIONAL_ARTIFACT_TIMING_SCOPE }
export const ADDITIONAL_ARTIFACT_TIMING_GRANTS = support.entries as readonly TimingGrant[]

export function calculateAdditionalArtifactTiming(request: AdditionalArtifactTimingRequest) {
  const outputs = ADDITIONAL_ARTIFACT_TIMING_GRANTS.find((entry) => entry.id === request.artifactId)?.outputs
  const result = calculateAdditionalArtifactNativeTiming(request)
  if (!ADDITIONAL_ARTIFACT_TIMING_IDS.some((id) => id === request.artifactId)) return result
  const inactive = { state: 'unknown', reason: 'claim-not-promoted' } as const
  return {
    durationInput: outputs?.durationInput ? result.durationInput : inactive,
    customDuration: outputs?.customDuration ? result.customDuration : inactive,
    cooldownCandidate: outputs?.cooldownCandidate ? result.cooldownCandidate : inactive,
  }
}
