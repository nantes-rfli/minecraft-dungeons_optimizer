import { describe, expect, it } from 'vitest'
import { evaluateBootsForPurpose, type BootsPurposeConditions } from '../src/core/purpose/bootsTiming'
import { BOOTS_TIMING_SCOPE } from '../src/domain/bootsNativeTiming'

const scoped: BootsPurposeConditions = {
  scope: BOOTS_TIMING_SCOPE,
  boundRoute: true,
  internalPowerBits: '3f800000',
  statusDurationMagnitude: 2,
  cooldownMultiplier: 2,
  cooldownOverrideSeconds: 4,
  minimumDurationSeconds: 3,
  maximumGetterSeconds: 4,
}

describe('Boots nominal timing requirements', () => {
  it('accepts equality at both exact terminals and checks each direction', () => {
    const result = evaluateBootsForPurpose(scoped)
    expect(result.customDuration.result).toMatchObject({ state: 'known', value: 3, binary32Bits: '40400000', requirement: 'met' })
    expect(result.cooldownGetter.result).toMatchObject({ state: 'known', value: 4, binary32Bits: '40800000', requirement: 'met' })
    const justOutside = evaluateBootsForPurpose({ ...scoped, minimumDurationSeconds: 3.00000000001, maximumGetterSeconds: 3.99999999999 })
    expect(justOutside.customDuration.result).toMatchObject({ state: 'known', requirement: 'unmet' })
    expect(justOutside.cooldownGetter.result).toMatchObject({ state: 'known', requirement: 'unmet' })
  })

  it('preserves explicit signed zero and distinguishes missing attributes and requirements', () => {
    const zero = evaluateBootsForPurpose({ ...scoped, cooldownMultiplier: -0, cooldownOverrideSeconds: 0, maximumGetterSeconds: 0 })
    expect(zero.cooldownGetter.result).toMatchObject({ state: 'known', value: -0, binary32Bits: '80000000', requirement: 'met' })
    expect(zero.cooldownGetter.dependencies).toContainEqual(expect.objectContaining({ id: 'cooldownMultiplier', binary32Bits: '80000000' }))
    const missing = evaluateBootsForPurpose({ ...scoped, cooldownOverrideSeconds: undefined, minimumDurationSeconds: undefined })
    expect(missing.cooldownGetter.result).toMatchObject({ state: 'unknown' })
    expect(missing.customDuration.result).toMatchObject({ state: 'known', value: 3, requirement: 'unspecified' })
  })

  it('keeps missing or unsupported duration inputs from tainting the getter', () => {
    for (const power of [undefined, 'bad']) {
      const result = evaluateBootsForPurpose({ ...scoped, internalPowerBits: power })
      expect(result.customDuration.result).toMatchObject({ state: power ? 'unsupported' : 'unknown' })
      expect(result.cooldownGetter.result).toMatchObject({ state: 'known' })
    }
  })

  it('rejects a known mismatch and retains unknown for unestablished scope', () => {
    const wrong = evaluateBootsForPurpose({ ...scoped, scope: { ...BOOTS_TIMING_SCOPE, platform: 'switch' } })
    expect(wrong.cooldownGetter.result).toMatchObject({ state: 'unsupported' })
    const unbound = evaluateBootsForPurpose({ ...scoped, boundRoute: undefined })
    expect(unbound.customDuration.result).toMatchObject({ state: 'unknown' })
    expect(unbound.cooldownGetter.result).toMatchObject({ state: 'unknown' })
  })
})
