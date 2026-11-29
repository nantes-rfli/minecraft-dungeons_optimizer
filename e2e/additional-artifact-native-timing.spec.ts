import { expect, test, type Locator, type Page } from '@playwright/test'

const methodologyUrl = '/#/model/evidence/details'
const storageKey = 'minecraft-dungeons-optimizer.inventory.v1'
const ordinaryCooldown = '通常 cooldown getter（秒）'
const shadowCooldown = '初回保存 cooldown 候補（秒）'

async function openArtifactTiming(page: Page) {
  await page.goto(methodologyUrl)
  const support = page.getByRole('region', { name: 'Artifacts — Runtime Support', exact: true })
  const calculator = page.getByRole('region', { name: 'その他の Artifact の条件付き時間計算', exact: true })
  await expect(calculator).toBeVisible()
  return {
    support,
    calculator,
    artifact: calculator.getByRole('combobox', { name: 'Artifact', exact: true }),
    confirmed: calculator.getByRole('checkbox', { name: 'Windows 1.17.0.0 の既定経路を確認した', exact: true }),
    power: calculator.getByLabel('内部 ItemPower（16進8桁）', { exact: true }),
    statusDuration: calculator.getByLabel('有効 Status Duration', { exact: true }),
    multiplier: calculator.getByLabel('有効 cooldown multiplier', { exact: true }),
    override: calculator.getByLabel('有効 cooldown override（秒）', { exact: true }),
    result: (name: string) => calculator.getByLabel(name, { exact: true }),
  }
}

async function expectSeconds(output: Locator, seconds: string) {
  const value = seconds.replace('.', '\\.')
  await expect(output).toBeVisible()
  await expect(output).toContainText(/\bKnown\b/i)
  await expect(output).toContainText(new RegExp('(?:^|[^\\d.])' + value + '(?:\\.0+)?\\s*(?:秒|s\\b|$)', 'i'))
}

test('Gong reports the ordinary cooldown getter with explicit inputs and override boundaries', async ({ page }) => {
  const timing = await openArtifactTiming(page)
  await timing.artifact.selectOption({ label: 'Gong of Weakening' })
  const output = timing.result(ordinaryCooldown)
  await expect(timing.confirmed).not.toBeChecked()
  await expect(output).toContainText(/\bUnknown\b/i)
  await timing.confirmed.check()
  await timing.multiplier.fill('0.625')
  await expect(output).toContainText(/\bUnknown\b/i)
  await timing.override.fill('8.125')
  await expectSeconds(output, '8.125')

  // The reset and upper-bound cases expose the unchanged 20 s × 0.625 base.
  for (const override of ['12.5', '12.625', '-0.125']) {
    await timing.override.fill(override)
    await expectSeconds(output, '12.5')
  }
  await timing.confirmed.uncheck()
  await expect(output).toContainText(/\bUnknown\b/i)
  await expect(timing.calculator).toContainText(/再使用/)
  await expect(timing.calculator).toContainText(/実効|実際/)
})

test('Artifact switching resets inputs and distinguishes the Shadow candidate from the Totem getter', async ({ page }) => {
  const timing = await openArtifactTiming(page)
  await timing.artifact.selectOption({ label: 'Gong of Weakening' })
  await timing.confirmed.check()
  await timing.multiplier.fill('0.625')
  await timing.override.fill('8.125')
  await expectSeconds(timing.result(ordinaryCooldown), '8.125')

  await timing.artifact.selectOption({ label: 'Shadow Shifter' })
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.multiplier).toHaveValue('')
  await expect(timing.override).toHaveValue('')
  await expect(timing.result(ordinaryCooldown)).toHaveCount(0)
  const shadow = timing.result(shadowCooldown)
  await expect(shadow).toContainText(/\bUnknown\b/i)
  await timing.confirmed.check()
  await timing.multiplier.fill('0.375')
  await timing.override.fill('0')
  await expectSeconds(shadow, '1.875')
  await timing.override.fill('1.125')
  await expectSeconds(shadow, '1.125')

  await timing.artifact.selectOption({ label: 'Totem of Shielding' })
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.multiplier).toHaveValue('')
  await expect(timing.override).toHaveValue('')
  await expect(timing.result(shadowCooldown)).toHaveCount(0)
  const totem = timing.result(ordinaryCooldown)
  await expect(totem).toContainText(/\bUnknown\b/i)
  await timing.confirmed.check()
  await timing.multiplier.fill('0.875')
  await timing.override.fill('16.625')
  await expectSeconds(totem, '16.625')
  for (const override of ['0', '-0']) {
    await timing.override.fill(override)
    await expectSeconds(totem, '17.5')
  }
})

