import support from '../../../research/runtime/purpose-evaluation-support.json' with { type: 'json' }
import {
  ARMOR_ARROW_PICKUP_IDS, ARMOR_ARROW_PICKUP_SCOPE, calculateArmorArrowPickupNative,
} from '../../domain/armorArrowPickup.ts'
import type { ArmorArrowPickupId } from '../../domain/armorArrowPickup.ts'
import type { BoundInput, PurposeEvaluation, PurposeScope } from './types.ts'

export const ARROW_BUDGET_METRIC = 'ordinary-arrow-budget' as const
export const ARROW_BUDGET_REVISION = 'ordinary-arrow-budget/v1'
export const ARROW_BUDGET_TERMINAL = 'ordinary-arrow-bonus-current-stock-store' as const
export const ARROW_BUDGET_SURFACE = '/purpose' as const
export const ARROW_BUDGET_CANDIDATES = ARMOR_ARROW_PICKUP_IDS
export const ARROW_BUDGET_SCOPE = {
  gameVersion: ARMOR_ARROW_PICKUP_SCOPE.gameVersion,
  build: ARMOR_ARROW_PICKUP_SCOPE.build,
  platform: ARMOR_ARROW_PICKUP_SCOPE.platform,
} as const

export interface ArrowBudgetGrant {
  readonly metricId: typeof ARROW_BUDGET_METRIC
  readonly armorId: ArmorArrowPickupId
  readonly claimId: string
  readonly claimEvidence: string
  readonly nativeContractSha256: string
  readonly consumerRevision: string
  readonly surface: typeof ARROW_BUDGET_SURFACE
}

export const ARROW_BUDGET_GRANTS = (support.grants as readonly ArrowBudgetGrant[])
  .filter((grant) => grant.metricId === ARROW_BUDGET_METRIC && grant.consumerRevision === ARROW_BUDGET_REVISION
    && grant.surface === ARROW_BUDGET_SURFACE)

export interface ArrowBudgetCandidate {
  readonly kind: 'catalog'
  readonly armorId: string
}

export interface ArrowBudgetConditions {
  readonly scope?: PurposeScope
  /** True binds one accepted physical pickup after the base write and refresh, on the authority path. */
  readonly acceptedOrdinaryPickup?: boolean
  /** True binds each candidate's owner to the same equipped ordinary Arrow in slot 1 and one live matching delegate. */
  readonly sameOwnerSlotAndDelegate?: boolean
  /** True excludes pickup history and other writers from the base write through the bonus store. */
  readonly baseBeforeBonus?: boolean
  readonly afterBaseBeforeBonus?: number
  /** True seeds the plan from the same owner, slot and Arrow at the bonus store, with one Arrow consumed per shot and no other stock or identity changes through the plan. */
  readonly oneArrowPerShot?: boolean
  readonly desiredShots?: number
}

interface ArrowBudgetDetail {
  readonly desiredShots: number
  readonly fundedShots: number
  readonly additionalFundedShots: number
  readonly missingArrows: number
}

export type ArrowBudgetEvaluation = PurposeEvaluation<typeof ARROW_BUDGET_METRIC, typeof ARROW_BUDGET_TERMINAL,
  ArrowBudgetCandidate, ArrowBudgetConditions, ArrowBudgetDetail>

