import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const panelTitle = 'Soul獲得とArtifact使用判定の構成比較'
const itemConfirmation = '対象Soul寄与と有効状態を確認した'
const modelConfirmation = '指定した条件で比較する'
const baseConfirmationLabel = '基礎Gathering寄与0を確認した'
const boostConfirmationLabel = '標準Soul Gathering Boostだけが有効（基礎Gathering寄与0）'

const chosen = (enchantmentId: string, tier: EnchantmentTier, candidates = [enchantmentId]) => ({
  candidates, selected: { enchantmentId, tier },
})
type Melee = Inventory['weapons'][number]
function knife(instanceId: string, powerLevel: number, enchantment?: { enchantmentId: string; tier: EnchantmentTier },
  extras: Pick<Melee, 'gilded' | 'research'> = {},
): Melee {
  // Canonical v6 key order preserves the exact document through the existing
  // hydration save. These are synthetic owned equipment records for browser use.
  return {
    instanceId, weaponId: 'soul-knife', powerLevel,
    ...(extras.research ? { research: extras.research } : {}),
    enchantmentSlots: [
      enchantment
        ? chosen(enchantment.enchantmentId, enchantment.tier, [enchantment.enchantmentId, 'sharpness', 'radiance'])
        : chosen('sharpness', 1, ['anima-conduit', 'sharpness', 'radiance']),
      chosen('stunning', 1, ['stunning', 'weakening', 'exploding']),
      chosen('leeching', 1, ['leeching', 'critical-hit', 'committed']),
    ],
    ...(extras.gilded ? { gilded: extras.gilded } : {}),
    isFavorite: true, notes: 'Synthetic Soul composition browser case',
  }
}
const bow = {
  instanceId: 'plain-bow', weaponId: 'bow', powerLevel: 162,
  enchantmentSlots: [
    chosen('power', 1, ['power', 'multishot', 'prospector']),
    chosen('infinity', 1, ['infinity', 'piercing', 'punch']),
    chosen('tempo-theft', 1, ['tempo-theft', 'ricochet', 'rapid-fire']),
  ],
} satisfies NonNullable<Inventory['rangedWeapons']>[number]
const armor = {
  instanceId: 'plain-armor', armorId: 'mercenary-armor', powerLevel: 163,
  enchantmentSlots: [
    chosen('deflect', 1, ['deflect', 'burning', 'thorns']),
    chosen('cool-down', 1, ['cool-down', 'protection', 'swiftfooted']),
    chosen('potion-barrier', 1, ['potion-barrier', 'prospector', 'lucky-explorer']),
  ],
} satisfies NonNullable<Inventory['armors']>[number]
const boostArmor = {
  ...armor, instanceId: 'boost-armor', armorId: 'wither-armor', powerLevel: 164,
} satisfies NonNullable<Inventory['armors']>[number]

