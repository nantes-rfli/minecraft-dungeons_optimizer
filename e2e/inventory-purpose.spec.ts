import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const recommendationLink = '所持装備を用途別に自動評価'
const ownedGrantPath = /\/inventory-purpose-support\.json(?:\?.*)?$/
const cardGrantPath = /\/card-effect-purpose-support\.json(?:\?.*)?$/
const selected = (enchantmentId: string, tier: EnchantmentTier) => ({
  candidates: [enchantmentId], selected: { enchantmentId, tier },
})

const inventory: Inventory = {
  weapons: [
    { instanceId: 'axe-low', weaponId: 'double-axe', powerLevel: 239, enchantmentSlots: [selected('prospector', 1)] },
    { instanceId: 'axe-leading', weaponId: 'double-axe', powerLevel: 240, observedDamagePerHit: 144,
      enchantmentSlots: [selected('prospector', 2), selected('sharpness', 2)], gilded: { enchantmentId: 'looting', tier: 2 } },
    { instanceId: 'axe-unconfirmed', weaponId: 'double-axe', powerLevel: 241,
      enchantmentSlots: [selected('prospector', 3), { candidates: ['prospector'] }] },
  ],
  rangedWeapons: [{ instanceId: 'bow-utility', weaponId: 'bow', powerLevel: 244,
    enchantmentSlots: [selected('infinity', 2), selected('tempo-theft', 2)] }],
  armors: [
    { instanceId: 'wither-soul', armorId: 'wither-armor', powerLevel: 243, enchantmentSlots: [], observedHealthBonus: 1829 },
    { instanceId: 'robe-artifact', armorId: 'battle-robe', powerLevel: 245, enchantmentSlots: [selected('cool-down', 2)] },
  ],
  artifacts: [{ instanceId: 'mushroom-timing', artifactId: 'death-cap-mushroom', powerLevel: 247 }],
  catalogItems: [
    { instanceId: 'pickaxe-fixed', category: 'melee', catalogId: 'diamond-pickaxe', powerLevel: 230 },
    { instanceId: 'hunter-walking', category: 'armor', catalogId: 'hunter-s-armor', powerLevel: 232,
      enchantmentSlots: [selected('lucky-explorer', 3), selected('prospector', 1)] },
    { instanceId: 'hunter-kills', category: 'armor', catalogId: 'hunter-s-armor', powerLevel: 233,
      enchantmentSlots: [selected('lucky-explorer', 1), selected('prospector', 3)] },
  ],
}

interface GrantManifest { readonly effectIds: readonly string[] }

async function readGrant(file: string): Promise<GrantManifest> {
  return JSON.parse(await readFile(new URL('../research/runtime/' + file + '.json', import.meta.url), 'utf8'))
}

async function overrideGrant(page: Page, path: RegExp, manifest: GrantManifest) {
  await page.route(path, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default ' + JSON.stringify(manifest),
  }))
}

async function seed(page: Page, value = inventory) {
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 6, inventory: value }))
  }, { key: inventoryKey, value })
}

async function useProposedGrantWhenPending(page: Page) {
  const owned = await readGrant('inventory-purpose-support')
  // Exercise the candidate while the reviewed grants are pending. Once the
  // checked-in support is active these tests exercise it without an override.
  if (owned.effectIds.length) return
  const card = await readGrant('card-effect-purpose-support')
  expect(card.effectIds).toHaveLength(39)
  await overrideGrant(page, ownedGrantPath, { ...owned, effectIds: card.effectIds })
}

function view(page: Page) {
  const owned = page.getByRole('region', { name: '用途から候補を探す' })
  return {
    purpose: owned.getByRole('combobox', { name: '用途', exact: true }),
    count: owned.getByRole('status'),
    filter: owned.getByRole('searchbox', { name: '表示する所持装備を絞る' }),
    items: owned.locator('[data-instance-id]'),
    item: (id: string) => owned.locator('[data-instance-id="' + id + '"]'),
    trial: page.getByRole('region', { name: '入手候補を試す' }),
  }
}

