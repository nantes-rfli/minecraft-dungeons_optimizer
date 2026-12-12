import { describe, expect, it, vi } from 'vitest'
import { ARROW_BUDGET_METRIC, ARROW_BUDGET_SCOPE, compareForPurpose, evaluateForPurpose } from '../src/core/purpose/arrowBudget'
import type { ArrowBudgetConditions } from '../src/core/purpose/arrowBudget'

vi.mock('../research/runtime/purpose-evaluation-support.json', () => ({
  default: {
    schemaVersion: 1,
    grants: ['hunter-s-armor', 'guard-s-armor'].map((armorId) => ({
      metricId: 'ordinary-arrow-budget',
      armorId,
      claimId: `test.${armorId}`,
      claimEvidence: 'test-fixture',
      nativeContractSha256: 'test-fixture',
      consumerRevision: 'ordinary-arrow-budget/v1',
      surface: '/purpose',
    })),
  },
}))

const conditions: ArrowBudgetConditions = {
  scope: ARROW_BUDGET_SCOPE,
  acceptedOrdinaryPickup: true,
  sameOwnerSlotAndDelegate: true,
  baseBeforeBonus: true,
  oneArrowPerShot: true,
  afterBaseBeforeBonus: 23,
  desiredShots: 28,
}

function evaluate(overrides: Partial<ArrowBudgetConditions> = {}, armorId = 'hunter-s-armor') {
  return evaluateForPurpose({
    metricId: ARROW_BUDGET_METRIC,
    candidate: { kind: 'catalog', armorId },
    conditions: { ...conditions, ...overrides },
  })
}

describe('fixed ordinary Arrow budget', () => {
  it('funds a fixed plan and identifies the contribution above the base store', () => {
    const evaluation = evaluate()
    expect(evaluation.result).toMatchObject({ state: 'known', value: 33, fundedShots: 28, additionalFundedShots: 5, missingArrows: 0 })
    expect(evaluation.claimEvidence).toEqual(['test-fixture'])
    expect(evaluation.dependencies).toContainEqual({
      id: 'afterBaseBeforeBonus', terminal: 'accepted-pickup-stock-after-base-refresh-before-bonus',
      role: 'user-assumption', unit: 'arrows', value: 23,
    })
  })

  it('returns a shortage when demand exceeds the bonus stock', () => {
    expect(evaluate({ desiredShots: 41 }).result)
      .toMatchObject({ state: 'known', value: 33, fundedShots: 33, additionalFundedShots: 10, missingArrows: 8 })
  })

  it('keeps zero stock, zero shots and a missing count distinct', () => {
    expect(evaluate({ afterBaseBeforeBonus: 0, desiredShots: 0 }).result)
      .toMatchObject({ state: 'known', value: 10, fundedShots: 0, additionalFundedShots: 0, missingArrows: 0 })
    expect(evaluate({ afterBaseBeforeBonus: undefined }).result)
      .toEqual({ state: 'unknown', reasons: ['missing-after-base-stock'] })
    expect(evaluate({ desiredShots: undefined }).result)
      .toEqual({ state: 'unknown', reasons: ['missing-shot-demand'] })
  })

  it('allows the maximum signed stock and rejects overflow, fractions and invalid demand', () => {
    expect(evaluate({ afterBaseBeforeBonus: 2147483637 }).result).toMatchObject({ state: 'known', value: 2147483647 })
    for (const value of [2147483638, 1.1, -1, Infinity]) {
      expect(evaluate({ afterBaseBeforeBonus: value }).result).toMatchObject({ state: 'unsupported' })
    }
    expect(evaluate({ desiredShots: Number.MAX_SAFE_INTEGER + 1 }).result).toMatchObject({ state: 'unsupported' })
  })

  it('propagates missing and excluded scope, runner bindings and stock writers', () => {
    expect(evaluate({ scope: undefined }).result).toMatchObject({ state: 'unknown' })
    expect(evaluate({ scope: { ...ARROW_BUDGET_SCOPE, gameVersion: '1.16.0.0' } }).result).toMatchObject({ state: 'unsupported' })
    expect(evaluate({ sameOwnerSlotAndDelegate: undefined }).result).toMatchObject({ state: 'unknown' })
    expect(evaluate({ baseBeforeBonus: false }).result).toMatchObject({ state: 'unsupported' })
    expect(evaluate({ oneArrowPerShot: false }).result).toMatchObject({ state: 'unsupported' })
  })

  it('keeps an unsupported armor and an absent purpose grant separate', () => {
    expect(evaluate({}, 'plate-armor').result).toEqual({ state: 'unsupported', reasons: ['armor-outside-purpose-scope'] })
    expect(evaluate({}, 'archer-s-armor').result).toEqual({ state: 'unknown', reasons: ['purpose-grant-unavailable'] })
  })

  it('declares equality only when each candidate is known on the same plan', () => {
    const supported = [
      { kind: 'catalog', armorId: 'hunter-s-armor' },
      { kind: 'catalog', armorId: 'guard-s-armor' },
    ] as const
    expect(compareForPurpose(supported, conditions).allEqual).toBe(true)
    expect(compareForPurpose([...supported, { kind: 'catalog', armorId: 'archer-s-armor' }], conditions).allEqual).toBe(false)
    expect(compareForPurpose(supported, { ...conditions, acceptedOrdinaryPickup: undefined }).allEqual).toBe(false)
  })
})
