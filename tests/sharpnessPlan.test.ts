import { describe, expect, it } from 'vitest'
import support from '../research/runtime/sharpness-plan-support.json'
import { damageCandidates, searchDamageComposition } from '../src/core/purpose/damageComposition'
import { compareSharpnessPlan, type SharpnessPlanInput } from '../src/core/purpose/sharpnessPlan'
import { hasSharpnessPlanGrant } from '../src/core/purpose/sharpnessPlanSupport'
import { getEquipmentCatalogEntry } from '../src/data/equipmentCatalog'
import type { InventoryGridItem } from '../src/inventory/gridPresentation'

function card(category: 'melee' | 'armor', catalogId: string, instanceId: string): InventoryGridItem {
  return {
    category, catalogId, instanceId, powerLevel: 111, rarity: 'rare', isFavorite: true, gilded: false,
    enchantments: [], researchEnchantmentIds: [], enchantmentSlots: [],
    catalog: getEquipmentCatalogEntry(category, catalogId)!,
  }
}
const armor = card('armor', 'plate-armor', 'companion')
const weapon: InventoryGridItem = {
  ...card('melee', 'eternal-knife', 'dagger'),
  enchantmentSlots: [
    { candidates: ['sharpness', 'gravity', 'prospector'] },
    { candidates: ['sharpness', 'unchanting', 'freezing'], selected: { enchantmentId: 'unchanting', tier: 2 } },
    { candidates: ['sharpness', 'looting', 'leeching'] },
  ],
}
const scenario = {
  attack: 'melee', enchanted: true, m: 3.2, increase: 9.25, order: 'bounded',
  current: 11.2, maximum: 67.3, directCue: true,
} as const
function setup(blade = weapon, partner = armor): [InventoryGridItem[], SharpnessPlanInput] {
  const items = [blade, partner]
  const confirmations = new Map(damageCandidates(items).map(({ item, signature }) => [item.instanceId, signature]))
  return [items, {
    scenario, confirmedScenario: true, confirmedUpgrade: true, balance: 6,
    weaponId: blade.instanceId, armorId: partner.instanceId, confirmations, armorConfirmations: confirmations,
  }]
}
function compared(items: InventoryGridItem[], input: SharpnessPlanInput) {
  const result = compareSharpnessPlan(items, input)
  expect(result.status).toBe('compared')
  if (result.status !== 'compared') throw new Error(result.reason)
  return result
}

