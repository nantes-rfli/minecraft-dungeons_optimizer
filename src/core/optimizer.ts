import { fixedObservedMeleeComboEnchantments } from '../data/fixedObservedMeleeCombo'
import { isolatedChainsScenarioIssue } from './isolatedChainsReuse'
import { isObservedMeleeComboId } from '../data/observedMeleeCombo'
import { fixedRadianceInputIssue, hasObservedMeleeComboGrant, observedMeleeComboInputIssue, observedMeleeComboPreparationIssue, observedMeleeComboRollIssue, observedMeleeComboTargetIssue, observedMeleeComboUnsupportedReason } from './observedMeleeComboReuse'
import { fixedMeleeEnchantments } from '../data/fixedMeleeEnchantments'
import { builtinProcMeleeUnsupportedReason } from './builtinProcMeleeReuse'
import { artifactPowerIssue } from './artifactReadiness'
import { ExclusionLog, type InventoryReadiness, type ReadinessIssue } from './readiness'
import { assertSearchBudget } from './searchBudget'
import { evaluate, evaluateCandidate } from './evaluate'
import { hasValidEnchantmentStacking } from './enchantment'
import { enchantmentUnsupportedReason, enchantmentCombinationUnsupportedReason } from './damageEvents'
import { OptimizerInputError } from './errors'
import { armorCombinationUnsupportedReason } from './armor'
import { getArmorDefinition, isRuntimeArmorEnchantmentId, isRuntimeArmorId } from './catalog'
import type { SelectedArmorEnchantment } from './armor'
import type {
  Build,
  EnchantmentId,
  Evaluation,
  Inventory,
  OptimizationResult,
  OwnedArtifact,
  OwnedWeapon,
  RecommendationMinimums,
  RecommendationMinimumsResult,
  Scenario,
  SelectedEnchantment,
} from './types'
import { enchantmentInputIssue, inventoryItemInputIssues, missingLegacyObservedDamageInstanceIds, missingObservedDamageInstanceIds, validateInventory, validateScenario } from './validation'
import { rangedCombinationUnsupportedReason, rangedModeCandidates, rangedOptions, rangedWeaponIssues } from './ranged'
import { artifactEvidenceAllowed, blockedParameterEvidenceForBuild, evidencePolicy } from './evidenceStatus'
import { ENCHANTMENTS } from '../data/enchantments'
import { soulEnchantmentUnsupportedReason } from './soulLegality'
import { distinctRecommendations } from './distinctRecommendations'
import { plainMeleeUnsupportedReason } from './plainMeleeReuse'

function cartesianProduct<T>(groups: readonly (readonly T[])[]): T[][] {
  return groups.reduce<T[][]>(
    (products, group) => products.flatMap((product) => group.map((value) => [...product, value])),
    [[]],
  )
}

function combinations<T>(values: readonly T[], size: number): T[][] {
  if (size === 0) return [[]]
  if (values.length < size) return []
  const [head, ...tail] = values
  if (head === undefined) return []
  return [
    ...combinations(tail, size - 1).map((combination) => [head, ...combination]),
    ...combinations(tail, size),
  ]
}

function artifactLoadouts(artifacts: readonly OwnedArtifact[], includeUnequippedArtifacts = false): OwnedArtifact[][] {
  const max = Math.min(3, artifacts.length)
  // Keep historical full-size candidates first, including their stable tie order.
  return includeUnequippedArtifacts
    ? Array.from({ length: max + 1 }, (_, index) => combinations(artifacts, max - index)).flat()
    : combinations(artifacts, max)
}

function normalizedSlot(slot: { readonly candidates: readonly unknown[]; readonly selected?: { readonly enchantmentId: string; readonly tier: 1 | 2 | 3 } }): { candidates: { enchantmentId: string; tier: 1 | 2 | 3 }[]; selected?: { enchantmentId: string; tier: 1 | 2 | 3 } } {
  const candidates = slot.candidates.map((candidate) => typeof candidate === 'string' ? { enchantmentId: candidate, tier: 3 as const } : candidate as { enchantmentId: string; tier: 1 | 2 | 3 })
  const legacyLocked = (slot as { locked?: string }).locked
  const selected = slot.selected ?? (legacyLocked ? candidates.find((candidate) => candidate.enchantmentId === legacyLocked) : undefined)
  return { candidates, ...(selected ? { selected } : {}) }
}