test('Artifact cooldown rejects decimal underflow and invalid multipliers while preserving explicit zero', async ({ page }) => {
  const timing = await openArtifactTiming(page)
  await timing.artifact.selectOption({ label: 'Totem of Shielding' })
  const output = timing.result(ordinaryCooldown)
  await timing.confirmed.check()
  await timing.override.fill('16.625')
  for (const value of ['-0.125', '1e-600', '+1e-600', '-1e-600']) {
    await timing.multiplier.fill(value)
    await expect(output).toContainText(/\bUnsupported\b/i)
  }
  for (const value of ['0', '-0']) {
    await timing.multiplier.fill(value)
    await expectSeconds(output, '0')
  }
  await timing.multiplier.fill('0.875')
  for (const value of ['1e-600', '+1e-600', '-1e-600']) {
    await timing.override.fill(value)
    await expect(output).toContainText(/\bUnsupported\b/i)
  }
  await timing.override.fill('')
  await expect(output).toContainText(/\bUnknown\b/i)
})

test('Additional Artifact calculations preserve saved equipment and the existing Artifact catalog support', async ({ page }) => {
  const inventory = {
    weapons: [{ instanceId: 'preserved-melee', weaponId: 'double-axe', powerLevel: 250, enchantmentSlots: [{ candidates: ['critical-hit'] }] }],
    artifacts: [
      { instanceId: 'preserved-mushroom', artifactId: 'death-cap-mushroom', powerLevel: 241 },
      { instanceId: 'preserved-amulet', artifactId: 'iron-hide-amulet', powerLevel: 237 },
      { instanceId: 'preserved-powder', artifactId: 'shock-powder', powerLevel: 225 },
    ],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 5, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), storageKey))
    .toEqual({ version: 6, inventory })
  const saved = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openArtifactTiming(page)
  await expect(timing.support).toContainText(/Catalog runtime 3\s*\/\s*45/)
  await expect(timing.support.getByRole('listitem').filter({ hasText: 'Death Cap Mushroom' })).toContainText('Full')
  await expect(timing.support.getByRole('listitem').filter({ hasText: 'Iron Hide Amulet' })).toContainText('Full')
  await expect(timing.support.getByRole('listitem').filter({ hasText: 'Shock Powder' })).toContainText('Limited')
  await expect(timing.support.getByRole('region', { name: 'Boots of Swiftness の条件付き時間計算', exact: true })).toBeVisible()
  await timing.artifact.selectOption({ label: 'Shadow Shifter' })
  await timing.confirmed.check()
  await timing.multiplier.fill('0.375')
  await timing.override.fill('1.125')
  await expectSeconds(timing.result(shadowCooldown), '1.125')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved)

  await page.reload()
  await timing.artifact.selectOption({ label: 'Shadow Shifter' })
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.multiplier).toHaveValue('')
  await expect(timing.override).toHaveValue('')
  await expect(timing.result(shadowCooldown)).toContainText(/\bUnknown\b/i)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved)
})

test('Tome reports a typed maintenance timer input for explicit internal ItemPower', async ({ page }) => {
  const timing = await openArtifactTiming(page)
  await timing.artifact.selectOption({ label: "Enchanter's Tome" })
  const output = timing.result('対象維持タイマー入力（秒）')
  await expect(timing.confirmed).not.toBeChecked()
  await expect(output).toContainText(/\bUnknown\b/i)
  await expect(timing.result(ordinaryCooldown)).toHaveCount(0)

  await timing.confirmed.check()
  await expect(output).toContainText(/\bUnknown\b/i)
  await timing.power.fill('3f400000')
  // ItemPower 0.75 is in the region that preserves Tome's input of eight seconds.
  await expectSeconds(output, '8')
  await timing.power.fill('251')
  await expect(output).toContainText(/\bUnsupported\b/i)
  await timing.power.fill('42ca0000')
  await expect(output).toContainText(/\bUnsupported\b/i)
})

