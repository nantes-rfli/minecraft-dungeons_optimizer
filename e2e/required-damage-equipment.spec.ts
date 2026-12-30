import { expect, test, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const staleMessage = '所持装備が更新されました。固定する装備を選び直してください。'

function chosen(enchantmentId: string, tier: EnchantmentTier, alternatives: readonly [string, string]) {
  return { candidates: [enchantmentId, ...alternatives], selected: { enchantmentId, tier } }
}

const low = { instanceId: 'fixed-knife-a', weaponId: 'soul-knife', powerLevel: 179, enchantmentSlots: [
  chosen('sharpness', 1, ['gravity', 'radiance']), chosen('leeching', 2, ['looting', 'chains']), chosen('prospector', 1, ['stunning', 'refreshment']),
] } satisfies Inventory['weapons'][number]
const high = { ...low, instanceId: 'fixed-knife-b', powerLevel: 188, enchantmentSlots: [
  chosen('sharpness', 2, ['gravity', 'radiance']), chosen('leeching', 1, ['looting', 'chains']), chosen('prospector', 1, ['stunning', 'refreshment']),
] } satisfies Inventory['weapons'][number]
const left = { instanceId: 'fixed-plate-a', armorId: 'plate-armor', powerLevel: 191, enchantmentSlots: [
  chosen('deflect', 1, ['food-reserves', 'chilling']), chosen('cool-down', 2, ['swiftfooted', 'recycler']), chosen('protection', 1, ['potion-barrier', 'life-boost']),
] } satisfies NonNullable<Inventory['armors']>[number]
const right = { ...left, instanceId: 'fixed-plate-b', powerLevel: 193 }
const inventory: Inventory = { weapons: [low, high], armors: [left, right], artifacts: [] }

function stored(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), inventoryKey)
}

async function prepare(page: Page) {
  const document = JSON.stringify({ version: 6, inventory }, null, 2)
  await page.addInitScript(({ key, document }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, document)
  }, { key: inventoryKey, document })
  await page.goto('/#/purpose/inventory')
  await page.getByRole('region', { name: '用途から候補を探す', exact: true })
    .getByRole('combobox', { name: '用途', exact: true }).selectOption('weapon-damage')

  const panel = page.getByRole('region', { name: '単発ダメージの構成比較', exact: true })
  await panel.getByRole('combobox', { name: '評価経路', exact: true }).selectOption('melee')
  await panel.getByRole('combobox', { name: '対象のEnchant判定', exact: true }).selectOption('normal')
  await panel.getByRole('spinbutton', { name: 'DamageIncrease', exact: true }).fill('13')
  await panel.getByRole('spinbutton', { name: '比較用実効係数 M', exact: true }).fill('6.75')
  await panel.getByRole('combobox', { name: '属性・callback順', exact: true }).selectOption('bounded')
  await panel.getByRole('checkbox', { name: '指定した条件で比較する', exact: true }).check()

  const candidate = (id: string) => panel.locator(`[data-damage-candidate="${id}"]`)
  const attest = async (id: string) => {
    await candidate(id).getByRole('checkbox', { name: '対象攻撃効果と有効状態を確認した', exact: true }).check()
  }
  const attestArmor = async (id: string) => {
    await attest(id)
    await candidate(id).getByRole('checkbox', { name: '他の攻撃寄与なし', exact: true }).check()
  }
  const openScope = panel.getByText('武器・防具を固定する', { exact: true })
  const weapon = panel.getByRole('combobox', { name: '固定する武器', exact: true })
  const armor = panel.getByRole('combobox', { name: '固定する防具', exact: true })
  const submit = panel.getByRole('button', { name: '単発値で構成を比較', exact: true })
  const summary = panel.getByLabel('単発構成比較件数', { exact: true })
  const builds = panel.locator('[data-damage-build]')
  const pairs = () => builds.evaluateAll((rows) => rows.map((row) => JSON.parse(row.getAttribute('data-damage-build')!) as string[]))
  const expectCounts = async (legal: number, compared: number) => {
    await expect(summary.getByText('合法な装備組み合わせ', { exact: true }).locator('xpath=following-sibling::dd[1]')).toHaveText(String(legal))
    await expect(summary.getByText('比較した構成', { exact: true }).locator('xpath=following-sibling::dd[1]')).toHaveText(String(compared))
    await expect(builds).toHaveCount(compared)
  }

  const plan = page.getByRole('region', { name: 'Sharpness強化の単発比較', exact: true })
  return { document, panel, candidate, attest, attestArmor, openScope, weapon, armor, submit, summary, builds, pairs, expectCounts,
    planWeapon: plan.getByRole('combobox', { name: '強化を比較する武器', exact: true }),
    planArmor: plan.getByRole('combobox', { name: '比較相手の防具', exact: true }),
    planBudget: plan.getByRole('spinbutton', { name: '使用可能なEnchantポイント', exact: true }),
    planAttestation: plan.getByRole('checkbox', { name: '候補枠・選択済みTier・金色枠と、使用できるポイントを確認した', exact: true }),
    planSubmit: plan.getByRole('button', { name: '予算内の強化案を比較', exact: true }),
    planRows: plan.locator('[data-sharpness-plan-points]'),
  }
}

