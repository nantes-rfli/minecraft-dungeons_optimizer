import { afterEach, describe, expect, it, vi } from 'vitest'
import support from '../research/runtime/inventory-purpose-support.json'
import { evaluateInventoryPurpose, type InventoryCardCandidate } from '../src/core/purpose/inventoryPurpose'
import { INVENTORY_PURPOSE_EFFECTS } from '../src/core/purpose/inventoryPurposeSupport'
import type { WeaponCardDamage } from '../src/domain/equipmentCardEffects'

const supportPath = '../research/runtime/inventory-purpose-support.json'
const bundlePath = '../research/runtime/inventory-purpose-bundle.json'

function bow(instanceId: string, reading: WeaponCardDamage, equipmentId = 'bow'): InventoryCardCandidate {
  const owned = { instanceId, powerLevel: 200 }
  return { kind: 'owned', ...owned, category: 'ranged', equipmentId, enchantmentSlots: [],
    weaponDamageObservation: { equipmentId, reading, owned } }
}

const low = bow('left', { format: 'single', lower: 0 })
const high = bow('right', { format: 'single', lower: 20 })
const check = (inventory: readonly InventoryCardCandidate[], budget?: number) =>
  evaluateInventoryPurpose(inventory, 'weapon-damage', INVENTORY_PURPOSE_EFFECTS, undefined, budget, true)

afterEach(() => {
  vi.doUnmock(supportPath)
  vi.doUnmock(bundlePath)
  vi.resetModules()
})

describe('same-equipment owned card differences', () => {
  it('preserves every former result field, with its own comparison of zero', () => {
    const oldResult = evaluateInventoryPurpose([low, high], 'weapon-damage', INVENTORY_PURPOSE_EFFECTS)
    const { cardDifferences, ...actual } = check([low, high])
    expect(actual).toEqual(oldResult)
    expect(cardDifferences).toMatchObject({ count: 1, examples: [{ leftId: 'left', rightId: 'right', higher: 'right', difference: 20 }] })
    expect(check([high, low]).cardDifferences?.examples[0]?.higher).toBe('left')
    expect(check([low, high], 0)).toMatchObject({ totalPairs: 1, checkedPairs: 0, cardDifferences: { count: 0 } })
  })

  it('rejects duplicate IDs, stale observations, hidden axes and distinct equipment', () => {
    expect(check([low, high, { ...high }]).cardDifferences?.count).toBe(0)
    expect(check([low, { ...high, powerLevel: 201 }]).cardDifferences?.count).toBe(0)
    expect(check([low, bow('right', { format: 'single', lower: 20 }, 'shortbow')]).cardDifferences?.count).toBe(0)
    expect(check([low, { ...high, unrecordedEnchantments: true }]).cardDifferences?.count).toBe(0)
    const grants = INVENTORY_PURPOSE_EFFECTS.filter((id) => id !== 'power-arrow-damage-bonus')
    expect(evaluateInventoryPurpose([low, high], 'weapon-damage', grants, undefined, undefined, true).cardDifferences?.count).toBe(0)
  })

  it('does not hide a relevant legacy Enchant spelling or contradict seat rules', () => {
    const axe = (id: string, value: number): InventoryCardCandidate => ({
      ...bow(id, { format: 'single', lower: value }, 'double-axe'), category: 'melee',
    })
    const a = axe('axe-a', 23)
    const b = axe('axe-b', 30)
    expect(check([a, b]).cardDifferences?.count).toBe(1)
    expect(check([a, { ...b, enchantmentSlots: [{ candidates: ['Sharpness'] }] }]).cardDifferences?.count).toBe(0)
    expect(check([a, { ...b, gilded: { enchantmentId: 'Sharpness', tier: 2 } }]).cardDifferences?.count).toBe(0)
    const weakening = { enchantmentId: 'weakening', tier: 2 } as const
    expect(check([a, { ...b, enchantmentSlots: [{ candidates: ['weakening'], selected: weakening }], gilded: weakening }])
      .cardDifferences?.count).toBe(0)
    const pickaxe = (instanceId: string, lower: number) => ({
      ...bow(instanceId, { format: 'single', lower }, 'diamond-pickaxe'), category: 'melee' as const,
    })
    expect(check([pickaxe('x', 10), { ...pickaxe('y', 20), gilded: { enchantmentId: 'prospector', tier: 2 } }])
      .cardDifferences?.count).toBe(0)
  })

  it('uses strictly disjoint endpoints and preserves equality', () => {
    const first = bow('x', { format: 'range', lower: 10, upper: 40 })
    const second = (lower: number, upper: number) => bow('y', { format: 'range', lower, upper })
    expect(check([first, second(41, 50)]).cardDifferences?.examples[0]).toMatchObject({ higher: 'right', difference: 1 })
    expect(check([first, second(10, 40)]).cardDifferences?.examples[0]?.higher).toBeUndefined()
    expect(check([first, second(40, 53)]).cardDifferences?.count).toBe(0)
    expect(check([first, second(39, 53)]).cardDifferences?.count).toBe(0)
  })

  it('does not trust a stale caller grant after a relevant parent axis is withdrawn', async () => {
    vi.doMock(supportPath, () => ({ default: {
      ...support, effectIds: support.effectIds.filter((id) => id !== 'power-arrow-damage-bonus'),
    } }))
    vi.resetModules()
    const { evaluateInventoryPurpose: evaluateWithReducedParent } = await import('../src/core/purpose/inventoryPurpose')
    expect(evaluateWithReducedParent([low, high], 'weapon-damage', INVENTORY_PURPOSE_EFFECTS, undefined, undefined, true)
      .cardDifferences?.count).toBe(0)
  })

  it('rejects a dedicated grant without its atomic adoption and regression bundle', async () => {
    vi.doMock(bundlePath, async (importOriginal) => {
      const old = await importOriginal<{ default: { schemaVersion: number; bundle: unknown } }>()
      return { default: { schemaVersion: old.default.schemaVersion, bundle: old.default.bundle } }
    })
    vi.resetModules()
    const { requireInventoryPurposePromotion } = await import('../scripts/inventory-purpose-promotion')
    expect(() => requireInventoryPurposePromotion()).toThrow('require an atomic bundle')
  })

  it('removes the new results on grant withdrawal and preserves the original fields', async () => {
    const { cardDifference, ...parent } = support
    expect(cardDifference.revision).toBe('owned-card-difference-v1')
    vi.doMock(supportPath, () => ({ default: parent }))
    vi.resetModules()
    const { evaluateInventoryPurpose: withdrawn } = await import('../src/core/purpose/inventoryPurpose')
    const { cardDifferences, ...previous } = check([low, high])
    expect(cardDifferences?.count).toBe(1)
    expect(withdrawn([low, high], 'weapon-damage', INVENTORY_PURPOSE_EFFECTS, undefined, undefined, true)).toEqual(previous)
  })
})