test('discovers same-scope candidates and preserves both sides of a tradeoff while filtering display only', async ({ page }) => {
  await seed(page)
  await useProposedGrantWhenPending(page)
  await page.goto('/#/purpose')
  await page.getByRole('link', { name: recommendationLink, exact: true }).click()
  await expect(page).toHaveURL(/#\/purpose\/inventory$/)
  const result = view(page)
  await expect(result.count).toHaveText(/所持 10個体.*確認値あり 5個体.*比較成立 4組.*照合 4組/)
  await expect(result.items).toHaveCount(10)
  await expect(result.item('axe-leading')).toContainText('比較できた範囲の非劣位候補')
  await expect(result.item('pickaxe-fixed')).toContainText(/上回る個体.*axe-leading/)
  await expect(result.item('pickaxe-fixed')).toContainText('100% · 固有Enchant Tier 1')
  for (const id of ['hunter-walking', 'hunter-kills']) {
    await expect(result.item(id)).toContainText('比較できた範囲の非劣位候補')
    await expect(result.item(id)).toContainText('指標ごとに長短あり 1組')
  }

  const partial = result.item('axe-unconfirmed')
  await expect(partial).toContainText('評価保留')
  await expect(partial).toContainText('300% · 保存済みの選択Enchant Tier 3')
  await partial.getByText(/^確認できない項目/).click()
  await expect(partial.getByText(/未評価.*Enchantの枠またはTierが未確認/)).toBeVisible()

  await result.filter.fill('axe-low')
  await expect(result.items).toHaveCount(1)
  await expect(result.item('axe-low')).toContainText(/上回る個体.*axe-leading/)
  await expect(result.count).toHaveText(/所持 10個体.*比較成立 4組/)
})

test('evaluates each of the ten purposes and shows retention reasons for an exact owned copy', async ({ page }) => {
  await seed(page)
  await useProposedGrantWhenPending(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await expect(result.purpose.getByRole('option')).toHaveCount(10)
  const examples = [
    ['emeralds', 'axe-leading', /ドロップ確率への補正.*200%/],
    ['souls', 'wither-soul', /固有のSoul獲得ボーナス.*50%/],
    ['defense', 'wither-soul', /防具固有のダメージ軽減.*35%/],
    ['healing', 'wither-soul', /固有のライフスティールの割合.*6%/],
    ['arrows', 'bow-utility', /通常矢を節約する確率.*32%/],
    ['consumables', 'axe-leading', /消耗品ドロップ確率への補正.*200%.*金色Enchant/],
    ['movement', 'bow-utility', /敵から奪う移動速度の割合.*33%/],
    ['artifact-use', 'robe-artifact', /固有のArtifactクールダウン短縮.*40%/],
    ['artifact-timing', 'mushroom-timing', /公表基準クールダウン.*30秒/],
    ['weapon-damage', 'axe-leading', /近接ダメージ補正.*21%/],
  ] as const
  for (const [purpose, instance, fact] of examples) {
    await result.purpose.selectOption(purpose)
    await expect(result.item(instance).getByText(fact).first()).toBeVisible()
  }

  await result.purpose.selectOption('emeralds')
  const wither = result.item('wither-soul')
  await wither.getByText(/^用途を横断して保持理由を見る/).click()
  await expect(wither.getByText('Soul獲得', { exact: true })).toBeVisible()
  await expect(wither.getByText('防御', { exact: true })).toBeVisible()
  await expect(wither.getByText('回復', { exact: true })).toBeVisible()
  await expect(result.item('hunter-walking').getByText('Soul獲得', { exact: true })).not.toBeVisible()
})

test('uses a saved value only after card confirmation and clears the observation when the owned copy changes', async ({ page, context }) => {
  await seed(page)
  await useProposedGrantWhenPending(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await result.purpose.selectOption('defense')
  const wither = result.item('wither-soul')
  await wither.getByText(/^確認できない項目/).click()
  await expect(wither.getByText(/カードの追加HPが未入力/)).toBeVisible()
  await expect(wither).not.toContainText(/追加HP · 1829 HP/)
  await wither.getByText('現在の装備カードから値を入力', { exact: true }).click()
  await wither.getByRole('button', { name: '現在のカードと一致を確認して保存値 1829を使う' }).click()
  await expect(wither.getByText(/追加HP · 1829 HP/).first()).toBeVisible()
  await expect(wither.getByText(/カードの追加HPが未入力/)).toHaveCount(0)

  const hp = wither.getByRole('textbox', { name: '現在のカードの追加HP' })
  await hp.fill('-1')
  await expect(wither.getByText(/追加HP · 1829 HP/).first()).toBeVisible()
  await wither.getByRole('button', { name: 'カード値を評価に反映', exact: true }).click()
  await expect(wither.getByText(/防具カードの追加HP · 対象外 · 追加HPの入力形式を確認/)).toBeVisible()
  await expect(wither).not.toContainText(/追加HP · -1 HP/)
  await wither.getByRole('button', { name: '現在のカードと一致を確認して保存値 1829を使う' }).click()

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  const changed: Inventory = { ...inventory, armors: inventory.armors?.map((armor) =>
    armor.instanceId === 'wither-soul' ? { ...armor, powerLevel: 249, observedHealthBonus: 2001 } : armor) }
  const restore = editor.getByRole('button', { name: 'JSONを読み込む', exact: true })
  await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory: changed }))
  await restore.click()
  await expect(wither).toContainText('Power 249')
  await expect(wither).not.toContainText(/追加HP · (1829|2001) HP/)
  await expect(wither.getByRole('textbox', { name: '現在のカードの追加HP' })).toHaveValue('')
  await editor.close()
})