function buildsForWeapon(weapon: OwnedWeapon, artifacts: readonly OwnedArtifact[], unsupportedChoices: ExclusionLog, includeUnequippedArtifacts = false): Build[] {
  const slotIssue = enchantmentInputIssue(weapon.instanceId, weapon.enchantmentSlots)
  if (slotIssue) {
    unsupportedChoices.record(weapon.instanceId, slotIssue)
    throw new OptimizerInputError('INVALID_WEAPON', slotIssue.message)
  }
  const fixedCombo = fixedObservedMeleeComboEnchantments(weapon.weaponId)[0]
  const choices = weapon.enchantmentSlots.map((slot) => {
    const normalized = normalizedSlot(slot)
    const options = normalized.selected ? [normalized.selected] : normalized.candidates
    return options.filter((option) => {
      if (option.enchantmentId === fixedCombo?.enchantmentId) return false
      const reason = soulEnchantmentUnsupportedReason(weapon.weaponId, option.enchantmentId) ?? (option.enchantmentId in ENCHANTMENTS
        ? enchantmentUnsupportedReason(weapon, option.enchantmentId as EnchantmentId)
        : `${option.enchantmentId}: Optimizerでは未対応です。`)
      if (!reason) return true
      if (normalized.selected) throw new OptimizerInputError('UNSUPPORTED_DAMAGE_EVENT', reason)
      unsupportedChoices.add(`${weapon.instanceId}: ${reason}`)
      return false
    })
  })
  if (weapon.gilded) {
    const reason = soulEnchantmentUnsupportedReason(weapon.weaponId, weapon.gilded.enchantmentId) ?? (weapon.gilded.enchantmentId in ENCHANTMENTS
      ? enchantmentUnsupportedReason(weapon, weapon.gilded.enchantmentId as EnchantmentId)
      : `${weapon.gilded.enchantmentId}: Optimizerでは未対応です。`)
    if (reason) throw new OptimizerInputError('UNSUPPORTED_DAMAGE_EVENT', reason)
  }
  if (choices.some((group) => group.length === 0)) {
    throw new OptimizerInputError('UNSUPPORTED_DAMAGE_EVENT', `武器${weapon.instanceId}に評価可能な候補のないスロットがあります。${[...unsupportedChoices].join(' ')}`)
  }
  const enchantmentChoices = cartesianProduct(choices)
  const artifactChoices = artifactLoadouts(artifacts, includeUnequippedArtifacts)
  return enchantmentChoices.flatMap((selected) => {
    const enchantments: SelectedEnchantment[] = [
      ...selected.map((choice) => ({
        enchantmentId: choice.enchantmentId as EnchantmentId,
        tier: choice.tier,
        source: 'slot' as const,
      })),
      ...(weapon.gilded ? [{
        enchantmentId: weapon.gilded.enchantmentId as EnchantmentId,
        tier: weapon.gilded.tier,
        source: 'gilded' as const,
      }] : []),
    ]
    enchantments.push(...fixedMeleeEnchantments(weapon.weaponId))
    const unsupported = enchantmentCombinationUnsupportedReason(enchantments)
    if (unsupported) {
      unsupportedChoices.add(`${weapon.instanceId}: ${unsupported}`)
      return []
    }
    if (!hasValidEnchantmentStacking(enchantments)) return []
    return artifactChoices.map((artifactItems) => ({
      weapon,
      enchantments,
      artifacts: artifactItems,
    }))
  })
}

interface ArmorOption {
  readonly armor: NonNullable<Inventory['armors']>[number]
  readonly armorEnchantments: readonly SelectedArmorEnchantment[]
}

function optionsForArmor(armor: ArmorOption['armor'], unsupportedChoices: ExclusionLog): ArmorOption[] {
  if (!isRuntimeArmorId(armor.armorId)) {
    unsupportedChoices.record(armor.instanceId, { kind: 'unsupported', message: `UNSUPPORTED_ARMOR_ID: ${armor.armorId}` })
    return []
  }
  if (armor.observedHealthBonus === undefined) {
    unsupportedChoices.record(armor.instanceId, { kind: 'input-required', message: 'MISSING_OBSERVED_ARMOR_HEALTH: カード表示の追加HPを入力してください。', target: 'equipment', fields: ['カード表示の追加HP（0以上の有限値）'] }, 'MISSING_OBSERVED_ARMOR_HEALTH')
  }
  const slotIssue = enchantmentInputIssue(armor.instanceId, armor.enchantmentSlots)
  if (slotIssue) unsupportedChoices.record(armor.instanceId, slotIssue)
  const groups = armor.enchantmentSlots.map((slot, index) => {
    const normalized = normalizedSlot(slot)
    if (normalized.selected && !isRuntimeArmorEnchantmentId(normalized.selected.enchantmentId)) {
      unsupportedChoices.record(armor.instanceId, { kind: 'unsupported', message: `UNSUPPORTED_ARMOR_ENCHANTMENT: selected slot ${index + 1} contains ${normalized.selected.enchantmentId}`, target: 'equipment' })
      return []
    }
    if (!normalized.selected) {
      const unsupported = normalized.candidates.find((candidate) => !isRuntimeArmorEnchantmentId(candidate.enchantmentId))
      if (unsupported) {
        unsupportedChoices.record(armor.instanceId, { kind: 'unsupported', message: `UNSUPPORTED_ARMOR_ENCHANT_ALTERNATIVE: slot ${index + 1} contains ${unsupported.enchantmentId}`, target: 'equipment' })
        return []
      }
    }
    return normalized.selected ? [normalized.selected] : normalized.candidates.filter((candidate) => isRuntimeArmorEnchantmentId(candidate.enchantmentId))
  })
  if (groups.some((group) => group.length === 0)) return []
  if (armor.gilded && !isRuntimeArmorEnchantmentId(armor.gilded.enchantmentId)) {
    unsupportedChoices.record(armor.instanceId, { kind: 'unsupported', message: `UNSUPPORTED_ARMOR_GILDED_ENCHANTMENT: ${armor.gilded.enchantmentId}` })
    return []
  }
  const definition = getArmorDefinition(armor.armorId)
  const unsupportedBuiltIn = definition.builtInEnchantments.find((item) => !isRuntimeArmorEnchantmentId(item.enchantmentId) || item.tier === undefined)
  if (unsupportedBuiltIn) {
    unsupportedChoices.record(armor.instanceId, { kind: 'unsupported', message: `UNSUPPORTED_ARMOR_BUILT_IN_ENCHANTMENT: ${unsupportedBuiltIn.enchantmentId}` })
    return []
  }
  const builtIns = definition.builtInEnchantments.map((item) => ({ enchantmentId: item.enchantmentId, tier: item.tier!, source: 'built-in' as const }))
  if (armor.observedHealthBonus === undefined || slotIssue) return []
  return cartesianProduct(groups).map((rolls) => ({
    armor,
    armorEnchantments: [
      ...rolls.map((roll) => ({ enchantmentId: roll.enchantmentId, tier: roll.tier, source: 'slot' as const })),
      ...(armor.gilded ? [{ enchantmentId: armor.gilded.enchantmentId, tier: armor.gilded.tier, source: 'gilded' as const }] : []),
      ...builtIns,
    ] as readonly SelectedArmorEnchantment[],
  }))
}

