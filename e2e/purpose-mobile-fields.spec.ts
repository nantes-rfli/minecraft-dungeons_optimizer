import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const ownedArmorId = 'owned-armor-for-the-fixed-single-hit-comparison'
const inventory = {
  weapons: [{ instanceId: 'owned-soul-knife', weaponId: 'soul-knife', powerLevel: 211, enchantmentSlots: [] }],
  armors: [{ instanceId: ownedArmorId, armorId: 'plate-armor', powerLevel: 221, enchantmentSlots: [] }],
  artifacts: [],
} satisfies Inventory

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() =>
    Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
  )).toBeLessThanOrEqual(0)
}

async function expectSelectFits(select: Locator) {
  await expect(select).toBeVisible()
  await expect(select).toBeEnabled()
  await expect.poll(() => select.evaluate((element) => {
    const { left, right } = element.getBoundingClientRect()
    return left >= 0 && right <= window.innerWidth && right > left
  })).toBe(true)
}

for (const width of [390, 1280]) {
  test(`keeps named equipment choices usable within a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const document = JSON.stringify({ version: 6, inventory }, null, 2)
    await page.addInitScript(({ key, document }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, document)
    }, { key: inventoryKey, document })
    await page.goto('/#/purpose/inventory')

    const trial = page.getByRole('region', { name: '入手候補を試す', exact: true })
    const trialSelect = trial.getByRole('combobox', { name: '入手候補', exact: true })
    const trialId = 'armor:sturdy-shulker-armor'
    await expect(trialSelect.locator(`option[value="${trialId}"]`)).toHaveText('頑丈なシュルカーアーマー · Sturdy Shulker Armor')
    await expectSelectFits(trialSelect)
    await expectNoHorizontalOverflow(page)
    await trialSelect.focus()
    await expect(trialSelect).toBeFocused()
    await trialSelect.selectOption(trialId)
    await expect(trialSelect).toHaveValue(trialId)
    await expect(trial.getByRole('button', { name: 'この入手候補を評価', exact: true })).toBeVisible()
    await expectSelectFits(trialSelect)
    await expectNoHorizontalOverflow(page)

    const owned = page.getByRole('region', { name: '用途から候補を探す', exact: true })
    await owned.getByRole('combobox', { name: '用途', exact: true }).selectOption('weapon-damage')
    const damage = page.getByRole('region', { name: '単発ダメージの構成比較', exact: true })
    const armorSelect = damage.getByRole('combobox', { name: '固定する防具', exact: true })
    await expect(armorSelect).toBeHidden()
    await damage.getByText('武器・防具を固定する', { exact: true }).click()
    await expect(armorSelect.locator(`option[value="${ownedArmorId}"]`))
      .toHaveText(`プレートアーマー · Power 221 · ${ownedArmorId}`)
    await expectSelectFits(armorSelect)
    await expectNoHorizontalOverflow(page)
    await armorSelect.focus()
    await expect(armorSelect).toBeFocused()
    await armorSelect.selectOption(ownedArmorId)
    await expect(armorSelect).toHaveValue(ownedArmorId)
    await expectSelectFits(armorSelect)
    await expectNoHorizontalOverflow(page)

    expect(await page.evaluate((key) => localStorage.getItem(key), inventoryKey)).toBe(document)
  })
}
