import { isObservedMeleeComboId, OBSERVED_MELEE_COMBO_LIMITATION } from '../data/observedMeleeCombo'
import { isBuiltinProcMeleeId } from '../data/builtinProcMelee'
import { BUILTIN_PROC_MELEE_LIMITATION } from './builtinProcMeleeReuse'
import { calculateControl, describeControl } from './control'
import { describeChargeConsume } from './chargeConsumeReasons'
import { describeDotOrExplosion } from './dotDamageReasons'
import { calculateArtifactEffects } from './artifact'
import { deriveArtifactControlState } from './artifactControl'
import { getArtifactDefinition, getEnchantmentDefinition, getWeaponDefinition } from './catalog'
import { summarizeConfidence } from './confidence'
import { resolveOffensiveSteadyState } from './offensiveSteadyState'
import { calculateDefense } from './defense'
import { hasEnchantment } from './enchantment'
import { calculateHealing } from './healing'
import { observedFixedRadianceHeal } from './observedMeleeCombo'
import { derivePotionState } from './potion'
import type {
  Build,
  ArtifactId,
  EffectContribution,
  EnchantmentId,
  Evaluation,
  ObjectiveUtilities,
  Scenario,
} from './types'
import { validateBuild, validateScenario } from './validation'
import { resolveBuildHealth } from './armor'
import { ARMORS, ARMOR_ENCHANTMENTS } from '../data/armors'
import type { ArmorEnchantmentId, ArmorId } from './armor'
import { RANGED_ENCHANTMENTS, RANGED_WEAPONS } from '../data/ranged'
import { FIXED_RAPID_FIRE, isFixedRapidFireWeapon } from './fixedRapidFireReuse'
import { isPlainMeleeId } from '../data/plainMelee'
import { PLAIN_MELEE_LIMITATION } from './plainMeleeReuse'

interface EvaluationCore {
  readonly temporalState: Evaluation['temporalState']
  readonly soulState: Evaluation['soulState']
  readonly damage: Evaluation['damage']
  readonly combatState: Evaluation['combatState']
  readonly potionState: Evaluation['potionState']
  readonly healing: Evaluation['healing']
  readonly defense: Evaluation['defense']
  readonly control: Evaluation['control']
  readonly artifactEffects: Evaluation['artifactEffects']
  readonly armorState?: Evaluation['armorState']
  readonly utilities: ObjectiveUtilities
  readonly objectiveScore: number
}

export function saturatingUtility(value: number, target: number): number {
  if (value <= 0 || target <= 0) return 0
  return 1 - Math.exp(-value / target)
}

function calculateCore(build: Build, scenario: Scenario): EvaluationCore {
  const resolvedMaxHealth = resolveBuildHealth(build, scenario).finalMaxHealth
  const artifactEffects = calculateArtifactEffects(build.artifacts, scenario, build)
  const { damage, combatState, temporalState, soulState, armorState } = resolveOffensiveSteadyState(build, scenario, artifactEffects)
  const potionState = derivePotionState(build.enchantments, combatState, scenario, resolvedMaxHealth)
  const healing = calculateHealing(build.enchantments, damage, combatState, scenario, potionState, soulState, resolvedMaxHealth, armorState?.lifeStealFraction ?? 0, build.armorEnchantments, temporalState.artifactActivation, observedFixedRadianceHeal(build.weapon))
  const defense = calculateDefense(build.enchantments, artifactEffects, combatState, scenario, armorState, potionState, resolvedMaxHealth)
  const artifactControl = deriveArtifactControlState(build.artifacts, scenario, build)
  const control = calculateControl(build, scenario, temporalState.attackSpeedMultiplier, damage.hitsPerSecond, artifactControl)
  const damageTarget =
    scenario.averageEnemyHealth * Math.max(0.1, scenario.enemySupplyPerSecond)
  const utilities = {
    control: control.utility,
    damage: saturatingUtility(damage.aoeDps, damageTarget),
    // Negative sustain must remain a penalty even with zero gross healing.
    healing: healing.totalPerSecond < 0
      ? -saturatingUtility(-healing.totalPerSecond, Math.max(1, scenario.incomingDamagePerSecond))
      : saturatingUtility(healing.totalPerSecond, Math.max(1, scenario.incomingDamagePerSecond)),
    defense: Math.max(0, Math.min(1, 1 - defense.damageTakenMultiplier)),
  }
  const weightTotal = scenario.weights.damage + scenario.weights.healing + scenario.weights.defense + scenario.weights.control
  const objectiveScore =
    (100 *
      (utilities.damage * scenario.weights.damage +
        utilities.healing * scenario.weights.healing +
        utilities.defense * scenario.weights.defense +
        utilities.control * scenario.weights.control)) /
    weightTotal

  return { control, temporalState, soulState, ...(armorState ? { armorState } : {}), damage, combatState, potionState, healing, defense, artifactEffects, utilities, objectiveScore }
}