test('trials require the entered tier, compare against owned peers, and do not persist a candidate', async ({ page }) => {
  await seed(page)
  await useProposedGrantWhenPending(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await expect(result.count).toContainText('所持 10個体')
  const storage = await page.evaluate(() => ({ ...localStorage }))
  await result.trial.getByRole('combobox', { name: '入手候補', exact: true }).selectOption('melee:pickaxe')
  await result.trial.getByRole('combobox', { name: '通常枠 1', exact: true }).selectOption('prospector')
  const evaluate = result.trial.getByRole('button', { name: 'この入手候補を評価' })
  await expect(evaluate).toBeDisabled()
  await result.trial.getByRole('combobox', { name: '通常枠 1のTier' }).selectOption('3')
  await evaluate.click()
  const evaluation = result.trial.getByRole('status')
  await expect(evaluation).toContainText(/非劣位候補を上回ります.*axe-leading/)
  await expect(evaluation).toContainText('300% · 候補カードの選択Enchant Tier 3')
  await result.purpose.selectOption('souls')
  await expect(evaluation).toContainText('改善の判断は保留です')
  await result.trial.getByRole('combobox', { name: '通常枠 2', exact: true }).selectOption('guarding-strike')
  await expect(evaluation).toHaveCount(0)
  await expect(evaluate).toBeDisabled()
  await expect(result.trial.getByRole('combobox', { name: '金色枠', exact: true }).locator('option[value="guarding-strike"]')).toHaveCount(0)
  await expect(result.items).toHaveCount(10)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage)
})

test('withdrawing inventory grants closes recommendation while the manual card comparison still opens', async ({ page }) => {
  await seed(page)
  const owned = await readGrant('inventory-purpose-support')
  await overrideGrant(page, ownedGrantPath, { ...owned, effectIds: [] })
  await page.goto('/#/purpose')
  await expect(page.getByRole('heading', { name: '用途別評価', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: recommendationLink, exact: true })).toHaveCount(0)
  await page.goto('/#/purpose/inventory')
  await expect(page.getByText('この用途の採用記録を確認できません。', { exact: true })).toBeVisible()
  await expect(view(page).purpose).toHaveCount(0)
  await expect(view(page).trial).toHaveCount(0)
  await page.getByRole('link', { name: '効果を指定して比べる' }).click()
  await expect(page.getByRole('heading', { name: '装備カードの用途比較', exact: true })).toBeVisible()
  await expect(page.getByRole('combobox', { name: '比較する効果', exact: true })).toBeVisible()
})

test('a parent card-effect withdrawal suppresses just the corresponding recommendation facts', async ({ page }) => {
  await seed(page)
  await useProposedGrantWhenPending(page)
  const card = await readGrant('card-effect-purpose-support')
  expect(card.effectIds).toContain('emerald-drop-bonus')
  await overrideGrant(page, cardGrantPath, { ...card, effectIds: card.effectIds.filter((id) => id !== 'emerald-drop-bonus') })
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await expect(result.item('axe-leading')).not.toContainText(/採掘者のドロップ確率への補正/)
  await expect(result.item('hunter-walking').getByText(/生成数 · 5個/).first()).toBeVisible()
  await result.purpose.selectOption('weapon-damage')
  await expect(result.item('axe-leading').getByText(/近接ダメージ補正.*21%/).first()).toBeVisible()
})
