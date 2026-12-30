import { resolveEnchantment } from '../data/enchantmentCatalog'
import type { InventoryGridItem } from '../inventory/gridPresentation'

const name = (id: string) => resolveEnchantment(id)?.name.ja ?? id

export function SharpnessCardSlots({ weapon }: { readonly weapon: InventoryGridItem }) {
  return <>
    <ul>{weapon.enchantmentSlots.map(({ candidates: choices, selected }, index) => <li key={index}>
      枠 {index + 1} · {choices.map(name).join(' / ')} · {selected ? `${name(selected.enchantmentId)} Tier ${selected.tier}` : '選択なし'}
    </li>)}</ul>
    <p>{weapon.gildedEnchantment ? `金色枠 ${name(weapon.gildedEnchantment.enchantmentId)} Tier ${weapon.gildedEnchantment.tier}` : '金色枠なし'}</p>
  </>
}