function artifact(instanceId: string, catalogId: 'harvester' | 'lightning-rod', powerLevel: number): NonNullable<Inventory['catalogItems']>[number] {
  return { instanceId, category: 'artifact', catalogId, powerLevel }
}
const harvester = artifact('harvest-relic', 'harvester', 165)
const rod = artifact('storm-relic', 'lightning-rod', 166)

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
  await purpose.selectOption('souls')
  const panel = page.getByRole('region', { name: panelTitle, exact: true })
  await expect(panel.getByRole('heading', { name: panelTitle, exact: true })).toBeVisible()
  const kills = panel.getByRole('spinbutton', { name: /適格撃破数/ })
  const siphon = panel.getByRole('spinbutton', { name: /適格Siphon抽選数/ })
  const start = panel.getByRole('spinbutton', { name: '開始Soul残量', exact: true })
  const cap = panel.getByRole('spinbutton', { name: '最大Soul残量', exact: true })
  const amount = panel.getByRole('spinbutton', { name: /生成個数倍率/ })
  const artifactCount = panel.getByRole('combobox', { name: 'Artifact枠数', exact: true })
  const target = panel.getByRole('combobox', { name: '目標Artifact', exact: true })
  const mode = panel.getByRole('combobox', { name: '乱数条件', exact: true })
  const successes = panel.getByRole('spinbutton', { name: /Siphon発動成功数/ })
  const initialSeed = panel.getByRole('spinbutton', { name: /初期seed/ })
  const cooldownTag = panel.getByRole('combobox', { name: /自枠Cooldownタグ/ })
  const model = panel.getByRole('checkbox', { name: modelConfirmation, exact: true })
  const search = panel.getByRole('button', { name: 'Soul残量で構成を比較', exact: true })
  const candidate = (id: string) => panel.locator('[data-soul-candidate="' + id + '"]')
  const confirmation = (id: string) => candidate(id).getByRole('checkbox', { name: itemConfirmation, exact: true })
  const baseConfirmation = (id: string) => candidate(id).getByRole('checkbox', { name: baseConfirmationLabel, exact: true })
  const boostConfirmation = (id: string) => candidate(id).getByRole('checkbox', { name: boostConfirmationLabel, exact: true })
  const builds = panel.locator('[data-soul-build]')
  return {
    owned, purpose, panel, kills, siphon, start, cap, amount, artifactCount, target, mode,
    successes, initialSeed, cooldownTag, model, search, candidate, confirmation, baseConfirmation, boostConfirmation, builds,
    summary: panel.getByLabel('Soul構成比較件数', { exact: true }),
    retention: (id: string) => candidate(id).getByText('条件付きの保持理由', { exact: true }),
    build: (id: string) => panel.locator("[data-soul-build*='" + JSON.stringify(id) + "']"),
    held: (id: string) => panel.locator('[data-soul-held="' + id + '"]'),
    confirm: async (...ids: string[]) => {
      for (const id of ids) {
        await confirmation(id).check()
        if (id === armor.instanceId) await baseConfirmation(id).check()
        if (id === boostArmor.instanceId) await boostConfirmation(id).check()
      }
    },
    configure: async ({ k = '0', h = '0', r = '0', balance = '0', maximum = '100', multiplier = '1',
      count = '1', artifact = 'harvester' } = {}) => {
      await kills.fill(k)
      await siphon.fill(h)
      await start.fill(balance)
      await cap.fill(maximum)
      await amount.fill(multiplier)
      await artifactCount.selectOption(count)
      await target.selectOption(artifact)
      await mode.selectOption('successes')
      await successes.fill(r)
      await cooldownTag.selectOption('inactive')
      await model.check()
    },
  }
}

function metric(section: Locator, label: string) {
  return section.locator('dt').filter({ hasText: new RegExp('^' + label + '$') }).locator('xpath=following-sibling::dd[1]')
}

async function checkValue(row: Locator, label: string, expected: number) {
  await expect(row).toBeVisible()
  const actual = (await metric(row, label).innerText()).replaceAll(',', '')
  expect(actual).toMatch(/^\d+(?:\.\d+)?$/)
  expect(Number(actual)).toBeCloseTo(expected, 3)
}

async function checkResult(row: Locator, balance: number, allowed: boolean) {
  await checkValue(row, '条件付き残量', balance)
  await expect(metric(row, '目標Artifact判定')).toHaveText(allowed ? '真' : '偽')
}

function successCount(seed: number, opportunities: number) {
  let current = BigInt(seed)
  let successes = 0
  for (let draw = 0; draw < opportunities; draw++) {
    current = (0x0bb38435n * current + 0x3619636bn) % (1n << 32n)
    if ((current & 0x7fffffn) < 1677722n) successes++
  }
  return successes
}

