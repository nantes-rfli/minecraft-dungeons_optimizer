import { describe, expect, it } from 'vitest'
import { soulCaptureNative, soulGatheringNative, soulSiphonNative, soulArtifactGateNative, soulAffectorNative,
  prepareSoulScenario, evaluateSoulComposition, type ValidatedSoulScenario } from '../src/domain/soulComposition'

function scenario(options: Parameters<typeof prepareSoulScenario>[0]): ValidatedSoulScenario {
  const result = prepareSoulScenario(options)
  if (result.status !== 'known') throw new Error(result.reason)
  return result.value
}
const example = { kills: 0, opportunities: 100, start: 0, maximum: 300, affector: 1,
  randomMode: 'population', target: 'harvester', cooldown: false } as const

describe('Soul Native composition development regression', () => {
  it('keeps fractional balances and clamps each application before integer reading', () => {
    expect(soulCaptureNative({ gathering: 3, multiplier: 1.5, start: 0, maximum: 300, applications: 5 })).toEqual({
      status: 'known', value: { perApplication: 4.5, balances: [4.5, 9, 13.5, 18, 22.5], integerCounts: [4, 9, 13, 18, 22] },
    })
    expect(soulCaptureNative({ gathering: 3, multiplier: 1.5, start: 297, maximum: 300, applications: 2 })).toMatchObject({
      status: 'known', value: { balances: [300, 300], integerCounts: [300, 300] },
    })
  })

  it('holds signed-zero capture outside the reviewed nonnegative binary32 domain', () => {
    const input = { gathering: 0, multiplier: 1, start: 0, maximum: 1, applications: 2 }
    for (const key of ['gathering', 'multiplier', 'start', 'maximum']) {
      expect(soulCaptureNative({ ...input, [key]: -0 })).toMatchObject({ status: 'unsupported' })
    }
    expect(soulCaptureNative(input)).toMatchObject({ status: 'known', value: { balances: [0, 0] } })
    expect(prepareSoulScenario({ ...example, start: -0 })).toMatchObject({ status: 'unsupported' })
  })

  it('uses the base and qualified enchant separately and limits equipment slots', () => {
    const contribution = (id: string, qualified = true) => [id, qualified]
    expect(soulGatheringNative({ contributions: [contribution('eternal-knife'), contribution('soul-siphon'),
      contribution('harvester'), contribution('lightning-rod', false), contribution('soul-gathering-boost')] })).toEqual({
      status: 'known', value: { gathering: 3, multiplier: 1.5 },
    })
    expect(soulGatheringNative({ contributions: [contribution('soul-knife'), contribution('eternal-knife')] })).toMatchObject({ status: 'unsupported' })
    expect(soulGatheringNative({ contributions: [contribution('soul-knife'), contribution('soul-knife')] })).toMatchObject({ status: 'unsupported' })
  })

  it('keeps the threshold and named Artifact own-slot gate separate from actual consumption', () => {
    const input = { artifact: 'harvester', slot: 2, cooldownCounts: [1, 0, 1], role: 3, owner: true, bypass: false }
    expect(soulArtifactGateNative({ ...input, souls: 39.5 })).toEqual({ status: 'known', value: { canUse: false, checkedSouls: true } })
    expect(soulArtifactGateNative({ ...input, souls: 40.5 })).toEqual({ status: 'known', value: { canUse: true, checkedSouls: true } })
    expect(soulArtifactGateNative({ ...input, cooldownCounts: [0, 1, 0], souls: 300 })).toEqual({ status: 'known', value: { canUse: false, checkedSouls: false } })
    expect(soulArtifactGateNative({ ...input, artifact: 'lightning-rod', souls: 0, bypass: true })).toMatchObject({ status: 'unsupported' })
  })

  it('matches the full low-bit sensitivity model with the cap applied per starting state', () => {
    const context = scenario(example)
    expect(context.population.successes.reduce((total, row) => total + row.weight, 0)).toBe(8388608)
    const base = evaluateSoulComposition(context, 2, 1.5, 3)
    const anima = evaluateSoulComposition(context, 3, 1.5, 3)
    if (base.status !== 'known' || anima.status !== 'known') throw new Error('example not evaluated')
    expect(Number(base.value.balanceHalfUnitsSum) / (2 * base.value.stateCount)).toBeCloseTo(276.1578530, 6)
    expect(Number(anima.value.balanceHalfUnitsSum) / (2 * anima.value.stateCount)).toBeCloseTo(298.6021355, 6)
    const ten = scenario({ ...example, opportunities: 10 })
    const small = evaluateSoulComposition(ten, 3, 1, 3)
    const large = evaluateSoulComposition(ten, 4, 1, 3)
    expect(small).toMatchObject({ status: 'known', value: { readyStates: 2703251, stateCount: 8388608 } })
    expect(large).toMatchObject({ status: 'known', value: { readyStates: 5236183, stateCount: 8388608 } })
  })

  it('withholds omitted inputs and rejects unsupported role, sparse tuple and extra conditions', () => {
    expect(soulCaptureNative({ gathering: 1, multiplier: 1 })).toMatchObject({ status: 'unknown' })
    expect(soulSiphonNative({ tier: 1, seed: 2, role: 0, soulComponent: true })).toMatchObject({ status: 'unsupported' })
    expect(soulArtifactGateNative({ artifact: 'harvester', slot: 1, souls: 100, cooldownCounts: Array<number>(3),
      role: 3, owner: true, bypass: false })).toMatchObject({ status: 'unknown' })
    expect(soulGatheringNative({ contributions: [{ id: 'soul-knife', qualified: true }] })).toMatchObject({ status: 'unsupported' })
    expect(soulGatheringNative({ contributions: Array<unknown>(1) })).toMatchObject({ status: 'unknown' })
    expect(soulAffectorNative({ count: 2, multiplier: undefined })).toMatchObject({ status: 'unknown' })
    expect(soulAffectorNative({ count: 2, multiplier: 3 })).toMatchObject({ status: 'unsupported' })
    expect(prepareSoulScenario({ ...example, randomMode: 'seed', seed: undefined })).toMatchObject({ status: 'unknown' })
    expect(prepareSoulScenario(null)).toMatchObject({ status: 'unknown' })
    expect(prepareSoulScenario({ ...example, consume: true })).toMatchObject({ status: 'unsupported' })
    expect(prepareSoulScenario({ ...example, randomMode: 'population', seed: 2 })).toMatchObject({ status: 'unsupported' })
    expect(prepareSoulScenario({ ...example, start: 22.25 })).toMatchObject({ status: 'unsupported' })
  })
})
