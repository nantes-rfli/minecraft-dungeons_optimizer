import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const hitLabel = '条件付きCustom magnitude（絶対値）'
const noAlternatives = '除外後に比較できる構成がありません。'

function knife(instanceId: string, powerLevel: number, tier: EnchantmentTier): Inventory['weapons'][number] {
  return { instanceId, weaponId: 'soul-knife', powerLevel, enchantmentSlots: [
    { candidates: ['sharpness', 'looting', 'gravity'], selected: { enchantmentId: 'sharpness', tier } },
    { candidates: ['leeching', 'chains', 'radiance'], selected: { enchantmentId: 'leeching', tier: 1 } },
    { candidates: ['prospector', 'refreshment', 'stunning'], selected: { enchantmentId: 'prospector', tier: 1 } },
  ] }
}

const a = knife('exclude-knife-a', 202, 3)
const b = knife('exclude-knife-b', 205, 3)
const c = knife('exclude-knife-c', 207, 1)
const body = { instanceId: 'exclude-plate-fixed', armorId: 'plate-armor', powerLevel: 218, enchantmentSlots: [
  { candidates: ['deflect', 'food-reserves', 'chilling'], selected: { enchantmentId: 'deflect', tier: 1 } },
  { candidates: ['protection', 'potion-barrier', 'life-boost'], selected: { enchantmentId: 'protection', tier: 2 } },
  { candidates: ['cool-down', 'recycler', 'swiftfooted'], selected: { enchantmentId: 'cool-down', tier: 1 } },
] } satisfies NonNullable<Inventory['armors']>[number]
const otherBody = { ...body, instanceId: 'exclude-plate-outside', powerLevel: 221 }

function savedInventory(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), inventoryKey)
}

function metric(container: Locator, label: string) {
  return container.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]')
}

async function setup(page: Page, inventory: Inventory) {
  const document = JSON.stringify({ version: 6, inventory }, null, 2)
  await page.addInitScript(({ key, document }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, document)
  }, { key: inventoryKey, document })
  await page.goto('/#/purpose/inventory')
  await page.getByRole('region', { name: '用途から候補を探す', exact: true })
    .getByRole('combobox', { name: '用途', exact: true }).selectOption('weapon-damage')
  const damage = page.getByRole('region', { name: '単発ダメージの構成比較', exact: true })
  const select = (name: string) => damage.getByRole('combobox', { name, exact: true })
  const m = damage.getByRole('spinbutton', { name: '比較用実効係数 M', exact: true })
  await select('評価経路').selectOption('melee')
  await select('対象のEnchant判定').selectOption('normal')
  await damage.getByRole('spinbutton', { name: 'DamageIncrease', exact: true }).fill('17')
  await m.fill('6.5')
  await select('属性・callback順').selectOption('bounded')
  await damage.getByRole('checkbox', { name: '指定した条件で比較する', exact: true }).check()
  const damageCandidate = (id: string) => damage.locator(`[data-damage-candidate="${id}"]`)
  for (const item of [...inventory.weapons, ...(inventory.armors ?? [])]) {
    await damageCandidate(item.instanceId).getByRole('checkbox', { name: '対象攻撃効果と有効状態を確認した', exact: true }).check()
  }
  for (const item of inventory.armors ?? []) {
    await damageCandidate(item.instanceId).getByRole('checkbox', { name: '他の攻撃寄与なし', exact: true }).check()
  }
  const search = damage.getByRole('button', { name: '単発値で構成を比較', exact: true })
  const builds = damage.locator('[data-damage-build]')
  const build = (weapon: string, armor: string) => damage.locator(`[data-damage-build='${JSON.stringify([weapon, armor])}']`)
  const opener = damage.getByText('複数の装備を除いた場合を比較', { exact: true })
  const region = page.getByRole('region', { name: '除外前後の単発比較', exact: true })
  const compare = region.getByRole('button', { name: '除外後の構成を比較', exact: true })
  const before = region.locator('[data-damage-exclusion-before]')
  const after = region.locator('[data-damage-exclusion-after]')
  const toggle = (id: string) => region.getByRole('checkbox', { name: new RegExp(`${id}$`) })
  const expectCounts = async (side: '除外前' | '除外後', known: number) => {
    const counts = region.getByLabel(`${side}の構成件数`, { exact: true })
    await expect(metric(counts, '合法な構成')).toHaveText(String(known))
    await expect(metric(counts, '比較した構成')).toHaveText(String(known))
  }
  async function open() {
    await expect(opener).toBeVisible()
    await expect(region).toBeHidden()
    await opener.click()
    await expect(region).toBeVisible()
  }
  return { document, damage, m, search, builds, build, opener, region, compare, before, after, toggle, expectCounts, open }
}

