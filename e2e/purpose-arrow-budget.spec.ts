import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { DEFAULT_SCENARIO } from '../src/data/scenarios'

const armors = ["Hunter's Armor", "Guard's Armor", "Archer's Armor"]
const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const presetsKey = 'minecraft-dungeons-optimizer.scenario-presets.v1'

async function openPurpose(page: Page) {
  const link = page.getByRole('link', { name: '用途別評価', exact: true })
  await link.click()
  await expect(page).toHaveURL(/#\/purpose$/)
  await expect(link).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: '用途別評価', exact: true })).toBeVisible()
  const budget = page.getByRole('region', { name: '通常矢の拾得後に何射分を賄えるか' })
  const conditions = budget.getByRole('group', { name: '各候補に当てはまる条件' })
  const status = budget.getByRole('status')
  return {
    budget,
    conditions: [
      conditions.getByRole('checkbox', { name: /権限側で通常矢束の物理拾得を1回受理/ }),
      conditions.getByRole('checkbox', { name: /同じ装備者のスロット1に同じ通常矢が装着/ }),
      conditions.getByRole('checkbox', { name: /拾得履歴を使わず.*他の在庫更新がない/ }),
      conditions.getByRole('checkbox', { name: /ボーナス反映直後の同じ通常矢在庫から始め/ }),
    ],
    stock: budget.getByRole('textbox', { name: '元束反映後・ボーナス前の通常矢数（本）' }),
    demand: budget.getByRole('textbox', { name: '予定射撃数（射）' }),
    cards: status.getByRole('listitem'),
    equal: status.getByText('3種の矢予算は指定条件で同値です。', { exact: true }),
  }
}

type PurposeView = Awaited<ReturnType<typeof openPurpose>>

async function fillPlan(view: PurposeView, stock: string, demand: string) {
  for (const condition of view.conditions) await condition.check()
  await view.stock.fill(stock)
  await view.demand.fill(demand)
}

async function expectUnresolved(view: PurposeView, state: '未評価' | '対応範囲外') {
  await expect(view.cards.getByText(new RegExp('^' + state + ' · '))).toHaveCount(3)
  await expect(view.cards.getByText('賄える予定射撃', { exact: true })).toHaveCount(0)
  await expect(view.equal).toHaveCount(0)
}

async function expectBudget(view: PurposeView, stock: string, funded: string, outcome: string, additional: string) {
  for (const armor of armors) {
    const card = view.cards.filter({ hasText: armor })
    await expect(card.getByRole('definition'), armor).toHaveText([stock, funded, outcome, additional])
  }
  await expect(view.equal).toBeVisible()
}

test('purpose navigation compares the three catalog armors against one shared shot plan', async ({ page }) => {
  await page.goto('/#/inventory')
  const view = await openPurpose(page)
  await expect(view.cards).toHaveCount(3)
  for (const armor of armors) {
    await expect(view.cards.getByText(armor, { exact: true })).toBeVisible()
  }
  await expect(view.budget).toContainText('Windows x64 版 1.17.0.0')
  await expect(view.budget).toContainText('実戦での拾得回数・命中・ダメージは未評価')
  await expectUnresolved(view, '未評価')

  await fillPlan(view, '67', '83')
  await expectBudget(view, '77本', '77 / 83射', '6本不足', '10射')
  await view.demand.fill('71')
  await expectBudget(view, '77本', '71 / 71射', '充足', '4射')
  await view.demand.fill('54')
  await expectBudget(view, '77本', '54 / 54射', '充足', '0射')
})

test('each missing assumption and empty count keeps the comparison unresolved, while zero is explicit', async ({ page }) => {
  await page.goto('/#/inventory')
  const view = await openPurpose(page)
  await view.stock.fill('0')
  await view.demand.fill('9')
  await expectUnresolved(view, '未評価')
  await fillPlan(view, '0', '9')
  await expectBudget(view, '10本', '9 / 9射', '充足', '9射')

  for (const condition of view.conditions) {
    await condition.uncheck()
    await expectUnresolved(view, '未評価')
    await condition.check()
  }
  await view.stock.fill('')
  await expectUnresolved(view, '未評価')
  await view.stock.fill('0')
  await view.demand.fill('')
  await expectUnresolved(view, '未評価')
  await view.demand.fill('0')
  await expectBudget(view, '10本', '0 / 0射', '充足', '0射')
})

test('stock refuses signed overflow and both inputs reject invalid counts without a numeric result', async ({ page }) => {
  await page.goto('/#/inventory')
  const view = await openPurpose(page)
  await fillPlan(view, '2147483637', '2147483650')
  await expectBudget(view, '2,147,483,647本', '2,147,483,647 / 2,147,483,650射', '3本不足', '10射')

  for (const invalidStock of ['2147483638', '-8', '16.4']) {
    await view.stock.fill(invalidStock)
    await expectUnresolved(view, '対応範囲外')
  }
  await view.stock.fill('36')
  await view.demand.fill('9007199254740991')
  await expectBudget(view, '46本', '46 / 9,007,199,254,740,991射', '9,007,199,254,740,945本不足', '10射')
  for (const invalidDemand of ['9007199254740992', '-7', '3e2']) {
    await view.demand.fill(invalidDemand)
    await expectUnresolved(view, '対応範囲外')
  }
})

