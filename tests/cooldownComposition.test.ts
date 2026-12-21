import { describe, expect, it } from 'vitest'
import { cooldownBits, cooldownFromBits, cooldownLevelNative, cooldownCardNative, cooldownFormatterNative, cooldownCompositionNative } from '../src/domain/cooldownComposition'

function knownValue<T>(result: { status: 'known'; value: T } | { status: 'unknown' | 'unsupported'; reason: string }) {
  if (result.status !== 'known') throw new Error(result.reason)
  return result.value
}
const coolDown = (level: number, qualified = true) => ({ kind: 'cool-down', level, qualified })
const standard = { kind: 'guard', qualified: true }
const boots = (records: readonly unknown[], overrideSeconds = 0) => knownValue(cooldownCompositionNative({
  artifactId: 'boots-of-swiftness', records, overrideSeconds,
}))

describe('Cooldown Native composition development regression', () => {
  it('distinguishes individual card integers and the aggregated effective Level', () => {
    for (const [level, percent] of [[1, 18], [2, 29], [3, 38]] as const) {
      expect(knownValue(cooldownLevelNative({ level })).cardPercent).toBe(percent)
    }
    const third = knownValue(cooldownLevelNative({ level: 3 }))
    expect(cooldownFromBits(third.multiplierBits)).toBe(0.6191356778144836)
    expect(cooldownFromBits(third.divisionBits)).toBe(1.6151548624038696)
    expect(knownValue(cooldownLevelNative({ level: 6 })).cardPercent).toBeUndefined()
    expect(cooldownFromBits(boots([coolDown(6)]).secondsBits)).toBeCloseTo(2.04538059, 7)
    expect(cooldownCompositionNative({ artifactId: 'boots-of-swiftness', records: [coolDown(3), coolDown(3)], overrideSeconds: 0 }))
      .toMatchObject({ status: 'unsupported' })
  })

  it('retains binary32 Division order and applies the explicit override only if smaller', () => {
    const guardOnly = boots([standard])
    expect(cooldownFromBits(guardOnly.secondsBits)).toBeCloseTo(3.00000048, 8)
    const both = boots([standard, coolDown(3)])
    expect(cooldownFromBits(both.secondsBits)).toBeCloseTo(2.19123220, 7)
    const first = boots([standard, coolDown(9)])
    const last = boots([coolDown(9), standard])
    expect(cooldownFromBits(first.secondsBits)).toBeCloseTo(1.14509213, 7)
    expect(cooldownFromBits(last.secondsBits)).toBeCloseTo(1.14509225, 7)
    expect(first.secondsBits).not.toBe(last.secondsBits)
    expect(boots([standard, coolDown(3, false)])).toEqual(guardOnly)
    expect(boots([standard, coolDown(3)], 1).secondsBits).toBe(cooldownBits(1))
    expect(boots([standard, coolDown(3)], 20)).toEqual(both)
  })

  it('reports Native base and card integer separately and limits named getter paths', () => {
    for (const [artifactId, seconds] of [['harvester', 4], ['lightning-rod', 2], ['corrupted-seeds', 10]] as const) {
      expect(cooldownCardNative({ artifactId })).toEqual({ status: 'known', value: { baseSecondsBits: cooldownBits(seconds), cardSeconds: seconds } })
      expect(cooldownCompositionNative({ artifactId, records: [], overrideSeconds: 0 })).toEqual({
        status: 'known', value: { multiplierBits: cooldownBits(1), secondsBits: cooldownBits(seconds) },
      })
    }
    expect(cooldownCardNative({ artifactId: 'shadow-shifter' })).toMatchObject({ status: 'known' })
    expect(cooldownCompositionNative({ artifactId: 'shadow-shifter', records: [], overrideSeconds: 0 })).toMatchObject({ status: 'unsupported' })
    expect(cooldownFormatterNative({ seconds: 0 })).toEqual({ status: 'known', value: { visible: false } })
    expect(cooldownFormatterNative({ seconds: .125 })).toEqual({ status: 'known', value: { visible: true, cardSeconds: .125, formatterKind: 'fractional' } })
    expect(cooldownFormatterNative({ seconds: 2 })).toEqual({ status: 'known', value: { visible: true, cardSeconds: 2, formatterKind: 'integer' } })
    expect(cooldownFormatterNative({ seconds: .5 })).toEqual({ status: 'known', value: { visible: true, cardSeconds: .5, formatterKind: 'fractional' } })
  })

  it('holds missing and scope-external fields rather than filling neutral values', () => {
    expect(cooldownLevelNative({})).toMatchObject({ status: 'unknown' })
    expect(cooldownLevelNative({ level: 0 })).toMatchObject({ status: 'unsupported' })
    expect(cooldownFormatterNative({ seconds: -0 })).toMatchObject({ status: 'unsupported' })
    expect(cooldownFormatterNative({ seconds: Number.MIN_VALUE })).toMatchObject({ status: 'unsupported' })
    expect(cooldownCompositionNative({ artifactId: 'boots-of-swiftness', records: [], overrideSeconds: undefined })).toMatchObject({ status: 'unknown' })
    expect(cooldownCompositionNative({ artifactId: 'boots-of-swiftness', records: Array(1), overrideSeconds: 0 })).toMatchObject({ status: 'unknown' })
    expect(cooldownCompositionNative({ artifactId: 'boots-of-swiftness', records: [{ kind: 'guard', level: 1, qualified: true }], overrideSeconds: 0 }))
      .toMatchObject({ status: 'unsupported' })
    expect(cooldownCompositionNative({ artifactId: 'boots-of-swiftness', records: [], overrideSeconds: 0, actualReuse: true }))
      .toMatchObject({ status: 'unsupported' })
  })
})