type ParetoCandidate = Pick<Evaluation, 'damage' | 'healing' | 'defense' | 'control' | 'objectiveScore'>

export function dominates(left: ParetoCandidate, right: ParetoCandidate): boolean {
  const atLeastAsGood =
    left.damage.aoeDps >= right.damage.aoeDps &&
    left.healing.totalPerSecond >= right.healing.totalPerSecond &&
    left.defense.effectiveHealth >= right.defense.effectiveHealth &&
    left.control.utility >= right.control.utility
  const strictlyBetter =
    left.damage.aoeDps > right.damage.aoeDps ||
    left.healing.totalPerSecond > right.healing.totalPerSecond ||
    left.defense.effectiveHealth > right.defense.effectiveHealth ||
    left.control.utility > right.control.utility
  return atLeastAsGood && strictlyBetter
}

export function calculateParetoFrontier<T extends ParetoCandidate>(evaluations: readonly T[]): T[] {
  // Enchantment permutations frequently have identical metrics. Compare one
  // representative per vector, retaining all ties for the final stable ranking.
  const keyFor = (candidate: T) => JSON.stringify([
    candidate.damage.aoeDps, candidate.healing.totalPerSecond,
    candidate.defense.effectiveHealth, candidate.control.utility,
  ])
  const unique = new Map<string, T>()
  for (const candidate of evaluations) unique.set(keyFor(candidate), candidate)
  let frontier: T[] = []
  for (const candidate of unique.values()) {
    if (frontier.some((other) => dominates(other, candidate))) continue
    frontier = frontier.filter((other) => !dominates(candidate, other))
    frontier.push(candidate)
  }
  const frontierKeys = new Set(frontier.map(keyFor))
  return evaluations
    .filter((candidate) => frontierKeys.has(keyFor(candidate)))
    .sort((left, right) => right.objectiveScore - left.objectiveScore)
    .slice(0, 10)
}

export function optimize(inventory: Inventory, scenario: Scenario, recommendationMinimums?: RecommendationMinimums): OptimizationResult {
  return optimizeInternal(inventory, scenario, { recommendationMinimums }).result
}

const MAX_DISPLAYED_ALTERNATIVES = 4

/** Best feasible build containing each inventory instance, before display limits. */
export function optimizeForEquipment(inventory: Inventory, scenario: Scenario, reference?: Build | {
  readonly builds?: readonly Build[]
  readonly collectOptions?: boolean
}): {
  readonly result: OptimizationResult
  readonly bestByInstance: ReadonlyMap<string, Evaluation>
  readonly referenceEvaluation?: Evaluation
  readonly referenceEvaluations?: readonly (Evaluation | undefined)[]
  readonly referenceOptions?: readonly Evaluation[]
} {
  const singleReference = reference !== undefined && 'weapon' in reference
  const { result, bestByInstance, referenceEvaluations, referenceOptions } = optimizeInternal(inventory, scenario, {
    includeEquipmentAssessment: true,
    referenceBuilds: singleReference ? [reference] : reference?.builds,
    collectReferenceOptions: !singleReference && reference?.collectOptions === true,
  })
  const referenceEvaluation = singleReference ? referenceEvaluations?.[0] : undefined
  return {
    result, bestByInstance,
    ...(referenceEvaluation ? { referenceEvaluation } : {}),
    ...(!singleReference && referenceEvaluations ? { referenceEvaluations } : {}),
    ...(referenceOptions ? { referenceOptions } : {}),
  }
}

