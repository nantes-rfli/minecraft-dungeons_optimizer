import { describe, expect, it } from 'vitest'
import { evaluateArtifactTimingForPurpose, type ArtifactPurposeConditions } from '../src/core/purpose/artifactTiming'
import { ADDITIONAL_ARTIFACT_TIMING_SCOPE } from '../src/domain/additionalArtifactNativeTiming'

const shared: ArtifactPurposeConditions = {
  scope: ADDITIONAL_ARTIFACT_TIMING_SCOPE, artifactId: 'gong-of-weakening', durationPath: true, cooldownPath: true,
  internalPowerBits: '3f800000', statusDurationMagnitude: 1.75,
  cooldownMultiplier: 0.75, cooldownOverrideSeconds: 4.25, minimumDurationSeconds: 8.75, maximumCooldownSeconds: 4.25,
}

describe('additional Artifact nominal timing', () => {
  it('compares the Gong target Custom and ordinary getter to inclusive thresholds', () => {
    const result = evaluateArtifactTimingForPurpose(shared)
    expect(result.duration).toMatchObject({
      terminalId: 'gong-negative-custom-duration-return',
      result: { state: 'known', value: 8.75, requirement: 'met' },
    })
    expect(result.cooldown).toMatchObject({
      terminalId: 'ordinary-item-cooldown-getter-return',
      result: { state: 'known', value: 4.25, requirement: 'met' },
    })
    const beyond = evaluateArtifactTimingForPurpose({ ...shared, minimumDurationSeconds: 8.750000001, maximumCooldownSeconds: 4.249999999 })
    expect(beyond.duration.result).toMatchObject({ state: 'known', requirement: 'unmet' })
    expect(beyond.cooldown.result).toMatchObject({ state: 'known', requirement: 'unmet' })
  })

  it('identifies the Shadow initial store independently of the effect route', () => {
    const result = evaluateArtifactTimingForPurpose({ ...shared, artifactId: 'shadow-shifter', durationPath: undefined })
    expect(result.duration.result).toMatchObject({ state: 'unknown' })
    expect(result.cooldown).toMatchObject({
      terminalId: 'shadow-initial-cooldown-candidate-store',
      result: { state: 'known', value: 3.75, requirement: 'met' },
    })
  })

  it('evaluates the Totem timer without a Status Duration multiplier and keeps a signed getter zero', () => {
    const result = evaluateArtifactTimingForPurpose({
      ...shared, artifactId: 'totem-of-shielding', statusDurationMagnitude: undefined, cooldownMultiplier: -0,
      cooldownOverrideSeconds: 0, minimumDurationSeconds: 5, maximumCooldownSeconds: 0,
    })
    expect(result.duration).toMatchObject({
      terminalId: 'shield-actor-duration-write', result: { state: 'known', value: 5, requirement: 'met' },
    })
    expect(result.cooldown.result).toMatchObject({ state: 'known', binary32Bits: '80000000', value: -0, requirement: 'met' })
  })

  it('keeps wrong scope or a failed term from becoming an assumed numeric value', () => {
    const wrong = evaluateArtifactTimingForPurpose({ ...shared, scope: { ...ADDITIONAL_ARTIFACT_TIMING_SCOPE, platform: 'switch' } })
    expect(wrong.cooldown.result).toMatchObject({ state: 'unsupported' })
    const partial = evaluateArtifactTimingForPurpose({ ...shared, durationPath: false, maximumCooldownSeconds: undefined })
    expect(partial.duration.result).toMatchObject({ state: 'unsupported' })
    expect(partial.cooldown.result).toMatchObject({ state: 'known', requirement: 'unspecified' })
  })
})
