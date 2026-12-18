import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentSlot, EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const fullRollConfirmation = '通常3枠・各3候補と現在のTier、金色状態、対象の固有枠を確認した'
const meleeChoice = ['sharpness', 'leeching', 'stunning']
const otherMeleeSlots: readonly EnchantmentSlot[] = [
  { candidates: ['looting', 'radiance', 'exploding'] },
  { candidates: ['smiting', 'weakening', 'committed'] },
]
const bow = {
  instanceId: 'companion-longbow', weaponId: 'bow', powerLevel: 156,
  enchantmentSlots: [{ candidates: ['power'], selected: { enchantmentId: 'power', tier: 3 } }],
} satisfies NonNullable<Inventory['rangedWeapons']>[number]
const armor = {
  instanceId: 'companion-guard', armorId: 'guard-s-armor', powerLevel: 158,
  enchantmentSlots: [{ candidates: ['cool-down'], selected: { enchantmentId: 'cool-down', tier: 3 } }],
} satisfies NonNullable<Inventory['armors']>[number]
const artifact = { instanceId: 'travel-amulet', artifactId: 'iron-hide-amulet', powerLevel: 151 } satisfies Inventory['artifacts'][number]

function weapon(instanceId: string, powerLevel: number, selection?: { enchantmentId: string; tier: EnchantmentTier }): Inventory['weapons'][number] {
  return {
    instanceId, weaponId: 'double-axe', powerLevel,
    enchantmentSlots: [{ candidates: meleeChoice, selected: selection }, ...otherMeleeSlots],
    isFavorite: true, notes: 'Synthetic Inventory UI case',
  }
}

async function seed(page: Page, inventory: object, version = 6) {
  const document = JSON.stringify({ version, inventory }, null, 2)
  await page.addInitScript(({ key, document }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, document)
  }, { key: inventoryKey, document })
  return document
}

function readDocument(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), inventoryKey)
}

async function openComposition(page: Page) {
  const title = page.getByText('Enchant強化を含む構成探索', { exact: true })
  await title.click()
  const panel = page.locator('details').filter({ has: page.locator('summary').getByText('Enchant強化を含む構成探索', { exact: true }) })
  const target = panel.getByRole('combobox', { name: '対象Enchant', exact: true })
  const minimum = panel.getByRole('spinbutton', { name: '必要なLevel', exact: true })
  const budget = panel.getByRole('spinbutton', { name: '残りEnchantポイント', exact: true })
  const search = panel.getByRole('button', { name: '構成を探す', exact: true })
  const context = panel.getByRole('checkbox', { name: 'Windows x64版 1.17.0.0（12688467_cert_bugfixpatch1_2022-11-23）の通常のポイント判定と対象Enchantの装備状態を確認した', exact: true })
  const item = (id: string) => panel.locator('[data-enchant-candidate="' + id + '"]')
  return {
    panel, target, minimum, budget, search, context, item,
    confirm: (id: string) => item(id).getByRole('checkbox', { name: fullRollConfirmation, exact: true }).check(),
    plan: (id: string) => panel.locator('[data-enchant-plan="' + id + '"]'),
    held: (id: string) => panel.locator('[data-enchant-held="' + id + '"]'),
    summary: panel.getByLabel('探索件数', { exact: true }),
    submit: async (points: string) => {
      await budget.fill(points)
      await search.click()
    },
  }
}

function metric(section: Locator, label: string) {
  return section.locator('dt').filter({ hasText: new RegExp('^' + label + '$') }).locator('xpath=following-sibling::dd[1]')
}

test('observes the exact point thresholds for a saved upgrade and a fresh roll without reusing an occupied slot', async ({ page }) => {
  const document = await seed(page, {
    weapons: [
      weapon('sharpened-copy', 153, { enchantmentId: 'sharpness', tier: 1 }),
      weapon('unspent-copy', 157),
      weapon('occupied-copy', 159, { enchantmentId: 'stunning', tier: 2 }),
    ],
    rangedWeapons: [bow], armors: [armor], artifacts: [artifact],
  } satisfies Inventory)
  await page.goto('/#/inventory')
  const view = await openComposition(page)
  await view.target.selectOption('sharpness')
  await view.minimum.fill('3')
  await view.context.check()
  for (const id of ['sharpened-copy', 'unspent-copy', 'occupied-copy']) await view.confirm(id)
  // Power on the only owned bow cannot become a melee Sharpness option.
  await expect(view.item(bow.instanceId)).toHaveCount(0)
  await expect(view.item(armor.instanceId)).toHaveCount(0)

  await view.submit('4')
  await expect(metric(view.summary, '到達する完全構成')).toHaveText('0')
  await expect(view.plan('sharpened-copy')).toContainText('予算内の選択案では指定Levelに未到達')

  await view.submit('5')
  const upgrade = view.plan('sharpened-copy')
  await expect(metric(upgrade, '現在のLevel')).toHaveText('1')
  await expect(metric(upgrade, '到達Level')).toHaveText('3')
  await expect(metric(upgrade, '追加ポイント')).toHaveText('5')
  await expect(view.plan('unspent-copy')).toContainText('予算内の選択案では指定Levelに未到達')
  await expect(metric(view.summary, '到達する完全構成')).toHaveText('1')

  await view.submit('6')
  const fresh = view.plan('unspent-copy')
  await expect(metric(fresh, '現在のLevel')).toHaveText('0')
  await expect(metric(fresh, '到達Level')).toHaveText('3')
  await expect(metric(fresh, '追加ポイント')).toHaveText('6')
  const occupied = view.plan('occupied-copy')
  await expect(metric(occupied, '到達Level')).toHaveText('0')
  await expect(occupied).toContainText('予算内の選択案では指定Levelに未到達')
  await expect(metric(view.summary, '到達する完全構成')).toHaveText('2')
  await expect(fresh.getByRole('heading', { name: '同伴装備の例', exact: true })).toBeVisible()
  await expect(fresh).toContainText('この条件で候補に残す理由')
  await expect(fresh).toContainText(bow.instanceId)
  await expect(fresh).toContainText(armor.instanceId)
  await expect(fresh).not.toContainText(artifact.instanceId)
  expect(await readDocument(page)).toBe(document)
})