type BuildRoll = { readonly enchantmentId: string; readonly tier: number; readonly source: string }

function sameRolls(left: readonly BuildRoll[] = [], right: readonly BuildRoll[] = []): boolean {
  return left.length === right.length && left.every(({ enchantmentId, tier, source }, index) => {
    const other = right[index]!
    return enchantmentId === other.enchantmentId && tier === other.tier && source === other.source
  })
}

function matchesReferenceBuild(build: Build, reference: Build): boolean {
  // Both builds come from the same inventory. Preserve the actual slot and
  // Artifact assignments while allowing the target condition's ranged tactics.
  return build.weapon.instanceId === reference.weapon.instanceId
    && build.armor?.instanceId === reference.armor?.instanceId
    && build.rangedWeapon?.instanceId === reference.rangedWeapon?.instanceId
    && build.artifacts.length === reference.artifacts.length
    && build.artifacts.every((item, index) => item.instanceId === reference.artifacts[index]?.instanceId)
    && sameRolls(build.enchantments, reference.enchantments)
    && sameRolls(build.armorEnchantments, reference.armorEnchantments)
    && sameRolls(build.rangedEnchantments, reference.rangedEnchantments)
}

function buildInstanceIds(build: Build): string[] {
  return [build.weapon.instanceId, ...(build.armor ? [build.armor.instanceId] : []),
    ...(build.rangedWeapon ? [build.rangedWeapon.instanceId] : []),
    ...build.artifacts.map((artifact) => artifact.instanceId)]
}

function recordEvaluationFailure(log: ExclusionLog, build: Build, error: unknown): void {
  if (error instanceof OptimizerInputError) {
    if (['UNSUPPORTED_POWER_LEVEL', 'UNSUPPORTED_ARTIFACT_POWER_RANGE'].includes(error.code)) return // identified by the same per-item runtime guards
    if (error.instanceIds) {
      for (const id of error.instanceIds) log.record(id, { kind: 'constrained', message: error.message })
      return
    }
  }
  for (const id of buildInstanceIds(build)) log.record(id, { kind: 'failed', message: error instanceof Error ? error.message : '評価処理が失敗しました。' })
}

/**
 * Runs the optimizer with participation metadata for callers that need to
 * distinguish evaluated inventory instances from candidates excluded before
 * numerical scoring. The metadata stays outside OptimizationResult so its
 * long-standing serialized shape remains stable.
 */
export function optimizeWithMetadata(
  inventory: Inventory,
  scenario: Scenario,
  equipmentInstanceId?: string,
): { readonly result: OptimizationResult; readonly evaluatedInstanceIds: readonly string[]; readonly equipmentEvaluation?: Evaluation } {
  if (equipmentInstanceId !== undefined && !equipmentInstanceId.trim()) {
    throw new OptimizerInputError('INVALID_INVENTORY', '個体別評価には装備の個体IDが必要です。')
  }
  const { result, evaluatedInstanceIds, bestByInstance } = optimizeInternal(inventory, scenario, {
    includeEvaluationMetadata: true,
    includeEquipmentAssessment: equipmentInstanceId === undefined ? false : new Set([equipmentInstanceId]),
  })
  const equipmentEvaluation = equipmentInstanceId === undefined ? undefined : bestByInstance.get(equipmentInstanceId)
  return { result, evaluatedInstanceIds, ...(equipmentEvaluation ? { equipmentEvaluation } : {}) }
}

