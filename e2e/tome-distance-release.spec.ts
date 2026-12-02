import { expect, test, type Locator, type Page } from '@playwright/test'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const ownerX = '-732.25'
const ownerY = '174.5'
const targetX = '-204.25'
const targetY = '-1229.5'

async function openCalculator(page: Page) {
  await page.goto('/#/model/evidence/details')
  const calculator = page.getByRole('region', { name: 'Enchanter’s Tome の保持対象と距離による解除', exact: true })
  await expect(calculator).toBeVisible()
  return {
    calculator,
    confirmed: calculator.getByRole('checkbox', { name: /権限側の巡回で、有効な保持対象が同じワールドに1体/ }),
    ownerX: calculator.getByLabel('所有者の X', { exact: true }),
    ownerY: calculator.getByLabel('所有者の Y', { exact: true }),
    targetX: calculator.getByLabel('保持対象の X', { exact: true }),
    targetY: calculator.getByLabel('保持対象の Y', { exact: true }),
    result: calculator.getByLabel('距離による解除要求', { exact: true }),
  }
}

type Calculator = Awaited<ReturnType<typeof openCalculator>>

function coordinateFixture(timing: Calculator) {
  return [
    [timing.ownerX, ownerX], [timing.ownerY, ownerY],
    [timing.targetX, targetX], [timing.targetY, targetY],
  ] as const
}

async function fillCoordinates(timing: Calculator) {
  for (const [coordinate, value] of coordinateFixture(timing)) await coordinate.fill(value)
}

async function expectRelease(output: Locator, requested: boolean) {
  await expect(output).toHaveText(requested ? 'Known · 距離による解除を要求' : 'Known · 距離による解除要求なし')
}

test('Tome distance release uses a strict horizontal 1500 boundary and both owner and target coordinates', async ({ page }) => {
  const timing = await openCalculator(page)
  await expect(timing.calculator).toContainText('Windows x64 版 1.17.0.0')
  await expect(timing.calculator.getByRole('textbox')).toHaveCount(4)
  await expect(timing.calculator).toContainText(/高さは判定に使いません/)
  await expect(timing.calculator).toContainText(/効果が実際に消える時刻や、新しい対象の取得には別途確認/)
  await timing.confirmed.check()
  await fillCoordinates(timing)

  // The signed differences (+528, -1404) have squared length 2,250,000.
  // Moving target X one unit inward or outward gives 2,248,945 or 2,251,057.
  await expectRelease(timing.result, false)
  await timing.targetX.fill('-205.25')
  await expectRelease(timing.result, false)
  await timing.targetX.fill('-203.25')
  await expectRelease(timing.result, true)
  await timing.targetX.fill(targetX)

  await timing.ownerX.fill('-731.25')
  await timing.targetY.fill('-1230.5')
  await expectRelease(timing.result, true)
  await timing.targetY.fill(targetY)
  await expectRelease(timing.result, false)
  await timing.ownerX.fill(ownerX)
  await timing.ownerY.fill('175.5')
  await expectRelease(timing.result, true)
  await timing.ownerY.fill(ownerY)
  await expectRelease(timing.result, false)
})

test('Tome requires the confirmed sweep and four valid coordinates, and treats signed zero as a known location', async ({ page }) => {
  const timing = await openCalculator(page)
  await fillCoordinates(timing)
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.confirmed.check()
  await expectRelease(timing.result, false)

  for (const [coordinate, value] of coordinateFixture(timing)) {
    await coordinate.fill('')
    await expect(timing.result).toContainText(/\bUnknown\b/)
    await coordinate.fill(value)
    await expectRelease(timing.result, false)
    await coordinate.fill('not-a-coordinate')
    await expect(timing.result).toContainText(/\bUnsupported\b/)
    await coordinate.fill(value)
  }
  for (const invalid of ['4e38', '1e-600', '-1e-600']) {
    await timing.ownerX.fill(invalid)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }

  await timing.ownerX.fill('0')
  await timing.ownerY.fill('-0')
  await timing.targetX.fill('-0')
  await timing.targetY.fill('0')
  await expectRelease(timing.result, false)
  await timing.confirmed.uncheck()
  await expect(timing.result).toContainText(/\bUnknown\b/)
})

test('Tome distance release preserves maintenance timing, Artifact coverage, and saved inventory', async ({ page }) => {
  const inventory = {
    weapons: [],
    artifacts: [{ instanceId: 'tome-test-mushroom', artifactId: 'death-cap-mushroom', powerLevel: 219 }],
    catalogItems: [{ instanceId: 'tome-in-catalog', category: 'artifact', catalogId: 'enchanters-tome', powerLevel: 230 }],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openCalculator(page)
  await timing.confirmed.check()
  await fillCoordinates(timing)
  await timing.targetX.fill('-203.25')
  await expectRelease(timing.result, true)

  const reference = page.getByRole('region', { name: 'その他の Artifact の条件付き時間計算', exact: true })
  await reference.getByRole('combobox', { name: 'Artifact', exact: true }).selectOption({ label: "Enchanter's Tome" })
  const duration = reference.getByLabel('対象維持タイマー入力（秒）', { exact: true })
  await expect(duration).toContainText(/\bUnknown\b/)
  await reference.getByRole('checkbox', { name: 'Windows 1.17.0.0 の既定経路を確認した', exact: true }).check()
  await reference.getByLabel('内部 ItemPower（16進8桁）', { exact: true }).fill('3f200000')
  await expect(duration).toHaveText('Known · 8')
  await expectRelease(timing.result, true)

  const support = page.getByRole('region', { name: 'Artifacts — Runtime Support', exact: true })
  await expect(support).toContainText(/Catalog runtime 3\s*\/\s*45/)
  await expect(support.getByRole('listitem').filter({ hasText: /Enchanter.*Tome/ })).toHaveCount(0)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
  await page.reload()
  await expect(timing.confirmed).not.toBeChecked()
  for (const [coordinate] of coordinateFixture(timing)) await expect(coordinate).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})
