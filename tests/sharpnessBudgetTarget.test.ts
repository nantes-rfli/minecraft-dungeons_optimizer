import { describe, expect, it } from 'vitest'
import { damageCandidates } from '../src/core/purpose/damageComposition'
import { compareSharpnessPlan, MAX_SHARPNESS_TARGET_WEAPONS, searchSharpnessTarget } from '../src/core/purpose/sharpnessPlan'
import { getEquipmentCatalogEntry } from '../src/data/equipmentCatalog'
import type { InventoryGridItem } from '../src/inventory/gridPresentation'

function card(category: 'melee' | 'armor', catalogId: string, instanceId: string): InventoryGridItem {
  return {
    category, catalogId, instanceId, powerLevel: 121, rarity: 'common', isFavorite: true, gilded: false,
    enchantments: [], researchEnchantmentIds: [], enchantmentSlots: [],
    catalog: getEquipmentCatalogEntry(category, catalogId)!,
  }
}
const slots = [
  { candidates: ['sharpness', 'gravity', 'prospector'] },
  { candidates: ['looting', 'unchanting', 'freezing'] },
  { candidates: ['leeching', 'looting', 'freezing'] },
] as const
const first = { ...card('melee', 'soul-knife', 'first'), enchantmentSlots: slots }
const second = { ...card('melee', 'eternal-knife', 'second'), enchantmentSlots: [
  { ...slots[0], selected: { enchantmentId: 'sharpness', tier: 1 as const } }, slots[1], slots[2],
] }
const armor = card('armor', 'plate-armor', 'coat')
const items = [first, second, armor]
const scenario = { attack: 'melee', directCue: true, m: 5, increase: 0, enchanted: false, order: 'bounded' } as const

function context(inventory: readonly InventoryGridItem[]) {
  const candidates = damageCandidates(inventory)
  const confirmations = new Map(candidates.map(({ item, signature }) => [item.instanceId, signature]))
  const selectedWeapons = new Map(candidates.filter(({ item }) => item.category === 'melee')
    .map(({ item, signature }) => [item.instanceId, signature]))
  return { selectedWeapons, confirmations, armorConfirmations: confirmations, confirmedScenario: true,
    scenario, armorId: armor.instanceId, balance: 6, target: 160 }
}

