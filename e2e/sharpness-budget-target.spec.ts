import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const openerLabel = '目標を満たす強化案を探す'
const regionLabel = '単発目標と強化ポイント'
const noProvenResult = '確認した案には目標を確実に満たす構成がありません。'

const first = { instanceId: 'budget-target-fresh', weaponId: 'soul-knife', powerLevel: 207, enchantmentSlots: [
  { candidates: ['sharpness', 'looting', 'gravity'] },
  { candidates: ['leeching', 'chains', 'radiance'], selected: { enchantmentId: 'leeching', tier: 1 } },
  { candidates: ['prospector', 'refreshment', 'stunning'], selected: { enchantmentId: 'prospector', tier: 1 } },
] } satisfies Inventory['weapons'][number]
const second = { ...first, instanceId: 'budget-target-tier-one', powerLevel: 209, enchantmentSlots: [
  { candidates: ['sharpness', 'looting', 'gravity'], selected: { enchantmentId: 'sharpness', tier: 1 } },
  first.enchantmentSlots[1]!, first.enchantmentSlots[2]!,
] } satisfies Inventory['weapons'][number]
const incomplete = { ...first, instanceId: 'budget-target-incomplete', powerLevel: 211, enchantmentSlots: [
  { candidates: ['sharpness', 'looting'] }, first.enchantmentSlots[1]!, first.enchantmentSlots[2]!,
] } satisfies Inventory['weapons'][number]
const plate = { instanceId: 'budget-target-plate-a', armorId: 'plate-armor', powerLevel: 218, enchantmentSlots: [
  { candidates: ['deflect', 'food-reserves', 'chilling'], selected: { enchantmentId: 'deflect', tier: 1 } },
  { candidates: ['protection', 'potion-barrier', 'life-boost'], selected: { enchantmentId: 'protection', tier: 2 } },
  { candidates: ['cool-down', 'recycler', 'swiftfooted'], selected: { enchantmentId: 'cool-down', tier: 1 } },
] } satisfies NonNullable<Inventory['armors']>[number]
const otherPlate = { ...plate, instanceId: 'budget-target-plate-b', powerLevel: 225 }

function saved(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), inventoryKey)
}

function metric(row: Locator, label: string) {
  return row.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]')
}

async function setup(page: Page, weapons: Inventory['weapons'], confirmedArmorIds: readonly string[], directCue: boolean) {
  const armors = [plate, otherPlate]
  const document = JSON.stringify({ version: 6, inventory: { weapons, armors, artifacts: [] } }, null, 2)
  await page.addInitScript(({ key, document }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, document)
  }, { key: inventoryKey, document })
  await page.goto('/#/purpose/inventory')
  await page.getByRole('region', { name: '用途から候補を探す', exact: true })
    .getByRole('combobox', { name: '用途', exact: true }).selectOption('weapon-damage')
  const damage = page.getByRole('region', { name: '単発ダメージの構成比較', exact: true })
  const select = (name: string) => damage.getByRole('combobox', { name, exact: true })
  const spin = (name: string) => damage.getByRole('spinbutton', { name, exact: true })
  await select('評価経路').selectOption('melee')
  await select('対象のEnchant判定').selectOption('normal')
  await spin('DamageIncrease').fill('0')
  await spin('比較用実効係数 M').fill('5')
  await select('属性・callback順').selectOption('bounded')
  if (directCue) await damage.getByRole('checkbox', { name: '直接Cue一致でHUDを計算', exact: true }).check()
  await damage.getByRole('checkbox', { name: '指定した条件で比較する', exact: true }).check()
  const item = (id: string) => damage.locator(`[data-damage-candidate="${id}"]`)
  const attest = (id: string) => item(id).getByRole('checkbox', { name: '対象攻撃効果と有効状態を確認した', exact: true }).check()
  for (const entry of weapons) await attest(entry.instanceId)
  for (const id of confirmedArmorIds) {
    await attest(id)
    await item(id).getByRole('checkbox', { name: '他の攻撃寄与なし', exact: true }).check()
  }

  const search = damage.getByRole('button', { name: '単発値で構成を比較', exact: true })
  const builds = damage.locator('[data-damage-build]')
  const pair = page.getByRole('region', { name: 'Sharpness強化の単発比較', exact: true })
  const opener = damage.getByText(openerLabel, { exact: true })
  const region = page.getByRole('region', { name: regionLabel, exact: true })
  const results = region.locator('[data-sharpness-target-build]')
  const points = region.getByRole('spinbutton', { name: '強化に使えるポイント', exact: true })
  const target = region.getByRole('spinbutton', { name: '単発の目標値', exact: true })
  const armor = region.getByRole('combobox', { name: '目標比較に使う防具', exact: true })
  async function open() {
    await expect(opener).toBeVisible()
    await expect(region).toBeHidden()
    await opener.click()
    await expect(region).toBeVisible()
  }
  return { document, damage, search, builds, pair, opener, open, armor, points, target, results,
    fixedWeapon: select('固定する武器'), fixedArmor: select('固定する防具'),
    example: (id: string, cost: number) => results.and(region.locator(`[data-sharpness-target-build="${id}"][data-sharpness-target-points="${cost}"]`)),
    selected: (id: string) => region.locator(`[data-sharpness-target-weapon="${id}"]`).getByRole('checkbox'),
    minimum: metric(region.getByLabel('単発目標の探索件数', { exact: true }), '確認できた最小追加ポイント'),
    submit: region.getByRole('button', { name: '目標に届く案を探す', exact: true }),
    unavailable: region.getByText(noProvenResult, { exact: true }),
  }
}

