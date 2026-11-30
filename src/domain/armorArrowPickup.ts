export const ARMOR_ARROW_PICKUP_SCOPE = {
  gameVersion: '1.17.0.0',
  build: '12688467_cert_bugfixpatch1_2022-11-23',
  platform: 'windows-x64',
  context: 'windows-x64-reviewed-accepted-ordinary-arrow-pickup',
} as const

export const ARMOR_ARROW_PICKUP_IDS = ['hunter-s-armor', 'guard-s-armor', 'archer-s-armor'] as const
export type ArmorArrowPickupId = (typeof ARMOR_ARROW_PICKUP_IDS)[number]

export interface ArmorArrowPickupRequest {
  readonly armorId?: string
  readonly gameVersion?: string
  readonly build?: string
  readonly platform?: string
  readonly context?: string
  readonly afterBaseBeforeBonus?: unknown
}

const bonusArrows = 10
const maxStock = 0x7fffffff

export function calculateArmorArrowPickupNative(request: ArmorArrowPickupRequest) {
  const { armorId, afterBaseBeforeBonus: stock } = request
  const scope = ARMOR_ARROW_PICKUP_SCOPE
  if (armorId === undefined || Object.keys(scope).some((key) => request[key as keyof typeof scope] === undefined)) {
    return { state: 'unknown', reason: 'missing-reviewed-armor-pickup-scope' } as const
  }
  if (!ARMOR_ARROW_PICKUP_IDS.some((id) => id === armorId)
    || Object.entries(scope).some(([key, value]) => request[key as keyof typeof scope] !== value)) {
    return { state: 'unsupported', reason: 'outside-reviewed-armor-pickup-scope' } as const
  }
  if (stock === undefined) return { state: 'unknown', reason: 'missing-after-base-stock' } as const
  if (typeof stock !== 'number' || !Number.isInteger(stock) || stock < 0 || stock > maxStock - bonusArrows) {
    return { state: 'unsupported', reason: 'stock-or-result-outside-int32-range' } as const
  }
  return {
    state: 'known', arrows: stock + bonusArrows, terminal: 'ordinary-arrow-bonus-current-stock-store',
  } as const
}
