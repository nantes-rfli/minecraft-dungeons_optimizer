import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const loadoutGrantPath = /\/loadout-purpose-support\.json(?:\?.*)?$/
const ownedGrantPath = /\/inventory-purpose-support\.json(?:\?.*)?$/
const loadoutTitle = '用途に合う装備構成を探す'
const selected = (enchantmentId: string, tier: EnchantmentTier) => ({
  candidates: [enchantmentId], selected: { enchantmentId, tier },
})

const inventory: Inventory = {
  weapons: [{
    instanceId: 'axe-leader', weaponId: 'double-axe', powerLevel: 240,
    enchantmentSlots: [selected('prospector', 2), selected('looting', 2), selected('Sharpness', 2)],
  }],
  rangedWeapons: [{
    instanceId: 'bow-utility', weaponId: 'bow', powerLevel: 238,
    enchantmentSlots: [selected('infinity', 2), selected('tempo-theft', 2), selected('power', 2)],
  }],
  armors: [{
    instanceId: 'wither-companion', armorId: 'wither-armor', powerLevel: 245,
    enchantmentSlots: [selected('cool-down', 2)],
  }],
  artifacts: [{ instanceId: 'mushroom', artifactId: 'death-cap-mushroom', powerLevel: 237 }],
  catalogItems: [
    { instanceId: 'pickaxe-built-in', category: 'melee', catalogId: 'diamond-pickaxe', powerLevel: 241 },
    {
      instanceId: 'pickaxe-fixed-overlap', category: 'melee', catalogId: 'diamond-pickaxe', powerLevel: 242,
      enchantmentSlots: [selected('Prospector', 3)],
    },
    { instanceId: 'boots-first', category: 'artifact', catalogId: 'boots-of-swiftness', powerLevel: 233 },
    { instanceId: 'boots-second', category: 'artifact', catalogId: 'boots-of-swiftness', powerLevel: 236 },
  ],
}

interface GrantManifest {
  readonly schemaVersion: number
  readonly revision: string
  readonly effectIds: readonly string[]
}

async function readGrant(file: string): Promise<GrantManifest> {
  return JSON.parse(await readFile(new URL('../research/runtime/' + file + '.json', import.meta.url), 'utf8'))
}

async function overrideGrant(page: Page, path: RegExp, manifest: Partial<GrantManifest>) {
  await page.route(path, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default ' + JSON.stringify(manifest),
  }))
}

async function seed(page: Page, value = inventory) {
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 6, inventory: value }, null, 2))
  }, { key: inventoryKey, value })
}

async function verifyOrPreviewLoadoutGrant(page: Page) {
  const loadouts = await readGrant('loadout-purpose-support')
  const owned = await readGrant('inventory-purpose-support')
  expect(new Set(owned.effectIds).size).toBe(39)
  if (loadouts.effectIds.length || process.env.MCD_LOADOUT_REQUIRE_ACTIVE_GRANT === '1') {
    expect([...loadouts.effectIds].sort()).toEqual([...owned.effectIds].sort())
    return
  }
  // Pending or fully withdrawn support can still exercise the UI against the reviewed parent grants.
  await overrideGrant(page, loadoutGrantPath, { ...loadouts, effectIds: owned.effectIds })
}

function view(page: Page) {
  const owned = page.getByRole('region', { name: '用途から候補を探す' })
  const loadouts = page.getByRole('region', { name: loadoutTitle })
  return {
    owned,
    loadouts,
    purpose: owned.getByRole('combobox', { name: '用途', exact: true }),
    item: (id: string) => owned.locator('[data-instance-id="' + id + '"]'),
    filter: owned.getByRole('searchbox', { name: '表示する所持装備を絞る' }),
    artifactCount: loadouts.getByRole('combobox', { name: 'Artifactの装備数' }),
    start: loadouts.getByRole('button', { name: '所持装備から構成を探索' }),
    counts: loadouts.getByRole('status').filter({ hasText: '条件内の構成' }),
    examples: loadouts.locator('details').filter({ has: page.locator('summary').getByText(/^構成例 \d+$/) }),
    replacement: loadouts.getByRole('status').filter({ hasText: '入手候補で組み替える場合' }),
    trial: page.getByRole('region', { name: '入手候補を試す' }),
  }
}

