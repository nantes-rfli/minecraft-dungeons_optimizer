import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory, OwnedEnchantmentSlot } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const panelTitle = 'エメラルド獲得の構成比較'
const pointsMetric = '使用Enchantポイント'
const generationMetric = '条件付き期待生成量'
const attestation = '対象3効果の枠と有効状態を確認した'
const layoutAttestation = '表示された9候補位置と現在の選択を確認した'
const scenarioAttestation = '指定した独立一様抽選と生成成功の条件で比較する'

type Slot = OwnedEnchantmentSlot<string>
type Melee = Inventory['weapons'][number]
type Ranged = NonNullable<Inventory['rangedWeapons']>[number]
type Armor = NonNullable<Inventory['armors']>[number]
type Own = { instanceId: string }
type CandidateGroup = [string, string, string]

function choice(candidates: CandidateGroup, picked?: string, tier: EnchantmentTier = 1): Slot {
  return { candidates, ...(picked ? { selected: { enchantmentId: picked, tier } } : {}) }
}

const meleeSeats = [
  choice(['leeching', 'chains', 'committed'], 'chains'),
  choice(['smiting', 'void-strike', 'critical-hit'], 'smiting'),
  choice(['freezing', 'weakening', 'stunning'], 'freezing'),
]
const rangedSeats = [
  choice(['power', 'infinity', 'punch'], 'power'),
  choice(['tempo-theft', 'gravity', 'ricochet'], 'tempo-theft'),
  choice(['piercing', 'rapid-fire', 'multishot'], 'piercing'),
]
const armorSeats = [
  choice(['deflect', 'swiftfooted', 'chilling'], 'deflect'),
  choice(['potion-barrier', 'cool-down', 'protection'], 'potion-barrier'),
  choice(['burning', 'thorns', 'snowball'], 'snowball'),
]

function axe(instanceId: string, powerLevel: number, slots: readonly Slot[] = meleeSeats, extras: Pick<Melee, 'gilded' | 'research'> = {}): Melee {
  return {
    instanceId, weaponId: 'double-axe', powerLevel,
    ...(extras.research ? { research: extras.research } : {}), enchantmentSlots: slots,
    ...(extras.gilded ? { gilded: extras.gilded } : {}), isFavorite: true, notes: 'Independent point-aware Emerald fixture',
  }
}
function bow(instanceId: string, powerLevel: number, slots: readonly Slot[] = rangedSeats): Ranged {
  return { instanceId, weaponId: 'bow', powerLevel, enchantmentSlots: slots, isFavorite: true, notes: 'Independent point-aware Emerald fixture' }
}
function armor(instanceId: string, powerLevel: number, slots: readonly Slot[] = armorSeats): Armor {
  return { instanceId, armorId: 'plate-armor', powerLevel, enchantmentSlots: slots, isFavorite: true, notes: 'Independent point-aware Emerald fixture' }
}
function first(slots: readonly Slot[], item: Slot) {
  return [item, ...slots.slice(1)]
}

async function seed(page: Page, inventory: Inventory) {
  const document = JSON.stringify({ version: 6, inventory }, null, 2)
  await page.addInitScript(({ key, document }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, document)
  }, { key: inventoryKey, document })
  return document
}
const readDocument = (page: Page) => page.evaluate((key) => localStorage.getItem(key), inventoryKey)

