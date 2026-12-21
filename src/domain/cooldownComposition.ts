/** Deterministic Native cooldown values and ordinary getter, Windows x64 1.17.0.0. */
export const COOLDOWN_COMPOSITION_SCOPE = {
  gameVersion: '1.17.0.0', build: '12688467_cert_bugfixpatch1_2022-11-23', platform: 'windows-x64',
} as const
export type CooldownUnavailable = { readonly status: 'unknown' | 'unsupported'; readonly reason: string }
export type CooldownResult<T> = { readonly status: 'known'; readonly value: T } | CooldownUnavailable
const known = <T>(value: T): CooldownResult<T> => ({ status: 'known', value })
const unknown = (reason: string): CooldownUnavailable => ({ status: 'unknown', reason })
const unsupported = (reason: string): CooldownUnavailable => ({ status: 'unsupported', reason })
const absent = (value: unknown) => value === null || value === undefined
const plain = (value: unknown, fields: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  && Reflect.ownKeys(value).every((key) => typeof key === 'string' && fields.includes(key))
const integer = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high
const secondsInput = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
  && value >= 0 && value <= 1000 && !Object.is(value, -0) && (value === 0 || Math.fround(value) > 0)
const F = Math.fround
const bits = new DataView(new ArrayBuffer(4))
export function cooldownBits(value: number) {
  bits.setFloat32(0, value)
  return bits.getUint32(0).toString(16).padStart(8, '0')
}
export function cooldownFromBits(word: string) {
  bits.setUint32(0, Number.parseInt(word, 16))
  return bits.getFloat32(0)
}

/** Native integer description formats two times the value plus 0.5, rounds
 * with MXCSR nearest-even, then shifts the integer right by one. */
function descriptionInteger(value: number) {
  const candidate = F(F(value + value) + F(0.5))
  const lower = Math.floor(candidate)
  const fraction = candidate - lower
  const rounded = fraction > .5 || (fraction === .5 && lower % 2 === 1) ? lower + 1 : lower
  return rounded >> 1
}
function celerityMultiplier(level: number) {
  const exponent = F(F(level * F(0.85)) + F(0.4))
  return F(Math.pow(F(0.85), exponent))
}
function celerityDivision(level: number) { return F(1 / celerityMultiplier(level)) }
const guardDivision = F(1 / F(0.6))

export function cooldownLevelNative(input: unknown): CooldownResult<{ multiplierBits: string; divisionBits: string; cardPercent?: number }> {
  if (!plain(input, ['level'])) return unsupported('invalid-level-input')
  if (absent(input.level)) return unknown('missing-level')
  if (!integer(input.level, 1, 12)) return unsupported('level-range')
  const multiplier = celerityMultiplier(input.level)
  return known({ multiplierBits: cooldownBits(multiplier), divisionBits: cooldownBits(celerityDivision(input.level)),
    ...(input.level <= 3 ? { cardPercent: descriptionInteger(F(F(1 - multiplier) * 100)) } : {}) })
}

export function cooldownFormatterNative(input: unknown): CooldownResult<{ visible: boolean; cardSeconds?: number; formatterKind?: 'integer' | 'fractional' }> {
  if (!plain(input, ['seconds'])) return unsupported('invalid-formatter-input')
  if (absent(input.seconds)) return unknown('missing-seconds')
  if (!secondsInput(input.seconds)) return unsupported('seconds-range')
  const value = F(input.seconds)
  if (value === 0) return known({ visible: false })
  const integerArgument = descriptionInteger(value)
  return known(integerArgument === value ? { visible: true, cardSeconds: integerArgument, formatterKind: 'integer' }
    : { visible: true, cardSeconds: value, formatterKind: 'fractional' })
}

export const COOLDOWN_ARTIFACT_BASES = {
  'boots-of-swiftness': 5, harvester: 4, 'lightning-rod': 2, 'corrupted-seeds': 10,
  'gong-of-weakening': 20, 'totem-of-shielding': 20, 'enchanters-tome': 15, 'shadow-shifter': 5,
} as const
export type CooldownArtifactId = keyof typeof COOLDOWN_ARTIFACT_BASES
export const COOLDOWN_GETTER_ARTIFACT_IDS = ['boots-of-swiftness', 'harvester', 'lightning-rod', 'corrupted-seeds',
  'gong-of-weakening', 'totem-of-shielding', 'enchanters-tome'] as const
export type CooldownGetterArtifactId = typeof COOLDOWN_GETTER_ARTIFACT_IDS[number]
export const isCooldownGetterArtifact = (id: unknown): id is CooldownGetterArtifactId => COOLDOWN_GETTER_ARTIFACT_IDS.some((candidate) => candidate === id)
const isArtifact = (value: unknown): value is CooldownArtifactId => typeof value === 'string' && Object.hasOwn(COOLDOWN_ARTIFACT_BASES, value)

export function cooldownCardNative(input: unknown): CooldownResult<{ baseSecondsBits: string; cardSeconds: number }> {
  if (!plain(input, ['artifactId'])) return unsupported('invalid-card-input')
  if (absent(input.artifactId)) return unknown('missing-artifact')
  if (!isArtifact(input.artifactId)) return unsupported('unreviewed-artifact')
  const seconds = COOLDOWN_ARTIFACT_BASES[input.artifactId]
  const formatted = cooldownFormatterNative({ seconds })
  if (formatted.status !== 'known') return formatted
  if (!formatted.value.visible || formatted.value.formatterKind !== 'integer' || formatted.value.cardSeconds === undefined)
    return unsupported('artifact-base-formatter-range')
  return known({ baseSecondsBits: cooldownBits(seconds), cardSeconds: formatted.value.cardSeconds })
}

export type CooldownRecord = { readonly kind: 'cool-down'; readonly level: number; readonly qualified: boolean }
  | { readonly kind: 'guard'; readonly qualified: boolean }
export function cooldownCompositionNative(input: unknown): CooldownResult<{ multiplierBits: string; secondsBits: string }> {
  if (!plain(input, ['artifactId', 'records', 'overrideSeconds'])) return unsupported('invalid-composition-input')
  const { artifactId, records, overrideSeconds } = input
  if ([artifactId, records, overrideSeconds].some(absent)) return unknown('missing-composition-input')
  if (!isCooldownGetterArtifact(artifactId) || !Array.isArray(records) || records.length > 2 || !secondsInput(overrideSeconds)) return unsupported('composition-range')
  const kinds = new Set<string>()
  let denominator = F(1)
  for (let index = 0; index < records.length; index++) {
    const record = records[index]
    if (!Object.hasOwn(records, index) || absent(record)) return unknown('missing-division-record')
    if (!plain(record, ['kind', 'level', 'qualified'])) return unsupported('invalid-division-record')
    const { kind, level, qualified } = record
    if ([kind, qualified].some(absent)) return unknown('missing-division-field')
    if ((kind !== 'cool-down' && kind !== 'guard') || kinds.has(kind) || typeof qualified !== 'boolean') return unsupported('division-record-range')
    kinds.add(kind)
    if (kind === 'cool-down') {
      if (absent(level)) return unknown('missing-division-level')
      if (!integer(level, 1, 12)) return unsupported('division-level-range')
    } else if (Object.hasOwn(record, 'level')) return unsupported('unexpected-guard-level')
    if (qualified) {
      const magnitude = kind === 'guard' ? guardDivision : celerityDivision(level as number)
      denominator = F(F(denominator + magnitude) - F(1))
    }
  }
  const multiplier = F(1 / denominator)
  const product = F(COOLDOWN_ARTIFACT_BASES[artifactId] * multiplier)
  const override = F(overrideSeconds)
  return known({ multiplierBits: cooldownBits(multiplier), secondsBits: cooldownBits(override > 0 && override < product ? override : product) })
}
