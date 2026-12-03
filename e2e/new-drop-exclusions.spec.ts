import { expect, test } from '@playwright/test'
import { DEFAULT_SCENARIO } from '../src/data/scenarios'

const storageKey = 'minecraft-dungeons-optimizer.inventory.v1'

test('reports a staged Armor missing observed health as excluded, not as a losing build', async ({ page }) => {
  const inventory = {
    weapons: [{ instanceId: 'armor-test-weapon', weaponId: 'double-axe', powerLevel: 251, enchantmentSlots: [{ candidates: ['sharpness'] }] }],
    armors: [{ instanceId: 'armor-baseline', armorId: 'battle-robe', powerLevel: 251, observedHealthBonus: 400, enchantmentSlots: [{ candidates: ['chilling'] }] }],
    artifacts: [],
  }
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON' }).fill(JSON.stringify({ version: 5, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored).inventory : undefined
  }, storageKey)).toEqual(inventory)
  const savedInventory = await page.evaluate((key) => localStorage.getItem(key), storageKey)

  await page.evaluate(() => { window.location.hash = '/optimize' })
  const panel = page.getByRole('region', { name: '新しい装備を試す' })
  await panel.getByRole('button', { name: '比較候補を選ぶ' }).click()
  const drawer = page.getByRole('dialog', { name: '比較候補を選ぶ' })
  await drawer.getByRole('button', { name: '防具' }).click()
  await drawer.getByRole('searchbox', { name: '装備を検索' }).fill('Battle Robe')
  await drawer.getByRole('option', { name: /Battle Robe/ }).click()
  await drawer.getByRole('button', { name: '＋ スロットを追加' }).click()
  const enchantmentPicker = page.getByRole('dialog', { name: 'スロット1を追加' })
  await enchantmentPicker.getByRole('searchbox', { name: '日本語名・英語名で検索' }).fill('chilling')
  await enchantmentPicker.getByRole('button', { name: /Chilling/ }).click()
  await drawer.getByRole('button', { name: '比較候補に追加' }).click()
  await expect(panel.locator('.drop-candidate-summary')).toContainText('バトルローブ')

  await panel.getByRole('button', { name: '現在の最良ビルドと比較' }).click()
  await expect(panel.locator('.drop-comparison-status')).toHaveText('仮候補は今回の探索で評価されませんでした。', { timeout: 60_000 })
  await expect(panel.getByRole('alert')).toContainText('MISSING_OBSERVED_ARMOR_HEALTH')
  await expect(panel.locator('.drop-comparison-results')).toHaveCount(0)
  await expect(panel.locator('.drop-comparison-outcome')).toHaveCount(0)
  await expect(panel.locator('.drop-metric-deltas')).toHaveCount(0)
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(savedInventory)
})

test('reports a staged Artifact excluded by Evidence policy as unevaluated', async ({ page }) => {
  const inventory = {
    weapons: [{ instanceId: 'artifact-test-weapon', weaponId: 'double-axe', powerLevel: 251, enchantmentSlots: [{ candidates: ['sharpness'] }] }],
    artifacts: [],
  }
  const strictScenario = { ...DEFAULT_SCENARIO, evidencePolicy: 'high-confidence-only' as const }
  await page.addInitScript((scenario) => {
    localStorage.setItem('minecraft-dungeons-optimizer.scenario-presets.v1', JSON.stringify({ version: 1, presets: [{ id: 'strict', name: '確度条件', scenario }] }))
  }, strictScenario)
  await page.goto('/#/storage')
  await page.getByRole('textbox', { name: 'Inventory JSON' }).fill(JSON.stringify({ version: 5, inventory }))
  await page.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored).inventory : undefined
  }, storageKey)).toEqual(inventory)
  const savedInventory = await page.evaluate((key) => localStorage.getItem(key), storageKey)

  await page.evaluate(() => { window.location.hash = '/optimize' })
  await page.getByRole('radio', { name: /確度の高い情報のみ/ }).check()
  const panel = page.getByRole('region', { name: '新しい装備を試す' })
  await panel.getByRole('button', { name: '比較候補を選ぶ' }).click()
  const drawer = page.getByRole('dialog', { name: '比較候補を選ぶ' })
  await drawer.getByRole('button', { name: 'アーティファクト' }).click()
  await drawer.getByRole('searchbox', { name: '装備を検索' }).fill('Death Cap Mushroom')
  await drawer.getByRole('option', { name: /Death Cap Mushroom/ }).click()
  await drawer.getByRole('button', { name: '比較候補に追加' }).click()

  await panel.getByRole('button', { name: '現在の最良ビルドと比較' }).click()
  await expect(panel.locator('.drop-comparison-status')).toHaveText('仮候補は今回の探索で評価されませんでした。', { timeout: 60_000 })
  await expect(panel.getByRole('alert')).toContainText('Estimated parameter')
  await expect(panel.locator('.drop-comparison-results')).toHaveCount(0)
  await expect(panel.locator('.drop-comparison-outcome')).toHaveCount(0)
  await expect(panel.locator('.drop-metric-deltas')).toHaveCount(0)

  await panel.getByLabel('確度条件', { exact: true }).check()
  await panel.getByRole('button', { name: '選んだ保存条件で比較' }).click()
  await expect(panel.getByRole('status').filter({ hasText: '選んだ保存条件では候補を数値評価できませんでした。' })).toBeVisible({ timeout: 60_000 })
  const savedResults = panel.getByRole('region', { name: '保存済み条件のドロップ比較' })
  await expect(savedResults).toContainText('この条件では候補を数値評価できませんでした。')
  await expect(savedResults.locator('.drop-metric-deltas')).toHaveCount(0)
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(savedInventory)
})

