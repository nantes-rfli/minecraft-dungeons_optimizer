/**
 * Reviewed Windows x64 1.17.0.0 Native record boundaries. The normal-context
 * objects and transition rows describe the synthetic endpoint, not game saves.
 */
export const ENCHANT_COMPOSITION_SCOPE = {
  gameVersion: '1.17.0.0',
  build: '12688467_cert_bugfixpatch1_2022-11-23',
} as const

export const NATIVE_SELECTABLE_ENCHANTMENTS = {
  sharpness: 1, looting: 3, prospector: 4, 'critical-hit': 8,
} as const

const selectableIds = new Set<number>(Object.values(NATIVE_SELECTABLE_ENCHANTMENTS))
const stackingIds = new Set([1, 3, 4, 12, 94])
const nonStackingIds = new Set([8, 16, 22, 37, 51, 53, 61, 66, 135])
const isReviewed = (id: number) => stackingIds.has(id) || nonStackingIds.has(id)
type Row = [id: number, level: number, source: number, invested: number]
type Incoming = [id: number, level: number, source: number]
type Existing = [...Incoming, instance: number, special: boolean]
type Position = [id: number, level: number, invested: number]
type Operation = 'ignore' | 'blocked' | 'new' | 'release+reattach'
type Callback = [phase: 'release' | 'reattach', instance: number, id: number, level: number]
type Range = readonly [number, number]
type Unavailable = { readonly status: 'unknown' | 'unsupported'; readonly reason: string }
type Result<T> = { readonly status: 'known'; readonly value: T } | Unavailable

const known = <T>(value: T) => ({ status: 'known' as const, value })
const unknown = (reason: string) => ({ status: 'unknown' as const, reason })
const unsupported = (reason: string) => ({ status: 'unsupported' as const, reason })
const missing = (value: unknown) => value === undefined || value === null
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
  && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
const hasOnlyFields = (input: Record<string, unknown>, ...fields: string[]) =>
  Reflect.ownKeys(input).every((key) => typeof key === 'string' && fields.includes(key))
const integer = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high

const idRange: Range = [0, 255]
const levelRange: Range = [0, 3]
const sourceRange: Range = [0, 3]
const investedRange: Range = [0, 100]
const instanceRange: Range = [1, 9]
const flagRange: Range = [0, 1]
const rowRanges = [idRange, levelRange, sourceRange, investedRange]
const incomingRanges = [idRange, levelRange, sourceRange]
const existingRanges = [idRange, [1, 12] as const, [1, 3] as const, instanceRange, 'boolean' as const]
const positionRanges = [idRange, levelRange, investedRange]

function rowIssue(value: unknown, ranges: readonly (Range | 'boolean')[], id: string): Unavailable | undefined {
  if (missing(value)) return unknown('missing-' + id)
  if (!Array.isArray(value) || value.length !== ranges.length) return unsupported('invalid-' + id)
  for (const [index, range] of ranges.entries()) {
    if (missing(value[index])) return unknown('missing-' + id + '-field')
    if (range === 'boolean' ? typeof value[index] !== 'boolean' : !integer(value[index], ...range)) {
      return unsupported('invalid-' + id + '-field')
    }
  }
}

function rowListIssue(value: unknown, maxLength: number, ranges: readonly (Range | 'boolean')[], id: string, minLength = 0): Unavailable | undefined {
  if (missing(value)) return unknown('missing-' + id)
  if (!Array.isArray(value) || value.length < minLength || value.length > maxLength) return unsupported('invalid-' + id)
  for (const row of value) {
    const issue = rowIssue(row, ranges, id + '-row')
    if (issue) return issue
  }
}

/** Generated, then Permanent, then the unmodified gold row when explicitly gilded. */
export function enumerateNativeEnchantments(input: unknown): Result<{ rows: Row[] }> {
  if (!record(input)) return unsupported('invalid-enumeration-input')
  if (!hasOnlyFields(input, 'generated', 'permanent', 'gilded', 'gold')) return unsupported('unreviewed-enumeration-condition')
  const { generated, permanent, gilded, gold } = input
  if (missing(gilded)) return unknown('missing-gilded-flag')
  if (typeof gilded !== 'boolean') return unsupported('invalid-gilded-flag')
  const issue = rowListIssue(generated, 9, rowRanges, 'generated')
    ?? rowListIssue(permanent, 4, [...rowRanges, [0, 3]], 'permanent')
    ?? (gilded ? rowIssue(gold, rowRanges, 'gold') : undefined)
  if (issue) return issue
  const rows: Row[] = [
    ...(generated as Row[]).map<Row>(([id, level, , invested]) => [id, level, 2, invested]),
    ...(permanent as [...Row, number][]).map<Row>(([id, level, , invested]) => [id, level, 1, invested]),
  ]
  if (gilded) rows.push([...(gold as Row)])
  return rows.some(([id]) => !isReviewed(id)) ? unsupported('unreviewed-enumeration-id') : known({ rows })
}

