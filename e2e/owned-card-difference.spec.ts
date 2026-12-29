import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'

async function openInventory(page: Page, inventory: Inventory, purpose: 'weapon-damage' | 'defense') {
  await page.addInitScript(({ key, inventory }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 6, inventory }))
  }, { key: inventoryKey, inventory })
  await page.goto('/#/purpose/inventory')
  const owned = page.getByRole('region', { name: '用途から候補を探す', exact: true })
  await owned.getByRole('combobox', { name: '用途', exact: true }).selectOption(purpose)
  return {
    owned,
    status: owned.getByRole('status'),
    item: (id: string) => owned.locator('[data-instance-id="' + id + '"]'),
    differences: page.getByRole('region', { name: '同型所持品のカード値の差', exact: true }),
  }
}

async function openCard(item: Locator, axis: '表示ダメージ' | '追加HP') {
  await item.getByText('現在の装備カードから値を入力', { exact: true }).click()
  const field = item.getByRole('textbox', { name: '現在のカードの' + axis, exact: true })
  const apply = item.getByRole('button', { name: 'カード値を評価に反映', exact: true })
  return {
    field,
    apply,
    format: item.getByRole('combobox', { name: '表示形式', exact: true }),
    async enter(value: string) {
      await field.fill(value)
      await apply.click()
    },
    confirmSaved: (value: number) => item.getByRole('button', {
      name: '現在のカードと一致を確認して保存値 ' + value + 'を使う',
      exact: true,
    }).click(),
  }
}

async function expectNoClaim(region: Locator, ...instanceIds: string[]) {
  for (const instanceId of instanceIds) {
    await expect(region.getByText(instanceId)).toHaveCount(0)
  }
}

