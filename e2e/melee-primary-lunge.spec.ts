import { expect, test, type Locator, type Page } from '@playwright/test'

const outputLabel = 'Health 適用前の signed custom magnitude'
const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const unityPower = '3f800000'
const nonUnityPower = '40a00000'
const captures = {
  MeleeAttackDamageIncrease: '40200000',
  TakeDamageMultiplier: '3f000000',
  DamageMultiplier: '40000000',
  DealDamageMul: '3e800000',
  DifficultyDealDamageMultiplier: '3f000000',
  MeleeAttackDamageMultiplier: '40800000',
  TakeMeleeDamageMultiplier: '3e800000',
} as const

async function openCalculator(page: Page) {
  await page.goto('/#/model/evidence/details')
  const calculator = page.getByRole('region', { name: '近接武器の条件付き一次 Lunge damage', exact: true })
  await expect(calculator).toBeVisible()
  return {
    calculator,
    weapon: calculator.getByRole('combobox', { name: '対象の近接武器', exact: true }),
    power: calculator.getByLabel('内部 ItemPower（16進8桁）', { exact: true }),
    confirmations: [
      calculator.getByRole('checkbox', { name: /SDK 22621 の参照 CRT、SSE2、MXCSR/ }),
      calculator.getByRole('checkbox', { name: /受理済みの通常 Lunge が一次対象1体に届き/ }),
      calculator.getByRole('checkbox', { name: /単一チャネル・単一スタック・適格 modifier 1件/ }),
    ],
    siphon: calculator.getByRole('checkbox', { name: /固定 Soul Siphon I が発動しなかった/ }),
    capture: (name: string) => calculator.getByLabel(name, { exact: true }),
    result: calculator.getByLabel(outputLabel, { exact: true }),
  }
}

type Calculator = Awaited<ReturnType<typeof openCalculator>>

async function fillExplicitInputs(timing: Calculator, power: string) {
  for (const confirmation of timing.confirmations) await confirmation.check()
  await timing.power.fill(power)
  for (const [name, bits] of Object.entries(captures)) await timing.capture(name).fill(bits)
}

async function expectMagnitude(output: Locator, value: string, bits: string) {
  await expect(output).toHaveText('Known · ' + value + ' · ' + bits)
}

test('Soul Knife and Eternal Knife use their own ordinary primary Lunge scopes', async ({ page }) => {
  const timing = await openCalculator(page)
  await expect(timing.weapon.getByRole('option')).toHaveText(['Soul Knife', 'Eternal Knife', 'Truthseeker'])
  await expect(timing.calculator).toContainText('Windows x64 版 1.17.0.0')
  await expect(timing.calculator).toContainText('268種類のビット列')
  await expect(timing.calculator).toContainText(/実際の HP 減少、ソウル獲得量、攻撃周期、DPS は未確認/)

  // Use the Raw 140-point hit, 2.5 increase and explicit factors with product
  // 1/8. The SDK word for Power 5 and the public binary32 Damage suffix give
  // effective Power factor 7.063381195068359 after single-stack/channel rounding.
  await timing.weapon.selectOption({ label: 'Soul Knife' })
  await expect(timing.siphon).toHaveCount(0)
  await expect(timing.calculator.getByRole('group', { name: 'Committed I が読む同じ一次対象の有効HP' })).toHaveCount(0)
  await fillExplicitInputs(timing, unityPower)
  await expectMagnitude(timing.result, '-17.8125', 'c18e8000')
  await timing.weapon.selectOption({ label: 'Eternal Knife' })
  await expect(timing.calculator.getByRole('group', { name: 'Committed I が読む同じ一次対象の有効HP' })).toHaveCount(0)
  for (const confirmation of timing.confirmations) await expect(confirmation).not.toBeChecked()
  await expect(timing.siphon).not.toBeChecked()
  await expect(timing.power).toHaveValue('')
  for (const name of Object.keys(captures)) await expect(timing.capture(name)).toHaveValue('')
  await expect(timing.result).toContainText(/\bUnknown\b/)

  await fillExplicitInputs(timing, nonUnityPower)
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.siphon.check()
  await expectMagnitude(timing.result, '-125.816475', 'c2fba209')
  await timing.siphon.uncheck()
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await timing.siphon.check()
  await expectMagnitude(timing.result, '-125.816475', 'c2fba209')
})

