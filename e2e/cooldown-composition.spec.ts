import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const panelTitle = 'ArtifactのCooldown構成比較'
const itemConfirmation = '対象Cooldown効果と有効状態を確認した'
const modelConfirmation = '指定した条件で比較する'
const neutralCondition = '固有・未記録のCooldown寄与なし'
const standardCondition = '標準−40%固有効果が1件有効、他のCooldown寄与なし'
type Armor = NonNullable<Inventory['armors']>[number]
type Order = 'guard-first' | 'enchant-first' | 'bounded'

function coolingArmor(instanceId: string, armorId: 'mercenary-armor' | 'guard-s-armor' | 'battle-robe',
  powerLevel: number, tiers: readonly EnchantmentTier[] = [],
  extras: Pick<Armor, 'gilded' | 'research'> = {},
): Armor {
  const slots = [
    ['cool-down', 'deflect', 'thorns'],
    ['cool-down', 'burning', 'chilling'],
    ['cool-down', 'swiftfooted', 'potion-barrier'],
  ]
  const neutral = ['deflect', 'burning', 'swiftfooted']
  // Match existing v6 serialization order. Unselected Cool Down alternatives
  // are intentionally retained in each saved current slot.
  return {
    instanceId, armorId, powerLevel,
    enchantmentSlots: slots.map((candidates, index) => ({
      candidates,
      selected: { enchantmentId: tiers[index] === undefined ? neutral[index]! : 'cool-down', tier: tiers[index] ?? 1 },
    })),
    ...(extras.gilded ? { gilded: extras.gilded } : {}),
    ...(extras.research ? { research: extras.research } : {}),
    isFavorite: true, notes: 'Synthetic Cooldown composition case',
  }
}
function artifact(instanceId: string, catalogId: string, powerLevel: number): NonNullable<Inventory['catalogItems']>[number] {
  return { instanceId, category: 'artifact', catalogId, powerLevel }
}
const boots = artifact('owned-speed-boots', 'boots-of-swiftness', 151)
const gong = artifact('owned-gong', 'gong-of-weakening', 152)
const harvester = artifact('owned-harvester', 'harvester', 153)
const rod = artifact('owned-lightning-rod', 'lightning-rod', 154)
const seeds = artifact('owned-corrupted-seeds', 'corrupted-seeds', 155)

async function seed(page: Page, inventory: Inventory) {
  const document = JSON.stringify({ version: 6, inventory }, null, 2)
  await page.addInitScript(({ key, document }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, document)
  }, { key: inventoryKey, document })
  return document
}

function readDocument(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), inventoryKey)
}

async function openComposition(page: Page, initialPurpose = 'artifact-use') {
  const owned = page.getByRole('region', { name: '用途から候補を探す', exact: true })
  const purpose = owned.getByRole('combobox', { name: '用途', exact: true })
  await purpose.selectOption(initialPurpose)
  const panel = page.getByRole('region', { name: panelTitle, exact: true })
  await expect(panel.getByRole('heading', { name: panelTitle, exact: true })).toBeVisible()
  const target = panel.getByRole('combobox', { name: '目標Artifact', exact: true })
  const order = panel.getByRole('combobox', { name: '属性記録順', exact: true })
  const override = panel.getByRole('spinbutton', { name: /Cooldown override/ })
  const maximum = panel.getByRole('spinbutton', { name: '比較の上限秒数（任意）', exact: true })
  const model = panel.getByRole('checkbox', { name: modelConfirmation, exact: true })
  const search = panel.getByRole('button', { name: 'Cooldownで構成を比較', exact: true })
  const candidate = (id: string) => panel.locator('[data-cooldown-candidate="' + id + '"]')
  const confirmation = (id: string) => candidate(id).getByRole('checkbox', { name: itemConfirmation, exact: true })
  const baseConfirmation = (armor: Armor) => candidate(armor.instanceId).getByRole('checkbox', {
    name: armor.armorId === 'mercenary-armor' ? neutralCondition : standardCondition, exact: true,
  })
  const builds = panel.locator('[data-cooldown-build]')
  return {
    owned, purpose, panel, target, order, override, maximum, model, search, candidate, confirmation, baseConfirmation, builds,
    summary: panel.getByLabel('Cooldown構成比較件数', { exact: true }),
    build: (id: string) => panel.locator("[data-cooldown-build*='" + JSON.stringify(id) + "']"),
    held: (id: string) => panel.locator('[data-cooldown-held="' + id + '"]'),
    retention: (id: string) => candidate(id).getByText('条件付きの保持理由', { exact: true }),
    confirmArmor: async (...armors: Armor[]) => {
      for (const armor of armors) {
        await confirmation(armor.instanceId).check()
        await baseConfirmation(armor).check()
      }
    },
    confirmArtifact: async (...ids: string[]) => {
      for (const id of ids) await confirmation(id).check()
    },
    configure: async ({ artifact = 'boots-of-swiftness', ordering = 'guard-first' as Order,
      overrideValue = '0', maximumValue = '' } = {}) => {
      await target.selectOption(artifact)
      await order.selectOption(ordering)
      await override.fill(overrideValue)
      await maximum.fill(maximumValue)
      await model.check()
    },
  }
}

