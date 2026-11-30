import { expect, test, type Locator, type Page } from '@playwright/test'

const outputLabel = 'Health 適用前の signed custom magnitude'
const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const powerAtUnity = '3f800000'
const captures = {
  RangedAttackDamageIncrease: '3f200000',
  TakeDamageMultiplier: '3f000000',
  DamageMultiplier: '3fc00000',
  DealDamageMul: '40000000',
  DifficultyDealDamageMultiplier: '3f000000',
  RangedAttackDamageMultipler: '40000000',
  TakeRangeDamageMultiplier: '3f000000',
} as const

const rangeCases = [
  { weapon: 'Bow', modes: [['非チャージ', '-37.96875', 'c217e000'], ['チャージ済み', '-94.21875', 'c2bc7000']] },
  { weapon: 'Shortbow', modes: [['非チャージ', '-28.59375', 'c1e4c000'], ['チャージ済み', '-46.8749962', 'c23b7fff']] },
  { weapon: 'Longbow', modes: [['非チャージ', '-45.4687538', 'c235e001'], ['チャージ済み', '-135.46875', 'c3077800']] },
  { weapon: 'Power Bow', modes: [['非チャージ', '-75.46875', 'c296f000'], ['チャージ済み', '-225.46875', 'c3617800']] },
  { weapon: 'Heavy Crossbow', modes: [['単射', '-101.71875', 'c2cb7000']] },
] as const

async function openCalculator(page: Page) {
  await page.goto('/#/model/evidence/details')
  const calculator = page.getByRole('region', { name: '遠隔武器の条件付き単発 damage 計算', exact: true })
  await expect(calculator).toBeVisible()
  return {
    calculator,
    weapon: calculator.getByRole('combobox', { name: '対象の遠隔武器', exact: true }),
    mode: calculator.getByRole('combobox', { name: '射撃モード', exact: true }),
    power: calculator.getByLabel('内部 ItemPower（16進8桁）', { exact: true }),
    confirmations: [
      calculator.getByRole('checkbox', { name: /SDK 22621 の参照 CRT/ }),
      calculator.getByRole('checkbox', { name: /陸上の通常矢1本で G=1/ }),
      calculator.getByRole('checkbox', { name: /単一チャネル・単一スタック・適格 modifier 1件/ }),
    ],
    capture: (name: string) => calculator.getByLabel(name, { exact: true }),
    result: calculator.getByLabel(outputLabel, { exact: true }),
  }
}

type Calculator = Awaited<ReturnType<typeof openCalculator>>

async function enterExplicitInputs(timing: Calculator) {
  await timing.power.fill(powerAtUnity)
  for (const control of timing.confirmations) await control.check()
  for (const [name, bits] of Object.entries(captures)) await timing.capture(name).fill(bits)
}

async function expectMagnitude(output: Locator, value: string, bits: string) {
  await expect(output).toHaveText('Known · ' + value + ' · ' + bits)
}

test('The reference calculator renders all five weapons and nine signed pre-Health values', async ({ page }) => {
  const timing = await openCalculator(page)
  await expect(timing.weapon.getByRole('option')).toHaveCount(5)
  await expect(timing.calculator).toContainText('Windows x64 版 1.17.0.0')
  await expect(timing.calculator).toContainText('268種類のビット列')
  await expect(timing.calculator).toContainText(/実際の HP 減少.*DPS は未確認/)
  // The documented H0 values and the exact unity provider point were combined
  // independently with these explicit non-neutral captures, rounded as binary32.
  for (const { weapon, modes } of rangeCases) {
    await timing.weapon.selectOption({ label: weapon })
    await expect(timing.mode.getByRole('option')).toHaveCount(1 + modes.length)
    await enterExplicitInputs(timing)
    for (const [mode, value, bits] of modes) {
      await timing.mode.selectOption({ label: mode })
      await expectMagnitude(timing.result, value, bits)
    }
  }
})

test('Signed binary32 zero is displayed exactly before Health application', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.weapon.selectOption({ label: 'Bow' })
  await timing.mode.selectOption({ label: '非チャージ' })
  await enterExplicitInputs(timing)

  await timing.capture('TakeDamageMultiplier').fill('00000000')
  await expectMagnitude(timing.result, '-0', '80000000')
  await timing.capture('TakeDamageMultiplier').fill('80000000')
  await expectMagnitude(timing.result, '0', '00000000')
  await timing.capture('TakeDamageMultiplier').fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
})

