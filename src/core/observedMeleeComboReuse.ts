import { isolatedChainsMeleeIsEligible, isolatedChainsScenarioIssue } from './isolatedChainsReuse'
import identities from '../../research/domain/formal/identity-evidence-v1.json' with { type: 'json' }
import values from '../../research/domain/formal/value-availability-v2.json' with { type: 'json' }
import profiles from '../../research/melee-attack-profile-audit.json' with { type: 'json' }
import harvest from '../../research/source-harvest/snapshots/dungeons-tools-2026-09-06.json' with { type: 'json' }
import approvals from '../../research/runtime/observed-melee-combo-reuse.json' with { type: 'json' }
import sharpnessApproval from '../../research/runtime/observed-sharpness-combo-reuse.json' with { type: 'json' }
import radianceApproval from '../../research/runtime/observed-radiance-combo-reuse.json' with { type: 'json' }
import freezingApproval from '../../research/runtime/observed-freezing-scythe-reuse.json' with { type: 'json' }
import poisonCloudApproval from '../../research/runtime/observed-poison-cloud-melee-reuse.json' with { type: 'json' }
import weakeningApproval from '../../research/runtime/observed-weakening-blade-reuse.json' with { type: 'json' }
import committedApproval from '../../research/runtime/observed-committed-knife-reuse.json' with { type: 'json' }
import soulSiphonApproval from '../../research/runtime/observed-soul-siphon-knife-reuse.json' with { type: 'json' }
import fixedApprovals from '../../research/runtime/fixed-observed-melee-combo-reuse.json' with { type: 'json' }
import {
  isIsolatedChainsMeleeId, CONDITIONAL_OBSERVED_MELEE_COMBO_IDS, CONDITIONAL_OBSERVED_MELEE_COMBO_EFFECTS,
  FIXED_OBSERVED_MELEE_COMBO_IDS, FIXED_OBSERVED_MELEE_COMBO_SOURCE, SHARPNESS_OBSERVED_MELEE_COMBO_SOURCE, SHARPNESS_OBSERVED_MELEE_COMBO_ID,
  RADIANCE_OBSERVED_MELEE_COMBO_ID, RADIANCE_OBSERVED_MELEE_COMBO_SOURCE,
  FREEZING_OBSERVED_MELEE_COMBO_IDS, FREEZING_OBSERVED_MELEE_COMBO_SOURCE, isFreezingObservedMeleeComboId,
  POISON_CLOUD_OBSERVED_MELEE_COMBO_IDS, POISON_CLOUD_OBSERVED_MELEE_COMBO_SOURCE, isPoisonCloudObservedMeleeComboId,
  WEAKENING_OBSERVED_MELEE_COMBO_ID, WEAKENING_OBSERVED_MELEE_COMBO_SOURCE,
  COMMITTED_OBSERVED_MELEE_COMBO_ID, COMMITTED_OBSERVED_MELEE_COMBO_SOURCE,
  SOUL_SIPHON_OBSERVED_MELEE_COMBO_ID, SOUL_SIPHON_OBSERVED_MELEE_COMBO_SOURCE, isSoulObservedMeleeComboId,
  fixedObservedMeleeComboEnchantments, isFixedObservedMeleeComboId,
} from '../data/fixedObservedMeleeCombo'
import { ENCHANTMENTS } from '../data/enchantments'
import {
  isObservedMeleeComboId, isPlainObservedMeleeComboId, OBSERVED_MELEE_COMBO_IDS, OBSERVED_MELEE_COMBO_PROFILES,
  OBSERVED_MELEE_COMBO_SOURCE, OBSERVED_MELEE_COMBO_WEAPONS,
} from '../data/observedMeleeCombo'
import { hasObservedMeleeDamage, observedFixedRadianceHeal } from './observedMeleeCombo'
import { dotPowerRange } from './dotDamageEvents'
import { ARMORS } from '../data/armors'
import type { Build, OwnedWeapon, Scenario } from './types'
import type { ArmorId } from './armor'
import type { ReadinessIssue } from './readiness'

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const allowedEnchantments = ['critical-hit', 'sharpness', 'unchanting', 'smiting', 'radiance'] as const
const allowsObservedComboEnchant = (weaponId: string, id: string) => (allowedEnchantments as readonly string[]).includes(id)
  || (weaponId === 'jailors-scythe' && id === 'anima-conduit')
  || (isSoulObservedMeleeComboId(weaponId) && (id === 'anima-conduit' || id === 'soul-siphon'))
const defaults = { identities, values, profiles, harvest, approvals, source: OBSERVED_MELEE_COMBO_SOURCE, weapons: OBSERVED_MELEE_COMBO_WEAPONS, runtimeProfiles: OBSERVED_MELEE_COMBO_PROFILES }