async function openExample(example: Locator) {
  await example.locator('summary').click()
  return example.locator(':scope > ul > li')
}

async function applyProspectorTrial(trial: Locator) {
  await trial.getByRole('combobox', { name: '入手候補', exact: true }).selectOption('melee:pickaxe')
  await trial.getByRole('combobox', { name: '通常枠 1', exact: true }).selectOption('prospector')
  await trial.getByRole('combobox', { name: '通常枠 1のTier', exact: true }).selectOption('3')
  await trial.getByRole('button', { name: 'この入手候補を評価' }).click()
}

test('counts legal assignments, excludes a fixed-roll conflict with an imported enchantment alias, and uses unique artifact types', async ({ page }) => {
  await seed(page)
  await verifyOrPreviewLoadoutGrant(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await expect(result.counts).toHaveCount(0)
  await expect(result.artifactCount.getByRole('option')).toHaveCount(4)
  await result.start.click()
  await expect(result.counts).toContainText(/条件内の構成 2通り.*確認値のある候補 1通り/)
  await result.artifactCount.selectOption('1')
  await expect(result.counts).toContainText(/条件内の構成 6通り.*確認値のある候補 3通り/)
  await result.artifactCount.selectOption('2')
  await expect(result.counts).toContainText(/条件内の構成 4通り.*確認値のある候補 2通り.*情報不足の候補 0通り/)
  await expect(result.examples).toHaveCount(2)
  await expect(result.loadouts.getByText(/構成全体の実効性能と効果の合成は未評価/)).toBeVisible()
  await result.loadouts.getByText(/^構成候補から除いた装備/).click()
  await expect(result.loadouts.getByText(/pickaxe-fixed-overlap.*枠、組み合わせ、またはTierを確認できない/)).toBeVisible()

  const bootCopies = new Set<string>()
  for (const example of await result.examples.all()) {
    const items = await openExample(example)
    await expect(items).toHaveCount(5)
    await expect(items.nth(0)).toContainText(/近接.*axe-leader/)
    await expect(items.nth(1)).toContainText(/遠距離.*bow-utility/)
    await expect(items.nth(2)).toContainText(/防具.*wither-companion/)
    await expect(items.filter({ hasText: /Artifact.*mushroom/ })).toHaveCount(1)
    const boots = items.filter({ hasText: /Artifact.*boots-(first|second)/ })
    await expect(boots).toHaveCount(1)
    bootCopies.add((await boots.innerText()).match(/boots-(first|second)/)![0])
  }
  expect(bootCopies).toEqual(new Set(['boots-first', 'boots-second']))
  await result.artifactCount.selectOption('3')
  await expect(result.counts).toContainText(/条件内の構成 0通り.*確認値のある候補 0通り/)
  await expect(result.examples).toHaveCount(0)
})

test('finds confirmed slot indicators for each of the ten purposes in the active scope', async ({ page }) => {
  await seed(page)
  await verifyOrPreviewLoadoutGrant(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await result.artifactCount.selectOption('1')
  await result.start.click()
  const examples = [
    ['emeralds', 'axe-leader', /採掘者のドロップ確率への補正 · 200%/],
    ['souls', 'wither-companion', /固有のSoul獲得ボーナス · 50%/],
    ['defense', 'wither-companion', /防具固有のダメージ軽減 · 35%/],
    ['healing', 'wither-companion', /固有のライフスティールの割合 · 6%/],
    ['arrows', 'bow-utility', /通常矢を節約する確率 · 32%/],
    ['consumables', 'axe-leader', /消耗品ドロップ確率への補正 · 200%/],
    ['movement', 'bow-utility', /敵から奪う移動速度の割合 · 33%/],
    ['artifact-use', 'wither-companion', /クールダウンEnchantの表示短縮率 · 29%/],
    ['artifact-timing', 'mushroom', /公表基準クールダウン · 30秒/],
    ['weapon-damage', 'axe-leader', /近接ダメージ補正 · 21%/],
  ] as const
  for (const [purpose, instance, fact] of examples) {
    await result.purpose.selectOption(purpose)
    await expect(result.counts).toContainText(/確認値のある候補 [1-9]\d*通り/)
    const membership = result.item(instance).locator('details').filter({ has: page.locator('summary').getByText(/この個体を使う構成例$/) })
    const slots = await openExample(membership)
    await expect(slots).toHaveCount(4)
    const instanceSlot = slots.filter({ hasText: instance })
    await expect(instanceSlot.getByText(fact)).toBeVisible()
    await membership.locator('summary').click()
  }
})

test('shows a saved individual’s qualifying example outside the 12 sample display and keeps full inventory counts under filtering', async ({ page }) => {
  const copies = {
    ...inventory, artifacts: [], catalogItems: [],
    weapons: Array.from({ length: 13 }, (_, index) => ({
      instanceId: 'owned-copy-' + (index + 1), weaponId: 'double-axe' as const, powerLevel: 235 + index,
      enchantmentSlots: [selected('prospector', 2)],
    })),
  }
  await seed(page, copies)
  await verifyOrPreviewLoadoutGrant(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await result.start.click()
  await expect(result.counts).toContainText(/条件内の構成 13通り.*確認値のある候補 13通り/)
  await expect(result.examples).toHaveCount(12)
  await expect(result.examples.filter({ hasText: 'owned-copy-13' })).toHaveCount(0)
  await result.filter.fill('owned-copy-13')
  await expect(result.counts).toContainText(/条件内の構成 13通り.*確認値のある候補 13通り/)
  const membership = result.item('owned-copy-13').locator('details')
    .filter({ has: page.locator('summary').getByText(/この個体を使う構成例$/) })
  const rows = await openExample(membership)
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('owned-copy-13')
  await expect(rows.nth(1)).toContainText('bow-utility')
  await expect(rows.nth(2)).toContainText('wither-companion')
})

test('only shows a prospective same-slot improvement with fixed legal companions and leaves saved inventory untouched', async ({ page }) => {
  await seed(page)
  await verifyOrPreviewLoadoutGrant(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await result.artifactCount.selectOption('1')
  await result.start.click()
  await expect(result.counts).toContainText('条件内の構成 6通り')
  const storage = await page.evaluate(() => ({ ...localStorage }))
  await expect(result.item('pickaxe-built-in').getByText(/この個体を使う構成例$/)).toHaveCount(0)
  await applyProspectorTrial(result.trial)
  await expect(result.replacement).toContainText(/axe-leaderの枠.*ほかの枠を固定/)
  const companions = await openExample(result.replacement.locator('details').filter({ hasText: 'そのまま使う装備' }))
  await expect(companions).toHaveCount(3)
  await expect(companions.nth(0)).toContainText(/遠距離.*bow-utility/)
  await expect(companions.nth(1)).toContainText(/防具.*wither-companion/)
  await expect(companions.nth(2)).toContainText(/Artifact.*(mushroom|boots-first|boots-second)/)
  await expect(result.counts).toContainText('条件内の構成 6通り')
  await result.artifactCount.selectOption('3')
  await expect(result.replacement).toContainText(/同じ条件を保つ構成を所持装備から組めません.*改善判断は保留/)
  await result.trial.getByRole('combobox', { name: '通常枠 1のTier', exact: true }).selectOption('2')
  await expect(result.replacement).toHaveCount(0)
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(storage)
})

test('shows missing required slots and keeps unselected enchantments outside confirmed indicators', async ({ page }) => {
  const incomplete: Inventory = {
    ...inventory, armors: [],
    weapons: [{ instanceId: 'unselected-axe', weaponId: 'double-axe', powerLevel: 240,
      enchantmentSlots: [{ candidates: ['prospector'] }] }],
    catalogItems: [],
  }
  await seed(page, incomplete)
  await verifyOrPreviewLoadoutGrant(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await result.start.click()
  await expect(result.counts).toContainText(/条件内の構成 0通り.*確認値のある候補 0通り/)
  await expect(result.loadouts.getByText(/確認できる装備がない枠 · 防具/)).toBeVisible()
  await expect(result.item('unselected-axe').getByText('評価保留', { exact: true })).toBeVisible()
  await expect(result.examples).toHaveCount(0)
  const editor = await page.context().newPage()
  await editor.goto('/#/storage')
  await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify({
    version: 6, inventory: { ...incomplete, armors: inventory.armors },
  }))
  await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
  await expect(result.counts).toContainText(/条件内の構成 1通り.*確認値のある候補 0通り.*情報不足の候補 1通り/)
  await expect(result.examples).toHaveCount(0)
  await expect(result.item('unselected-axe').getByText(/この個体を使う構成例$/)).toHaveCount(0)
  await editor.close()
})

test('keeps confirmed seat facts visible when another seat leaves the full indicator held', async ({ page }) => {
  await seed(page, {
    ...inventory,
    weapons: [{ instanceId: 'partial-axe', weaponId: 'double-axe', powerLevel: 240, enchantmentSlots: [
      selected('prospector', 2), { candidates: ['prospector'] },
    ] }],
    catalogItems: [{ instanceId: 'hunter-companion', category: 'armor', catalogId: 'hunter-s-armor', powerLevel: 230,
      enchantmentSlots: [selected('lucky-explorer', 1)],
    }],
  })
  await verifyOrPreviewLoadoutGrant(page)
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await result.start.click()
  await expect(result.counts).toContainText(/条件内の構成 2通り.*確認値のある候補 1通り.*情報不足の候補 1通り/)
  await expect(result.examples).toHaveCount(1)
  const slots = await openExample(result.examples.first())
  await expect(slots.nth(0).getByText(/採掘者のドロップ確率への補正 · 200%/)).toBeVisible()
  await expect(slots.nth(0).getByText('この枠の用途指標は未評価です。')).toBeVisible()
  await expect(slots.nth(2)).toContainText('hunter-companion')
})

for (const state of ['missing', 'withdrawn'] as const) {
  test(`a ${state} loadout grant leaves the existing owned recommendation available`, async ({ page }) => {
    await seed(page)
    const { schemaVersion, revision } = await readGrant('loadout-purpose-support')
    await overrideGrant(page, loadoutGrantPath, { schemaVersion, revision, ...(state === 'withdrawn' ? { effectIds: [] } : {}) })
    await page.goto('/#/purpose/inventory')
    const result = view(page)
    await expect(result.owned).toBeVisible()
    await expect(result.item('axe-leader').getByText(/採掘者のドロップ確率への補正 · 200%/).first()).toBeVisible()
    await expect(result.loadouts).toHaveCount(0)
  })
}

test('a withdrawal from the owned parent grant removes only that loadout purpose', async ({ page }) => {
  await seed(page)
  await verifyOrPreviewLoadoutGrant(page)
  const owned = await readGrant('inventory-purpose-support')
  expect(owned.effectIds).toContain('published-artifact-cooldown')
  await overrideGrant(page, ownedGrantPath, {
    ...owned, effectIds: owned.effectIds.filter((id) => id !== 'published-artifact-cooldown'),
  })
  await page.goto('/#/purpose/inventory')
  const result = view(page)
  await expect(result.purpose.locator('option[value="artifact-timing"]')).toHaveCount(0)
  await result.artifactCount.selectOption('1')
  await result.start.click()
  await expect(result.counts).toContainText(/確認値のある候補 3通り/)
  await expect(result.loadouts.getByText(/公表基準クールダウン · \d+秒/)).toHaveCount(0)
})