/** Process normal-context branches and record requests to release and reattach. */
export function aggregateNativeEnchantments(input: unknown): Result<{ objects: Existing[]; operations: Operation[]; callbacks: Callback[] }> {
  if (!record(input)) return unsupported('invalid-aggregation-input')
  if (!hasOnlyFields(input, 'instance', 'incoming', 'existing')) return unsupported('unreviewed-aggregation-condition')
  const { instance, incoming, existing } = input
  if (missing(instance)) return unknown('missing-instance')
  if (!integer(instance, ...instanceRange)) return unsupported('invalid-instance')
  const issue = rowListIssue(incoming, 16, incomingRanges, 'incoming')
    ?? rowListIssue(existing, 16, existingRanges, 'existing')
  if (issue) return issue
  const prior = existing as Existing[]
  const records = incoming as Incoming[]
  if (records.length + prior.length > 16) return unsupported('aggregation-row-limit')
  if ([...records, ...prior].some(([id]) => !isReviewed(id))) {
    return unsupported('unreviewed-aggregation-id')
  }

  const objects = prior.map<Existing>((row) => [...row])
  const operations: Operation[] = []
  const callbacks: Callback[] = []
  for (const [id, level, source] of records) {
    if (level === 0) {
      operations.push('ignore')
      continue
    }
    if (objects.some(([currentId, , , , special]) => currentId === id && special)) {
      operations.push('blocked')
      continue
    }
    const sameItem = objects.find(([currentId, , , currentInstance]) => currentId === id && currentInstance === instance)
    if (sameItem && stackingIds.has(id)) {
      callbacks.push(['release', instance, id, sameItem[1]])
      sameItem[1] += level
      callbacks.push(['reattach', instance, id, sameItem[1]])
      operations.push('release+reattach')
    } else {
      objects.push([id, level, source, instance, false])
      operations.push('new')
    }
  }
  return known({ objects, operations, callbacks })
}

/** One Next Tier transition, under the reviewed ordinary point check. */
export function advanceNativeEnchant(input: unknown): Result<{ canEnchant: boolean; rows: Row[] }> {
  if (!record(input)) return unsupported('invalid-selection-input')
  if (!hasOnlyFields(input, 'position', 'balance', 'spent', 'gilded', 'owner', 'positions')) return unsupported('unreviewed-selection-condition')
  const { position, balance, spent, gilded, owner, positions } = input
  if ([position, balance, spent, gilded, owner].some(missing)) return unknown('missing-selection-condition')
  if (!integer(position, 0, 100) || !integer(balance, 0, 1000) || !integer(spent, 0, balance)
    || !integer(gilded, ...flagRange) || typeof owner !== 'boolean') return unsupported('invalid-selection-condition')
  const issue = rowListIssue(positions, 9, positionRanges, 'positions', 9)
  if (issue) return issue
  const available = positions as Position[]
  if (available.some(([id]) => !selectableIds.has(id))) return unsupported('unreviewed-selection-id')
  const rows = available.map<Row>(([id, level, invested]) => [id, level, 2, invested])
  const selected = rows[position]
  if (!owner || !selected || selected[1] === 3) return known({ canEnchant: false, rows })
  const first = Math.floor(position / 3) * 3
  if (rows.slice(first, first + 3).some(([, level], index) => first + index !== position && level > 0)) {
    return known({ canEnchant: false, rows })
  }
  const newLevel = selected[1] + 1
  const surcharge = (selected[0] === NATIVE_SELECTABLE_ENCHANTMENTS['critical-hit'] ? 1 : 0) + gilded
  const cost = newLevel + surcharge
  if (balance - spent < cost) return known({ canEnchant: false, rows })
  selected[1] = newLevel
  selected[3] = selected[3] === 0 ? newLevel * (newLevel + 1) / 2 + newLevel * surcharge : selected[3] + cost
  return known({ canEnchant: true, rows })
}