export function observedMeleeComboIsEligible(id: string, overrides: Partial<typeof defaults> = {}): boolean {
  if (!isPlainObservedMeleeComboId(id)) return false
  const data = { ...defaults, ...overrides }
  const grant = data.approvals
  const rows = data.source.rows.filter((row) => row.id === id)
  const row = rows[0]
  const weapon = data.weapons[id]
  const profile = data.runtimeProfiles[id]
  if (rows.length !== 1 || !row || !weapon || profile?.value.method !== 'published-hit-timings') return false
  const assertion = data.identities.identityAssertions.find((item) => item.domainId === id)
  const semantic = data.identities.semantic.identities.find((item) => item.assertionId === assertion?.id)
  const raw = data.values.semantic.melee[id]
  const audit = data.profiles.weapons.find((item) => item.weaponId === id)
  const claims = data.harvest.claims.filter((claim) => claim.entityId === `melee-weapon:${id}` && claim.property === 'intrinsicMechanicOwnership')
  const ownDetail = id === 'katana' || id === 'mace'
  const intrinsicMatches = ownDetail
    ? claims.length === 0 && row.intrinsicFacts.length === 0 && row.detailReview === 'Normal three-hit combo with stronger finisher and no additional intrinsic or built-in listed for this target.'
    : claims.length === 1 && row.detailReview === null && claims[0]?.sourceId === `external-dungeons-tools:melee-weapon:${id}`
      && claims[0].sourceGameVersion === '1.17.0.0 publisher-claimed' && claims[0].interpretation === 'direct'
      && claims[0].sourceLocator === `${row.sourceUrl} — Properties and details` && equal(claims[0].value, row.intrinsicFacts)
  const count = row.hitDurationsSeconds.length
  return grant.schemaVersion === 1 && grant.gameVersion === '1.17.0.0' && grant.route === 'existing-limited-mechanic-reuse'
    && grant.classification === 'derived' && grant.runtimeSupport === 'limited' && grant.donorId === 'soul-scythe'
    && grant.mechanic === 'observed-direct-melee-at-published-combo-cadence' && grant.scope === 'single-target-uninterrupted-complete-combos-at-base-speed'
    && grant.sourceRef === 'research/sources/observed-melee-combo-source.json' && grant.testRef === 'tests/observedMeleeCombo.test.ts'
    && equal(grant.allowedMeleeEnchantments, allowedEnchantments) && equal(grant.targets, OBSERVED_MELEE_COMBO_IDS)
    && data.source.schemaVersion === 1 && data.source.gameVersion === grant.gameVersion && data.profiles.gameVersion === grant.gameVersion
    && data.harvest.targetGameVersion === grant.gameVersion && equal(data.source.rows.map((item) => item.id), OBSERVED_MELEE_COMBO_IDS)
    && data.source.calculatorSource.url === 'https://www.dungeons.tools/damage-calculator'
    && data.source.calculatorSource.htmlSha256 === '47a271870eb588957d71b011b7bcac03164f14f110a16461ebed223f40e4bce1'
    && row.sourceUrl === `https://www.dungeons.tools/weapons/${id}` && row.calculatorRow.route === `/weapons/${id}`
    && row.calculatorRow.slug === id && row.calculatorRow.type === 'melee' && row.calculatorRow.isUnique === false && row.calculatorRow.rarity === 'Common'
    && row.calculatorRow.builtIn.length === 0 && intrinsicMatches
    && assertion?.reviewState === 'accepted' && assertion.confidence === 'high'
    && assertion.rawIdentity === row.rawIdentity && assertion.applicationScope.packagePath === row.packagePath
    && semantic?.resolution.state === 'matched' && semantic.resolution.domainId === id
    && semantic.rawEvidence.itemIdName.state === 'known' && semantic.rawEvidence.itemIdName.value === row.rawIdentity
    && semantic.rawEvidence.serializedId.state === 'known' && semantic.rawEvidence.serializedId.value === row.rawIdentity
    && audit?.status === 'exact' && !audit.specialHandlingRequired && audit.name.en === row.calculatorRow.name
    && audit.sources.length === 1 && audit.sources[0]?.type === 'minecraft-wiki' && audit.sources[0].url === row.wikiTimingSource
    && audit.attackProfile.comboHits === count && audit.attackProfile.comboFinisherHit === count
    && equal(audit.attackProfile.hitDurationsSeconds, row.hitDurationsSeconds)
    && count > 1 && new Set(row.publishedBaseDamage).size > 1 && row.publishedBaseDamage.length === count
    && equal(audit.damageProfile.rawBaseDamageRows.map((hit) => hit.baseDamage), row.publishedBaseDamage)
    && raw?.attacks.length === count && equal(raw.configuredAttacks.value, row.hitDurationsSeconds.map((_, index) => index))
    && raw.attacks.every((hit, index) => hit.sourceIndex === index
      && hit.configuredDamage.value === row.publishedBaseDamage[index]
      && hit.configuredAnimationDurationSeconds.value === Math.fround(row.hitDurationsSeconds[index]!)
      && hit.configuredVariantLoopAmount.value === 1
      && hit.configuredAttackVariantType.value === 'EMeleeAttackVariantType::TargetAndSplash')
    && weapon.id === id && weapon.name.en === row.calculatorRow.name
    && weapon.internalPowerRating.value === row.calculatorRow.power && weapon.speed.value === row.calculatorRow.speed
    && weapon.area.value === row.calculatorRow.area && !weapon.soul.acceptsSoulEnchantments && weapon.soul.baseSoulGathering.value === 0
    && profile.source.url === row.wikiTimingSource && profile.source.kind === 'published-reference'
    && profile.value.comboFinisherHit === count && equal(profile.value.hitDurationsSeconds, row.hitDurationsSeconds)
}

