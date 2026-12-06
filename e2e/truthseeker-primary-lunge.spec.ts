import { expect, test, type Page } from '@playwright/test'
import { calculateMeleePrimaryLunge } from '../src/core/meleePrimaryLunge'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const outputLabel = 'Health 適用前の signed custom magnitude'
const targetHealthLabel = '対象の現在 Health（16進8桁）'
const targetMaxHealthLabel = '対象の MaxHealth（16進8桁）'
const fullHealth = '42c00000' // 96
const quarterHealth = '41c00000' // 24
const zero = '00000000'
const unity = '3f800000'

const neutralCaptures = {
  MeleeAttackDamageIncrease: zero,
  TakeDamageMultiplier: unity,
  DamageMultiplier: unity,
  DealDamageMul: unity,
  DifficultyDealDamageMultiplier: unity,
  MeleeAttackDamageMultiplier: unity,
  TakeMeleeDamageMultiplier: unity,
} as const

async function openTruthseekerCalculator(page: Page) {
  await page.goto('/#/model/evidence/details')
  const region = page.getByRole('region', { name: '近接武器の条件付き一次 Lunge damage', exact: true })
  const weapon = region.getByRole('combobox', { name: '対象の近接武器', exact: true })
  await weapon.selectOption({ label: 'Truthseeker' })
  return {
    region,
    weapon,
    output: region.getByLabel(outputLabel, { exact: true }),
    acceptScope: region.getByRole('checkbox', { name: /通常プレイヤー.*固定 Committed I 1件だけ/ }),
    health: region.getByLabel(targetHealthLabel, { exact: true }),
    maximum: region.getByLabel(targetMaxHealthLabel, { exact: true }),
  }
}

async function fillReferenceAndCaptures(region: Awaited<ReturnType<typeof openTruthseekerCalculator>>['region']) {
  await region.getByRole('checkbox', { name: /SDK 22621 の参照 CRT、SSE2、MXCSR/ }).check()
  await region.getByRole('checkbox', { name: /単一チャネル・単一スタック・適格 modifier 1件/ }).check()
  await region.getByLabel('内部 ItemPower（16進8桁）', { exact: true }).fill(zero)
  for (const [name, value] of Object.entries(neutralCaptures)) {
    await region.getByLabel(name, { exact: true }).fill(value)
  }
}

test('Truthseeker uses the same-target health fraction at full, partial and zero HP', async ({ page }) => {
  const calculator = await openTruthseekerCalculator(page)
  await expect(calculator.region).toContainText('Windows x64 版 1.17.0.0')
  await expect(calculator.region).toContainText(/実際の HP 減少、ソウル獲得量、攻撃周期、DPS は未確認/)
  await fillReferenceAndCaptures(calculator.region)
  await calculator.maximum.fill(fullHealth)
  await calculator.health.fill(fullHealth)
  await expect(calculator.output).toContainText(/\bUnknown\b/)
  await calculator.acceptScope.check()

  // A synthetic -140-point Lunge is unchanged at full HP. At quarter HP,
  // the sole Tier I rewrite is -140 × (1 + (1 - 1/4) × 1/2) = -192.5.
  // At the zero-HP arithmetic boundary its magnitude is 140 × 1.5 = 210.
  await expect(calculator.output).toHaveText('Known · -140 · c30c0000')
  await calculator.health.fill(quarterHealth)
  await expect(calculator.output).toHaveText('Known · -192.5 · c3408000')
  await calculator.health.fill(zero)
  await expect(calculator.output).toHaveText('Known · -210 · c3520000')

  await calculator.acceptScope.uncheck()
  await expect(calculator.output).toContainText(/\bUnknown\b/)
})

test('Truthseeker requires both HP inputs and clears them when changing weapon', async ({ page }) => {
  const calculator = await openTruthseekerCalculator(page)
  await fillReferenceAndCaptures(calculator.region)
  await calculator.acceptScope.check()
  await expect(calculator.output).toContainText(/\bUnknown\b/)
  await calculator.maximum.fill(fullHealth)
  await expect(calculator.output).toContainText(/\bUnknown\b/)
  await calculator.health.fill(quarterHealth)
  await expect(calculator.output).toHaveText('Known · -192.5 · c3408000')
  await calculator.maximum.fill('')
  await expect(calculator.output).toContainText(/\bUnknown\b/)

  await calculator.maximum.fill('00000000')
  await expect(calculator.output).toContainText(/\bUnsupported\b/)
  await calculator.maximum.fill(fullHealth)
  await calculator.health.fill('42c00001') // one binary32 step above 96
  await expect(calculator.output).toContainText(/\bUnsupported\b/)
  await calculator.health.fill(quarterHealth)
  await expect(calculator.output).toHaveText('Known · -192.5 · c3408000')

  await calculator.weapon.selectOption({ label: 'Soul Knife' })
  await expect(calculator.health).toHaveCount(0)
  await expect(calculator.maximum).toHaveCount(0)
  await fillReferenceAndCaptures(calculator.region)
  await calculator.region.getByRole('checkbox', { name: /受理済みの通常 Lunge が一次対象1体に届き/ }).check()
  await expect(calculator.output).toHaveText('Known · -140 · c30c0000')

  await calculator.weapon.selectOption({ label: 'Truthseeker' })
  await expect(calculator.health).toHaveValue('')
  await expect(calculator.maximum).toHaveValue('')
  await expect(calculator.acceptScope).not.toBeChecked()
  await expect(calculator.output).toContainText(/\bUnknown\b/)
})

