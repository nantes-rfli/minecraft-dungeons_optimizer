/** Scoped recovery requests and accepted single-writer Health writes, Windows x64 1.17.0.0. */
export const RECOVERY_SCOPE = { gameVersion: '1.17.0.0', build: '12688467_cert_bugfixpatch1_2022-11-23', platform: 'windows-x64' } as const
export const RECOVERY_KINDS = ['leeching', 'anima-melee', 'anima-ranged'] as const
export type RecoveryKind = typeof RECOVERY_KINDS[number]
export type RecoveryTier = 1 | 2 | 3
export const MAX_RECOVERY_HEALTH = 2 ** 30
export const MAX_RECOVERY_MULTIPLIER = 4
export const MAX_RECOVERY_SEQUENCE_EVENTS = 32
export type RecoveryUnavailable = { readonly status: 'unknown' | 'unsupported'; readonly reason: string }
export type RecoveryResult<T> = { readonly status: 'known'; readonly value: T } | RecoveryUnavailable
const known = <T>(value: T): RecoveryResult<T> => ({ status: 'known', value })
const unknown = (reason: string): RecoveryUnavailable => ({ status: 'unknown', reason })
const unsupported = (reason: string): RecoveryUnavailable => ({ status: 'unsupported', reason })
const missing = (value: unknown) => value === undefined || value === null
const F = Math.fround
const word = new DataView(new ArrayBuffer(4))
export function recoveryBits(value: number) { word.setFloat32(0, value); return word.getUint32(0).toString(16).padStart(8, '0') }
export function recoveryFromBits(bits: string) { word.setUint32(0, Number.parseInt(bits, 16)); return word.getFloat32(0) }
const normalOrZero = (value: number) => Number.isFinite(value) && !Object.is(value, -0) && (value === 0 || Math.abs(value) >= 2 ** -126)
const finite = (value: unknown, lower: number, upper: number): value is number => typeof value === 'number'
  && Number.isFinite(value) && value >= lower && value <= upper && !Object.is(value, -0) && normalOrZero(F(value))
  && (value === 0 || Math.abs(value) >= 2 ** -126)
function plain(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
    && Reflect.ownKeys(value).every((key) => typeof key === 'string' && keys.includes(key))
}
const isTier = (value: unknown): value is RecoveryTier => value === 1 || value === 2 || value === 3
const isKind = (value: unknown): value is RecoveryKind => RECOVERY_KINDS.some((kind) => kind === value)
export type RecoveryFields = { readonly kind: 'leeching'; readonly tier: RecoveryTier; readonly role: 3; readonly victimCurrent: number; readonly victimMax: number }
  | { readonly kind: 'anima-melee' | 'anima-ranged'; readonly tier: RecoveryTier; readonly role: 3 }
export type RecoveryEvent = { readonly id: string; readonly kind: 'health-observation'; readonly current: number }
  | (RecoveryFields & { readonly id: string; readonly multiplier: number })
export interface RecoverySequence { readonly ownerCurrent: number; readonly ownerMax: number; readonly events: readonly RecoveryEvent[] }
interface OwnerHealth { readonly ownerCurrent: number; readonly ownerMax: number }
function health(current: unknown, maximum: unknown): RecoveryResult<OwnerHealth> {
  if ([current, maximum].some(missing)) return unknown('missing-owner-health')
  if (!finite(maximum, 0, MAX_RECOVERY_HEALTH) || maximum === 0 || !finite(current, 0, maximum) || current === 0)
    return unsupported('owner-health-range')
  return known({ ownerCurrent: F(current), ownerMax: F(maximum) })
}
function recoveryFields(input: Record<string, unknown>): RecoveryResult<RecoveryFields> {
  const { kind, tier, role, victimCurrent, victimMax } = input
  if ([kind, tier, role].some(missing)) return unknown('missing-request-condition')
  if (!isKind(kind) || !isTier(tier) || role !== 3) return unsupported('request-condition-range')
  if (kind !== 'leeching') {
    if (Object.hasOwn(input, 'victimCurrent') || Object.hasOwn(input, 'victimMax')) return unsupported('unexpected-victim-input')
    return known({ kind, tier, role })
  }
  if ([victimCurrent, victimMax].some(missing)) return unknown('missing-victim-health')
  if (!finite(victimMax, 0, MAX_RECOVERY_HEALTH) || victimMax === 0 || !finite(victimCurrent, -MAX_RECOVERY_HEALTH, victimMax))
    return unsupported('victim-health-range')
  return known({ kind, tier, role, victimCurrent: F(victimCurrent), victimMax: F(victimMax) })
}
export type RecoveryRequest = { readonly requested: false } | { readonly requested: true; readonly rawBits: string; readonly setByCallerBits: string }
const requestKeys = ['kind', 'tier', 'role', 'ownerCurrent', 'ownerMax', 'victimCurrent', 'victimMax'] as const
function request(owner: OwnerHealth, effect: RecoveryFields): RecoveryResult<RecoveryRequest> {
  const { ownerCurrent, ownerMax } = owner
  if (effect.kind === 'leeching' ? effect.victimCurrent > 0 : ownerCurrent >= ownerMax) return known({ requested: false })
  const base = effect.kind === 'leeching' ? F(.05) : effect.kind === 'anima-melee' ? F(.02) : F(.04)
  const coefficient = F(F(F(.02) * (effect.tier - 1)) + base)
  const raw = F(coefficient * (effect.kind === 'leeching' ? effect.victimMax : ownerMax))
  const setByCaller = effect.kind === 'leeching' ? raw : F(Math.min(F(ownerCurrent + raw), ownerMax) - ownerCurrent)
  if (raw === 0 || !normalOrZero(raw) || !normalOrZero(setByCaller)) return unsupported('request-arithmetic-range')
  return known({ requested: true, rawBits: recoveryBits(raw), setByCallerBits: recoveryBits(setByCaller) })
}
export function recoveryRequestNative(input: unknown): RecoveryResult<RecoveryRequest> {
  if (!plain(input, requestKeys)) return unsupported('request-fields')
  const owner = health(input.ownerCurrent, input.ownerMax)
  if (owner.status !== 'known') return owner
  const fields = recoveryFields(input)
  return fields.status === 'known' ? request(owner.value, fields.value) : fields
}

