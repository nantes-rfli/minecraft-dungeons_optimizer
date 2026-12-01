import { expect, test, type Locator, type Page } from '@playwright/test'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const itemPowerOne = '3f800000'
const itemPowerFive = '40a00000'
const itemPowerTenPointNine = '412e6666'
// Exact binary32 8734.328125 is halfway at nine digits. JS display rounds up.
const archerHpDisplay = '8734.32813'
const cases = [
  ['Mercenary Armor', '641.25', itemPowerFive, '2585.32153'],
  ["Hunter's Armor", '277.5', itemPowerOne, '277.5'],
  ["Guard's Armor", '0.6875', itemPowerOne, '0.6875'],
  ["Archer's Armor", '211.125', itemPowerTenPointNine, archerHpDisplay],
  ['Plate Armor', '37.5', itemPowerFive, '151.1884'],
  ['Reinforced Mail', '459.25', itemPowerOne, '459.25'],
  ['Full Metal Armor', '1.875', itemPowerTenPointNine, '77.569519'],
  ['Cauldron Armor', '883.75', itemPowerOne, '883.75'],
  ['Stalwart Armor', '0.3125', itemPowerFive, '1.25990331'],
] as const

async function openCalculator(page: Page) {
  await page.goto('/#/model/evidence/details')
  const calculator = page.getByRole('region', { name: '防具の条件付き最大 HP', exact: true })
  await expect(calculator).toBeVisible()
  return {
    calculator,
    armor: calculator.getByRole('combobox', { name: '対象の防具', exact: true }),
    confirmations: [
      calculator.getByRole('checkbox', { name: /SDK 22621 の参照 CRT、SSE2、MXCSR/ }),
      calculator.getByRole('checkbox', { name: /MaxHealth Power 効果が単一チャネル・1スタック/ }),
      calculator.getByRole('checkbox', { name: /同じ所有者の HealthAttributeSet に MaxHealth を書き込む/ }),
    ],
    power: calculator.getByLabel('内部 ItemPower（16進8桁）', { exact: true }),
    base: calculator.getByLabel('防具効果の反映前に読む基準 HP', { exact: true }),
    result: calculator.getByLabel('書き込まれる MaxHealth', { exact: true }),
  }
}

type Calculator = Awaited<ReturnType<typeof openCalculator>>

async function confirmScope(timing: Calculator) {
  for (const confirmation of timing.confirmations) await confirmation.check()
}

async function expectHp(output: Locator, hp: string) {
  await expect(output).toHaveText('Known · ' + hp)
}

test('Nine supported armors calculate the conditional MaxHealth write at explicit reference power words', async ({ page }) => {
  const timing = await openCalculator(page)
  await expect(timing.armor.getByRole('option')).toHaveCount(9)
  await expect(timing.armor.getByRole('option', { name: 'Battle Robe', exact: true })).toHaveCount(0)
  await expect(timing.calculator).toContainText('Windows x64 版 1.17.0.0')
  await expect(timing.calculator).toContainText('268種類のビット列')
  await expect(timing.calculator).toContainText(/実ゲームの CRT、実際の表示 HP、被弾時の HP は未確認/)

  // The old SDK CRT replay supplies only the powf words 40a15a26 and
  // 425b4f11. Expected HP was independently rounded through the documented
  // Health suffix, single-stack operation, and channel evaluation.
  for (const [armor, base, power, hp] of cases) {
    await timing.armor.selectOption({ label: armor })
    await confirmScope(timing)
    await timing.power.fill(power)
    await timing.base.fill(base)
    await expectHp(timing.result, hp)
  }
})

test('All three confirmations and both explicit inputs are required, and a different armor clears them', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.armor.selectOption({ label: 'Mercenary Armor' })
  await timing.power.fill(itemPowerFive)
  await timing.base.fill('641.25')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await confirmScope(timing)
  await expectHp(timing.result, '2585.32153')
  for (const confirmation of timing.confirmations) {
    await confirmation.uncheck()
    await expect(timing.result).toContainText(/\bUnknown\b/)
    await confirmation.check()
    await expectHp(timing.result, '2585.32153')
  }
  await timing.base.fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.base.fill('641.25')
  await timing.power.fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.power.fill(itemPowerFive)
  await expectHp(timing.result, '2585.32153')

  await timing.armor.selectOption({ label: "Archer's Armor" })
  for (const confirmation of timing.confirmations) await expect(confirmation).not.toBeChecked()
  await expect(timing.power).toHaveValue('')
  await expect(timing.base).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await confirmScope(timing)
  await timing.power.fill(itemPowerTenPointNine)
  await timing.base.fill('211.125')
  await expectHp(timing.result, archerHpDisplay)
})

test('Exact Power membership and positive normal binary32 bounds fail closed', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.armor.selectOption({ label: 'Stalwart Armor' })
  await confirmScope(timing)
  await timing.base.fill('12.5')
  for (const power of ['3f80000b', '42200001', '7fc00000', '251']) {
    await timing.power.fill(power)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }
  await timing.power.fill(itemPowerOne)
  await timing.base.fill('1.1754943508222875e-38')
  await expectHp(timing.result, '1.17549435e-38')
  await timing.base.fill('3.4028234663852886e38')
  await expectHp(timing.result, '3.40282347e+38')
  await timing.power.fill(itemPowerFive)
  await expect(timing.result).toContainText(/\bUnsupported\b/)

  await timing.power.fill(itemPowerOne)
  for (const base of ['0', '-0', '-1', '1.401298464324817e-45', '1e-46', '1e-600', '4e38', 'unknown']) {
    await timing.base.fill(base)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }
  await timing.base.fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
})

test('Conditional MaxHealth leaves the existing observed HP, inventory, and Armor coverage intact', async ({ page }) => {
  const inventory = {
    weapons: [],
    artifacts: [],
    armors: [{ instanceId: 'hp-observed', armorId: 'mercenary-armor', powerLevel: 222, observedHealthBonus: 1049, enchantmentSlots: [] }],
    catalogItems: [{ instanceId: 'hp-hunter', category: 'armor', catalogId: 'hunter-s-armor', powerLevel: 231 }],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openCalculator(page)
  const coverage = page.getByRole('table', { name: 'カテゴリ別の監査母集団とruntime対応' })
  const armor = coverage.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Armor', exact: true }) })
  const cells = armor.getByRole('cell')
  await expect(cells.nth(0)).toHaveText('73')
  await expect(cells.nth(1)).toHaveText('0')
  await expect(cells.nth(2)).toHaveText('13')
  await expect(cells.nth(3)).toHaveText('60')
  await timing.armor.selectOption({ label: 'Mercenary Armor' })
  await confirmScope(timing)
  await timing.power.fill(itemPowerFive)
  await timing.base.fill('641.25')
  await expectHp(timing.result, '2585.32153')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.reload()
  await expect(timing.power).toHaveValue('')
  await expect(timing.base).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.goto('/#/inventory')
  await page.getByRole('button', { name: 'リスト', exact: true }).click()
  const editor = page.locator('details[data-instance-id="hp-observed"]')
  await editor.locator(':scope > summary').click()
  await expect(editor.getByRole('spinbutton', { name: 'hp-observedの追加HP', exact: true })).toHaveValue('1049')

  await page.goto('/#/data/armor')
  const hunter = page.locator('[data-equipment-id="hunter-s-armor"]')
  await hunter.locator(':scope > summary').click()
  await hunter.getByText('技術情報・出典', { exact: true }).click()
  await expect(hunter.locator('.technical-detail').getByText('コレクション登録のみ', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})