test('Product API refuses another version or hit scope and applies Committed before captures exactly once', () => {
  const request = {
    gameVersion: '1.17.0.0',
    build: '12688467_cert_bugfixpatch1_2022-11-23',
    platform: 'windows-x64',
    context: 'windows-x64-soul-knife-ordinary-primary-lunge',
    meleeId: 'truthseeker',
    internalPowerBits: zero,
    provider: 'sdk-22621-sse2-mxcsr-1f80',
    attack: 'ordinary-primary-lunge-committed-tier1-same-target',
    powerEffect: 'one-qualified-modifier-one-stack-one-channel-base1-custom-defaults',
    attributes: {
      ...neutralCaptures,
      MeleeAttackDamageIncrease: '40500000', // 3.25
      TakeMeleeDamageMultiplier: '40000000', // 2
    },
    targetHealthBits: quarterHealth,
    targetMaxHealthBits: fullHealth,
  }

  // The one rewrite turns -140 into -192.5, then Increase and the target
  // multiplier give (-192.5 - 3.25) × 2 = -391.5. At full HP the same
  // captures give (-140 - 3.25) × 2 = -286.5.
  expect(calculateMeleePrimaryLunge(request)).toEqual({
    state: 'known', signedMagnitude: -391.5, bits: 'c3c3c000', terminal: 'melee-signed-custom-magnitude-return',
  })
  expect(calculateMeleePrimaryLunge({ ...request, targetHealthBits: fullHealth })).toMatchObject({
    state: 'known', signedMagnitude: -286.5, bits: 'c38f4000',
  })
  expect(calculateMeleePrimaryLunge({ ...request, targetHealthBits: undefined })).toMatchObject({ state: 'unknown' })
  expect(calculateMeleePrimaryLunge({ ...request, targetMaxHealthBits: undefined })).toMatchObject({ state: 'unknown' })
  for (const excluded of [
    { gameVersion: '1.16.2.0' }, { platform: 'switch' },
    { attack: 'ordinary-primary-lunge-no-damage-rewrite' },
    { attack: 'ordinary-primary-lunge-committed-tier1-two-callbacks' },
    { targetHealthBits: 'bf800000' }, { targetHealthBits: '00000001' }, { targetHealthBits: '7fc00000' },
    { targetMaxHealthBits: '80000000' }, { targetMaxHealthBits: '7f800000' },
  ]) {
    expect(calculateMeleePrimaryLunge({ ...request, ...excluded })).toEqual({
      state: 'unsupported', reason: expect.any(String),
    })
  }
})

async function optimizeObservedTruthseeker(page: Page) {
  await page.goto('/#/optimize')
  await page.getByText('詳細条件', { exact: true }).click()
  await page.locator('label').filter({ hasText: '射程内の敵' }).getByRole('slider').press('Home')
  await page.getByRole('button', { name: '最適化する', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: '探索完了' })).toBeVisible()
  const recommendation = page.locator('.recommended-build')
  await expect(recommendation.locator('.build-equipment.melee')).toContainText('Truthseeker')
  const fixed = recommendation.locator('.build-equipment.melee .build-enchantments li')
    .filter({ has: page.locator('.enchant-source.built-in') })
  await expect(fixed).toHaveCount(1)
  await expect(fixed).toContainText('Committed')
  const metrics = recommendation.getByRole('region', { name: 'おすすめビルドの主要評価' })
  await expect(metrics).toBeVisible()
  return metrics.innerText()
}

test('The conditional Lunge preserves version 5 observations and the existing Optimizer evaluation', async ({ page }) => {
  const inventory = {
    weapons: [{
      instanceId: 'independent-truthseeker-observation', weaponId: 'truthseeker', powerLevel: 233,
      enchantmentSlots: [{ candidates: ['unchanting'] }],
      observedComboDamage: { powerLevel: 233, total: 731 },
    }],
    artifacts: [],
  }
  const observation = { version: 6, inventory }
  const savedInventory = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), inventoryKey)
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({ version: 5, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(savedInventory).toEqual(observation)
  const baseline = await optimizeObservedTruthseeker(page)

  const calculator = await openTruthseekerCalculator(page)
  await fillReferenceAndCaptures(calculator.region)
  await calculator.acceptScope.check()
  await calculator.health.fill(quarterHealth)
  await calculator.maximum.fill(fullHealth)
  await expect(calculator.output).toHaveText('Known · -192.5 · c3408000')
  expect(await savedInventory()).toEqual(observation)

  expect(await optimizeObservedTruthseeker(page)).toBe(baseline)
  expect(await savedInventory()).toEqual(observation)
  await page.goto('/#/inventory')
  await page.getByRole('button', { name: 'リスト', exact: true }).click()
  const editor = page.locator('details[data-instance-id="independent-truthseeker-observation"]')
  await editor.locator(':scope > summary').click()
  await expect(editor.getByRole('spinbutton', { name: /コンボ全段の観測ダメージ合計/ })).toHaveValue('731')
})