test('removing one of two tied copies preserves the top hit and removing both reveals the lower result', async ({ page }) => {
  const view = await setup(page, { weapons: [a, b, c], armors: [body], artifacts: [] })
  await expect(view.opener).toHaveCount(0)
  await view.search.click()
  await expect(view.builds).toHaveCount(3)
  const original = await view.builds.allTextContents()
  const high = await metric(view.build(a.instanceId, body.instanceId), hitLabel).innerText()
  const tied = await metric(view.build(b.instanceId, body.instanceId), hitLabel).innerText()
  const lower = await metric(view.build(c.instanceId, body.instanceId), hitLabel).innerText()
  expect(high).toBe(tied)
  expect(Number(lower)).toBeLessThan(Number(high))

  await view.open()
  await expect(view.compare).toBeDisabled()
  await expect(view.region.locator('[data-damage-exclusion-candidate]')).toHaveCount(4)
  await view.toggle(a.instanceId).check()
  await expect(view.compare).toBeEnabled()
  await view.compare.click()
  await view.expectCounts('除外前', 3)
  await view.expectCounts('除外後', 2)
  await expect(view.before).toHaveAttribute('data-damage-exclusion-before', JSON.stringify([a.instanceId, body.instanceId]))
  await expect(view.after).toHaveAttribute('data-damage-exclusion-after', JSON.stringify([b.instanceId, body.instanceId]))
  await expect(metric(view.before, hitLabel)).toHaveText(high)
  await expect(metric(view.after, hitLabel)).toHaveText(tied)

  await view.toggle(b.instanceId).check()
  await expect(view.before).toHaveCount(0)
  await expect(view.after).toHaveCount(0)
  await view.compare.click()
  await view.expectCounts('除外前', 3)
  await view.expectCounts('除外後', 1)
  await expect(view.after).toHaveAttribute('data-damage-exclusion-after', JSON.stringify([c.instanceId, body.instanceId]))
  await expect(metric(view.after, hitLabel)).toHaveText(lower)
  expect(await view.builds.allTextContents()).toEqual(original)
  expect(await savedInventory(page)).toBe(view.document)
})

test('excluding the fixed armor holds the result empty and a new base scenario clears the exclusion', async ({ page, context }) => {
  const inventory = { weapons: [a], armors: [body, otherBody], artifacts: [] } satisfies Inventory
  const view = await setup(page, inventory)
  await view.damage.getByText('武器・防具を固定する', { exact: true }).click()
  await view.damage.getByRole('combobox', { name: '固定する防具', exact: true }).selectOption(body.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  const original = await view.builds.allTextContents()

  await view.open()
  await expect(view.region.locator('[data-damage-exclusion-candidate]')).toHaveCount(2)
  await expect(view.toggle(otherBody.instanceId)).toHaveCount(0)
  await view.toggle(body.instanceId).check()
  await view.compare.click()
  await view.expectCounts('除外前', 1)
  await view.expectCounts('除外後', 0)
  await expect(view.before).toHaveAttribute('data-damage-exclusion-before', JSON.stringify([a.instanceId, body.instanceId]))
  await expect(view.region.getByRole('status').filter({ hasText: noAlternatives })).toBeVisible()
  await expect(view.after).toHaveCount(0)
  expect(await view.builds.allTextContents()).toEqual(original)
  expect(await savedInventory(page)).toBe(view.document)

  await view.m.fill('7.25')
  await expect(view.opener).toHaveCount(0)
  await expect(view.after).toHaveCount(0)
  await expect(view.builds).toHaveCount(0)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await view.open()
  await expect(view.toggle(body.instanceId)).not.toBeChecked()
  await expect(view.compare).toBeDisabled()
  await view.toggle(body.instanceId).check()
  await view.compare.click()
  await expect(view.region.getByRole('status').filter({ hasText: noAlternatives })).toBeVisible()

  const replacement = { version: 6, inventory: { ...inventory, armors: [{ ...body, powerLevel: 223 }, otherBody] } }
  const editor = await context.newPage()
  await editor.goto('/#/storage')
  await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify(replacement))
  await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect.poll(async () => JSON.parse((await savedInventory(page))!)).toEqual(replacement)
  await editor.close()
  await expect(view.opener).toHaveCount(0)
  await expect(view.before).toHaveCount(0)
  await expect(view.builds).toHaveCount(0)
})
