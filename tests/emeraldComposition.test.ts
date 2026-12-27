import { describe, expect, it } from 'vitest'
import { searchEmeraldComposition, type EmeraldUpgradeOptions } from '../src/core/purpose/emeraldComposition'
import {
  emeraldQuantityNative, expectedEmeraldUnits, luckyExplorerNative, selectEmeraldDropNative,
} from '../src/domain/emeraldComposition'

const context = { eligibleDrops: 100, notifications: 0, profile: [1, 1], luckyTier: 0 }
function expectation(input: Parameters<typeof expectedEmeraldUnits>[0]) {
  const result = expectedEmeraldUnits(input)
  if (result.status !== 'known') throw Error(result.reason)
  return result.value
}

describe('conditioned Emerald outcomes', () => {
  it('preserves the preceding-row lock, consumed prefix and base Emerald draw', () => {
    expect(selectEmeraldDropNative({ prospector: [3], looting: [], history: 'absent', draws: [0, 0, 32767] }))
      .toEqual({ status: 'known', value: { records: [0, 4], drawsUsed: 2 } })
    expect(selectEmeraldDropNative({ prospector: [3], looting: [], history: 'absent', draws: [0, 32767, 0] }))
      .toEqual({ status: 'known', value: { records: [0], drawsUsed: 2 } })
  })

  it('uses one roll per merged effect and one record for multiple successful extra rolls', () => {
    const miss = [32767, 32767, 32767, 32767]
    expect(selectEmeraldDropNative({ prospector: [5], looting: [], history: 'absent', draws: [...miss, 6000] }))
      .toEqual({ status: 'known', value: { records: [4], drawsUsed: 5 } })
    expect(selectEmeraldDropNative({ prospector: [2, 3], looting: [], history: 'absent', draws: [...miss, 6000, 6000] }))
      .toEqual({ status: 'known', value: { records: [], drawsUsed: 6 } })
    expect(selectEmeraldDropNative({ prospector: [1, 3], looting: [], history: 'absent', draws: [...miss, 0, 0] }))
      .toEqual({ status: 'known', value: { records: [4], drawsUsed: 6 } })
    expect(selectEmeraldDropNative({ prospector: [1], looting: [], history: 'absent', draws: miss })).toMatchObject({ status: 'unknown' })
  })

  it('handles quantity boundaries and exploration carry per positive notification', () => {
    expect(emeraldQuantityNative({ draw: 0, profile: [1, 1] })).toEqual({ status: 'known', value: 1 })
    expect(emeraldQuantityNative({ draw: 32767, profile: [3, 7] })).toEqual({ status: 'known', value: 10 })
    expect(luckyExplorerNative({ tier: 3, notifications: [3, 1], draws: [0, 32767] }))
      .toEqual({ status: 'known', value: [[2, 5, 5], [2, 0, 0]] })
  })

  it('reproduces the published companion-dependent ranking reversal using integer ratios', () => {
    const pickaxe = { ...context, prospector: [1, 3], looting: [] }
    const sword = { ...context, prospector: [2, 3], looting: [3] }
    const left = expectation({ ...pickaxe, history: 'history-absent' })
    const right = expectation({ ...sword, history: 'history-absent' })
    expect(Number(left.lowerNumerator) / Number(left.denominator)).toBeCloseTo(55.76981040, 6)
    expect(left.lowerNumerator < right.lowerNumerator).toBe(true)
    const maxA = expectation({ ...pickaxe, history: 'history-max' })
    const maxB = expectation({ ...sword, history: 'history-max' })
    expect(Number(maxB.lowerNumerator) / Number(maxB.denominator)).toBeCloseTo(44.06373500, 6)
    expect(maxA.lowerNumerator > maxB.lowerNumerator).toBe(true)
    const takenA = expectation({ ...pickaxe, history: 'taken' })
    const takenB = expectation({ ...sword, history: 'taken' })
    expect(takenA.lowerNumerator).toBe(takenB.lowerNumerator)
    const range = expectation({ ...sword, history: 'bounded' })
    expect(range.lowerNumerator <= maxB.lowerNumerator && range.upperNumerator >= right.upperNumerator).toBe(true)
  })

  it('withholds missing entries of sparse arrays even when array length is within scope', () => {
    expect(expectedEmeraldUnits({ ...context, history: 'clear', prospector: Array<number>(1), looting: [] }))
      .toMatchObject({ status: 'unknown' })
    expect(expectedEmeraldUnits({ ...context, history: 'clear', prospector: [], looting: Array<number>(1) }))
      .toMatchObject({ status: 'unknown' })
    expect(selectEmeraldDropNative({ prospector: [], looting: [], history: 'absent', draws: Array<number>(4) }))
      .toMatchObject({ status: 'unknown' })
    expect(luckyExplorerNative({ tier: 2, notifications: Array<number>(1), draws: [0] }))
      .toMatchObject({ status: 'unknown' })
  })

  it('holds unknown and rejects out-of-scope assumptions instead of assigning a zero score', () => {
    expect(expectedEmeraldUnits({ ...context, prospector: [], looting: [], history: undefined })).toMatchObject({ status: 'unknown' })
    expect(expectedEmeraldUnits({ ...context, prospector: [], looting: [1, 2], history: 'clear' })).toMatchObject({ status: 'unsupported' })
    expect(emeraldQuantityNative({ draw: 4, profile: [1, null] })).toMatchObject({ status: 'unknown' })
    expect(selectEmeraldDropNative({ prospector: [], looting: [], history: 'absent', draws: [], platform: 'foreign' }))
      .toMatchObject({ status: 'unsupported' })
    expect(luckyExplorerNative({ tier: 3, notifications: [0], draws: [0] })).toMatchObject({ status: 'unsupported' })
    expect(luckyExplorerNative({ tier: 2, notifications: [1, 3], draws: [0] })).toMatchObject({ status: 'unknown' })
    expect(expectedEmeraldUnits({ ...context, eligibleDrops: 0, prospector: [], looting: [], history: 'clear' }))
      .toMatchObject({ status: 'known', value: { lowerNumerator: 0n } })
  })
})

describe('Emerald point-plan input boundaries', () => {
  it('withholds missing points and rejects malformed assumptions', () => {
    const scenario = { eligibleDrops: 1, notifications: 0, profile: [1, 1], history: 'clear' }
    const confirmed = new Map<string, string>()
    expect(searchEmeraldComposition([], scenario, true, confirmed, { confirmedItems: confirmed })).toMatchObject({ status: 'unknown' })
    expect(searchEmeraldComposition([], scenario, true, confirmed, { budget: 1 } as EmeraldUpgradeOptions)).toMatchObject({ status: 'unknown' })
    expect(searchEmeraldComposition([], scenario, true, confirmed, { budget: 0, confirmedItems: {} } as EmeraldUpgradeOptions)).toMatchObject({ status: 'unsupported' })
    expect(searchEmeraldComposition([], scenario, true, confirmed, { budget: -0, confirmedItems: confirmed })).toMatchObject({ status: 'unsupported' })
    const foreign = { budget: 0, confirmedItems: confirmed, resetOccupiedSlot: true }
    expect(searchEmeraldComposition([], scenario, true, confirmed, foreign)).toMatchObject({ status: 'unsupported' })
    const assumedEffect = { ...scenario, prospector: [3] }
    expect(searchEmeraldComposition([], assumedEffect, true, confirmed)).toMatchObject({ status: 'unsupported' })
  })
})