function optimizeInternal(
  inventory: Inventory,
  scenario: Scenario,
  {
    includeEvaluationMetadata = false,
    includeEquipmentAssessment = false,
    unsupportedChoices = new ExclusionLog(),
    referenceBuilds,
    collectReferenceOptions = false,
    recommendationMinimums,
  }: {
    readonly includeEvaluationMetadata?: boolean
    readonly includeEquipmentAssessment?: boolean | ReadonlySet<string>
    readonly unsupportedChoices?: ExclusionLog
    readonly referenceBuilds?: readonly Build[]
    readonly collectReferenceOptions?: boolean
    readonly recommendationMinimums?: RecommendationMinimums
  } = {},
): {
  readonly result: OptimizationResult
  readonly evaluatedInstanceIds: readonly string[]
  readonly bestByInstance: ReadonlyMap<string, Evaluation>
  readonly referenceEvaluations?: readonly (Evaluation | undefined)[]
  readonly referenceOptions?: readonly Evaluation[]
} {
  validateInventory(inventory)
  validateScenario(scenario)
  const { singleTargetDps, effectiveHealth } = recommendationMinimums ?? {}
  if ([singleTargetDps, effectiveHealth].some((value) => value !== undefined && (!Number.isFinite(value) || value < 0))) {
    throw new OptimizerInputError('INVALID_SCENARIO', '推薦の下限には0以上の有限な数値を指定してください。')
  }
  assertSearchBudget(inventory, scenario)
  // The whole allocation list was validated and budgeted once above. Each
  // evaluation receives only its effective share, including the primary.
  const evaluationScenario = scenario.rangedTimeShareAlternatives !== undefined
    ? { ...scenario, rangedTimeShareAlternatives: undefined }
    : scenario

  const policy = evidencePolicy(scenario)
  const policyArtifacts = policy === 'include-estimated'
    ? inventory.artifacts
    : inventory.artifacts.filter((artifact) => {
      if (artifactEvidenceAllowed(artifact.artifactId, policy)) return true
      unsupportedChoices.record(artifact.instanceId, { kind: 'constrained', message: 'Estimated parameter / Unknown / Unclassifiedを使用するため「高確度のみ」では除外', target: 'scenario' })
      return false
    })
  const optionalArtifacts = scenario.includeUnequippedArtifacts === true
  // Only the opt-in search may omit an out-of-range item. Inventory is untouched;
  // unknown models and invalid parameters still propagate as errors.
  const runtimeArtifacts = optionalArtifacts ? policyArtifacts.filter((artifact) => {
    const issue = artifactPowerIssue(artifact)
    if (!issue) return true
    unsupportedChoices.record(artifact.instanceId, issue)
    return false
  }) : policyArtifacts
  const weaponBuilds = inventory.weapons.flatMap((weapon) => {
    const comboIssue = observedMeleeComboPreparationIssue(weapon) ?? isolatedChainsScenarioIssue(weapon, scenario)
    if (comboIssue) {
      unsupportedChoices.record(weapon.instanceId, comboIssue)
      return []
    }
    const weaponBuilds = buildsForWeapon(weapon, runtimeArtifacts, unsupportedChoices, optionalArtifacts)
    if (weaponBuilds.length === 0) {
      throw new OptimizerInputError(
        'INVALID_WEAPON',
        `武器${weapon.instanceId}はEnchantのstacking制約を満たす組み合わせがありません（未対応combinationも除外）。${[...unsupportedChoices].join(' ')}`,
      )
    }
    return weaponBuilds
  })
  if (weaponBuilds.length === 0) throw new OptimizerInputError('NO_SUPPORTED_MELEE_CANDIDATES', `No supported Melee candidates. ${[...unsupportedChoices].join(' ')}`)
  const registeredArmors = inventory.armors ?? []
  const armorOptions = registeredArmors.flatMap((armor) => optionsForArmor(armor, unsupportedChoices))
  if (registeredArmors.length > 0 && armorOptions.length === 0) {
    throw new OptimizerInputError('NO_SUPPORTED_ARMOR_CANDIDATES', `No supported Armor candidates. ${[...unsupportedChoices].join(' ')}`)
  }
  const armorBuilds = registeredArmors.length === 0
    ? weaponBuilds
    : weaponBuilds.flatMap((weaponBuild) => armorOptions.flatMap((option) => {
      const build: Build = { ...weaponBuild, armor: option.armor, armorEnchantments: option.armorEnchantments }
      const reason = armorCombinationUnsupportedReason(build, scenario)
      if (reason) {
        unsupportedChoices.candidate(option.armor.instanceId, reason.startsWith('MISSING_COWARDICE_FULL_HEALTH_SHARE:')
          ? { kind: 'input-required', message: reason, target: 'scenario', fields: ['Cowardice 満タンHP時間割合（0〜1）'] }
          : { kind: 'constrained', message: reason })
        return []
      }
      return [build]
    }))
  const builds = armorBuilds.filter((build) => {
    const reason = plainMeleeUnsupportedReason(build, scenario) ?? builtinProcMeleeUnsupportedReason(build, scenario) ?? observedMeleeComboUnsupportedReason(build, scenario)
    if (!reason) return true
    const targetConstraint = reason.startsWith('UNSUPPORTED_PLAIN_MELEE_TARGETS') || reason.startsWith('UNSUPPORTED_BUILTIN_MELEE_TARGETS') || reason.startsWith('UNSUPPORTED_COMBO_TARGETS')
    const interactionConstraint = reason.startsWith('UNSUPPORTED_PLAIN_MELEE_SPEED') || reason.startsWith('UNSUPPORTED_BUILTIN_MELEE_INTERACTION') || reason.startsWith('UNSUPPORTED_COMBO_INTERACTION')
    unsupportedChoices.candidate(build.weapon.instanceId, { kind: targetConstraint || interactionConstraint ? 'constrained' : 'unsupported', message: reason, ...(targetConstraint ? { target: 'scenario' as const } : {}) })
    return false
  })
  if (armorBuilds.length > 0 && builds.length === 0) {
    unsupportedChoices.finishStage(new Set())
    throw new OptimizerInputError('NO_SUPPORTED_MELEE_CANDIDATES', `No supported Melee candidates. ${[...unsupportedChoices].join(' ')}`)
  }
  unsupportedChoices.finishStage(new Set(builds.flatMap(buildInstanceIds)))
  if (registeredArmors.length > 0 && builds.length === 0) {
    throw new OptimizerInputError('NO_SUPPORTED_ARMOR_CANDIDATES', `No supported Armor candidates. ${[...unsupportedChoices].join(' ')}`)
  }
  const rangedWeapons = inventory.rangedWeapons ?? []
  const additionalAllocations = (rangedWeapons.length === 0 ? [] : scenario.rangedTimeShareAlternatives ?? []).map((rangedTimeShare) => ({
    ...evaluationScenario,
    rangedTimeShare,
  }))
  const rangedScenarios = scenario.rangedTimeShare === undefined && additionalAllocations.length > 0
    ? additionalAllocations
    : [evaluationScenario, ...additionalAllocations]
  const firstRangedScenario = rangedScenarios[0]!
  const rangedCandidates = rangedWeapons.flatMap((weapon) => {
    const modes = rangedModeCandidates(weapon)
    return modes.map((rangedWeapon) => ({ rangedWeapon, bothModes: modes.length > 1 }))
  })
  const buildsWithRanged = rangedCandidates.flatMap<Build>(({ rangedWeapon, bothModes }) => {
    const issues = rangedWeaponIssues(rangedWeapon, firstRangedScenario)
    if (issues.length > 0) {
      for (const issue of issues) unsupportedChoices.record(rangedWeapon.instanceId, bothModes
        ? { ...issue, message: `${rangedWeapon.observation!.mode}: ${issue.message}` }
        : issue)
      return []
    }
    const options = rangedOptions(rangedWeapon)
    if (options.length === 0) unsupportedChoices.record(rangedWeapon.instanceId, { kind: 'constrained', message: 'Ranged stackingを満たす候補がありません。' })
    return builds.flatMap((base) => options.flatMap((rangedEnchantments) => {
      const build = { ...base, rangedWeapon, rangedEnchantments }
      const reason = rangedCombinationUnsupportedReason(build, firstRangedScenario)
      if (reason) { unsupportedChoices.candidate(rangedWeapon.instanceId, { kind: 'constrained', message: reason, ...(firstRangedScenario.rangedTimeShare === undefined || firstRangedScenario.rangedTimeShare <= 0 || firstRangedScenario.rangedTimeShare >= 1 ? { target: 'scenario' as const } : {}) }); return [] }
      return [build]
    }))
  })
  // Keep existing ranged builds first so ties preserve their historical order.
  const includeBuildsWithoutRanged = rangedWeapons.length === 0 || scenario.includeBuildsWithoutRanged === true
  const rangedBuilds = includeBuildsWithoutRanged ? buildsWithRanged.concat(builds) : buildsWithRanged
  unsupportedChoices.finishStage(new Set(rangedBuilds.flatMap(buildInstanceIds)))
  if (rangedWeapons.length > 0 && rangedBuilds.length === 0) throw new OptimizerInputError('NO_SUPPORTED_RANGED_CANDIDATES', `No supported Ranged candidates. ${[...unsupportedChoices].join(' ')}`)
  const evidenceAllowedBuilds = rangedBuilds.filter((build) => {
    const blocked = blockedParameterEvidenceForBuild(build, policy)
    if (blocked.length === 0) return true
    for (const id of buildInstanceIds(build)) unsupportedChoices.candidate(id, { kind: 'constrained', message: `Evidence policyで構成を除外（${blocked.map((item) => `${item.mechanicId}/${item.parameterId}:${item.status}`).join('、')}）。入力ではEvidenceを昇格できません。`, target: 'scenario' })
    return false
  })
  unsupportedChoices.finishStage(new Set(evidenceAllowedBuilds.flatMap(buildInstanceIds)))
  // A new combo can introduce the observed scale only if it has a legal build.
  // Keep the legacy inventory-wide scale rule for existing melee inputs.
  if (evidenceAllowedBuilds.some(({ weapon }) => isObservedMeleeComboId(weapon.weaponId))) {
    const missingDamage = missingObservedDamageInstanceIds(evidenceAllowedBuilds.map(({ weapon }) => weapon))
    if (missingDamage.length > 0) {
      recordMissingDamageScale(unsupportedChoices, missingDamage)
      throw new OptimizerInputError('MIXED_DAMAGE_SCALE', '観測ダメージを使う場合は、比較するすべての武器に入力してください。')
    }
  }
  const evaluateAllocation = (build: Build, allocation: Scenario) => {
    try { return evaluateCandidate(build, allocation) }
    catch (error) {
      recordEvaluationFailure(unsupportedChoices, build, error)
      throw error
    }
  }
  const evaluations = additionalAllocations.length
    ? evidenceAllowedBuilds.flatMap((build) => build.rangedWeapon
      ? rangedScenarios.map((allocation) => evaluateAllocation(build, allocation))
      : [evaluateAllocation(build, evaluationScenario)])
    : evidenceAllowedBuilds.map((build) => evaluateAllocation(build, evaluationScenario))
  const evaluatedInstanceIds = includeEvaluationMetadata
    ? [...new Set(evaluations.flatMap((candidate) => buildInstanceIds(candidate.build)))]
    : []
  evaluations.sort((left, right) => right.objectiveScore - left.objectiveScore)

  const best = evaluations[0]
  if (!best) {
    throw new OptimizerInputError('NO_EVIDENCE_ALLOWED_CANDIDATES', `選択したEvidence policyで評価できる候補がありません。${[...unsupportedChoices].join(' ')}`)
  }

  // Deduplicate display candidates after exhaustive scoring, before output
  // limits. Preserve the best feasible slot allocation and the search count.
  const recommendations = distinctRecommendations(evaluations)

  // Cache only for this optimization call: no stale scenarios or global growth.
  const detailed = new Map<typeof best, Evaluation>()
  const allocationByShare = new Map(rangedScenarios.map((allocation) => [allocation.rangedTimeShare, allocation]))
  const withDetails = (candidate: typeof best): Evaluation => {
    const existing = detailed.get(candidate)
    if (existing) return existing
    let result: Evaluation
    const allocation = candidate.damage.ranged ? allocationByShare.get(candidate.damage.ranged.timeShare)! : evaluationScenario
    try { result = evaluate(candidate.build, allocation) }
    catch (error) {
      recordEvaluationFailure(unsupportedChoices, candidate.build, error)
      throw error
    }
    detailed.set(candidate, result)
    return result
  }
  const referenceEvaluations = referenceBuilds?.map((reference) => {
    const candidate = evaluations.find(({ build }) => matchesReferenceBuild(build, reference))
    return candidate && withDetails(candidate)
  })
  const referenceOptions: typeof evaluations = []
  if (collectReferenceOptions) {
    // The ordinary display can combine slot permutations with equal metrics.
    // Fixing a reference preserves the actual slot assignments.
    for (const candidate of evaluations) {
      if (referenceOptions.some(({ build }) => matchesReferenceBuild(build, candidate.build))) continue
      referenceOptions.push(candidate)
      if (referenceOptions.length === MAX_DISPLAYED_ALTERNATIVES + 1) break
    }
  }
  let minimumsResult: RecommendationMinimumsResult | undefined
  if (recommendationMinimums && (singleTargetDps !== undefined || effectiveHealth !== undefined)) {
    const candidate = evaluations.find(({ damage, defense }) =>
      (singleTargetDps === undefined || (Number.isFinite(damage.singleTargetDps) && damage.singleTargetDps >= singleTargetDps))
      && (effectiveHealth === undefined || (Number.isFinite(defense.effectiveHealth) && defense.effectiveHealth >= effectiveHealth)))
    minimumsResult = {
      requested: recommendationMinimums,
      match: !candidate ? { status: 'none' }
        : candidate === best ? { status: 'overall-best' }
          : { status: 'alternative', best: withDetails(candidate) },
    }
  }
  return {
    evaluatedInstanceIds,
    ...(referenceEvaluations ? { referenceEvaluations } : {}),
    ...(collectReferenceOptions ? { referenceOptions: referenceOptions.map(withDetails) } : {}),
    bestByInstance: (() => {
      const winners = new Map<string, Evaluation>()
      if (!includeEquipmentAssessment) return winners
      for (const candidate of evaluations) {
        for (const id of buildInstanceIds(candidate.build)) {
          if (includeEquipmentAssessment !== true && !includeEquipmentAssessment.has(id)) continue
          if (!winners.has(id)) winners.set(id, withDetails(candidate))
        }
      }
      return winners
    })(),
    result: {
      unsupportedChoices: [...unsupportedChoices],
      best: withDetails(best),
      alternatives: recommendations.slice(1, MAX_DISPLAYED_ALTERNATIVES + 1).map(withDetails),
      paretoFrontier: calculateParetoFrontier(recommendations).map(withDetails),
      evaluatedBuildCount: evaluations.length,
      searchMode: 'exhaustive',
      ...(minimumsResult ? { recommendationMinimums: minimumsResult } : {}),
    },
  }
}

