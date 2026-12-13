import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const inventory = {
  weapons: [],
  artifacts: [],
  catalogItems: [
    {
      instanceId: 'card-hunter-selected',
      category: 'armor',
      catalogId: 'hunter-s-armor',
      powerLevel: 235,
      isFavorite: true,
      enchantmentSlots: [{ candidates: ['prospector'], selected: { enchantmentId: 'prospector', tier: 2 } }],
      gilded: { enchantmentId: 'prospector', tier: 1 },
    },
    {
      instanceId: 'card-hunter-unselected',
      category: 'armor',
      catalogId: 'hunter-s-armor',
      powerLevel: 246,
      enchantmentSlots: [{ candidates: ['prospector'] }],
    },
    { instanceId: 'card-emerald', category: 'armor', catalogId: 'emerald-gear', powerLevel: 240 },
    { instanceId: 'card-highland', category: 'armor', catalogId: 'highland-armor', powerLevel: 237 },
    { instanceId: 'card-stalwart', category: 'armor', catalogId: 'stalwart-armor', powerLevel: 242 },
  ],
}

async function seed(page: Page) {
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value))
  }, { key: inventoryKey, value: { version: 6, inventory } })
}

function comparison(page: Page) {
  const region = page.getByRole('region', { name: '比較する効果と装備', exact: true })
  const status = region.getByRole('status')
  const cards = status.locator('ul').first().locator(':scope > li')
  return {
    effect: region.getByRole('combobox', { name: '比較する効果', exact: true }),
    first: region.getByRole('combobox', { name: '所持装備 1', exact: true }),
    second: region.getByRole('combobox', { name: '所持装備 2', exact: true }),
    trial: region.getByRole('combobox', { name: '入手候補', exact: true }),
    tier: region.getByRole('combobox', { name: /^候補カードの.*Tier$/ }),
    minimum: region.getByRole('spinbutton', { name: /必要な表示値の下限/ }),
    card: (instanceId: string) => cards.filter({ hasText: instanceId }),
    trialCard: cards.filter({ has: page.getByText('入手候補', { exact: true }) }),
    cards,
    hold: status.getByText('表示値を確認できない装備との比較は保留します。', { exact: true }),
  }
}

