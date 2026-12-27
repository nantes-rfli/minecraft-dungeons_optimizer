import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'
import './emerald-upgrade-composition.cases'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const panelTitle = 'エメラルド獲得の構成比較'
const itemConfirmation = '対象3効果の枠と有効状態を確認した'
const modelConfirmation = '指定した独立一様抽選と生成成功の条件で比較する'

const chosen = (enchantmentId: string, tier: EnchantmentTier, candidates = [enchantmentId]) => ({
  candidates, selected: { enchantmentId, tier },
})
const meleeOther = [
  chosen('leeching', 1, ['leeching', 'critical-hit', 'committed']),
  chosen('stunning', 1, ['stunning', 'weakening', 'exploding']),
]
function axe(instanceId: string, powerLevel: number, prospectorTier?: EnchantmentTier,
  extras: Pick<Inventory['weapons'][number], 'gilded' | 'research'> = {},
): Inventory['weapons'][number] {
  // Use the existing v6 serialization order so the unrelated post-hydration
  // autosave does not change the already canonical fixture's JSON bytes.
  return {
    instanceId, weaponId: 'double-axe', powerLevel,
    ...(extras.research ? { research: extras.research } : {}),
    enchantmentSlots: [
      prospectorTier
        ? chosen('prospector', prospectorTier, ['prospector', 'sharpness', 'radiance'])
        : chosen('sharpness', 1, ['prospector', 'sharpness', 'radiance']),
      ...meleeOther,
    ],
    ...(extras.gilded ? { gilded: extras.gilded } : {}),
    isFavorite: true, notes: 'Synthetic Inventory composition case',
  }
}
const bow = {
  instanceId: 'travel-bow', weaponId: 'bow', powerLevel: 193,
  enchantmentSlots: [
    chosen('power', 1, ['prospector', 'power', 'multishot']),
    chosen('infinity', 1, ['infinity', 'piercing', 'punch']),
    chosen('tempo-theft', 1, ['tempo-theft', 'ricochet', 'rapid-fire']),
  ],
} satisfies NonNullable<Inventory['rangedWeapons']>[number]

function guard(instanceId: string, powerLevel: number, enchantmentId: 'prospector' | 'lucky-explorer' | 'deflect', tier: EnchantmentTier): NonNullable<Inventory['armors']>[number] {
  return {
    instanceId, armorId: 'guard-s-armor', powerLevel,
    enchantmentSlots: [
      chosen(enchantmentId, tier, ['prospector', 'lucky-explorer', 'deflect']),
      chosen('cool-down', 1, ['cool-down', 'burning', 'thorns']),
      chosen('potion-barrier', 1, ['potion-barrier', 'protection', 'swiftfooted']),
    ],
  }
}
const amulet = { instanceId: 'trip-amulet', artifactId: 'iron-hide-amulet', powerLevel: 191 } satisfies Inventory['artifacts'][number]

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

async function openComposition(page: Page) {
  const owned = page.getByRole('region', { name: '用途から候補を探す', exact: true })
  const purpose = owned.getByRole('combobox', { name: '用途', exact: true })
  await purpose.selectOption('emeralds')
  const panel = page.getByRole('region', { name: panelTitle, exact: true })
  await expect(panel.getByRole('heading', { name: panelTitle, exact: true })).toBeVisible()
  const drops = panel.getByRole('spinbutton', { name: '適格ドロップ判定数', exact: true })
  const notifications = panel.getByRole('spinbutton', { name: '正の探索通知数', exact: true })
  const history = panel.getByRole('combobox', { name: '先行ドロップ条件', exact: true })
  const profileA = panel.getByRole('spinbutton', { name: '数量プロファイル A', exact: true })
  const profileB = panel.getByRole('spinbutton', { name: '数量プロファイル B', exact: true })
  const model = panel.getByRole('checkbox', { name: modelConfirmation, exact: true })
  const search = panel.getByRole('button', { name: '生成量で構成を比較', exact: true })
  const candidate = (id: string) => panel.locator('[data-emerald-candidate="' + id + '"]')
  const confirmation = (id: string) => candidate(id).getByRole('checkbox', { name: itemConfirmation, exact: true })
  const builds = panel.locator('[data-emerald-build]')
  return {
    owned, purpose, panel, drops, notifications, history, profileA, profileB, model, search,
    candidate, confirmation, builds, summary: panel.getByLabel('構成比較件数', { exact: true }),
    build: (id: string) => panel.locator("[data-emerald-build*='" + JSON.stringify(id) + "']"),
    held: (id: string) => panel.locator('[data-emerald-held="' + id + '"]'),
    confirm: async (...ids: string[]) => {
      for (const id of ids) await confirmation(id).check()
    },
    configure: async (dropCount: string, noticeCount: string, previous = 'clear') => {
      await drops.fill(dropCount)
      await notifications.fill(noticeCount)
      await history.selectOption(previous)
      await profileA.fill('1')
      await profileB.fill('1')
      await model.check()
    },
  }
}

