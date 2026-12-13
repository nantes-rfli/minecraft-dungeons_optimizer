import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const observedArmorHealth = 'observed-armor-card-health'
const publishedCooldown = 'published-artifact-cooldown'
const publishedLink = '装備名からArtifactの公表基準クールダウンを比較'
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
    { instanceId: 'card-boots-owned', category: 'artifact', catalogId: 'boots-of-swiftness', powerLevel: 214 },
    { instanceId: 'card-pumpkin-owned', category: 'artifact', catalogId: 'corrupted-pumpkin', powerLevel: 113 },
  ],
}

async function seed(page: Page, savedInventory = inventory) {
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value, null, 2))
  }, { key: inventoryKey, value: { version: 6, inventory: savedInventory } })
}

function healthFields(page: Page) {
  const group = page.getByRole('group', { name: '現在の防具カードに表示される追加HP', exact: true })
  return {
    group,
    owned: (instanceId: string, powerLevel: number) =>
      group.getByRole('textbox', { name: new RegExp(`Power ${powerLevel} · ${instanceId} の追加HP$`) }),
    trial: group.getByRole('textbox', { name: '入手候補の追加HP', exact: true }),
  }
}

function comparison(page: Page) {
  const region = page.getByRole('region', { name: '比較する効果と装備', exact: true })
  const status = region.getByRole('status')
  const cards = status.locator('ul').first().locator(':scope > li')
  return {
    region,
    effect: region.getByRole('combobox', { name: '比較する効果', exact: true }),
    first: region.getByRole('combobox', { name: '所持装備 1', exact: true }),
    second: region.getByRole('combobox', { name: '所持装備 2', exact: true }),
    trial: region.getByRole('combobox', { name: '入手候補', exact: true }),
    tier: region.getByRole('combobox', { name: /^候補カードの.*Tier$/ }),
    minimum: region.getByRole('spinbutton', { name: /必要な表示値の下限/ }),
    maximum: region.getByRole('spinbutton', { name: /公表基準クールダウンの上限/ }),
    acquisition: region.locator('details').filter({ has: page.getByText(/^公表基準値が上限以内の入手候補/) }),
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

async function withdrawCardEffect(page: Page, withdrawn: string) {
  const manifest = JSON.parse(await readFile(new URL('../research/runtime/card-effect-purpose-support.json', import.meta.url), 'utf8'))
  expect(manifest.effectIds).toContain(withdrawn)
  const retained = (manifest.effectIds as string[]).filter((id) => id !== withdrawn)
  await page.route(/\/card-effect-purpose-support\.json(?:\?.*)?$/, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default ' + JSON.stringify({
      ...manifest,
      effectIds: retained,
    }),
  }))
  return retained
}