const fixedDefaults = {
  ...defaults, approvals: fixedApprovals, source: FIXED_OBSERVED_MELEE_COMBO_SOURCE,
  sharpnessApproval, sharpnessSource: SHARPNESS_OBSERVED_MELEE_COMBO_SOURCE,
  radianceApproval, radianceSource: RADIANCE_OBSERVED_MELEE_COMBO_SOURCE,
  freezingApproval, freezingSource: FREEZING_OBSERVED_MELEE_COMBO_SOURCE,
  poisonCloudApproval, poisonCloudSource: POISON_CLOUD_OBSERVED_MELEE_COMBO_SOURCE,
  weakeningApproval, weakeningSource: WEAKENING_OBSERVED_MELEE_COMBO_SOURCE,
  committedApproval, committedSource: COMMITTED_OBSERVED_MELEE_COMBO_SOURCE,
  soulSiphonApproval, soulSiphonSource: SOUL_SIPHON_OBSERVED_MELEE_COMBO_SOURCE,
}

export function fixedObservedMeleeComboIsEligible(id: string, overrides: Partial<typeof fixedDefaults> = {}): boolean {
  if (!isFixedObservedMeleeComboId(id)) return false
  const data = { ...fixedDefaults, ...overrides }
  if (isIsolatedChainsMeleeId(id)) return isolatedChainsMeleeIsEligible(id, {
    identities: data.identities, profiles: data.profiles, harvest: data.harvest, weapons: data.weapons, runtimeProfiles: data.runtimeProfiles,
  })
  const sharpness = id === SHARPNESS_OBSERVED_MELEE_COMBO_ID
  const radiance = id === RADIANCE_OBSERVED_MELEE_COMBO_ID
  const freezing = isFreezingObservedMeleeComboId(id)
  const poisonCloud = isPoisonCloudObservedMeleeComboId(id)
  const weakening = id === WEAKENING_OBSERVED_MELEE_COMBO_ID
  const committed = id === COMMITTED_OBSERVED_MELEE_COMBO_ID
  const soulSiphon = id === SOUL_SIPHON_OBSERVED_MELEE_COMBO_ID
  const grant = soulSiphon ? data.soulSiphonApproval : committed ? data.committedApproval : weakening ? data.weakeningApproval : poisonCloud ? data.poisonCloudApproval : freezing ? data.freezingApproval : radiance ? data.radianceApproval : sharpness ? data.sharpnessApproval : data.approvals
  const source = soulSiphon ? data.soulSiphonSource : committed ? data.committedSource : weakening ? data.weakeningSource : poisonCloud ? data.poisonCloudSource : freezing ? data.freezingSource : radiance ? data.radianceSource : sharpness ? data.sharpnessSource : data.source
  const rows = source.rows.filter((row) => row.id === id)
  const row = rows[0]
  const weapon = data.weapons[id]
  const profile = data.runtimeProfiles[id]
  if (rows.length !== 1 || !row || !weapon || profile?.value.method !== 'published-hit-timings') return false
  const assertion = data.identities.identityAssertions.find((item) => item.domainId === id)
  const semantic = data.identities.semantic.identities.find((item) => item.assertionId === assertion?.id)
  const audit = data.profiles.weapons.find((item) => item.weaponId === id)
  const claims = data.harvest.claims.filter((claim) => claim.entityId === `melee-weapon:${id}` && claim.property === 'intrinsicMechanicOwnership')
  const effect = fixedObservedMeleeComboEnchantments(id)[0]!.enchantmentId
  const critical = effect === 'critical-hit'
  const count = row.hitDurationsSeconds.length
  const tier = ENCHANTMENTS[effect].tiers.value[1]
  const freezingRow = freezing ? data.freezingSource.rows.find((item) => item.id === id) : undefined
  const poisonRow = poisonCloud ? data.poisonCloudSource.rows.find((item) => item.id === id) : undefined
  const weakeningRow = weakening ? data.weakeningSource.rows.find((item) => item.id === id) : undefined
  const committedRow = committed ? data.committedSource.rows.find((item) => item.id === id) : undefined
  const siphonRow = soulSiphon ? data.soulSiphonSource.rows.find((item) => item.id === id) : undefined
  const tierMatches = soulSiphon ? equal(tier.effect, { kind: 'on-hit-soul-generation', triggerChance: 0.2, extraPickupCount: 1 })
    && siphonRow?.fixed.triggerChance === 0.2 && siphonRow.fixed.extraPickupCount === 1
    : committed ? equal(tier.effect, { kind: 'target-health-weapon-damage', maxBonus: 0.5 }) && committedRow?.fixed.maxBonus === 0.5
    : weakening ? equal(tier.effect, { kind: 'enemy-damage-debuff', enemyDamageReduction: 0.2, durationSeconds: 5 })
    && weakeningRow?.fixed.enemyDamageReduction === 0.2 && weakeningRow.fixed.durationSeconds === 5
    : poisonCloud ? equal(tier.effect, { kind: 'persistent-area-dot', dotId: 'poison-cloud', durationSeconds: 3, triggerChance: 0.3, tierMultiplier: 1 })
    && poisonRow?.fixed.triggerChance === 0.3 && poisonRow.fixed.durationSeconds === 3 && poisonRow.fixed.tierMultiplier === 1
    : freezing ? tier.effect?.kind === 'enemy-attack-speed-slow' && tier.effect.attackSpeedReduction === 0.3 && tier.effect.durationSeconds === 3
    && freezingRow?.fixed.attackSpeedReduction === 0.3 && freezingRow.fixed.durationSeconds === 3
    : radiance ? tier.triggerChance === 0.2 && 'triggerChance' in row.fixed && row.fixed.triggerChance === tier.triggerChance
    : critical ? tier.triggerChance === 0.1 && tier.damageMultiplier === 3
    : sharpness ? equal(tier.effect, { kind: 'passive-weapon-damage', bonus: 0.1 })
      : equal(tier.effect, { kind: 'conditional-weapon-damage', condition: 'undead-enemy', bonus: 0.25 })
  const approvalMatches = soulSiphon
    ? grant.mechanic === 'owned-tier-one-soul-siphon-on-observed-strike'
      && grant.sourceRef === 'research/sources/observed-soul-siphon-knife.json' && grant.testRef === 'tests/observedSoulSiphonKnife.test.ts'
      && grant.observation === 'own ordinary direct single strike at the current equipped Power; existing single-target on-hit Soul Siphon model'
      && 'allowedAdditionalEnchantments' in grant && equal(grant.allowedAdditionalEnchantments, ['anima-conduit'])
      && 'sharedOptionalSoulSiphonTargets' in grant && equal(grant.sharedOptionalSoulSiphonTargets, ['frost-scythe', 'skull-scythe', 'truthseeker'])
      && equal(grant.targets, { 'eternal-knife': 'soul-siphon' })
      && equal(source.rows.map((item) => item.id), [SOUL_SIPHON_OBSERVED_MELEE_COMBO_ID])
    : committed
    ? grant.mechanic === 'owned-tier-one-committed-and-flat-soul-on-observed-strike'
      && grant.sourceRef === 'research/sources/observed-committed-knife.json' && grant.testRef === 'tests/observedCommittedKnife.test.ts'
      && grant.observation === 'own ordinary first strike against a full-health neutral target at the current equipped Power; existing fresh-target health trajectory'
      && 'allowedAdditionalEnchantments' in grant && equal(grant.allowedAdditionalEnchantments, ['anima-conduit', 'soul-siphon'])
      && equal(grant.targets, { truthseeker: 'committed' })
      && equal(source.rows.map((item) => item.id), [COMMITTED_OBSERVED_MELEE_COMBO_ID])
    : weakening
    ? grant.mechanic === 'owned-tier-one-weakening-on-observed-combo'
      && grant.sourceRef === 'research/sources/observed-weakening-blade.json' && grant.testRef === 'tests/observedWeakeningBlade.test.ts'
      && grant.observation === 'own ordinary complete combo damage at the current equipped Power; existing time-weighted weakened incoming-damage share'
      && equal(grant.targets, { 'nameless-blade': 'weakening' })
      && equal(source.rows.map((item) => item.id), [WEAKENING_OBSERVED_MELEE_COMBO_ID])
    : poisonCloud
    ? grant.mechanic === 'owned-tier-one-poison-cloud-on-observed-combo'
      && grant.sourceRef === 'research/sources/observed-poison-cloud-melee.json' && grant.testRef === 'tests/observedPoisonCloudMelee.test.ts'
      && grant.observation === 'own ordinary direct complete combo damage excluding poison ticks at the current equipped Power'
      && 'procPowerRange' in grant && equal(grant.procPowerRange, { min: 184, max: 251 }) && equal(grant.procPowerRange, dotPowerRange('poison-cloud'))
      && equal(grant.targets, { 'nightmares-bite': 'poison-cloud', 'venom-glaive': 'poison-cloud' })
      && equal(source.rows.map((item) => item.id), POISON_CLOUD_OBSERVED_MELEE_COMBO_IDS)
    : freezing
    ? grant.mechanic === 'owned-tier-one-freezing-and-own-flat-soul-gathering'
      && grant.sourceRef === 'research/sources/observed-freezing-scythes.json' && grant.testRef === 'tests/observedFreezingScythes.test.ts'
      && grant.observation === 'own ordinary complete combo damage at the current equipped Power; existing attack slow and flat Soul Gathering models'
      && 'allowedAdditionalEnchantments' in grant && equal(grant.allowedAdditionalEnchantments, ['anima-conduit', 'soul-siphon'])
      && equal(grant.targets, { 'frost-scythe': 'freezing', 'skull-scythe': 'freezing' })
      && equal(source.rows.map((item) => item.id), FREEZING_OBSERVED_MELEE_COMBO_IDS)
    : radiance
    ? grant.mechanic === 'owned-tier-one-radiance-with-observed-self-heal-per-proc'
      && grant.sourceRef === 'research/sources/observed-radiance-combo-source.json' && grant.testRef === 'tests/observedRadianceCombo.test.ts'
      && grant.observation === 'own ordinary complete combo damage and uncapped self healing per fixed Radiance I proc at the current equipped Power, with no healing modifiers'
      && equal(grant.targets, { [RADIANCE_OBSERVED_MELEE_COMBO_ID]: 'radiance' })
      && equal(source.rows.map((item) => item.id), [RADIANCE_OBSERVED_MELEE_COMBO_ID])
    : sharpness
    ? grant.mechanic === 'owned-tier-one-sharpness-already-in-observed-combo'
      && grant.sourceRef === 'research/sources/observed-sharpness-combo-source.json' && grant.testRef === 'tests/observedSharpnessCombo.test.ts'
      && grant.observation === 'complete ordinary combo with the equipped fixed Sharpness I already included, against one unenchanted, non-undead target with no damage reduction or external bonuses'
      && equal(grant.targets, { [SHARPNESS_OBSERVED_MELEE_COMBO_ID]: 'sharpness' })
      && equal(source.rows.map((item) => item.id), [SHARPNESS_OBSERVED_MELEE_COMBO_ID])
    : grant.mechanic === 'owned-tier-one-conditional-direct-modifier-on-observed-combo'
      && grant.sourceRef === 'research/sources/fixed-observed-melee-combo-source.json' && grant.testRef === 'tests/fixedObservedMeleeCombo.test.ts'
      && grant.observation === 'complete combo of ordinary non-critical hits against one unenchanted, non-undead target with no damage reduction or external bonuses'
      && equal(grant.targets, CONDITIONAL_OBSERVED_MELEE_COMBO_EFFECTS)
      && equal(source.rows.map((item) => item.id), CONDITIONAL_OBSERVED_MELEE_COMBO_IDS)

  const slug = id === 'nightmares-bite' ? 'nightmare-s-bite' : radiance ? 'sun-s-grace' : id
  const localizationName = id === 'venom-glaive' && row.calculatorRow.name === 'Venom Glaive' ? 'Venom glaive' : id === 'eternal-knife' && row.calculatorRow.name === 'Eternal Knife' ? 'Eternal knife' : row.calculatorRow.name
  return grant.schemaVersion === 1 && grant.gameVersion === '1.17.0.0' && grant.route === 'existing-limited-mechanic-reuse'
    && grant.classification === 'derived' && grant.runtimeSupport === 'limited'
    && grant.scope === 'single-target-uninterrupted-complete-combos-at-base-speed' && approvalMatches
    && source.schemaVersion === 1 && source.gameVersion === grant.gameVersion
    && source.calculatorSource.url === 'https://www.dungeons.tools/damage-calculator'
    && source.calculatorSource.htmlSha256 === (weakening || committed || soulSiphon ? '8d9a17c330fb5b430c38522f23cc489e37108f62cb570bf100527bdfadebfdee' : '47a271870eb588957d71b011b7bcac03164f14f110a16461ebed223f40e4bce1')
    && data.profiles.gameVersion === grant.gameVersion && data.harvest.targetGameVersion === grant.gameVersion
    && row.calculatorRow.type === 'melee' && row.calculatorRow.slug === slug && row.calculatorRow.route === `/weapons/${slug}`
    && row.sourceUrl === `https://www.dungeons.tools/weapons/${slug}`
    && equal(row.calculatorRow.builtIn, [soulSiphon ? 'Soul Siphon' : committed ? 'Committed' : weakening ? 'Weakening' : poisonCloud ? 'Poison Cloud' : freezing ? 'Freezing' : radiance ? 'Radiance' : critical ? 'Critical Hit' : sharpness ? 'Sharpness' : 'Smiting'])
    && row.fixed.enchantmentId === effect && row.fixed.tier === 1 && tierMatches
    && row.fixed.tierSourceUrl === (soulSiphon ? 'https://minecraft.wiki/w/Dungeons%3ASoul_Siphon' : committed ? 'https://minecraft.wiki/w/Dungeons%3ACommitted' : weakening ? 'https://minecraft.wiki/w/Dungeons%3AWeakening' : poisonCloud ? 'https://minecraft.wiki/w/Dungeons%3APoison_Cloud' : freezing ? 'https://minecraft.wiki/w/Dungeons%3AFreezing' : radiance ? 'https://minecraft.wiki/w/Dungeons%3ARadiance' : critical || sharpness ? row.wikiTimingSource : 'https://minecraft.wiki/w/Dungeons%3ASmiting')
    && claims.length === 1 && claims[0]?.sourceId === `external-dungeons-tools:melee-weapon:${id}`
    && claims[0].sourceGameVersion === '1.17.0.0 publisher-claimed' && claims[0].interpretation === 'direct'
    && claims[0].sourceLocator === `${row.sourceUrl} — Properties and details` && equal(claims[0].value, row.intrinsicFacts)
    && assertion?.reviewState === 'accepted' && assertion.confidence === 'high'
    && assertion.rawIdentity === row.rawIdentity && assertion.applicationScope.packagePath === row.packagePath
    && semantic?.resolution.state === 'matched' && semantic.resolution.domainId === id
    && semantic.rawEvidence.itemIdName.state === 'known' && semantic.rawEvidence.itemIdName.value === row.rawIdentity
    && semantic.rawEvidence.serializedId.state === 'known' && semantic.rawEvidence.serializedId.value === row.rawIdentity
    && (id === 'sinister-sword' ? row.localization === null
      : row.localization?.namespace === 'ItemType' && row.localization.key === row.rawIdentity && row.localization.value === localizationName)
    && audit?.status === 'exact' && !audit.specialHandlingRequired && audit.name.en === row.calculatorRow.name
    && audit.sources.length === 1 && audit.sources[0]?.type === 'minecraft-wiki' && audit.sources[0].url === row.wikiTimingSource
    && count === (committed || soulSiphon ? 1 : freezing || weakening ? 2 : id === 'nightmares-bite' ? 6 : 3) && audit.attackProfile.comboHits === count && audit.attackProfile.comboFinisherHit === count
    && equal(audit.attackProfile.hitDurationsSeconds, row.hitDurationsSeconds)
    && row.publishedBaseDamage.length === count && (freezing || weakening || committed || soulSiphon ? new Set(row.publishedBaseDamage).size === 1 : new Set(row.publishedBaseDamage).size > 1)
    && equal(audit.damageProfile.rawBaseDamageRows.map((hit) => hit.baseDamage), row.publishedBaseDamage)
    && /^shards\/part-\d{3}\.json\.gz$/.test(row.rawSource.shard) && /^[a-f0-9]{64}$/.test(row.rawSource.sha256)
    && Number.isInteger(row.rawSource.packageIndex) && row.rawSource.packageIndex >= 0
    && weapon.id === id && weapon.name.en === row.calculatorRow.name
    && weapon.internalPowerRating.value === row.calculatorRow.power && weapon.speed.value === row.calculatorRow.speed
    && weapon.area.value === row.calculatorRow.area && weapon.soul.acceptsSoulEnchantments === (freezing || committed || soulSiphon) && weapon.soul.baseSoulGathering.value === (freezing || committed || soulSiphon ? 1 : 0)
    && (!freezing || (freezingRow?.soul.acceptsSoulEnchantments === true && freezingRow.soul.baseSoulGathering === 1))
    && (!committed || (committedRow?.soul.acceptsSoulEnchantments === true && committedRow.soul.baseSoulGathering === 1))
    && (!soulSiphon || (siphonRow?.soul.acceptsSoulEnchantments === true && siphonRow.soul.baseSoulGathering === 1
      && siphonRow.soul.publishedTotalSoulGathering === 2 && siphonRow.soul.fixedGathering === ENCHANTMENTS['soul-siphon'].soul?.soulGathering.value
      && siphonRow.soul.baseSoulGathering + siphonRow.soul.fixedGathering === siphonRow.soul.publishedTotalSoulGathering
      && siphonRow.soul.baseSourceUrl === 'https://minecraft.wiki/w/Dungeons%3ASoul'
      && siphonRow.soul.fixedGatheringSourceUrl === 'https://minecraft.wiki/w/Dungeons%3ASoul_Siphon'))
    && profile.source.url === row.wikiTimingSource && profile.source.kind === 'published-reference'
    && profile.value.comboFinisherHit === count && equal(profile.value.hitDurationsSeconds, row.hitDurationsSeconds)
}

