import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const planTitle = 'Sharpness強化の単発比較'
const planAttestation = '候補枠・選択済みTier・金色枠と、使用できるポイントを確認した'
const attackAttestation = '対象攻撃効果と有効状態を確認した'
const coefficient = 7.5
const increase = 11

const armor = {
  instanceId: 'plan-plate', armorId: 'plate-armor', powerLevel: 187,
  enchantmentSlots: [
    { candidates: ['deflect', 'chilling', 'food-reserves'], selected: { enchantmentId: 'deflect', tier: 1 } },
    { candidates: ['cool-down', 'swiftfooted', 'recycler'], selected: { enchantmentId: 'cool-down', tier: 1 } },
    { candidates: ['potion-barrier', 'protection', 'life-boost'], selected: { enchantmentId: 'potion-barrier', tier: 1 } },
  ],
} satisfies NonNullable<Inventory['armors']>[number]

const knife = {
  instanceId: 'plan-ordinary-knife', weaponId: 'soul-knife', powerLevel: 213,
  enchantmentSlots: [
    { candidates: ['sharpness', 'radiance', 'gravity'] },
    { candidates: ['leeching', 'looting', 'gravity'], selected: { enchantmentId: 'leeching', tier: 2 } },
    { candidates: ['prospector', 'chains', 'stunning'], selected: { enchantmentId: 'prospector', tier: 1 } },
  ],
} satisfies Inventory['weapons'][number]

const gilded = {
  ...knife, instanceId: 'plan-gilded-knife', powerLevel: 217,
  enchantmentSlots: [
    { candidates: ['sharpness', 'radiance', 'gravity'], selected: { enchantmentId: 'sharpness', tier: 1 } },
    { candidates: ['leeching', 'looting', 'sharpness'], selected: { enchantmentId: 'leeching', tier: 2 } },
    knife.enchantmentSlots[2]!,
  ],
  gilded: { enchantmentId: 'sharpness', tier: 2 },
} satisfies Inventory['weapons'][number]

async function seed(page: Page, weapons: Inventory['weapons']) {
  const document = JSON.stringify({ version: 6, inventory: { weapons, armors: [armor], artifacts: [] } }, null, 2)
  await page.addInitScript(({ key, document }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, document)
  }, { key: inventoryKey, document })
  return document
}

function savedInventory(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), inventoryKey)
}

async function prepare(page: Page, weaponId: string) {
  await page.goto('/#/purpose/inventory')
  const owned = page.getByRole('region', { name: '用途から候補を探す', exact: true })
  await owned.getByRole('combobox', { name: '用途', exact: true }).selectOption('weapon-damage')
  const damage = page.getByRole('region', { name: '単発ダメージの構成比較', exact: true })
  const select = (name: string) => damage.getByRole('combobox', { name, exact: true })
  const m = damage.getByRole('spinbutton', { name: '比較用実効係数 M', exact: true })
  const confirm = (id: string, name = attackAttestation) => damage.locator(`[data-damage-candidate="${id}"]`)
    .getByRole('checkbox', { name, exact: true })
  await select('評価経路').selectOption('melee')
  await select('対象のEnchant判定').selectOption('normal')
  await damage.getByRole('spinbutton', { name: 'DamageIncrease', exact: true }).fill(String(increase))
  await m.fill(String(coefficient))
  await select('属性・callback順').selectOption('bounded')
  await damage.getByRole('checkbox', { name: '直接Cue一致でHUDを計算', exact: true }).check()
  await damage.getByRole('checkbox', { name: '指定した条件で比較する', exact: true }).check()
  await confirm(weaponId).check()
  await confirm(armor.instanceId).check()
  await confirm(armor.instanceId, '他の攻撃寄与なし').check()
  const search = damage.getByRole('button', { name: '単発値で構成を比較', exact: true })
  const results = damage.locator('[data-damage-build]')
  await search.click()
  await expect(results).toHaveCount(1)

  const plan = page.getByRole('region', { name: planTitle, exact: true })
  await expect(plan.getByRole('heading', { name: planTitle, exact: true })).toBeVisible()
  const weapon = plan.getByRole('combobox', { name: '強化を比較する武器', exact: true })
  const companion = plan.getByRole('combobox', { name: '比較相手の防具', exact: true })
  const budget = plan.getByRole('spinbutton', { name: '使用可能なEnchantポイント', exact: true })
  const attestation = plan.getByRole('checkbox', { name: planAttestation, exact: true })
  const submit = plan.getByRole('button', { name: '予算内の強化案を比較', exact: true })
  const rows = plan.locator('[data-sharpness-plan-points]')
  const paid = plan.locator('[data-sharpness-plan-points]:not([data-sharpness-plan-points="0"])')
  const row = (points: number) => plan.locator(`[data-sharpness-plan-points="${points}"]`)
  await expect(weapon).toHaveValue('')
  await expect(companion).toHaveValue('')
  await expect(rows).toHaveCount(0)
  await weapon.selectOption(weaponId)
  await companion.selectOption(armor.instanceId)
  return { m, confirm, search, results, budget, attestation, submit, rows, paid, row }
}