test('withdrawing a card effect removes its UI and keep reason while peer grants remain usable', async ({ page }) => {
  await seed(page)
  await withdrawCardEffect(page, 'post-roll-speed')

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

test('an owned Boots and a Gong trial meet one inclusive baseline limit without internal input or saving', async ({ page }) => {
  await seed(page)
  await page.goto('/#/inventory')
  const grid = page.getByRole('listbox', { name: '所持装備', exact: true })
  await grid.getByRole('option', { name: /Boots of Swiftness/ }).click()
  const detail = page.getByRole('complementary', { name: '選択した装備の詳細', exact: true })
  await detail.getByRole('link', { name: 'カードの用途を見る', exact: true }).click()
  await expect(page).toHaveURL(/#\/purpose\/card\?item=card-boots-owned&effect=published-artifact-cooldown$/)
  const view = comparison(page)
  const stored = await page.evaluate(() => ({ ...localStorage }))

  await expect(view.effect).toHaveValue(publishedCooldown)
  await expect(view.first).toHaveValue('card-boots-owned')
  await expect(view.first.locator('option[value="card-hunter-selected"]')).toHaveCount(0)
  await expect(view.trial.locator('option[value="armor:guard-s-armor"]')).toHaveCount(0)
  await expect(view.region.getByRole('spinbutton')).toHaveCount(1)
  await expect(view.region.getByRole('checkbox')).toHaveCount(0)
  await expect(view.region.getByRole('textbox')).toHaveCount(0)
  await expect(view.tier).toHaveCount(0)
  await expect(view.acquisition).toHaveCount(0)

  const boots = view.card('card-boots-owned')
  await expect(boots).toContainText('Power 214')
  await expect(boots).toContainText(/公表基準値.*5秒/)
  await expect(boots).not.toContainText('要件を充足')
  await view.trial.selectOption('artifact:gong-of-weakening')
  await expect(view.trialCard).toContainText(/公表基準値.*20秒/)
  const gong = await view.trialCard.getByRole('heading').innerText()
  await view.maximum.fill('20')
  await expect(view.acquisition).toContainText('24件')
  await view.acquisition.getByText(/^公表基準値が上限以内の入手候補/).click()
  await expect(view.acquisition.getByRole('listitem')).toContainText([gong + ' · 20秒'])
  await expect(view.acquisition.getByRole('listitem').first()).toContainText('1.5秒')
  await expect(view.acquisition.getByRole('listitem').last()).toContainText('20秒')
  await expect(view.acquisition.getByRole('listitem').filter({ hasText: 'Soulが必要' }).first()).toContainText('2.5秒')
  await expect(boots).toContainText('要件を充足')
  await expect(view.trialCard).toContainText('要件を充足')
  await expect(view.trialCard).toContainText('この用途で入手を検討する理由')

  await view.maximum.fill('19.99')
  await expect(view.acquisition).toContainText('22件')
  await expect(view.acquisition.getByRole('listitem').filter({ hasText: gong })).toHaveCount(0)
  await expect(boots).toContainText('要件を充足')
  await expect(view.trialCard).toContainText('上限超過')
  await expect(view.trialCard).not.toContainText('この用途で入手を検討する理由')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.reload()
  await expect(view.first).toHaveValue('card-boots-owned')
  await expect(view.trial).toHaveValue('')
  await expect(view.maximum).toHaveValue('')
  await expect(view.acquisition).toHaveCount(0)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})

test('conflicting cooldowns stay unscored and a legacy artifact is evaluated only as owned', async ({ page }) => {
  await seed(page)
  await page.goto('/#/purpose')
  await page.getByRole('link', { name: publishedLink, exact: true }).click()
  const view = comparison(page)
  await expect(view.effect).toHaveValue(publishedCooldown)
  await view.first.selectOption('card-pumpkin-owned')
  await view.maximum.fill('30')
  const pumpkin = view.card('card-pumpkin-owned')
  await expect(pumpkin).toContainText('Soulが必要')
  await expect(pumpkin).toContainText(/公表基準値.*2\.5秒/)
  await expect(pumpkin).toContainText('要件を充足')
  await expect(view.trial.locator('option[value="artifact:corrupted-pumpkin"]')).toHaveCount(0)
  await expect(view.acquisition).toContainText('41件')
  await view.acquisition.getByText(/^公表基準値が上限以内の入手候補/).click()
  const excluded = [await pumpkin.getByRole('heading').innerText()]
  for (const id of ['harvester', 'lightning-rod']) {
    await view.trial.selectOption('artifact:' + id)
    const trial = view.cards.filter({ has: page.getByText('入手候補 · Soulが必要', { exact: true }) })
    await expect(trial).toContainText('公表資料のクールダウン値が一致しません')
    await expect(trial).not.toContainText(/公表基準値|要件を充足|この用途で入手を検討する理由/)
    await expect(view.hold).toBeVisible()
    excluded.push(await trial.getByRole('heading').innerText())
  }
  await view.trial.selectOption('artifact:corrupted-seeds')
  await expect(view.trialCard).toContainText('このArtifactの公表基準値を確認できません')
  excluded.push(await view.trialCard.getByRole('heading').innerText())
  for (const name of excluded) {
    await expect(view.acquisition.getByRole('listitem').filter({ hasText: name })).toHaveCount(0)
  }
  await expect(pumpkin).toContainText('この用途で残す理由')
})

test('a missing, invalid and explicit zero cooldown limit have distinct search states', async ({ page }) => {
  await page.goto('/#/purpose/card?effect=' + publishedCooldown)
  const view = comparison(page)
  await expect(view.maximum).toHaveValue('')
  await expect(view.acquisition).toHaveCount(0)
  await view.maximum.fill('-1')
  await expect(view.region.getByText('上限には0以上の有限な値を入力してください。', { exact: true })).toBeVisible()
  await expect(view.acquisition).toHaveCount(0)
  await view.maximum.fill('0')
  await expect(view.acquisition).toContainText('0件')
  await view.trial.selectOption('artifact:gong-of-weakening')
  await expect(view.trialCard).toContainText('上限超過')
  await view.maximum.fill('')
  await expect(view.acquisition).toHaveCount(0)
  await expect(view.trialCard).toContainText(/公表基準値.*20秒/)
  await expect(view.trialCard).not.toContainText(/上限超過|要件を充足/)
})

test('withdrawing the baseline cooldown leaves all prior card effect options and removes its entry links', async ({ page }) => {
  await seed(page)
  const retained = await withdrawCardEffect(page, publishedCooldown)
  expect(retained).toHaveLength(22)
  await page.goto('/#/purpose')
  await expect(page.getByRole('link', { name: publishedLink, exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: '装備カードの用途比較', exact: true }).click()
  const view = comparison(page)
  await expect(view.effect.getByRole('option')).toHaveCount(retained.length)
  await expect(view.effect.locator('option[value="' + publishedCooldown + '"]')).toHaveCount(0)
  await view.effect.selectOption('armor-damage-reduction')
  await view.first.selectOption('card-highland')
  await expect(view.card('card-highland')).toContainText('35%')

  await page.getByRole('link', { name: '装備', exact: true }).click()
  const grid = page.getByRole('listbox', { name: '所持装備', exact: true })
  await grid.getByRole('option', { name: /Boots of Swiftness/ }).click()
  const detail = page.getByRole('complementary', { name: '選択した装備の詳細', exact: true })
  await expect(detail.getByRole('link', { name: 'カードの用途を見る', exact: true })).toHaveCount(0)
})

test('the selected armor route compares separate saved copies and a trial at one inclusive HP lower bound', async ({ page }) => {
  await seed(page)
  await page.goto('/#/purpose/card?item=card-hunter-selected&effect=' + observedArmorHealth)
  const view = comparison(page)
  const fields = healthFields(page)
  const stored = await page.evaluate(() => ({ ...localStorage }))
  const first = view.card('card-hunter-selected')
  const second = view.card('card-hunter-unselected')

  await expect(view.effect).toHaveValue(observedArmorHealth)
  await expect(view.first).toHaveValue('card-hunter-selected')
  await expect(view.first.locator('option[value="card-boots-owned"]')).toHaveCount(0)
  await expect(view.trial.locator('option[value="ranged:shortbow"]')).toHaveCount(0)
  await expect(view.minimum).toHaveValue('')
  await expect(first).toContainText('Power 235')
  await expect(first).toContainText('未評価')
  const firstInput = fields.owned('card-hunter-selected', 235)
  await firstInput.fill('+1,200')
  await expect(first).toContainText('確認したカードの追加HP · 1200 HP')
  await expect(first).not.toContainText('要件を充足')

  await view.second.selectOption('card-hunter-unselected')
  await expect(second).toContainText('Power 246')
  await expect(second).toContainText('未評価')
  const secondInput = fields.owned('card-hunter-unselected', 246)
  await expect(secondInput).toHaveValue('')
  await secondInput.fill('1199')
  await view.trial.selectOption('armor:guard-s-armor')
  await fields.trial.fill('1300')
  await view.minimum.fill('1200')
  await expect(view.cards).toHaveCount(3)
  await expect(first).toContainText('要件を充足')
  await expect(first).toContainText('この用途で残す理由')
  await expect(second).toContainText('確認したカードの追加HP · 1199 HP')
  await expect(second).toContainText('下限未満')
  await expect(second).not.toContainText('この用途で残す理由')
  await expect(view.trialCard).toContainText('確認したカードの追加HP · 1300 HP')
  await expect(view.trialCard).toContainText('要件を充足')
  await expect(view.trialCard).toContainText('この用途で入手を検討する理由')

  await view.second.selectOption('card-highland')
  const highland = view.card('card-highland')
  const highlandInput = fields.owned('card-highland', 237)
  await expect(highland).toContainText('Power 237')
  await expect(highlandInput).toHaveValue('')
  await expect(view.hold).toBeVisible()
  await highlandInput.fill('1250')
  await expect(highland).toContainText('確認したカードの追加HP · 1250 HP')
  await expect(highland).toContainText('要件を充足')
  await expect(view.hold).toHaveCount(0)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.reload()
  await expect(view.first).toHaveValue('card-hunter-selected')
  await expect(firstInput).toHaveValue('')
  await expect(view.second).toHaveValue('')
  await expect(view.trial).toHaveValue('')
  await expect(view.minimum).toHaveValue('')
  await expect(first).toContainText('未評価')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})

test('a matching saved HP needs confirmation and becomes unknown after another tab changes the copy Power', async ({ page, context }) => {
  const armor = { instanceId: 'card-armor-observed', armorId: 'mercenary-armor', powerLevel: 222, observedHealthBonus: 1049, enchantmentSlots: [] }
  const savedInventory = {
    weapons: inventory.weapons,
    armors: [armor],
    artifacts: inventory.artifacts,
    catalogItems: inventory.catalogItems,
  }
  await seed(page, savedInventory)
  await page.goto('/#/purpose/card?item=card-armor-observed&effect=' + observedArmorHealth)
  const view = comparison(page)
  const fields = healthFields(page)
  const stored = await page.evaluate(() => ({ ...localStorage }))
  const card = view.card(armor.instanceId)
  const useSaved = fields.group.getByRole('button', { name: '現在のカードと一致を確認して保存値 1049 HPを使う', exact: true })

  await expect(card).toContainText('Power 222')
  await expect(card).toContainText('未評価')
  await expect(card).not.toContainText('1049 HP')
  await expect(fields.owned(armor.instanceId, 222)).toHaveValue('')
  await view.minimum.fill('1049')
  await useSaved.click()
  await expect(fields.owned(armor.instanceId, 222)).toHaveValue('1049')
  await expect(card).toContainText('確認したカードの追加HP · 1049 HP')
  await expect(card).toContainText('要件を充足')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  const backup = editor.getByRole('textbox', { name: 'Inventory JSON', exact: true })
  const updated = { ...savedInventory, armors: [{ ...armor, powerLevel: 250, observedHealthBonus: 1400 }] }
  await backup.fill(JSON.stringify({ version: 6, inventory: updated }))
  await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect(card).toContainText('Power 250')
  await expect(fields.owned(armor.instanceId, 250)).toHaveValue('')
  await expect(useSaved).toHaveCount(0)
  await expect(fields.group.getByRole('button', { name: '現在のカードと一致を確認して保存値 1400 HPを使う', exact: true })).toBeVisible()
  await expect(card).toContainText('未評価')
  await expect(card).not.toContainText(/1049 HP|1400 HP|要件を充足|この用途で残す理由/)
  const imported = await editor.evaluate(() => ({ ...localStorage }))
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(imported)
})

test('research-only and Mystery Armor trials use card HP independently of random effects', async ({ page }) => {
  await seed(page)
  await page.goto('/#/purpose/card?effect=' + observedArmorHealth)
  const view = comparison(page)
  const fields = healthFields(page)
  const stored = await page.evaluate(() => ({ ...localStorage }))
  await expect(view.trial.locator('option[value="armor:ender-armor"]')).toHaveCount(0)
  await view.trial.selectOption('armor:shulker-armor')
  await expect(view.tier).toHaveCount(0)
  await view.minimum.fill('0')
  await expect(view.trialCard).toContainText('未評価')
  await expect(view.trialCard).not.toContainText(/0 HP|要件を充足|この用途で入手を検討する理由/)

  await fields.trial.fill('+12,00')
  await expect(view.trialCard).toContainText('対応範囲外 · 追加HPには0以上の数値を入力してください。')
  await expect(view.trialCard).not.toContainText(/0 HP|要件を充足|この用途で入手を検討する理由/)
  await fields.trial.fill('0')
  await expect(view.trialCard).toContainText('確認したカードの追加HP · 0 HP')
  await expect(view.trialCard).toContainText('要件を充足')
  await expect(view.trialCard).not.toContainText('この用途で入手を検討する理由')

  await view.trial.selectOption('armor:mystery-armor')
  await expect(fields.trial).toHaveValue('')
  await expect(view.trialCard).toContainText('未評価')
  await fields.trial.fill('+1,275')
  await expect(view.trialCard).toContainText('確認したカードの追加HP · 1275 HP')
  await expect(view.trialCard).toContainText('要件を充足')
  await view.effect.selectOption('armor-damage-reduction')
  await expect(fields.group).toHaveCount(0)
  await expect(view.trial).toHaveValue('armor:mystery-armor')
  await expect(view.trialCard).toContainText('未評価')
  await expect(view.trialCard).not.toContainText(/1275 HP|この用途で入手を検討する理由/)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})

test('withdrawing only observed armor HP leaves all 22 peer grants and the selected owned route usable', async ({ page }) => {
  await seed(page)
  const retained = await withdrawCardEffect(page, observedArmorHealth)
  expect(retained).toHaveLength(22)
  await page.goto('/#/purpose/card?item=card-highland&effect=' + observedArmorHealth)
  const view = comparison(page)
  const stored = await page.evaluate(() => ({ ...localStorage }))
  const options = view.effect.getByRole('option')
  await expect(options).toHaveCount(retained.length)
  expect((await options.evaluateAll((entries) => entries.map((entry) => (entry as HTMLOptionElement).value))).sort())
    .toEqual([...retained].sort())
  await expect(healthFields(page).group).toHaveCount(0)
  await expect(view.first).toHaveValue('card-highland')
  await view.effect.selectOption('armor-damage-reduction')
  await expect(view.card('card-highland')).toContainText('固有効果 · 35%')
  await view.card('card-highland').getByText('この個体で確認できる効果', { exact: true }).click()
  await expect(view.card('card-highland')).not.toContainText('追加HP')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})