const eligibleTargets = new Set<string>([
  ...OBSERVED_MELEE_COMBO_IDS.filter((id) => observedMeleeComboIsEligible(id)),
  ...FIXED_OBSERVED_MELEE_COMBO_IDS.filter((id) => fixedObservedMeleeComboIsEligible(id)),
])
export const hasObservedMeleeComboGrant = (id: string): boolean => eligibleTargets.has(id)

export function collectObservedMeleeComboReuseErrors(): readonly string[] {
  return [...OBSERVED_MELEE_COMBO_IDS.filter((id) => !observedMeleeComboIsEligible(id)),
    ...FIXED_OBSERVED_MELEE_COMBO_IDS.filter((id) => !fixedObservedMeleeComboIsEligible(id))]
    .map((id) => `${id}: observed melee combo source/identity/scope drift`)
}

export function observedMeleeComboInputIssue(weapon: OwnedWeapon): ReadinessIssue | undefined {
  if (!isObservedMeleeComboId(weapon.weaponId)) return undefined
  if (hasObservedMeleeDamage(weapon)) return undefined
  return {
    kind: 'input-required', target: 'equipment', message: '現在のPowerでのコンボ全段の観測ダメージ合計が必要です。',
    fields: [weapon.weaponId === SHARPNESS_OBSERVED_MELEE_COMBO_ID
      ? '同じ個体・Powerで、固定の切れ味 I を含む通常コンボ1周のダメージ合計'
      : weapon.weaponId === COMMITTED_OBSERVED_MELEE_COMBO_ID
        ? '同じ個体・Powerで、ほかのバフ・Armorのダメージ補正・スロットや金色Enchantの効果を除いた、満タンHPの未強化の敵への初撃1段の直接ダメージ'
      : isPoisonCloudObservedMeleeComboId(weapon.weaponId)
        ? '同じ個体・Powerで、毒の追加ダメージを除いた単体への通常コンボ1周の直接ダメージ合計'
      : isIsolatedChainsMeleeId(weapon.weaponId)
        ? '同じ個体・Powerで、ほかのバフ・Armor補正・スロットや金色Enchant効果を除いた、Chains状態のない孤立した単体への通常コンボ1周の直接ダメージ合計'
      : '同じ個体・Powerで、未強化の単体への通常コンボ1周のダメージ合計'],
  }
}