test('sums a confirmed ordinary and gilded roll while holding unconfirmed copies without a numeric result', async ({ page }) => {
  const goldAxe = {
    instanceId: 'gold-finder', weaponId: 'double-axe', powerLevel: 161,
    enchantmentSlots: [
      { candidates: ['prospector', 'stunning', 'leeching'], selected: { enchantmentId: 'prospector', tier: 2 } },
      ...otherMeleeSlots,
    ],
    gilded: { enchantmentId: 'prospector', tier: 1 },
    isFavorite: true,
  } satisfies Inventory['weapons'][number]
  const unconfirmedBow = {
    ...bow,
    enchantmentSlots: [
      { candidates: ['prospector', 'power', 'multishot'], selected: { enchantmentId: 'prospector', tier: 3 } },
      { candidates: ['infinity', 'piercing', 'punch'] },
      { candidates: ['looting', 'ricochet', 'rapid-fire'] },
    ],
  } satisfies NonNullable<Inventory['rangedWeapons']>[number]
  const document = await seed(page, {
    weapons: [goldAxe], rangedWeapons: [unconfirmedBow], armors: [armor], artifacts: [artifact],
  } satisfies Inventory)
  await page.goto('/#/inventory')
  const view = await openComposition(page)
  await view.target.selectOption('prospector')
  await view.minimum.fill('3')
  await view.context.check()
  await view.confirm(goldAxe.instanceId)
  await view.submit('0')
  const plan = view.plan(goldAxe.instanceId)
  await expect(metric(plan, '現在のLevel')).toHaveText('3')
  await expect(metric(plan, '到達Level')).toHaveText('3')
  await expect(metric(plan, '追加ポイント')).toHaveText('0')
  const held = view.held(unconfirmedBow.instanceId)
  await expect(held).toContainText('通常枠の確認待ち')
  await expect(metric(held, '現在のLevel')).toHaveCount(0)
  await expect(metric(held, '到達Level')).toHaveCount(0)
  await expect(view.plan(unconfirmedBow.instanceId)).toHaveCount(0)
  await expect(view.plan(artifact.instanceId)).toHaveCount(0)
  await expect(metric(view.summary, '到達する完全構成')).toHaveText('1')

  // Confirming the bow makes two owned pieces qualify in the same unchanged loadout.
  await view.confirm(unconfirmedBow.instanceId)
  await view.submit('0')
  await expect(metric(view.plan(unconfirmedBow.instanceId), '現在のLevel')).toHaveText('3')
  await expect(metric(view.summary, '到達する選択案')).toHaveText('2')
  await expect(metric(view.summary, '到達する完全構成')).toHaveText('1')
  expect(await readDocument(page)).toBe(document)
})

test('holds an otherwise qualifying upgrade when Inventory lacks a legal ranged companion', async ({ page }) => {
  const id = 'axe-without-ranged'
  const document = await seed(page, {
    weapons: [
      weapon(id, 164, { enchantmentId: 'sharpness', tier: 3 }),
      weapon('extra-melee', 165, { enchantmentId: 'sharpness', tier: 3 }),
    ],
    armors: [armor], artifacts: [artifact],
  } satisfies Inventory)
  await page.goto('/#/inventory')
  const view = await openComposition(page)
  await view.target.selectOption('sharpness')
  await view.minimum.fill('3')
  await view.context.check()
  await view.confirm(id)
  await view.submit('100')
  await expect(view.panel.getByRole('status').filter({ hasText: '同伴装備が不足' })).toContainText('遠距離')
  await expect(view.plan(id)).toContainText('指定Levelに到達 · 同伴装備が不足')
  await expect(metric(view.summary, '到達する完全構成')).toHaveText('0')
  await expect(view.panel.getByRole('heading', { name: '同伴装備の例', exact: true })).toHaveCount(0)
  expect(await readDocument(page)).toBe(document)
})

