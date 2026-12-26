/** Explicit single-hit Native calculations; Windows x64 1.17.0.0. */
export const DAMAGE_COMPOSITION_SCOPE = {
  gameVersion: '1.17.0.0', build: '12688467_cert_bugfixpatch1_2022-11-23', platform: 'windows-x64',
} as const
export type DamageUnavailable = { readonly status: 'unknown' | 'unsupported'; readonly reason: string }
export type DamageResult<T> = { readonly status: 'known'; readonly value: T } | DamageUnavailable
const known = <T>(value: T): DamageResult<T> => ({ status: 'known', value })
const unknown = (reason: string): DamageUnavailable => ({ status: 'unknown', reason })
const unsupported = (reason: string): DamageUnavailable => ({ status: 'unsupported', reason })
const absent = (value: unknown) => value === undefined || value === null
const plain = (value: unknown, fields: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  && Reflect.ownKeys(value).every((key) => typeof key === 'string' && fields.includes(key))
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
const F = Math.fround
const word = new DataView(new ArrayBuffer(4))
export const damageBits = (value: number) => { word.setFloat32(0, value); return word.getUint32(0).toString(16).padStart(8, '0') }
export const damageFromBits = (bits: string) => { word.setUint32(0, Number.parseInt(bits, 16)); return word.getFloat32(0) }
const bitWord = (value: unknown): value is string => typeof value === 'string' && /^[a-fA-F0-9]{8}$/.test(value)
const normalF32 = (value: number) => Number.isFinite(value) && !Object.is(value, -0) && (value === 0 || Math.abs(value) >= 2 ** -126)
const finiteNumber = (value: unknown, low: number, high: number): value is number => typeof value === 'number' && Number.isFinite(value)
  && value >= low && value <= high && !Object.is(value, -0) && normalF32(F(value)) && (value === 0 || F(value) !== 0)

/** Card and hit bases are distinct where the original Native paths use different words. */
export const DAMAGE_RANGED_PROFILES = {
  bow: { card: [50, 125], hit: { uncharged: 50, charged: 125 } },
  shortbow: { card: [37.5, 61.875], hit: { uncharged: 37.5, charged: 61.874996185302734 } },
  longbow: { card: [60.000003814697266, 180], hit: { uncharged: 60.000003814697266, charged: 180 } },
  'power-bow': { card: [100, 300], hit: { uncharged: 100, charged: 300 } },
  'heavy-crossbow': { card: [135, 135], hit: { single: 135 } },
} as const
export type DamageRangedId = keyof typeof DAMAGE_RANGED_PROFILES
export type DamageRangedMode = 'uncharged' | 'charged' | 'single'
const rangedId = (value: unknown): value is DamageRangedId => typeof value === 'string' && Object.hasOwn(DAMAGE_RANGED_PROFILES, value)
export const DAMAGE_MELEE_IDS = ['soul-knife', 'eternal-knife', 'truthseeker'] as const
export type DamageMeleeId = typeof DAMAGE_MELEE_IDS[number]
export const isDamageMeleeId = (value: unknown): value is DamageMeleeId => DAMAGE_MELEE_IDS.some((id) => id === value)

const minimumM = 0x3f800000
const maximumM = 0x4b800000
const integerMax = 0x7fffffff
function wordValue(bits: number) { word.setUint32(0, bits); return word.getFloat32(0) }
function nativeDisplay(raw: number): number | undefined {
  const scaled = F(raw * F(.2))
  const displayed = scaled < 1 ? Math.ceil(scaled) : Math.floor(F(scaled + F(.5)))
  if (Number.isInteger(displayed) && displayed >= 0 && displayed <= integerMax) return displayed
}
function cardInteger(base: number, multiplier: number) {
  return nativeDisplay(F(base * multiplier))
}
function firstCardWord(base: number, target: number) {
  let low = minimumM
  let high = maximumM + 1
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    const display = cardInteger(base, wordValue(middle))!
    if (display < target) low = middle + 1
    else high = middle
  }
  return low
}

