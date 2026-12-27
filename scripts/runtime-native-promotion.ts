import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BOOTS_TIMING_SCOPE, calculateBootsNativeTiming } from '../src/domain/bootsNativeTiming.ts'
import {
  ADDITIONAL_ARTIFACT_TIMING_IDS, ADDITIONAL_ARTIFACT_TIMING_RESULTS, ADDITIONAL_ARTIFACT_TIMING_SCOPE,
  calculateAdditionalArtifactNativeTiming,
} from '../src/domain/additionalArtifactNativeTiming.ts'
import { ADDITIONAL_ARTIFACT_TIMING_GRANTS } from '../src/core/additionalArtifactNativeTiming.ts'
import { ARMOR_ARROW_PICKUP_IDS, ARMOR_ARROW_PICKUP_SCOPE, calculateArmorArrowPickupNative } from '../src/domain/armorArrowPickup.ts'
import { ARMOR_ARROW_PICKUP_GRANTS } from '../src/core/armorArrowPickup.ts'
import {
  ARMOR_DODGE_RECHARGE_IDS, ARMOR_DODGE_RECHARGE_SCOPE, ARMOR_DODGE_RECHARGE_TERMINAL, calculateArmorDodgeRechargeNative,
} from '../src/domain/armorDodgeRecharge.ts'
import { ARMOR_DODGE_RECHARGE_GRANTS } from '../src/core/armorDodgeRecharge.ts'
import {
  ARMOR_MAX_HEALTH_IDS, ARMOR_MAX_HEALTH_SCOPE, ARMOR_MAX_HEALTH_TERMINAL, calculateArmorMaxHealthNative,
} from '../src/domain/armorMaxHealth.ts'
import { ARMOR_MAX_HEALTH_GRANTS } from '../src/core/armorMaxHealth.ts'
import {
  QUALIFIED_ITEM_COOLDOWN_IDS, QUALIFIED_ITEM_COOLDOWN_SCOPE, QUALIFIED_ITEM_COOLDOWN_TERMINAL, calculateQualifiedItemCooldownNative,
} from '../src/domain/qualifiedItemCooldown.ts'
import { QUALIFIED_ITEM_COOLDOWN_GRANTS } from '../src/core/qualifiedItemCooldown.ts'
import {
  isReviewedRangedMagnitudeId, RANGED_CUSTOM_MAGNITUDE_MODES, RANGED_CUSTOM_MAGNITUDE_SCOPE,
  RANGED_CUSTOM_MAGNITUDE_TERMINAL, calculateRangedCustomMagnitudeNative,
} from '../src/domain/rangedCustomMagnitude.ts'
import { RANGED_CUSTOM_MAGNITUDE_GRANTS } from '../src/core/rangedCustomMagnitude.ts'
import {
  isMeleePrimaryLungeId, MELEE_PRIMARY_LUNGE_SCOPE, MELEE_PRIMARY_LUNGE_TERMINAL, calculateMeleePrimaryLungeNative,
} from '../src/domain/meleePrimaryLunge.ts'
import { MELEE_PRIMARY_LUNGE_GRANTS } from '../src/core/meleePrimaryLunge.ts'
import { GONG_SEARCH_RADIUS_GRANT } from '../src/core/gongSearchRadius.ts'
import { SHADOW_MANUAL_CANCEL_GRANT } from '../src/core/shadowManualCancel.ts'
import { TOME_DISTANCE_RELEASE_GRANT } from '../src/core/tomeDistanceRelease.ts'
import {
  GONG_SEARCH_RADIUS_FIELDS, GONG_SEARCH_RADIUS_SCOPE, GONG_SEARCH_RADIUS_TERMINAL, calculateGongSearchRadiusNative,
} from '../src/domain/gongSearchRadius.ts'
import {
  SHADOW_MANUAL_CANCEL_FIELDS, SHADOW_MANUAL_CANCEL_SCOPE, SHADOW_MANUAL_CANCEL_TERMINAL, calculateShadowManualCancelNative,
} from '../src/domain/shadowManualCancel.ts'
import {
  TOME_DISTANCE_RELEASE_FIELDS, TOME_DISTANCE_RELEASE_SCOPE, TOME_DISTANCE_RELEASE_TERMINAL, calculateTomeDistanceReleaseNative,
} from '../src/domain/tomeDistanceRelease.ts'
import bootSupport from '../research/runtime/artifact-native-timing-support.json' with { type: 'json' }
import {
  nativeContractSha256, requireConsistentBuildSources, requireNativeContract, verifyNativeHoldout,
  type BuildEvidence, type NativeClaim, type NativeContractReview, type NativeHoldout, type NativeResult, type ObservedNativeOutput,
} from '../src/research/deterministicNativeAdoption.ts'
import type { PromotionArtifact, PromotionBundle, PromotionRegressionResult } from '../src/research/runtimePromotion.ts'

import {
  enchantCompositionGrants, enchantCompositionModule, evaluateEnchantComposition, normalizeEnchantEvidence, requireEnchantCompositionGrant,
} from './enchant-composition-promotion.ts'

import {
  emeraldCompositionGrants, emeraldCompositionModule, evaluateEmeraldComposition, normalizeEmeraldEvidence, requireEmeraldCompositionGrant,
} from './emerald-composition-promotion.ts'

import {
  soulCompositionGrants, soulCompositionModule, evaluateSoulCompositionEvidence, normalizeSoulEvidence, requireSoulCompositionGrant,
} from './soul-composition-promotion.ts'

import {
  cooldownCompositionGrants, cooldownCompositionModule, evaluateCooldownCompositionEvidence, normalizeCooldownEvidence, requireCooldownCompositionGrant,
} from './cooldown-composition-promotion.ts'

import {
  damageCompositionGrants, damageCompositionModule, evaluateDamageCompositionEvidence, normalizeDamageEvidence, requireDamageCompositionGrant,
} from './damage-composition-promotion.ts'

import {
  recoveryCompositionGrants, recoveryCompositionModule, evaluateRecoveryCompositionEvidence, normalizeRecoveryEvidence, requireRecoveryCompositionGrant,
} from './recovery-composition-promotion.ts'

