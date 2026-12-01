export const ARMOR_DODGE_RECHARGE_SCOPE = {
  gameVersion: '1.17.0.0',
  build: '12688467_cert_bugfixpatch1_2022-11-23',
  platform: 'windows-x64',
  context: 'windows-x64-dodge-recharge-id19-only',
} as const

export const ARMOR_DODGE_RECHARGE_IDS = [
  'plate-armor', 'reinforced-mail', 'full-metal-armor', 'cauldron-armor', 'stalwart-armor',
] as const

export const ARMOR_DODGE_RECHARGE_TERMINAL = 'id19-dodge-recharge-base-duration-write'

export interface ArmorDodgeRechargeRequest {
  readonly armorId?: string
  readonly gameVersion?: string
  readonly build?: string
  readonly platform?: string
  readonly context?: string
  readonly baseSeconds?: unknown
  readonly soleId19ModifierConfirmed?: unknown
  readonly rechargeWriteConfirmed?: unknown
}

type DodgeRechargeResult =
  | { readonly state: 'known'; readonly seconds: number; readonly terminal: typeof ARMOR_DODGE_RECHARGE_TERMINAL }
  | { readonly state: 'unknown' | 'unsupported'; readonly reason: string }

export function calculateArmorDodgeRechargeNative(request: ArmorDodgeRechargeRequest): DodgeRechargeResult {
  const keys = Object.keys(ARMOR_DODGE_RECHARGE_SCOPE) as (keyof typeof ARMOR_DODGE_RECHARGE_SCOPE)[]
  if (request.armorId === undefined || keys.some((key) => request[key] === undefined)) {
    return { state: 'unknown', reason: 'missing-reviewed-dodge-scope' }
  }
  if (!ARMOR_DODGE_RECHARGE_IDS.some((id) => id === request.armorId)
    || keys.some((key) => request[key] !== ARMOR_DODGE_RECHARGE_SCOPE[key])) {
    return { state: 'unsupported', reason: 'outside-reviewed-dodge-scope' }
  }
  const { baseSeconds, soleId19ModifierConfirmed, rechargeWriteConfirmed } = request
  if (baseSeconds === undefined || soleId19ModifierConfirmed === undefined || rechargeWriteConfirmed === undefined) {
    return { state: 'unknown', reason: 'missing-dodge-recharge-input' }
  }
  if (soleId19ModifierConfirmed !== true || rechargeWriteConfirmed !== true || typeof baseSeconds !== 'number') {
    return { state: 'unsupported', reason: 'outside-confirmed-dodge-recharge-route' }
  }
  const base = Math.fround(baseSeconds)
  if (!Number.isFinite(base) || base < 2 ** -126) {
    return { state: 'unsupported', reason: 'base-seconds-outside-positive-binary32-range' }
  }
  // A single qualified ID 19 record evaluates to 2. The reviewed duration capture uses coefficient 1 and no offsets or curves.
  const seconds = Math.fround(base * 2)
  if (!Number.isFinite(seconds)) return { state: 'unsupported', reason: 'duration-overflow' }
  return { state: 'known', seconds, terminal: ARMOR_DODGE_RECHARGE_TERMINAL }
}
