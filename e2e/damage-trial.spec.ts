import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const trialTitle = '入手候補と現在の単発比較'
const heldMessage = '入手候補の効果と単発条件を確認してください。'
const rawLabel = '条件付きCustom magnitude（絶対値）'
const hudLabel = '条件付きHUD単発値'
const multiplier = 5.5
const increase = 23

const knife = { instanceId: 'trial-current-knife', weaponId: 'soul-knife', powerLevel: 222, enchantmentSlots: [
  { candidates: ['leeching', 'sharpness', 'gravity'], selected: { enchantmentId: 'leeching', tier: 2 } },
  { candidates: ['prospector', 'chains', 'stunning'], selected: { enchantmentId: 'prospector', tier: 1 } },
  { candidates: ['looting', 'radiance', 'refreshment'], selected: { enchantmentId: 'looting', tier: 1 } },
] } satisfies Inventory['weapons'][number]
const plate = { instanceId: 'trial-current-armor', armorId: 'plate-armor', powerLevel: 224, enchantmentSlots: [
  { candidates: ['deflect', 'food-reserves', 'chilling'], selected: { enchantmentId: 'deflect', tier: 1 } },
  { candidates: ['protection', 'potion-barrier', 'life-boost'], selected: { enchantmentId: 'protection', tier: 2 } },
  { candidates: ['cool-down', 'recycler', 'swiftfooted'], selected: { enchantmentId: 'cool-down', tier: 1 } },
] } satisfies NonNullable<Inventory['armors']>[number]
const secondPlate = { ...plate, instanceId: 'trial-fixed-armor', powerLevel: 227 }

function saved(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), inventoryKey)
}

function metric(row: Locator, label: string) {
  return row.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]')
}

// Independent binary32 arithmetic for a primary Lunge with no other attack effects.
function expectedHit(sharpness: number, target?: { current: number; maximum: number }) {
  const f = Math.fround
  const preModifier = target ? f(1 + f(f(1 - f(target.current / target.maximum)) * 0.5)) : 1
  const channel = sharpness === 0 ? 1 : f(f(1 + f(f(1.1) ** sharpness)) - 1)
  const scaled = f(f(f(1 + multiplier) - 1) * f(f(140 * preModifier) + increase))
  const raw = f(scaled * channel)
  return { raw, hud: Math.floor(f(f(raw * f(0.2)) + 0.5)) }
}

async function expectHit(row: Locator, expected: ReturnType<typeof expectedHit>) {
  await expect(row).toBeVisible()
  const actual = Number((await metric(row, rawLabel).innerText()).replaceAll(',', ''))
  expect(actual).toBeCloseTo(expected.raw, 2)
  await expect(metric(row, hudLabel)).toHaveText(String(expected.hud))
}

async function setup(page: Page, armors: NonNullable<Inventory['armors']>) {
  const inventory = { weapons: [knife], armors, artifacts: [] } satisfies Inventory
  const document = JSON.stringify({ version: 6, inventory }, null, 2)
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
  await spin('DamageIncrease').fill(String(increase))
  await spin('比較用実効係数 M').fill(String(multiplier))
  await select('属性・callback順').selectOption('bounded')
  await damage.getByRole('checkbox', { name: '直接Cue一致でHUDを計算', exact: true }).check()
  await damage.getByRole('checkbox', { name: '指定した条件で比較する', exact: true }).check()
  const item = (id: string) => damage.locator(`[data-damage-candidate="${id}"]`)
  for (const entry of [knife, ...armors]) {
    await item(entry.instanceId).getByRole('checkbox', { name: '対象攻撃効果と有効状態を確認した', exact: true }).check()
  }
  for (const body of armors) {
    await item(body.instanceId).getByRole('checkbox', { name: '他の攻撃寄与なし', exact: true }).check()
  }

  const search = damage.getByRole('button', { name: '単発値で構成を比較', exact: true })
  const builds = damage.locator('[data-damage-build]')
  const opener = damage.getByText('入手候補の近接単発を試す', { exact: true })
  const trial = page.getByRole('region', { name: trialTitle, exact: true })
  async function open() {
    await expect(opener).toBeVisible()
    await expect(trial).toBeHidden()
    await opener.click()
    await expect(trial).toBeVisible()
  }
  return { document, damage, search, builds, opener, open,
    currentHP: spin('対象の現在Health'), maxHP: spin('対象の最大Health'),
    fixedWeapon: select('固定する武器'), fixedArmor: select('固定する防具'),
    weapon: trial.getByRole('combobox', { name: '試す近接武器', exact: true }),
    tier: trial.getByRole('combobox', { name: '候補のSharpness', exact: true }),
    attest: trial.getByRole('checkbox', { name: '通常の金色枠なし・他の選択済み効果なしとして比較する', exact: true }),
    compare: trial.getByRole('button', { name: '入手候補の単発値を比較', exact: true }),
    held: trial.getByText(heldMessage, { exact: true }),
    current: trial.locator('[data-damage-trial-current]'),
    result: trial.locator('[data-damage-trial-result]'),
  }
}