function metric(section: Locator, label: string) {
  return section.locator('dt').filter({ hasText: new RegExp('^' + label + '$') }).locator('xpath=following-sibling::dd[1]')
}

// Independent nominal arithmetic from the public Product contract. JS Math.pow
// is double precision, so a small tolerance allows rounding differences from
// the native binary32 powf at non-boundary assertions.
function nominalCooldown(base: number, level: number, standard = false, order: Exclude<Order, 'bounded'> = 'guard-first') {
  const f = Math.fround
  const ordinary = level === 0 ? [] : [
    f(1 / f(Math.pow(f(0.85), f(f(level * f(0.85)) + f(0.4))))),
  ]
  const intrinsic = standard ? [f(1 / f(0.6))] : []
  const modifiers = order === 'guard-first' ? [...intrinsic, ...ordinary] : [...ordinary, ...intrinsic]
  let division = 1
  for (const contribution of modifiers) division = f(f(division + contribution) - 1)
  return f(base * f(1 / division))
}

async function secondsText(row: Locator) {
  await expect(row).toBeVisible()
  return (await metric(row, '通常getterの条件付き秒数').innerText()).replaceAll('秒', '').trim()
}

async function checkSeconds(row: Locator, expected: number) {
  const shown = await secondsText(row)
  expect(shown).toMatch(/^\d+(?:\.\d+)?$/)
  expect(Number(shown)).toBeCloseTo(expected, 5)
}

function displayed(value: number) {
  return String(Number(value.toPrecision(9)))
}