export interface DamageCardInterval { readonly firstBits: string; readonly lastBits: string; readonly count: number }
function invertNeutralRangedCard(ranged: DamageRangedId, low: number, high: number): DamageResult<DamageCardInterval | { state: 'empty' }> {
  if (!integer(low, 0, integerMax) || !integer(high, low, integerMax)) return unsupported('card-range')
  const [lowBase, highBase] = DAMAGE_RANGED_PROFILES[ranged].card
  const first = Math.max(firstCardWord(lowBase, low), firstCardWord(highBase, high))
  const after = Math.min(firstCardWord(lowBase, low + 1), firstCardWord(highBase, high + 1))
  if (first >= after) return known({ state: 'empty' })
  return known({ firstBits: first.toString(16).padStart(8, '0'), lastBits: (after - 1).toString(16).padStart(8, '0'), count: after - first })
}

export function damageCardNative(input: unknown): DamageResult<{ readings: number[] }> {
  if (!plain(input, ['weaponId', 'itemPowerMagnitudeBits'])) return unsupported('invalid-card-input')
  if ([input.weaponId, input.itemPowerMagnitudeBits].some(absent)) return unknown('missing-card-input')
  if (!rangedId(input.weaponId) || !bitWord(input.itemPowerMagnitudeBits)) return unsupported('card-input-range')
  const m = damageFromBits(input.itemPowerMagnitudeBits)
  if (!finiteNumber(m, 1, 2 ** 24)) return unsupported('multiplier-range')
  const [lowerBase, upperBase] = DAMAGE_RANGED_PROFILES[input.weaponId].card
  const lower = cardInteger(lowerBase, m)
  const upper = cardInteger(upperBase, m)
  return lower === undefined || upper === undefined ? unsupported('card-formatter-range') : known({ readings: input.weaponId === 'heavy-crossbow' ? [lower] : [lower, upper] })
}

export type DamageInverse = { readonly state: 'empty' } | { readonly state: 'bounded'; readonly minBits: string; readonly maxBits: string; readonly count: number }
export function damageCardInverseNative(input: unknown): DamageResult<DamageInverse> {
  if (!plain(input, ['weaponId', 'readings'])) return unsupported('invalid-inverse-input')
  if ([input.weaponId, input.readings].some(absent)) return unknown('missing-inverse-input')
  if (!rangedId(input.weaponId) || !Array.isArray(input.readings) || input.readings.length !== (input.weaponId === 'heavy-crossbow' ? 1 : 2))
    return unsupported('inverse-range')
  for (let index = 0; index < input.readings.length; index++) {
    if (!Object.hasOwn(input.readings, index) || absent(input.readings[index])) return unknown('missing-card-reading')
    if (!integer(input.readings[index], 0, integerMax)) return unsupported('card-reading-range')
  }
  const lower = input.readings[0] as number
  const upper = input.weaponId === 'heavy-crossbow' ? lower : input.readings[1] as number
  const result = invertNeutralRangedCard(input.weaponId, lower, upper)
  if (result.status !== 'known') return result
  if ('state' in result.value) return known(result.value)
  return known({ state: 'bounded', minBits: result.value.firstBits, maxBits: result.value.lastBits, count: result.value.count })
}

const powerSharpnessFactor = (level: number) => F(Math.pow(F(1.1), F(level)))
const rangedArmorFactor = F(1.3)
const unchantingFactor = (tier: number) => F(1.25 + F(.25 * tier))
const committedFactor = (current: number, maximum: number) => F(1 + F(F(1 - F(F(current) / F(maximum))) * F(.5)))
const superchargeFactor = (level: number) => F(F(level * F(.1)) + F(1.1))

export type AttackMultiplier = 'power' | 'sharpness' | 'ranged-armor'
const validMultiplier = (kind: unknown, level: unknown): kind is AttackMultiplier => kind === 'power' ? integer(level, 1, 3)
  : kind === 'sharpness' ? integer(level, 1, 12) : kind === 'ranged-armor' && level === 1
