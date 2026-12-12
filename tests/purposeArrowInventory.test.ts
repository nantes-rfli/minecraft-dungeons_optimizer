import { describe, expect, it } from 'vitest'
import { ARROW_BUDGET_SCOPE } from '../src/core/purpose/arrowBudget'
import { compareArrowInventory, type ArrowInventoryCandidate, type ArrowInventoryConditions } from '../src/core/purpose/arrowInventory'

const owned: ArrowInventoryCandidate = {
  kind: 'owned', armorId: 'hunter-s-armor', instanceId: 'hunter-saved',
  powerLevel: 112, enchantmentSlots: [], isFavorite: true, hasRecordedGilded: false, researchEnchantmentIds: [],
}
const trial: ArrowInventoryCandidate = { kind: 'trial', armorId: 'guard-s-armor' }
const conditions: ArrowInventoryConditions = {
  scope: ARROW_BUDGET_SCOPE, acceptedOrdinaryPickup: true, sameOwnerSlotAndDelegate: true,
  baseBeforeBonus: true, oneArrowPerShot: true, afterBaseBeforeBonus: 14, minimumShots: 12, maximumShots: 29,
}

describe('owned Arrow budget over a shared demand set', () => {
  it('keeps the exact endpoint ranges and proves same-stock equality over the shared variable', () => {
    const comparison = compareArrowInventory([owned, trial], conditions)
    expect(comparison.allEqual).toBe(true)
    expect(comparison.evaluations[0]?.condition.candidate).toBe(owned)
    expect(comparison.evaluations[0]?.result).toMatchObject({
      state: 'evaluated', bonusStock: 24, funded: { state: 'bounded', lower: 12, upper: 24 },
      extra: { lower: 0, upper: 10 }, shortfall: { lower: 0, upper: 5 }, fulfillment: 'some',
      keepExample: { demand: 29, additionalShots: 10 },
    })
    expect(comparison.evaluations[1]?.result).not.toHaveProperty('keepExample')
  })

  it('distinguishes full fulfillment, no fulfillment and a zero-demand set', () => {
    const result = (minimumShots: number, maximumShots: number) =>
      compareArrowInventory([owned], { ...conditions, minimumShots, maximumShots }).evaluations[0]?.result
    expect(result(2, 24)).toMatchObject({ state: 'evaluated', fulfillment: 'all' })
    expect(result(25, Number.MAX_SAFE_INTEGER)).toMatchObject({
      state: 'evaluated', fulfillment: 'none',
      funded: { state: 'known', value: 24 }, shortfall: { lower: 1, upper: Number.MAX_SAFE_INTEGER - 24 },
    })
    expect(result(0, 0)).toMatchObject({ state: 'evaluated', fulfillment: 'all', funded: { state: 'known', value: 0 } })
    expect(result(0, 0)).not.toHaveProperty('keepExample')
  })

  it('retains missing, reversed, and unsupported comparisons', () => {
    const compare = (overrides: Partial<ArrowInventoryConditions>) =>
      compareArrowInventory([owned, trial], { ...conditions, ...overrides })
    for (const overrides of [{ maximumShots: undefined }, { sameOwnerSlotAndDelegate: undefined }]) {
      const result = compare(overrides)
      expect(result.allEqual).toBe(false)
      expect(result.evaluations[0]?.result).toMatchObject({ state: 'unknown' })
    }
    expect(compare({ minimumShots: 30 }).evaluations[0]?.result).toMatchObject({ state: 'unsupported' })
    const mixed = compareArrowInventory([owned, { ...trial, armorId: 'plate-armor' }], conditions)
    expect(mixed.allEqual).toBe(false)
    expect(mixed.evaluations[0]?.result).toMatchObject({ state: 'evaluated' })
    expect(mixed.evaluations[1]?.result).toMatchObject({ state: 'unsupported' })
  })
})
