import { calculateConditionalRanged, RANGED_NATIVE_CONTRACT, type RangedEffectiveAttributes } from './rangedFinalNative.ts'
import type { NativeRangedId } from './rangedNative.ts'

export const RANGED_CUSTOM_MAGNITUDE_SCOPE = {
  gameVersion: '1.17.0.0',
  build: '12688467_cert_bugfixpatch1_2022-11-23',
  platform: 'windows-x64',
  context: 'windows-x64-ranged-single-projectile-custom-magnitude',
} as const

export const RANGED_CUSTOM_MAGNITUDE_TERMINAL = 'ranged-signed-custom-magnitude-return'
export const RANGED_CUSTOM_MAGNITUDE_PROVIDER = RANGED_NATIVE_CONTRACT.provider.id
export const RANGED_CUSTOM_MAGNITUDE_CONDITIONS = RANGED_NATIVE_CONTRACT.conditions
export const RANGED_CUSTOM_MAGNITUDE_MODES = {
  bow: ['uncharged', 'charged'],
  shortbow: ['uncharged', 'charged'],
  longbow: ['uncharged', 'charged'],
  'power-bow': ['uncharged', 'charged'],
  'heavy-crossbow': ['single'],
} as const satisfies Record<NativeRangedId, readonly string[]>
export const RANGED_CUSTOM_MAGNITUDE_CAPTURES = RANGED_NATIVE_CONTRACT.captures
  .map(({ attribute }) => attribute)
  .filter((attribute) => attribute !== 'RangedAttackItemPowerFactor') as readonly (keyof RangedEffectiveAttributes)[]

export interface RangedCustomMagnitudeRequest {
  readonly rangedId?: string
  readonly gameVersion?: string
  readonly build?: string
  readonly platform?: string
  readonly context?: string
  readonly mode?: unknown
  readonly internalPowerBits?: unknown
  readonly provider?: unknown
  readonly projectile?: unknown
  readonly powerEffect?: unknown
  readonly attributes?: unknown
}

type RangedMagnitudeResult =
  | { readonly state: 'known'; readonly signedMagnitude: number; readonly bits: string; readonly terminal: typeof RANGED_CUSTOM_MAGNITUDE_TERMINAL }
  | { readonly state: 'unknown' | 'unsupported'; readonly reason: string }

const bitsPattern = /^[a-f0-9]{8}$/i
const word = new DataView(new ArrayBuffer(4))

function parseCapture(bits: unknown) {
  if (typeof bits !== 'string' || !bitsPattern.test(bits)) return
  word.setUint32(0, Number.parseInt(bits, 16))
  const value = word.getFloat32(0)
  if (Number.isFinite(value) && (value === 0 || value >= 2 ** -126)) return value
}

export function isReviewedRangedMagnitudeId(id: string | undefined): id is NativeRangedId {
  return id !== undefined && Object.hasOwn(RANGED_CUSTOM_MAGNITUDE_MODES, id)
}

export function calculateRangedCustomMagnitudeNative(request: RangedCustomMagnitudeRequest): RangedMagnitudeResult {
  const scopeKeys = Object.keys(RANGED_CUSTOM_MAGNITUDE_SCOPE) as (keyof typeof RANGED_CUSTOM_MAGNITUDE_SCOPE)[]
  const { rangedId, mode, internalPowerBits, provider, projectile, powerEffect, attributes } = request
  if (rangedId === undefined || scopeKeys.some((key) => request[key] === undefined)) {
    return { state: 'unknown', reason: 'missing-reviewed-ranged-scope' }
  }
  if (!isReviewedRangedMagnitudeId(rangedId)
    || scopeKeys.some((key) => request[key] !== RANGED_CUSTOM_MAGNITUDE_SCOPE[key])) {
    return { state: 'unsupported', reason: 'outside-reviewed-ranged-scope' }
  }
  if ([mode, internalPowerBits, provider, projectile, powerEffect, attributes].some((input) => input === undefined)) {
    return { state: 'unknown', reason: 'missing-ranged-input' }
  }
  const reviewedMode = RANGED_CUSTOM_MAGNITUDE_MODES[rangedId].find((candidate) => candidate === mode)
  if (!reviewedMode || typeof internalPowerBits !== 'string' || !bitsPattern.test(internalPowerBits)
    || provider !== RANGED_CUSTOM_MAGNITUDE_PROVIDER || projectile !== RANGED_CUSTOM_MAGNITUDE_CONDITIONS.projectile
    || powerEffect !== RANGED_CUSTOM_MAGNITUDE_CONDITIONS.powerEffect
    || typeof attributes !== 'object' || attributes === null || Array.isArray(attributes)) {
    return { state: 'unsupported', reason: 'unreviewed-mode-provider-projectile-power-or-captures' }
  }
  const captures = attributes as Readonly<Record<string, unknown>>
  if (Object.keys(captures).some((key) => !RANGED_CUSTOM_MAGNITUDE_CAPTURES.some((attribute) => attribute === key))) {
    return { state: 'unsupported', reason: 'unrecognized-capture' }
  }
  if (RANGED_CUSTOM_MAGNITUDE_CAPTURES.some((key) => !Object.hasOwn(captures, key) || captures[key] === undefined)) {
    return { state: 'unknown', reason: 'missing-effective-capture' }
  }
  const decoded = RANGED_CUSTOM_MAGNITUDE_CAPTURES.map((key) => [key, parseCapture(captures[key])] as const)
  if (decoded.some(([, value]) => value === undefined)) {
    return { state: 'unsupported', reason: 'capture-outside-binary32-range' }
  }
  const calculation = calculateConditionalRanged({
    weaponId: rangedId, mode: reviewedMode, provider, projectile, powerEffect,
    power: { kind: 'internal-f32-bits', bits: internalPowerBits, sourceNote: 'Explicit internal ItemPower bits confirmed by the caller' },
    attributes: Object.fromEntries(decoded) as unknown as RangedEffectiveAttributes,
  })
  if (calculation.state !== 'known') return { state: 'unsupported', reason: calculation.reason }
  return {
    state: 'known',
    signedMagnitude: calculation.signedCustomMagnitude,
    bits: calculation.signedCustomMagnitudeBits,
    terminal: RANGED_CUSTOM_MAGNITUDE_TERMINAL,
  }
}
