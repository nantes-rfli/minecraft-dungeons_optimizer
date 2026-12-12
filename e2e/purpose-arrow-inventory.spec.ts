import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const inventory = {
  weapons: [],
  artifacts: [],
  catalogItems: [
    { instanceId: 'hunter-retained', category: 'armor', catalogId: 'hunter-s-armor', powerLevel: 238, isFavorite: true,
      enchantmentSlots: [{ candidates: ['chilling'], selected: { enchantmentId: 'chilling', tier: 2 } }],
      gilded: { enchantmentId: 'protection', tier: 1 } },
    { instanceId: 'hunter-second-copy', category: 'armor', catalogId: 'hunter-s-armor', powerLevel: 247 },
    { instanceId: 'guard-registered', category: 'armor', catalogId: 'guard-s-armor', powerLevel: 241 },
  ],
}

async function seedInventory(page: Page) {
  await page.addInitScript(({ key, inventory }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 6, inventory }, null, 2))
  }, { key: inventoryKey, inventory })
}

async function openRange(page: Page, entry: 'Inventory' | 'Purpose' = 'Inventory') {
  await page.goto(entry === 'Inventory' ? '/#/inventory' : '/#/purpose')
  const link = entry === 'Inventory' ? '所持防具の矢予算を比較' : '所持防具と入手候補を射数の範囲で比較'
  await page.getByRole('link', { name: link, exact: true }).click()
  await expect(page).toHaveURL(/#\/purpose\/armor$/)
  await expect(page.getByRole('heading', { name: '所持防具の矢予算を比較', exact: true })).toBeVisible()
  const candidates = page.getByRole('region', { name: '比較する防具', exact: true })
  const plan = page.getByRole('region', { name: '全候補に共通の矢と射撃予定', exact: true })
  const status = plan.getByRole('status')
  return {
    first: candidates.getByRole('combobox', { name: '所持防具 1', exact: true }),
    second: candidates.getByRole('combobox', { name: '所持防具 2', exact: true }),
    trial: candidates.getByRole('combobox', { name: '入手候補の防具', exact: true }),
    confirmed: plan.getByRole('checkbox', { name: /上記の経路を前提に/ }),
    stock: plan.getByRole('textbox', { name: '元束反映後・ボーナス前の通常矢数（本）', exact: true }),
    minimum: plan.getByRole('textbox', { name: '予定射撃数の下限（射）', exact: true }),
    maximum: plan.getByRole('textbox', { name: '予定射撃数の上限（射）', exact: true }),
    cards: status.getByRole('listitem'),
    equal: status.getByText('評価した全候補で、どの予定射撃数でも矢予算は同値です。', { exact: true }),
    held: status.getByText('共通条件で確認できる結果が揃っていない候補の比較は保留します。', { exact: true }),
    keep: status.getByText('この用途で残す理由', { exact: true }),
    inventoryChanged: plan.getByText('保存された装備が更新されました。選択した防具と適用条件を確認し直してください。', { exact: true }),
  }
}

type RangeView = Awaited<ReturnType<typeof openRange>>

async function inputRange(view: RangeView, stock: string, lower: string, upper: string) {
  await view.confirmed.check()
  await view.stock.fill(stock)
  await view.minimum.fill(lower)
  await view.maximum.fill(upper)
}

async function expectRange(cards: Locator, expected: [string, string, string, string]) {
  await expect(cards.getByRole('definition')).toHaveText(expected)
}

test('registered copies and an unowned trial compare over one inclusive set without saving the inputs', async ({ page }) => {
  await seedInventory(page)
  const view = await openRange(page)
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const storage = await page.evaluate(() => ({ ...localStorage }))
  await expect(view.first.getByRole('option', { name: /Power 238 · hunter-retained$/ })).toHaveCount(1)
  await expect(view.second.getByRole('option', { name: /Power 247 · hunter-second-copy$/ })).toHaveCount(1)
  await expect(view.first.getByRole('option', { name: /Power 241 · guard-registered$/ })).toHaveCount(1)
  await expect(view.first.getByRole('option')).toHaveCount(4)
  await expect(view.trial.getByRole('option', { name: /Archer's Armor$/ })).toHaveCount(1)
  await view.first.selectOption('hunter-retained')
  await view.second.selectOption('hunter-second-copy')
  await view.trial.selectOption('archer-s-armor')
  await expect(view.cards).toHaveCount(3)

  const favorite = view.cards.filter({ hasText: '所持 · Power 238 · hunter-retained' })
  const secondCopy = view.cards.filter({ hasText: '所持 · Power 247 · hunter-second-copy' })
  const trial = view.cards.filter({ has: page.getByText('入手候補', { exact: true }) })
  await inputRange(view, '86', '82', '99')
  for (const card of [favorite, secondCopy, trial]) {
    await expectRange(card, ['82〜96射', '0〜3本', '0〜10射', '予定射撃数による'])
  }
  await expect(view.equal).toBeVisible()
  await expect(view.keep).toHaveCount(2)
  for (const card of [favorite, secondCopy]) {
    await expect(card).toContainText('99射を予定する条件で、元束の在庫だけの場合より10射多く賄えます。')
  }
  await expect(trial.getByText('この用途で残す理由', { exact: true })).toHaveCount(0)

  await view.minimum.fill('97')
  await expectRange(favorite, ['96射', '1〜3本', '10射', '全範囲で不足'])
  await view.minimum.fill('89')
  await view.maximum.fill('96')
  await expectRange(favorite, ['89〜96射', '0本', '3〜10射', '全範囲で充足'])
  await view.minimum.fill('96')
  await expectRange(favorite, ['96射', '0本', '10射', '全範囲で充足'])

  await view.minimum.fill('84')
  await view.maximum.fill('86')
  await expectRange(favorite, ['84〜86射', '0本', '0射', '全範囲で充足'])
  await expect(view.keep).toHaveCount(0)
  await expect(view.equal).toBeVisible()
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage)

  await page.reload()
  await expect(view.confirmed).not.toBeChecked()
  for (const input of [view.first, view.second, view.trial, view.stock, view.minimum, view.maximum]) {
    await expect(input).toHaveValue('')
  }
  await expect(view.cards).toHaveCount(0)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage)
})

test('range inputs distinguish confirmation and missing values from zero and invalid sets', async ({ page }) => {
  await seedInventory(page)
  const view = await openRange(page, 'Purpose')
  await view.first.selectOption('hunter-retained')
  await view.second.selectOption('guard-registered')
  await inputRange(view, '0', '0', '0')
  await expect(view.equal).toBeVisible()
  for (const item of ['hunter-retained', 'guard-registered']) {
    await expectRange(view.cards.filter({ hasText: item }), ['0射', '0本', '0射', '全範囲で充足'])
  }
  await expect(view.keep).toHaveCount(0)

  await view.confirmed.uncheck()
  await expect(view.cards.getByText(/^未評価 ·/)).toHaveCount(2)
  await expect(view.equal).toHaveCount(0)
  await view.confirmed.check()
  for (const input of [view.stock, view.minimum, view.maximum]) {
    await input.fill('')
    await expect(view.cards.getByText(/^未評価 ·/)).toHaveCount(2)
    await expect(view.held).toBeVisible()
    await expect(view.cards.getByRole('definition')).toHaveCount(0)
    await input.fill('0')
  }

  for (const [field, invalid] of [
    [view.minimum, '1'],
    [view.minimum, '-1'],
    [view.maximum, '1.25'],
    [view.maximum, '9007199254740992'],
    [view.stock, '2147483638'],
  ] as const) {
    await field.fill(invalid)
    await expect(view.cards.getByText(/^対応範囲外 ·/)).toHaveCount(2)
    await expect(view.held).toBeVisible()
    await expect(view.equal).toHaveCount(0)
    await expect(view.cards.getByRole('definition')).toHaveCount(0)
    await expect(view.keep).toHaveCount(0)
    await field.fill('0')
  }
})

test('an unsupported catalog trial leaves a supported owned witness without an overall comparison', async ({ page }) => {
  await seedInventory(page)
  const view = await openRange(page)
  await view.first.selectOption('guard-registered')
  await view.trial.selectOption('champion-s-armor')
  await inputRange(view, '45', '49', '58')
  const owned = view.cards.filter({ hasText: 'guard-registered' })
  await expectRange(owned, ['49〜55射', '0〜3本', '4〜10射', '予定射撃数による'])
  await expect(owned).toContainText('58射を予定する条件で、元束の在庫だけの場合より10射多く賄えます。')
  const trial = view.cards.filter({ has: page.getByText('入手候補', { exact: true }) })
  await expect(trial).toContainText('対応範囲外 · この防具の拾得効果は、この用途で未評価です。')
  await expect(trial.getByRole('definition')).toHaveCount(0)
  await expect(trial.getByText('この用途で残す理由', { exact: true })).toHaveCount(0)
  await expect(view.held).toBeVisible()
  await expect(view.equal).toHaveCount(0)
})

test('another tab changing or removing a selected armor invalidates confirmation before showing results', async ({ page, context }) => {
  await seedInventory(page)
  const view = await openRange(page)
  await view.first.selectOption('hunter-retained')
  await view.second.selectOption('guard-registered')
  await inputRange(view, '92', '94', '106')
  await expect(view.equal).toBeVisible()
  await expect(view.keep).toHaveCount(2)

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  const backup = editor.getByRole('textbox', { name: 'Inventory JSON', exact: true })
  const importBackup = editor.getByRole('button', { name: 'JSONを読み込む', exact: true })
  const changed = {
    ...inventory,
    catalogItems: inventory.catalogItems.map((item) => item.instanceId === 'hunter-retained'
      ? { ...item, powerLevel: 252 } : item),
  }
  await backup.fill(JSON.stringify({ version: 6, inventory: changed }))
  await importBackup.click()
  await expect(view.inventoryChanged).toBeVisible()
  await expect(view.first).toHaveValue('hunter-retained')
  const hunter = view.cards.filter({ hasText: 'hunter-retained' })
  await expect(hunter).toContainText('Power 252')
  await expect(view.confirmed).not.toBeChecked()
  await expect(view.cards.getByText(/^未評価 ·/)).toHaveCount(2)
  await expect(view.cards.getByRole('definition')).toHaveCount(0)
  await expect(view.keep).toHaveCount(0)
  await expect(view.equal).toHaveCount(0)
  await expect(view.stock).toHaveValue('92')
  await expect(view.minimum).toHaveValue('94')
  await expect(view.maximum).toHaveValue('106')

  await view.confirmed.check()
  await expect(view.inventoryChanged).toHaveCount(0)
  await expectRange(hunter, ['94〜102射', '0〜4本', '2〜10射', '予定射撃数による'])
  await expect(view.keep).toHaveCount(2)
  await expect(view.equal).toBeVisible()

  const removed = { ...changed, catalogItems: changed.catalogItems.filter((item) => item.instanceId !== 'hunter-retained') }
  await backup.fill(JSON.stringify({ version: 6, inventory: removed }))
  await importBackup.click()
  await expect(view.inventoryChanged).toBeVisible()
  await expect(view.first).toHaveValue('')
  await expect(view.second).toHaveValue('guard-registered')
  await expect(hunter).toHaveCount(0)
  await expect(view.confirmed).not.toBeChecked()
  await expect(view.cards.getByText(/^未評価 ·/)).toHaveCount(1)
  await expect(view.cards.getByRole('definition')).toHaveCount(0)
  await expect(view.keep).toHaveCount(0)
  await expect(view.equal).toHaveCount(0)
  await view.confirmed.check()
  await expectRange(view.cards.filter({ hasText: 'guard-registered' }), ['94〜102射', '0〜4本', '2〜10射', '予定射撃数による'])
  await expect(view.keep).toHaveCount(1)
  await expect(view.equal).toHaveCount(0)

  await view.trial.selectOption('archer-s-armor')
  await expect(view.confirmed).not.toBeChecked()
  await expect(view.cards.getByText(/^未評価 ·/)).toHaveCount(2)
  await expect(view.cards.getByRole('definition')).toHaveCount(0)
  await expect(view.keep).toHaveCount(0)
  await expect(view.equal).toHaveCount(0)
  await view.confirmed.check()
  await expect(view.keep).toHaveCount(1)
  await expect(view.equal).toBeVisible()
})

async function withdrawArmorGrant(page: Page, file: string, armorId: string) {
  const manifest = JSON.parse(await readFile(new URL('../research/runtime/' + file + '.json', import.meta.url), 'utf8'))
  const grants = manifest.grants.filter((grant: { armorId: string }) => grant.armorId !== armorId)
  await page.route((url) => url.pathname.endsWith('/' + file + '.json'), (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default ' + JSON.stringify({ ...manifest, grants }),
  }))
}

test('withdrawing a range grant suppresses just that armor and preserves fixed, nominal and reference results', async ({ page }) => {
  await seedInventory(page)
  await withdrawArmorGrant(page, 'arrow-inventory-purpose-support', 'guard-s-armor')
  const view = await openRange(page)
  await view.first.selectOption('hunter-retained')
  await view.second.selectOption('guard-registered')
  await inputRange(view, '118', '122', '130')
  await expectRange(view.cards.filter({ hasText: 'hunter-retained' }), ['122〜128射', '0〜2本', '4〜10射', '予定射撃数による'])
  const guard = view.cards.filter({ hasText: 'guard-registered' })
  await expect(guard).toContainText('未評価 · この用途の採用記録を確認できません。')
  await expect(guard.getByRole('definition')).toHaveCount(0)
  await expect(view.keep).toHaveCount(1)
  await expect(view.held).toBeVisible()
  await expect(view.equal).toHaveCount(0)

  await page.getByRole('link', { name: '用途別評価', exact: true }).click()
  const fixed = page.getByRole('region', { name: '通常矢の拾得後に何射分を賄えるか', exact: true })
  const conditions = fixed.getByRole('group', { name: '各候補に当てはまる条件' }).getByRole('checkbox')
  await expect(conditions).toHaveCount(4)
  for (const condition of await conditions.all()) await condition.check()
  await fixed.getByRole('textbox', { name: '元束反映後・ボーナス前の通常矢数（本）', exact: true }).fill('118')
  await fixed.getByRole('textbox', { name: '予定射撃数（射）', exact: true }).fill('130')
  await expectRange(fixed.getByRole('listitem').filter({ hasText: "Guard's Armor" }), ['128本', '128 / 130射', '2本不足', '10射'])
  await expect(fixed.getByText('3種の矢予算は指定条件で同値です。', { exact: true })).toBeVisible()

  const boots = page.getByRole('region', { name: 'Boots of Swiftness の名目時間', exact: true })
  await boots.getByRole('checkbox', { name: /既定経路を使う同じ Boots 個体/ }).check()
  await boots.getByLabel('内部 ItemPower（16進8桁）', { exact: true }).fill('3f280000')
  await boots.getByLabel('有効 Positive Status Duration', { exact: true }).fill('0.9375')
  await boots.getByLabel('有効 cooldown multiplier', { exact: true }).fill('0')
  await boots.getByLabel('有効 cooldown override（秒）', { exact: true }).fill('0')
  await boots.getByLabel('必要な名目時間の下限（秒）', { exact: true }).fill('0.25')
  await boots.getByLabel('通常 getter の上限（秒）', { exact: true }).fill('0')
  await expect(boots.getByText('指定した2件の時間要件を充足します。', { exact: true })).toBeVisible()

  await page.goto('/#/model/evidence/details')
  const reference = page.getByRole('region', { name: '通常矢の拾得ボーナス計算', exact: true })
  await reference.getByRole('combobox', { name: '防具', exact: true }).selectOption({ label: "Guard's Armor" })
  await reference.getByRole('checkbox', { name: '上記の既定経路と受理を確認した', exact: true }).check()
  await reference.getByLabel('元束反映後・ボーナス前の通常矢数（本）', { exact: true }).fill('118')
  await expect(reference.getByLabel('ボーナス反映後の通常矢数（本）', { exact: true })).toHaveText('Known · 128')
})

test('a missing fixed dependency cannot return a range or a keep witness from the remaining range grant', async ({ page }) => {
  await seedInventory(page)
  await withdrawArmorGrant(page, 'purpose-evaluation-support', 'hunter-s-armor')
  const view = await openRange(page)
  await view.first.selectOption('hunter-retained')
  await view.second.selectOption('guard-registered')
  await inputRange(view, '73', '77', '85')
  const hunter = view.cards.filter({ hasText: 'hunter-retained' })
  await expect(hunter.getByText(/^未評価 ·/)).toBeVisible()
  await expect(hunter.getByRole('definition')).toHaveCount(0)
  await expect(hunter.getByText('この用途で残す理由', { exact: true })).toHaveCount(0)
  await expectRange(view.cards.filter({ hasText: 'guard-registered' }), ['77〜83射', '0〜2本', '4〜10射', '予定射撃数による'])
  await expect(view.held).toBeVisible()
  await expect(view.equal).toHaveCount(0)
})