export function fixedRadianceInputIssue(weapon: OwnedWeapon): ReadinessIssue | undefined {
  if (weapon.weaponId !== RADIANCE_OBSERVED_MELEE_COMBO_ID || observedFixedRadianceHeal(weapon) !== undefined) return undefined
  return { kind: 'input-required', target: 'equipment', message: '現在のPowerでの固定「輝き I」1回あたりの自己回復量が必要です。',
    fields: ['同じ個体・現在のPowerで、回復補正なし・十分にHPが減った状態で発動した「輝き I」1回の自己回復量'] }
}

export function observedMeleeComboRollIssue(weapon: OwnedWeapon): ReadinessIssue | undefined {
  if (!isObservedMeleeComboId(weapon.weaponId)) return undefined
  const fixed = fixedObservedMeleeComboEnchantments(weapon.weaponId)[0]
  const isAllowed = (id: string) => id !== fixed?.enchantmentId && allowsObservedComboEnchant(weapon.weaponId, id)
  const blockedSlot = weapon.enchantmentSlots.findIndex((slot) => {
    const locked = slot.selected?.enchantmentId ?? (slot as { locked?: string }).locked
    return locked ? !isAllowed(locked) : slot.candidates.length > 0 && !slot.candidates.some(isAllowed)
  })
  if (weapon.gilded && !isAllowed(weapon.gilded.enchantmentId)) {
    return { kind: 'unsupported', message: `金色Enchant ${weapon.gilded.enchantmentId} と不均一ヒット列の組み合わせは未対応です。` }
  }
  if (blockedSlot >= 0) {
    return { kind: 'constrained', target: 'equipment', message: `スロット${blockedSlot + 1}に完全コンボと併用できる選択肢がありません。` }
  }
  return undefined
}

