import { describe, expect, it } from 'vitest'
import { enchantItemConfirmation, searchEnchantComposition } from '../src/core/purpose/enchantComposition'
import { getEquipmentCatalogEntry } from '../src/data/equipmentCatalog'
import type { InventoryGridItem } from '../src/inventory/gridPresentation'
import { advanceNativeEnchant, aggregateNativeEnchantments, enumerateNativeEnchantments } from '../src/domain/enchantComposition'

describe('Native enchant records', () => {
  it('rewrites generated and permanent source in order, dropping rarity and retaining the raw gold source', () => {
    const input = {
      generated: [[3, 0, 3, 0], [8, 2, 0, 13]], permanent: [[4, 1, 3, 5, 2]],
      gilded: true, gold: [94, 3, 1, 7],
    }
    expect(enumerateNativeEnchantments(input)).toEqual({
      status: 'known', value: { rows: [[3, 0, 2, 0], [8, 2, 2, 13], [4, 1, 1, 5], [94, 3, 1, 7]] },
    })
    expect(enumerateNativeEnchantments({ ...input, gilded: false, gold: null })).toEqual({
      status: 'known', value: { rows: [[3, 0, 2, 0], [8, 2, 2, 13], [4, 1, 1, 5]] },
    })
    expect(enumerateNativeEnchantments({ ...input, gameVersion: '1.16' })).toMatchObject({ status: 'unsupported' })
    expect(enumerateNativeEnchantments({ ...input, gold: undefined })).toMatchObject({ status: 'unknown' })
    expect(enumerateNativeEnchantments({ ...input, gilded: null })).toMatchObject({ status: 'unknown' })
    expect(enumerateNativeEnchantments({ ...input, gold: [99, 3, 0, 0] })).toMatchObject({ status: 'unsupported' })
    expect(enumerateNativeEnchantments({ ...input, permanent: [[4, 1, 3, 5, 4]] })).toMatchObject({ status: 'unsupported' })
  })

  it('combines only same-instance stacking records and preserves arguments and callback order', () => {
    const existing = [[12, 2, 1, 2, false], [12, 3, 3, 8, false], [4, 1, 1, 8, true]]
    expect(aggregateNativeEnchantments({
      instance: 2, existing, incoming: [[4, 0, 1], [4, 2, 2], [12, 3, 2], [8, 1, 2], [8, 2, 3], [12, 1, 0]],
    })).toEqual({
      status: 'known', value: {
        objects: [[12, 6, 1, 2, false], [12, 3, 3, 8, false], [4, 1, 1, 8, true], [8, 1, 2, 2, false], [8, 2, 3, 2, false]],
        operations: ['ignore', 'blocked', 'release+reattach', 'new', 'new', 'release+reattach'],
        callbacks: [['release', 2, 12, 2], ['reattach', 2, 12, 5], ['release', 2, 12, 5], ['reattach', 2, 12, 6]],
      },
    })
    expect(existing[0]).toEqual([12, 2, 1, 2, false])
    expect(aggregateNativeEnchantments({ instance: 2, incoming: [[12, 1, 2]], existing, context: 'special' }))
      .toMatchObject({ status: 'unsupported' })
    expect(aggregateNativeEnchantments({ instance: 2, existing: [[12, 2, 1, 2, 0]], incoming: [] }))
      .toMatchObject({ status: 'unsupported' })
  })
})

describe('ordinary Next Tier transition', () => {
  const positions = [[3, 0, 0], [4, 1, 1], [1, 0, 0], [8, 2, 0], [3, 0, 0], [4, 0, 0], [8, 0, 0], [1, 0, 0], [4, 0, 0]]
  const input = { position: 3, balance: 9, spent: 4, gilded: 1, owner: true, positions }
  const unchanged = positions.map(([id, tier, invested]) => [id, tier, 2, invested])
  it('requires the marginal price, even when the stored investment is recalculated from the first tier', () => {
    expect(advanceNativeEnchant(input)).toEqual({
      status: 'known', value: { canEnchant: true, rows: unchanged.map((row, i) => i === 3 ? [8, 3, 2, 12] : row) },
    })
    expect(advanceNativeEnchant({ ...input, spent: 5 })).toEqual({
      status: 'known', value: { canEnchant: false, rows: unchanged },
    })
    expect(positions[3]).toEqual([8, 2, 0])
  })
  it('honors the occupied group and owner, and increments only the selected nonzero investment', () => {
    for (const overrides of [{ position: 0 }, { position: 9 }, { owner: false }]) {
      expect(advanceNativeEnchant({ ...input, ...overrides })).toEqual({
        status: 'known', value: { canEnchant: false, rows: unchanged },
      })
    }
    expect(advanceNativeEnchant({ ...input, position: 1 })).toEqual({
      status: 'known', value: { canEnchant: true, rows: unchanged.map((row, i) => i === 1 ? [4, 2, 2, 4] : row) },
    })
    expect(advanceNativeEnchant({ ...input, skipPointCheck: true })).toMatchObject({ status: 'unsupported' })
    expect(advanceNativeEnchant({ ...input, positions: Array(9) })).toMatchObject({ status: 'unknown' })
    expect(advanceNativeEnchant({ ...input, positions: positions.map((row, index) => index === 8 ? 'invalid' : row) }))
      .toMatchObject({ status: 'unsupported' })
  })
})

it('counts the same no-change loadout only once when two owned items already meet the target', () => {
  function item(category: InventoryGridItem['category'], catalogId: string,
    groups: readonly (readonly string[])[]): InventoryGridItem {
    return {
      category, catalogId, instanceId: catalogId, catalog: getEquipmentCatalogEntry(category, catalogId)!,
      powerLevel: 20, isFavorite: false, rarity: 'common', gilded: false, enchantments: [], researchEnchantmentIds: [],
      enchantmentSlots: groups.map((candidates, index) => ({
        candidates, selected: index === 0 ? { enchantmentId: 'prospector', tier: 1 } : undefined,
      })),
    }
  }
  const sword = item('melee', 'sword', [['prospector', 'sharpness', 'looting'], ['radiance', 'leeching', 'critical-hit'], ['committed', 'swirling', 'shockwave']])
  const armor = item('armor', 'hunter-s-armor', [['prospector', 'cool-down', 'burning'], ['deflect', 'fire-trail', 'chilling'], ['electrified', 'explorer', 'acrobat']])
  const bow = item('ranged', 'bow', [])
  const target = 'prospector'
  const confirmedItems = new Map([sword, armor].map((gear) => [gear.instanceId, enchantItemConfirmation(gear, target)]))
  const result = searchEnchantComposition([sword, bow, armor], { target, confirmed: true, confirmedItems, balance: 0, minimumLevel: 1 })
  expect(result).toMatchObject({ status: 'evaluated', legalCount: 1n, satisfyingPlans: 2, satisfyingLoadouts: 1n })
})