function recordMissingDamageScale(log: ExclusionLog, missing: readonly string[]): void {
  for (const instanceId of missing) log.record(instanceId, { kind: 'input-required', message: '観測ダメージを使う場合は比較するすべての近接武器に入力してください。', target: 'equipment', fields: ['表示ダメージ（正の有限値）'] })
}

/** Diagnose legal builds under the current inventory and search condition. */
export function inspectInventoryReadiness(inventory: Inventory, scenario: Scenario): InventoryReadiness {
  const comboTargets = new Map(inventory.weapons.flatMap((weapon) => {
    const targetIssue = hasObservedMeleeComboGrant(weapon.weaponId) && Number.isFinite(scenario.averageTargetsInReach)
      && scenario.averageTargetsInReach >= 1 && observedMeleeComboTargetIssue(weapon, scenario)
    return targetIssue ? [[weapon.instanceId, { targetIssue, rollIssue: observedMeleeComboRollIssue(weapon), observationMessages: [
      observedMeleeComboInputIssue(weapon)?.message, fixedRadianceInputIssue(weapon)?.message,
    ] }] as const] : []
  }))
  // Keep the diagnostic scoped to readiness, including messages aggregated
  // by errors in later stages of the search.
  const log = new ExclusionLog((instanceId, issue) => {
    const target = comboTargets.get(instanceId)
    return !target || (!target.observationMessages.includes(issue.message) && !issue.message.startsWith('UNSUPPORTED_COMBO_TARGETS:'))
  })
  for (const [id, { targetIssue, rollIssue }] of comboTargets) {
    log.record(id, targetIssue)
    if (rollIssue) log.record(id, rollIssue)
  }
  const instances = [...inventory.weapons, ...(inventory.armors ?? []), ...(inventory.rangedWeapons ?? []), ...inventory.artifacts, ...(inventory.catalogItems ?? [])]
  let evaluated = new Set<string>()
  let errorMessage: string | undefined
  let globalIssue: ReadinessIssue = { kind: 'constrained', message: 'この条件と所持装備では評価可能な構成がありません。他の装備の不足入力・制約も確認してください。' }
  try {
    assertSearchBudget(inventory, scenario)
    for (const [id, issues] of inventoryItemInputIssues(inventory)) for (const issue of issues) log.record(id, issue)
    for (const artifact of inventory.artifacts) {
      const issue = artifactPowerIssue(artifact, true)
      if (issue) log.record(artifact.instanceId, issue)
    }
    // Independent preparation runs even if another category will block the full search.
    // Keep only fatal per-item preparation blockers; unsupported alternatives are not item exclusions.
    for (const weapon of inventory.weapons) {
      const comboIssue = observedMeleeComboPreparationIssue(weapon) ?? isolatedChainsScenarioIssue(weapon, scenario)
      if (comboIssue) {
        log.record(weapon.instanceId, comboIssue)
        continue
      }
      const probe = new ExclusionLog()
      try {
        if (buildsForWeapon(weapon, [], probe).length > 0) continue
        log.record(weapon.instanceId, { kind: 'constrained', message: 'Enchantのstacking・組み合わせ制約を満たす候補がありません。' })
      } catch (error) {
        if (probe.issues.get(weapon.instanceId)?.some((issue) => issue.kind === 'input-required')) {
          for (const issue of probe.issues.get(weapon.instanceId)!) log.record(weapon.instanceId, issue)
          continue
        }
        log.record(weapon.instanceId, { kind: error instanceof OptimizerInputError && error.code === 'UNSUPPORTED_DAMAGE_EVENT' ? 'unsupported' : 'failed', message: error instanceof Error ? error.message : '武器の候補生成に失敗しました。' })
      }
      for (const issue of probe.issues.get(weapon.instanceId) ?? []) log.record(weapon.instanceId, issue)
    }
    for (const armor of inventory.armors ?? []) {
      const probe = new ExclusionLog()
      if (optionsForArmor(armor, probe).length === 0) for (const issue of probe.issues.get(armor.instanceId) ?? []) log.record(armor.instanceId, issue)
    }
    for (const weapon of inventory.rangedWeapons ?? []) for (const issue of rangedWeaponIssues(weapon, scenario)) log.record(weapon.instanceId, issue)
    // This is the same mixed-scale requirement used by validateInventory.
    recordMissingDamageScale(log, missingLegacyObservedDamageInstanceIds(inventory))
    const execution = optimizeInternal(inventory, scenario, { includeEvaluationMetadata: true, unsupportedChoices: log })
    evaluated = new Set(execution.evaluatedInstanceIds)
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : '評価処理が失敗しました。'
    globalIssue = { kind: 'constrained', message: `所持装備全体の探索が完了していないため、この個体の評価は未確認です。${errorMessage}` }
  }
  for (const item of inventory.catalogItems ?? []) log.record(item.instanceId, { kind: 'unsupported', message: 'この装備・固有効果は現在の計算対象外です。観測値の入力だけでは解決しません。' })
  return { equipment: instances.map(({ instanceId }) => {
    if (evaluated.has(instanceId)) return { instanceId, status: 'evaluated' as const, issues: [] }
    const issues = log.issues.get(instanceId) ?? [globalIssue]
    // An unsupported intrinsic/Gilded cannot be repaired by filling observations.
    const status = issues.some((issue) => issue.kind === 'failed') ? 'failed'
      : issues.some((issue) => issue.kind === 'unsupported') ? 'unsupported'
      : !comboTargets.has(instanceId) && issues.some((issue) => issue.kind === 'input-required') ? 'input-required' : 'constrained'
    return { instanceId, status, issues }
  }), ...(errorMessage ? { error: errorMessage } : {}) }
}
