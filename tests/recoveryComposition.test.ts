import { describe, expect, it } from 'vitest'
import { recoveryApplyNative, recoveryBits, recoveryRequestNative, recoverySequenceNative } from '../src/domain/recoveryComposition'

const leech = { id: 'defeat', kind: 'leeching', tier: 3, role: 3, multiplier: .5, victimCurrent: 0, victimMax: 400 }
const anima = { id: 'absorb', kind: 'anima-melee', tier: 3, role: 3, multiplier: .5 }
const owner = { ownerCurrent: 940, ownerMax: 1000 }

describe('conditional Native recovery development regression', () => {
  it('reconstructs the published two orders with different containment points', () => {
    expect(recoverySequenceNative({ ...owner, events: [leech, anima] })).toMatchObject({ status: 'known', value: { afterBits: recoveryBits(979) } })
    expect(recoverySequenceNative({ ...owner, events: [anima, leech] })).toMatchObject({ status: 'known', value: { afterBits: recoveryBits(988) } })
  })

  it('distinguishes full-owner requests, living victim and an explicit zero multiplier', () => {
    expect(recoveryRequestNative({ kind: 'anima-ranged', tier: 3, role: 3, ownerCurrent: 1000, ownerMax: 1000 }))
      .toEqual({ status: 'known', value: { requested: false } })
    expect(recoveryRequestNative({ kind: 'leeching', tier: 1, role: 3, ownerCurrent: 1000, ownerMax: 1000, victimCurrent: 0, victimMax: 1200 }))
      .toMatchObject({ status: 'known', value: { requested: true, setByCallerBits: recoveryBits(60) } })
    expect(recoveryRequestNative({ kind: 'leeching', tier: 1, role: 3, ...owner, victimCurrent: 1, victimMax: 1200 }))
      .toEqual({ status: 'known', value: { requested: false } })
    expect(recoveryApplyNative({ ...owner, setByCaller: 30, multiplier: 0 })).toMatchObject({ status: 'known', value: { customBits: '00000000', afterBits: recoveryBits(940) } })
  })

  it('threads a supplied health observation and withholds unknown or repeated inputs', () => {
    const observed = { id: 'observed', kind: 'health-observation', current: 970 }
    expect(recoverySequenceNative({ ...owner, events: [leech, observed, anima] })).toMatchObject({ status: 'known', value: { afterBits: recoveryBits(985) } })
    expect(recoverySequenceNative({ ...owner, events: [leech, { ...anima, id: leech.id }] })).toMatchObject({ status: 'unsupported' })
    expect(recoverySequenceNative({ ...owner, events: [{ ...leech, victimMax: undefined }] })).toMatchObject({ status: 'unknown' })
    expect(recoveryApplyNative({ ...owner, setByCaller: 30, multiplier: -0 })).toMatchObject({ status: 'unsupported' })
    expect(recoveryApplyNative({ ...owner, setByCaller: 2 ** -126 - 2 ** -151, multiplier: 1 })).toMatchObject({ status: 'unsupported' })
    const sparse = Array(1)
    Object.setPrototypeOf(sparse, { 0: leech, [Symbol.iterator]: Array.prototype[Symbol.iterator] })
    expect(recoverySequenceNative({ ...owner, events: sparse })).toMatchObject({ status: 'unknown' })
  })
})