const root = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)))
export const nativeRegistryPath = 'research/runtime/deterministic-native-adoption.json'
const bootsModule = 'src/core/bootsNativeTiming.ts'
const additionalModule = 'src/core/additionalArtifactNativeTiming.ts'
const armorArrowModule = 'src/core/armorArrowPickup.ts'
const armorDodgeModule = 'src/core/armorDodgeRecharge.ts'
const armorMaxHealthModule = 'src/core/armorMaxHealth.ts'
const qualifiedCooldownModule = 'src/core/qualifiedItemCooldown.ts'
const rangedMagnitudeModule = 'src/core/rangedCustomMagnitude.ts'
const meleeLungeModule = 'src/core/meleePrimaryLunge.ts'
const gongSearchRadiusModule = 'src/core/gongSearchRadius.ts'
const shadowManualCancelModule = 'src/core/shadowManualCancel.ts'
const tomeDistanceReleaseModule = 'src/core/tomeDistanceRelease.ts'
const bootsSupportPath = 'research/runtime/artifact-native-timing-support.json'
const additionalSupportPath = 'research/runtime/additional-artifact-timing-support.json'
const armorArrowSupportPath = 'research/runtime/armor-arrow-pickup-support.json'
const armorDodgeSupportPath = 'research/runtime/armor-dodge-recharge-support.json'
const armorMaxHealthSupportPath = 'research/runtime/armor-max-health-support.json'
const powerReplayPath = 'research/native/ranged-final-20261101/verification.json'
const qualifiedCooldownSupportPath = 'research/runtime/qualified-item-cooldown-support.json'
const rangedMagnitudeSupportPath = 'research/runtime/ranged-custom-magnitude-support.json'
const meleeLungeSupportPath = 'research/runtime/melee-primary-lunge-support.json'
const gongSearchRadiusSupportPath = 'research/runtime/gong-search-radius-support.json'
const shadowManualCancelSupportPath = 'research/runtime/shadow-manual-cancel-support.json'
const tomeDistanceReleaseSupportPath = 'research/runtime/tome-distance-release-support.json'
const referenceFiles = ['src/domain/artifactNativeTiming.ts', 'research/domain/artifact-native-timing.json']
const recoveryInventoryDependencies = [
  'src/core/purpose/recoveryCompositionSupport.ts', 'src/core/purpose/enchantComposition.ts',
  'src/core/purpose/enchantCompositionSupport.ts', 'src/domain/enchantComposition.ts',
  'research/runtime/enchant-composition-support.json', 'src/core/purpose/purposeLoadouts.ts',
  'src/core/purpose/inventoryPurpose.ts', 'src/core/purpose/inventoryPurposeSupport.ts',
  'src/screens/InventoryRecoveryComposition.tsx', 'src/screens/InventoryPurposePage.tsx', 'src/screens/cardPurposePresentation.ts',
  'src/data/enchantmentCatalog.ts', 'src/data/equipmentCatalog.ts', 'src/domain/equipmentCardEffects.ts',
  'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts',
]
const damageInventoryDependencies = [
  'src/core/purpose/damageCompositionSupport.ts', 'src/core/purpose/enchantComposition.ts',
  'src/core/purpose/enchantCompositionSupport.ts', 'src/domain/enchantComposition.ts',
  'research/runtime/enchant-composition-support.json', 'src/core/purpose/purposeLoadouts.ts',
  'src/core/purpose/inventoryPurpose.ts', 'src/core/purpose/inventoryPurposeSupport.ts',
  'src/screens/InventoryDamageComposition.tsx', 'src/screens/InventoryPurposePage.tsx', 'src/screens/cardPurposePresentation.ts',
  'src/data/enchantmentCatalog.ts', 'src/data/equipmentCatalog.ts', 'src/domain/equipmentCardEffects.ts',
  'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts',
]
const cooldownInventoryDependencies = [
  'src/core/purpose/cooldownCompositionSupport.ts', 'src/core/purpose/enchantComposition.ts',
  'src/core/purpose/enchantCompositionSupport.ts', 'src/domain/enchantComposition.ts',
  'research/runtime/enchant-composition-support.json', 'src/core/purpose/purposeLoadouts.ts',
  'src/core/purpose/inventoryPurpose.ts', 'src/core/purpose/inventoryPurposeSupport.ts',
  'src/screens/InventoryCooldownComposition.tsx', 'src/screens/InventoryPurposePage.tsx', 'src/screens/cardPurposePresentation.ts',
  'src/data/enchantmentCatalog.ts', 'src/data/equipmentCatalog.ts', 'src/domain/equipmentCardEffects.ts',
  'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts',
]
const soulInventoryDependencies = [
  'src/core/purpose/soulCompositionSupport.ts', 'src/core/purpose/enchantComposition.ts',
  'src/core/purpose/enchantCompositionSupport.ts', 'src/domain/enchantComposition.ts',
  'research/runtime/enchant-composition-support.json', 'src/core/purpose/purposeLoadouts.ts',
  'src/core/purpose/inventoryPurpose.ts', 'src/core/purpose/inventoryPurposeSupport.ts',
  'src/screens/InventorySoulComposition.tsx', 'src/screens/InventoryPurposePage.tsx', 'src/screens/cardPurposePresentation.ts',
  'src/data/enchantmentCatalog.ts', 'src/data/equipmentCatalog.ts', 'src/domain/equipmentCardEffects.ts',
  'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts',
]
const emeraldInventoryDependencies = [
  'src/core/purpose/emeraldCompositionSupport.ts', 'src/core/purpose/enchantComposition.ts',
  'src/core/purpose/enchantCompositionSupport.ts', 'src/domain/enchantComposition.ts',
  'research/runtime/enchant-composition-support.json', 'src/core/purpose/purposeLoadouts.ts',
  'src/core/purpose/inventoryPurpose.ts', 'src/core/purpose/inventoryPurposeSupport.ts',
  'src/screens/InventoryEmeraldComposition.tsx', 'src/screens/InventoryPurposePage.tsx', 'src/screens/cardPurposePresentation.ts',
  'src/data/enchantmentCatalog.ts', 'src/data/equipmentCatalog.ts', 'src/domain/equipmentCardEffects.ts',
  'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts',
  'e2e/emerald-upgrade-composition.cases.ts',
]
const enchantInventoryDependencies = [
  'src/core/purpose/enchantCompositionSupport.ts', 'src/core/purpose/purposeLoadouts.ts',
  'src/components/InventoryReadinessPanel.tsx', 'src/screens/InventoryEnchantComposition.tsx',
  'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts',
  'src/data/enchantmentCatalog.ts', 'src/data/equipmentCatalog.ts',
]

interface NativeAdoptionRegistry {
  readonly schemaVersion: 1
  readonly builds: readonly PromotionArtifact[]
  readonly claims: readonly NativeClaim[]
}

interface ProductRegression extends PromotionRegressionResult {
  readonly native?: {
    readonly claimContractSha256: string
    readonly author: string
    readonly harness: 'playwright'
    readonly passedAt: string
    readonly testsPassed: number
    readonly spec: PromotionArtifact
    readonly testedArtifacts: readonly PromotionArtifact[]
  }
}

export function readPromotionPin(pin: PromotionArtifact): Buffer {
  assert(/^[a-f0-9]{64}$/.test(pin.sha256) && !path.isAbsolute(pin.path)
    && !pin.path.includes('\\') && !pin.path.includes('..'), `Invalid promotion artifact pin: ${pin.path}`)
  const realPath = fs.realpathSync(path.join(root, pin.path))
  assert(realPath.startsWith(`${root}${path.sep}`), `Promotion artifact escapes the repository: ${pin.path}`)
  const contents = fs.readFileSync(realPath)
  assert.equal(createHash('sha256').update(contents).digest('hex'), pin.sha256, `${pin.path}: artifact drift`)
  return contents
}

function fromBinary32(bits: unknown) {
  if (bits === undefined) return undefined
  assert(typeof bits === 'string' && /^[a-f0-9]{8}$/.test(bits), 'Invalid holdout binary32 encoding')
  return Buffer.from(bits, 'hex').readFloatBE()
}

type HoldoutInput = Readonly<Partial<Record<string, unknown>>>

function timingRequest(claim: NativeClaim, input: HoldoutInput) {
  assert(claim.contract.scope.artifactId, `${claim.id}: Artifact identity is required`)
  assert(claim.contract.output.format === 'binary32' && claim.contract.output.unit === 'seconds', `${claim.id}: output type or unit mismatch`)
  const numeric = ['internalPowerBits', 'statusDurationMagnitudeBits', 'statusDurationMagnitude', 'multiplierBits', 'multiplier', 'overrideSecondsBits', 'overrideSeconds']
  assert(Object.keys(input).every((name) => Object.hasOwn(BOOTS_TIMING_SCOPE, name) || numeric.includes(name)), 'Unrecognized holdout input')
  const decode = (field: string) => {
    const bits = `${field}Bits`
    assert(!(Object.hasOwn(input, field) && Object.hasOwn(input, bits)), `${claim.id}: duplicate holdout encoding for ${field}`)
    return Object.hasOwn(input, field) ? input[field] : fromBinary32(input[bits])
  }
  return {
    ...claim.contract.scope,
    ...Object.fromEntries(Object.keys(BOOTS_TIMING_SCOPE)
      .filter((name) => Object.hasOwn(input, name)).map((name) => [name, input[name]])),
    internalPowerBits: input.internalPowerBits,
    statusDurationMagnitude: decode('statusDurationMagnitude'),
    cooldown: { multiplier: decode('multiplier'), overrideSeconds: decode('overrideSeconds') },
  }
}