async function optimizeSavedScenario(page: Page, preset: string) {
  const presets = page.getByRole('region', { name: '条件を保存して再利用' })
  await presets.getByLabel('保存済み条件').selectOption({ label: preset })
  await presets.getByRole('button', { name: '読み込む', exact: true }).click()
  await page.getByText('詳細条件', { exact: true }).click()
  await expect(page.getByLabel('開始時の通常矢数（全候補で共通）')).toHaveValue('12')
  await page.getByRole('button', { name: '最適化する', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: '探索完了' })).toBeVisible()
  const results = page.getByRole('region', { name: '最適化結果', exact: true })
  const recommendation = results.getByRole('article', { name: 'この装備セットを使う' })
  await expect(recommendation.getByRole('region', { name: '遠距離', exact: true })).toContainText('矢12本')
  await expect(results.getByRole('region', { name: '選ばれた理由' })
    .getByText('開始時の通常矢 12本（この条件で指定した共通の開始矢数）。', { exact: true })).toBeVisible()
  await expect(recommendation.getByRole('region', { name: '防具', exact: true })).toContainText('未選択')
  return recommendation
}

test('temporary purpose inputs preserve a migrated inventory, saved conditions and the optimizer', async ({ page }) => {
  const preset = '既存の開始矢数'
  const inventory = {
    weapons: [{ instanceId: 'purpose-regression-melee', weaponId: 'double-axe', powerLevel: 246,
      observedDamagePerHit: 104, enchantmentSlots: [{ candidates: ['critical-hit'] }] }],
    artifacts: [],
    rangedWeapons: [{ instanceId: 'purpose-regression-bow', weaponId: 'bow', powerLevel: 244, enchantmentSlots: [],
      observation: { gameVersion: '1.17.0.0', mode: 'uncharged', projectileDamage: 1730,
        shotCycleSeconds: 0.75, availableAmmo: 17, sourceNote: 'Synthetic browser preservation fixture' } }],
    catalogItems: [{ instanceId: 'purpose-regression-armor', category: 'armor', catalogId: 'archer-s-armor', powerLevel: 247 }],
  }
  const storedPresets = {
    version: 1, presets: [{ id: 'before-purpose', name: preset,
      scenario: { ...DEFAULT_SCENARIO, rangedStartingAmmo: 12, rangedTimeShare: 0.5 } }],
  }
  await page.addInitScript(({ inventoryKey, inventory, presetsKey, storedPresets }) => {
    if (!localStorage.getItem(inventoryKey)) localStorage.setItem(inventoryKey, JSON.stringify({ version: 5, inventory }))
    if (!localStorage.getItem(presetsKey)) localStorage.setItem(presetsKey, JSON.stringify(storedPresets))
  }, { inventoryKey, inventory, presetsKey, storedPresets })
  await page.goto('/#/optimize')
  const before = await optimizeSavedScenario(page, preset)
  const originalRecommendation = await before.innerText()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const beforeStorage = await page.evaluate(() => ({ ...localStorage }))

  let view = await openPurpose(page)
  await expect(view.stock).toHaveValue('')
  await expect(view.demand).toHaveValue('')
  await fillPlan(view, '202', '213')
  await expectBudget(view, '212本', '212 / 213射', '1本不足', '10射')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(beforeStorage)
  await page.reload()
  view = await openPurpose(page)
  await expect(view.stock).toHaveValue('')
  await expect(view.demand).toHaveValue('')
  for (const condition of view.conditions) await expect(condition).not.toBeChecked()
  await expectUnresolved(view, '未評価')

  await page.getByRole('link', { name: '最適化', exact: true }).click()
  await expect(await optimizeSavedScenario(page, preset)).toHaveText(originalRecommendation, { useInnerText: true })
  await page.getByLabel('開始時の通常矢数（全候補で共通）').fill('')
  await page.getByRole('button', { name: '最適化する', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: '探索完了' })).toBeVisible()
  await expect(page.getByRole('article', { name: 'この装備セットを使う' }).getByRole('region', { name: '遠距離', exact: true }))
    .toContainText('矢17本')
  await expect(page.getByRole('region', { name: '選ばれた理由' })
    .getByText('開始時の通常矢 17本（武器に保存した観測値）。', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(beforeStorage)
})

test('withdrawing one purpose grant keeps other results and the legacy reference calculator', async ({ page }) => {
  const manifest = JSON.parse(await readFile(new URL('../research/runtime/purpose-evaluation-support.json', import.meta.url), 'utf8'))
  const grants = manifest.grants.filter((grant: { armorId: string }) => grant.armorId !== 'archer-s-armor')
  // Vite serves JSON imports as JavaScript modules. Substitute only the purpose manifest for this page.
  await page.route(/\/purpose-evaluation-support\.json(?:\?.*)?$/, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default ' + JSON.stringify({ ...manifest, grants }),
  }))
  await page.goto('/#/inventory')
  const view = await openPurpose(page)
  await fillPlan(view, '74', '86')
  const archer = view.cards.filter({ hasText: "Archer's Armor" })
  await expect(archer.getByText('未評価 · この用途の採用記録を確認できません。', { exact: true })).toBeVisible()
  await expect(archer.getByRole('definition')).toHaveCount(0)
  for (const armor of ["Hunter's Armor", "Guard's Armor"]) {
    await expect(view.cards.filter({ hasText: armor }).getByRole('definition')).toHaveText(['84本', '84 / 86射', '2本不足', '10射'])
  }
  await expect(view.equal).toHaveCount(0)

  await page.goto('/#/model/evidence/details')
  const reference = page.getByRole('region', { name: '通常矢の拾得ボーナス計算', exact: true })
  await reference.getByRole('combobox', { name: '防具', exact: true }).selectOption({ label: "Archer's Armor" })
  await reference.getByRole('checkbox', { name: '上記の既定経路と受理を確認した', exact: true }).check()
  await reference.getByLabel('元束反映後・ボーナス前の通常矢数（本）', { exact: true }).fill('74')
  await expect(reference.getByLabel('ボーナス反映後の通常矢数（本）', { exact: true })).toHaveText('Known · 84')
})