test('keeps a legacy locked tier through v6 normalization and preserves the card and purpose recommendations', async ({ page }) => {
  const id = 'legacy-sharp-axe'
  const migrated = {
    weapons: [weapon(id, 163, { enchantmentId: 'sharpness', tier: 3 })],
    rangedWeapons: [bow], armors: [armor], artifacts: [artifact],
  } satisfies Inventory
  await seed(page, {
    ...migrated, weapons: [{ ...migrated.weapons[0], enchantmentSlots: [{ candidates: meleeChoice, locked: 'sharpness' }, ...otherMeleeSlots] }],
  }, 5)
  await page.goto('/#/inventory')
  const document = JSON.stringify({ version: 6, inventory: migrated }, null, 2)
  await expect.poll(() => readDocument(page)).toBe(document)
  const view = await openComposition(page)
  await view.target.selectOption('sharpness')
  await view.minimum.fill('3')
  await view.context.check()
  await view.confirm(id)
  await view.submit('0')
  const plan = view.plan(id)
  await expect(metric(plan, '現在のLevel')).toHaveText('3')
  await expect(metric(plan, '到達Level')).toHaveText('3')
  await expect(metric(plan, '追加ポイント')).toHaveText('0')
  expect(await readDocument(page)).toBe(document)

  await page.goto('/#/purpose/inventory')
  const owned = page.getByRole('region', { name: '用途から候補を探す' })
  await owned.getByRole('combobox', { name: '用途', exact: true }).selectOption('weapon-damage')
  const legacyRow = owned.locator('[data-instance-id="' + id + '"]')
  await expect(legacyRow.getByText(/近接ダメージ補正.*33%.*保存済みの選択Enchant Tier 3/).first()).toBeVisible()
  const loadouts = page.getByRole('region', { name: '用途に合う装備構成を探す' })
  await loadouts.getByRole('button', { name: '所持装備から構成を探索' }).click()
  await expect(loadouts.getByRole('status').filter({ hasText: '条件内の構成' })).toContainText('条件内の構成 1通り')

  await page.goto('/#/purpose/card?item=' + id)
  const comparison = page.getByRole('region', { name: '比較する効果と装備', exact: true })
  await comparison.getByRole('combobox', { name: '比較する効果', exact: true }).selectOption('sharpness-melee-damage-bonus')
  const card = comparison.getByRole('status').locator('li').filter({ hasText: id }).first()
  await expect(card).toContainText(/保存済みの選択Enchant.*33%/)
  expect(await readDocument(page)).toBe(document)
})


test('requires fresh game-condition confirmation after selecting another target or editing the owned equipment', async ({ page }) => {
  const id = 'workbench-axe'
  const inventory = {
    weapons: [weapon(id, 173, { enchantmentId: 'sharpness', tier: 1 })],
    rangedWeapons: [bow], armors: [armor], artifacts: [artifact],
  } satisfies Inventory
  const document = await seed(page, inventory)
  await page.goto('/#/inventory')
  const view = await openComposition(page)
  await view.target.selectOption('sharpness')
  await view.minimum.fill('3')
  await view.context.check()
  await view.confirm(id)
  await view.submit('100')
  await expect(metric(view.plan(id), '到達Level')).toHaveText('3')

  // Previous confirmation cannot authorize a new target, even when switching back.
  await view.target.selectOption('looting')
  await expect(view.context).not.toBeChecked()
  await view.search.click()
  const waiting = view.panel.getByRole('status').filter({ hasText: 'ゲーム側の条件を確認してください' })
  await expect(waiting).toBeVisible()
  await expect(view.plan(id)).toHaveCount(0)
  await view.target.selectOption('sharpness')
  await expect(view.context).not.toBeChecked()

  await view.target.selectOption('looting')
  await view.context.check()
  await view.confirm(id)
  await view.search.click()
  await expect(metric(view.plan(id), '到達Level')).toHaveText('3')
  expect(await readDocument(page)).toBe(document)

  // A normal Inventory edit invalidates the previous game-condition confirmation.
  const grid = page.getByRole('listbox', { name: '所持装備', exact: true })
  await grid.getByRole('option', { name: /Double Axe/ }).click()
  const detail = page.getByRole('complementary', { name: '選択した装備の詳細', exact: true })
  await detail.getByRole('button', { name: '編集', exact: true }).click()
  await detail.getByRole('spinbutton', { name: '選択装備のPower', exact: true }).fill('174')
  await expect(view.item(id)).toContainText('Power 174')
  await expect(view.context).not.toBeChecked()
  await view.search.click()
  await expect(waiting).toBeVisible()
  await expect(view.plan(id)).toHaveCount(0)

  const edited = JSON.stringify({
    version: 6, inventory: { ...inventory, weapons: [{ ...inventory.weapons[0], powerLevel: 174 }] },
  }, null, 2)
  await expect.poll(() => readDocument(page)).toBe(edited)
  await view.context.check()
  await view.confirm(id)
  await view.search.click()
  await expect(metric(view.plan(id), '到達Level')).toHaveText('3')
  expect(await readDocument(page)).toBe(edited)
})
