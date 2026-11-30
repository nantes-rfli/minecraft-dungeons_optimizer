import { expect, test, type Locator, type Page } from '@playwright/test'

const methodologyUrl = '/#/model/evidence/details'
const ordinaryLabel = '通常 cooldown getter（秒）'
const savedLabel = '初回保存 cooldown 候補（秒）'

async function openCooldownCalculator(page: Page) {
  await page.goto(methodologyUrl)
  const calculator = page.getByRole('region', { name: '確認済み Division からの cooldown 倍率計算', exact: true })
  await expect(calculator).toBeVisible()
  return {
    artifact: calculator.getByRole('combobox', { name: '対象 Artifact', exact: true }),
    channel: calculator.getByRole('checkbox', { name: /単一 ItemCooldownMultiplier チャネルと Division 全件/ }),
    operations: calculator.getByRole('checkbox', { name: /Additive・Multiplicative・Override のレコードがない/ }),
    base: calculator.getByLabel('チャネルの基準倍率', { exact: true }),
    override: calculator.getByLabel('有効 cooldown override（秒）', { exact: true }),
    multiplier: calculator.getByLabel('有効 cooldown multiplier（無次元）', { exact: true }),
    cooldown: (label = ordinaryLabel) => calculator.getByLabel(label, { exact: true }),
    magnitude: (index: number) => calculator.getByLabel('Magnitude ' + index, { exact: true }),
    qualification: (index: number) => calculator.getByRole('combobox', { name: '適格性 ' + index, exact: true }),
    addRecord: calculator.getByRole('button', { name: 'レコードを追加', exact: true }),
    removeRecord: (index: number) => calculator.getByRole('button', { name: 'レコード ' + index + ' を削除', exact: true }),
  }
}

async function expectKnown(output: Locator, value: string) {
  await expect(output).toHaveText('Known · ' + value)
}

test('Boots uses only qualified Division records and passes the multiplier to the ordinary getter', async ({ page }) => {
  const timing = await openCooldownCalculator(page)
  await timing.artifact.selectOption({ label: 'Boots of Swiftness' })
  await timing.base.fill('0.75')
  await expect(timing.multiplier).toContainText(/\bUnknown\b/)
  await timing.channel.check()
  await expect(timing.multiplier).toContainText(/\bUnknown\b/)
  await timing.operations.check()
  await expectKnown(timing.multiplier, '0.75')
  await expect(timing.cooldown()).toContainText(/\bUnknown\b/)

  await timing.addRecord.click()
  await timing.magnitude(1).fill('2')
  await expect(timing.multiplier).toContainText(/\bUnknown\b/)
  await timing.qualification(1).selectOption({ label: '適格' })
  await timing.addRecord.click()
  await timing.magnitude(2).fill('9')
  await timing.qualification(2).selectOption({ label: '除外済み' })
  await timing.addRecord.click()
  await timing.magnitude(3).fill('2')
  await timing.qualification(3).selectOption({ label: '適格' })

  // The two qualified contributions give a denominator of 3. The 9 never contributes.
  await timing.override.fill('0')
  await expectKnown(timing.multiplier, '0.25')
  await expectKnown(timing.cooldown(), '1.25')
  await timing.override.fill('0.875')
  await expectKnown(timing.cooldown(), '0.875')

  await timing.removeRecord(3).click()
  await timing.override.fill('0')
  await expectKnown(timing.multiplier, '0.375')
  await expectKnown(timing.cooldown(), '1.875')
})

test('Gong, Totem and Shadow keep their own cooldown endpoints and reset state on switching', async ({ page }) => {
  const timing = await openCooldownCalculator(page)
  await expect(timing.artifact.getByRole('option')).toHaveCount(4)
  await expect(timing.artifact.getByRole('option', { name: /Enchanter.*Tome/ })).toHaveCount(0)
  const combinations = [
    { artifact: 'Gong of Weakening', base: '1.25', record: '2', override: '0', multiplier: '0.625', seconds: '12.5', label: ordinaryLabel },
    { artifact: 'Totem of Shielding', base: '0.875', record: null, override: '16.625', multiplier: '0.875', seconds: '16.625', label: ordinaryLabel },
    { artifact: 'Shadow Shifter', base: '0.75', record: '2', override: '0', multiplier: '0.375', seconds: '1.875', label: savedLabel },
  ]
  for (const combination of combinations) {
    await timing.artifact.selectOption({ label: combination.artifact })
    await expect(timing.channel).not.toBeChecked()
    await expect(timing.operations).not.toBeChecked()
    await expect(timing.base).toHaveValue('')
    await expect(timing.override).toHaveValue('')
    await expect(timing.magnitude(1)).toHaveCount(0)
    await expect(timing.multiplier).toContainText(/\bUnknown\b/)
    await expect(timing.cooldown(combination.label)).toContainText(/\bUnknown\b/)
    await expect(timing.cooldown(combination.label === ordinaryLabel ? savedLabel : ordinaryLabel)).toHaveCount(0)

    await timing.channel.check()
    await timing.operations.check()
    await timing.base.fill(combination.base)
    await timing.override.fill(combination.override)
    if (combination.record !== null) {
      await timing.addRecord.click()
      await timing.magnitude(1).fill(combination.record)
      await timing.qualification(1).selectOption({ label: '適格' })
    }
    await expectKnown(timing.multiplier, combination.multiplier)
    await expectKnown(timing.cooldown(combination.label), combination.seconds)
  }
})