function metric(section: Locator, label: string) {
  return section.locator('dt').filter({ hasText: new RegExp('^' + label + '$') }).locator('xpath=following-sibling::dd[1]')
}

async function expectedUnits(build: Locator) {
  await expect(build).toBeVisible()
  const value = (await metric(build, '条件付き期待生成量').innerText()).replaceAll(',', '')
  expect(value).toMatch(/^\d+(?:\.\d+)?$/)
  return Number(value)
}

async function checkUnits(build: Locator, nominal: number) {
  // Product contract uses discrete draws (32768 outcomes). For these short
  // scenarios, two decimal places distinguish the nominal expectations while
  // allowing that quantization and the application's three-decimal display.
  expect(await expectedUnits(build)).toBeCloseTo(nominal, 2)
}

test('reverses the armor recommendation as the player changes eligible and exploration event counts', async ({ page }) => {
  const melee = axe('neutral-traveler', 192)
  const walking = guard('scouting-armor', 196, 'lucky-explorer', 3)
  const hunting = guard('fighting-armor', 198, 'prospector', 2)
  const document = await seed(page, {
    weapons: [melee], rangedWeapons: [bow], armors: [walking, hunting], artifacts: [amulet],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure('0', '17')
  await view.confirm(melee.instanceId, bow.instanceId, walking.instanceId, hunting.instanceId)
  await view.search.click()

  await expect(view.builds).toHaveCount(2)
  await expect(view.builds.first()).toContainText(walking.instanceId)
  // 17 exploration notifications × 5% × 5 generated emeralds per success.
  await checkUnits(view.build(walking.instanceId), 4.25)
  await checkUnits(view.build(hunting.instanceId), 0)
  await expect(view.candidate(walking.instanceId)).toContainText('条件付きの保持理由')
  await expect(view.candidate(hunting.instanceId)).not.toContainText('条件付きの保持理由')

  await view.configure('23', '0')
  await view.search.click()
  await expect(view.builds).toHaveCount(2)
  await expect(view.builds.first()).toContainText(hunting.instanceId)
  // Clear drop history, base chance 4%, Prospector II gives 12%, mean quantity 3.
  await checkUnits(view.build(hunting.instanceId), 8.28)
  await checkUnits(view.build(walking.instanceId), 2.76)
  await expect(view.candidate(hunting.instanceId)).toContainText('条件付きの保持理由')
  await expect(view.candidate(walking.instanceId)).not.toContainText('条件付きの保持理由')
  await expect(view.build(hunting.instanceId)).toContainText(melee.instanceId)
  await expect(view.build(hunting.instanceId)).toContainText(bow.instanceId)
  await expect(view.build(hunting.instanceId)).not.toContainText(amulet.instanceId)
  await expect(view.candidate(amulet.instanceId)).toHaveCount(0)

  await view.history.selectOption('taken')
  await view.model.check()
  await view.search.click()
  // A preceding successful drop removes Prospector's extra opportunity.
  await checkUnits(view.build(hunting.instanceId), 2.76)
  await checkUnits(view.build(walking.instanceId), 2.76)

  await view.configure('23', '19', 'bounded')
  await view.search.click()
  const bounded = (await metric(view.build(hunting.instanceId), '条件付き期待生成量').innerText()).split(' ～ ')
  expect(bounded).toHaveLength(2)
  // Unknown pre-event history bounds the three independent earlier rows.
  // Explicitly observed taken/clear outcomes are separate scenario choices.
  const lower = 69 * (0.04 + 0.08 * 0.88 * 0.92 * 0.94)
  const upper = 69 * (0.04 + 0.08 * 0.98 ** 3)
  expect(Number(bounded[0])).toBeCloseTo(lower, 2)
  expect(Number(bounded[1])).toBeCloseTo(upper, 2)
  await checkUnits(view.build(walking.instanceId), 2.76 + 19 * 0.05 * 5)
  // 7.51 lies inside the other build's unknown-history interval.
  await expect(metric(view.summary, '比較内の推薦候補')).toHaveText('2')
  await expect(view.candidate(walking.instanceId)).toContainText('条件付きの保持理由')
  await expect(view.candidate(hunting.instanceId)).toContainText('条件付きの保持理由')
  expect(await readDocument(page)).toBe(document)
})

test('compares all legal confirmed copies including card-dominated and gold or fixed rolls, and holds incomplete copies', async ({ page }) => {
  const weak = axe('ordinary-i', 201, 1)
  const strong = axe('ordinary-ii', 202, 2)
  const looting = {
    ...axe('looting-ii', 203, 2),
    enchantmentSlots: [chosen('prospector', 2, ['prospector', 'sharpness', 'radiance']), chosen('looting', 2, ['looting', 'stunning', 'exploding']), meleeOther[0]!],
  } satisfies Inventory['weapons'][number]
  const gold = axe('ordinary-and-gold', 204, 1, {
    gilded: { enchantmentId: 'prospector', tier: 1 },
  })
  const waiting = axe('unconfirmed-iii', 205, 3)
  const unknownGold = axe('research-gold-only', 206, undefined, {
    research: { enchantments: [{ enchantmentId: 'prospector', tier: 3, source: 'gilded' }] },
  })
  const fixed = {
    instanceId: 'fixed-pickaxe', category: 'melee', catalogId: 'diamond-pickaxe', powerLevel: 207,
    enchantmentSlots: [
      chosen('sharpness', 1, ['sharpness', 'radiance', 'stunning']),
      chosen('leeching', 1, ['leeching', 'critical-hit', 'committed']),
      chosen('weakening', 1, ['weakening', 'exploding', 'smiting']),
    ],
  } satisfies NonNullable<Inventory['catalogItems']>[number]
  const armor = guard('neutral-armor', 200, 'deflect', 1)
  const document = await seed(page, {
    weapons: [weak, strong, looting, gold, waiting, unknownGold],
    rangedWeapons: [bow], armors: [armor], artifacts: [amulet], catalogItems: [fixed],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await expect(view.owned.locator('[data-instance-id="' + weak.instanceId + '"]')).toContainText('上回る個体')
  await view.configure('13', '0')
  await view.confirm(weak.instanceId, strong.instanceId, looting.instanceId, gold.instanceId, fixed.instanceId, bow.instanceId, armor.instanceId)
  await view.search.click()

  await expect(view.builds).toHaveCount(5)
  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('6')
  await expect(metric(view.summary, '比較した構成')).toHaveText('5')
  await expect(metric(view.summary, '保留した所持個体')).toHaveText('2')
  await expect(metric(view.summary, '条件不足の構成')).toHaveText('1')
  await expect(metric(view.summary, '複合効果の範囲外')).toHaveText('0')
  await expect(metric(view.summary, '未探索の構成')).toHaveText('0')
  const nominalTierOne = 13 * 0.08 * 3
  const nominalTierTwo = 13 * 0.12 * 3
  await checkUnits(view.build(weak.instanceId), nominalTierOne)
  await checkUnits(view.build(fixed.instanceId), nominalTierOne)
  await checkUnits(view.build(strong.instanceId), nominalTierTwo)
  await checkUnits(view.build(gold.instanceId), nominalTierTwo)
  await checkUnits(view.build(looting.instanceId), nominalTierTwo)

  for (const id of [waiting.instanceId, unknownGold.instanceId]) {
    await expect(view.held(id)).toBeVisible()
    await expect(view.build(id)).toHaveCount(0)
    await expect(view.held(id).getByText('条件付き期待生成量', { exact: true })).toHaveCount(0)
  }

  await view.history.selectOption('history-max')
  await view.model.check()
  await view.search.click()
  await expect(view.builds).toHaveCount(5)
  // With the earlier drop test active, additional Looting can consume the
  // opportunity for the extra Emerald draw, despite equal Prospector levels.
  expect(await expectedUnits(view.build(looting.instanceId))).toBeLessThan(await expectedUnits(view.build(strong.instanceId)))
  expect(await readDocument(page)).toBe(document)
})

test('distinguishes missing scenario values from a confirmed zero generated amount', async ({ page }) => {
  const melee = axe('zero-melee', 211, 1)
  const armor = guard('zero-armor', 212, 'lucky-explorer', 1)
  const document = await seed(page, {
    weapons: [melee], rangedWeapons: [bow], armors: [armor], artifacts: [],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  const withheld = view.panel.getByRole('status').filter({ hasText: '期待生成量は保留です' })
  await view.configure('', '0')
  await view.confirm(melee.instanceId, bow.instanceId, armor.instanceId)
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.drops.fill('0')
  await view.notifications.fill('')
  await view.model.check()
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.notifications.fill('0')
  await view.profileA.fill('')
  await view.model.check()
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.profileA.fill('1')
  await view.model.uncheck()
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.model.check()
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkUnits(view.builds.first(), 0)
  expect(await readDocument(page)).toBe(document)

  await view.purpose.selectOption('defense')
  await expect(view.panel).toHaveCount(0)
  await expect(view.owned.getByRole('combobox', { name: '用途', exact: true })).toHaveValue('defense')
  expect(await readDocument(page)).toBe(document)
})

test('requires confirmation of a changed copy and never replaces a missing ranged companion', async ({ page, context }) => {
  const melee = axe('changing-melee', 221)
  const armor = guard('changing-armor', 222, 'lucky-explorer', 3)
  const inventory = {
    weapons: [melee], rangedWeapons: [bow], armors: [armor], artifacts: [amulet],
  } satisfies Inventory
  const original = await seed(page, inventory)
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure('0', '21')
  await view.confirm(melee.instanceId, bow.instanceId, armor.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkUnits(view.builds.first(), 5.25)
  expect(await readDocument(page)).toBe(original)

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  async function importInventory(next: Inventory) {
    const document = { version: 6, inventory: next }
    await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify(document))
    await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
    await expect.poll(async () => JSON.parse((await readDocument(page))!)).toEqual(document)
  }

  const changed = { ...inventory, armors: [guard(armor.instanceId, 224, 'lucky-explorer', 1)] } satisfies Inventory
  await importInventory(changed)
  await expect(view.candidate(armor.instanceId)).toContainText('Power 224')
  await expect(view.panel.getByRole('status')).toContainText('所持装備が更新されました。対象効果を再確認してください。')
  for (const id of [melee.instanceId, bow.instanceId, armor.instanceId]) {
    await expect(view.confirmation(id)).not.toBeChecked()
  }
  await expect(view.builds).toHaveCount(0)
  const changedDocument = await readDocument(page)
  await view.model.check()
  await view.confirm(melee.instanceId, bow.instanceId)
  await view.search.click()
  await expect(view.held(armor.instanceId)).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.confirm(armor.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkUnits(view.builds.first(), 1.05)
  expect(await readDocument(page)).toBe(changedDocument)

  await importInventory({ ...changed, rangedWeapons: [] })
  await expect(view.candidate(bow.instanceId)).toHaveCount(0)
  await view.model.check()
  await view.confirm(melee.instanceId, armor.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(0)
  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('0')
  await expect(metric(view.summary, '比較した構成')).toHaveText('0')
  await expect(view.panel.getByRole('status')).toContainText('比較できる完全構成がありません')
  const missingDocument = await readDocument(page)

  const oldLoadouts = page.getByRole('region', { name: '用途に合う装備構成を探す' })
  await oldLoadouts.getByRole('button', { name: '所持装備から構成を探索' }).click()
  await expect(oldLoadouts.getByRole('status').filter({ hasText: '条件内の構成' })).toContainText('条件内の構成 0通り')
  expect(await readDocument(page)).toBe(missingDocument)
  await editor.close()
})

test('compares separate item draws against the same total Prospector tiers concentrated on one item', async ({ page }) => {
  const splitMelee = axe('split-melee-i', 231, 1)
  const concentrated = axe('concentrated-melee-iii', 232, 3)
  const splitBow = {
    ...bow, instanceId: 'split-bow-i',
    enchantmentSlots: [chosen('prospector', 1, ['prospector', 'power', 'multishot']), ...bow.enchantmentSlots.slice(1)],
  } satisfies NonNullable<Inventory['rangedWeapons']>[number]
  const splitArmor = guard('split-armor-i', 233, 'prospector', 1)
  const neutralArmor = guard('plain-armor', 234, 'deflect', 1)
  const document = await seed(page, {
    weapons: [splitMelee, concentrated], rangedWeapons: [splitBow, bow],
    armors: [splitArmor, neutralArmor], artifacts: [],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure('11', '0')
  await view.confirm(splitMelee.instanceId, concentrated.instanceId, splitBow.instanceId, bow.instanceId, splitArmor.instanceId, neutralArmor.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(8)

  const scatteredBuild = view.build(splitMelee.instanceId)
    .filter({ hasText: splitBow.instanceId }).filter({ hasText: splitArmor.instanceId })
  const singleBuild = view.build(concentrated.instanceId)
    .filter({ hasText: bow.instanceId }).filter({ hasText: neutralArmor.instanceId })
  const base = 0.04
  const oneExtra = (2 * base - base) / (1 - base)
  const separate = 33 * (base + (1 - base) * (1 - (1 - oneExtra) ** 3))
  const single = 33 * (4 * base)
  await checkUnits(scatteredBuild, separate)
  await checkUnits(singleBuild, single)
  expect(await expectedUnits(scatteredBuild)).toBeLessThan(await expectedUnits(singleBuild))
  expect(await readDocument(page)).toBe(document)
})


test('reports an unsupported pair of separate Looting objects without scoring it as zero', async ({ page }) => {
  const plainMelee = axe('separate-plain-melee', 241, 2)
  const lootingMelee = {
    ...axe('separate-looting-melee', 242, 2),
    enchantmentSlots: [chosen('prospector', 2), chosen('looting', 1), meleeOther[0]!],
  } satisfies Inventory['weapons'][number]
  const lootingBow = {
    ...bow, instanceId: 'separate-looting-bow',
    enchantmentSlots: [chosen('looting', 1), ...bow.enchantmentSlots.slice(1)],
  } satisfies NonNullable<Inventory['rangedWeapons']>[number]
  const armor = guard('separate-plain-armor', 243, 'deflect', 1)
  const document = await seed(page, {
    weapons: [plainMelee, lootingMelee], rangedWeapons: [bow, lootingBow], armors: [armor], artifacts: [],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure('7', '0', 'history-absent')
  await view.confirm(plainMelee.instanceId, lootingMelee.instanceId, bow.instanceId, lootingBow.instanceId, armor.instanceId)
  await view.search.click()

  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('4')
  await expect(metric(view.summary, '比較した構成')).toHaveText('3')
  await expect(metric(view.summary, '保留した所持個体')).toHaveText('0')
  await expect(metric(view.summary, '条件不足の構成')).toHaveText('0')
  await expect(metric(view.summary, '複合効果の範囲外')).toHaveText('1')
  await expect(metric(view.summary, '未探索の構成')).toHaveText('0')
  await expect(view.builds).toHaveCount(3)
  await expect(view.build(lootingMelee.instanceId).filter({ hasText: lootingBow.instanceId })).toHaveCount(0)
  expect(await expectedUnits(view.build(plainMelee.instanceId).filter({ hasText: bow.instanceId }))).toBeGreaterThan(0)
  expect(await readDocument(page)).toBe(document)
})