type TimingOutput = ReturnType<typeof calculateBootsNativeTiming>['customDuration'] | ReturnType<typeof calculateAdditionalArtifactNativeTiming>['durationInput']

function observedTiming(claim: NativeClaim, output: TimingOutput, terminals: Readonly<Record<string, string>>): ObservedNativeOutput {
  if (output.state !== 'known') return { state: output.state }
  const bits = Buffer.alloc(4)
  bits.writeFloatBE(output.seconds)
  assert('consumer' in output, `${claim.id}: Application result has no terminal`)
  const terminal = terminals[output.consumer]
  assert(terminal, `${claim.id}: unmapped Application terminal ${output.consumer}`)
  return { state: 'known', terminal, bits: bits.toString('hex') }
}

const inputFields = {
  durationInput: ['internalPowerBits'],
  customDuration: ['internalPowerBits', 'statusDurationMagnitude'],
  cooldownCandidate: ['cooldown.multiplier', 'cooldown.overrideSeconds'],
}

function evaluateBoots(claim: NativeClaim, input: HoldoutInput) {
  const { resultKey, exportName } = claim.contract.consumer
  assert(exportName === 'calculateBootsTiming' && (resultKey === 'customDuration' || resultKey === 'cooldownGetter'), `${claim.id}: unknown consumer result`)
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name),
    inputFields[resultKey === 'cooldownGetter' ? 'cooldownCandidate' : resultKey], `${claim.id}: input names or order mismatch`)
  return observedTiming(claim, calculateBootsNativeTiming(timingRequest(claim, input))[resultKey], {
    'positive-status-duration-on-owner': 'status-duration-mod-calculation-return',
    'ordinary-item-getter': 'ordinary-item-cooldown-getter-return',
  })
}

function evaluateAdditionalArtifact(claim: NativeClaim, input: HoldoutInput) {
  const { resultKey, exportName } = claim.contract.consumer
  const key = ADDITIONAL_ARTIFACT_TIMING_RESULTS.find((candidate) => candidate === resultKey)
  assert(key && exportName === 'calculateAdditionalArtifactTiming', `${claim.id}: unknown consumer result`)
  assert.deepEqual(claim.contract.inputs.map(({ name }) => name), inputFields[key], `${claim.id}: input names or order mismatch`)
  const request = timingRequest(claim, input)
  if (request.artifactId !== claim.contract.scope.artifactId) return { state: 'unsupported' as const }
  return observedTiming(claim, calculateAdditionalArtifactNativeTiming(request)[key], {
    'ordinary-item-getter': 'ordinary-item-cooldown-getter-return',
    'shadow-activation-saved-candidate': 'shadow-initial-cooldown-candidate-store',
    'self-effect-spec': 'shadow-self-effect-spec-duration',
    'positive-status-duration-on-owner': 'shadow-positive-custom-duration-return',
    'target-debuff-spec': 'gong-target-debuff-spec-duration',
    'negative-status-duration-on-target': 'gong-negative-custom-duration-return',
    'owner-maintenance-timer': 'tome-maintenance-timer-rate-argument',
    'spawned-shield-actor-effect-timer': 'shield-actor-duration-write',
  })
}

function evaluateArmorArrowPickup(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(contract.scope.armorId && contract.consumer.exportName === 'calculateArmorArrowPickup'
    && contract.consumer.resultKey === 'arrows' && contract.output.format === 'int32' && contract.output.unit === 'arrows',
  `${claim.id}: unknown Armor pickup consumer or output`)
  assert.deepEqual(contract.inputs.map(({ name }) => name), ['afterBaseBeforeBonus'], `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name) || name === 'afterBaseBeforeBonus'), 'Unrecognized holdout input')
  const request = { ...contract.scope, ...input }
  if (request.armorId !== contract.scope.armorId) return { state: 'unsupported' }
  const output = calculateArmorArrowPickupNative(request)
  if (output.state !== 'known') return { state: output.state }
  const bits = Buffer.alloc(4)
  bits.writeInt32BE(output.arrows)
  return { state: 'known', terminal: output.terminal, bits: bits.toString('hex') }
}

function evaluateArmorDodgeRecharge(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(contract.scope.armorId && contract.consumer.exportName === 'calculateArmorDodgeRecharge'
    && contract.consumer.resultKey === 'seconds' && contract.output.format === 'binary32'
    && contract.output.unit === 'seconds' && contract.terminal === ARMOR_DODGE_RECHARGE_TERMINAL,
  `${claim.id}: unknown Armor dodge recharge consumer or output`)
  const fields = ['baseSeconds', 'soleId19ModifierConfirmed', 'rechargeWriteConfirmed']
  assert.deepEqual(contract.inputs.map(({ name }) => name), fields, `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name)
    || fields.includes(name) || name === 'baseSecondsBits'), 'Unrecognized holdout input')
  assert(!(Object.hasOwn(input, 'baseSeconds') && Object.hasOwn(input, 'baseSecondsBits')), 'Duplicate binary32 seconds input')
  const request = { ...contract.scope, ...input }
  if (request.armorId !== contract.scope.armorId) return { state: 'unsupported' }
  const output = calculateArmorDodgeRechargeNative({
    ...request,
    baseSeconds: Object.hasOwn(input, 'baseSeconds') ? input.baseSeconds : fromBinary32(input.baseSecondsBits),
  })
  if (output.state !== 'known') return { state: output.state }
  const bits = Buffer.alloc(4)
  bits.writeFloatBE(output.seconds)
  return { state: 'known', terminal: output.terminal, bits: bits.toString('hex') }
}

