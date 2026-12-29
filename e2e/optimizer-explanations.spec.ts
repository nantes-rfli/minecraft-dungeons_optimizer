import { expect, test, type Page } from '@playwright/test'
import type { Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'

async function seedInventory(page: Page, inventory: Inventory) {
  const json = JSON.stringify({ version: 6, inventory })
  await page.addInitScript(({ key, json }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, json)
  }, { key: inventoryKey, json })
}

test('the reach constraint takes precedence over missing combo input until the player chooses a single-target profile', async ({ page }) => {
  await seedInventory(page, {
    weapons: [{ instanceId: 'unrecorded-coral', weaponId: 'coral-blade', powerLevel: 251,
      enchantmentSlots: [{ candidates: ['critical-hit'], selected: { enchantmentId: 'critical-hit', tier: 2 } }] }],
    artifacts: [],
  })
  await page.goto('/#/optimize')
  const profile = page.getByRole('combobox', { name: '最適化の目的' })
  await profile.selectOption('mobbing')
  await page.goto('/#/inventory')

  const readiness = page.getByRole('region', { name: '所持装備の評価可能性' })
  const reasons = readiness.getByText(/個体ごとの理由と必要な入力/)
  const item = readiness.locator('.readiness-items > li').filter({ hasText: 'unrecorded-coral' })
  const conditionButton = item.getByRole('button', { name: '最適化条件を確認', exact: true })
  const editButton = item.getByRole('button', { name: 'unrecorded-coralの入力を編集', exact: true })
  await expect(readiness.getByRole('status')).toContainText('確認しました')
  await expect(readiness.locator('.readiness-counts')).toContainText('条件・組み合わせ制約1件')
  await expect(readiness).not.toContainText(/コンボ全段の観測ダメージ合計|MISSING_OBSERVED_COMBO_DAMAGE/)
  await reasons.click()
  await expect(item.getByText(/条件・組み合わせ制約$/)).toBeVisible()
  await expect(item).toContainText('射程内の敵を1に設定してください。')
  await expect(item).not.toContainText('コンボ全段の観測ダメージ合計')
  await expect(editButton).toHaveCount(0)
  await conditionButton.click()

  await expect(page).toHaveURL(/#\/optimize$/)
  await expect(profile).toHaveValue('mobbing')
  await page.getByText('詳細条件', { exact: true }).click()
  const reach = page.locator('label').filter({ hasText: '射程内の敵' }).getByRole('slider')
  await expect(reach).toHaveValue('5')
  await profile.selectOption('boss')
  await expect(reach).toHaveValue('1')
  await page.goto('/#/inventory')

  await expect(readiness.getByRole('status')).toContainText('確認しました')
  await expect(readiness.locator('.readiness-counts')).toContainText('入力不足1件')
  await reasons.click()
  await expect(item.getByText(/入力不足$/)).toBeVisible()
  await expect(item).toContainText('コンボ全段の観測ダメージ合計')
  await expect(conditionButton).toHaveCount(0)
  await expect(editButton).toBeVisible()
})

test('an exact top-score tie explains different effective HP and preserves the first recommendation', async ({ page }) => {
  // Synthetic inputs for the model. Identical Scale Mail damage reduction is 35%.
  // The modeled HPs are 183 and 479 and Health Synergy adds no score without an Artifact.
  const armors: NonNullable<Inventory['armors']> = [
    { instanceId: 'scale-lower-hp', armorId: 'scale-mail', powerLevel: 200, observedHealthBonus: 83,
      enchantmentSlots: [{ candidates: ['health-synergy'], selected: { enchantmentId: 'health-synergy', tier: 3 } }] },
    { instanceId: 'scale-higher-hp', armorId: 'scale-mail', powerLevel: 251, observedHealthBonus: 379,
      enchantmentSlots: [{ candidates: ['health-synergy'], selected: { enchantmentId: 'health-synergy', tier: 3 } }] },
  ]
  const inventory: Inventory = {
    weapons: [{ instanceId: 'double-axe', weaponId: 'double-axe', powerLevel: 251, observedDamagePerHit: 100,
      enchantmentSlots: [{ candidates: ['critical-hit'], selected: { enchantmentId: 'critical-hit', tier: 3 } }] }],
    armors,
    artifacts: [],
  }
  await seedInventory(page, inventory)
  await page.goto('/#/optimize')

  const results = page.getByRole('region', { name: '最適化結果', exact: true })
  const recommended = results.getByRole('article', { name: 'この装備セットを使う' })
  const tied = results.getByRole('region', { name: '同点の構成と指標の違い', exact: true })
  async function expectTiedRecommendation(firstPower: number) {
    await page.getByRole('combobox', { name: '最適化の目的' }).selectOption('survival')
    await page.getByRole('button', { name: '最適化する', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: '探索完了' })).toBeVisible()
    await expect(results).toContainText('2通りを全探索')
    await expect(recommended.getByRole('region', { name: '防具', exact: true })).toContainText(`Power ${firstPower}`)
    await expect(tied).toBeVisible()
    await expect(tied).toContainText('実効HP')
    await expect(tied).toContainText(/(?<![\d.])281\.54(?![\d.])/)
    await expect(tied).toContainText(/(?<![\d.])736\.92(?![\d.])/)
    await expect(tied).toContainText(/(?:Defense|防御).{0,100}被ダメージ倍率|被ダメージ倍率.{0,100}(?:Defense|防御)/)
    await expect(tied).toContainText(/被ダメージ倍率.{0,60}(?:同じ|同一)|(?:同じ|同一).{0,60}被ダメージ倍率/)
  }

  await expectTiedRecommendation(200)
  await page.evaluate(({ key, inventory }) => {
    localStorage.setItem(key, JSON.stringify({ version: 6, inventory }))
  }, { key: inventoryKey, inventory: { ...inventory, armors: [...armors].reverse() } })
  await page.reload()
  await expectTiedRecommendation(251)
})