test('Totem exposes the shield Actor timer separately from the ordinary getter and clears Power on switching', async ({ page }) => {
  const timing = await openArtifactTiming(page)
  await timing.artifact.selectOption({ label: "Enchanter's Tome" })
  await timing.confirmed.check()
  await timing.power.fill('3f400000')
  await expectSeconds(timing.result('対象維持タイマー入力（秒）'), '8')

  await timing.artifact.selectOption({ label: 'Totem of Shielding' })
  const timer = timing.result('盾 Actor 効果タイマー入力（秒）')
  const getter = timing.result(ordinaryCooldown)
  await expect(timing.confirmed).not.toBeChecked()
  await expect(timing.power).toHaveValue('')
  await expect(timer).toContainText(/\bUnknown\b/i)
  await expect(getter).toContainText(/\bUnknown\b/i)
  await expect(timing.result('対象維持タイマー入力（秒）')).toHaveCount(0)

  await timing.confirmed.check()
  await timing.power.fill('3f400000')
  await expectSeconds(timer, '5')
  await expect(getter).toContainText(/\bUnknown\b/i)
  await timing.multiplier.fill('0.875')
  await timing.override.fill('16.625')
  await expectSeconds(getter, '16.625')
  await timing.power.fill('42ca0000')
  await expect(timer).toContainText(/\bUnsupported\b/i)
  await expectSeconds(getter, '16.625')
})

test('Shadow separates self-effect spec input and Positive custom duration from the saved cooldown candidate', async ({ page }) => {
  const timing = await openArtifactTiming(page)
  await timing.artifact.selectOption({ label: 'Shadow Shifter' })
  const specInput = timing.result('効果 spec への入力（秒）')
  const customDuration = timing.result('Custom duration（秒）')
  const savedCooldown = timing.result(shadowCooldown)
  await expect(specInput).toContainText(/\bUnknown\b/i)
  await expect(customDuration).toContainText(/\bUnknown\b/i)
  await expect(savedCooldown).toContainText(/\bUnknown\b/i)

  await timing.confirmed.check()
  await timing.power.fill('3f400000')
  await expectSeconds(specInput, '10')
  await expect(customDuration).toContainText(/\bUnknown\b/i)
  await timing.statusDuration.fill('0.875')
  await expectSeconds(customDuration, '8.75')
  await expect(savedCooldown).toContainText(/\bUnknown\b/i)
  await timing.multiplier.fill('0.375')
  await timing.override.fill('1.125')
  await expectSeconds(savedCooldown, '1.125')

  await timing.statusDuration.fill('0')
  await expect(customDuration).toContainText(/\bUnsupported\b/i)
  await expectSeconds(specInput, '10')
  await expectSeconds(savedCooldown, '1.125')
  await timing.power.fill('')
  await expect(specInput).toContainText(/\bUnknown\b/i)
  await expectSeconds(savedCooldown, '1.125')
})

test('Gong uses the target Negative Status Duration independently of the ordinary cooldown getter', async ({ page }) => {
  const timing = await openArtifactTiming(page)
  await timing.artifact.selectOption({ label: 'Gong of Weakening' })
  const specInput = timing.result('効果 spec への入力（秒）')
  const customDuration = timing.result('Custom duration（秒）')
  const getter = timing.result(ordinaryCooldown)
  await expect(timing.calculator).toContainText(/Negative Status Duration/i)
  await expect(specInput).toContainText(/\bUnknown\b/i)
  await expect(customDuration).toContainText(/\bUnknown\b/i)

  await timing.confirmed.check()
  await timing.power.fill('3f400000')
  await expectSeconds(specInput, '5')
  await expect(customDuration).toContainText(/\bUnknown\b/i)
  await timing.multiplier.fill('0.625')
  await timing.override.fill('-0.125')
  await expectSeconds(getter, '12.5')
  await timing.statusDuration.fill('1.625')
  await expectSeconds(customDuration, '8.125')
  await expectSeconds(getter, '12.5')

  await timing.statusDuration.fill('')
  await expect(customDuration).toContainText(/\bUnknown\b/i)
  await expectSeconds(specInput, '5')
  await expectSeconds(getter, '12.5')
})