function evaluateArmorMaxHealth(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(contract.scope.armorId && contract.consumer.exportName === 'calculateArmorMaxHealth'
    && contract.consumer.resultKey === 'hp' && contract.output.format === 'binary32' && contract.output.unit === 'hp'
    && contract.terminal === ARMOR_MAX_HEALTH_TERMINAL, `${claim.id}: unknown Armor MaxHealth consumer or output`)
  const fields = ['internalPowerBits', 'provider', 'baseHp', 'soleMaxHealthEffectConfirmed', 'targetWriteConfirmed']
  assert.deepEqual(contract.inputs.map(({ name }) => name), fields, `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name)
    || fields.includes(name) || name === 'baseHpBits'), 'Unrecognized holdout input')
  assert(!(Object.hasOwn(input, 'baseHp') && Object.hasOwn(input, 'baseHpBits')), 'Duplicate binary32 HP input')
  const request = { ...contract.scope, ...input }
  if (request.armorId !== contract.scope.armorId) return { state: 'unsupported' }
  const output = calculateArmorMaxHealthNative({
    ...request,
    baseHp: Object.hasOwn(input, 'baseHp') ? input.baseHp : fromBinary32(input.baseHpBits),
  })
  if (output.state !== 'known') return { state: output.state }
  const bits = Buffer.alloc(4)
  bits.writeFloatBE(output.hp)
  return { state: 'known', terminal: output.terminal, bits: bits.toString('hex') }
}

const qualifiedCooldownInputs = ['baseMultiplier', 'divisionRecords', 'otherOperationsAbsent', 'singleChannelConfirmed']

function evaluateQualifiedItemCooldown(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(contract.scope.artifactId && contract.consumer.exportName === 'calculateQualifiedItemCooldown'
    && contract.consumer.resultKey === 'multiplier' && contract.output.format === 'binary32'
    && contract.output.unit === 'dimensionless' && contract.terminal === QUALIFIED_ITEM_COOLDOWN_TERMINAL,
  `${claim.id}: unknown qualified cooldown consumer or output`)
  assert.deepEqual(contract.inputs.map(({ name }) => name), qualifiedCooldownInputs, `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name)
    || qualifiedCooldownInputs.includes(name) || name === 'baseMultiplierBits'), 'Unrecognized holdout input')
  assert(!(Object.hasOwn(input, 'baseMultiplier') && Object.hasOwn(input, 'baseMultiplierBits')), 'Duplicate binary32 base input')
  const request = { ...contract.scope, ...input }
  if (request.artifactId !== contract.scope.artifactId) return { state: 'unsupported' }
  const records = Array.isArray(input.divisionRecords) ? input.divisionRecords.map((record: unknown) => {
    if (!record || typeof record !== 'object' || !('magnitudeBits' in record)) return record
    assert(!Object.hasOwn(record, 'magnitude'), 'Duplicate binary32 magnitude input')
    const { magnitudeBits, ...fields } = record
    return { ...fields, magnitude: fromBinary32(magnitudeBits) }
  }) : input.divisionRecords
  const output = calculateQualifiedItemCooldownNative({
    ...request,
    baseMultiplier: Object.hasOwn(input, 'baseMultiplier') ? input.baseMultiplier : fromBinary32(input.baseMultiplierBits),
    divisionRecords: records,
  })
  if (output.state !== 'known') return { state: output.state }
  const bits = Buffer.alloc(4)
  bits.writeFloatBE(output.multiplier)
  return { state: 'known', terminal: output.terminal, bits: bits.toString('hex') }
}

function evaluateRangedMagnitude(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(isReviewedRangedMagnitudeId(contract.scope.rangedId) && contract.consumer.exportName === 'calculateRangedCustomMagnitude'
    && contract.consumer.resultKey === 'signedMagnitude' && contract.output.format === 'binary32'
    && contract.output.unit === 'damage' && contract.terminal === RANGED_CUSTOM_MAGNITUDE_TERMINAL,
  `${claim.id}: unknown Ranged magnitude consumer or output`)
  const fields = ['mode', 'internalPowerBits', 'provider', 'projectile', 'powerEffect', 'attributes']
  assert.deepEqual(contract.inputs.map(({ name }) => name), fields, `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name) || fields.includes(name)), 'Unrecognized holdout input')
  const request = { ...contract.scope, ...input }
  if (request.rangedId !== contract.scope.rangedId) return { state: 'unsupported' }
  const output = calculateRangedCustomMagnitudeNative(request)
  if (output.state !== 'known') return { state: output.state }
  return { state: 'known', terminal: output.terminal, bits: output.bits }
}

function evaluateMeleeLunge(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(isMeleePrimaryLungeId(contract.scope.meleeId) && contract.consumer.exportName === 'calculateMeleePrimaryLunge'
    && contract.consumer.resultKey === 'signedMagnitude' && contract.output.format === 'binary32'
    && contract.output.unit === 'damage' && contract.terminal === MELEE_PRIMARY_LUNGE_TERMINAL,
  `${claim.id}: unknown Melee Lunge consumer or output`)
  const fields = ['internalPowerBits', 'provider', 'attack', 'powerEffect', 'attributes']
  if (contract.scope.meleeId === 'truthseeker') fields.push('targetHealthBits', 'targetMaxHealthBits')
  assert.deepEqual(contract.inputs.map(({ name }) => name), fields, `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name) || fields.includes(name)), 'Unrecognized holdout input')
  const request = { ...contract.scope, ...input }
  if (request.meleeId !== contract.scope.meleeId) return { state: 'unsupported' }
  const output = calculateMeleePrimaryLungeNative(request)
  if (output.state !== 'known') return { state: output.state }
  return { state: 'known', terminal: output.terminal, bits: output.bits }
}

function evaluateShadowManualCancel(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(contract.scope.artifactId === SHADOW_MANUAL_CANCEL_SCOPE.artifactId
    && contract.consumer.exportName === 'calculateShadowManualCancel' && contract.consumer.resultKey === 'seconds'
    && contract.output.format === 'binary32' && contract.output.unit === 'seconds'
    && contract.terminal === SHADOW_MANUAL_CANCEL_TERMINAL, `${claim.id}: unknown Shadow manual cancel consumer or output`)
  assert.deepEqual(contract.inputs.map(({ name }) => name), [...SHADOW_MANUAL_CANCEL_FIELDS], `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name)
    || SHADOW_MANUAL_CANCEL_FIELDS.some((field) => field === name)), 'Unrecognized holdout input')
  const output = calculateShadowManualCancelNative({ ...contract.scope, ...input })
  if (output.state !== 'known') return { state: output.state }
  const bits = Buffer.alloc(4)
  bits.writeFloatBE(output.seconds)
  return { state: 'known', terminal: output.terminal, bits: bits.toString('hex') }
}

function evaluateGongSearchRadius(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(contract.scope.artifactId === GONG_SEARCH_RADIUS_SCOPE.artifactId
    && contract.consumer.exportName === 'calculateGongSearchRadius' && contract.consumer.resultKey === 'radius'
    && contract.output.format === 'binary32' && contract.output.unit === 'native-distance'
    && contract.terminal === GONG_SEARCH_RADIUS_TERMINAL, `${claim.id}: unknown Gong search radius consumer or output`)
  assert.deepEqual(contract.inputs.map(({ name }) => name), [...GONG_SEARCH_RADIUS_FIELDS], `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name)
    || GONG_SEARCH_RADIUS_FIELDS.some((field) => field === name)), 'Unrecognized holdout input')
  const output = calculateGongSearchRadiusNative({ ...contract.scope, ...input })
  if (output.state !== 'known') return { state: output.state }
  const bits = Buffer.alloc(4)
  bits.writeFloatBE(output.radius)
  return { state: 'known', terminal: output.terminal, bits: bits.toString('hex') }
}

function evaluateTomeDistanceRelease(claim: NativeClaim, input: HoldoutInput): ObservedNativeOutput {
  const { contract } = claim
  assert(contract.scope.artifactId === TOME_DISTANCE_RELEASE_SCOPE.artifactId
    && contract.consumer.exportName === 'calculateTomeDistanceRelease' && contract.consumer.resultKey === 'removalRequested'
    && contract.output.format === 'boolean' && contract.output.unit === 'release-request'
    && contract.terminal === TOME_DISTANCE_RELEASE_TERMINAL, `${claim.id}: unknown Tome distance release consumer or output`)
  assert.deepEqual(contract.inputs.map(({ name }) => name), [...TOME_DISTANCE_RELEASE_FIELDS], `${claim.id}: input names or order mismatch`)
  assert(Object.keys(input).every((name) => Object.hasOwn(contract.scope, name)
    || TOME_DISTANCE_RELEASE_FIELDS.some((field) => field === name)), 'Unrecognized holdout input')
  const output = calculateTomeDistanceReleaseNative({ ...contract.scope, ...input })
  if (output.state !== 'known') return { state: output.state }
  return { state: 'known', terminal: output.terminal, bits: output.removalRequested ? '00000001' : '00000000' }
}