test('limits the reported combinations to one exact slot and then a pair without carrying over a paid plan', async ({ page }) => {
  const view = await prepare(page)
  await view.attest(low.instanceId)
  await view.attest(high.instanceId)
  await view.attestArmor(left.instanceId)
  await view.attestArmor(right.instanceId)
  await expect(view.openScope).toBeVisible()
  await expect(view.weapon).toBeHidden()
  await view.submit.click()
  await view.expectCounts(4, 4)
  const all = await view.pairs()
  const expectedPairs = [[low, left], [low, right], [high, left], [high, right]] as const
  expect(all.map((pair) => pair.join(':')).sort()).toEqual(
    expectedPairs.map(([weapon, armor]) => `${weapon.instanceId}:${armor.instanceId}`).sort(),
  )

  await view.planWeapon.selectOption(low.instanceId)
  await view.planArmor.selectOption(left.instanceId)
  await view.planBudget.fill('5')
  await view.planAttestation.check()
  await view.planSubmit.click()
  await expect(view.planRows.filter({ hasText: '追加 5 ポイント' })).toBeVisible()

  await view.openScope.click()
  await expect(view.weapon).toHaveValue('')
  await expect(view.armor).toHaveValue('')
  await view.weapon.selectOption(high.instanceId)
  await expect(view.builds).toHaveCount(0)
  await view.submit.click()
  await view.expectCounts(2, 2)
  expect(await view.pairs()).toEqual(all.filter(([weapon]) => weapon === high.instanceId))
  await expect(view.planWeapon).toHaveValue(high.instanceId)
  await expect(view.planArmor).toHaveValue('')
  await expect(view.planBudget).toHaveValue('')
  await expect(view.planAttestation).not.toBeChecked()
  await expect(view.planRows).toHaveCount(0)

  await view.armor.selectOption(right.instanceId)
  await expect(view.builds).toHaveCount(0)
  await view.submit.click()
  await view.expectCounts(1, 1)
  expect(await view.pairs()).toEqual([[high.instanceId, right.instanceId]])
  await expect(view.planWeapon).toHaveValue(high.instanceId)
  await expect(view.planArmor).toHaveValue(right.instanceId)
  await expect(view.planRows).toHaveCount(0)
  expect(await stored(page)).toBe(view.document)
})

test('holds an unconfirmed fixed copy and requires a fresh scope even when the updated copy reuses its ID', async ({ page, context }) => {
  const view = await prepare(page)
  await view.attest(low.instanceId)
  await view.attestArmor(left.instanceId)
  await view.attestArmor(right.instanceId)
  await view.openScope.click()
  await view.weapon.selectOption(high.instanceId)
  await view.armor.selectOption(right.instanceId)
  await view.submit.click()
  await view.expectCounts(1, 0)
  await expect(view.panel.locator(`[data-damage-held="${high.instanceId}"]`)).toBeVisible()
  await view.attest(high.instanceId)
  await view.submit.click()
  await view.expectCounts(1, 1)
  expect(await view.pairs()).toEqual([[high.instanceId, right.instanceId]])
  expect(await stored(page)).toBe(view.document)

  const changed = { ...high, powerLevel: 197 }
  const document = { version: 6, inventory: { ...inventory, weapons: [low, changed] } }
  const editor = await context.newPage()
  await editor.goto('/#/storage')
  await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify(document))
  await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(async () => JSON.parse((await stored(page))!)).toEqual(document)
  await editor.close()
  await expect(view.candidate(high.instanceId)).toContainText('Power 197')
  await expect(view.panel.getByText(staleMessage, { exact: true })).toBeVisible()
  await expect(view.builds).toHaveCount(0)
  const updatedStorage = await stored(page)

  await view.attest(low.instanceId)
  await view.attest(high.instanceId)
  await view.attestArmor(left.instanceId)
  await view.attestArmor(right.instanceId)
  if (await view.submit.isEnabled()) await view.submit.click()
  await expect(view.builds).toHaveCount(0)
  await expect(view.panel.getByText(staleMessage, { exact: true })).toBeVisible()

  await view.weapon.selectOption('')
  await view.weapon.selectOption(high.instanceId)
  await view.armor.selectOption('')
  await view.armor.selectOption(right.instanceId)
  await expect(view.builds).toHaveCount(0)
  await view.submit.click()
  await view.expectCounts(1, 1)
  expect(await view.pairs()).toEqual([[high.instanceId, right.instanceId]])
  await expect(view.builds.first()).toContainText('Power 197')
  expect(await stored(page)).toBe(updatedStorage)
})
