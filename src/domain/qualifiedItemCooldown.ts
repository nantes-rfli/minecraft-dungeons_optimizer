export const QUALIFIED_ITEM_COOLDOWN_SCOPE = {
  gameVersion: '1.17.0.0',
  build: '12688467_cert_bugfixpatch1_2022-11-23',
  platform: 'windows-x64',
  context: 'windows-x64-item-cooldown-single-division-channel',
} as const

export const QUALIFIED_ITEM_COOLDOWN_IDS = [
  'boots-of-swiftness', 'gong-of-weakening', 'totem-of-shielding', 'shadow-shifter',
] as const

export const QUALIFIED_ITEM_COOLDOWN_TERMINAL = 'qualified-item-cooldown-division-channel-return'

export interface QualifiedItemCooldownRequest {
  readonly artifactId?: string
  readonly gameVersion?: string
  readonly build?: string
  readonly platform?: string
  readonly context?: string
  readonly baseMultiplier?: unknown
  readonly divisionRecords?: unknown
  readonly otherOperationsAbsent?: unknown
  readonly singleChannelConfirmed?: unknown
}

type MultiplierResult =
  | { readonly state: 'known'; readonly multiplier: number; readonly terminal: typeof QUALIFIED_ITEM_COOLDOWN_TERMINAL }
  | { readonly state: 'unknown' | 'unsupported'; readonly reason: string }

const F = Math.fround
const minimumNormal = 2 ** -126

function normalOrZero(value: number) {
  return Number.isFinite(value) && (value === 0 || Math.abs(value) >= minimumNormal)
}

function binary32(value: unknown) {
  if (typeof value !== 'number') return undefined
  const rounded = F(value)
  if (normalOrZero(rounded) && (rounded !== 0 || value === 0)) return rounded
}

export function calculateQualifiedItemCooldownNative(request: QualifiedItemCooldownRequest): MultiplierResult {
  const scope = QUALIFIED_ITEM_COOLDOWN_SCOPE
  const scopeKeys = Object.keys(scope) as (keyof typeof scope)[]
  if (request.artifactId === undefined || scopeKeys.some((key) => request[key] === undefined)) {
    return { state: 'unknown', reason: 'missing-reviewed-scope' }
  }
  if (!QUALIFIED_ITEM_COOLDOWN_IDS.some((id) => id === request.artifactId) || scopeKeys.some((key) => request[key] !== scope[key])) {
    return { state: 'unsupported', reason: 'outside-reviewed-scope' }
  }
  const { baseMultiplier, divisionRecords, otherOperationsAbsent, singleChannelConfirmed } = request
  if ([baseMultiplier, divisionRecords, otherOperationsAbsent, singleChannelConfirmed].some((value) => value === undefined)) {
    return { state: 'unknown', reason: 'missing-channel-input' }
  }
  if (otherOperationsAbsent !== true || singleChannelConfirmed !== true) {
    return { state: 'unsupported', reason: 'outside-verified-division-channel' }
  }
  const base = binary32(baseMultiplier)
  if (base === undefined || base < 0 || !Array.isArray(divisionRecords)) {
    return { state: 'unsupported', reason: 'invalid-base-or-division-records' }
  }

  let denominator = 1
  for (const record of divisionRecords) {
    if (record === null || typeof record !== 'object' || Array.isArray(record)
      || Object.keys(record).some((key) => key !== 'magnitude' && key !== 'qualified')) {
      return { state: 'unsupported', reason: 'invalid-division-record' }
    }
    const { magnitude, qualified } = record as { readonly magnitude?: unknown; readonly qualified?: unknown }
    if (magnitude === undefined || qualified === undefined) {
      return { state: 'unknown', reason: 'incomplete-division-record' }
    }
    const roundedMagnitude = binary32(magnitude)
    if (roundedMagnitude === undefined || typeof qualified !== 'boolean') {
      return { state: 'unsupported', reason: 'invalid-magnitude-or-qualification' }
    }
    if (qualified) {
      denominator = F(F(denominator + roundedMagnitude) - 1)
      if (!Number.isFinite(denominator)) return { state: 'unsupported', reason: 'division-denominator-overflow' }
    }
  }

  // The smallest nonzero denominator reachable from the loop has magnitude 2^-24, above the Native 0x322bcc77 threshold.
  if (denominator === 0) denominator = 1
  if (denominator < 0) return { state: 'unsupported', reason: 'negative-division-denominator' }

  // The empty Additive channel starts at +0 and the empty Multiplicative channel evaluates to 1.
  const multiplier = F(F(0 + base) / denominator)
  if (!normalOrZero(multiplier) || (multiplier === 0 && base !== 0)) {
    return { state: 'unsupported', reason: 'multiplier-outside-binary32-range' }
  }
  return { state: 'known', multiplier, terminal: QUALIFIED_ITEM_COOLDOWN_TERMINAL }
}