test('Three confirmations, exact provider words, and all seven captures fail closed', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.weapon.selectOption({ label: 'Bow' })
  await enterExplicitInputs(timing)
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.mode.selectOption({ label: '非チャージ' })
  await expectMagnitude(timing.result, '-37.96875', 'c217e000')

  for (const confirmation of timing.confirmations) {
    await confirmation.uncheck()
    await expect(timing.result).toContainText(/\bUnknown\b/)
    await confirmation.check()
    await expectMagnitude(timing.result, '-37.96875', 'c217e000')
  }
  for (const [name, bits] of Object.entries(captures)) {
    await timing.capture(name).fill('')
    await expect(timing.result).toContainText(/\bUnknown\b/)
    await timing.capture(name).fill(bits)
  }
  await timing.power.fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  for (const invalid of ['3f800007', '42200001', '7f800000', '251']) {
    await timing.power.fill(invalid)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }
  await timing.power.fill(powerAtUnity)
  for (const invalid of ['7fc00000', '00000001', 'bf800000', 'not-bits']) {
    await timing.capture('DealDamageMul').fill(invalid)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }
  await timing.capture('DealDamageMul').fill(captures.DealDamageMul)
  await expectMagnitude(timing.result, '-37.96875', 'c217e000')
})

test('Weapon switching and reload clear calculator state and preserve observed Ranged and saves', async ({ page }) => {
  const inventory = {
    weapons: [],
    artifacts: [],
    rangedWeapons: [{
      instanceId: 'retained-bow', weaponId: 'bow', powerLevel: 233, enchantmentSlots: [],
      observation: {
        gameVersion: '1.17.0.0', mode: 'charged', projectileDamage: 157, shotCycleSeconds: 1.75,
        availableAmmo: 43, arrowsConsumedPerShot: 1, sourceNote: 'Synthetic saved Ranged observation',
      },
    }],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openCalculator(page)
  await timing.weapon.selectOption({ label: 'Bow' })
  await timing.mode.selectOption({ label: 'チャージ済み' })
  await enterExplicitInputs(timing)
  await expectMagnitude(timing.result, '-94.21875', 'c2bc7000')

  await timing.weapon.selectOption({ label: 'Heavy Crossbow' })
  await expect(timing.mode).toHaveValue('')
  await expect(timing.power).toHaveValue('')
  for (const confirmation of timing.confirmations) await expect(confirmation).not.toBeChecked()
  for (const capture of Object.keys(captures)) await expect(timing.capture(capture)).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.mode.selectOption({ label: '単射' })
  await enterExplicitInputs(timing)
  await expectMagnitude(timing.result, '-101.71875', 'c2cb7000')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.reload()
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await expect(timing.power).toHaveValue('')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
  const coverage = page.getByRole('table', { name: 'カテゴリ別の監査母集団とruntime対応' })
  const ranged = coverage.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Ranged weapon / attack profile', exact: true }) })
  const cells = ranged.getByRole('cell')
  await expect(cells.nth(0)).toHaveText('71')
  await expect(cells.nth(1)).toHaveText('0')
  await expect(cells.nth(2)).toHaveText('11')
  await expect(cells.nth(3)).toHaveText('60')

  await page.goto('/#/inventory')
  await page.getByRole('button', { name: 'リスト', exact: true }).click()
  const bow = page.locator('details[data-instance-id="retained-bow"]')
  await bow.locator(':scope > summary').click()
  await bow.getByText('最適化に使う詳しい数値を入力する', { exact: true }).click()
  await expect(bow.getByRole('combobox', { name: 'retained-bow 発射モード', exact: true })).toHaveValue('charged')
  await expect(bow.getByRole('spinbutton', { name: 'retained-bow damage', exact: true })).toHaveValue('157')
  await expect(bow.getByRole('spinbutton', { name: 'retained-bow cycle', exact: true })).toHaveValue('1.75')
  await expect(bow.getByRole('spinbutton', { name: 'retained-bow ammo', exact: true })).toHaveValue('43')
  await expect(bow.getByRole('textbox', { name: 'retained-bow 観測メモ', exact: true })).toHaveValue('Synthetic saved Ranged observation')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)
})
