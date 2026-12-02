import { expect, test, type Locator, type Page } from '@playwright/test'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'

async function openGongSearch(page: Page) {
  await page.goto('/#/model/evidence/details')
  const calculator = page.getByRole('region', { name: 'Gong of Weakening の対象検索半径', exact: true })
  await expect(calculator).toBeVisible()
  return {
    calculator,
    confirmed: calculator.getByRole('checkbox', { name: /同じ所有者とワールドで対象検索に進む経路/ }),
    power: calculator.getByLabel('内部 ItemPower（16進8桁）', { exact: true }),
    result: calculator.getByLabel('対象検索に渡す半径（ゲーム内座標単位）', { exact: true }),
  }
}

async function expectKnown(output: Locator, value: string) {
  await expect(output).toHaveText('Known · ' + value)
}

test('Gong clamps below unity and truncates the search radius at exact binary32 boundaries', async ({ page }) => {
  const timing = await openGongSearch(page)
  await expect(timing.calculator).toContainText('Windows x64 版 1.17.0.0')
  await expect(timing.calculator).toContainText('小数部を切り捨てた半径')
  await expect(timing.calculator).toContainText(/実際に効果がかかる対象やダメージには、別途確認が必要/)
  await timing.confirmed.check()

  // Independent rounding of the documented radius arithmetic gives
  // 578.9999389648438 and 579 at the consecutive Power words 40828b6b/6c.
  // Power 7.25 gives 631.7567749023438, whose integer part is 631.
  const cases = [
    ['00000000', '500'],
    ['80000000', '500'],
    ['3f200000', '500'],
    ['3f800000', '500'],
    ['40828b6b', '578'],
    ['40828b6c', '579'],
    ['40e80000', '631'],
    ['42c80000', '835'],
  ] as const
  for (const [power, radius] of cases) {
    await timing.power.fill(power)
    await expectKnown(timing.result, radius)
  }
})

test('Gong search radius requires a confirmed search and valid internal ItemPower bits', async ({ page }) => {
  const timing = await openGongSearch(page)
  await expect(timing.confirmed).not.toBeChecked()
  await timing.power.fill('40e80000')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.confirmed.check()
  await expectKnown(timing.result, '631')
  await timing.power.fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)

  for (const invalid of ['42c80001', 'bf800000', '00000001', '80000001', '7f800000', '7fc00000', '251', '0x3f800000', 'not-bits']) {
    await timing.power.fill(invalid)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }
  await timing.power.fill('40e80000')
  await expectKnown(timing.result, '631')
  await timing.confirmed.uncheck()
  await expect(timing.result).toContainText(/\bUnknown\b/)
})

test('Gong search radius keeps duration, cooldown, catalog support, and saves independent', async ({ page }) => {
  const inventory = {
    weapons: [],
    artifacts: [{ instanceId: 'gong-test-mushroom', artifactId: 'death-cap-mushroom', powerLevel: 223 }],
    catalogItems: [{ instanceId: 'gong-in-catalog', category: 'artifact', catalogId: 'gong-of-weakening', powerLevel: 232 }],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openGongSearch(page)
  await timing.confirmed.check()
  await timing.power.fill('40e80000')
  await expectKnown(timing.result, '631')

  const reference = page.getByRole('region', { name: 'その他の Artifact の条件付き時間計算', exact: true })
  await reference.getByRole('combobox', { name: 'Artifact', exact: true }).selectOption({ label: 'Gong of Weakening' })
  const duration = reference.getByLabel('効果 spec への入力（秒）', { exact: true })
  const custom = reference.getByLabel('Custom duration（秒）', { exact: true })
  const cooldown = reference.getByLabel('通常 cooldown getter（秒）', { exact: true })
  for (const result of [duration, custom, cooldown]) await expect(result).toContainText(/\bUnknown\b/)
  await reference.getByRole('checkbox', { name: 'Windows 1.17.0.0 の既定経路を確認した', exact: true }).check()
  await reference.getByLabel('内部 ItemPower（16進8桁）', { exact: true }).fill('3f000000')
  await reference.getByLabel('有効 Status Duration', { exact: true }).fill('0.75')
  await reference.getByLabel('有効 cooldown multiplier', { exact: true }).fill('0.575')
  await reference.getByLabel('有効 cooldown override（秒）', { exact: true }).fill('0')
  await expectKnown(duration, '5')
  await expectKnown(custom, '3.75')
  await expectKnown(cooldown, '11.5')
  await expectKnown(timing.result, '631')

  const support = page.getByRole('region', { name: 'Artifacts — Runtime Support', exact: true })
  await expect(support).toContainText(/Catalog runtime 3\s*\/\s*45/)
  await expect(support.getByRole('listitem').filter({ hasText: 'Gong of Weakening' })).toHaveCount(0)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
  await page.reload()
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.power).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})