test('Division uses the declared record order where binary32 addition rounds differently', async ({ page }) => {
  const timing = await openCooldownCalculator(page)
  await timing.artifact.selectOption({ label: 'Boots of Swiftness' })
  await timing.channel.check()
  await timing.operations.check()
  await timing.base.fill('1')
  await timing.addRecord.click()
  await timing.addRecord.click()
  await timing.qualification(1).selectOption({ label: '適格' })
  await timing.qualification(2).selectOption({ label: '適格' })

  // The two declared orders leave denominators 16,777,215 and 16,777,216.
  await timing.magnitude(1).fill('16777216')
  await timing.magnitude(2).fill('2')
  await expectKnown(timing.multiplier, '5.96046519e-8')
  await timing.magnitude(1).fill('2')
  await timing.magnitude(2).fill('16777216')
  await expectKnown(timing.multiplier, '5.96046448e-8')
})

test('A zero denominator uses the known fallback and explicit base zero yields zero seconds', async ({ page }) => {
  const timing = await openCooldownCalculator(page)
  await timing.artifact.selectOption({ label: 'Boots of Swiftness' })
  await timing.channel.check()
  await timing.operations.check()
  await timing.base.fill('0.625')
  await timing.override.fill('0')
  await timing.addRecord.click()
  await timing.magnitude(1).fill('0')
  await timing.qualification(1).selectOption({ label: '適格' })
  await expectKnown(timing.multiplier, '0.625')
  await expectKnown(timing.cooldown(), '3.125')

  await timing.base.fill('0')
  await timing.override.fill('0.125')
  await expectKnown(timing.multiplier, '0')
  await expectKnown(timing.cooldown(), '0')
  await page.reload()
  await expect(timing.channel).not.toBeChecked()
  await expect(timing.operations).not.toBeChecked()
  await expect(timing.base).toHaveValue('')
  await expect(timing.magnitude(1)).toHaveCount(0)
  await expect(timing.multiplier).toContainText(/\bUnknown\b/)
})

test('Incomplete or invalid channel inputs fail closed and missing override only suppresses seconds', async ({ page }) => {
  const timing = await openCooldownCalculator(page)
  await timing.artifact.selectOption({ label: 'Boots of Swiftness' })
  await timing.channel.check()
  await timing.operations.check()
  await expect(timing.multiplier).toContainText(/\bUnknown\b/)

  for (const invalid of ['not-a-number', '1e-600']) {
    await timing.base.fill(invalid)
    await expect(timing.multiplier).toContainText(/\bUnsupported\b/)
    await expect(timing.cooldown()).toContainText(/\bUnsupported\b/)
  }
  await timing.base.fill('1')
  await timing.addRecord.click()
  await timing.qualification(1).selectOption({ label: '適格' })
  await expect(timing.multiplier).toContainText(/\bUnknown\b/)
  await timing.magnitude(1).fill('4e38')
  await expect(timing.multiplier).toContainText(/\bUnsupported\b/)
  await timing.magnitude(1).fill('2')

  await expectKnown(timing.multiplier, '0.5')
  await expect(timing.cooldown()).toContainText(/\bUnknown\b/)
  await timing.override.fill('not-a-number')
  await expectKnown(timing.multiplier, '0.5')
  await expect(timing.cooldown()).toContainText(/\bUnsupported\b/)
  await timing.override.fill('0')
  await expectKnown(timing.cooldown(), '2.5')

  await timing.operations.uncheck()
  await expect(timing.multiplier).toContainText(/\bUnknown\b/)
  await expect(timing.cooldown()).toContainText(/\bUnknown\b/)
  await timing.operations.check()
  await expectKnown(timing.cooldown(), '2.5')
  await timing.channel.uncheck()
  await expect(timing.multiplier).toContainText(/\bUnknown\b/)
  await expect(timing.cooldown()).toContainText(/\bUnknown\b/)
})