test('finds the least added points for a HUD target, preserves zero-cost ties and keeps the original comparisons', async ({ page }) => {
  const view = await setup(page, [first, second], [plate.instanceId], true)
  await expect(view.opener).toHaveCount(0)
  await view.search.click()
  await expect(view.builds).toHaveCount(2)
  const baseRows = await view.builds.allTextContents()
  const pairRows = view.pair.locator('[data-sharpness-plan-points]')
  await view.pair.getByRole('combobox', { name: '強化を比較する武器', exact: true }).selectOption(first.instanceId)
  await view.pair.getByRole('combobox', { name: '比較相手の防具', exact: true }).selectOption(plate.instanceId)
  await view.pair.getByRole('spinbutton', { name: '使用可能なEnchantポイント', exact: true }).fill('3')
  await view.pair.getByRole('checkbox', { name: '候補枠・選択済みTier・金色枠と、使用できるポイントを確認した', exact: true }).check()
  await view.pair.getByRole('button', { name: '予算内の強化案を比較', exact: true }).click()
  await expect(pairRows).toHaveCount(3)
  const originalPair = await pairRows.allTextContents()

  await view.open()
  await expect(view.armor.locator(`option[value="${otherPlate.instanceId}"]`)).toHaveCount(0)
  await view.armor.selectOption(plate.instanceId)
  await view.points.fill('4')
  await view.target.fill('160')
  await view.selected(first.instanceId).check()
  await view.selected(second.instanceId).check()
  await view.submit.click()
  await expect(view.minimum).toHaveText('2')
  await expect(view.results).toHaveCount(1)
  await expect(view.example(second.instanceId, 2)).toBeVisible()

  await view.selected(second.instanceId).uncheck()
  await expect(view.results).toHaveCount(0)
  await view.submit.click()
  await expect(view.minimum).toHaveText('3')
  await expect(view.results).toHaveCount(1)
  await expect(view.example(first.instanceId, 3)).toBeVisible()

  await view.target.fill('140')
  await expect(view.results).toHaveCount(0)
  await view.selected(first.instanceId).check()
  await view.selected(second.instanceId).check()
  await view.submit.click()
  await expect(view.minimum).toHaveText('0')
  await expect(view.results).toHaveCount(2)
  await expect(view.example(first.instanceId, 0)).toBeVisible()
  await expect(view.example(second.instanceId, 0)).toBeVisible()

  await view.target.fill('185')
  await view.selected(first.instanceId).check()
  await view.selected(second.instanceId).check()
  await view.submit.click()
  await expect(view.unavailable).toBeVisible()
  await expect(view.results).toHaveCount(0)
  expect(await view.builds.allTextContents()).toEqual(baseRows)
  expect(await pairRows.allTextContents()).toEqual(originalPair)
  expect(await saved(page)).toBe(view.document)
})

test('keeps an inherited fixed armor, withholds upgrades for incomplete slots and hides the search with a fixed weapon', async ({ page }) => {
  const view = await setup(page, [incomplete], [plate.instanceId, otherPlate.instanceId], false)
  await view.damage.getByText('武器・防具を固定する', { exact: true }).click()
  await view.fixedArmor.selectOption(otherPlate.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await view.open()
  await expect(view.armor).toHaveValue(otherPlate.instanceId)
  await expect(view.armor).toBeDisabled()
  await view.points.fill('3')
  await view.target.fill('800.25')
  await view.selected(incomplete.instanceId).check()
  await view.submit.click()
  await expect(view.unavailable).toBeVisible()
  await expect(view.results).toHaveCount(0)

  await view.target.fill('699.5')
  await view.selected(incomplete.instanceId).check()
  await view.submit.click()
  await expect(view.minimum).toHaveText('0')
  await expect(view.example(incomplete.instanceId, 0)).toBeVisible()

  await view.fixedWeapon.selectOption(incomplete.instanceId)
  await expect(view.results).toHaveCount(0)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await expect(view.opener).toHaveCount(0)
  expect(await saved(page)).toBe(view.document)
})