export function requireNativeProductRegression(claim: NativeClaim, regression: ProductRegression, bundle?: PromotionBundle) {
  if (regression.status !== 'passed') {
    assert(!regression.native && !bundle, `${claim.id}: unpassed Product regression cannot carry a promotion`)
    return
  }
  const evidence = claim.evidence
  assert(claim.decision.outcome === 'accepted' && evidence && bundle, `${claim.id}: passed Product regression needs accepted Native evidence and an atomic bundle`)
  const record = regression.native
  assert(record && regression.targetId === claim.id && regression.gameVersion === claim.contract.scope.gameVersion
    && record.claimContractSha256 === nativeContractSha256(claim.contract), `${claim.id}: Product regression contract mismatch`)
  const contractReview = JSON.parse(readPromotionPin(evidence.contractReview).toString()) as NativeContractReview
  assert(record.author.trim() && ![evidence.implementer, evidence.verifier, contractReview.verifier].includes(record.author),
    `${claim.id}: Product regression must have independent authorship`)
  assert(Number.isFinite(Date.parse(record.passedAt)) && Number.isInteger(record.testsPassed) && record.testsPassed > 0,
    `${claim.id}: Product regression has no run result`)
  const researchArtifacts = [evidence.oracle, evidence.holdout, evidence.result, evidence.contractReview, ...evidence.evaluator]
  assert(regression.sourceRef === record.spec.path
    && researchArtifacts.every((pin) => record.spec.path !== pin.path && record.spec.sha256 !== pin.sha256),
    `${claim.id}: Product regression reuses Native validation evidence`)
  assert(record.harness === 'playwright' && /^e2e\/[a-z0-9][\w.-]*\.spec\.ts$/.test(record.spec.path),
    `${claim.id}: Product regression must be a Playwright e2e spec`)
  assert.deepEqual(bundle.artifacts.regression, record.spec, `${claim.id}: regression bundle pin mismatch`)
  assert(bundle.artifacts.runtime.path === claim.contract.consumer.module, `${claim.id}: Product consumer bundle mismatch`)
  const productArtifacts = [bundle.artifacts.runtime, bundle.artifacts['support-manifest'], bundle.artifacts.explanation, bundle.artifacts.coverage]
  assert(new Set([...productArtifacts, record.spec].map(({ path }) => path)).size === 5, `${claim.id}: atomic artifacts must use distinct paths`)
  assert(new Set(record.testedArtifacts.map(({ path }) => path)).size === record.testedArtifacts.length
    && [...productArtifacts, ...evidence.evaluator].every((expected) => record.testedArtifacts
      .some((actual) => actual.path === expected.path && actual.sha256 === expected.sha256)),
  `${claim.id}: tested Product artifacts mismatch`)
  for (const pin of [...record.testedArtifacts, record.spec]) readPromotionPin(pin)
}

function requireBootsGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === bootsSupportPath, `${claim.id}: Boots support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  assert(support.schemaVersion === 1 && Object.keys(BOOTS_TIMING_SCOPE).every((key) => Object.hasOwn(support, key)
    && support[key] === claim.contract.scope[key as keyof typeof BOOTS_TIMING_SCOPE])
    && support.surface === claim.contract.consumer.surface && support.claims[claim.contract.consumer.resultKey] === claim.id,
    `${claim.id}: support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, Object.values(bootSupport.claims))
}

function requireConditionalCoverage(claim: NativeClaim, bundle: PromotionBundle, granted: readonly string[]) {
  const coverage = JSON.parse(readPromotionPin(bundle.artifacts.coverage).toString())
  assert(coverage.schemaVersion === 1 && coverage.surface === claim.contract.consumer.surface
    && Array.isArray(coverage.claims) && coverage.catalogEquipmentAdded === 0 && coverage.observedInputsRemoved === 0,
    `${claim.id}: claim coverage must stay within the conditional calculator`)
  assert.deepEqual([...coverage.claims].sort(), [...granted].sort(), `${claim.id}: coverage and granted claims disagree`)
}

function requireAdditionalArtifactGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === additionalSupportPath, `${claim.id}: Artifact timing support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  const key = claim.contract.consumer.resultKey
  const scope = claim.contract.scope
  const matching = ADDITIONAL_ARTIFACT_TIMING_GRANTS.find((entry) => entry.id === scope.artifactId)
  const grantKey = ADDITIONAL_ARTIFACT_TIMING_RESULTS.find((candidate) => candidate === key)
  assert(support.schemaVersion === 1 && Object.keys(ADDITIONAL_ARTIFACT_TIMING_SCOPE)
    .every((name) => support[name] === scope[name as keyof typeof ADDITIONAL_ARTIFACT_TIMING_SCOPE])
    && support.surface === claim.contract.consumer.surface && grantKey && matching?.outputs[grantKey]?.claimId === claim.id,
  `${claim.id}: support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, ADDITIONAL_ARTIFACT_TIMING_GRANTS.flatMap((entry) =>
    Object.values(entry.outputs).map((output) => output.claimId)))
}

function requireArmorArrowGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === armorArrowSupportPath, `${claim.id}: Armor pickup support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  const scope = claim.contract.scope
  assert(support.schemaVersion === 1 && Object.keys(ARMOR_ARROW_PICKUP_SCOPE)
    .every((key) => support[key] === scope[key as keyof typeof ARMOR_ARROW_PICKUP_SCOPE])
    && support.surface === claim.contract.consumer.surface
    && ARMOR_ARROW_PICKUP_GRANTS.some((grant) => grant.id === scope.armorId && grant.claimId === claim.id),
  `${claim.id}: Armor pickup support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, ARMOR_ARROW_PICKUP_GRANTS.map(({ claimId }) => claimId))
}

function requireArmorDodgeGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === armorDodgeSupportPath, `${claim.id}: Armor dodge support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  const scope = claim.contract.scope
  assert(support.schemaVersion === 1 && Object.entries(ARMOR_DODGE_RECHARGE_SCOPE)
    .every(([key, value]) => support[key] === value && scope[key as keyof typeof ARMOR_DODGE_RECHARGE_SCOPE] === value)
    && support.surface === claim.contract.consumer.surface
    && ARMOR_DODGE_RECHARGE_GRANTS.some((grant) => grant.id === scope.armorId && grant.claimId === claim.id),
  `${claim.id}: Armor dodge support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, ARMOR_DODGE_RECHARGE_GRANTS.map(({ claimId }) => claimId))
}

function requireArmorMaxHealthGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === armorMaxHealthSupportPath, `${claim.id}: Armor MaxHealth support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  const scope = claim.contract.scope
  assert(support.schemaVersion === 1 && Object.entries(ARMOR_MAX_HEALTH_SCOPE)
    .every(([key, value]) => support[key] === value && scope[key as keyof typeof ARMOR_MAX_HEALTH_SCOPE] === value)
    && support.surface === claim.contract.consumer.surface
    && ARMOR_MAX_HEALTH_GRANTS.some((grant) => grant.id === scope.armorId && grant.claimId === claim.id),
  `${claim.id}: Armor MaxHealth support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, ARMOR_MAX_HEALTH_GRANTS.map(({ claimId }) => claimId))
}

function requireQualifiedCooldownGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === qualifiedCooldownSupportPath, `${claim.id}: cooldown support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  const scope = claim.contract.scope
  assert(support.schemaVersion === 1 && Object.entries(QUALIFIED_ITEM_COOLDOWN_SCOPE)
    .every(([key, value]) => support[key] === value && scope[key as keyof typeof QUALIFIED_ITEM_COOLDOWN_SCOPE] === value)
    && support.surface === claim.contract.consumer.surface
    && QUALIFIED_ITEM_COOLDOWN_GRANTS.some((grant) => grant.id === scope.artifactId && grant.claimId === claim.id),
  `${claim.id}: support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, QUALIFIED_ITEM_COOLDOWN_GRANTS.map(({ claimId }) => claimId))
}

function requireRangedMagnitudeGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === rangedMagnitudeSupportPath, `${claim.id}: Ranged support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  const scope = claim.contract.scope
  assert(support.schemaVersion === 1 && Object.entries(RANGED_CUSTOM_MAGNITUDE_SCOPE)
    .every(([key, value]) => support[key] === value && scope[key as keyof typeof RANGED_CUSTOM_MAGNITUDE_SCOPE] === value)
    && support.surface === claim.contract.consumer.surface
    && RANGED_CUSTOM_MAGNITUDE_GRANTS.some((grant) => grant.id === scope.rangedId && grant.claimId === claim.id),
  `${claim.id}: Ranged support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, RANGED_CUSTOM_MAGNITUDE_GRANTS.map(({ claimId }) => claimId))
}

function requireMeleeLungeGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === meleeLungeSupportPath, `${claim.id}: Melee support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  const scope = claim.contract.scope
  assert(support.schemaVersion === 1 && Object.entries(MELEE_PRIMARY_LUNGE_SCOPE)
    .every(([key, value]) => support[key] === value && scope[key as keyof typeof MELEE_PRIMARY_LUNGE_SCOPE] === value)
    && support.surface === claim.contract.consumer.surface
    && MELEE_PRIMARY_LUNGE_GRANTS.some((grant) => grant.id === scope.meleeId && grant.claimId === claim.id),
  `${claim.id}: Melee support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, MELEE_PRIMARY_LUNGE_GRANTS.map(({ claimId }) => claimId))
}

function requireShadowManualCancelGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === shadowManualCancelSupportPath, `${claim.id}: Shadow support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  assert(support.schemaVersion === 1 && Object.entries(SHADOW_MANUAL_CANCEL_SCOPE)
    .every(([key, value]) => support[key] === value && claim.contract.scope[key as keyof typeof SHADOW_MANUAL_CANCEL_SCOPE] === value)
    && support.surface === claim.contract.consumer.surface && SHADOW_MANUAL_CANCEL_GRANT?.claimId === claim.id,
  `${claim.id}: support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, [claim.id])
}

function requireGongSearchRadiusGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === gongSearchRadiusSupportPath, `${claim.id}: Gong support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  assert(support.schemaVersion === 1 && Object.entries(GONG_SEARCH_RADIUS_SCOPE)
    .every(([key, value]) => support[key] === value && claim.contract.scope[key as keyof typeof GONG_SEARCH_RADIUS_SCOPE] === value)
    && support.surface === claim.contract.consumer.surface && GONG_SEARCH_RADIUS_GRANT?.claimId === claim.id,
  `${claim.id}: support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, [claim.id])
}

function requireTomeDistanceReleaseGrant(claim: NativeClaim, bundle: PromotionBundle) {
  assert(bundle.artifacts['support-manifest'].path === tomeDistanceReleaseSupportPath, `${claim.id}: Tome support manifest mismatch`)
  const support = JSON.parse(readPromotionPin(bundle.artifacts['support-manifest']).toString())
  assert(support.schemaVersion === 1 && Object.entries(TOME_DISTANCE_RELEASE_SCOPE)
    .every(([key, value]) => support[key] === value && claim.contract.scope[key as keyof typeof TOME_DISTANCE_RELEASE_SCOPE] === value)
    && support.surface === claim.contract.consumer.surface && TOME_DISTANCE_RELEASE_GRANT?.claimId === claim.id,
  `${claim.id}: support manifest binding mismatch`)
  requireConditionalCoverage(claim, bundle, [claim.id])
}

const adapters = new Map([
  [recoveryCompositionModule, {
    evaluate: evaluateRecoveryCompositionEvidence,
    evaluatorFiles: ['src/domain/recoveryComposition.ts'],
    requireGrant: (claim: NativeClaim, bundle: PromotionBundle) => requireRecoveryCompositionGrant(claim, bundle, requireConditionalCoverage),
  }],
  [damageCompositionModule, {
    evaluate: evaluateDamageCompositionEvidence,
    evaluatorFiles: ['src/domain/damageComposition.ts'],
    requireGrant: (claim: NativeClaim, bundle: PromotionBundle) => requireDamageCompositionGrant(claim, bundle, requireConditionalCoverage),
  }],
  [cooldownCompositionModule, {
    evaluate: evaluateCooldownCompositionEvidence,
    evaluatorFiles: ['src/domain/cooldownComposition.ts'],
    requireGrant: (claim: NativeClaim, bundle: PromotionBundle) => requireCooldownCompositionGrant(claim, bundle, requireConditionalCoverage, readPromotionPin),
  }],
  [soulCompositionModule, {
    evaluate: evaluateSoulCompositionEvidence,
    evaluatorFiles: ['src/domain/soulComposition.ts'],
    requireGrant: (claim: NativeClaim, bundle: PromotionBundle) => requireSoulCompositionGrant(claim, bundle, requireConditionalCoverage),
  }],
  [emeraldCompositionModule, {
    evaluate: evaluateEmeraldComposition,
    evaluatorFiles: ['src/domain/emeraldComposition.ts'],
    requireGrant: (claim: NativeClaim, bundle: PromotionBundle) => requireEmeraldCompositionGrant(claim, bundle, requireConditionalCoverage),
  }],
  [enchantCompositionModule, {
    evaluate: evaluateEnchantComposition,
    evaluatorFiles: ['src/domain/enchantComposition.ts'],
    requireGrant: (claim: NativeClaim, bundle: PromotionBundle) => requireEnchantCompositionGrant(claim, bundle, requireConditionalCoverage),
  }],
  [bootsModule, { evaluate: evaluateBoots, evaluatorFiles: ['src/domain/bootsNativeTiming.ts', ...referenceFiles], requireGrant: requireBootsGrant }],
  [additionalModule, {
    evaluate: evaluateAdditionalArtifact,
    evaluatorFiles: ['src/domain/additionalArtifactNativeTiming.ts', ...referenceFiles],
    requireGrant: requireAdditionalArtifactGrant,
  }],
  [armorArrowModule, {
    evaluate: evaluateArmorArrowPickup,
    evaluatorFiles: ['src/domain/armorArrowPickup.ts'],
    requireGrant: requireArmorArrowGrant,
  }],
  [armorDodgeModule, {
    evaluate: evaluateArmorDodgeRecharge,
    evaluatorFiles: ['src/domain/armorDodgeRecharge.ts'],
    requireGrant: requireArmorDodgeGrant,
  }],
  [armorMaxHealthModule, {
    evaluate: evaluateArmorMaxHealth,
    evaluatorFiles: ['src/domain/armorMaxHealth.ts', powerReplayPath],
    requireGrant: requireArmorMaxHealthGrant,
  }],
  [qualifiedCooldownModule, {
    evaluate: evaluateQualifiedItemCooldown,
    evaluatorFiles: ['src/domain/qualifiedItemCooldown.ts'],
    requireGrant: requireQualifiedCooldownGrant,
  }],
  [rangedMagnitudeModule, {
    evaluate: evaluateRangedMagnitude,
    evaluatorFiles: [
      'src/domain/rangedCustomMagnitude.ts', 'src/domain/rangedFinalNative.ts', 'src/domain/rangedNative.ts',
      'research/domain/ranged-final-native-model.json', 'research/domain/ranged-native-model.json',
      powerReplayPath,
    ],
    requireGrant: requireRangedMagnitudeGrant,
  }],
  [meleeLungeModule, {
    evaluate: evaluateMeleeLunge,
    evaluatorFiles: ['src/domain/meleePrimaryLunge.ts', powerReplayPath],
    requireGrant: requireMeleeLungeGrant,
  }],
  [shadowManualCancelModule, {
    evaluate: evaluateShadowManualCancel,
    evaluatorFiles: ['src/domain/shadowManualCancel.ts', 'src/domain/additionalArtifactNativeTiming.ts', ...referenceFiles],
    requireGrant: requireShadowManualCancelGrant,
  }],
  [gongSearchRadiusModule, {
    evaluate: evaluateGongSearchRadius,
    evaluatorFiles: ['src/domain/gongSearchRadius.ts', 'src/domain/additionalArtifactNativeTiming.ts', ...referenceFiles],
    requireGrant: requireGongSearchRadiusGrant,
  }],
  [tomeDistanceReleaseModule, {
    evaluate: evaluateTomeDistanceRelease,
    evaluatorFiles: ['src/domain/tomeDistanceRelease.ts', 'src/domain/additionalArtifactNativeTiming.ts', ...referenceFiles],
    requireGrant: requireTomeDistanceReleaseGrant,
  }],
])