describe('Sharpness plan within existing Damage and Enchant grants', () => {
  it('keeps two open slots, sibling locks, current value and owned state at each budget boundary', () => {
    const [items, input] = setup()
    const ownedBefore = JSON.stringify(items)
    const current = searchDamageComposition(damageCandidates(items), scenario, true, input.confirmations, input.armorConfirmations, new Map())
    if (current.status !== 'evaluated') throw new Error(current.reason)
    const zero = compared(items, { ...input, balance: 0 })
    const five = compared(items, { ...input, balance: 5 })
    const six = compared(items, input)
    expect(zero).toMatchObject({ baseline: current.results[0], paid: [], heldCount: 0, uncheckedCount: 0 })
    expect(five.paid.map(({ points }) => points)).toEqual([1, 1, 2, 3, 3, 4, 4])
    expect(six.paid.map(({ points }) => points)).toEqual([1, 1, 2, 3, 3, 4, 4, 6, 6, 6])
    for (const { points, changes, hit } of six.paid) {
      expect(changes.every(({ slot }) => slot !== 2)).toBe(true)
      expect(changes.reduce((sum, change) => sum + change.points, 0)).toBe(points)
      expect(hit.items[1].item).toBe(armor)
      expect(hit.mRange).toEqual(six.baseline.mRange)
      expect(hit.hud![0]).toBeGreaterThan(six.baseline.hud![1])
    }
    expect(JSON.stringify(items)).toBe(ownedBefore)
    expect(six.baseline).toEqual(current.results[0])
  })

  it('uses exact same-target bounds for Truthseeker and withholds direct-Cue overflow', () => {
    const truthseeker = { ...card('melee', 'truthseeker', weapon.instanceId), enchantmentSlots: weapon.enchantmentSlots }
    const [items, input] = setup(truthseeker)
    const bounded = compared(items, { ...input, balance: 1 })
    const forward = compared(items, { ...input, balance: 1, scenario: { ...scenario, order: 'forward' } })
    const reverse = compared(items, { ...input, balance: 1, scenario: { ...scenario, order: 'reverse' } })
    const bounds = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)]
    expect(bounded.baseline.raw).toEqual(bounds(forward.baseline.raw[0], reverse.baseline.raw[0]))
    expect(bounded.paid).toHaveLength(2)
    for (const [i, row] of bounded.paid.entries()) {
      expect(row.hit.raw).toEqual(bounds(forward.paid[i]!.hit.raw[0], reverse.paid[i]!.hit.raw[0]))
    }
    expect(compareSharpnessPlan(items, { ...input, scenario: { ...scenario, current: undefined } })).toEqual({ status: 'held', reason: 'baseline' })
    const nearLimit = { ...scenario, current: 0, m: 2 ** 24 }
    const overflow = compared(items, { ...input, balance: 12, scenario: nearLimit })
    expect(overflow.paid).toHaveLength(14)
    expect(overflow).toMatchObject({ heldCount: 1, uncheckedCount: 0 })
    const withoutCue = compared(items, { ...input, balance: 12, scenario: { ...nearLimit, directCue: false } })
    expect(withoutCue.paid).toHaveLength(15)
    expect(withoutCue.paid.every(({ hit }) => hit.hud === undefined)).toBe(true)
  })

  it('does not authorize invalid, stale, duplicate or unconfirmed cards with a hypothetical upgrade', () => {
    const [items, input] = setup()
    const held = { status: 'held', reason: 'baseline' }
    expect(compareSharpnessPlan(items, { ...input, confirmedScenario: false })).toEqual(held)
    expect(compareSharpnessPlan(items, { ...input, armorConfirmations: new Map() })).toEqual(held)
    expect(compareSharpnessPlan([{ ...weapon, powerLevel: 119 }, armor], input)).toEqual(held)
    expect(compareSharpnessPlan([...items, { ...armor, instanceId: weapon.instanceId }], input)).toEqual(held)
    for (const blade of [{ ...weapon, gilded: true }, { ...weapon, researchEnchantmentIds: ['sharpness'] }]) {
      expect(compareSharpnessPlan(...setup(blade))).toEqual(held)
    }
    expect(compareSharpnessPlan(...setup(weapon, card('armor', 'battle-robe', armor.instanceId)))).toEqual(held)
    const unrelated = { ...card('melee', 'sword', weapon.instanceId), enchantmentSlots: weapon.enchantmentSlots }
    expect(compareSharpnessPlan(...setup(unrelated))).toEqual({ status: 'held', reason: 'scope' })
  })

  it('returns the valid current hit while paid plans wait for input or complete slots', () => {
    const [items, input] = setup()
    for (const balance of [undefined, NaN, Infinity, -0, -1, 1.5, 1001]) {
      expect(compared(items, { ...input, balance })).toMatchObject({ pending: 'budget', paid: [] })
    }
    expect(compared(items, { ...input, confirmedUpgrade: false })).toMatchObject({ pending: 'confirmation', paid: [] })
    const partial = { ...weapon, enchantmentSlots: [{ candidates: ['sharpness'] }] }
    expect(compared(...setup(partial))).toMatchObject({ baseline: { level: 0 }, pending: 'positions', paid: [] })
  })

  it('requires this exact surface, scope and ordered parent claims', () => {
    expect(hasSharpnessPlanGrant(support)).toBe(true)
    for (const manifest of [null, {}, { ...support, revision: 'other' }, { ...support, surface: '/optimize' },
      { ...support, equipmentIds: [...support.equipmentIds, 'sword'] }, { ...support, claims: support.claims.slice(1) }]) {
      expect(hasSharpnessPlanGrant(manifest)).toBe(false)
    }
  })
})