export interface AttackRecord { readonly kind: AttackMultiplier; readonly level: number; readonly qualified: boolean }
const attackMultiplier = (record: Pick<AttackRecord, 'kind' | 'level'>) => record.kind === 'ranged-armor' ? rangedArmorFactor : powerSharpnessFactor(record.level)
export function damageCoefficientNative(input: unknown): DamageResult<{ multiplierBits: string }> {
  if (!plain(input, ['kind', 'level', 'role'])) return unsupported('invalid-coefficient-input')
  const { kind, level, role } = input
  if ([kind, level, role].some(absent)) return unknown('missing-coefficient-input')
  if (!validMultiplier(kind, level) || role !== 3) return unsupported('coefficient-range')
  return known({ multiplierBits: damageBits(attackMultiplier({ kind, level: level as number })) })
}

export interface UnchantingRewrite { readonly kind: 'unchanting'; readonly tier: number; readonly role: number;
  readonly gearMatches: boolean; readonly targetResolved: boolean; readonly targetIsMob: boolean; readonly enchanted: boolean }
export interface CommittedRewrite { readonly kind: 'committed'; readonly current: number; readonly maximum: number }
export type AttackRewrite = UnchantingRewrite | CommittedRewrite
function parseRecords(input: unknown, attack: 'melee' | 'ranged'): DamageResult<AttackRecord[]> {
  if (absent(input)) return unknown('missing-attack-records')
  if (!Array.isArray(input) || input.length > (attack === 'melee' ? 1 : 2)) return unsupported('attack-record-range')
  const records: AttackRecord[] = []
  for (let index = 0; index < input.length; index++) {
    const row = input[index]
    if (!Object.hasOwn(input, index) || absent(row)) return unknown('missing-attack-record')
    if (!plain(row, ['kind', 'level', 'qualified'])) return unsupported('invalid-attack-record')
    const { kind, level, qualified } = row
    if ([kind, level, qualified].some(absent)) return unknown('missing-attack-record-field')
    if (!validMultiplier(kind, level) || typeof qualified !== 'boolean' || (attack === 'melee' ? kind !== 'sharpness' : kind === 'sharpness')
      || records.some((record) => record.kind === kind)) return unsupported('attack-record-range')
    records.push({ kind, level: level as number, qualified })
  }
  return known(records)
}
function rewriteFactors(input: unknown, attack: 'melee' | 'ranged'): DamageResult<number[]> {
  if (absent(input)) return unknown('missing-pre-modifiers')
  if (!Array.isArray(input) || input.length > (attack === 'melee' ? 2 : 1)) return unsupported('pre-modifier-range')
  const kinds = new Set<string>()
  const factors: number[] = []
  for (let index = 0; index < input.length; index++) {
    const row = input[index]
    if (!Object.hasOwn(input, index) || absent(row)) return unknown('missing-pre-modifier')
    if (!plain(row, ['kind', 'tier', 'role', 'gearMatches', 'targetResolved', 'targetIsMob', 'enchanted', 'current', 'maximum']))
      return unsupported('invalid-pre-modifier')
    if (absent(row.kind)) return unknown('missing-pre-modifier-kind')
    if ((row.kind !== 'unchanting' && row.kind !== 'committed') || kinds.has(row.kind)) return unsupported('pre-modifier-range')
    kinds.add(row.kind)
    if (row.kind === 'unchanting') {
      if (!plain(row, ['kind', 'tier', 'role', 'gearMatches', 'targetResolved', 'targetIsMob', 'enchanted'])) return unsupported('invalid-unchanting-fields')
      const { tier, role, gearMatches, targetResolved, targetIsMob, enchanted } = row
      if ([tier, role, gearMatches, targetResolved, targetIsMob, enchanted].some(absent)) return unknown('missing-unchanting-field')
      if (!integer(tier, 1, 3) || (role !== 2 && role !== 3) || [gearMatches, targetResolved, targetIsMob, enchanted].some((v) => typeof v !== 'boolean'))
        return unsupported('unchanting-range')
      factors.push(role === 3 && gearMatches && targetResolved && targetIsMob && enchanted ? unchantingFactor(tier) : 1)
    } else {
      if (attack !== 'melee' || !plain(row, ['kind', 'current', 'maximum'])) return unsupported('invalid-committed-path')
      const { current, maximum } = row
      if ([current, maximum].some(absent)) return unknown('missing-committed-health')
      if (!finiteNumber(maximum, 0, 2 ** 30) || maximum === 0 || !finiteNumber(current, 0, maximum)) return unsupported('committed-health-range')
      factors.push(committedFactor(current, maximum))
    }
  }
  return known(factors)
}