function metric(section: Locator, label: string) {
  return section.locator('dt').filter({ hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]')
}

async function units(row: Locator) {
  const value = (await metric(row, generationMetric).innerText()).replaceAll(',', '')
  expect(value).toMatch(/^\d+(?:\.\d+)?$/)
  return Number(value)
}

async function checkUnits(row: Locator, expected: number) {
  // The scoped discrete 15-bit draws are close to the continuous probability.
  // For these short fixtures the nominal calculation is within 0.008 units.
  expect(Math.abs(await units(row) - expected)).toBeLessThan(0.008)
}

async function points(row: Locator) {
  const value = (await metric(row, pointsMetric).innerText()).replaceAll(',', '')
  expect(value).toMatch(/^\d+(?:\s*点)?$/)
  return Number.parseInt(value, 10)
}

async function counts(summary: Locator, label: string) {
  const value = (await metric(summary, label).innerText()).replaceAll(',', '')
  expect(value).toMatch(/^\d+$/)
  return Number(value)
}

async function openComposition(page: Page) {
  await page.goto('/#/purpose/inventory')
  const owned = page.getByRole('region', { name: '用途から候補を探す', exact: true })
  await owned.getByRole('combobox', { name: '用途', exact: true }).selectOption('emeralds')
  const panel = page.getByRole('region', { name: panelTitle, exact: true })
  await expect(panel.getByRole('heading', { name: panelTitle, exact: true })).toBeVisible()
  const drops = panel.getByRole('spinbutton', { name: '適格ドロップ判定数', exact: true })
  const notifications = panel.getByRole('spinbutton', { name: '正の探索通知数', exact: true })
  const history = panel.getByRole('combobox', { name: '先行ドロップ条件', exact: true })
  const budget = panel.getByRole('spinbutton', { name: '使えるEnchantポイント（任意）', exact: true })
  const scenario = panel.getByRole('checkbox', { name: scenarioAttestation, exact: true })
  const search = panel.getByRole('button', { name: '生成量で構成を比較', exact: true })
  const candidate = (item: Own) => panel.locator(`[data-emerald-candidate=${JSON.stringify(item.instanceId)}]`)
  const current = (item: Own) => candidate(item).getByRole('checkbox', { name: attestation, exact: true })
  const upgrade = (item: Own) => candidate(item).getByRole('checkbox', { name: layoutAttestation, exact: true })
  const builds = panel.locator('[data-emerald-build]')
  return {
    panel, budget, scenario, candidate, current, upgrade, builds,
    summary: panel.getByLabel('構成比較件数', { exact: true }),
    rows: (...items: Own[]) => items.reduce((result, item) => result.filter({ hasText: item.instanceId }), builds),
    held: (item: Own) => panel.locator(`[data-emerald-held=${JSON.stringify(item.instanceId)}]`),
    retained: (item: Own) => candidate(item).getByText('条件付きの保持理由', { exact: true }),
    configure: async (dropCount: number, notificationCount: number, preceding = 'clear') => {
      await drops.fill(String(dropCount))
      await notifications.fill(String(notificationCount))
      await history.selectOption(preceding)
      await panel.getByRole('spinbutton', { name: '数量プロファイル A', exact: true }).fill('1')
      await panel.getByRole('spinbutton', { name: '数量プロファイル B', exact: true }).fill('1')
    },
    confirm: async (...items: Own[]) => {
      for (const item of items) await current(item).check()
    },
    confirmPositions: async (...items: Own[]) => {
      for (const item of items) await upgrade(item).check()
    },
    submit: async (available?: number | string) => {
      if (available !== undefined) await budget.fill(String(available))
      await scenario.check()
      await search.click()
    },
  }
}

function planChanges(row: Locator) {
  return row.getByText(/通常枠\s+\d+\s+·\s+(?:Prospector|Looting)\s+·/)
}

type Change = { slot: number; from: number; to: number; enchantmentId: 'prospector' | 'looting'; points: number }
async function plan(row: Locator) {
  const payload = await row.getAttribute('data-emerald-plan')
  expect(payload).not.toBeNull()
  return JSON.parse(payload!) as [Change[], Change[], Change[]]
}

async function findByPoints(rows: Locator, expected: number) {
  const match: Locator[] = []
  for (const row of await rows.all()) {
    if (await points(row) === expected) match.push(row)
  }
  return match
}

async function uniqueByPoints(rows: Locator, expected: number) {
  const match = await findByPoints(rows, expected)
  expect(match).toHaveLength(1)
  return match[0]!
}

// Independent nominal probability under the accepted earlier-drop and
// successful-generation conditions. Separate items draw separately, while
// ordinary + gold on one item is a single extra opportunity at combined Level.
const baseEmerald = 0.04
function expectedGenerated(drops: number, prosperLevels: readonly number[], precedingClear = 1, explorationUnits = 0) {
  const noExtra = prosperLevels.reduce((prob, level) => prob * (1 - level * baseEmerald / (1 - baseEmerald)), 1)
  const probability = baseEmerald + (1 - baseEmerald) * precedingClear * (1 - noExtra)
  return 3 * drops * probability + explorationUnits
}

// With maximum pre-event history, Food, Consumable and Arrow are failed before
// the extra emerald draw. Looting affects only this Consumable chance.
const precedingMaximum = (looting: number) => (1 - 0.12) * (1 - 0.08 * (1 + looting)) * (1 - 0.06)

test('distributes one shared Enchant budget across three owned seats while keeping the unchanged configuration', async ({ page }) => {
  const melee = axe('budget-melee-179', 179, first(meleeSeats, choice(['prospector', 'chains', 'committed'])))
  const range = bow('budget-ranged-181', 181, first(rangedSeats, choice(['prospector', 'power', 'infinity'])))
  const body = armor('budget-armor-185', 185, first(armorSeats, choice(['prospector', 'deflect', 'chilling'])))
  const document = await seed(page, { weapons: [melee], rangedWeapons: [range], armors: [body], artifacts: [] })
  const view = await openComposition(page)
  await view.configure(19, 0)
  await view.confirm(melee, range, body)

  await view.submit('')
  await expect(view.builds).toHaveCount(1)
  await expect(metric(view.builds.first(), pointsMetric)).toHaveCount(0)
  await checkUnits(view.builds.first(), expectedGenerated(19, []))

  await view.submit(0)
  await expect(view.builds).toHaveCount(1)
  expect(await points(view.builds.first())).toBe(0)
  await checkUnits(view.builds.first(), expectedGenerated(19, []))

  await view.budget.fill('1')
  await view.confirmPositions(melee, range, body)
  await view.submit()
  await expect(view.builds).toHaveCount(4)
  expect(await counts(view.summary, '予算内の確認済みプラン')).toBe(4)
  const single = await findByPoints(view.builds, 1)
  expect(single).toHaveLength(3)
  for (const row of single) {
    await checkUnits(row, expectedGenerated(19, [1]))
    await expect(planChanges(row)).toHaveCount(1)
  }
  const current = await uniqueByPoints(view.builds, 0)
  await expect(planChanges(current)).toHaveCount(0)
  expect(await plan(current)).toEqual([[], [], []])

  await view.submit(2)
  await expect(view.builds).toHaveCount(7)
  const doubled = await findByPoints(view.builds, 2)
  expect(doubled).toHaveLength(3)
  for (const row of doubled) {
    await checkUnits(row, expectedGenerated(19, [1, 1]))
    await expect(planChanges(row)).toHaveCount(2)
  }

  await view.submit(3)
  await expect(view.builds).toHaveCount(11)
  expect(await points(view.builds.first())).toBe(3)
  await expect(planChanges(view.builds.first())).toHaveCount(3)
  await checkUnits(view.builds.first(), expectedGenerated(19, [1, 1, 1]))
  expect(await plan(view.builds.first())).toEqual(Array.from({ length: 3 }, () => [{ slot: 1, from: 0, to: 1, enchantmentId: 'prospector', points: 1 }]))
  expect(await units(view.builds.first())).toBeGreaterThan(expectedGenerated(19, [2]))
  await view.retained(melee).click()
  const witness = view.candidate(melee).locator('details').filter({ hasText: '条件付きの保持理由' })
  for (const item of [melee, range, body]) await expect(witness).toContainText(item.instanceId)
  await expect(planChanges(witness)).toHaveCount(3)
  for (const row of await view.builds.all()) expect(await points(row)).toBeLessThanOrEqual(3)
  expect(await readDocument(page)).toBe(document)
})

test('chooses either prospective effect in one empty group and preserves a sibling that is already selected', async ({ page }) => {
  const melee = axe('exclusive-position-193', 193, [
    choice(['looting', 'prospector', 'leeching']),
    choice(['critical-hit', 'prospector', 'smiting'], 'critical-hit', 2),
    meleeSeats[2]!,
  ])
  const range = bow('exclusive-companion-194', 194)
  const body = armor('exclusive-companion-197', 197)
  const document = await seed(page, { weapons: [melee], rangedWeapons: [range], armors: [body], artifacts: [] })
  const view = await openComposition(page)
  await view.configure(17, 0)
  await view.budget.fill('5')
  await view.confirm(melee, range, body)
  await view.confirmPositions(melee)
  await view.submit()
  await expect(view.builds).toHaveCount(5)
  expect(await findByPoints(view.builds, 6)).toHaveLength(0)

  await view.submit(6)
  await expect(view.builds).toHaveCount(7)
  expect(await counts(view.summary, '予算内の確認済みプラン')).toBe(7)
  const allPoints: number[] = []
  for (const row of await view.builds.all()) {
    allPoints.push(await points(row))
    const changes = planChanges(row)
    expect(await changes.count()).toBeLessThanOrEqual(1)
    if (await changes.count()) await expect(changes).toHaveText(/通常枠\s+1\s+·\s+(Prospector|Looting)\s+·/)
  }
  expect(allPoints.sort((a, b) => a - b)).toEqual([0, 1, 1, 3, 3, 6, 6])
  const six = await findByPoints(view.builds, 6)
  for (const row of six) {
    await expect(planChanges(row)).toHaveText(/未選択\s*→\s*Tier III.*6点/)
    const isLooting = (await planChanges(row).innerText()).includes('Looting')
    await checkUnits(row, expectedGenerated(17, isLooting ? [] : [3]))
  }
  expect(await readDocument(page)).toBe(document)
})

test('charges the gilded surcharge at each ordinary step and retains the immutable gilded roll', async ({ page }) => {
  const improving = axe('gilded-selected-199', 199, first(meleeSeats, choice(['prospector', 'leeching', 'chains'], 'prospector')), {
    gilded: { enchantmentId: 'prospector', tier: 1 },
  })
  const starting = axe('gilded-unselected-201', 201, first(meleeSeats, choice(['prospector', 'committed', 'chains'])), {
    gilded: { enchantmentId: 'sharpness', tier: 2 },
  })
  const range = bow('gilded-companion-204', 204)
  const body = armor('gilded-companion-206', 206)
  const document = await seed(page, { weapons: [improving, starting], rangedWeapons: [range], armors: [body], artifacts: [] })
  const view = await openComposition(page)
  await view.configure(21, 0)
  await view.budget.fill('2')
  await view.confirm(improving, starting, range, body)
  await view.confirmPositions(improving, starting)
  await view.submit()
  await expect(view.rows(improving)).toHaveCount(1)
  await checkUnits(await uniqueByPoints(view.rows(improving), 0), expectedGenerated(21, [2]))
  const newI = await uniqueByPoints(view.rows(starting), 2)
  await expect(planChanges(newI)).toHaveText(/未選択\s*→\s*Tier I\s*·\s*2点/)
  await checkUnits(newI, expectedGenerated(21, [1]))

  await view.submit(3)
  const promotedII = await uniqueByPoints(view.rows(improving), 3)
  await expect(planChanges(promotedII)).toHaveText(/Tier I\s*→\s*Tier II\s*·\s*3点/)
  await checkUnits(promotedII, expectedGenerated(21, [3]))

  await view.submit(6)
  expect(await findByPoints(view.rows(improving), 7)).toHaveLength(0)
  const newII = await uniqueByPoints(view.rows(starting), 5)
  await expect(planChanges(newII)).toHaveText(/未選択\s*→\s*Tier II\s*·\s*5点/)
  await checkUnits(newII, expectedGenerated(21, [2]))

  await view.submit(7)
  const promotedIII = await uniqueByPoints(view.rows(improving), 7)
  await expect(planChanges(promotedIII)).toHaveText(/Tier I\s*→\s*Tier III\s*·\s*7点/)
  await checkUnits(promotedIII, expectedGenerated(21, [4]))
  expect(await readDocument(page)).toBe(document)
})

test('keeps cheaper expectation ties and prefers the unchanged plan when Looting lowers the expected emerald count', async ({ page }) => {
  const melee = axe('earlier-row-upgrade-213', 213, [
    choice(['prospector', 'stunning', 'radiance'], 'prospector', 3),
    choice(['looting', 'weakening', 'committed']),
    meleeSeats[2]!,
  ])
  const range = bow('earlier-row-companion-214', 214)
  const body = armor('earlier-row-companion-216', 216)
  const document = await seed(page, { weapons: [melee], rangedWeapons: [range], armors: [body], artifacts: [] })
  const view = await openComposition(page)
  await view.configure(18, 0)
  await view.budget.fill('6')
  await view.confirm(melee, range, body)
  await view.confirmPositions(melee)
  await view.submit()
  await expect(view.builds).toHaveCount(4)
  expect(await counts(view.summary, '比較内の推薦プラン')).toBe(4)
  expect(await Promise.all((await view.builds.all()).map(points))).toEqual([0, 1, 3, 6])
  for (const row of await view.builds.all()) await checkUnits(row, expectedGenerated(18, [3]))

  await view.configure(18, 0, 'history-max')
  await view.submit()
  await expect(view.builds).toHaveCount(4)
  expect(await points(view.builds.first())).toBe(0)
  expect(await counts(view.summary, '比較内の推薦プラン')).toBe(1)
  const pointThresholds = [0, 1, 3, 6]
  for (const [tier, spent] of pointThresholds.entries()) {
    const row = await uniqueByPoints(view.builds, spent)
    await checkUnits(row, expectedGenerated(18, [3], precedingMaximum(tier)))
  }
  const unchanged = await units(await uniqueByPoints(view.builds, 0))
  expect(unchanged).toBeGreaterThan(await units(await uniqueByPoints(view.builds, 6)))
  await expect(view.retained(melee)).toBeVisible()
  expect(await readDocument(page)).toBe(document)
})

test('withholds a second Looting object and only uses the recorded Lucky Explorer contribution', async ({ page }) => {
  const melee = axe('existing-looting-219', 219, [
    choice(['looting', 'chains', 'committed'], 'looting', 1),
    choice(['prospector', 'void-strike', 'critical-hit'], 'prospector', 3),
    meleeSeats[2]!,
  ])
  const range = bow('new-looting-or-prospector-223', 223, first(rangedSeats, choice(['looting', 'prospector', 'punch'])))
  const lucky = armor('recorded-lucky-explorer-224', 224, first(armorSeats, choice(['lucky-explorer', 'deflect', 'chilling'], 'lucky-explorer', 2)))
  const noLucky = armor('unselected-lucky-explorer-225', 225, first(armorSeats, choice(['lucky-explorer', 'deflect', 'chilling'])))
  const document = await seed(page, { weapons: [melee], rangedWeapons: [range], armors: [lucky, noLucky], artifacts: [] })
  const view = await openComposition(page)
  await view.configure(13, 11)
  await view.budget.fill('1')
  await view.confirm(melee, range, lucky, noLucky)
  await view.confirmPositions(range)
  await view.submit()
  await expect(view.builds).toHaveCount(4)
  expect(await counts(view.summary, '複合効果の範囲外')).toBe(2)
  for (const body of [lucky, noLucky]) {
    const bonus = body === lucky ? 11 * 0.05 * 3 : 0
    const current = await uniqueByPoints(view.rows(body), 0)
    await checkUnits(current, expectedGenerated(13, [3], 1, bonus))
    const upgraded = await uniqueByPoints(view.rows(body), 1)
    await expect(planChanges(upgraded)).toHaveText(/Prospector/)
    await checkUnits(upgraded, expectedGenerated(13, [3, 1], 1, bonus))
  }
  await expect(view.upgrade(noLucky)).toHaveCount(0)
  expect(await readDocument(page)).toBe(document)
})

test('keeps confirmed current copies with incomplete upgrades and rechecks both attestations after storage changes', async ({ page, context }) => {
  const chosen = axe('editable-positions-231', 231, first(meleeSeats, choice(['prospector', 'leeching', 'chains'], 'prospector')))
  const incomplete = axe('unknown-remaining-positions-232', 232, [{ candidates: ['prospector'], selected: { enchantmentId: 'prospector', tier: 2 } }])
  const unknownGold = axe('unconfirmed-gold-tier-233', 233, meleeSeats, {
    research: { enchantments: [{ enchantmentId: 'prospector', tier: 2, source: 'gilded' }] },
  })
  const range = bow('verification-companion-235', 235)
  const body = armor('verification-companion-236', 236)
  const initial = { weapons: [chosen, incomplete, unknownGold], rangedWeapons: [range], armors: [body], artifacts: [] } satisfies Inventory
  const document = await seed(page, initial)
  const view = await openComposition(page)
  await view.configure(14, 0)
  await view.budget.fill('3')
  await view.confirm(chosen, incomplete, range, body)
  await view.submit()
  await expect(view.builds).toHaveCount(2)
  expect(await counts(view.summary, '強化を保留した個体')).toBe(2)
  await expect(view.upgrade(incomplete)).toHaveCount(0)
  await expect(view.held(unknownGold)).toBeVisible()
  await checkUnits(await uniqueByPoints(view.rows(incomplete), 0), expectedGenerated(14, [2]))
  await view.confirmPositions(chosen)
  await view.submit()
  await expect(view.builds).toHaveCount(3)
  expect(await counts(view.summary, '強化を保留した個体')).toBe(1)
  await checkUnits(await uniqueByPoints(view.rows(chosen), 2), expectedGenerated(14, [2]))
  expect(await readDocument(page)).toBe(document)

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  const edited = axe(chosen.instanceId, 239, first(meleeSeats, choice(['prospector', 'leeching', 'chains'], 'prospector', 2)))
  async function importInventory(inventory: Inventory) {
    const editedDocument = { version: 6, inventory }
    await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify(editedDocument))
    await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
    await expect.poll(async () => JSON.parse((await readDocument(page))!)).toEqual(editedDocument)
  }
  const recorded = { ...initial, weapons: [edited, incomplete, unknownGold] } satisfies Inventory
  await importInventory(recorded)
  await expect(view.candidate(edited)).toContainText('Power 239')
  await expect(view.current(edited)).not.toBeChecked()
  await expect(view.upgrade(edited)).not.toBeChecked()
  await expect(view.builds).toHaveCount(0)
  const afterEdit = await readDocument(page)

  await view.confirm(edited, incomplete, range, body)
  await view.submit(3)
  await expect(view.rows(edited)).toHaveCount(1)
  await checkUnits(await uniqueByPoints(view.rows(edited), 0), expectedGenerated(14, [2]))
  await view.confirmPositions(edited)
  await view.submit()
  const upgraded = await uniqueByPoints(view.rows(edited), 3)
  await expect(planChanges(upgraded)).toHaveText(/Tier II\s*→\s*Tier III\s*·\s*3点/)
  await checkUnits(upgraded, expectedGenerated(14, [3]))
  expect(await readDocument(page)).toBe(afterEdit)

  await importInventory({ ...recorded, armors: [] })
  await expect(view.candidate(body)).toHaveCount(0)
  const noArmor = await readDocument(page)
  await view.confirm(edited, incomplete, range)
  await view.budget.fill('3')
  await view.confirmPositions(edited)
  await view.submit()
  await expect(view.builds).toHaveCount(0)
  for (const label of ['合法な装備個体の組み合わせ', '予算内の確認済みプラン', '比較したプラン', '未探索のプラン']) {
    expect(await counts(view.summary, label)).toBe(0)
  }
  expect(await readDocument(page)).toBe(noArmor)
  await editor.close()
})
