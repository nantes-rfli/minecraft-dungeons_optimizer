import support from '../../../research/runtime/arrow-inventory-purpose-support.json' with { type: 'json' }
import { evaluateForPurpose, ARROW_BUDGET_METRIC, type ArrowBudgetConditions } from './arrowBudget.ts'
import type { ArmorArrowPickupId } from '../../domain/armorArrowPickup.ts'
import type { BoundInput, ConditionRef, MetricResult, ProofRef } from './types.ts'
import type { GildedEnchantment, OwnedEnchantmentSlot } from '../types'

export const ARROW_INVENTORY_METRIC = 'ordinary-arrow-inventory-plan'
export const ARROW_INVENTORY_REVISION = 'ordinary-arrow-inventory-plan/v1'
export const ARROW_INVENTORY_SURFACE = '/purpose/armor'
export const ARROW_INVENTORY_FIXED_REVISION = 'ordinary-arrow-budget/v1'

export interface ArrowInventoryGrant {
  readonly metricId: typeof ARROW_INVENTORY_METRIC
  readonly armorId: ArmorArrowPickupId
  readonly claimId: string
  readonly claimEvidence: string
  readonly nativeContractSha256: string
  readonly consumerRevision: string
  readonly surface: typeof ARROW_INVENTORY_SURFACE
}

export const ARROW_INVENTORY_GRANTS = (support.grants as readonly ArrowInventoryGrant[])
  .filter((grant) => grant.metricId === ARROW_INVENTORY_METRIC && grant.consumerRevision === ARROW_INVENTORY_REVISION
    && grant.surface === ARROW_INVENTORY_SURFACE)

export type ArrowInventoryCandidate = { readonly kind: 'trial'; readonly armorId: string }
  | {
    readonly kind: 'owned'
    readonly armorId: string
    readonly instanceId: string
    readonly powerLevel: number
    readonly enchantmentSlots: readonly OwnedEnchantmentSlot<string>[]
    readonly gilded?: GildedEnchantment
    readonly hasRecordedGilded: boolean
    readonly researchEnchantmentIds: readonly string[]
    readonly isFavorite: boolean
  }

export interface ArrowInventoryConditions extends Omit<ArrowBudgetConditions, 'desiredShots'> {
  readonly minimumShots?: number
  readonly maximumShots?: number
}

type Interval = { readonly lower: number; readonly upper: number }
type ArrowRangeResult = {
  readonly state: 'evaluated'
  readonly bonusStock: number
  readonly funded: Extract<MetricResult, { state: 'known' | 'bounded' }>
  readonly extra: Interval
  readonly shortfall: Interval
  readonly fulfillment: 'all' | 'some' | 'none'
  readonly keepExample?: { readonly demand: number; readonly additionalShots: number }
} | { readonly state: 'unknown' | 'unsupported'; readonly reasons: readonly string[] }

interface ArrowInventoryEvaluation {
  readonly metricId: typeof ARROW_INVENTORY_METRIC
  readonly terminalId: 'planned-ordinary-arrow-funded-shots'
  readonly unit: 'shots'
  readonly modelRevision: typeof ARROW_INVENTORY_REVISION
  readonly condition: ConditionRef<ArrowInventoryCandidate, ArrowInventoryConditions>
  readonly dependencies: readonly BoundInput[]
  readonly assumptions: readonly string[]
  readonly claimEvidence: readonly string[]
  readonly result: ArrowRangeResult
}