test('Primary Lunge preserves both signed binary32 zeros before Health application', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.weapon.selectOption({ label: 'Soul Knife' })
  await fillExplicitInputs(timing, unityPower)
  await timing.capture('TakeDamageMultiplier').fill('00000000')
  await expectMagnitude(timing.result, '-0', '80000000')
  await timing.capture('TakeDamageMultiplier').fill('80000000')
  await expectMagnitude(timing.result, '0', '00000000')
  await timing.capture('TakeDamageMultiplier').fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
})

test('Primary Lunge requires all confirmations, seven captures, and exact Power bits', async ({ page }) => {
  const timing = await openCalculator(page)
  await timing.weapon.selectOption({ label: 'Soul Knife' })
  await fillExplicitInputs(timing, unityPower)
  await expectMagnitude(timing.result, '-17.8125', 'c18e8000')
  for (const confirmation of timing.confirmations) {
    await confirmation.uncheck()
    await expect(timing.result).toContainText(/\bUnknown\b/)
    await confirmation.check()
    await expectMagnitude(timing.result, '-17.8125', 'c18e8000')
  }
  for (const [name, bits] of Object.entries(captures)) {
    await timing.capture(name).fill('')
    await expect(timing.result).toContainText(/\bUnknown\b/)
    await timing.capture(name).fill(bits)
  }
  await timing.power.fill('')
  await expect(timing.result).toContainText(/\bUnknown\b/)
  for (const invalid of ['3f80000b', '42200001', '7f800000', '251']) {
    await timing.power.fill(invalid)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }
  await timing.power.fill(unityPower)
  for (const invalid of ['7fc00000', '00000001', 'bf800000', 'not-bits']) {
    await timing.capture('DealDamageMul').fill(invalid)
    await expect(timing.result).toContainText(/\bUnsupported\b/)
  }
  await timing.capture('DealDamageMul').fill(captures.DealDamageMul)
  await expectMagnitude(timing.result, '-17.8125', 'c18e8000')
})

test('A conditional Lunge preserves saved observations and the existing Melee catalog', async ({ page }) => {
  const inventory = {
    weapons: [{
      instanceId: 'eternal-observed', weaponId: 'eternal-knife', powerLevel: 231,
      enchantmentSlots: [{ candidates: ['unchanting'] }],
      observedComboDamage: { powerLevel: 231, total: 607 },
    }],
    artifacts: [],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 6, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
  const stored = await page.evaluate(() => ({ ...localStorage }))

  const timing = await openCalculator(page)
  await timing.weapon.selectOption({ label: 'Eternal Knife' })
  await fillExplicitInputs(timing, nonUnityPower)
  await timing.siphon.check()
  await expectMagnitude(timing.result, '-125.816475', 'c2fba209')
  await page.reload()
  await expect(timing.result).toContainText(/\bUnknown\b/)
  await expect(timing.power).toHaveValue('')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored)

  await page.goto('/#/inventory')
  await page.getByRole('button', { name: 'リスト', exact: true }).click()
  const editor = page.locator('details[data-instance-id="eternal-observed"]')
  await editor.locator(':scope > summary').click()
  await expect(editor.getByRole('spinbutton', { name: /コンボ全段の観測ダメージ合計/ })).toHaveValue('607')

  await page.goto('/#/optimize')
  await page.getByText('詳細条件', { exact: true }).click()
  await page.locator('label').filter({ hasText: '射程内の敵' }).getByRole('slider').press('Home')
  await page.getByRole('button', { name: '最適化する', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: '探索完了' })).toBeVisible()
  const fixed = page.locator('.recommended-build .build-equipment.melee .build-enchantments li').filter({ has: page.locator('.enchant-source.built-in') })
  await expect(fixed).toHaveCount(1)
  await expect(fixed).toContainText('Soul Siphon')

  await page.goto('/#/data/melee')
  const rows = page.locator('.catalog-list > details')
  await expect(rows).toHaveCount(82)
  // The 45 collection-only rows leave the same 37 catalog entries usable.
  await expect(rows.locator('.technical-detail dd').getByText('コレクション登録のみ', { exact: true })).toHaveCount(45)
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey))
    .toEqual({ version: 6, inventory })
})