test('retains a bow evaluated using stock from a selected saved condition', async ({ page }) => {
  const inventory = {
    weapons: [{ instanceId: 'ranged-trial-weapon', weaponId: 'double-axe', powerLevel: 251, observedDamagePerHit: 100, enchantmentSlots: [{ candidates: ['critical-hit'] }] }],
    artifacts: [],
  }
  const scenario = { ...DEFAULT_SCENARIO, rangedTimeShare: 0.5, rangedStartingAmmo: 8 }
  await page.addInitScript(({ scenario, inventory, storageKey }) => {
    localStorage.setItem(storageKey, JSON.stringify({ version: 6, inventory }))
    localStorage.setItem('minecraft-dungeons-optimizer.scenario-presets.v1', JSON.stringify({ version: 1, presets: [{ id: 'stocked', name: '開始時に矢8本', scenario }] }))
  }, { scenario, inventory, storageKey })
  await page.goto('/#/optimize')
  const panel = page.getByRole('region', { name: '新しい装備を試す' })
  await panel.getByRole('button', { name: '比較候補を選ぶ' }).click()
  const drawer = page.getByRole('dialog', { name: '比較候補を選ぶ' })
  await drawer.getByRole('button', { name: '遠距離', exact: true }).click()
  await drawer.getByRole('searchbox', { name: '装備を検索' }).fill('Bow')
  await drawer.getByRole('option', { name: /^弓、Bow$/ }).click()
  await drawer.getByRole('button', { name: '比較候補に追加' }).click()

  const editor = page.locator('details.trial-candidate-editor')
  await editor.locator(':scope > summary').click()
  await editor.locator('details.equipment-card > summary').click()
  await editor.getByText('最適化に使う詳しい数値を入力する', { exact: true }).click()
  await editor.getByRole('spinbutton', { name: / damage$/ }).fill('1000')
  await editor.getByRole('spinbutton', { name: / cycle$/ }).fill('1')
  await editor.getByRole('textbox', { name: / 観測メモ$/ }).fill('Synthetic bow for saved scenario test')
  await editor.getByRole('button', { name: '観測値を適用', exact: true }).click()

  await expect(panel.getByRole('button', { name: '現在の最良ビルドと比較' })).toBeDisabled()
  await panel.getByLabel('開始時に矢8本').check()
  await panel.getByRole('button', { name: '選んだ保存条件で比較' }).click()
  await expect(panel.getByRole('status').filter({ hasText: '保存済み条件の比較が完了しました。' })).toBeVisible()
  await panel.getByRole('button', { name: 'この候補をInventoryに追加' }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).inventory.rangedWeapons, storageKey)).toEqual([
    expect.objectContaining({ weaponId: 'bow', observation: { gameVersion: '1.17.0.0', mode: 'uncharged', projectileDamage: 1000, shotCycleSeconds: 1, sourceNote: 'Synthetic bow for saved scenario test' } }),
  ])
})