test('shows raw melee card values including zero only after both copies are confirmed', async ({ page }) => {
  const inventory: Inventory = {
    artifacts: [],
    weapons: [
      { instanceId: 'cedar-edge', weaponId: 'double-axe', powerLevel: 227, enchantmentSlots: [] },
      { instanceId: 'flint-edge', weaponId: 'double-axe', powerLevel: 222, enchantmentSlots: [], observedDamagePerHit: 38 },
    ],
  }
  const result = await openInventory(page, inventory, 'weapon-damage')
  const savedInventory = await page.evaluate((key) => localStorage.getItem(key), inventoryKey)
  const cedar = await openCard(result.item('cedar-edge'), '表示ダメージ')
  const flint = await openCard(result.item('flint-edge'), '表示ダメージ')

  await cedar.enter('0')
  await expectNoClaim(result.differences, 'cedar-edge', 'flint-edge')
  await flint.field.fill('38')
  await expectNoClaim(result.differences, 'cedar-edge', 'flint-edge')
  await flint.confirmSaved(38)
  await expect(result.differences).toBeVisible()
  await expect(result.differences).toContainText('cedar-edge')
  await expect(result.differences).toContainText('flint-edge')
  await expect(result.differences).toContainText(/\b0\b/)
  await expect(result.differences).toContainText(/flint-edge[^。]{0,8}の表示値が高い[（(]差[^\d]{0,12}38\b/)
  const establishedCounts = await result.status.innerText()
  expect(establishedCounts).toMatch(/比較成立 0組\s*\/\s*照合 1組/)

  await cedar.enter('65')
  await expect(result.differences).toContainText(/\b65\b/)
  await expect(result.differences).toContainText(/cedar-edge[^。]{0,8}の表示値が高い[（(]差[^\d]{0,12}27\b/)
  await expect(result.status).toHaveText(establishedCounts)
  await expect(result.owned.getByText(/上回る個体/)).toHaveCount(0)
  expect(await page.evaluate((key) => localStorage.getItem(key), inventoryKey)).toBe(savedInventory)
})

test('compares equal and strictly disjoint ranged readings of the same canonical weapon', async ({ page }) => {
  const result = await openInventory(page, {
    artifacts: [],
    weapons: [],
    rangedWeapons: [
      { instanceId: 'ash-string', weaponId: 'bow', powerLevel: 207, enchantmentSlots: [] },
      { instanceId: 'reed-string', weaponId: 'bow', powerLevel: 213, enchantmentSlots: [] },
      { instanceId: 'yew-string', weaponId: 'shortbow', powerLevel: 210, enchantmentSlots: [] },
      { instanceId: 'oak-bolt', weaponId: 'crossbow', powerLevel: 215, enchantmentSlots: [] },
    ],
  }, 'weapon-damage')
  const ash = await openCard(result.item('ash-string'), '表示ダメージ')
  const reed = await openCard(result.item('reed-string'), '表示ダメージ')
  const yew = await openCard(result.item('yew-string'), '表示ダメージ')
  const oak = await openCard(result.item('oak-bolt'), '表示ダメージ')

  for (const card of [ash, reed, yew, oak]) await card.format.selectOption('range')
  await ash.enter('23〜41')
  await reed.enter('23〜41')
  await expect(result.differences).toContainText('ash-string')
  await expect(result.differences).toContainText('reed-string')
  await expect(result.differences).toContainText(/23\s*[〜～–—-]\s*41/)
  await expect(result.differences).toContainText('同じ')

  await reed.enter('43〜61')
  await expect(result.differences).toContainText(/43\s*[〜～–—-]\s*61/)
  await expect(result.differences).toContainText(/reed-string[^。]{0,8}の表示値が高い[（(]最小差[^\d]{0,12}2\b/)
  await yew.enter('69〜75')
  await oak.enter('78〜87')
  await expect(result.differences).toContainText(/最小差[^\d]{0,12}2\b/)
  await expectNoClaim(result.differences, 'yew-string', 'oak-bolt')

  for (const range of ['41〜61', '37〜61']) {
    await reed.enter(range)
    await expectNoClaim(result.differences, 'ash-string', 'reed-string')
  }
  await reed.format.selectOption('single')
  await reed.enter('62')
  await expectNoClaim(result.differences, 'ash-string', 'reed-string')
})

test('shows exact additional HP and withdraws the claim after a cross-tab Power change', async ({ page, context }) => {
  const inventory: Inventory = {
    artifacts: [],
    weapons: [],
    armors: [
      { instanceId: 'indigo-robe', armorId: 'battle-robe', powerLevel: 196, enchantmentSlots: [] },
      { instanceId: 'copper-robe', armorId: 'battle-robe', powerLevel: 201, enchantmentSlots: [], observedHealthBonus: 983 },
    ],
  }
  const result = await openInventory(page, inventory, 'defense')
  const indigo = await openCard(result.item('indigo-robe'), '追加HP')
  const copper = await openCard(result.item('copper-robe'), '追加HP')
  await indigo.enter('721')
  await expectNoClaim(result.differences, 'indigo-robe', 'copper-robe')
  await copper.confirmSaved(983)
  await expect(result.differences).toContainText('indigo-robe')
  await expect(result.differences).toContainText('copper-robe')
  await expect(result.differences).toContainText(/\b721\b/)
  await expect(result.differences).toContainText(/\b983\b/)
  await expect(result.differences).toContainText(/copper-robe[^。]{0,8}の表示値が高い[（(]差[^\d]{0,12}262\b/)

  const changed: Inventory = {
    ...inventory,
    armors: inventory.armors?.map((armor) => armor.instanceId === 'copper-robe'
      ? { ...armor, powerLevel: 212, observedHealthBonus: 978 }
      : armor),
  }
  const editor = await context.newPage()
  await editor.goto('/#/storage')
  await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory: changed }))
  await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect(result.item('copper-robe')).toContainText('Power 212')
  await expectNoClaim(result.differences, 'indigo-robe', 'copper-robe')
  await expect(copper.field).toHaveValue('')
  await editor.close()
})

test('keeps multi-axis comparisons in the established result and withholds unsettled Enchant copies', async ({ page }) => {
  const sharpness = { candidates: ['sharpness'], selected: { enchantmentId: 'sharpness', tier: 2 as const } }
  const result = await openInventory(page, {
    artifacts: [],
    weapons: [
      { instanceId: 'birch-edge', weaponId: 'double-axe', powerLevel: 218, enchantmentSlots: [sharpness] },
      { instanceId: 'alder-edge', weaponId: 'double-axe', powerLevel: 219, enchantmentSlots: [sharpness] },
      { instanceId: 'spruce-edge', weaponId: 'double-axe', powerLevel: 220, enchantmentSlots: [{ candidates: ['sharpness'] }] },
      { instanceId: 'willow-edge', weaponId: 'double-axe', powerLevel: 221, enchantmentSlots: [] },
    ],
  }, 'weapon-damage')

  const readings = [
    ['birch-edge', '74'],
    ['alder-edge', '93'],
    ['spruce-edge', '126'],
    ['willow-edge', '58'],
  ] as const
  for (const [id, value] of readings) {
    const card = await openCard(result.item(id), '表示ダメージ')
    await card.enter(value)
  }
  await expect(result.item('birch-edge')).toContainText(/上回る個体.*alder-edge/)
  await expect(result.item('spruce-edge')).not.toContainText(/上回る個体/)
  await expect(result.status).toContainText('比較成立 1組')
  await expectNoClaim(result.differences, 'birch-edge', 'alder-edge', 'spruce-edge', 'willow-edge')
})
