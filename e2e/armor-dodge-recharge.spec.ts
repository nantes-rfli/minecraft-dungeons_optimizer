import { expect, test, type Locator, type Page } from '@playwright/test'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const armors = [
  ['Plate Armor', '0.375', '0.75'],
  ['Reinforced Mail', '1.125', '2.25'],
  ['Full Metal Armor', '7.25', '14.5'],
  ['Cauldron Armor', '0.0625', '0.125'],
  ['Stalwart Armor', '12.375', '24.75'],
] as const

async function openCalculator(page: Page) {
  await page.goto('/#/model/evidence/details')
  const calculator = page.getByRole('region', { name: '防具の回避リチャージ基準時間', exact: true })
  await expect(calculator).toBeVisible()
  return {
    calculator,
    armor: calculator.getByRole('combobox', { name: '対象の防具', exact: true }),
    modifier: calculator.getByRole('checkbox', { name: /単一チャネル・1スタックの適格な ID 19 だけ/ }),
    write: calculator.getByRole('checkbox', { name: /有効属性の取得に成功し、基準時間の更新が許可/ }),
    base: calculator.getByLabel('ID 19 適用前の基準回避秒数（秒）', { exact: true }),
    result: calculator.getByLabel('リチャージの基準時間（秒）', { exact: true }),
  }
}

async function expectSeconds(output: Locator, value: string) {
  await expect(output).toHaveText('Known · ' + value)
}

test('Five ID 19 armors return known base recharge seconds and preserve the pre-adjustment boundary', async ({ page }) => {
  const timing = await openCalculator(page)
  await expect(timing.armor.getByRole('option')).toHaveCount(5)
  await expect(timing.armor.getByRole('option', { name: "Hunter's Armor", exact: true })).toHaveCount(0)
  await expect(timing.calculator).toContainText(' Windows x64 版 1.17.0.0')
  await expect(timing.calculator).toContainText(/後段の時間補正に入る前.*実際に再回避できる時刻や使用頻度は未確認/)
  // The reviewed sole modifier doubles the supplied base. Each decimal here
  // is exactly representable in binary32 before and after multiplication.
  for (const [armor, base, seconds] of armors) {
    await timing.armor.selectOption({ label: armor })
    await timing.modifier.check()
    await timing.write.check()
    await timing.base.fill(base)
    await expectSeconds(timing.result, seconds)
  }
})

test('The owner modifier and accepted write are independent confirmations, and armor switching clears their state', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.armor.selectOption({ label: 'Plate Armor' })
  await expect(timing.modifier).not.toBeChecked()
  await expect(timing.write).not.toBeChecked()
  await timing.base.fill('0.375')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.modifier.check()
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.write.check()
  await expectSeconds(timing.result, '0.75')

  await timing.modifier.uncheck()
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.modifier.check()
  await timing.write.uncheck()
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.write.check()
  await expectSeconds(timing.result, '0.75')

  await timing.armor.selectOption({ label: 'Full Metal Armor' })
  await expect(timing.modifier).not.toBeChecked()
  await expect(timing.write).not.toBeChecked()
  await expect(timing.base).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.modifier.check()
  await timing.write.check()
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.base.fill('7.25')
  await expectSeconds(timing.result, '14.5')
})

test('Recharge input and output are positive normal binary32 seconds across boundary cases', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.armor.selectOption({ label: 'Reinforced Mail' })
  await timing.modifier.check()
  await timing.write.check()
  await timing.base.fill('0.1')
  await expectSeconds(timing.result, '0.200000003')
  await timing.base.fill('1.1754943508222875e-38')
  await expectSeconds(timing.result, '2.3509887e-38')
  await timing.base.fill('1.7014117331926443e38')
  await expectSeconds(timing.result, '3.40282347e+38')

  for (const value of ['0', '-0', '-0.125', '1.401298464324817e-45', '1e-46', '1e-600', '1.7014118346046923e38', '4e38', 'not-seconds']) {
    await timing.base.fill(value)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }
  await timing.base.fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
})

test('The recharge calculator preserves saved armor and the existing catalog evaluation range', async ({ page }) => {
  const inventory = {
    weapons: [],
    artifacts: [],
    armors: [{ instanceId: 'mercenary-preserved', armorId: 'mercenary-armor', powerLevel: 221, observedHealthBonus: 887, enchantmentSlots: [] }],
    catalogItems: [
      { instanceId: 'cauldron-preserved', category: 'armor', catalogId: 'cauldron-armor', powerLevel: 229 },
      { instanceId: 'plate-preserved', category: 'armor', catalogId: 'plate-armor', powerLevel: 234 },
    ],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openCalculator(page)
  const coverage = page.getByRole('table', { name: 'カテゴリ別の監査母集団とruntime対応' })
  const armorRow = coverage.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Armor', exact: true }) })
  const cells = armorRow.getByRole('cell')
  await expect(cells.nth(0)).toHaveText('73')
  await expect(cells.nth(1)).toHaveText('0')
  await expect(cells.nth(2)).toHaveText('13')
  await expect(cells.nth(3)).toHaveText('60')
  await timing.armor.selectOption({ label: 'Cauldron Armor' })
  await timing.modifier.check()
  await timing.write.check()
  await timing.base.fill('0.0625')
  await expectSeconds(timing.result, '0.125')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.reload()
  await expect(timing.modifier).not.toBeChecked()
  await expect(timing.write).not.toBeChecked()
  await expect(timing.base).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.goto('/#/data/armor')
  const armorSupportCases = [
    ['plate-armor', 'コレクション登録のみ'],
    ['cauldron-armor', 'コレクション登録のみ'],
    ['mercenary-armor', '一部条件で評価'],
  ] as const
  for (const [armorId, expected] of armorSupportCases) {
    const details = page.locator('[data-equipment-id="' + armorId + '"]')
    await details.locator(':scope > summary').click()
    await details.getByText('技術情報・出典', { exact: true }).click()
    await expect(details.locator('.technical-detail').getByText(expected, { exact: true })).toBeVisible()
  }
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})