function toContribution(
  sourceType: EffectContribution['sourceType'],
  sourceId: EffectContribution['sourceId'],
  baseline: EvaluationCore,
  withoutEffect: EvaluationCore,
): EffectContribution {
  const label = sourceType === 'enchantment'
    ? getEnchantmentDefinition(sourceId as EnchantmentId).name
    : sourceType === 'artifact'
      ? getArtifactDefinition(sourceId as ArtifactId).name
      : sourceType === 'armor'
        ? ARMORS[sourceId as ArmorId].name
        : sourceType === 'ranged-enchantment'
          ? RANGED_ENCHANTMENTS[sourceId]!.name
          : ARMOR_ENCHANTMENTS[sourceId as ArmorEnchantmentId].name

  return {
    sourceType,
    selfDamagePerSecondDelta: baseline.healing.selfDamagePerSecond - withoutEffect.healing.selfDamagePerSecond,
    netSustainPerSecondDelta: baseline.healing.netSustainPerSecond - withoutEffect.healing.netSustainPerSecond,
    sourceId,
    label,
    controlUtilityDelta: baseline.control.utility - withoutEffect.control.utility,
    objectiveDelta: baseline.objectiveScore - withoutEffect.objectiveScore,
    singleTargetDpsDelta: baseline.damage.singleTargetDps - withoutEffect.damage.singleTargetDps,
    aoeDpsDelta: baseline.damage.aoeDps - withoutEffect.damage.aoeDps,
    healingPerSecondDelta: baseline.healing.totalPerSecond - withoutEffect.healing.totalPerSecond,
    effectiveHealthDelta: baseline.defense.effectiveHealth - withoutEffect.defense.effectiveHealth,
  }
}

function calculateContributions(
  build: Build,
  scenario: Scenario,
  baseline: EvaluationCore,
): EffectContribution[] {
  const enchantmentContributions = build.enchantments.map((selected, index) => {
    const enchantments = build.enchantments.filter((_, currentIndex) => currentIndex !== index)
    const withoutEffect = calculateCore({ ...build, enchantments }, scenario)
    return { ...toContribution('enchantment', selected.enchantmentId, baseline, withoutEffect), ...(selected.source === 'built-in' ? { enchantmentSource: 'built-in' as const } : {}) }
  })
  const artifactContributions = build.artifacts.map((artifact) => {
    const artifacts = build.artifacts.filter((item) => item.instanceId !== artifact.instanceId)
    const withoutEffect = calculateCore({ ...build, artifacts }, scenario)
    return toContribution('artifact', artifact.artifactId, baseline, withoutEffect)
  })
  const armorEnchantmentContributions = (build.armorEnchantments ?? []).map((selected, index) => {
    const armorEnchantments = build.armorEnchantments!.filter((_, currentIndex) => currentIndex !== index)
    return toContribution('armor-enchantment', selected.enchantmentId, baseline, calculateCore({ ...build, armorEnchantments }, scenario))
  })
  const rangedContributions = (build.rangedEnchantments ?? []).flatMap((selected, index) => {
    // The observed cycle already includes Rapid Fire. Its counterfactual
    // complete cycle is unobserved, so no separate delta can be computed.
    if (selected.source === 'built-in' && selected.enchantmentId === FIXED_RAPID_FIRE.enchantmentId) return []
    const rangedEnchantments = build.rangedEnchantments!.filter((_, currentIndex) => currentIndex !== index)
    return { ...toContribution('ranged-enchantment', selected.enchantmentId as EffectContribution['sourceId'], baseline, calculateCore({ ...build, rangedEnchantments }, scenario)), ...(selected.source === 'built-in' ? { enchantmentSource: 'built-in' as const } : {}) }
  })
  return [...enchantmentContributions, ...artifactContributions, ...armorEnchantmentContributions, ...rangedContributions].sort(
    (left, right) => right.objectiveDelta - left.objectiveDelta,
  )
}