test('compares ordinary and fixed Siphon tiers at the exact Harvester threshold', async ({ page }) => {
  const weak = knife('plain-siphon-i', 171, { enchantmentId: 'soul-siphon', tier: 1 })
  const strong = knife('plain-siphon-ii', 172, { enchantmentId: 'soul-siphon', tier: 2 })
  const fixed = { ...knife('fixed-siphon-i', 173), weaponId: 'eternal-knife' } satisfies Melee
  const document = await seed(page, {
    weapons: [weak, strong, fixed], rangedWeapons: [bow], armors: [armor], artifacts: [], catalogItems: [harvester],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure({ k: '2', h: '2', r: '2', balance: '15.5' })
  await view.confirm(weak.instanceId, strong.instanceId, fixed.instanceId, bow.instanceId, armor.instanceId, harvester.instanceId)
  await view.search.click()

  await expect(view.builds).toHaveCount(3)
  // One base Knife point, one Siphon object, one Harvester = Gathering 3.
  // Tier II produces 2 + 2×3 requests, whereas Tier I produces 2 + 2.
  for (const id of [weak.instanceId, strong.instanceId, fixed.instanceId]) {
    await checkValue(view.build(id), 'Soul Gathering', 3)
    await checkValue(view.build(id), '1適用の増分', 3)
  }
  await checkResult(view.build(weak.instanceId), 27.5, false)
  await checkResult(view.build(fixed.instanceId), 27.5, false)
  await checkResult(view.build(strong.instanceId), 39.5, false)

  await view.start.fill('16')
  await view.model.check()
  await view.search.click()
  await checkResult(view.build(strong.instanceId), 40, true)
  await checkResult(view.build(weak.instanceId), 28, false)
  await checkResult(view.build(fixed.instanceId), 28, false)
  await expect(view.builds.first()).toContainText(strong.instanceId)
  await expect(metric(view.summary, '比較内の推薦候補')).toHaveText('1')
  await expect(view.retention(strong.instanceId)).toBeVisible()
  await expect(view.retention(weak.instanceId)).toHaveCount(0)
  await expect(view.retention(fixed.instanceId)).toHaveCount(0)
  await view.retention(strong.instanceId).click()
  for (const id of [bow.instanceId, armor.instanceId, harvester.instanceId]) {
    await expect(view.candidate(strong.instanceId).locator('details')).toContainText(id)
  }

  await view.amount.fill('2')
  await view.cap.fill('40')
  await view.model.check()
  await view.search.click()
  // Doubling the count of accepted requests fills all three gauges to the cap.
  await expect(metric(view.summary, '比較内の推薦候補')).toHaveText('3')
  for (const id of [weak.instanceId, strong.instanceId, fixed.instanceId]) {
    await checkResult(view.build(id), 40, true)
    await expect(view.retention(id)).toBeVisible()
  }
  expect(await readDocument(page)).toBe(document)
})

test('keeps fractional Soul, applies the armor boost, caps each addition and checks the target slot tag', async ({ page }) => {
  const normalAnima = knife('normal-anima-iii', 181, { enchantmentId: 'anima-conduit', tier: 3 })
  const goldAnima = knife('gold-anima-i', 182, undefined, {
    gilded: { enchantmentId: 'anima-conduit', tier: 1 },
  })
  const document = await seed(page, {
    weapons: [normalAnima, goldAnima], rangedWeapons: [bow], armors: [boostArmor],
    artifacts: [], catalogItems: [rod, harvester],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure({ k: '1', h: '1', r: '1', balance: '10', artifact: 'lightning-rod' })
  await view.confirm(normalAnima.instanceId, goldAnima.instanceId, bow.instanceId, boostArmor.instanceId, rod.instanceId)
  await view.search.click()

  await expect(view.builds).toHaveCount(2)
  // Anima gives +1 per selected object, regardless of tier/source. The boost
  // turns Gathering 3 into a 4.5 increment. Without Siphon, R adds no requests.
  for (const id of [normalAnima.instanceId, goldAnima.instanceId]) {
    await checkValue(view.build(id), 'Soul Gathering', 3)
    await checkValue(view.build(id), 'Soul Gathering Multiplier', 1.5)
    await checkValue(view.build(id), '1適用の増分', 4.5)
    await checkResult(view.build(id), 14.5, false)
    await expect(view.build(id)).toContainText(rod.instanceId)
    await expect(view.build(id)).not.toContainText(harvester.instanceId)
  }

  await view.start.fill('10.5')
  await view.search.click()
  await checkResult(view.build(normalAnima.instanceId), 15, true)
  await checkResult(view.build(goldAnima.instanceId), 15, true)

  await view.cap.fill('14.5')
  await view.search.click()
  await checkResult(view.build(normalAnima.instanceId), 14.5, false)
  await view.cap.fill('15.5')
  await view.kills.fill('2')
  await view.search.click()
  await checkResult(view.build(normalAnima.instanceId), 15.5, true)

  await view.cooldownTag.selectOption('active')
  await view.search.click()
  await checkResult(view.build(normalAnima.instanceId), 15.5, false)
  await view.cooldownTag.selectOption('inactive')
  await view.target.selectOption('harvester')
  await view.model.check()
  await view.confirm(normalAnima.instanceId, goldAnima.instanceId, bow.instanceId, boostArmor.instanceId, harvester.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(2)
  await expect(view.build(normalAnima.instanceId)).toContainText(harvester.instanceId)
  await expect(view.build(normalAnima.instanceId)).not.toContainText(rod.instanceId)
  await checkResult(view.build(normalAnima.instanceId), 15.5, false)
  expect(await readDocument(page)).toBe(document)
})

test('uses one Artifact of each type, holds unconfirmed copies and cannot fill three slots with duplicate types', async ({ page }) => {
  const melee = knife('known-knife', 191, { enchantmentId: 'soul-siphon', tier: 1 })
  const unknownGold = knife('research-gilded-knife', 192, undefined, {
    research: { enchantments: [{ enchantmentId: 'soul-siphon', tier: 3, source: 'gilded' }] },
  })
  const otherHarvester = artifact('another-harvester', 'harvester', 193)
  const otherRod = artifact('another-rod', 'lightning-rod', 194)
  const document = await seed(page, {
    weapons: [melee, unknownGold], rangedWeapons: [bow], armors: [armor],
    artifacts: [], catalogItems: [harvester, otherHarvester, rod, otherRod],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure({ k: '5', count: '2' })
  await view.confirm(melee.instanceId, bow.instanceId, armor.instanceId, harvester.instanceId, rod.instanceId, otherRod.instanceId)
  await view.search.click()

  await expect(view.builds).toHaveCount(2)
  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('4')
  await expect(metric(view.summary, '比較した構成')).toHaveText('2')
  await expect(metric(view.summary, '保留した所持個体')).toHaveText('2')
  await expect(metric(view.summary, '条件不足の構成')).toHaveText('2')
  await expect(metric(view.summary, '複合効果の範囲外')).toHaveText('0')
  await expect(metric(view.summary, '未探索の構成')).toHaveText('0')
  await expect(view.held(otherHarvester.instanceId)).toBeVisible()
  await expect(view.held(unknownGold.instanceId)).toContainText('金色枠のEnchantまたはTierが未確認')
  await expect(view.build(otherHarvester.instanceId)).toHaveCount(0)
  await expect(view.build(unknownGold.instanceId)).toHaveCount(0)
  await expect(metric(view.held(unknownGold.instanceId), '条件付き残量')).toHaveCount(0)
  for (const id of [rod.instanceId, otherRod.instanceId]) {
    const result = view.build(id)
    await expect(result).toContainText(harvester.instanceId)
    await checkValue(result, 'Soul Gathering', 4)
    await checkResult(result, 20, false)
    const ids = JSON.parse((await result.getAttribute('data-soul-build'))!) as string[]
    expect(ids).toHaveLength(5)
    expect(new Set(ids).size).toBe(5)
  }

  await view.confirm(otherHarvester.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(4)
  await expect(metric(view.summary, '比較した構成')).toHaveText('4')
  await expect(metric(view.summary, '条件不足の構成')).toHaveText('0')
  await expect(view.build(harvester.instanceId).filter({ hasText: otherHarvester.instanceId })).toHaveCount(0)
  await expect(view.build(rod.instanceId).filter({ hasText: otherRod.instanceId })).toHaveCount(0)

  await view.artifactCount.selectOption('3')
  await view.model.check()
  await view.search.click()
  await expect(view.builds).toHaveCount(0)
  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('0')
  await expect(view.panel.getByRole('status')).toContainText('比較できる完全構成がありません')
  expect(await readDocument(page)).toBe(document)
})

test('preserves unknown versus zero and requires confirmation of updated owned effects before comparing', async ({ page, context }) => {
  const before = knife('edited-knife', 201, { enchantmentId: 'soul-siphon', tier: 1 })
  const inventory = {
    weapons: [before], rangedWeapons: [bow], armors: [armor], artifacts: [], catalogItems: [rod],
  } satisfies Inventory
  const document = await seed(page, inventory)
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  const withheld = view.panel.getByRole('status').filter({ hasText: 'Soul残量は保留です' })
  await view.configure({ k: '', artifact: 'lightning-rod' })
  await view.confirm(before.instanceId, bow.instanceId, armor.instanceId, rod.instanceId)
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.kills.fill('0')
  await view.successes.fill('')
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)
  await view.successes.fill('0')
  await view.model.uncheck()
  await view.search.click()
  await expect(withheld).toBeVisible()
  await expect(view.builds).toHaveCount(0)
  await view.model.check()
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkResult(view.builds.first(), 0, false)
  expect(await readDocument(page)).toBe(document)

  await view.siphon.fill('1')
  await view.successes.fill('1')
  await view.search.click()
  await checkResult(view.builds.first(), 3, false)

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  async function importInventory(next: Inventory) {
    const value = { version: 6, inventory: next }
    await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify(value))
    await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
    await expect.poll(async () => JSON.parse((await readDocument(page))!)).toEqual(value)
  }
  const after = knife(before.instanceId, 203, { enchantmentId: 'soul-siphon', tier: 3 })
  const updated = { ...inventory, weapons: [after] } satisfies Inventory
  await importInventory(updated)
  await expect(view.candidate(after.instanceId)).toContainText('Power 203')
  await expect(view.panel.getByRole('status')).toContainText('所持装備が更新されました。対象寄与を再確認してください。')
  for (const id of [after.instanceId, bow.instanceId, armor.instanceId, rod.instanceId]) {
    await expect(view.confirmation(id)).not.toBeChecked()
  }
  await expect(view.baseConfirmation(armor.instanceId)).not.toBeChecked()
  await expect(view.builds).toHaveCount(0)
  const changedDocument = await readDocument(page)
  await view.model.check()
  await view.confirm(bow.instanceId, armor.instanceId, rod.instanceId)
  await view.search.click()
  await expect(view.held(after.instanceId)).toBeVisible()
  await expect(view.builds).toHaveCount(0)

  await view.confirm(after.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkResult(view.builds.first(), 15, true)
  expect(await readDocument(page)).toBe(changedDocument)

  await importInventory({ ...updated, rangedWeapons: [] })
  await expect(view.candidate(bow.instanceId)).toHaveCount(0)
  await view.model.check()
  await view.confirm(after.instanceId, armor.instanceId, rod.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(0)
  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('0')
  const missingDocument = await readDocument(page)

  const oldLoadouts = page.getByRole('region', { name: '用途に合う装備構成を探す' })
  await oldLoadouts.getByRole('button', { name: '所持装備から構成を探索' }).click()
  await expect(oldLoadouts.getByRole('status').filter({ hasText: '条件内の構成' })).toContainText('条件内の構成 0通り')
  await view.purpose.selectOption('emeralds')
  await expect(view.panel).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'エメラルド獲得の構成比較', exact: true })).toBeVisible()
  expect(await readDocument(page)).toBe(missingDocument)
  await editor.close()
})

test('replays a fresh seed and compares the equal-weight low-bit population without calling it a game probability', async ({ page }) => {
  const weak = knife('seed-siphon-i', 211, { enchantmentId: 'soul-siphon', tier: 1 })
  const strong = knife('seed-siphon-iii', 212, { enchantmentId: 'soul-siphon', tier: 3 })
  const document = await seed(page, {
    weapons: [weak, strong], rangedWeapons: [bow], armors: [armor], artifacts: [], catalogItems: [harvester],
  })
  const initialSeed = 610839777
  const opportunities = 9
  const fired = successCount(initialSeed, opportunities)
  expect(fired).toBe(2)
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure({ k: '1', h: String(opportunities), r: String(fired), balance: '8.5' })
  await view.confirm(weak.instanceId, strong.instanceId, bow.instanceId, armor.instanceId, harvester.instanceId)
  await view.search.click()

  const weakBalance = 8.5 + 3 * (1 + fired)
  const strongBalance = 8.5 + 3 * (1 + 5 * fired)
  await checkResult(view.build(weak.instanceId), weakBalance, false)
  await checkResult(view.build(strong.instanceId), strongBalance, true)

  await view.mode.selectOption('seed')
  await view.initialSeed.fill(String(initialSeed))
  await view.model.check()
  await view.search.click()
  await checkResult(view.build(weak.instanceId), weakBalance, false)
  await checkResult(view.build(strong.instanceId), strongBalance, true)
  await expect(view.builds.first()).toContainText(strong.instanceId)

  await view.kills.fill('0')
  await view.start.fill('25')
  await view.siphon.fill('1')
  await view.mode.selectOption('population')
  await view.model.check()
  await view.search.click()
  await expect(view.builds).toHaveCount(2)
  // The odd update multiplier permutes low-23-bit states. With exactly one
  // draw there are 1,677,722 successful initial states. Only Tier III
  // transforms such a success into the 40-Soul threshold.
  await expect(metric(view.build(weak.instanceId), '真となる初期状態数')).toHaveText('0 / 8,388,608（0%）')
  await expect(metric(view.build(strong.instanceId), '真となる初期状態数')).toHaveText('1,677,722 / 8,388,608（20%）')
  await expect(metric(view.build(weak.instanceId), '条件付き残量')).toHaveText('25.0 ～ 28.0')
  await expect(metric(view.build(strong.instanceId), '条件付き残量')).toHaveText('25.0 ～ 40.0')
  await checkValue(view.build(weak.instanceId), '平均残量', 25.6)
  await checkValue(view.build(strong.instanceId), '平均残量', 28)
  await expect(metric(view.build(strong.instanceId), '目標Artifact判定')).toHaveText('初期状態によって変動')
  await expect(metric(view.summary, '比較内の推薦候補')).toHaveText('1')
  await expect(view.builds.first()).toContainText(strong.instanceId)
  await expect(view.panel).toContainText('等重み')
  await expect(view.panel).toContainText(/実ゲーム.*確率/)
  expect(await readDocument(page)).toBe(document)
})

test('applies the verified armor boost to every Siphon request even without eligible kills', async ({ page }) => {
  const melee = knife('siphon-only-source', 221, { enchantmentId: 'soul-siphon', tier: 3 })
  const document = await seed(page, {
    weapons: [melee], rangedWeapons: [bow], armors: [armor, boostArmor], artifacts: [], catalogItems: [harvester],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure({ k: '0', h: '1', r: '1', multiplier: '2' })
  await view.confirm(melee.instanceId, bow.instanceId, armor.instanceId, boostArmor.instanceId, harvester.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(2)

  // One Tier III success emits five requests. A=2 doubles their number,
  // and the confirmed armor boost multiplies every accepted request.
  await checkValue(view.build(armor.instanceId), '1適用の増分', 3)
  await checkValue(view.build(boostArmor.instanceId), '1適用の増分', 4.5)
  await checkResult(view.build(armor.instanceId), 30, false)
  await checkResult(view.build(boostArmor.instanceId), 45, true)
  await expect(view.builds.first()).toContainText(boostArmor.instanceId)
  expect(await readDocument(page)).toBe(document)
})


test('holds armor with no separately confirmed base or boost condition and restores just the verified combinations', async ({ page }) => {
  const melee = knife('armor-attestation-source', 231, { enchantmentId: 'soul-siphon', tier: 1 })
  const document = await seed(page, {
    weapons: [melee], rangedWeapons: [bow], armors: [armor, boostArmor], artifacts: [], catalogItems: [rod],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configure({ k: '1', balance: '12', artifact: 'lightning-rod' })
  await view.confirm(melee.instanceId, bow.instanceId, rod.instanceId)
  await view.confirmation(armor.instanceId).check()
  await view.confirmation(boostArmor.instanceId).check()
  await expect(view.baseConfirmation(armor.instanceId)).not.toBeChecked()
  await expect(view.boostConfirmation(boostArmor.instanceId)).not.toBeChecked()
  await view.search.click()
  await expect(view.builds).toHaveCount(0)
  await expect(view.held(armor.instanceId)).toBeVisible()
  await expect(view.held(boostArmor.instanceId)).toBeVisible()
  await expect(metric(view.held(armor.instanceId), '条件付き残量')).toHaveCount(0)

  await view.baseConfirmation(armor.instanceId).check()
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkResult(view.build(armor.instanceId), 15, true)
  await expect(view.held(boostArmor.instanceId)).toBeVisible()

  await view.boostConfirmation(boostArmor.instanceId).check()
  await view.search.click()
  await expect(view.builds).toHaveCount(2)
  await checkResult(view.build(boostArmor.instanceId), 16.5, true)
  await expect(view.retention(boostArmor.instanceId)).toBeVisible()
  await expect(view.retention(armor.instanceId)).toHaveCount(0)

  await view.boostConfirmation(boostArmor.instanceId).uncheck()
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await expect(view.held(boostArmor.instanceId)).toBeVisible()
  await expect(view.retention(boostArmor.instanceId)).toHaveCount(0)
  await checkResult(view.build(armor.instanceId), 15, true)
  expect(await readDocument(page)).toBe(document)
})