export function observedMeleeComboPreparationIssue(weapon: OwnedWeapon): ReadinessIssue | undefined {
  return fixedPoisonCloudPowerIssue(weapon) ?? observedMeleeComboInputIssue(weapon) ?? fixedRadianceInputIssue(weapon) ?? observedMeleeComboRollIssue(weapon)
}

export function fixedPoisonCloudPowerIssue(weapon: OwnedWeapon): ReadinessIssue | undefined {
  if (!isPoisonCloudObservedMeleeComboId(weapon.weaponId)) return undefined
  const { min, max } = dotPowerRange('poison-cloud')
  if (Number.isFinite(weapon.powerLevel) && weapon.powerLevel >= min && weapon.powerLevel <= max) return undefined
  return { kind: 'unsupported', target: 'equipment', message: `固定「毒の雲 I」はPower ${min}–${max}のみ対応（現在${weapon.powerLevel}）。範囲外は外挿しません。` }
}

export function observedMeleeComboTargetIssue(weapon: OwnedWeapon, scenario: Scenario): ReadinessIssue | undefined {
  if (!isObservedMeleeComboId(weapon.weaponId) || scenario.averageTargetsInReach === 1) return
  return {
    kind: 'constrained', target: 'scenario',
    message: '完全コンボの評価は単体対象に限ります。射程内の敵を1に設定してください。',
  }
}