function evaluateForInventory(candidate: ArrowInventoryCandidate, conditions: ArrowInventoryConditions): ArrowInventoryEvaluation {
  const { minimumShots, maximumShots } = conditions
  const grant = ARROW_INVENTORY_GRANTS.find((item) => item.armorId === candidate.armorId)
  const evaluateAt = (desiredShots: number | undefined) => evaluateForPurpose({
    metricId: ARROW_BUDGET_METRIC, candidate: { kind: 'catalog', armorId: candidate.armorId },
    conditions: { ...conditions, desiredShots },
  })
  const first = evaluateAt(minimumShots)
  const dependencies: BoundInput[] = [
    ...first.dependencies.filter(({ id }) => id !== 'desiredShots'),
    { id: 'minimumShots', terminal: 'joint-integer-shot-demand-lower', unit: 'shots', role: 'user-assumption', value: minimumShots },
    { id: 'maximumShots', terminal: 'joint-integer-shot-demand-upper', unit: 'shots', role: 'user-assumption', value: maximumShots },
  ]
  const evaluation = {
    metricId: ARROW_INVENTORY_METRIC,
    terminalId: 'planned-ordinary-arrow-funded-shots',
    unit: 'shots',
    modelRevision: ARROW_INVENTORY_REVISION,
    condition: {
      scope: conditions.scope, candidate, direction: 'maximize', tactics: 'fixed',
      window: 'one-pickup-with-shared-closed-integer-shot-demand', inputs: conditions,
    },
    dependencies,
    assumptions: dependencies.filter((input) => input.value !== undefined).map((input) => input.id),
    claimEvidence: grant ? [grant.claimEvidence] : [],
  } as const
  if (first.result.state === 'unsupported') return { ...evaluation, result: first.result }
  if (!grant) return { ...evaluation, result: { state: 'unknown', reasons: ['inventory-purpose-grant-unavailable'] } }
  if (minimumShots === undefined || maximumShots === undefined) {
    return { ...evaluation, result: { state: 'unknown', reasons: ['missing-shared-demand-bound'] } }
  }
  if (!Number.isSafeInteger(minimumShots) || !Number.isSafeInteger(maximumShots) || minimumShots < 0 || maximumShots < minimumShots) {
    return { ...evaluation, result: { state: 'unsupported', reasons: ['invalid-shared-demand-set'] } }
  }
  const lower = first.result
  const upper = evaluateAt(maximumShots).result
  if (lower.state === 'unknown' || lower.state === 'unsupported') return { ...evaluation, result: lower }
  if (upper.state === 'unknown' || upper.state === 'unsupported') return { ...evaluation, result: upper }
  if (lower.state !== 'known' || upper.state !== 'known') {
    return { ...evaluation, result: { state: 'unknown', reasons: ['unproved-fixed-endpoint'] } }
  }
  if (lower.proof.consumerRevision !== ARROW_INVENTORY_FIXED_REVISION || upper.proof.consumerRevision !== ARROW_INVENTORY_FIXED_REVISION
    || lower.value !== upper.value || lower.proof.claimId !== grant.claimId || upper.proof.claimId !== grant.claimId
    || lower.proof.nativeContractSha256 !== grant.nativeContractSha256 || upper.proof.nativeContractSha256 !== grant.nativeContractSha256) {
    return { ...evaluation, result: { state: 'unknown', reasons: ['incompatible-fixed-proof'] } }
  }

  const proof: ProofRef = {
    method: 'exact-integer',
    formula: 'For each shared integer demand d, funded = min(d, stock). Funded, extra = clamp(d - base, 0, stock - base), and shortfall = max(d - stock, 0) are nondecreasing in d.',
    consumerRevision: grant.consumerRevision,
    claimId: grant.claimId,
    nativeContractSha256: grant.nativeContractSha256,
  }
  return {
    ...evaluation,
    result: {
      state: 'evaluated',
      bonusStock: lower.value,
      funded: lower.fundedShots === upper.fundedShots
        ? { state: 'known', value: lower.fundedShots, proof }
        : { state: 'bounded', lower: lower.fundedShots, upper: upper.fundedShots, proof },
      extra: { lower: lower.additionalFundedShots, upper: upper.additionalFundedShots },
      shortfall: { lower: lower.missingArrows, upper: upper.missingArrows },
      fulfillment: upper.missingArrows === 0 ? 'all' : lower.missingArrows > 0 ? 'none' : 'some',
      ...(candidate.kind === 'owned' && upper.additionalFundedShots > 0 ? {
        keepExample: { demand: maximumShots, additionalShots: upper.additionalFundedShots },
      } : {}),
    },
  }
}

export function compareArrowInventory(candidates: readonly ArrowInventoryCandidate[], shared: ArrowInventoryConditions) {
  const evaluations = candidates.map((candidate) => evaluateForInventory(candidate, shared))
  const reference = evaluations[0]?.result
  // The same stock feeds the same min(demand, stock) at each jointly feasible demand.
  const allEqual = evaluations.length > 1 && reference?.state === 'evaluated'
    && evaluations.every(({ result }) => result.state === 'evaluated' && result.bonusStock === reference.bonusStock)
  return { evaluations, allEqual }
}
