// Windows x64 1.17.0.0. The deterministic endpoints and the explicit
// independent-uniform scenario use the same binary32 thresholds.
export const EMERALD_COMPOSITION_SCOPE = {
  gameVersion: '1.17.0.0', build: '12688467_cert_bugfixpatch1_2022-11-23', platform: 'windows-x64',
} as const

type Unavailable = { readonly status: 'unknown' | 'unsupported'; readonly reason: string }
type Result<T> = { readonly status: 'known'; readonly value: T } | Unavailable
const known = <T>(value: T): Result<T> => ({ status: 'known', value })
const unknown = (reason: string): Unavailable => ({ status: 'unknown', reason })
const unsupported = (reason: string): Unavailable => ({ status: 'unsupported', reason })
const missing = (value: unknown): boolean => value === undefined || value === null
const whole = (value: unknown, lo: number, hi: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= lo && value <= hi
const plain = (value: unknown, fields: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  && Reflect.ownKeys(value).every((key) => typeof key === 'string' && fields.includes(key))
const f = Math.fround
const N = 32768
const radix = BigInt(N)
const drawScalar = f(1 / (N - 1))
const draw = (value: number) => f(value * drawScalar)
const small = f(.02)
const baseEmerald = f(.04)
const luckyChance = f(.05)
const maxima = [f(.12), f(.08), f(.06)]
const interpolate = (max: number, fraction: number) => f(small + f(f(max - small) * f(fraction)))

function extraThreshold(base: number, level: number) {
  const enhanced = Math.min(1, f(base * (1 + level)))
  return f(1 - f(f(1 - enhanced) / f(1 - base)))
}

function integerList(value: unknown, maximumSize: number, lo: number, hi: number): Unavailable | undefined {
  if (missing(value)) return unknown('missing-list')
  if (!Array.isArray(value) || value.length > maximumSize) return unsupported('invalid-list')
  // Missing indices are unknown even for sparse arrays from non-JSON callers.
  for (let index = 0; index < value.length; ++index) {
    if (!Object.hasOwn(value, index) || missing(value[index])) return unknown('missing-list-entry')
  }
  if (value.some((entry) => !whole(entry, lo, hi))) return unsupported('invalid-list-entry')
}

function historyProbabilities(history: unknown): Result<number[]> {
  if (missing(history)) return unknown('missing-history')
  if (history === 'absent' || history === 'max') return known(maxima.map((max) => interpolate(max, history === 'max' ? 1 : 0)))
  if (!plain(history, ['food', 'lastConsumable', 'lastArrow', 'now'])) return unsupported('invalid-history')
  const { food, lastConsumable, lastArrow, now } = history
  if ([food, lastConsumable, lastArrow, now].some(missing)) return unknown('missing-history-field')
  if (typeof food !== 'number' || !Number.isFinite(food) || food < 0 || food > 1 || !whole(now, 0, 2000)
    || !whole(lastConsumable, 0, now) || !whole(lastArrow, 0, now)) return unsupported('invalid-history-field')
  return known([interpolate(maxima[0]!, food), interpolate(maxima[1]!, Math.min(1, f(f(now - lastConsumable) / 200))),
    interpolate(maxima[2]!, Math.min(1, f(f(now - lastArrow) / 200)))])
}

/** Ordered Native decision thresholds and draws from the same selection used by the scenario. */
export function selectEmeraldDropNativeEvidence(input: unknown): Result<{ records: number[]; drawsUsed: number; thresholds: [number, number][] }> {
  if (!plain(input, ['prospector', 'looting', 'history', 'draws'])) return unsupported('invalid-selection-input')
  const issue = integerList(input.prospector, 3, 1, 9) ?? integerList(input.looting, 1, 1, 9) ?? integerList(input.draws, 8, 0, N - 1)
  if (issue) return issue
  const preceding = historyProbabilities(input.history)
  if (preceding.status !== 'known') return preceding
  const { prospector, looting, draws } = input as { prospector: number[]; looting: number[]; draws: number[] }
  const records: number[] = []
  const thresholds: [number, number][] = []
  const rows = [...preceding.value, baseEmerald]
  const recordKinds = [0, 1, 3, 4]
  let drawsUsed = 0
  let priorSelected = false
  for (let row = 0; row < rows.length; ++row) {
    const emerald = row === 3
    if (!emerald && priorSelected) continue
    const base = rows[row]!
    const sample = draws[drawsUsed++]
    if (sample === undefined) return unknown('insufficient-draws')
    const sampleValue = draw(sample)
    thresholds.push([base, sampleValue])
    let selected = sampleValue < base
    if (!selected && !priorSelected) {
      // A row contributes at most one selected record; the remaining same-row
      // eligible objects still consume their own draws.
      const effects = row === 1 ? looting : emerald ? prospector : []
      for (const level of effects) {
        const additional = draws[drawsUsed++]
        if (additional === undefined) return unknown('insufficient-draws')
        const threshold = extraThreshold(base, level)
        const sampleValue = draw(additional)
        thresholds.push([threshold, sampleValue])
        if (sampleValue < threshold) selected = true
      }
    }
    if (selected) {
      records.push(recordKinds[row]!)
      if (!emerald) priorSelected = true
    }
  }
  return known({ records, drawsUsed, thresholds })
}

/** Selected native record kinds in order, and the consumed prefix of external draws. */
export function selectEmeraldDropNative(input: unknown): Result<{ records: number[]; drawsUsed: number }> {
  const result = selectEmeraldDropNativeEvidence(input)
  return result.status === 'known' ? known({ records: result.value.records, drawsUsed: result.value.drawsUsed }) : result
}

function profileIssue(profile: unknown) {
  const issue = integerList(profile, 2, 1, 7)
  if (issue) return issue
  const [a, b] = profile as number[]
  if (!whole(a, 1, 3) || !whole(b, 1, 7)) return unsupported('invalid-quantity-profile')
}

function quantity(drawValue: number, a: number, b: number) {
  const base = 1 + Math.min(4, Math.trunc(f(draw(drawValue) * 5)))
  const multiplier = f(1 + f((6 * a + b - 7) * f(1 / 18)))
  return Math.trunc(f(base * multiplier))
}

export function emeraldQuantityNative(input: unknown): Result<number> {
  if (!plain(input, ['draw', 'profile'])) return unsupported('invalid-quantity-input')
  if (missing(input.draw)) return unknown('missing-draw')
  if (!whole(input.draw, 0, N - 1)) return unsupported('invalid-draw')
  const issue = profileIssue(input.profile)
  if (issue) return issue
  const [a, b] = input.profile as number[]
  return known(quantity(input.draw, a!, b!))
}

/** Carry after the callback, attempted units, and successful request returns. */
export function luckyExplorerNative(input: unknown): Result<number[][]> {
  if (!plain(input, ['tier', 'notifications', 'draws'])) return unsupported('invalid-exploration-input')
  if (missing(input.tier)) return unknown('missing-tier')
  if (!whole(input.tier, 1, 3)) return unsupported('invalid-tier')
  const issue = integerList(input.notifications, 64, 1, 1000) ?? integerList(input.draws, 64, 0, N - 1)
  if (issue) return issue
  const { notifications, draws } = input as { notifications: number[]; draws: number[] }
  if (draws.length < notifications.length) return unknown('insufficient-draws')
  if (draws.length > notifications.length) return unsupported('wrong-draw-count')
  const result: number[][] = []
  let carry = 0
  for (const [index, delta] of notifications.entries()) {
    carry += delta - 1
    const attempts = draw(draws[index]!) < luckyChance ? 2 * input.tier - 1 : 0
    result.push([carry, attempts, attempts])
  }
  return known(result)
}

export const EMERALD_HISTORY_SCENARIOS = ['history-absent', 'history-max', 'clear', 'taken', 'bounded'] as const
export type EmeraldHistoryScenario = typeof EMERALD_HISTORY_SCENARIOS[number]
export interface EmeraldExpectationInput {
  readonly prospector?: unknown
  readonly looting?: unknown
  readonly luckyTier?: unknown
  readonly eligibleDrops?: unknown
  readonly notifications?: unknown
  readonly profile?: unknown
  readonly history?: unknown
}
export interface EmeraldExpectation {
  readonly lowerNumerator: bigint
  readonly upperNumerator: bigint
  readonly denominator: bigint
  readonly dropLowerNumerator: bigint
  readonly dropUpperNumerator: bigint
  readonly explorationNumerator: bigint
}

const winsByThreshold = new Map<number, bigint>()
function wins(threshold: number) {
  const remembered = winsByThreshold.get(threshold)
  if (remembered !== undefined) return remembered
  let lo = 0
  let hi = N
  while (lo < hi) {
    const middle = Math.floor((lo + hi) / 2)
    if (draw(middle) < threshold) lo = middle + 1
    else hi = middle
  }
  const count = BigInt(lo)
  winsByThreshold.set(threshold, count)
  return count
}

const miss = (threshold: number) => radix - wins(threshold)
const missAll = (thresholds: readonly number[], slots: number) =>
  thresholds.reduce((total, threshold) => total * miss(threshold), radix ** BigInt(slots - thresholds.length))

const amountSums = new Map<string, bigint>()
function amountSum(a: number, b: number) {
  const key = a + ',' + b
  const remembered = amountSums.get(key)
  if (remembered !== undefined) return remembered
  let sum = 0
  for (let sample = 0; sample < N; sample++) sum += quantity(sample, a, b)
  const result = BigInt(sum)
  amountSums.set(key, result)
  return result
}

function precedingMissBounds(history: EmeraldHistoryScenario, looting: readonly number[]): [bigint, bigint] {
  const full = radix ** 4n
  if (history === 'clear') return [full, full]
  if (history === 'taken') return [0n, 0n]
  const low = maxima.map((max) => interpolate(max, 0))
  const high = maxima.map((max) => interpolate(max, 1))
  if (history !== 'bounded') {
    const probabilities = history === 'history-absent' ? low : high
    const value = missAll([...probabilities, ...looting.map((level) => extraThreshold(probabilities[1]!, level))], 4)
    return [value, value]
  }
  // The increasing interpolation stays between its binary32 endpoints.
  // Bound the rounded numerator and positive denominator of the Looting
  // quotient independently; this preserves inclusion without assuming
  // rounded extraThreshold(base, tier) is monotonic.
  const minConsumable = low[1]!
  const maxConsumable = high[1]!
  const [minExtras, maxExtras] = [looting.map((level) => {
    const minimumEnhanced = Math.min(1, f(minConsumable * (1 + level)))
    return Math.max(0, f(1 - f(f(1 - minimumEnhanced) / f(1 - maxConsumable))))
  }), looting.map((level) => {
    const maximumEnhanced = Math.min(1, f(maxConsumable * (1 + level)))
    return Math.min(1, f(1 - f(f(1 - maximumEnhanced) / f(1 - minConsumable))))
  })]
  return [missAll([...high, ...maxExtras], 4), missAll([...low, ...minExtras], 4)]
}

/** Conditional expected generated units. Native outcomes supply thresholds;
 * independence/uniform draws, fixed eligible event counts and successful
 * subsequent generation are declared scenario assumptions. */
export function expectedEmeraldUnits(input: EmeraldExpectationInput): Result<EmeraldExpectation> {
  if (!plain(input, ['prospector', 'looting', 'luckyTier', 'eligibleDrops', 'notifications', 'profile', 'history'])) {
    return unsupported('invalid-expectation-input')
  }
  const { prospector, looting, luckyTier, eligibleDrops, notifications, profile, history } = input
  const issue = integerList(prospector, 3, 1, 9) ?? integerList(looting, 1, 1, 9) ?? profileIssue(profile)
  if (issue) return issue
  if ([luckyTier, eligibleDrops, notifications, history].some(missing)) return unknown('missing-scenario')
  const scenario = EMERALD_HISTORY_SCENARIOS.find((value) => value === history)
  if (!whole(luckyTier, 0, 3) || !whole(eligibleDrops, 0, 1_000_000) || !whole(notifications, 0, 1_000_000) || !scenario) {
    return unsupported('invalid-scenario')
  }
  const [a, b] = profile as [number, number]
  const base = wins(baseEmerald)
  const bonusWinNumerator = radix ** 3n - missAll((prospector as number[]).map((tier) => extraThreshold(baseEmerald, tier)), 3)
  const [precedingLow, precedingHigh] = precedingMissBounds(scenario, looting as number[])
  const winNumerator = (preceding: bigint) => base * radix ** 7n + (radix - base) * preceding * bonusWinNumerator
  const dropScale = BigInt(eligibleDrops) * amountSum(a, b)
  const dropLowerNumerator = winNumerator(precedingLow) * dropScale
  const dropUpperNumerator = winNumerator(precedingHigh) * dropScale
  const explorationNumerator = BigInt(notifications) * (luckyTier === 0 ? 0n : wins(luckyChance) * BigInt(2 * luckyTier - 1)) * radix ** 8n
  return known({
    lowerNumerator: dropLowerNumerator + explorationNumerator,
    upperNumerator: dropUpperNumerator + explorationNumerator,
    dropLowerNumerator, dropUpperNumerator, explorationNumerator,
    denominator: radix ** 9n,
  })
}