test('Inventory opens the exact copy and compares a shared card value without adding copies', async ({ page }) => {
  await seed(page)
  await page.goto('/#/inventory')
  const grid = page.getByRole('listbox', { name: '所持装備', exact: true })
  await grid.getByRole('option', { name: /お気に入り.*選択済み/ }).click()
  const detail = page.getByRole('complementary', { name: '選択した装備の詳細', exact: true })
  await detail.getByRole('link', { name: 'カードの用途を見る', exact: true }).click()
  await expect(page).toHaveURL(/#\/purpose\/card\?item=card-hunter-selected$/)
  await expect(page.getByRole('heading', { name: '装備カードの用途比較', exact: true })).toBeVisible()

  const view = comparison(page)
  const before = await page.evaluate(() => ({ ...localStorage }))
  await expect(view.first).toHaveValue('card-hunter-selected')
  await view.effect.selectOption('emerald-drop-bonus')
  await view.second.selectOption('card-hunter-unselected')
  await view.trial.selectOption('ranged:shortbow')
  await view.tier.selectOption('3')
  await view.minimum.fill('250')
  const owned = view.card('card-hunter-selected')
  const unknown = view.card('card-hunter-unselected')
  await expect(view.cards).toHaveCount(3)
  await expect(owned).toContainText('Power 235')
  await expect(owned).toContainText(/保存済みの選択Enchant.*200%/)
  await expect(owned).toContainText(/金色Enchant.*100%/)
  await expect(owned).not.toContainText('300%')
  await expect(owned).toContainText('下限未満')
  await expect(owned.getByText('この用途で残す理由', { exact: true })).toHaveCount(0)
  await expect(unknown).toContainText('Power 246')
  await expect(unknown).toContainText('未評価')
  await expect(unknown).not.toContainText('0%')
  await expect(view.hold).toBeVisible()
  await expect(view.trialCard).toContainText(/候補カードのEnchant.*300%/)
  await expect(view.trialCard).toContainText('要件を充足')
  await expect(view.trialCard).toContainText('この用途で入手を検討する理由')

  await view.minimum.fill('200')
  await expect(owned).toContainText('要件を充足')
  await expect(owned).toContainText('この用途で残す理由')
  await expect(view.hold).toBeVisible()
  await view.effect.selectOption('exploration-emeralds')
  await expect(view.minimum).toHaveValue('')
  await expect(view.tier).toHaveCount(0)
  await view.effect.selectOption('emerald-drop-bonus')
  await expect(view.tier).toHaveValue('')
  await expect(view.trialCard).toContainText('未評価')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(before)
})

test('fixed exploration, movement and defense effects work by equipment identity without other inputs', async ({ page }) => {
  await seed(page)
  await page.goto('/#/purpose')
  await page.getByRole('link', { name: '装備カードの用途比較', exact: true }).click()
  const view = comparison(page)
  await view.effect.selectOption('exploration-emeralds')
  await view.first.selectOption('card-emerald')
  await view.trial.selectOption('armor:opulent-armor')
  await expect(view.card('card-emerald')).toContainText(/固有Enchant.*1個/)
  await expect(view.trialCard).toContainText(/固有Enchant.*1個/)
  await expect(view.hold).toHaveCount(0)

  await view.first.selectOption('card-highland')
  await view.trial.selectOption('armor:stalwart-armor')
  await view.effect.selectOption('post-roll-speed')
  await expect(view.card('card-highland')).toContainText(/固有Enchant.*30%/)
  await expect(view.trialCard).toContainText('未評価')
  await expect(view.hold).toBeVisible()
  await view.effect.selectOption('armor-damage-reduction')
  await expect(view.card('card-highland')).toContainText(/固有効果.*35%/)
  await expect(view.trialCard).toContainText(/固有効果.*35%/)
  await expect(view.hold).toHaveCount(0)

  await view.second.selectOption('card-stalwart')
  await view.effect.selectOption('potion-barrier-seconds')
  const stalwart = view.card('card-stalwart')
  await expect(stalwart).toContainText(/固有Enchant.*5秒/)
  await expect(stalwart).toContainText('この用途で残す理由')
  await stalwart.getByText('この個体で確認できる効果', { exact: true }).click()
  await expect(stalwart.getByText(/防具固有のダメージ軽減.*35%/)).toBeVisible()
})

test('Soul results use only the approved category and keep unrelated enchantment tiers separate', async ({ page }) => {
  await page.goto('/#/purpose/card')
  const view = comparison(page)
  await view.effect.selectOption('soul-siphon-pickups')
  await view.trial.selectOption('melee:eternal-knife')
  await expect(view.trialCard).toContainText(/固有Enchant.*1個/)
  await view.trial.selectOption('melee:pickaxe')
  await expect(view.tier).toHaveCount(0)
  await expect(view.trialCard).toContainText('未評価')
  await view.trial.selectOption('ranged:soul-crossbow')
  await expect(view.tier).toHaveCount(0)
  await expect(view.trialCard).toContainText('未評価')

  await view.trial.selectOption('melee:soul-knife')
  await view.tier.selectOption('2')
  await expect(view.trialCard).toContainText(/候補カードのEnchant.*3個/)
  await view.effect.selectOption('soul-pickup-healing')
  await expect(view.tier).toHaveValue('')
  await expect(view.trialCard).toContainText('未評価')
  await view.tier.selectOption('3')
  await expect(view.trialCard).toContainText(/候補カードのEnchant.*6%/)
  await view.trial.selectOption('ranged:soul-crossbow')
  await expect(view.tier).toHaveCount(0)
  await expect(view.trialCard).toContainText('未評価')
})

test('a conflicting Cool Down tier stays unknown even on armor with an independent cooldown property', async ({ page }) => {
  await page.goto('/#/purpose/card')
  const view = comparison(page)
  await view.effect.selectOption('enchant-artifact-cooldown')
  await view.trial.selectOption('armor:guard-s-armor')
  await view.tier.selectOption('2')
  await expect(view.trialCard).toContainText(/候補カードのEnchant.*29%/)
  await view.tier.selectOption('3')
  await expect(view.trialCard).toContainText('未評価')
  await expect(view.trialCard).not.toContainText(/37%|38%|40%/)
  await expect(view.trialCard).not.toContainText('この用途で入手を検討する理由')

  await view.effect.selectOption('armor-artifact-cooldown')
  await expect(view.tier).toHaveCount(0)
  await expect(view.trialCard).toContainText(/固有効果.*40%/)
})

test('another tab changing the same inventory copy refreshes the purpose result', async ({ page, context }) => {
  await seed(page)
  await page.goto('/#/purpose/card?item=card-hunter-selected')
  const view = comparison(page)
  await view.effect.selectOption('emerald-drop-bonus')
  await expect(view.card('card-hunter-selected')).toContainText('200%')
  const editor = await context.newPage()
  await editor.goto('/#/storage')
  const backup = editor.getByRole('textbox', { name: 'Inventory JSON', exact: true })
  const restore = editor.getByRole('button', { name: 'JSONを読み込む', exact: true })
  const changed = {
    ...inventory,
    catalogItems: inventory.catalogItems.map((item) => item.instanceId === 'card-hunter-selected'
      ? { ...item, powerLevel: 250, enchantmentSlots: [{ candidates: ['prospector'] }], gilded: undefined } : item),
  }
  await backup.fill(JSON.stringify({ version: 6, inventory: changed }))
  await restore.click()
  await expect(view.card('card-hunter-selected')).toContainText('Power 250')
  await expect(view.card('card-hunter-selected')).toContainText('未評価')
  await expect(view.card('card-hunter-selected')).not.toContainText('200%')
  await expect(view.card('card-hunter-selected')).not.toContainText('この用途で残す理由')
})

test('withdrawing a card effect removes its UI and keep reason while peer grants remain usable', async ({ page }) => {
  await seed(page)
  const manifest = JSON.parse(await readFile(new URL('../research/runtime/card-effect-purpose-support.json', import.meta.url), 'utf8'))
  const withdrawn = 'post-roll-speed'
  expect(manifest.effectIds).toContain(withdrawn)
  await page.route(/\/card-effect-purpose-support\.json(?:\?.*)?$/, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default ' + JSON.stringify({
      ...manifest,
      effectIds: manifest.effectIds.filter((id: string) => id !== withdrawn),
    }),
  }))

  await page.goto('/#/purpose/card?item=card-highland')
  const view = comparison(page)
  await view.effect.selectOption('armor-damage-reduction')
  const highland = view.card('card-highland')
  await expect(highland).toContainText(/固有効果.*35%/)
  await expect(view.effect.locator('option[value="post-roll-speed"]')).toHaveCount(0)
  await highland.getByText('この個体で確認できる効果', { exact: true }).click()
  await expect(highland).not.toContainText('30%')
  await expect(highland).toContainText('この用途で残す理由')
})