test('aggregates selected normal and gold Cool Down levels instead of adding displayed percentages', async ({ page }) => {
  const ordinary = coolingArmor('ordinary-iii', 'mercenary-armor', 161, [3])
  const split = coolingArmor('ordinary-i-plus-ii', 'mercenary-armor', 162, [1, 2])
  const repeated = coolingArmor('ordinary-iii-plus-iii', 'mercenary-armor', 163, [3, 3])
  const gold = coolingArmor('ordinary-and-gold-iii', 'mercenary-armor', 164, [3], {
    gilded: { enchantmentId: 'cool-down', tier: 3 },
  })
  const document = await seed(page, {
    weapons: [], armors: [ordinary, split, repeated, gold], artifacts: [], catalogItems: [gong],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure({ artifact: 'gong-of-weakening' })
  await view.confirmArmor(ordinary, split, repeated, gold)
  await view.confirmArtifact(gong.instanceId)
  await view.search.click()

  await expect(view.builds).toHaveCount(4)
  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('4')
  await expect(metric(view.summary, '比較した構成')).toHaveText('4')
  await expect(metric(view.summary, '比較内の推薦候補')).toHaveText('2')
  for (const id of [ordinary.instanceId, split.instanceId]) {
    await expect(metric(view.build(id), '合計Cool Down Level')).toHaveText('3')
    await checkSeconds(view.build(id), nominalCooldown(20, 3))
  }
  for (const id of [repeated.instanceId, gold.instanceId]) {
    await expect(metric(view.build(id), '合計Cool Down Level')).toHaveText('6')
    await checkSeconds(view.build(id), nominalCooldown(20, 6))
    await expect(view.retention(id)).toBeVisible()
  }
  // Individual card-style Tier explanations are distinct from the aggregate.
  await expect(view.candidate(gold.instanceId).getByText('Native説明短縮 38%', { exact: false })).toHaveCount(2)
  await expect(metric(view.build(gold.instanceId), 'Native基準時間')).toContainText('20')
  await expect(view.retention(ordinary.instanceId)).toHaveCount(0)
  await expect(view.retention(split.instanceId)).toHaveCount(0)
  expect(await readDocument(page)).toBe(document)
})

test('requires separately confirmed intrinsic or zero-base conditions and uses the actual target base', async ({ page }) => {
  const hybrid = coolingArmor('standard-and-iii', 'guard-s-armor', 171, [3])
  const standard = coolingArmor('standard-alone', 'guard-s-armor', 172)
  const plain = coolingArmor('enchant-alone', 'mercenary-armor', 173, [3])
  const document = await seed(page, {
    weapons: [], armors: [hybrid, standard, plain], artifacts: [], catalogItems: [harvester, seeds],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure({ artifact: 'harvester', maximumValue: '2.4' })
  await view.confirmArtifact(harvester.instanceId)
  for (const armor of [hybrid, standard, plain]) {
    await view.confirmation(armor.instanceId).check()
    await expect(view.baseConfirmation(armor)).not.toBeChecked()
  }
  await view.search.click()
  await expect(view.builds).toHaveCount(0)
  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('3')
  await expect(metric(view.summary, '比較した構成')).toHaveText('0')
  await expect(metric(view.summary, '条件不足の構成')).toHaveText('3')
  for (const armor of [hybrid, standard, plain]) await expect(view.held(armor.instanceId)).toBeVisible()

  await view.confirmArmor(hybrid, standard, plain)
  await view.search.click()
  await expect(view.builds).toHaveCount(3)
  await checkSeconds(view.build(hybrid.instanceId), nominalCooldown(4, 3, true))
  await checkSeconds(view.build(standard.instanceId), nominalCooldown(4, 0, true))
  await checkSeconds(view.build(plain.instanceId), nominalCooldown(4, 3))
  await expect(metric(view.build(hybrid.instanceId), 'Native基準時間')).toContainText('4')
  await expect(metric(view.build(hybrid.instanceId), '上限条件')).toHaveText('確実に満たす')
  // The float32 getter of standard 40% is slightly above the decimal 2.4.
  await expect(metric(view.build(standard.instanceId), '上限条件')).toHaveText('満たさない')
  await expect(view.retention(hybrid.instanceId)).toBeVisible()

  await view.target.selectOption('corrupted-seeds')
  await view.maximum.fill('')
  await view.model.check()
  await view.confirmArtifact(seeds.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(3)
  await expect(view.build(hybrid.instanceId)).toContainText(seeds.instanceId)
  await expect(view.build(hybrid.instanceId)).not.toContainText(harvester.instanceId)
  await expect(metric(view.build(hybrid.instanceId), 'Native基準時間')).toContainText('10')
  await checkSeconds(view.build(hybrid.instanceId), nominalCooldown(10, 3, true))

  await view.baseConfirmation(hybrid).uncheck()
  await view.search.click()
  await expect(view.held(hybrid.instanceId)).toBeVisible()
  await expect(view.build(hybrid.instanceId)).toHaveCount(0)
  await expect(view.retention(hybrid.instanceId)).toHaveCount(0)
  expect(await readDocument(page)).toBe(document)
})

test('keeps overlapping order intervals and distinguishes the inclusive upper deadline', async ({ page }) => {
  const first = coolingArmor('order-guard-a', 'guard-s-armor', 181, [3, 3, 3])
  const tied = coolingArmor('order-guard-b', 'guard-s-armor', 182, [3, 3], {
    gilded: { enchantmentId: 'cool-down', tier: 3 },
  })
  const slower = coolingArmor('slower-guard', 'guard-s-armor', 183, [3])
  const document = await seed(page, {
    weapons: [], armors: [first, tied, slower], artifacts: [], catalogItems: [boots],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  const forward = nominalCooldown(5, 9, true, 'guard-first')
  const reverse = nominalCooldown(5, 9, true, 'enchant-first')
  expect(forward).toBeLessThan(reverse)
  const middle = String((forward + reverse) / 2)
  await view.configure({ maximumValue: middle })
  await view.confirmArmor(first, tied, slower)
  await view.confirmArtifact(boots.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(3)
  expect(await secondsText(view.build(first.instanceId))).toBe(displayed(forward))
  await expect(metric(view.build(first.instanceId), '上限条件')).toHaveText('確実に満たす')

  await view.order.selectOption('enchant-first')
  await view.search.click()
  expect(await secondsText(view.build(first.instanceId))).toBe(displayed(reverse))
  await expect(metric(view.build(first.instanceId), '上限条件')).toHaveText('満たさない')

  await view.order.selectOption('bounded')
  await view.search.click()
  const range = displayed(forward) + ' ～ ' + displayed(reverse)
  expect(await secondsText(view.build(first.instanceId))).toBe(range)
  expect(await secondsText(view.build(tied.instanceId))).toBe(range)
  await expect(metric(view.build(first.instanceId), '上限条件')).toHaveText('順序により変動')
  await expect(view.retention(first.instanceId)).toBeVisible()
  await expect(view.retention(tied.instanceId)).toBeVisible()
  await expect(view.retention(slower.instanceId)).toHaveCount(0)

  await view.maximum.fill(String(reverse))
  await view.search.click()
  await expect(metric(view.build(first.instanceId), '上限条件')).toHaveText('確実に満たす')
  await expect(metric(view.build(tied.instanceId), '上限条件')).toHaveText('確実に満たす')
  expect(await readDocument(page)).toBe(document)
})

test('distinguishes missing override from explicit zero and compares exact override ties', async ({ page }) => {
  const empty = coolingArmor('no-active-cooldown', 'mercenary-armor', 191)
  const standard = coolingArmor('override-standard', 'guard-s-armor', 192)
  const rolled = coolingArmor('override-tier-i', 'mercenary-armor', 193, [1])
  const document = await seed(page, {
    weapons: [], armors: [empty, standard, rolled], artifacts: [], catalogItems: [rod],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  const withheld = view.panel.getByRole('status').filter({ hasText: 'Cooldown比較は保留です' })
  await view.configure({ artifact: 'lightning-rod', overrideValue: '' })
  await expect(view.panel.getByText(/ターゲティング終了側から通常getterに到達する条件/)).toBeVisible()
  await view.confirmArmor(empty, standard, rolled)
  await view.confirmArtifact(rod.instanceId)
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.override.fill('0')
  await view.model.uncheck()
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)
  await view.model.check()
  await view.search.click()
  await expect(view.builds).toHaveCount(3)
  await expect(metric(view.build(empty.instanceId), '合計Cool Down Level')).toHaveText('0')
  await checkSeconds(view.build(empty.instanceId), 2)
  await expect(metric(view.build(empty.instanceId), '上限条件')).toHaveText('指定なし')
  await checkSeconds(view.build(standard.instanceId), nominalCooldown(2, 0, true))
  await checkSeconds(view.build(rolled.instanceId), nominalCooldown(2, 1))

  await view.override.fill('25')
  await view.search.click()
  await checkSeconds(view.build(standard.instanceId), nominalCooldown(2, 0, true))
  await view.override.fill('1')
  await view.maximum.fill('1')
  await view.search.click()
  await expect(view.builds).toHaveCount(3)
  for (const armor of [empty, standard, rolled]) {
    await checkSeconds(view.build(armor.instanceId), 1)
    await expect(metric(view.build(armor.instanceId), '上限条件')).toHaveText('確実に満たす')
    await expect(view.retention(armor.instanceId)).toBeVisible()
  }
  await view.maximum.fill('0.99')
  await view.search.click()
  for (const armor of [empty, standard, rolled]) {
    await expect(metric(view.build(armor.instanceId), '上限条件')).toHaveText('満たさない')
  }
  expect(await readDocument(page)).toBe(document)
})

test('uses the exact owned Artifact copies and keeps unconfirmed or research-only Cool Down records held', async ({ page }) => {
  const plain = coolingArmor('known-no-active-roll', 'mercenary-armor', 201)
  const waiting = coolingArmor('unconfirmed-cd-ii', 'mercenary-armor', 202, [2])
  const unknownGold = coolingArmor('research-gold-only', 'mercenary-armor', 203, [], {
    research: { enchantments: [{ enchantmentId: 'cool-down', tier: 3, source: 'gilded' }] },
  })
  const unknownFixed = coolingArmor('research-fixed-only', 'mercenary-armor', 204, [], {
    research: { enchantments: [{ enchantmentId: 'cool-down', tier: 1, source: 'built-in' }] },
  })
  const secondBoots = artifact('second-owned-boots', 'boots-of-swiftness', 205)
  const shadow = artifact('known-shadow-card', 'shadow-shifter', 206)
  const document = await seed(page, {
    weapons: [], armors: [plain, waiting, unknownGold, unknownFixed], artifacts: [],
    catalogItems: [boots, secondBoots, gong, shadow],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure()
  await view.confirmArmor(plain)
  await view.confirmArtifact(boots.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await expect(metric(view.summary, '比較した構成')).toHaveText('1')
  await expect(metric(view.summary, '保留した所持個体')).toHaveText('4')
  const current = view.build(plain.instanceId)
  await checkSeconds(current, 5)
  await expect(metric(current, '合計Cool Down Level')).toHaveText('0')
  await expect(current).toContainText(boots.instanceId)
  for (const id of [waiting.instanceId, unknownGold.instanceId, unknownFixed.instanceId, secondBoots.instanceId]) {
    await expect(view.held(id)).toBeVisible()
    await expect(view.build(id)).toHaveCount(0)
    await expect(metric(view.held(id), '通常getterの条件付き秒数')).toHaveCount(0)
  }
  await expect(view.build(gong.instanceId)).toHaveCount(0)

  await view.confirmArtifact(secondBoots.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(2)
  for (const id of [boots.instanceId, secondBoots.instanceId]) {
    const pair = view.build(id)
    await checkSeconds(pair, 5)
    const ids = JSON.parse((await pair.getAttribute('data-cooldown-build'))!) as string[]
    expect(ids).toHaveLength(2)
    expect(new Set(ids)).toEqual(new Set([plain.instanceId, id]))
  }
  await view.target.selectOption('gong-of-weakening')
  await expect(view.model).not.toBeChecked()
  await view.model.check()
  await view.confirmArtifact(gong.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkSeconds(view.build(gong.instanceId), 20)
  await expect(view.build(boots.instanceId)).toHaveCount(0)

  await view.target.selectOption('shadow-shifter')
  const basis = view.panel.getByLabel('目標ArtifactのNative基準', { exact: true })
  await expect(metric(basis, 'Native基準時間')).toHaveText('5 秒')
  await view.model.check()
  await view.search.click()
  await expect(view.panel.getByRole('status').filter({ hasText: 'このArtifactの通常getter構成比較は適用範囲外です' })).toBeVisible()
  await expect(view.builds).toHaveCount(0)
  expect(await readDocument(page)).toBe(document)
})

test('clears exact confirmations when the owned copy changes and never saves simulated conditions', async ({ page, context }) => {
  const original = coolingArmor('updated-armor', 'mercenary-armor', 211, [1])
  const inventory = {
    weapons: [], armors: [original], artifacts: [], catalogItems: [seeds, boots],
  } satisfies Inventory
  const document = await seed(page, inventory)
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page, 'artifact-timing')
  await view.configure({ artifact: 'corrupted-seeds' })
  await view.confirmArmor(original)
  await view.confirmArtifact(seeds.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkSeconds(view.build(original.instanceId), nominalCooldown(10, 1))
  expect(await readDocument(page)).toBe(document)

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  async function importInventory(next: Inventory) {
    const value = { version: 6, inventory: next }
    await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify(value))
    await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
    await expect.poll(async () => JSON.parse((await readDocument(page))!)).toEqual(value)
  }
  const changed = coolingArmor(original.instanceId, 'mercenary-armor', 213, [2])
  const updated = { ...inventory, armors: [changed] } satisfies Inventory
  await importInventory(updated)
  await expect(view.candidate(changed.instanceId)).toContainText('Power 213')
  await expect(view.panel.getByRole('status')).toContainText('所持装備が更新されました。対象効果を再確認してください。')
  await expect(view.confirmation(changed.instanceId)).not.toBeChecked()
  await expect(view.confirmation(seeds.instanceId)).not.toBeChecked()
  await expect(view.baseConfirmation(changed)).not.toBeChecked()
  await expect(view.builds).toHaveCount(0)
  const updatedDocument = await readDocument(page)
  await view.model.check()
  await view.confirmArtifact(seeds.instanceId)
  await view.search.click()
  await expect(view.held(changed.instanceId)).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.confirmArmor(changed)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkSeconds(view.build(changed.instanceId), nominalCooldown(10, 2))
  expect(await readDocument(page)).toBe(updatedDocument)

  await importInventory({ ...updated, catalogItems: [boots] })
  await expect(view.candidate(seeds.instanceId)).toHaveCount(0)
  await view.model.check()
  await view.confirmArmor(changed)
  await view.search.click()
  await expect(view.builds).toHaveCount(0)
  const missingDocument = await readDocument(page)

  await view.purpose.selectOption('artifact-use')
  await expect(view.panel).toBeVisible()
  await view.target.selectOption('boots-of-swiftness')
  await view.configure()
  await view.confirmArmor(changed)
  await view.confirmArtifact(boots.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkSeconds(view.build(changed.instanceId), nominalCooldown(5, 2))
  expect(await readDocument(page)).toBe(missingDocument)
  await editor.close()
})

test('retains malformed saved Tier input for recovery without treating it as an effect-free armor', async ({ page }) => {
  const armor = coolingArmor('invalid-tier-owned', 'mercenary-armor', 221, [1])
  const document = JSON.stringify({ version: 6, inventory: {
    weapons: [], armors: [{ ...armor, enchantmentSlots: [
      { candidates: ['cool-down'], selected: { enchantmentId: 'cool-down', tier: 4 } },
    ] }], artifacts: [], catalogItems: [boots],
  } }, null, 2)
  await page.addInitScript(({ key, document }) => localStorage.setItem(key, document), { key: inventoryKey, document })
  await page.goto('/#/purpose/inventory')
  await expect(page.getByRole('alert').filter({ hasText: '保存データを読み込めません' }).first()).toBeVisible()
  await page.getByRole('combobox', { name: '用途', exact: true }).selectOption('artifact-use')
  await expect(page.locator('[data-cooldown-build]')).toHaveCount(0)
  expect(await readDocument(page)).toBe(document)
})
