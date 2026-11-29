import { expect, test, type Locator, type Page } from '@playwright/test'

const methodologyUrl = '/#/model/evidence/details'
const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'

async function openTimingCalculator(page: Page) {
  await page.goto(methodologyUrl)
  const support = page.getByRole('region', { name: 'Artifacts — Runtime Support', exact: true })
  const calculator = support.getByRole('region', { name: 'Boots of Swiftness の条件付き時間計算', exact: true })
  await expect(calculator).toBeVisible()
  return {
    support,
    calculator,
    confirmed: calculator.getByRole('checkbox', { name: 'Windows 1.17.0.0 の既定経路を確認した', exact: true }),
    power: calculator.getByLabel('内部 ItemPower（16進8桁）', { exact: true }),
    statusDuration: calculator.getByLabel('有効 Positive Status Duration', { exact: true }),
    multiplier: calculator.getByLabel('有効 cooldown multiplier', { exact: true }),
    override: calculator.getByLabel('有効 cooldown override（秒）', { exact: true }),
    durationResult: calculator.getByLabel('Custom duration（秒）', { exact: true }),
    cooldownResult: calculator.getByLabel('Cooldown getter（秒）', { exact: true }),
  }
}

async function expectSeconds(output: Locator, seconds: '0' | '2.5' | '3' | '3.75') {
  const value = seconds.replace('.', '\\.')
  await expect(output).toBeVisible()
  await expect(output).toContainText(/\bKnown\b/i)
  await expect(output).toContainText(new RegExp('(?:^|[^\\d.])' + value + '(?:\\.0+)?\\s*(?:秒|s\\b|$)', 'i'))
}

test('Boots reports independently scoped seconds and honors the explicit cooldown override and zero', async ({ page }) => {
  const timing = await openTimingCalculator(page)
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.durationResult).toContainText(/\bUnknown\b/i)
  await expect(timing.cooldownResult).toContainText(/\bUnknown\b/i)

  // These fixtures exercise the product contract with exact values. Below the
  // Power clamp, twice the 1.5 s base is 3 s. Three quarters of 5 s is 3.75 s.
  await timing.confirmed.check()
  await expect(timing.durationResult).toContainText(/\bUnknown\b/i)
  await expect(timing.cooldownResult).toContainText(/\bUnknown\b/i)
  await timing.power.fill('3f000000')
  await timing.statusDuration.fill('2')
  await timing.multiplier.fill('0.75')
  await expectSeconds(timing.durationResult, '3')
  await expect(timing.cooldownResult).toContainText(/\bUnknown\b/i)

  await timing.override.fill('2.5')
  await expectSeconds(timing.cooldownResult, '2.5')
  await timing.override.fill('3.75')
  await expectSeconds(timing.cooldownResult, '3.75')
  await timing.override.fill('4')
  await expectSeconds(timing.cooldownResult, '3.75')
  await timing.multiplier.fill('0')
  await timing.override.fill('0')
  await expectSeconds(timing.cooldownResult, '0')
  await expectSeconds(timing.durationResult, '3')

  await timing.confirmed.uncheck()
  await expect(timing.durationResult).toContainText(/\bUnknown\b/i)
  await expect(timing.cooldownResult).toContainText(/\bUnknown\b/i)
  await expect(timing.calculator).toContainText(/再使用/)
})

test('Boots rejects malformed and out-of-scope inputs without suppressing the other result', async ({ page }) => {
  const timing = await openTimingCalculator(page)
  await timing.confirmed.check()
  await timing.power.fill('251')
  await timing.statusDuration.fill('2')
  await timing.multiplier.fill('0.75')
  await timing.override.fill('0')
  await expect(timing.durationResult).toContainText(/\bUnsupported\b/i)
  await expectSeconds(timing.cooldownResult, '3.75')

  await timing.power.fill('42ca0000')
  await expect(timing.durationResult).toContainText(/\bUnsupported\b/i)
  await timing.power.fill('3f000000')
  await timing.statusDuration.fill('0')
  await expect(timing.durationResult).toContainText(/\bUnsupported\b/i)
  await timing.statusDuration.fill('2')
  await timing.multiplier.fill('-0.25')
  await expect(timing.cooldownResult).toContainText(/\bUnsupported\b/i)
  await expectSeconds(timing.durationResult, '3')

  await timing.multiplier.fill('0.75')
  await timing.override.fill('')
  await expect(timing.cooldownResult).toContainText(/\bUnknown\b/i)
  await expectSeconds(timing.durationResult, '3')
})

test('Boots calculations leave imported inventory, runtime coverage, and current Artifact support intact', async ({ page }) => {
  const inventory = {
    weapons: [{ instanceId: 'melee-existing', weaponId: 'double-axe', powerLevel: 251, enchantmentSlots: [{ candidates: ['critical-hit'] }] }],
    artifacts: [
      { instanceId: 'mushroom-existing', artifactId: 'death-cap-mushroom', powerLevel: 250 },
      { instanceId: 'amulet-existing', artifactId: 'iron-hide-amulet', powerLevel: 235 },
      { instanceId: 'powder-existing', artifactId: 'shock-powder', powerLevel: 248 },
    ],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 5, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const saved = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openTimingCalculator(page)
  await expect(timing.support).toContainText(/Catalog runtime 3\s*\/\s*45/)
  await expect(timing.support.getByRole('listitem').filter({ hasText: 'Death Cap Mushroom' })).toContainText('Full')
  await expect(timing.support.getByRole('listitem').filter({ hasText: 'Iron Hide Amulet' })).toContainText('Full')
  await expect(timing.support.getByRole('listitem').filter({ hasText: 'Shock Powder' })).toContainText('Limited')
  await expect(timing.support.getByRole('listitem').filter({ hasText: 'Boots of Swiftness' })).toHaveCount(0)
  await timing.confirmed.check()
  await timing.power.fill('3f000000')
  await timing.statusDuration.fill('2')
  await timing.multiplier.fill('0.75')
  await timing.override.fill('2.5')
  await expectSeconds(timing.durationResult, '3')
  await expectSeconds(timing.cooldownResult, '2.5')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved)

  await page.reload()
  await expect(timing.confirmed).not.toBeChecked()
  for (const input of [timing.power, timing.statusDuration, timing.multiplier, timing.override]) {
    await expect(input).toHaveValue('')
  }
  await expect(timing.durationResult).toContainText(/\bUnknown\b/i)
  await expect(timing.cooldownResult).toContainText(/\bUnknown\b/i)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved)
})

test('Boots distinguishes an explicitly zero cooldown operand from decimal underflow', async ({ page }) => {
  const timing = await openTimingCalculator(page)
  await timing.confirmed.check()
  await timing.override.fill('2.5')
  for (const value of ['1e-600', '+1e-600', '-1e-600']) {
    await timing.multiplier.fill(value)
    await expect(timing.cooldownResult).toContainText(/\bUnsupported\b/i)
  }
  for (const value of ['0', '-0']) {
    await timing.multiplier.fill(value)
    await expectSeconds(timing.cooldownResult, '0')
  }

  await timing.multiplier.fill('0.75')
  for (const value of ['1e-600', '+1e-600', '-1e-600']) {
    await timing.override.fill(value)
    await expect(timing.cooldownResult).toContainText(/\bUnsupported\b/i)
  }
  for (const value of ['0', '-0']) {
    await timing.override.fill(value)
    await expectSeconds(timing.cooldownResult, '3.75')
  }
})
