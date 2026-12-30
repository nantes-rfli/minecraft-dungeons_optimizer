import type { InventoryGridItem } from '../inventory/gridPresentation'

export const damageItemLabel = (item: InventoryGridItem) =>
  `${item.catalog.name.ja ?? item.catalog.name.en} · Power ${item.powerLevel} · ${item.instanceId}`
export const formatDamageNumber = (value: number) => Number(value.toPrecision(9)).toString()
export const formatDamageExtent = ([min, max]: readonly [number, number]) =>
  min === max ? formatDamageNumber(min) : `${formatDamageNumber(min)} ～ ${formatDamageNumber(max)}`
