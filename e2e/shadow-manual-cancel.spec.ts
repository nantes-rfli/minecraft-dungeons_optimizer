import { expect, test, type Locator, type Page } from '@playwright/test'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'

async function openManualCancel(page: Page) {
  await page.goto('/#/model/evidence/details')
  const calculator = page.getByRole('region', { name: 'Shadow Shifter の手動解除時の cooldown', exact: true })
  await expect(calculator).toBeVisible()
  return {
    calculator,
    confirmed: calculator.getByRole('checkbox', { name: /手動解除が受理され、解除処理後も有効な効果ハンドルとタイマー/ }),
    saved: calculator.getByLabel('初回発動時に保存された cooldown（秒）', { exact: true }),
    remaining: calculator.getByLabel('解除処理後に取り直したタイマー残時間（秒）', { exact: true }),
    multiplier: calculator.getByLabel('解除処理後の有効 cooldown multiplier', { exact: true }),
    override: calculator.getByLabel('解除処理後の有効 cooldown override（秒）', { exact: true }),
    result: calculator.getByLabel('同じ装備枠の cooldown provider に渡す秒数', { exact: true }),
  }
}

async function expectSeconds(output: Locator, seconds: string) {
  await expect(output).toHaveText('Known · ' + seconds)
}

test('Manual cancel compares remaining time to half of the saved cooldown at adjacent binary32 values', async ({ page }) => {
  const timing = await openManualCancel(page)
  await expect(timing.calculator).toContainText('Windows x64 版 1.17.0.0')
  await expect(timing.calculator).toContainText(/実際の再使用時刻、稼働率は計算対象外/)
  await timing.confirmed.check()
  await timing.saved.fill('11.5')
  await timing.multiplier.fill('1.25')
  await timing.override.fill('4.375')

  // Half the old 11.5 s is 5.75 s. Current cooldown is 4.375 s after
  // override. The two surrounding values are the immediate binary32 neighbors.
  for (const [remaining, seconds] of [
    ['5.749999523162842', '4.375'],
    ['5.75', '2.625'],
    ['5.750000476837158', '2.625'],
  ] as const) {
    await timing.remaining.fill(remaining)
    await expectSeconds(timing.result, seconds)
  }
})

test('The manual-cancel provider receives the recomputed cooldown with binary32 refund and override rules', async ({ page }) => {
  const timing = await openManualCancel(page)
  await timing.confirmed.check()
  await timing.saved.fill('13.5')
  await timing.remaining.fill('6.75')
  await timing.multiplier.fill('0.625')
  // Round 1 − float32(0.4) before multiplying the recomputed 3.125 s.
  await timing.override.fill('0')
  await expectSeconds(timing.result, '1.87500012')
  for (const override of ['-0', '-0.25', '3.125', '3.25']) {
    await timing.override.fill(override)
    await expectSeconds(timing.result, '1.87500012')
  }
  await timing.override.fill('1.25')
  await expectSeconds(timing.result, '0.75')
})

test('Missing and invalid input fail closed, and explicit signed zeros keep their meaning', async ({ page }) => {
  const timing = await openManualCancel(page)
  await timing.saved.fill('13.5')
  await timing.remaining.fill('6.75')
  await timing.multiplier.fill('0.625')
  await timing.override.fill('0')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.confirmed.check()
  await expectSeconds(timing.result, '1.87500012')

  for (const [control, value] of [
    [timing.saved, '13.5'], [timing.remaining, '6.75'], [timing.multiplier, '0.625'], [timing.override, '0'],
  ] as const) {
    await control.fill('')
    await expect(timing.result).toContainText(/\bUnknown\b/)
    await control.fill(value)
    await expectSeconds(timing.result, '1.87500012')
    await control.fill('1e-600')
    await expect(timing.result).toContainText(/\bUnsupported\b/)
    await control.fill(value)
  }
  for (const [control, invalid, restored] of [
    [timing.saved, '-1', '13.5'], [timing.remaining, '-1', '6.75'],
    [timing.multiplier, '-0.5', '0.625'], [timing.override, 'not-seconds', '0'],
    [timing.multiplier, '1e38', '0.625'],
  ] as const) {
    await control.fill(invalid)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
    await control.fill(restored)
  }
  await timing.multiplier.fill('0.75')
  await timing.remaining.fill('-0')
  await expectSeconds(timing.result, '3.75')
  await timing.saved.fill('-0')
  await expectSeconds(timing.result, '2.25')
  await timing.saved.fill('0')
  await timing.remaining.fill('0')
  await expectSeconds(timing.result, '2.25')
  await timing.override.fill('0.125')
  await timing.multiplier.fill('0')
  await expectSeconds(timing.result, '0')
  await timing.multiplier.fill('-0')
  await expectSeconds(timing.result, '-0')
  await timing.confirmed.uncheck()
  await expect(timing.result).toContainText(/\bUnknown\b/)
})

test('Manual cancel is independent from Shadow initial cooldown, catalog support, and saves', async ({ page }) => {
  const inventory = {
    weapons: [],
    artifacts: [{ instanceId: 'preserved-mushroom', artifactId: 'death-cap-mushroom', powerLevel: 220 }],
    catalogItems: [{ instanceId: 'preserved-shadow', category: 'artifact', catalogId: 'shadow-shifter', powerLevel: 238 }],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openManualCancel(page)
  await timing.confirmed.check()
  await timing.saved.fill('13.5')
  await timing.remaining.fill('6.75')
  await timing.multiplier.fill('0.625')
  await timing.override.fill('0')
  await expectSeconds(timing.result, '1.87500012')

  const timingReference = page.getByRole('region', { name: 'その他の Artifact の条件付き時間計算', exact: true })
  await timingReference.getByRole('combobox', { name: 'Artifact', exact: true }).selectOption({ label: 'Shadow Shifter' })
  const initial = timingReference.getByLabel('初回保存 cooldown 候補（秒）', { exact: true })
  await expect(initial).toContainText(/\bUnknown\b/)
  await timingReference.getByRole('checkbox', { name: 'Windows 1.17.0.0 の既定経路を確認した', exact: true }).check()
  await timingReference.getByLabel('有効 cooldown multiplier', { exact: true }).fill('0.75')
  await timingReference.getByLabel('有効 cooldown override（秒）', { exact: true }).fill('0')
  await expectSeconds(initial, '3.75')
  await expectSeconds(timing.result, '1.87500012')

  const support = page.getByRole('region', { name: 'Artifacts — Runtime Support', exact: true })
  await expect(support).toContainText(/Catalog runtime 3\s*\/\s*45/)
  await expect(support.getByRole('listitem').filter({ hasText: 'Shadow Shifter' })).toHaveCount(0)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.reload()
  await expect(timing.confirmed).not.toBeChecked()
  for (const input of [timing.saved, timing.remaining, timing.multiplier, timing.override]) await expect(input).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})
