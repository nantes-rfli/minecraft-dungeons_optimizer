import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

async function openTiming(page: Page) {
  const link = page.getByRole('link', { name: '用途別評価', exact: true })
  await link.click()
  await expect(page).toHaveURL(/#\/purpose$/)
  await expect(link).toHaveAttribute('aria-current', 'page')
  const timing = page.getByRole('region', { name: 'Boots of Swiftness の名目時間', exact: true })
  await expect(timing).toBeVisible()
  return {
    timing,
    confirm: timing.getByRole('checkbox', { name: /既定経路を使う同じ Boots 個体/ }),
    power: timing.getByLabel('内部 ItemPower（16進8桁）', { exact: true }),
    durationMagnitude: timing.getByLabel('有効 Positive Status Duration', { exact: true }),
    minimum: timing.getByLabel('必要な名目時間の下限（秒）', { exact: true }),
    cooldownMultiplier: timing.getByLabel('有効 cooldown multiplier', { exact: true }),
    override: timing.getByLabel('有効 cooldown override（秒）', { exact: true }),
    maximum: timing.getByLabel('通常 getter の上限（秒）', { exact: true }),
    duration: timing.getByLabel('Custom duration の名目時間', { exact: true }),
    cooldown: timing.getByLabel('通常 cooldown getter の名目時間', { exact: true }),
    summary: timing.getByText(/^指定した(?:2件の時間要件を充足します。|時間要件に未達があります。)$/),
  }
}

type TimingView = Awaited<ReturnType<typeof openTiming>>

async function supplyAttributes(view: TimingView) {
  await view.power.fill('3fd40000')
  await view.durationMagnitude.fill('1.03125')
  await view.cooldownMultiplier.fill('2.75')
  await view.override.fill('3.875')
}

async function readUnspecifiedSeconds(output: Locator) {
  await expect(output).toHaveText(/^\d+(?:\.\d+)?秒 · 要求未指定$/)
  return Number((await output.innerText()).split('秒')[0])
}

test('the two nominal requirements include equality and keep exact threshold comparisons', async ({ page }) => {
  await page.goto('/#/inventory')
  const view = await openTiming(page)
  await expect(view.timing).toContainText('Windows x64 版 1.17.0.0')
  await expect(view.timing).toContainText('効果の実際の終了時刻、再使用、移動距離と稼働率は未評価')
  await supplyAttributes(view)
  await view.confirm.check()
  await view.override.fill('0')
  const unmodifiedGetter = await readUnspecifiedSeconds(view.cooldown)
  expect(unmodifiedGetter).toBeGreaterThan(3.875)
  await view.override.fill('3.875')
  await expect(view.cooldown).toHaveText('3.875秒 · 要求未指定')
  // Use the reported terminal as the exact boundary for this independent product comparison.
  const duration = await readUnspecifiedSeconds(view.duration)
  expect(duration).toBeGreaterThan(0)
  await expect(view.summary).toHaveCount(0)

  await view.minimum.fill(String(duration))
  await view.maximum.fill('3.875')
  await expect(view.duration).toHaveText(duration + '秒 · 充足')
  await expect(view.cooldown).toHaveText('3.875秒 · 充足')
  await expect(view.summary).toHaveText('指定した2件の時間要件を充足します。')

  await view.minimum.fill(String(duration + 0.00000001))
  await expect(view.duration).toHaveText(duration + '秒 · 未達')
  await expect(view.cooldown).toHaveText('3.875秒 · 充足')
  await expect(view.summary).toHaveText('指定した時間要件に未達があります。')

  await view.minimum.fill(String(duration - 0.00000001))
  await view.maximum.fill('3.87499999')
  await expect(view.duration).toHaveText(duration + '秒 · 充足')
  await expect(view.cooldown).toHaveText('3.875秒 · 未達')
  await expect(view.summary).toHaveText('指定した時間要件に未達があります。')
})

test('route confirmation, explicit zero and unset requirements have distinct outcomes', async ({ page }) => {
  await page.goto('/#/inventory')
  const view = await openTiming(page)
  await supplyAttributes(view)
  await view.cooldownMultiplier.fill('0')
  await view.override.fill('')
  await view.minimum.fill('0')
  await view.maximum.fill('0')
  await expect(view.confirm).not.toBeChecked()
  await expect(view.duration).toHaveText(/^未評価/)
  await expect(view.cooldown).toHaveText(/^未評価/)

  await view.confirm.check()
  await expect(view.duration).toHaveText(/秒 · 充足$/)
  await expect(view.cooldown).toHaveText(/^未評価/)
  await expect(view.summary).toHaveCount(0)
  await view.override.fill('0')
  await expect(view.cooldown).toHaveText('0秒 · 充足')
  await expect(view.summary).toHaveText('指定した2件の時間要件を充足します。')

  await view.maximum.fill('')
  await expect(view.cooldown).toHaveText('0秒 · 要求未指定')
  await expect(view.summary).toHaveCount(0)
  await view.confirm.uncheck()
  await expect(view.duration).toHaveText(/^未評価/)
  await expect(view.cooldown).toHaveText(/^未評価/)
})

test('an unknown or unsupported duration or getter does not suppress the other terminal', async ({ page }) => {
  await page.goto('/#/inventory')
  const view = await openTiming(page)
  await supplyAttributes(view)
  await view.confirm.check()
  await view.minimum.fill('0')
  await view.maximum.fill('6.125')
  await expect(view.summary).toHaveText('指定した2件の時間要件を充足します。')

  await view.power.fill('panel-power-251')
  await expect(view.duration).toHaveText('対応範囲外')
  await expect(view.cooldown).toHaveText('3.875秒 · 充足')
  await expect(view.summary).toHaveCount(0)
  await view.power.fill('')
  await expect(view.duration).toHaveText(/^未評価/)
  await expect(view.cooldown).toHaveText('3.875秒 · 充足')

  await view.power.fill('3fd40000')
  await view.cooldownMultiplier.fill('-0.625')
  await expect(view.cooldown).toHaveText('対応範囲外')
  await expect(view.duration).toHaveText(/秒 · 充足$/)
  await view.cooldownMultiplier.fill('')
  await expect(view.cooldown).toHaveText(/^未評価/)
  await expect(view.duration).toHaveText(/秒 · 充足$/)

  await view.cooldownMultiplier.fill('2.75')
  await view.minimum.fill('-0.03125')
  await expect(view.duration).toHaveText('対応範囲外')
  await expect(view.cooldown).toHaveText('3.875秒 · 充足')
  await view.minimum.fill('0')
  await view.maximum.fill('1e309')
  await expect(view.cooldown).toHaveText('対応範囲外')
  await expect(view.duration).toHaveText(/秒 · 充足$/)
  await expect(view.summary).toHaveCount(0)
})

for (const withdrawn of ['customDuration', 'cooldownGetter'] as const) {
  test('withdrawing the ' + withdrawn + ' purpose grant leaves the other grant and both reference metrics', async ({ page }) => {
    const manifest = JSON.parse(await readFile(new URL('../research/runtime/boots-purpose-support.json', import.meta.url), 'utf8'))
    const grants = manifest.grants.filter((grant: { output: string }) => grant.output !== withdrawn)
    // Substitute the purpose import for this browser context. Legacy Evidence uses a separate manifest.
    await page.route(/\/boots-purpose-support\.json(?:\?.*)?$/, (route) => route.fulfill({
      contentType: 'application/javascript',
      body: 'export default ' + JSON.stringify({ ...manifest, grants }),
    }))
    await page.goto('/#/inventory')
    const view = await openTiming(page)
    await supplyAttributes(view)
    await view.confirm.check()
    await view.minimum.fill('0')
    await view.maximum.fill('4.625')
    const [unavailable, available] = withdrawn === 'customDuration'
      ? [view.duration, view.cooldown] : [view.cooldown, view.duration]
    await expect(unavailable).toHaveText('用途の採用記録を確認できません')
    await expect(available).toHaveText(/^\d+(?:\.\d+)?秒 · 充足$/)
    await expect(view.summary).toHaveCount(0)

    await page.goto('/#/model/evidence/details')
    const reference = page.getByRole('region', { name: 'Boots of Swiftness の条件付き時間計算', exact: true })
    await reference.getByRole('checkbox', { name: 'Windows 1.17.0.0 の既定経路を確認した' }).check()
    await reference.getByLabel('内部 ItemPower（16進8桁）', { exact: true }).fill('3fd40000')
    await reference.getByLabel('有効 Positive Status Duration', { exact: true }).fill('1.03125')
    await reference.getByLabel('有効 cooldown multiplier', { exact: true }).fill('2.75')
    await reference.getByLabel('有効 cooldown override（秒）', { exact: true }).fill('3.875')
    await expect(reference.getByLabel('Custom duration（秒）', { exact: true })).toHaveText(/^Known · \d+(?:\.\d+)?$/)
    await expect(reference.getByLabel('Cooldown getter（秒）', { exact: true })).toHaveText('Known · 3.875')
  })
}

test('Boots timing is temporary and leaves an owned pair in the catalog and out of existing scores', async ({ page }) => {
  const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
  const inventory = {
    weapons: [{ instanceId: 'timing-legacy-axe', weaponId: 'double-axe', powerLevel: 245,
      observedDamagePerHit: 127, enchantmentSlots: [{ candidates: ['critical-hit'] }] }],
    artifacts: [{ instanceId: 'timing-legacy-amulet', artifactId: 'iron-hide-amulet', powerLevel: 243 }],
    catalogItems: [{ instanceId: 'timing-legacy-boots', category: 'artifact', catalogId: 'boots-of-swiftness', powerLevel: 242 }],
  }
  await page.addInitScript(({ inventoryKey, inventory }) => {
    if (!localStorage.getItem(inventoryKey)) localStorage.setItem(inventoryKey, JSON.stringify({ version: 6, inventory }))
  }, { inventoryKey, inventory })
  await page.goto('/#/optimize')
  const result = page.getByRole('article', { name: 'この装備セットを使う' })
  const optimize = page.getByRole('button', { name: '最適化する', exact: true })
  const completed = page.getByRole('status').filter({ hasText: '探索完了' })
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  await optimize.click()
  await expect(completed).toBeVisible()
  const artifact = result.getByRole('region', { name: 'Artifact', exact: true })
  await expect(artifact).toContainText('Iron Hide Amulet')
  await expect(artifact).not.toContainText('Boots of Swiftness')
  const before = await result.innerText()
  const storageBefore = await page.evaluate(() => ({ ...localStorage }))

  const view = await openTiming(page)
  await supplyAttributes(view)
  await view.confirm.check()
  await view.minimum.fill('0')
  await view.maximum.fill('4.625')
  await expect(view.summary).toHaveText('指定した2件の時間要件を充足します。')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storageBefore)

  await page.reload()
  await expect(view.confirm).not.toBeChecked()
  for (const input of [view.power, view.durationMagnitude, view.minimum, view.cooldownMultiplier, view.override, view.maximum]) {
    await expect(input).toHaveValue('')
  }
  await page.getByRole('link', { name: '最適化', exact: true }).click()
  await optimize.click()
  await expect(completed).toBeVisible()
  await expect(result).toHaveText(before, { useInnerText: true })
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storageBefore)
})