test('requires explicit Sharpness zero and clears the candidate result and confirmation when the Tier changes', async ({ page }) => {
  const view = await setup(page, [plate])
  await expect(view.opener).toHaveCount(0)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  const baseRows = await view.builds.allTextContents()
  await view.open()
  await expect(view.tier).toHaveValue('')
  await view.weapon.selectOption('eternal-knife')
  await view.compare.click()
  await expect(view.held).toBeVisible()
  await expect(view.result).toHaveCount(0)

  await view.tier.selectOption('0')
  await view.attest.check()
  await view.compare.click()
  await expect(view.current).toHaveAttribute('data-damage-trial-current', JSON.stringify([knife.instanceId, plate.instanceId]))
  await expect(view.result).toHaveAttribute('data-damage-trial-result', 'eternal-knife')
  await expectHit(view.current, expectedHit(0))
  await expectHit(view.result, expectedHit(0))

  await view.tier.selectOption('2')
  await expect(view.attest).not.toBeChecked()
  await expect(view.result).toHaveCount(0)
  await view.attest.check()
  await view.compare.click()
  await expectHit(view.current, expectedHit(0))
  await expectHit(view.result, expectedHit(2))
  expect(await view.builds.allTextContents()).toEqual(baseRows)
  expect(await saved(page)).toBe(view.document)
})

test('requires Truthseeker target Health, uses the fixed armor and withdraws the trial with a fixed weapon', async ({ page }) => {
  const view = await setup(page, [plate, secondPlate])
  await view.damage.getByText('武器・防具を固定する', { exact: true }).click()
  await view.fixedArmor.selectOption(secondPlate.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  const baseRows = await view.builds.allTextContents()
  await view.open()
  await view.weapon.selectOption('truthseeker')
  await view.tier.selectOption('0')
  await view.attest.check()
  await view.compare.click()
  await expect(view.held).toBeVisible()
  await expect(view.result).toHaveCount(0)

  const target = { current: 31, maximum: 79 }
  await view.currentHP.fill(String(target.current))
  await view.maxHP.fill(String(target.maximum))
  await expect(view.opener).toHaveCount(0)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await view.open()
  await expect(view.attest).not.toBeChecked()
  await expect(view.result).toHaveCount(0)
  await view.weapon.selectOption('truthseeker')
  await view.tier.selectOption('0')
  await view.attest.check()
  await view.compare.click()
  await expect(view.current).toHaveAttribute('data-damage-trial-current', JSON.stringify([knife.instanceId, secondPlate.instanceId]))
  await expect(view.result).toHaveAttribute('data-damage-trial-result', 'truthseeker')
  await expectHit(view.current, expectedHit(0))
  await expectHit(view.result, expectedHit(0, target))
  expect(await view.builds.allTextContents()).toEqual(baseRows)

  await view.fixedWeapon.selectOption(knife.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await expect(view.opener).toHaveCount(0)
  await expect(view.result).toHaveCount(0)
  expect(await saved(page)).toBe(view.document)
})