function evaluateArrowBudget(
  candidate: ArrowBudgetCandidate,
  conditions: ArrowBudgetConditions,
  grants: readonly ArrowBudgetGrant[],
): ArrowBudgetEvaluation {
  const predicates = [
    ['acceptedOrdinaryPickup', 'accepted-source-0-pickup-after-base-refresh'],
    ['sameOwnerSlotAndDelegate', 'same-owner-equipped-ordinary-arrow-slot-1-single-live-delegate'],
    ['baseBeforeBonus', 'no-history-or-other-stock-write-before-bonus'],
    ['oneArrowPerShot', 'bonus-store-to-plan-end-same-slot-and-arrow-with-one-arrow-per-shot'],
  ] as const
  const dependencies: BoundInput[] = predicates.map(([id, terminal]) => ({
    id, terminal, unit: 'predicate', role: 'user-assumption', value: conditions[id],
  }))
  const { scope, afterBaseBeforeBonus, desiredShots } = conditions
  dependencies.push(
    { id: 'afterBaseBeforeBonus', terminal: 'accepted-pickup-stock-after-base-refresh-before-bonus', unit: 'arrows', role: 'user-assumption', value: afterBaseBeforeBonus },
    { id: 'desiredShots', terminal: 'fixed-plan-shot-demand', unit: 'shots', role: 'user-assumption', value: desiredShots },
  )
  const grant = grants.find((entry) => entry.armorId === candidate.armorId)
  const evaluation = {
    metricId: ARROW_BUDGET_METRIC,
    terminalId: ARROW_BUDGET_TERMINAL,
    unit: 'arrows',
    modelRevision: ARROW_BUDGET_REVISION,
    condition: { scope, candidate, direction: 'maximize', tactics: 'fixed', window: 'one-pickup-then-fixed-shot-budget', inputs: conditions },
    dependencies,
    assumptions: dependencies.filter((input) => input.value !== undefined).map((input) => input.id),
    claimEvidence: grant ? [grant.claimEvidence] : [],
  } as const

  if (!ARROW_BUDGET_CANDIDATES.some((id) => id === candidate.armorId)) {
    return { ...evaluation, result: { state: 'unsupported', reasons: ['armor-outside-purpose-scope'] } }
  }
  if (!grant) {
    return { ...evaluation, result: { state: 'unknown', reasons: ['purpose-grant-unavailable'] } }
  }
  if (scope && (scope.gameVersion !== ARROW_BUDGET_SCOPE.gameVersion || scope.build !== ARROW_BUDGET_SCOPE.build || scope.platform !== ARROW_BUDGET_SCOPE.platform)) {
    return { ...evaluation, result: { state: 'unsupported', reasons: ['outside-reviewed-build'] } }
  }
  const failed = predicates.filter(([id]) => conditions[id] === false).map(([id]) => id)
  if (failed.length > 0) {
    return { ...evaluation, result: { state: 'unsupported', reasons: failed } }
  }
  const missing: string[] = predicates.filter(([id]) => conditions[id] !== true).map(([id]) => id)
  if (!scope) missing.push('missing-reviewed-build')
  if (desiredShots === undefined) missing.push('missing-shot-demand')
  if (afterBaseBeforeBonus === undefined) missing.push('missing-after-base-stock')
  if (missing.length > 0 || !scope || afterBaseBeforeBonus === undefined || desiredShots === undefined) {
    return { ...evaluation, result: { state: 'unknown', reasons: missing } }
  }
  if (!Number.isSafeInteger(desiredShots) || desiredShots < 0) {
    return { ...evaluation, result: { state: 'unsupported', reasons: ['invalid-shot-demand'] } }
  }

  const native = calculateArmorArrowPickupNative({
    ...scope, armorId: candidate.armorId, context: ARMOR_ARROW_PICKUP_SCOPE.context, afterBaseBeforeBonus,
  })
  if (native.state !== 'known') {
    return { ...evaluation, result: { state: native.state, reasons: [native.reason] } }
  }
  const fundedShots = Math.min(desiredShots, native.arrows)
  return {
    ...evaluation,
    result: {
      state: 'known',
      value: native.arrows,
      desiredShots,
      fundedShots,
      additionalFundedShots: fundedShots - Math.min(desiredShots, afterBaseBeforeBonus),
      missingArrows: desiredShots - fundedShots,
      proof: {
        method: 'exact-integer',
        formula: 'funded = min(shared demand, verified stock at bonus store); extra = funded - min(shared demand, pre-bonus stock)',
        consumerRevision: grant.consumerRevision,
        claimId: grant.claimId,
        nativeContractSha256: grant.nativeContractSha256,
      },
    },
  }
}

export interface ArrowBudgetRequest {
  readonly metricId: typeof ARROW_BUDGET_METRIC
  readonly candidate: ArrowBudgetCandidate
  readonly conditions: ArrowBudgetConditions
}

export function evaluateForPurpose(request: ArrowBudgetRequest): ArrowBudgetEvaluation {
  return evaluateArrowBudget(request.candidate, request.conditions, ARROW_BUDGET_GRANTS)
}

export function compareForPurpose(candidates: readonly ArrowBudgetCandidate[], conditions: ArrowBudgetConditions) {
  const evaluations = candidates.map((candidate) => evaluateForPurpose({ metricId: ARROW_BUDGET_METRIC, candidate, conditions }))
  const results = evaluations.map(({ result }) => result)
  const reference = results[0]
  const allEqual = results.length > 1 && reference?.state === 'known'
    && results.every((result) => result.state === 'known' && result.value === reference.value)
  return { evaluations, allEqual }
}
