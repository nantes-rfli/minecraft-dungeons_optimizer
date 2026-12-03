import { expect, test, type Locator, type Page } from '@playwright/test'

const calculatorUrl = '/#/model/evidence/details'
const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const hunter = "Hunter's Armor"
const guard = "Guard's Armor"

async function openCalculator(page: Page) {
  await page.goto(calculatorUrl)
  const calculator = page.getByRole('region', { name: '通常矢の拾得ボーナス計算', exact: true })
  await expect(calculator).toBeVisible()
  return {
    armor: calculator.getByRole('combobox', { name: '防具', exact: true }),
    confirmed: calculator.getByRole('checkbox', { name: '上記の既定経路と受理を確認した', exact: true }),
    count: calculator.getByLabel('元束反映後・ボーナス前の通常矢数（本）', { exact: true }),
    result: calculator.getByLabel('ボーナス反映後の通常矢数（本）', { exact: true }),
  }
}

async function expectKnownArrows(output: Locator, arrows: number) {
  const value = String(arrows).replace(/(?<=\d)(?=(?:\d{3})+$)/g, '[,\\u00a0\\u202f ]?')
  await expect(output).toHaveText(new RegExp('^Known\\s*[·:：]?\\s*' + value + '(?:\\s*本)?$', 'i'))
}

test('Arrow bonus requires confirmed acceptance and distinguishes empty input from zero', async ({ page }) => {
  const timing = await openCalculator(page)
  await expect(timing.armor.getByRole('option', { name: hunter, exact: true })).toHaveCount(1)
  await expect(timing.armor.getByRole('option', { name: guard, exact: true })).toHaveCount(1)
  await timing.armor.selectOption({ label: hunter })
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.result).toContainText(/\bUnknown\b/i)

  await timing.confirmed.check()
  await expect(timing.result).toContainText(/\bUnknown\b/i)
  await timing.count.fill('137')
  await expectKnownArrows(timing.result, 147)
  await timing.count.fill('0')
  await expectKnownArrows(timing.result, 10)
  await timing.confirmed.uncheck()
  await expect(timing.result).toContainText(/\bUnknown\b/i)
})

test('Arrow bonus preserves exact signed 32-bit boundaries and rejects unsupported inputs for both armors', async ({ page }) => {
  const timing = await openCalculator(page)
  for (const armor of [hunter, guard]) {
    await timing.armor.selectOption({ label: armor })
    await timing.confirmed.check()
    await timing.count.fill('2147483636')
    await expectKnownArrows(timing.result, 2147483646)
    await timing.count.fill('2147483637')
    await expectKnownArrows(timing.result, 2147483647)
    for (const unsupported of ['2147483638', '2147483647', '-1', '1.25', 'unknown']) {
      await timing.count.fill(unsupported)
      await expect(timing.result).toContainText(/\bUnsupported\b/i)
    }
    await timing.count.fill('')
    await expect(timing.result).toContainText(/\bUnknown\b/i)
  }
})

test('Switching armor clears the previous arrow count and acceptance confirmation', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.armor.selectOption({ label: hunter })
  await timing.confirmed.check()
  await timing.count.fill('137')
  await expectKnownArrows(timing.result, 147)

  await timing.armor.selectOption({ label: guard })
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.count).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/i)

  await timing.confirmed.check()
  await timing.count.fill('42')
  await expectKnownArrows(timing.result, 52)
  await timing.armor.selectOption({ label: hunter })
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.count).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/i)
})

test('Arrow bonus preserves the saved Ranged observation and Armor equipment registration', async ({ page }) => {
  const inventory = {
    weapons: [{ instanceId: 'melee-preserved', weaponId: 'double-axe', powerLevel: 241, enchantmentSlots: [{ candidates: ['critical-hit'] }] }],
    artifacts: [],
    rangedWeapons: [{
      instanceId: 'arrow-observation',
      weaponId: 'bow',
      powerLevel: 233,
      enchantmentSlots: [],
      observation: {
        gameVersion: '1.17.0.0', mode: 'uncharged', projectileDamage: 116, shotCycleSeconds: 1.75,
        availableAmmo: 47, arrowsConsumedPerShot: 1, sourceNote: 'Synthetic software regression fixture',
      },
    }],
    catalogItems: [
      { instanceId: 'hunter-preserved', category: 'armor', catalogId: 'hunter-s-armor', powerLevel: 226 },
      { instanceId: 'guard-preserved', category: 'armor', catalogId: 'guard-s-armor', powerLevel: 227 },
    ],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 5, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openCalculator(page)
  const coverage = page.getByRole('table', { name: 'カテゴリ別の監査母集団とruntime対応' })
  const armorRow = coverage.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Armor', exact: true }) })
  const coverageCells = armorRow.getByRole('cell')
  await expect(coverageCells.nth(0)).toHaveText('73')
  await expect(coverageCells.nth(1)).toHaveText('0')
  await expect(coverageCells.nth(2)).toHaveText('13')
  await expect(coverageCells.nth(3)).toHaveText('60')

  await timing.armor.selectOption({ label: guard })
  await timing.confirmed.check()
  await timing.count.fill('42')
  await expectKnownArrows(timing.result, 52)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
  await page.reload()
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.count).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/i)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.goto('/#/inventory')
  await page.getByRole('button', { name: 'リスト', exact: true }).click()
  const bow = page.locator('details[data-instance-id="arrow-observation"]')
  await bow.locator(':scope > summary').click()
  await bow.getByText('最適化に使う詳しい数値を入力する', { exact: true }).click()
  await expect(bow.getByText('通常矢数（条件が未指定の場合に使用）', { exact: true })).toBeVisible()
  await expect(bow.getByRole('spinbutton', { name: 'arrow-observation ammo', exact: true })).toHaveValue('47')

  await page.goto('/#/data/armor')
  for (const armorId of ['hunter-s-armor', 'guard-s-armor']) {
    const details = page.locator('[data-equipment-id="' + armorId + '"]')
    await details.locator(':scope > summary').click()
    await details.getByText('技術情報・出典', { exact: true }).click()
    await expect(details.locator('.technical-detail').getByText('コレクション登録のみ', { exact: true })).toBeVisible()
  }
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})

test('Archer applies the same single pickup bonus and stays collection-only', async ({ page }) => {
  const inventory = {
    weapons: [],
    artifacts: [],
    catalogItems: [{ instanceId: 'archer-preserved', category: 'armor', catalogId: 'archer-s-armor', powerLevel: 232 }],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate((key) => localStorage.getItem(key), inventoryKey)

  const timing = await openCalculator(page)
  await timing.armor.selectOption({ label: "Archer's Armor" })
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.result).toContainText(/\bUnknown\b/i)
  await timing.confirmed.check()
  await timing.count.fill('91')
  await expectKnownArrows(timing.result, 101)

  await page.goto('/#/data/armor')
  const details = page.locator('[data-equipment-id="archer-s-armor"]')
  await details.locator(':scope > summary').click()
  await details.getByText('技術情報・出典', { exact: true }).click()
  await expect(details.locator('.technical-detail').getByText('コレクション登録のみ', { exact: true })).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), inventoryKey)).toBe(stored)
})