function metric(row: Locator, label: string) {
  return row.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]')
}

// Independent binary32 calculation for the accepted primary Lunge scenario.
// No other damage effects or game observations are part of the fixture.
function expectedHit(level: number) {
  const f = Math.fround
  const unscaled = f(f(f(1 + coefficient) - 1) * (140 + increase))
  const multiplier = level === 0 ? 1 : f(f(1 + f(f(1.1) ** level)) - 1)
  const magnitude = f(unscaled * multiplier)
  const hud = Math.floor(f(f(magnitude * f(0.2)) + 0.5))
  return { magnitude, hud }
}

async function expectPoints(rows: Locator, points: number[]) {
  await expect(rows).toHaveCount(points.length)
  const actual = await rows.evaluateAll((elements) => elements.map((row) => Number(row.getAttribute('data-sharpness-plan-points'))))
  expect(actual.sort((a, b) => a - b)).toEqual(points)
}

async function expectSingleHit(plan: Locator, beforeLevel: number, afterLevel: number) {
  const before = expectedHit(beforeLevel)
  const after = expectedHit(afterLevel)
  const unchanged = beforeLevel === afterLevel
  const transition = (start: number, end: number) => unchanged ? String(start) : `${start} → ${end}`
  await expect(metric(plan, '合計Sharpness Level')).toHaveText(transition(beforeLevel, afterLevel))
  const absolute = await metric(plan, '条件付きCustom magnitude（絶対値）').innerText()
  const magnitudes = absolute.split('→').map((value) => Number(value.replaceAll(',', '').trim()))
  expect(magnitudes).toHaveLength(unchanged ? 1 : 2)
  expect(magnitudes[0]).toBeCloseTo(before.magnitude, 2)
  if (!unchanged) expect(magnitudes[1]).toBeCloseTo(after.magnitude, 2)
  await expect(metric(plan, '条件付きHUD単発値')).toHaveText(transition(before.hud, after.hud))
}

test('compares current and affordable ordinary Sharpness tiers without applying changes', async ({ page }) => {
  const document = await seed(page, [knife])
  const view = await prepare(page, knife.instanceId)
  await expect(metric(view.results.first(), '合計攻撃Enchant Level')).toHaveText('0')
  const original = await view.results.allTextContents()

  await view.budget.fill('6')
  await expect(view.attestation).not.toBeChecked()
  await expect(view.paid).toHaveCount(0)
  await view.attestation.check()
  await view.budget.fill('0')
  await view.submit.click()
  await expectPoints(view.rows, [0])
  await expectSingleHit(view.row(0), 0, 0)

  await view.budget.fill('2')
  await view.attestation.check()
  await view.submit.click()
  await expectPoints(view.rows, [0, 1])
  await expectSingleHit(view.row(1), 0, 1)

  await view.budget.fill('6')
  await view.attestation.check()
  await view.submit.click()
  await expectPoints(view.rows, [0, 1, 3, 6])
  await expectSingleHit(view.row(1), 0, 1)
  await expectSingleHit(view.row(3), 0, 2)
  await expectSingleHit(view.row(6), 0, 3)
  expect(await view.results.allTextContents()).toEqual(original)
  expect(await savedInventory(page)).toBe(document)

  await view.m.fill('9')
  await expect(view.rows).toHaveCount(0)
  await view.search.click()
  await expect(view.results).toHaveCount(1)
  await expect(view.paid).toHaveCount(0)
  expect(await savedInventory(page)).toBe(document)
})

test('keeps existing gilded Sharpness and an occupied sibling while charging for the next ordinary tiers', async ({ page }) => {
  const document = await seed(page, [gilded])
  const view = await prepare(page, gilded.instanceId)
  await expect(metric(view.results.first(), '合計攻撃Enchant Level')).toHaveText('3')
  const original = await view.results.allTextContents()

  await view.budget.fill('6')
  await view.attestation.check()
  await view.submit.click()
  await expectPoints(view.rows, [0, 3])
  await expectSingleHit(view.row(0), 3, 3)
  await expectSingleHit(view.row(3), 3, 4)

  await view.budget.fill('7')
  await view.attestation.check()
  await view.submit.click()
  await expectPoints(view.rows, [0, 3, 7])
  await expectSingleHit(view.row(7), 3, 5)
  expect(await view.results.allTextContents()).toEqual(original)
  expect(await savedInventory(page)).toBe(document)

  await view.confirm(gilded.instanceId).uncheck()
  await expect(view.rows).toHaveCount(0)
  await view.search.click()
  await expect(view.results).toHaveCount(0)
  await expect(view.paid).toHaveCount(0)
  expect(await savedInventory(page)).toBe(document)
})