export function observedMeleeComboUnsupportedReason(build: Build, scenario?: Scenario): string | undefined {
  if (!isObservedMeleeComboId(build.weapon.weaponId)) return undefined
  if (!hasObservedMeleeComboGrant(build.weapon.weaponId)) return 'UNSUPPORTED_COMBO_SOURCE: 対象のIdentity・ヒット列・固有効果のEvidenceが一致しません。'
  const powerIssue = fixedPoisonCloudPowerIssue(build.weapon)
  if (powerIssue) return `UNSUPPORTED_COMBO_POWER: ${powerIssue.message}`
  if (scenario) {
    if (observedMeleeComboTargetIssue(build.weapon, scenario)) return 'UNSUPPORTED_COMBO_TARGETS: 射程内の敵を1に設定してください。'
    const isolationIssue = isolatedChainsScenarioIssue(build.weapon, scenario)
    if (isolationIssue) return isolationIssue.message
  }
  const armorSpeed = build.armor && ARMORS[build.armor.armorId as ArmorId]?.meleeAttackSpeedBonus
  if ((armorSpeed !== undefined && armorSpeed !== 0) || build.artifacts.some((item) => item.artifactId === 'death-cap-mushroom')) {
    return 'UNSUPPORTED_COMBO_INTERACTION: 速度効果なしの完全コンボのみ評価できます。'
  }
  const fixed = fixedObservedMeleeComboEnchantments(build.weapon.weaponId)[0]
  if (fixed && build.enchantments.some((item) => item.enchantmentId === fixed.enchantmentId && item.source !== 'built-in')) {
    return 'UNSUPPORTED_COMBO_INTERACTION: 固定Enchantと同じ効果をスロットまたは金色に重複できません。'
  }
  const effect = build.enchantments.find((entry) => !allowsObservedComboEnchant(build.weapon.weaponId, entry.enchantmentId)
    && !(entry.source === 'built-in' && entry.enchantmentId === fixed?.enchantmentId))
  if (effect) return `UNSUPPORTED_COMBO_INTERACTION: ${effect.enchantmentId}と不均一ヒット列の組み合わせは未対応です。`
  if (build.armorEnchantments?.some((entry) => entry.enchantmentId === 'cowardice')) {
    return 'UNSUPPORTED_COMBO_INTERACTION: Cowardiceの発動時間とヒット列の対応は未検証です。'
  }
  return undefined
}