/** Full numerical evaluation without explanations or leave-one-out contributions.
 * Exhaustive search uses this for all candidates and expands only displayed ones. */
export function evaluateCandidate(build: Build, scenario: Scenario) {
  validateBuild(build, scenario)
  validateScenario(scenario)
  return { build, ...calculateCore(build, scenario) }
}

export function evaluate(build: Build, scenario: Scenario): Evaluation {
  const core = evaluateCandidate(build, scenario)
  const reasons: string[] = describeControl(core.control)
  if (isObservedMeleeComboId(build.weapon.weaponId)) reasons.push(OBSERVED_MELEE_COMBO_LIMITATION)
  if (isBuiltinProcMeleeId(build.weapon.weaponId)) reasons.push(BUILTIN_PROC_MELEE_LIMITATION)
  if (isPlainMeleeId(build.weapon.weaponId)) reasons.push(`${getWeaponDefinition(build.weapon.weaponId).name.en}: ${PLAIN_MELEE_LIMITATION} 独立DPS検証はpending。接近・移動・splashは評価しません。`)
  if (core.damage.ranged) {
    const state = core.damage.ranged
    reasons.push(`${RANGED_WEAPONS[state.weaponId]!.name.en}: Limited / ${state.mode} / 時間${(state.timeShare * 100).toFixed(1)}%、${state.shots}射（矢消費${state.ammoConsumed}${state.ammoLimited ? '・弾数上限' : ''}）→ direct ranged ${state.directSingleTargetDps.toFixed(2)} DPS。indirect ranged 0（対応効果を選択していない）。`)
    reasons.push(`開始時の通常矢 ${state.startingAmmo}本（${state.startingAmmoSource === 'scenario' ? 'この条件で指定した共通の開始矢数' : '武器に保存した観測値'}）。`)
    if (isFixedRapidFireWeapon(state.weaponId)) reasons.push(`固定「速射 I」込みの完全発射周期は観測 ${state.shotCycleSeconds} 秒です。固定効果を外した周期は未観測のため、単独の寄与は算出対象外です。`)
    reasons.push(`近接時間${((1 - state.timeShare) * 100).toFixed(1)}%。Ranged撃破は近接Leeching・Refreshment・Guardingの発動に流用しません。`)
    reasons.push(...state.limitations, RANGED_WEAPONS[state.weaponId]!.intrinsic)
  }
  if (core.armorState) {
    const armor = ARMORS[core.armorState.armorId]
    reasons.push(`${armor.name.en}: Base Hero 100 + Armor Health ${core.armorState.observedHealthBonus.toLocaleString('en-US')} → Max Health ${core.armorState.finalMaxHealth.toLocaleString('en-US')}`)
    if (armor.meleeDamageBonus > 0) reasons.push(`${armor.name.en}: direct melee damage +${armor.meleeDamageBonus * 100}%（proc・DoT・on-kill explosionへ適用しない）`)
    if (armor.weaponDamageAuraBonus > 0) reasons.push(`${armor.name.en}: self direct meleeへのweapon damage aura +${armor.weaponDamageAuraBonus * 100}%（ranged・proc・DoT・爆発は未評価）`)
    if (armor.meleeAttackSpeedBonus > 0) reasons.push(`${armor.name.en}: melee attack speed +${armor.meleeAttackSpeedBonus * 100}%をattack cadenceへ適用`)
    if (armor.armorDamageReduction > 0) reasons.push(`${armor.name.en}: Armor DR ${armor.armorDamageReduction * 100}%（他DRとの未検証組合せはreject）`)
    if (armor.artifactCooldownReduction > 0) reasons.push(`${armor.name.en}: Artifact cooldown -${armor.artifactCooldownReduction * 100}% → cooldown multiplier ${core.armorState.artifactCooldown.effectiveCooldownMultiplier.toFixed(2)}`)
    if (armor.soulGatheringMultiplier > 1) reasons.push(`${armor.name.en}: flat Soul Gatheringがある場合のみresource unitsを${armor.soulGatheringMultiplier}倍（pickup event数は不変）`)
    if (armor.lifeStealFraction > 0) reasons.push(`${armor.name.en}: modeled direct melee AoE DPSの${armor.lifeStealFraction * 100}% → Life Steal容量 ${(core.healing.lifeStealPerSecond ?? 0).toFixed(3)}/秒。proc・DoT・爆発は加点しない`)
    const coolDown = core.armorState.selectedEnchantments.find((item) => item.enchantmentId === 'cool-down')
    if (coolDown) reasons.push(`Cool Down ${['I', 'II', 'III'][coolDown.tier - 1]}: Artifact cooldown -${ARMOR_ENCHANTMENTS['cool-down'].tiers[coolDown.tier] * 100}%（1copy限定）`)
    if (core.defense.potionBarrierCoverage !== undefined) reasons.push(`Potion Barrier: PotionState CD ${core.potionState.effectiveCooldownSeconds.toFixed(2)}秒 → 90% DR coverage ${(core.defense.potionBarrierCoverage * 100).toFixed(2)}%`)
    const healthSynergy = core.armorState.selectedEnchantments.find((item) => item.enchantmentId === 'health-synergy')
    if (healthSynergy) reasons.push(`Health Synergy ${['I', 'II', 'III'][healthSynergy.tier - 1]}: steady-state Artifact activation capacity ${core.temporalState.artifactActivation.totalActivationsPerSecond.toFixed(3)}回/秒 × Max Health ${core.armorState.finalMaxHealth.toFixed(0)} × ${(ARMOR_ENCHANTMENTS['health-synergy'].tiers[healthSynergy.tier] * 100).toFixed(0)}% = 回復容量 ${(core.healing.healthSynergyCapacityPerSecond ?? 0).toFixed(3)}/秒（nominal capacity・overheal not modeled：過剰回復や個別発動時系列は未計算）`)
    const cowardice = core.armorState.selectedEnchantments.find((item) => item.enchantmentId === 'cowardice')
    if (cowardice) reasons.push(`Cowardice ${['I', 'II', 'III'][cowardice.tier - 1]}: 満タンHP時間割合${((scenario.cowardiceFullHealthShare ?? 0) * 100).toFixed(0)}% → direct melee期待倍率${core.damage.cowardiceExpectedMultiplier?.toFixed(3)}倍（proc・DoT・爆発は不変）`)
    const protection = core.armorState.selectedEnchantments.find((item) => item.enchantmentId === 'protection')
    if (protection) reasons.push(`Protection ${['I', 'II', 'III'][protection.tier - 1]}: 唯一のDR sourceとしてdamage taken ×${core.defense.protectionDamageTakenMultiplier?.toFixed(2)}（他DRとの組合せはreject）`)
  }
  reasons.push(...describeChargeConsume(core))
  const weapon = getWeaponDefinition(build.weapon.weaponId)
  for (const event of core.damage.damageEvents) {
    const trigger = event.triggerKind === 'combo-finisher'
      ? `コンボ終了 ${event.opportunitiesPerSecond.toFixed(3)}回/秒`
      : `HPS ${event.opportunitiesPerSecond.toFixed(3)} × 30%`
    reasons.push(`${getEnchantmentDefinition(event.sourceId).name.en}: ${trigger} → proc ${event.eventsPerSecond.toFixed(3)}回/秒 × ${event.damagePerEvent.toFixed(1)} damage/event = 単体${event.singleTargetDps.toFixed(1)} DPS / AoE ${event.aoeDps.toFixed(1)} DPS（平均${event.expectedTargetsHit}体、間接damageは直接撃破効果と別扱い）`)
  }

  for (const event of [...core.damage.dotDamageEvents, ...core.damage.explosionDamageEvents]) {
    reasons.push(describeDotOrExplosion(event))
  }

  const synergy = build.enchantments.find((item) => item.enchantmentId === 'artifact-synergy')
  if (synergy) {
    const state = core.temporalState.artifactSynergy
    reasons.push(`Artifact Synergy ${['I', 'II', 'III'][synergy.tier - 1]}: artifact使用${core.temporalState.artifactActivation.totalActivationsPerSecond.toFixed(3)}回/秒 → profile hitを1攻撃と近似し${(state.chargedAttackShare * 100).toFixed(2)}%を強化 → direct期待倍率${state.expectedDirectMultiplier.toFixed(4)}倍${build.artifacts.length === 0 ? '（Artifact未装備のため寄与0）' : '（最適な分散使用・pending 1個の近似）'}`)
  }
  if (hasEnchantment(build.enchantments, 'rampaging')) {
    const state = core.temporalState.rampaging
    const tiers = build.enchantments.filter((item) => item.enchantmentId === 'rampaging').map((item) => ['I', 'II', 'III'][item.tier - 1]).join(' + ')
    reasons.push(`Rampaging ${tiers}: 直接撃破${state.directWeaponKillsPerSecond.toFixed(3)}/秒 × 10% → 発動${state.triggerEventsPerSecond.toFixed(3)}/秒、合計${state.effectiveDurationSeconds}秒 → 推定uptime ${(state.uptime * 100).toFixed(2)}%、平均attack speed +${(state.averageAttackSpeedBonus * 100).toFixed(2)}%（固定点${state.iterations}回、refresh近似）`)
  }

  if (core.soulState) {
    const state = core.soulState
    const siphon = build.enchantments.find((item) => item.enchantmentId === 'soul-siphon')
    const anima = build.enchantments.find((item) => item.enchantmentId === 'anima-conduit')
    if (siphon) reasons.push(`Soul Siphon ${['I', 'II', 'III'][siphon.tier - 1]}: HPS ${state.siphonOpportunitiesPerSecond.toFixed(3)} × 20% → proc ${state.siphonProcEventsPerSecond.toFixed(3)}回/秒 × ${state.siphonPickupsPerProc} pickups → pickup ${state.siphonPickupEventsPerSecond.toFixed(3)}回/秒（profile hitごと、AoE倍率なし）`)
    if (anima) {
      const effect = getEnchantmentDefinition('anima-conduit').tiers.value[anima.tier].effect
      if (effect?.kind !== 'soul-pickup-healing') throw new Error('Missing Anima healing effect')
      reasons.push(`Anima Conduit ${['I', 'II', 'III'][anima.tier - 1]}: 合計pickup ${state.totalPickupEventsPerSecond.toFixed(3)}回/秒 × 最大HP${(effect.maxHealthFractionPerPickup * 100).toFixed(0)}% → 回復容量 ${core.healing.animaHealingCapacityPerSecond.toFixed(3)}/秒（resource量ではなく吸収回数、満タン後も容量として計上・実回復は未保証）`)
    }
    reasons.push(state.schedule
      ? `Soul Gathering ${state.totalSoulGathering}: resource収入 ${state.totalResourceUnitsPerSecond.toFixed(3)}/秒、平均ゲージ ${(state.encounterAverageSoulFraction * 100).toFixed(2)}%、終了時 ${(state.endSoulFraction * 100).toFixed(2)}%（開始${state.initialSouls}、容量${state.capacity}、消費${state.schedule.totalSpentUnits.toFixed(1)}、overflow${state.schedule.overflowUnits.toFixed(1)}）`
      : `Soul Gathering ${state.totalSoulGathering}: resource収入 ${state.totalResourceUnitsPerSecond.toFixed(3)}/秒、平均ゲージ ${(state.encounterAverageSoulFraction * 100).toFixed(2)}%、終了時 ${(state.endSoulFraction * 100).toFixed(2)}%（開始0、容量${state.capacity}、消費0）`)
  }

  const refreshment = build.enchantments.find((item) => item.enchantmentId === 'refreshment')
  if (refreshment) {
    reasons.push(`Refreshment ${['I', 'II', 'III'][refreshment.tier - 1]}: 直接撃破${core.combatState.directWeaponKillsPerSecond.toFixed(2)}/秒 → ポーション推定CD ${core.potionState.effectiveCooldownSeconds.toFixed(2)}秒、追加回復容量${core.healing.refreshmentPotionCapacityPerSecond.toFixed(2)}/秒（実回復ではなくcapacity近似）`)
  }
  if (hasEnchantment(build.enchantments, 'weakening')) {
    const share = Number((core.defense.weakeningAffectedIncomingDamageShare * 100).toFixed(2))
    const reduction = Number(((1 - core.defense.weakeningEnemyDamageMultiplier) * 100).toFixed(2))
    reasons.push(`「弱体化」は対象の被ダメージ割合${share}%の想定で、敵の攻撃ダメージ期待値を${reduction}%削減（hero防御適用前）`)
  }

  if (hasEnchantment(build.enchantments, 'sharpness')) {
    reasons.push(`「切れ味」で直接近接ダメージを${core.damage.sharpnessMultiplier.toFixed(3)}倍に増幅`)
  }
  if (hasEnchantment(build.enchantments, 'unchanting')) {
    const share = Number((scenario.enemyComposition.enchantedShare * 100).toFixed(2))
    reasons.push(`「エンチャント解除」はエンチャント敵割合${share}%の想定で期待倍率${core.damage.unchantingMultiplier.toFixed(3)}倍${share === 0 ? '（火力寄与0）' : ''}`)
  }
  const tierLabel = (id: 'ambush' | 'committed') => ['I', 'II', 'III'][build.enchantments.find((item) => item.enchantmentId === id)!.tier - 1]
  if (hasEnchantment(build.enchantments, 'ambush')) {
    reasons.push(`Ambush ${tierLabel('ambush')}: 対象が自分を狙っていない攻撃機会${Number((core.damage.ambushEligibleShare * 100).toFixed(2))}%想定 → direct damage期待倍率${core.damage.ambushMultiplier.toFixed(3)}倍`)
  }
  if (hasEnchantment(build.enchantments, 'smiting')) {
    const tiers = build.enchantments.filter((item) => item.enchantmentId === 'smiting').map((item) => ['I', 'II', 'III'][item.tier - 1]).join(' + ')
    reasons.push(`Smiting ${tiers}: Undead割合${Number((core.damage.undeadShare * 100).toFixed(2))}% → active倍率${core.damage.smitingActiveUndeadMultiplier.toFixed(5)}倍、direct期待倍率${core.damage.smitingMultiplier.toFixed(5)}倍（コピー共通条件）`)
  }
  if (hasEnchantment(build.enchantments, 'committed')) {
    reasons.push(`Committed ${tierLabel('committed')}: full HPから撃破までの連続damage model → direct実効倍率 単体${core.damage.committedSingleTargetMultiplier.toFixed(4)}倍 / AoE ${core.damage.committedAoeMultiplier.toFixed(4)}倍。procは増幅せずHP推移へ反映。AoEは同一HP推移の近似`)
  }

  if (weapon.area.value >= 12) reasons.push(`${weapon.name.ja}の広い攻撃範囲をAoE評価へ反映`)
  const observedRadiance = observedFixedRadianceHeal(build.weapon)
  if (observedRadiance !== undefined) reasons.push(`固定「輝き I」: 1回の自己回復量 ${observedRadiance} HP の個体観測から、期待回復 ${core.healing.radiancePerSecond.toFixed(2)} HP/秒。`)
  if (hasEnchantment(build.enchantments, 'radiance') && core.damage.hitsPerSecond >= 4) {
    reasons.push('高い攻撃頻度により「輝き」の期待回復量が上昇')
  }
  if (hasEnchantment(build.enchantments, 'void-strike') && core.damage.hitsPerSecond <= 2) {
    reasons.push('遅い攻撃間隔により「虚無の一撃」の増幅時間を確保')
  }
  if (hasEnchantment(build.enchantments, 'guarding-strike')) {
    reasons.push(`「ガードストライク」の推定稼働率${Math.round(core.defense.guardingStrikeUptime * 100)}%`)
  }
  for (const group of core.artifactEffects.stackingGroups) {
    const countLabel = group.instanceIds.length > 1
      ? `${group.instanceIds.length}個を${group.behavior}運用した`
      : ''
    reasons.push(
      `${getArtifactDefinition(group.artifactId).name.ja}${countLabel}推定稼働率${Math.round(group.combinedUptime * 100)}%`,
    )
  }
  if (reasons.length === 0) {
    reasons.push(build.enchantments.map((selected) =>
      getEnchantmentDefinition(selected.enchantmentId).name.ja,
    ).join(' / '))
  }

  return {
    ...core,
    confidence: summarizeConfidence(build, scenario),
    reasons,
    contributions: calculateContributions(build, scenario, core),
  }
}
