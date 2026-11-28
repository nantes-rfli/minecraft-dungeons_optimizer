import { describe, expect, it } from 'vitest'
import nativeOracle from '../research/native/coverage-20261114/artifact-replay.json'
import { ARTIFACT_NATIVE_TIMING_REFERENCE, calculateConditionalArtifactTiming } from '../src/domain/artifactNativeTiming.ts'

const request = {
  ...ARTIFACT_NATIVE_TIMING_REFERENCE,
  artifactId: 'boots-of-swiftness',
  internalPowerBits: '3f800000',
  cooldown: { multiplier: 1, overrideSeconds: 0 },
}

function referenceResult(input: unknown) {
  const result = calculateConditionalArtifactTiming(input)
  if (result.state !== 'reference') throw new Error(JSON.stringify(result))
  return result
}

describe('conditional Artifact Native timing reference', () => {
  it.each([
    ['boots-of-swiftness', 1.5, 'self-effect-spec', 5, 'ordinary-item-getter'],
    ['gong-of-weakening', 5, 'target-debuff-spec', 20, 'ordinary-item-getter'],
    ['shadow-shifter', 10, 'self-effect-spec', 5, 'shadow-activation-saved-candidate'],
    ['enchanters-tome', 8, 'owner-maintenance-timer', 15, 'ordinary-item-getter'],
    ['totem-of-shielding', 5, 'spawned-shield-actor-effect-timer', 20, 'ordinary-item-getter'],
  ] as const)('binds %s to its own duration consumer and cooldown context', (artifactId, duration, consumer, cooldown, context) => {
    const result = referenceResult({ ...request, artifactId })
    expect(result.durationInput).toEqual({ state: 'known', seconds: duration, consumer })
    expect(result.cooldownCandidate).toEqual({ state: 'known', seconds: cooldown, consumer: context })
    expect(result.effectiveDuration.state).toBe('unknown')
    expect(result.nextAcceptedUse.state).toBe('unknown')
    expect(result.runtimePromotion).toBe(false)
  })

  it('matches the earlier Native Boots duration corpus in the supported Power range', () => {
    const supported = nativeOracle.examples.filter(({ internalPower }) => internalPower >= 0 && internalPower <= 100)
    expect(supported).toHaveLength(12)
    for (const row of supported) {
      const result = referenceResult({ ...request, internalPowerBits: row.internalPowerBits })
      expect(result.durationInput).toMatchObject({ state: 'known', seconds: row.setByCallerDurationSeconds })
    }
  })

  it('uses the separate owner and target captures only when explicitly supplied', () => {
    expect(referenceResult(request).customStatusDuration.state).toBe('unknown')
    expect(referenceResult({ ...request, statusDurationMagnitude: 1.25 }).customStatusDuration)
      .toEqual({ state: 'known', seconds: 1.875, consumer: 'positive-status-duration-on-owner' })
    expect(referenceResult({ ...request, artifactId: 'gong-of-weakening', statusDurationMagnitude: 0.5 }).customStatusDuration)
      .toEqual({ state: 'known', seconds: 2.5, consumer: 'negative-status-duration-on-target' })
    expect(referenceResult({ ...request, artifactId: 'shadow-shifter', statusDurationMagnitude: 1.25 }).customStatusDuration)
      .toEqual({ state: 'known', seconds: 12.5, consumer: 'positive-status-duration-on-owner' })
    for (const artifactId of ['enchanters-tome', 'totem-of-shielding']) {
      expect(referenceResult({ ...request, artifactId, statusDurationMagnitude: 1 }).customStatusDuration.state)
        .toBe('unsupported')
    }
  })

  it.each([
    [1, 4, 4], [1, 5, 5], [1, 6, 5], [1, -1, 5], [0, 0.5, 0],
    [0.6, 0, 3],
  ])('bounds the cooldown override for multiplier %s and override %s', (multiplier, overrideSeconds, seconds) => {
    expect(referenceResult({ ...request, cooldown: { multiplier, overrideSeconds } }).cooldownCandidate)
      .toMatchObject({ state: 'known', seconds })
  })

  it('keeps independently missing inputs unknown on a serialized request', () => {
    const result = referenceResult(JSON.parse(JSON.stringify({
      ...request, internalPowerBits: undefined, cooldown: { multiplier: 1 },
    })))
    expect(result.durationInput.state).toBe('unknown')
    expect(result.customStatusDuration.state).toBe('unknown')
    expect(result.cooldownCandidate.state).toBe('unknown')
    expect(referenceResult({ ...request, internalPowerBits: undefined }).cooldownCandidate.state).toBe('known')
    expect(referenceResult({ ...request, cooldown: undefined }).durationInput.state).toBe('known')
  })

  it.each([
    null, 0, '1', '3f800000\n', '00000001', '7f800000', '7fc00000', 'bf800000', '42c80001',
  ])('rejects out-of-scope or malformed Power %j', (internalPowerBits) => {
    expect(referenceResult({ ...request, internalPowerBits }).durationInput.state).toBe('unsupported')
  })

  it.each([null, 0, -1, 2 ** -149, Number.MIN_VALUE, Number.MAX_VALUE])(
    'rejects an unsupported magnitude %s rather than supplying a neutral value',
    (statusDurationMagnitude) => {
      expect(referenceResult({ ...request, statusDurationMagnitude }).customStatusDuration.state).toBe('unsupported')
    },
  )

  it('does not turn numeric overflow or underflow into a valid cooldown', () => {
    for (const multiplier of [2 ** -149, Number.MIN_VALUE, 2 ** 126]) {
      expect(referenceResult({ ...request, cooldown: { multiplier, overrideSeconds: 0 } }).cooldownCandidate.state)
        .toBe('unsupported')
    }
  })

  it('requires the exact identity, version, build and reviewed path', () => {
    expect(calculateConditionalArtifactTiming({ ...request, context: undefined }).state).toBe('unknown')
    for (const mismatch of [
      { artifactId: 'death-cap-mushroom' }, { artifactId: 'toString' }, { gameVersion: '1.16.2.0' },
      { build: 'switch' }, { context: 'live-observed-gameplay' },
    ]) {
      expect(calculateConditionalArtifactTiming({ ...request, ...mismatch })).toMatchObject({
        state: 'unsupported', runtimePromotion: false,
      })
    }
  })
})