export function loadNativeAdoptions(regressions: readonly ProductRegression[], promotions: readonly PromotionBundle[]) {
  const registry = JSON.parse(fs.readFileSync(path.join(root, nativeRegistryPath), 'utf8')) as NativeAdoptionRegistry
  assert.equal(registry.schemaVersion, 1)
  assert.equal(new Set(registry.claims.map((claim) => claim.id)).size, registry.claims.length, 'Duplicate deterministic Native claim')
  const activeBootsGrants = Object.entries(bootSupport.claims).map(([resultKey, id]) =>
    ({ resultKey, id, module: bootsModule, identity: bootSupport.artifactId, key: 'artifactId' as const }))
  const artifactIds = ADDITIONAL_ARTIFACT_TIMING_GRANTS.map(({ id }) => id)
  assert(new Set(artifactIds).size === artifactIds.length && artifactIds.every((id) => ADDITIONAL_ARTIFACT_TIMING_IDS.includes(id)),
    'Invalid or duplicate Artifact timing grant')
  const additionalGrants = ADDITIONAL_ARTIFACT_TIMING_GRANTS.flatMap((entry) => {
    const outputs = Object.entries(entry.outputs)
    assert(entry.name.trim() && entry.scopeNote.trim() && outputs.length, `${entry.id}: Artifact grant needs a name, scope and at least one output`)
    return outputs.map(([resultKey, output]) => {
      assert(ADDITIONAL_ARTIFACT_TIMING_RESULTS.some((key) => key === resultKey) && output.label.trim(), `${entry.id}: invalid Artifact output`)
      return { resultKey, id: output.claimId, module: additionalModule, identity: entry.id, key: 'artifactId' as const }
    })
  })
  const armorIds = ARMOR_ARROW_PICKUP_GRANTS.map(({ id }) => id)
  assert(new Set(armorIds).size === armorIds.length, 'Duplicate Armor pickup grant')
  const armorGrants = ARMOR_ARROW_PICKUP_GRANTS.map((entry) => {
    assert(ARMOR_ARROW_PICKUP_IDS.includes(entry.id) && entry.name.trim(), 'Invalid Armor pickup grant')
    return { resultKey: 'arrows', id: entry.claimId, module: armorArrowModule, identity: entry.id, key: 'armorId' as const }
  })
  const dodgeIds = ARMOR_DODGE_RECHARGE_GRANTS.map(({ id }) => id)
  assert(new Set(dodgeIds).size === dodgeIds.length, 'Duplicate Armor dodge recharge grant')
  const dodgeGrants = ARMOR_DODGE_RECHARGE_GRANTS.map((entry) => {
    assert(ARMOR_DODGE_RECHARGE_IDS.includes(entry.id) && entry.name.trim(), 'Invalid Armor dodge recharge grant')
    return { resultKey: 'seconds', id: entry.claimId, module: armorDodgeModule, identity: entry.id, key: 'armorId' as const }
  })
  const maxHealthIds = ARMOR_MAX_HEALTH_GRANTS.map(({ id }) => id)
  assert(new Set(maxHealthIds).size === maxHealthIds.length, 'Duplicate Armor MaxHealth grant')
  const maxHealthGrants = ARMOR_MAX_HEALTH_GRANTS.map((entry) => {
    assert(ARMOR_MAX_HEALTH_IDS.includes(entry.id) && entry.name.trim(), 'Invalid Armor MaxHealth grant')
    return { resultKey: 'hp', id: entry.claimId, module: armorMaxHealthModule, identity: entry.id, key: 'armorId' as const }
  })
  const cooldownIds = QUALIFIED_ITEM_COOLDOWN_GRANTS.map(({ id }) => id)
  assert(new Set(cooldownIds).size === cooldownIds.length, 'Duplicate qualified cooldown grant')
  const qualifiedCooldownGrants = QUALIFIED_ITEM_COOLDOWN_GRANTS.map((entry) => {
    assert(QUALIFIED_ITEM_COOLDOWN_IDS.includes(entry.id) && entry.name.trim(), 'Invalid qualified cooldown grant')
    const precedingGetter = (entry.id === bootSupport.artifactId && bootSupport.claims.cooldownGetter)
      || ADDITIONAL_ARTIFACT_TIMING_GRANTS.find(({ id }) => id === entry.id)?.outputs.cooldownCandidate?.claimId
    assert(precedingGetter && promotions.some(({ targetId }) => targetId === precedingGetter),
      `${entry.id}: qualified cooldown grant requires the promoted cooldown reader`)
    return { resultKey: 'multiplier', id: entry.claimId, module: qualifiedCooldownModule, identity: entry.id, key: 'artifactId' as const }
  })
  const rangedIds = RANGED_CUSTOM_MAGNITUDE_GRANTS.map(({ id }) => id)
  assert(new Set(rangedIds).size === rangedIds.length, 'Duplicate Ranged magnitude grant')
  const rangedGrants = RANGED_CUSTOM_MAGNITUDE_GRANTS.map((entry) => {
    assert(isReviewedRangedMagnitudeId(entry.id) && entry.name.trim(), 'Invalid Ranged magnitude grant')
    assert.deepEqual(entry.modes, RANGED_CUSTOM_MAGNITUDE_MODES[entry.id], `${entry.id}: Ranged grant mode drift`)
    return { resultKey: 'signedMagnitude', id: entry.claimId, module: rangedMagnitudeModule, identity: entry.id, key: 'rangedId' as const }
  })
  const meleeIds = MELEE_PRIMARY_LUNGE_GRANTS.map(({ id }) => id)
  assert(new Set(meleeIds).size === meleeIds.length, 'Duplicate Melee Lunge grant')
  const meleeGrants = MELEE_PRIMARY_LUNGE_GRANTS.map((entry) => {
    assert(isMeleePrimaryLungeId(entry.id) && entry.name.trim(), 'Invalid Melee Lunge grant')
    return { resultKey: 'signedMagnitude', id: entry.claimId, module: meleeLungeModule, identity: entry.id, key: 'meleeId' as const }
  })
  const shadowGrants = SHADOW_MANUAL_CANCEL_GRANT ? [{
    resultKey: 'seconds', id: SHADOW_MANUAL_CANCEL_GRANT.claimId, module: shadowManualCancelModule,
    identity: SHADOW_MANUAL_CANCEL_GRANT.artifactId, key: 'artifactId' as const,
  }] : []
  const gongGrants = GONG_SEARCH_RADIUS_GRANT ? [{
    resultKey: 'radius', id: GONG_SEARCH_RADIUS_GRANT.claimId, module: gongSearchRadiusModule,
    identity: GONG_SEARCH_RADIUS_GRANT.artifactId, key: 'artifactId' as const,
  }] : []
  const tomeGrants = TOME_DISTANCE_RELEASE_GRANT ? [{
    resultKey: 'removalRequested', id: TOME_DISTANCE_RELEASE_GRANT.claimId, module: tomeDistanceReleaseModule,
    identity: TOME_DISTANCE_RELEASE_GRANT.artifactId, key: 'artifactId' as const,
  }] : []
  const grants = [
    ...activeBootsGrants, ...additionalGrants, ...armorGrants, ...dodgeGrants, ...maxHealthGrants,
    ...qualifiedCooldownGrants, ...rangedGrants, ...meleeGrants, ...shadowGrants, ...gongGrants, ...tomeGrants, ...enchantCompositionGrants(), ...emeraldCompositionGrants(), ...soulCompositionGrants(), ...cooldownCompositionGrants(), ...damageCompositionGrants(), ...recoveryCompositionGrants(),
  ]
  for (const { resultKey, id, module, identity, key } of grants) {
    assert(registry.claims.some((claim) => claim.id === id && claim.contract.consumer.resultKey === resultKey
      && claim.contract.scope[key] === identity && claim.contract.consumer.module === module)
      && promotions.some((item) => item.targetId === id), `${id}: active Product grant lacks a Native promotion`)
  }
  const builds = registry.builds.map((pin) => {
    const source = JSON.parse(readPromotionPin(pin).toString()) as BuildEvidence
    assert(source.records.length, 'Authenticated release requires provenance records')
    for (const record of source.records) readPromotionPin(record)
    return { ...source, path: pin.path }
  })
  assert.equal(new Set(builds.map((build) => build.path)).size, builds.length, 'Duplicate Native source record')
  requireConsistentBuildSources(builds)
  return registry.claims.map((claim, index) => {
    const scope = claim.contract.scope
    const matchingBuilds = builds.filter((build) => build.path === claim.buildSource && build.gameVersion === scope.gameVersion
      && build.build === scope.build && build.platform === scope.platform)
    assert(matchingBuilds.length === 1 && matchingBuilds[0], `${claim.id}: missing or ambiguous authenticated release`)
    const source = matchingBuilds[0]
    requireNativeContract(claim, source)
    const adapter = adapters.get(claim.contract.consumer.module)
    if (claim.decision.outcome === 'accepted') {
      assert(adapter && claim.evidence, `${claim.id}: missing Native evidence or audited adapter`)
      assert.deepEqual(claim.evidence.evaluator.map((pin) => pin.path), adapter.evaluatorFiles, `${claim.id}: input evaluator binding mismatch`)
      for (const pin of claim.evidence.evaluator) readPromotionPin(pin)
      readPromotionPin(claim.evidence.oracle)
      const holdoutBytes = readPromotionPin(claim.evidence.holdout)
      const resultBytes = readPromotionPin(claim.evidence.result)
      const { holdout, result } = adapter.evaluate === evaluateEnchantComposition
        ? normalizeEnchantEvidence(claim, holdoutBytes, resultBytes, readPromotionPin)
        : adapter.evaluate === evaluateEmeraldComposition ? normalizeEmeraldEvidence(claim, holdoutBytes, resultBytes, readPromotionPin)
          : adapter.evaluate === evaluateSoulCompositionEvidence ? normalizeSoulEvidence(claim, holdoutBytes, resultBytes, readPromotionPin)
            : adapter.evaluate === evaluateCooldownCompositionEvidence ? normalizeCooldownEvidence(claim, holdoutBytes, resultBytes, readPromotionPin)
              : adapter.evaluate === evaluateDamageCompositionEvidence ? normalizeDamageEvidence(claim, holdoutBytes, resultBytes, readPromotionPin)
                : adapter.evaluate === evaluateRecoveryCompositionEvidence ? normalizeRecoveryEvidence(claim, holdoutBytes, resultBytes, readPromotionPin)
                  : { holdout: JSON.parse(holdoutBytes.toString()) as NativeHoldout, result: JSON.parse(resultBytes.toString()) as NativeResult }
      if (adapter.evaluate === evaluateAdditionalArtifact || adapter.evaluate === evaluateShadowManualCancel
        || adapter.evaluate === evaluateGongSearchRadius || adapter.evaluate === evaluateTomeDistanceRelease) {
        assert(result.artifactId === scope.artifactId, `${claim.id}: missing or mismatched artifact in Native result`)
      }
      if (adapter.evaluate === evaluateArmorArrowPickup) {
        assert(result.armorId === scope.armorId, `${claim.id}: missing or mismatched armor in Native result`)
      }
      const review = JSON.parse(readPromotionPin(claim.evidence.contractReview).toString()) as NativeContractReview
      verifyNativeHoldout(claim, source, holdout, result, review, (input) => adapter.evaluate(claim, input))
    }
    const regression = regressions.find((record) => record.targetId === claim.id)
    assert(regression, `${claim.id}: regression result missing`)
    const bundle = promotions.find((entry) => entry.targetId === claim.id)
    requireNativeProductRegression(claim, regression, bundle)
    if (bundle) {
      assert(adapter, `${claim.id}: missing Product adapter`)
      adapter.requireGrant(claim, bundle)
      if (adapter.evaluate === evaluateRecoveryCompositionEvidence) {
        assert(recoveryInventoryDependencies.every((path) => regression.native?.testedArtifacts.some((pin) => pin.path === path)),
          `${claim.id}: missing recovery Inventory dependencies in Product regression`)
      }
      if (adapter.evaluate === evaluateDamageCompositionEvidence) {
        assert(damageInventoryDependencies.every((path) => regression.native?.testedArtifacts.some((pin) => pin.path === path)),
          `${claim.id}: missing damage Inventory dependencies in Product regression`)
      }
      if (adapter.evaluate === evaluateCooldownCompositionEvidence) {
        assert(cooldownInventoryDependencies.every((path) => regression.native?.testedArtifacts.some((pin) => pin.path === path)),
          `${claim.id}: missing cooldown Inventory dependencies in Product regression`)
      }
      if (adapter.evaluate === evaluateSoulCompositionEvidence) {
        assert(soulInventoryDependencies.every((path) => regression.native?.testedArtifacts.some((pin) => pin.path === path)),
          `${claim.id}: missing Soul Inventory dependencies in Product regression`)
      }
      if (adapter.evaluate === evaluateEmeraldComposition) {
        assert(emeraldInventoryDependencies.every((path) => regression.native?.testedArtifacts.some((pin) => pin.path === path)),
          `${claim.id}: missing Emerald Inventory dependencies in Product regression`)
      }
      if (adapter.evaluate === evaluateEnchantComposition) {
        assert(enchantInventoryDependencies.every((path) => regression.native?.testedArtifacts.some((pin) => pin.path === path)),
          `${claim.id}: missing Inventory dependencies in the independent Product regression`)
      }
    }
    return {
      targetId: claim.id,
      targetKind: 'mechanic' as const,
      decisionRef: `${nativeRegistryPath}#/claims/${index}/decision`,
      outcome: claim.decision.outcome,
      gameVersion: scope.gameVersion,
      valueStatus: claim.decision.outcome === 'accepted' ? 'known' as const : 'unknown' as const,
      blockers: claim.decision.blockers,
    }
  })
}