export interface DamageHit { readonly preHitBits: string; readonly channelBits: string; readonly signedCustomBits: string; readonly hudInteger?: number }
export function damageHitNative(input: unknown): DamageResult<DamageHit> {
  if (!plain(input, ['attack', 'base', 'itemPowerMagnitude', 'increase', 'records', 'preModifiers', 'directCue'])) return unsupported('invalid-hit-input')
  const { attack, base, itemPowerMagnitude, increase, records, preModifiers, directCue } = input
  if ([attack, base, itemPowerMagnitude, increase, records, preModifiers, directCue].some(absent)) return unknown('missing-hit-input')
  if ((attack !== 'melee' && attack !== 'ranged') || !finiteNumber(base, 0, 1000) || base === 0 || !finiteNumber(itemPowerMagnitude, 1, 2 ** 24)
    || !finiteNumber(increase, 0, 1000) || typeof directCue !== 'boolean') return unsupported('hit-range')
  const parsed = parseRecords(records, attack)
  if (parsed.status !== 'known') return parsed
  const modifiers = rewriteFactors(preModifiers, attack)
  if (modifiers.status !== 'known') return modifiers
  let hit = F(-base)
  for (const factor of modifiers.value) hit = F(hit * factor)
  let channel = F(1)
  for (const record of parsed.value) if (record.qualified) channel = F(F(channel + attackMultiplier(record)) - F(1))
  const q = F(F(1 + F(itemPowerMagnitude)) - F(1))
  const withIncrease = F(hit - F(increase))
  const powered = F(q * withIncrease)
  const magnitude = F(powered * channel)
  if (![hit, q, withIncrease, powered, magnitude, channel].every(normalF32)) return unsupported('single-hit-arithmetic-range')
  const output = { preHitBits: damageBits(hit), channelBits: damageBits(channel), signedCustomBits: damageBits(magnitude) }
  if (!directCue) return known(output)
  const hudInteger = nativeDisplay(-magnitude)
  return hudInteger === undefined ? unsupported('hud-out-of-range') : known({ ...output, hudInteger })
}

// The resolved Guardian record distinguishes Tier from the separate rarity byte.
export const GUARDIAN_SUPERCHARGE_RECORD = { fixedTier: 1, rarity: 2 } as const
export function guardianSuperchargeNative(input: unknown): DamageResult<{ fixedTier: 1; rarity: 2; multiplierBits: string; chargedBaseBits: string; auxBits: string }> {
  if (!plain(input, ['tier', 'role', 'charged', 'base', 'chargeMultiplier', 'aux'])) return unsupported('invalid-guardian-input')
  const { tier, role, charged, base, chargeMultiplier, aux } = input
  if ([tier, role, charged, base, chargeMultiplier, aux].some(absent)) return unknown('missing-guardian-input')
  if (tier !== 1 || (role !== 2 && role !== 3) || typeof charged !== 'boolean' || !finiteNumber(base, 0, 1000) || base === 0
    || !finiteNumber(chargeMultiplier, 0, 16) || chargeMultiplier === 0 || !finiteNumber(aux, 0, 1000)) return unsupported('guardian-range')
  const q = role === 3 && charged ? superchargeFactor(tier) : F(1)
  const chargedBase = F(F(base) * F((charged ? F(chargeMultiplier) : F(1)) * q))
  const auxiliary = F(F(aux) * q)
  if (chargedBase === 0 || ![chargedBase, auxiliary].every(normalF32)) return unsupported('guardian-arithmetic-range')
  return known({ ...GUARDIAN_SUPERCHARGE_RECORD, multiplierBits: damageBits(q), chargedBaseBits: damageBits(chargedBase), auxBits: damageBits(auxiliary) })
}