export interface RecoveryWrite { readonly customBits: string; readonly proposedBits: string; readonly afterBits: string }
function apply(owner: OwnerHealth, setByCaller: number, multiplier: number): RecoveryResult<RecoveryWrite> {
  const custom = F(setByCaller * multiplier)
  if (!normalOrZero(custom) || custom === 0 && setByCaller > 0 && multiplier > 0) return unsupported('write-arithmetic-range')
  const proposed = F(owner.ownerCurrent + custom)
  const after = Math.min(proposed, owner.ownerMax)
  return known({ customBits: recoveryBits(custom), proposedBits: recoveryBits(proposed), afterBits: recoveryBits(after) })
}
export function recoveryApplyNative(input: unknown): RecoveryResult<RecoveryWrite> {
  if (!plain(input, ['ownerCurrent', 'ownerMax', 'setByCaller', 'multiplier'])) return unsupported('write-fields')
  const owner = health(input.ownerCurrent, input.ownerMax)
  if (owner.status !== 'known') return owner
  const { setByCaller, multiplier } = input
  if ([setByCaller, multiplier].some(missing)) return unknown('missing-write-input')
  if (!finite(setByCaller, 0, MAX_RECOVERY_HEALTH) || !finite(multiplier, 0, MAX_RECOVERY_MULTIPLIER)) return unsupported('write-input-range')
  return apply(owner.value, F(setByCaller), F(multiplier))
}

const eventId = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
export function prepareRecoverySequence(input: unknown): RecoveryResult<RecoverySequence> {
  if (!plain(input, ['ownerCurrent', 'ownerMax', 'events'])) return unsupported('sequence-fields')
  const owner = health(input.ownerCurrent, input.ownerMax)
  if (owner.status !== 'known') return owner
  if (missing(input.events)) return unknown('missing-events')
  if (!Array.isArray(input.events) || input.events.length < 1 || input.events.length > MAX_RECOVERY_SEQUENCE_EVENTS) return unsupported('sequence-length')
  const seen = new Set<string>()
  const events: RecoveryEvent[] = []
  for (let index = 0; index < input.events.length; index++) {
    const entry = input.events[index]
    if (!Object.hasOwn(input.events, index) || missing(entry)) return unknown('missing-event')
    if (!plain(entry, ['id', 'kind', 'tier', 'role', 'multiplier', 'victimCurrent', 'victimMax', 'current'])) return unsupported('event-fields')
    const { id, kind } = entry
    if ([id, kind].some(missing)) return unknown('missing-event-id-or-kind')
    if (typeof id !== 'string' || !eventId.test(id) || seen.has(id)) return unsupported('event-id-or-duplicate')
    seen.add(id)
    if (kind === 'health-observation') {
      if (!plain(entry, ['id', 'kind', 'current'])) return unsupported('observation-fields')
      const observed = health(entry.current, input.ownerMax)
      if (observed.status !== 'known') return observed
      events.push({ id, kind, current: observed.value.ownerCurrent })
      continue
    }
    if (Object.hasOwn(entry, 'current')) return unsupported('unexpected-observed-health')
    if (missing(entry.multiplier)) return unknown('missing-event-multiplier')
    if (!finite(entry.multiplier, 0, MAX_RECOVERY_MULTIPLIER)) return unsupported('event-multiplier-range')
    const fields = recoveryFields(entry)
    if (fields.status !== 'known') return fields
    events.push({ id, ...fields.value, multiplier: F(entry.multiplier) })
  }
  return known({ ...owner.value, events })
}
export type RecoveryStep = { readonly id: string; readonly requested: false; readonly afterBits: string }
  | ({ readonly id: string } & Extract<RecoveryRequest, { requested: true }> & RecoveryWrite)
export interface RecoverySequenceResult { readonly events: readonly RecoveryStep[]; readonly afterBits: string }
export function recoverySequenceNative(input: unknown): RecoveryResult<RecoverySequenceResult> {
  const prepared = prepareRecoverySequence(input)
  if (prepared.status !== 'known') return prepared
  const { ownerMax, events } = prepared.value
  let ownerCurrent = prepared.value.ownerCurrent
  const results: RecoveryStep[] = []
  for (const event of events) {
    if (event.kind === 'health-observation') ownerCurrent = event.current
    else {
      const owner = { ownerCurrent, ownerMax }
      const scoped = request(owner, event)
      if (scoped.status !== 'known') return scoped
      if (scoped.value.requested) {
        const write = apply(owner, recoveryFromBits(scoped.value.setByCallerBits), event.multiplier)
        if (write.status !== 'known') return write
        ownerCurrent = recoveryFromBits(write.value.afterBits)
        results.push({ id: event.id, ...scoped.value, ...write.value })
        continue
      }
    }
    results.push({ id: event.id, requested: false, afterBits: recoveryBits(ownerCurrent) })
  }
  return known({ events: results, afterBits: recoveryBits(ownerCurrent) })
}
