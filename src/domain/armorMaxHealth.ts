import replay from '../../research/native/ranged-final-20261101/verification.json' with { type: 'json' }

export const ARMOR_MAX_HEALTH_SCOPE = {
  gameVersion: '1.17.0.0',
  build: '12688467_cert_bugfixpatch1_2022-11-23',
  platform: 'windows-x64',
  context: 'windows-x64-armor-max-health-sole-power-effect',
} as const

export const ARMOR_MAX_HEALTH_PROVIDER = 'sdk-22621-sse2-mxcsr-1f80'
export const ARMOR_MAX_HEALTH_TERMINAL = 'max-health-float-property-write'
export const ARMOR_MAX_HEALTH_IDS = [
  'mercenary-armor', 'hunter-s-armor', 'guard-s-armor', 'archer-s-armor', 'plate-armor', 'reinforced-mail',
  'full-metal-armor', 'cauldron-armor', 'stalwart-armor',
] as const

export interface ArmorMaxHealthRequest {
  readonly armorId?: string
  readonly gameVersion?: string
  readonly build?: string
  readonly platform?: string
  readonly context?: string
  readonly internalPowerBits?: unknown
  readonly provider?: unknown
  readonly baseHp?: unknown
  readonly soleMaxHealthEffectConfirmed?: unknown
  readonly targetWriteConfirmed?: unknown
}

type MaxHealthResult =
  | { readonly state: 'known'; readonly hp: number; readonly terminal: typeof ARMOR_MAX_HEALTH_TERMINAL }
  | { readonly state: 'unknown' | 'unsupported'; readonly reason: string }

const powerWords = new Map(replay.completePowerCases.map(({ itemPowerBits, powfBits }) => [itemPowerBits, powfBits]))
const word = new DataView(new ArrayBuffer(4))
const F = Math.fround

export function calculateArmorMaxHealthNative(request: ArmorMaxHealthRequest): MaxHealthResult {
  const keys = Object.keys(ARMOR_MAX_HEALTH_SCOPE) as (keyof typeof ARMOR_MAX_HEALTH_SCOPE)[]
  if (request.armorId === undefined || keys.some((key) => request[key] === undefined)) {
    return { state: 'unknown', reason: 'missing-reviewed-max-health-scope' }
  }
  if (!ARMOR_MAX_HEALTH_IDS.some((id) => id === request.armorId)
    || keys.some((key) => request[key] !== ARMOR_MAX_HEALTH_SCOPE[key])) {
    return { state: 'unsupported', reason: 'outside-reviewed-max-health-scope' }
  }
  const { internalPowerBits, provider, baseHp, soleMaxHealthEffectConfirmed, targetWriteConfirmed } = request
  if ([internalPowerBits, provider, baseHp, soleMaxHealthEffectConfirmed, targetWriteConfirmed].some((value) => value === undefined)) {
    return { state: 'unknown', reason: 'missing-max-health-input' }
  }
  if (provider !== ARMOR_MAX_HEALTH_PROVIDER || soleMaxHealthEffectConfirmed !== true || targetWriteConfirmed !== true
    || typeof internalPowerBits !== 'string' || !/^[a-f0-9]{8}$/i.test(internalPowerBits) || typeof baseHp !== 'number') {
    return { state: 'unsupported', reason: 'outside-confirmed-max-health-route' }
  }
  const base = F(baseHp)
  if (!Number.isFinite(base) || base < 2 ** -126) {
    return { state: 'unsupported', reason: 'base-hp-outside-positive-binary32-range' }
  }
  const powfBits = powerWords.get(internalPowerBits.toLowerCase())
  if (powfBits === undefined) return { state: 'unsupported', reason: 'power-not-in-pinned-crt-replay' }

  word.setUint32(0, Number.parseInt(powfBits, 16))
  const powf = word.getFloat32(0)
  const healthScalar = F(Math.max(F(F(powf * 0.75) - 0.75), 0) + 1)
  // The default Custom evaluation returns this positive scalar. Retain the Native rounding for stack and channel.
  const stacked = F(F(healthScalar - 1) + 1)
  const multiplier = F(F(1 + stacked) - 1)
  const hp = F(base * multiplier)
  if (!Number.isFinite(hp)) return { state: 'unsupported', reason: 'max-health-overflow' }
  return { state: 'known', hp, terminal: ARMOR_MAX_HEALTH_TERMINAL }
}
