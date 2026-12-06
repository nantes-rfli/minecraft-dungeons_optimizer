import replay from '../../research/native/ranged-final-20261101/verification.json' with { type: 'json' }

export const MELEE_PRIMARY_LUNGE_SCOPE = {
  gameVersion: '1.17.0.0',
  build: '12688467_cert_bugfixpatch1_2022-11-23',
  platform: 'windows-x64',
  context: 'windows-x64-soul-knife-ordinary-primary-lunge',
} as const

export const MELEE_PRIMARY_LUNGE_PROVIDER = 'sdk-22621-sse2-mxcsr-1f80'
export const MELEE_PRIMARY_LUNGE_POWER_EFFECT = 'one-qualified-modifier-one-stack-one-channel-base1-custom-defaults'
export const MELEE_PRIMARY_LUNGE_TERMINAL = 'melee-signed-custom-magnitude-return'
export const MELEE_PRIMARY_LUNGE_PROFILES = {
  'soul-knife': { attack: 'ordinary-primary-lunge-no-damage-rewrite', baseDamage: 140 },
  'eternal-knife': { attack: 'ordinary-primary-lunge-siphon-no-proc-no-damage-rewrite', baseDamage: 140 },
  truthseeker: { attack: 'ordinary-primary-lunge-committed-tier1-same-target', baseDamage: 140 },
} as const

export const MELEE_PRIMARY_LUNGE_CAPTURES = [
  'MeleeAttackDamageIncrease', 'TakeDamageMultiplier', 'DamageMultiplier', 'DealDamageMul',
  'DifficultyDealDamageMultiplier', 'MeleeAttackDamageMultiplier', 'TakeMeleeDamageMultiplier',
] as const

export type MeleePrimaryLungeId = keyof typeof MELEE_PRIMARY_LUNGE_PROFILES
type Capture = (typeof MELEE_PRIMARY_LUNGE_CAPTURES)[number]

export interface MeleePrimaryLungeRequest {
  readonly meleeId?: string
  readonly gameVersion?: string
  readonly build?: string
  readonly platform?: string
  readonly context?: string
  readonly internalPowerBits?: unknown
  readonly provider?: unknown
  readonly attack?: unknown
  readonly powerEffect?: unknown
  readonly attributes?: unknown
  readonly targetHealthBits?: unknown
  readonly targetMaxHealthBits?: unknown
}

type LungeResult =
  | { readonly state: 'known'; readonly signedMagnitude: number; readonly bits: string; readonly terminal: typeof MELEE_PRIMARY_LUNGE_TERMINAL }
  | { readonly state: 'unknown' | 'unsupported'; readonly reason: string }

const exactPowerWords = new Map(replay.completePowerCases.map(({ itemPowerBits, effectiveQBits }) => [itemPowerBits, effectiveQBits]))
const bitsPattern = /^[a-f0-9]{8}$/i
const word = new DataView(new ArrayBuffer(4))
const F = Math.fround

function normalOrZero(value: number) {
  return Number.isFinite(value) && (value === 0 || Math.abs(value) >= 2 ** -126)
}

function fromBits(bits: string) {
  word.setUint32(0, Number.parseInt(bits, 16))
  return word.getFloat32(0)
}

export function isMeleePrimaryLungeId(id: string | undefined): id is MeleePrimaryLungeId {
  return id !== undefined && Object.hasOwn(MELEE_PRIMARY_LUNGE_PROFILES, id)
}