describe('minimum cost for one confirmed damage target', () => {
  it('chooses the cheapest owned weapon plan, keeps zero-cost ties and respects exact boundaries and budget', () => {
    const input = context(items)
    const report = searchSharpnessTarget(items, input)
    expect(report).toMatchObject({ status: 'compared', minimumPoints: 2, minimumCount: 1, heldWeapons: 0 })
    if (report.status !== 'compared') throw new Error('Expected results')
    expect(report.rows.map(({ current, points }) => [current.items[0].item.instanceId, points])).toEqual([[second.instanceId, 2]])
    expect(searchSharpnessTarget(items, { ...input, target: 140, balance: 0 })).toMatchObject({ minimumPoints: 0, minimumCount: 2 })
    expect(searchSharpnessTarget(items, { ...input, target: 185, balance: 4 })).toMatchObject({ status: 'compared', minimumCount: 0 })
    expect(searchSharpnessTarget(items, { ...input, balance: 2 })).toMatchObject({ minimumPoints: 2, minimumCount: 1 })

    for (const budget of [0, 1, 2, 3, 6]) for (const target of [140, 141, 154, 155, 169, 185, 187]) {
      const options = [first, second].flatMap((item) => {
        const pair = compareSharpnessPlan(items, { ...input, weaponId: item.instanceId, balance: budget, confirmedUpgrade: true })
        if (pair.status !== 'compared') throw new Error('Expected pair')
        return [{ points: 0, range: pair.baseline.hud! }, ...pair.paid.map(({ points, hit }) => ({ points, range: hit.hud! }))]
      })
      const points = options.filter(({ range }) => range[0] >= target).map(({ points }) => points)
      const expected = points.length > 0 ? Math.min(...points) : undefined
      expect(searchSharpnessTarget(items, { ...input, balance: budget, target }))
        .toMatchObject({ status: 'compared', minimumPoints: expected, minimumCount: points.filter((cost) => cost === expected).length })
    }
  })

  it('keeps exact current cards and armor binding when the paid or target inputs are incomplete', () => {
    const partial = { ...first, enchantmentSlots: [] }
    const inventory = [partial, armor]
    const input = context(inventory)
    expect(searchSharpnessTarget(inventory, { ...input, target: 140 })).toMatchObject({
      status: 'compared', minimumPoints: 0, minimumCount: 1, heldWeapons: 1, evaluatedPlans: 1,
    })
    expect(searchSharpnessTarget(inventory, { ...input, target: 140, balance: 0 })).toMatchObject({ minimumPoints: 0, heldWeapons: 0 })
    for (const patch of [{ target: 0 }, { target: 120.5 }, { target: Infinity }, { balance: -0 },
      { fixedArmorId: 'wrong' }, { fixedWeaponId: partial.instanceId }, { armorConfirmations: new Map<string, string>() }]) {
      expect(searchSharpnessTarget(inventory, { ...input, ...patch })).toEqual({ status: 'held' })
    }
    expect(searchSharpnessTarget([{ ...partial, powerLevel: 122 }, armor], input)).toMatchObject({ minimumCount: 0, heldWeapons: 1 })
    expect(searchSharpnessTarget([...inventory, { ...armor, instanceId: partial.instanceId }], input))
      .toMatchObject({ minimumCount: 0, heldWeapons: 1 })
  })

  it('keeps bounded overlap separate from guaranteed raw targets', () => {
    const truth = { ...card('melee', 'truthseeker', 'truth'), enchantmentSlots: [
      slots[0], { ...slots[1], selected: { enchantmentId: 'unchanting', tier: 2 as const } }, slots[2],
    ] }
    const inventory = [truth, armor]
    const input = context(inventory)
    const compatible = Array.from({ length: 30 }, (_, i) => {
      const bounded = { ...scenario, directCue: false, current: i + 6.2, maximum: 67.3, m: 3.2, increase: 9.25, enchanted: true }
      const pair = compareSharpnessPlan(inventory, { ...input, scenario: bounded, weaponId: truth.instanceId, confirmedUpgrade: true })
      return { bounded, pair }
    }).find(({ pair }) => pair.status === 'compared' && pair.baseline.raw[0] !== pair.baseline.raw[1])
    if (!compatible || compatible.pair.status !== 'compared') throw new Error('Expected a binary32 order-dependent fixture')
    const { bounded, pair: { baseline } } = compatible
    const guaranteed = searchSharpnessTarget(inventory, { ...input, scenario: bounded, target: baseline.raw[0] })
    const contingent = searchSharpnessTarget(inventory, { ...input, scenario: bounded, target: baseline.raw[1] })
    expect(guaranteed).toMatchObject({ minimumPoints: 0, minimumCount: 1 })
    expect(contingent).toMatchObject({ minimumPoints: 1, contingentCount: 1, cheaperContingent: 1 })
  })

  it('counts every unsearched weapon and caps rendered minimum-cost ties', () => {
    expect(MAX_SHARPNESS_TARGET_WEAPONS).toBe(781)
    const many = [...Array.from({ length: MAX_SHARPNESS_TARGET_WEAPONS + 1 }, (_, index) =>
      card('melee', 'soul-knife', 'weapon-' + index)), armor]
    const result = searchSharpnessTarget(many, { ...context(many), balance: 0, target: 140 })
    expect(result).toMatchObject({ status: 'compared', minimumPoints: 0, minimumCount: 781,
      uncheckedWeapons: 1, uncheckedPlans: 0, heldWeapons: 0, evaluatedPlans: 781 })
    if (result.status !== 'compared') throw new Error('Expected a bounded comparison')
    expect(result.rows).toHaveLength(24)
  })
})