export function calculateMeleePrimaryLungeNative(request: MeleePrimaryLungeRequest): LungeResult {
  const scopeKeys = Object.keys(MELEE_PRIMARY_LUNGE_SCOPE) as (keyof typeof MELEE_PRIMARY_LUNGE_SCOPE)[]
  const { meleeId, internalPowerBits, provider, attack, powerEffect, attributes } = request
  if (meleeId === undefined || scopeKeys.some((key) => request[key] === undefined)) {
    return { state: 'unknown', reason: 'missing-reviewed-melee-scope' }
  }
  if (!isMeleePrimaryLungeId(meleeId) || scopeKeys.some((key) => request[key] !== MELEE_PRIMARY_LUNGE_SCOPE[key])) {
    return { state: 'unsupported', reason: 'outside-reviewed-melee-scope' }
  }
  if ([internalPowerBits, provider, attack, powerEffect, attributes].some((input) => input === undefined)) {
    return { state: 'unknown', reason: 'missing-melee-input' }
  }
  const profile = MELEE_PRIMARY_LUNGE_PROFILES[meleeId]
  if (typeof internalPowerBits !== 'string' || !bitsPattern.test(internalPowerBits) || provider !== MELEE_PRIMARY_LUNGE_PROVIDER
    || attack !== profile.attack || powerEffect !== MELEE_PRIMARY_LUNGE_POWER_EFFECT
    || typeof attributes !== 'object' || attributes === null || Array.isArray(attributes)) {
    return { state: 'unsupported', reason: 'unreviewed-melee-power-attack-or-captures' }
  }
  const captures = attributes as Readonly<Record<string, unknown>>
  if (Object.keys(captures).some((key) => !MELEE_PRIMARY_LUNGE_CAPTURES.some((name) => name === key))) {
    return { state: 'unsupported', reason: 'unrecognized-melee-capture' }
  }
  if (MELEE_PRIMARY_LUNGE_CAPTURES.some((name) => !Object.hasOwn(captures, name) || captures[name] === undefined)) {
    return { state: 'unknown', reason: 'missing-melee-capture' }
  }
  const qWord = exactPowerWords.get(internalPowerBits.toLowerCase())
  if (qWord === undefined) return { state: 'unsupported', reason: 'power-not-in-pinned-crt-replay' }

  const values = {} as Record<Capture, number>
  for (const name of MELEE_PRIMARY_LUNGE_CAPTURES) {
    const bits = captures[name]
    if (typeof bits !== 'string' || !bitsPattern.test(bits)) return { state: 'unsupported', reason: 'malformed-melee-capture-word' }
    const value = fromBits(bits)
    if (!normalOrZero(value) || value < 0) return { state: 'unsupported', reason: 'melee-capture-outside-binary32-range' }
    values[name] = value
  }
  const multipliers = [
    values.TakeDamageMultiplier, values.DamageMultiplier, values.DealDamageMul, values.DifficultyDealDamageMultiplier,
    fromBits(qWord), values.MeleeAttackDamageMultiplier, values.TakeMeleeDamageMultiplier,
  ]
  let hit = -profile.baseDamage
  if (meleeId === 'truthseeker') {
    const { targetHealthBits, targetMaxHealthBits } = request
    if (targetHealthBits === undefined || targetMaxHealthBits === undefined) {
      return { state: 'unknown', reason: 'missing-committed-target-health' }
    }
    if (typeof targetHealthBits !== 'string' || !bitsPattern.test(targetHealthBits)
      || typeof targetMaxHealthBits !== 'string' || !bitsPattern.test(targetMaxHealthBits)) {
      return { state: 'unsupported', reason: 'malformed-committed-target-health-word' }
    }
    const current = fromBits(targetHealthBits)
    const maximum = fromBits(targetMaxHealthBits)
    if (!normalOrZero(current) || !normalOrZero(maximum) || current < 0 || maximum <= 0 || current > maximum) {
      return { state: 'unsupported', reason: 'committed-target-health-outside-range' }
    }
    const healthFraction = F(current / maximum)
    if (!normalOrZero(healthFraction)) return { state: 'unsupported', reason: 'melee-arithmetic-outside-normal-range' }
    // A single qualifying Tier I callback rewrites the signed hit before Increase or captures are applied.
    const factor = F(1 + F(F(1 - healthFraction) * 0.5))
    hit = F(hit * factor)
  }
  let magnitude = F(-values.MeleeAttackDamageIncrease + hit)
  for (const multiplier of multipliers) {
    magnitude = F(magnitude * multiplier)
    if (!normalOrZero(magnitude)) return { state: 'unsupported', reason: 'melee-arithmetic-outside-normal-range' }
  }
  word.setFloat32(0, magnitude)
  return {
    state: 'known', signedMagnitude: magnitude, bits: word.getUint32(0).toString(16).padStart(8, '0'),
    terminal: MELEE_PRIMARY_LUNGE_TERMINAL,
  }
}
