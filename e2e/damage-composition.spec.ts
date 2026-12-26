import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const panelTitle = '単発ダメージの構成比較'
const itemConfirmation = '対象攻撃効果と有効状態を確認した'
const cardConfirmation = '同一個体・Powerの中立カードを確認した'
const modelConfirmation = '指定した条件で比較する'

type Roll = { enchantmentId: string; tier: EnchantmentTier }
type Ranged = NonNullable<Inventory['rangedWeapons']>[number]
type Melee = Inventory['weapons'][number]
type Armor = NonNullable<Inventory['armors']>[number]
type Range = readonly [number, number]
type BitsRange = readonly [number, number]

function slots(rolls: readonly Roll[], neutral: readonly string[], alternate: string) {
  return neutral.map((fallback, index) => {
    const selected = rolls[index] ?? { enchantmentId: fallback, tier: 1 as const }
    return { candidates: [...new Set([selected.enchantmentId, fallback, alternate])], selected }
  })
}
function ranged(instanceId: string, weaponId: string, powerLevel: number, rolls: readonly Roll[] = [],
  extras: Pick<Ranged, 'gilded' | 'research'> = {},
): Ranged {
  return {
    ...(extras.research ? { research: extras.research } : {}),
    instanceId, weaponId, powerLevel,
    enchantmentSlots: slots(rolls, ['infinity', 'tempo-theft', 'punch'], 'power'),
    ...(extras.gilded ? { gilded: extras.gilded } : {}),
    isFavorite: true, notes: 'Synthetic single-hit comparison',
  }
}
function melee(instanceId: string, weaponId: Melee['weaponId'], powerLevel: number, rolls: readonly Roll[] = [],
  extras: Pick<Melee, 'gilded'> = {},
): Melee {
  return {
    instanceId, weaponId, powerLevel,
    enchantmentSlots: slots(rolls, ['prospector', 'looting', 'leeching'], 'sharpness'),
    ...(extras.gilded ? { gilded: extras.gilded } : {}),
    isFavorite: true, notes: 'Synthetic single-hit comparison',
  }
}
const normalArmor = {
  instanceId: 'plain-companion', armorId: 'plate-armor', powerLevel: 163,
  enchantmentSlots: slots([], ['deflect', 'cool-down', 'potion-barrier'], 'swiftfooted'),
} satisfies Armor
const rangedArmor = {
  ...normalArmor, instanceId: 'ranged-companion', armorId: 'hunter-s-armor', powerLevel: 169,
} satisfies Armor

const mercenaryAura = {
  ...normalArmor, instanceId: 'unmodeled-mercenary-aura', armorId: 'mercenary-armor', powerLevel: 241,
} satisfies Armor
const meleeBoost = {
  ...normalArmor, instanceId: 'unmodeled-melee-boost', armorId: 'battle-robe', powerLevel: 242,
} satisfies Armor
const cowardiceArmor = {
  ...normalArmor, instanceId: 'unmodeled-cowardice', powerLevel: 243,
  enchantmentSlots: slots([{ enchantmentId: 'cowardice', tier: 2 }], ['deflect', 'cool-down', 'potion-barrier'], 'swiftfooted'),
} satisfies Armor
const recklessArmor = {
  ...normalArmor, instanceId: 'unmodeled-reckless', powerLevel: 244,
  enchantmentSlots: slots([{ enchantmentId: 'reckless', tier: 1 }], ['deflect', 'cool-down', 'potion-barrier'], 'swiftfooted'),
} satisfies Armor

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
  await purpose.selectOption('weapon-damage')
  const panel = page.getByRole('region', { name: panelTitle, exact: true })
  await expect(panel.getByRole('heading', { name: panelTitle, exact: true })).toBeVisible()
  const path = panel.getByRole('combobox', { name: '評価経路', exact: true })
  const mode = panel.getByRole('combobox', { name: '命中モード', exact: true })
  const target = panel.getByRole('combobox', { name: '対象のEnchant判定', exact: true })
  const increase = panel.getByRole('spinbutton', { name: 'DamageIncrease', exact: true })
  const coefficient = panel.getByRole('spinbutton', { name: '比較用実効係数 M', exact: true })
  const health = panel.getByRole('spinbutton', { name: '対象の現在Health', exact: true })
  const maxHealth = panel.getByRole('spinbutton', { name: '対象の最大Health', exact: true })
  const order = panel.getByRole('combobox', { name: '属性・callback順', exact: true })
  const hud = panel.getByRole('checkbox', { name: '直接Cue一致でHUDを計算', exact: true })
  const model = panel.getByRole('checkbox', { name: modelConfirmation, exact: true })
  const search = panel.getByRole('button', { name: '単発値で構成を比較', exact: true })
  const candidate = (id: string) => panel.locator('[data-damage-candidate="' + id + '"]')
  const confirmation = (id: string) => candidate(id).getByRole('checkbox', { name: itemConfirmation, exact: true })
  const neutral = (id: string) => candidate(id).getByRole('checkbox', { name: cardConfirmation, exact: true })
  const lowerCard = (id: string) => candidate(id).getByRole('spinbutton', { name: '中立カード下限', exact: true })
  const upperCard = (id: string) => candidate(id).getByRole('spinbutton', { name: '中立カード上限', exact: true })
  const singleCard = (id: string) => candidate(id).getByRole('spinbutton', { name: '中立カード単発', exact: true })
  const armorConfirmation = (armor: Armor) => candidate(armor.instanceId).getByRole('checkbox', {
    name: /^(?:他の攻撃寄与なし|標準\+30%遠距離効果が1件有効、他の攻撃寄与なし)$/,
  })
  const builds = panel.locator('[data-damage-build]')
  return {
    owned, purpose, panel, path, mode, target, increase, coefficient, health, maxHealth, order, hud, model, search,
    candidate, confirmation, neutral, lowerCard, upperCard, singleCard, armorConfirmation, builds,
    summary: panel.getByLabel('単発構成比較件数', { exact: true }),
    build: (id: string) => panel.locator("[data-damage-build*='" + JSON.stringify(id) + "']"),
    held: (id: string) => panel.locator('[data-damage-held="' + id + '"]'),
    retention: (id: string) => candidate(id).getByText('条件付きの保持理由', { exact: true }),
    confirmArmor: async (...armors: Armor[]) => {
      for (const armor of armors) {
        await confirmation(armor.instanceId).check()
        await armorConfirmation(armor).check()
      }
    },
    confirmWeapons: async (...ids: string[]) => {
      for (const id of ids) await confirmation(id).check()
    },
    observe: async (id: string, lower: number, upper?: number) => {
      await confirmation(id).check()
      if (upper === undefined) await singleCard(id).fill(String(lower))
      else {
        await lowerCard(id).fill(String(lower))
        await upperCard(id).fill(String(upper))
      }
      await neutral(id).check()
    },
    configureRanged: async (shot = 'charged', condition = 'normal', add = '0') => {
      await path.selectOption('ranged')
      await mode.selectOption(shot)
      await target.selectOption(condition)
      await increase.fill(add)
      await order.selectOption('bounded')
      await model.check()
    },
    configureMelee: async (m: string, condition = 'normal', add = '0') => {
      await path.selectOption('melee')
      await target.selectOption(condition)
      await increase.fill(add)
      await coefficient.fill(m)
      await order.selectOption('bounded')
      await model.check()
    },
  }
}

const rawLabel = '条件付きCustom magnitude（絶対値）'
const hudLabel = '条件付きHUD単発値'
const mLabel = '中立係数 M'

function metric(section: Locator, label: string) {
  return section.locator('dt').filter({ hasText: new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') })
    .locator('xpath=following-sibling::dd[1]')
}

// Independent float32 bit-space search from the public display contract.
// For positive finite values the F32 bit index is ordered by numerical value.
const f = Math.fround
const scratch = new DataView(new ArrayBuffer(4))
function floatAt(bits: number) {
  scratch.setUint32(0, bits)
  return scratch.getFloat32(0)
}
function display(raw: number) {
  const scaled = f(raw * f(0.2))
  return scaled < 1 ? Math.ceil(scaled) : Math.floor(f(scaled + 0.5))
}
const firstM = 0x3f800000
const afterM = 0x4b800001
function firstTrue(predicate: (bits: number) => boolean) {
  let left = firstM
  let right = afterM
  while (left < right) {
    const mid = left + Math.floor((right - left) / 2)
    if (predicate(mid)) right = mid
    else left = mid + 1
  }
  return left
}
function inverse(bases: readonly number[], readings: readonly number[]): BitsRange | undefined {
  let lo = firstM
  let hi = afterM - 1
  for (let index = 0; index < bases.length; index++) {
    const card = (bits: number) => display(f(f(bases[index]!) * floatAt(bits)))
    lo = Math.max(lo, firstTrue((bits) => card(bits) >= readings[index]!))
    hi = Math.min(hi, firstTrue((bits) => card(bits) > readings[index]!) - 1)
  }
  return lo <= hi ? [lo, hi] : undefined
}
function requireInverse(bases: readonly number[], readings: readonly number[]): BitsRange {
  const found = inverse(bases, readings)
  expect(found).toBeDefined()
  return found!
}

function attackChannel(level: number, standardRanged: boolean, reverse = false) {
  const contributions = [
    ...(level > 0 ? [f(Math.pow(f(1.1), level))] : []),
    ...(standardRanged ? [f(1.3)] : []),
  ]
  if (reverse) contributions.reverse()
  return contributions.reduce((current, next) => f(f(current + next) - 1), 1)
}
function hit(base: number, m: number, increase = 0, pre: readonly number[] = [], channel = 1) {
  const before = pre.reduce((signed, factor) => f(signed * factor), f(-base))
  const q = f(f(1 + m) - 1)
  return Math.abs(f(f(q * f(before - increase)) * channel))
}
function expectedHit(bits: BitsRange, base: number, level: number, standardRanged: boolean,
  increase = 0, pre: readonly number[] = [],
): Range {
  const outcomes = [false, true].flatMap((reverse) => bits.map((index) =>
    hit(base, floatAt(index), increase, pre, attackChannel(level, standardRanged, reverse))))
  return [Math.min(...outcomes), Math.max(...outcomes)]
}
function hudRange(raw: Range): Range {
  return [display(raw[0]), display(raw[1])]
}
function displayed(value: number) {
  return String(Number(value.toPrecision(9)))
}
function displayRange(range: Range) {
  return range[0] === range[1] ? displayed(range[0]) : displayed(range[0]) + ' ～ ' + displayed(range[1])
}
async function readRange(row: Locator, label: string): Promise<Range> {
  await expect(row).toBeVisible()
  const shown = (await metric(row, label).innerText()).replaceAll(',', '').trim()
  const parts = shown.split(' ～ ')
  expect(parts.length).toBeLessThanOrEqual(2)
  for (const part of parts) expect(part).toMatch(/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i)
  return [Number(parts[0]), Number(parts[parts.length - 1])]
}
async function checkRange(row: Locator, label: string, expected: Range, exact = false) {
  const actual = await readRange(row, label)
  if (exact) expect(actual).toEqual(expected)
  else for (let index = 0; index < 2; index++) {
    // Native powf and the independent double-precision Math.pow can differ
    // slightly before rounding. This tolerance tracks a few binary32 ulps.
    const tolerance = Math.max(1e-5, Math.abs(expected[index]!) * 3e-6)
    expect(Math.abs(actual[index]! - expected[index]!)).toBeLessThan(tolerance)
  }
}
async function checkInverse(row: Locator, bits: BitsRange) {
  await checkRange(row, mLabel, [floatAt(bits[0]), floatAt(bits[1])])
  const value = (await metric(row, '逆像候補数').innerText()).replaceAll(',', '')
  expect(Number(value)).toBe(bits[1] - bits[0] + 1)
}

test('inverts a fresh neutral Bow pair and compares Power across both armor choices and HUD conditions', async ({ page }) => {
  const plain = ranged('unenchanted-bow', 'bow', 171)
  const power = ranged('rolled-power-iii', 'bow', 172, [{ enchantmentId: 'power', tier: 3 }])
  const gold = ranged('gilded-power-iii', 'bow', 173, [], { gilded: { enchantmentId: 'power', tier: 3 } })
  const cards = [137, 343] as const
  const m = requireInverse([50, 125], cards)
  const document = await seed(page, {
    weapons: [], rangedWeapons: [plain, power, gold], armors: [normalArmor, rangedArmor], artifacts: [],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configureRanged()
  await expect(view.candidate(rangedArmor.instanceId).getByRole('checkbox', {
    name: '標準+30%遠距離効果が1件有効、他の攻撃寄与なし', exact: true,
  })).toBeVisible()
  await view.confirmArmor(normalArmor, rangedArmor)
  for (const weapon of [plain, power, gold]) await view.observe(weapon.instanceId, ...cards)
  await view.search.click()
  await expect(view.builds).toHaveCount(6)
  await expect(metric(view.summary, '合法な装備組み合わせ')).toHaveText('6')
  await expect(metric(view.summary, '比較した構成')).toHaveText('6')
  await expect(metric(view.summary, '比較内の推薦候補')).toHaveText('2')

  for (const weapon of [plain, power, gold]) for (const armor of [normalArmor, rangedArmor]) {
    const row = view.build(weapon.instanceId).filter({ hasText: armor.instanceId })
    const level = weapon.instanceId === plain.instanceId ? 0 : 3
    const expected = expectedHit(m, 125, level, armor.instanceId === rangedArmor.instanceId)
    await checkInverse(row, m)
    await expect(metric(row, '合計攻撃Enchant Level')).toHaveText(String(level))
    await checkRange(row, rawLabel, expected)
  }
  await expect(view.retention(power.instanceId)).toBeVisible()
  await expect(view.retention(gold.instanceId)).toBeVisible()
  await expect(view.retention(plain.instanceId)).toHaveCount(0)
  await view.retention(power.instanceId).click()
  await expect(view.candidate(power.instanceId).locator('details')).toContainText(rangedArmor.instanceId)
  const best = view.build(power.instanceId).filter({ hasText: rangedArmor.instanceId })
  await expect(metric(best, hudLabel)).toHaveCount(0)

  await view.hud.check()
  await view.search.click()
  await checkRange(best, hudLabel, hudRange(expectedHit(m, 125, 3, true)), true)
  expect(await readDocument(page)).toBe(document)
})

test('applies Unchanting to the Shortbow pre-hit before DamageIncrease only against an eligible enemy', async ({ page }) => {
  const plain = ranged('short-neutral', 'shortbow', 181)
  const unchanting = ranged('short-unchanting-ii', 'shortbow', 182, [{ enchantmentId: 'unchanting', tier: 2 }])
  const cards = [257, 424] as const
  const m = requireInverse([37.5, 61.875], cards)
  const chargedHit = f(61.874996185302734)
  const document = await seed(page, {
    weapons: [], rangedWeapons: [plain, unchanting], armors: [normalArmor], artifacts: [],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configureRanged('charged', 'enchanted', '17')
  await view.confirmArmor(normalArmor)
  await view.observe(plain.instanceId, ...cards)
  await view.observe(unchanting.instanceId, ...cards)
  await view.hud.check()
  await view.search.click()

  const ordinary = expectedHit(m, chargedHit, 0, false, 17)
  const eligible = expectedHit(m, chargedHit, 0, false, 17, [1.75])
  await checkRange(view.build(plain.instanceId), rawLabel, ordinary)
  await checkRange(view.build(unchanting.instanceId), rawLabel, eligible)
  await checkRange(view.build(unchanting.instanceId), hudLabel, hudRange(eligible), true)
  await expect(view.retention(unchanting.instanceId)).toBeVisible()
  await expect(view.retention(plain.instanceId)).toHaveCount(0)

  await view.target.selectOption('normal')
  await view.model.check()
  await view.search.click()
  await checkRange(view.build(plain.instanceId), rawLabel, ordinary)
  await checkRange(view.build(unchanting.instanceId), rawLabel, ordinary)
  await expect(view.retention(plain.instanceId)).toBeVisible()
  await expect(view.retention(unchanting.instanceId)).toBeVisible()
  expect(await readDocument(page)).toBe(document)
})

test('uses a single Heavy Crossbow card and never substitutes its mode for a Longbow range', async ({ page }) => {
  const long = ranged('longbow-card-copy', 'longbow', 191)
  const heavy = ranged('heavy-single-copy', 'heavy-crossbow', 192, [{ enchantmentId: 'power', tier: 1 }])
  const longCards = [231, 692] as const
  const heavyCard = 211
  const longM = requireInverse([60.000003814697266, 180], longCards)
  const heavyM = requireInverse([135], [heavyCard])
  const document = await seed(page, {
    weapons: [], rangedWeapons: [long, heavy], armors: [normalArmor], artifacts: [],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configureRanged('uncharged')
  await view.confirmArmor(normalArmor)
  await view.observe(long.instanceId, ...longCards)
  await view.observe(heavy.instanceId, heavyCard)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await expect(metric(view.summary, '複合効果の範囲外')).toHaveText('1')
  await checkRange(view.build(long.instanceId), rawLabel, expectedHit(longM, f(60.000003814697266), 0, false))
  await expect(view.build(heavy.instanceId)).toHaveCount(0)

  await view.mode.selectOption('single')
  await view.model.check()
  await view.observe(heavy.instanceId, heavyCard)
  await expect(view.lowerCard(heavy.instanceId)).toHaveCount(0)
  await expect(view.upperCard(heavy.instanceId)).toHaveCount(0)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkInverse(view.build(heavy.instanceId), heavyM)
  await checkRange(view.build(heavy.instanceId), rawLabel, expectedHit(heavyM, 135, 1, false))
  await expect(view.build(long.instanceId)).toHaveCount(0)

  await view.mode.selectOption('charged')
  await view.model.check()
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkRange(view.build(long.instanceId), rawLabel, expectedHit(longM, 180, 0, false))
  await expect(view.build(heavy.instanceId)).toHaveCount(0)
  expect(await readDocument(page)).toBe(document)
})

test('holds impossible card ranges, fixed-effect bows, duplicate Power and research-only gold', async ({ page }) => {
  const valid = ranged('power-bow-neutral-card', 'power-bow', 201)
  const incompatible = ranged('incompatible-bow', 'bow', 202)
  const fixed = ranged('fixed-elite-power', 'elite-power-bow', 203)
  const guardian = ranged('guardian-fixed-bow', 'guardian-bow', 204)
  const duplicate = ranged('double-power-rejected', 'bow', 205, [{ enchantmentId: 'power', tier: 1 }], {
    gilded: { enchantmentId: 'power', tier: 2 },
  })
  const research = ranged('research-only-gold', 'bow', 206, [], {
    research: { enchantments: [{ enchantmentId: 'power', tier: 3, source: 'gilded' }] },
  })
  const committed = ranged('unmodeled-ranged-committed', 'bow', 207, [{ enchantmentId: 'committed', tier: 2 }])
  const smiting = ranged('unmodeled-ranged-smiting', 'bow', 208, [{ enchantmentId: 'smiting', tier: 1 }])
  const powerCards = [161, 483] as const
  const powerM = requireInverse([100, 300], powerCards)
  expect(inverse([50, 125], [137, 500])).toBeUndefined()
  const document = await seed(page, {
    weapons: [], rangedWeapons: [valid, incompatible, fixed, guardian, duplicate, research, committed, smiting],
    armors: [normalArmor, mercenaryAura, cowardiceArmor, recklessArmor], artifacts: [],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configureRanged()
  await view.confirmArmor(normalArmor)
  await view.observe(valid.instanceId, ...powerCards)
  await view.observe(incompatible.instanceId, 137, 500)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  await checkRange(view.build(valid.instanceId), rawLabel, expectedHit(powerM, 300, 0, false))
  await expect(metric(view.summary, '複合効果の範囲外')).toHaveText('1')
  await expect(view.build(incompatible.instanceId)).toHaveCount(0)
  for (const unsupported of [fixed, guardian, duplicate, research, committed, smiting, mercenaryAura, cowardiceArmor, recklessArmor]) {
    await expect(view.held(unsupported.instanceId)).toBeVisible()
    await expect(view.build(unsupported.instanceId)).toHaveCount(0)
    await expect(metric(view.held(unsupported.instanceId), rawLabel)).toHaveCount(0)
  }
  await expect(view.candidate(guardian.instanceId)).toContainText(/Tier\s*(?:I|1)/)
  await expect(view.candidate(guardian.instanceId)).toContainText(/Rarity\s*2/)
  await expect(view.candidate(guardian.instanceId)).toContainText(/条件付きcharged係数 1\.2/)
  await expect(view.candidate(guardian.instanceId)).toContainText('実個体の基準命中は保留')

  await view.upperCard(incompatible.instanceId).fill('343')
  await expect(view.neutral(incompatible.instanceId)).not.toBeChecked()
  await view.search.click()
  await expect(view.build(incompatible.instanceId)).toHaveCount(0)
  await expect(view.held(incompatible.instanceId)).toBeVisible()
  await view.observe(incompatible.instanceId, 137, 343)
  await view.search.click()
  const corrected = requireInverse([50, 125], [137, 343])
  await expect(view.builds).toHaveCount(2)
  await checkRange(view.build(incompatible.instanceId), rawLabel, expectedHit(corrected, 125, 0, false))
  expect(await readDocument(page)).toBe(document)
})

test('combines Sharpness levels on the same Soul Knife and does not apply ranged-only armor to melee', async ({ page }) => {
  const plain = melee('knife-ordinary-sharpness', 'soul-knife', 211, [{ enchantmentId: 'sharpness', tier: 3 }])
  const combined = melee('knife-combined-sharpness', 'soul-knife', 212, [{ enchantmentId: 'sharpness', tier: 1 }], {
    gilded: { enchantmentId: 'sharpness', tier: 2 },
  })
  const committed = melee('unmodeled-melee-committed', 'soul-knife', 213, [{ enchantmentId: 'committed', tier: 2 }])
  const smiting = melee('unmodeled-melee-smiting', 'soul-knife', 214, [{ enchantmentId: 'smiting', tier: 3 }])
  const document = await seed(page, {
    weapons: [plain, combined, committed, smiting],
    armors: [normalArmor, rangedArmor, mercenaryAura, meleeBoost, cowardiceArmor, recklessArmor], artifacts: [],
  })
  const m = 8.25
  const increase = 19
  const expected = hit(140, m, increase, [], attackChannel(3, false))
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configureMelee(String(m), 'normal', String(increase))
  await expect(view.candidate(rangedArmor.instanceId).getByRole('checkbox', { name: '他の攻撃寄与なし', exact: true })).toBeVisible()
  await view.confirmArmor(normalArmor, rangedArmor)
  await view.confirmWeapons(plain.instanceId, combined.instanceId)
  await view.coefficient.fill('')
  await view.search.click()
  await expect(view.panel.getByRole('status').filter({ hasText: '単発比較は保留です' })).toBeVisible()
  await expect(view.builds).toHaveCount(0)
  await view.coefficient.fill(String(m))
  await view.search.click()
  await expect(view.builds).toHaveCount(4)
  for (const unsupported of [committed, smiting, mercenaryAura, meleeBoost, cowardiceArmor, recklessArmor]) {
    await expect(view.held(unsupported.instanceId)).toBeVisible()
    await expect(view.build(unsupported.instanceId)).toHaveCount(0)
    await expect(metric(view.held(unsupported.instanceId), rawLabel)).toHaveCount(0)
  }
  for (const weapon of [plain, combined]) for (const armor of [normalArmor, rangedArmor]) {
    const row = view.build(weapon.instanceId).filter({ hasText: armor.instanceId })
    await checkRange(row, rawLabel, [expected, expected])
    await expect(metric(row, '合計攻撃Enchant Level')).toHaveText('3')
  }
  await expect(view.retention(plain.instanceId)).toBeVisible()
  await expect(view.retention(combined.instanceId)).toBeVisible()
  expect(await readDocument(page)).toBe(document)
})

test('preserves both callback orders for fixed Committed and Unchanting and removes the health bonus at full health', async ({ page }) => {
  const knife = melee('soul-knife-unchanting', 'soul-knife', 221, [{ enchantmentId: 'unchanting', tier: 2 }])
  const truth = melee('truthseeker-unchanting', 'truthseeker', 222, [{ enchantmentId: 'unchanting', tier: 2 }])
  const current = 31
  const maximum = 73
  const m = 9.375
  const increase = 17
  const committed = f(1 + f(f(1 - f(current / maximum)) * 0.5))
  const first = hit(140, m, increase, [1.75, committed])
  const second = hit(140, m, increase, [committed, 1.75])
  expect(first).not.toBe(second)
  const document = await seed(page, {
    weapons: [knife, truth], armors: [normalArmor], artifacts: [],
  })
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configureMelee(String(m), 'enchanted', String(increase))
  await view.order.selectOption('forward')
  await view.confirmArmor(normalArmor)
  await view.confirmWeapons(knife.instanceId, truth.instanceId)
  await view.search.click()
  const ordinary = hit(140, m, increase, [1.75])
  await expect(view.builds).toHaveCount(1)
  await checkRange(view.build(knife.instanceId), rawLabel, [ordinary, ordinary])
  await expect(view.held(truth.instanceId)).toBeVisible()
  await expect(view.build(truth.instanceId)).toHaveCount(0)

  await view.health.fill(String(current))
  await view.maxHealth.fill(String(maximum))
  await view.search.click()
  const row = view.build(truth.instanceId)
  await expect(view.builds).toHaveCount(2)
  await checkRange(view.build(knife.instanceId), rawLabel, [ordinary, ordinary])
  await expect(metric(row, rawLabel)).toHaveText(displayed(first))

  await view.order.selectOption('reverse')
  await view.search.click()
  await expect(metric(row, rawLabel)).toHaveText(displayed(second))
  await view.order.selectOption('bounded')
  await view.search.click()
  await expect(metric(row, rawLabel)).toHaveText(displayRange([Math.min(first, second), Math.max(first, second)]))
  await expect(view.retention(truth.instanceId)).toBeVisible()
  await expect(view.retention(knife.instanceId)).toHaveCount(0)

  await view.health.fill(String(maximum))
  await view.search.click()
  await checkRange(row, rawLabel, [ordinary, ordinary])
  await expect(view.retention(truth.instanceId)).toBeVisible()
  await expect(view.retention(knife.instanceId)).toBeVisible()
  expect(await readDocument(page)).toBe(document)
})

test('invalidates neutral card and item attestations when Power changes and never fills a missing armor slot', async ({ page, context }) => {
  const bow = ranged('edited-bow', 'bow', 231, [{ enchantmentId: 'power', tier: 1 }])
  const inventory = {
    weapons: [], rangedWeapons: [bow], armors: [normalArmor], artifacts: [],
  } satisfies Inventory
  const document = await seed(page, inventory)
  await page.goto('/#/purpose/inventory')
  const view = await openComposition(page)
  await view.configureRanged()
  await view.confirmArmor(normalArmor)
  await view.observe(bow.instanceId, 137, 343)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  const oldM = requireInverse([50, 125], [137, 343])
  await checkRange(view.build(bow.instanceId), rawLabel, expectedHit(oldM, 125, 1, false))
  expect(await readDocument(page)).toBe(document)

  await view.path.selectOption('melee')
  await expect(view.model).not.toBeChecked()
  await expect(view.confirmation(normalArmor.instanceId)).not.toBeChecked()
  await expect(view.builds).toHaveCount(0)
  await view.path.selectOption('ranged')
  await expect(view.model).not.toBeChecked()
  await expect(view.confirmation(bow.instanceId)).not.toBeChecked()
  await view.configureRanged()
  await view.confirmArmor(normalArmor)
  await view.observe(bow.instanceId, 137, 343)
  await view.search.click()
  await checkRange(view.build(bow.instanceId), rawLabel, expectedHit(oldM, 125, 1, false))

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  async function importInventory(next: Inventory) {
    const value = { version: 6, inventory: next }
    await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify(value))
    await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
    await expect.poll(async () => JSON.parse((await readDocument(page))!)).toEqual(value)
  }
  const changed = ranged(bow.instanceId, 'bow', 233, [{ enchantmentId: 'power', tier: 2 }])
  const updated = { ...inventory, rangedWeapons: [changed] } satisfies Inventory
  await importInventory(updated)
  await expect(view.candidate(changed.instanceId)).toContainText('Power 233')
  await expect(view.panel.getByRole('status')).toContainText('所持装備が更新されました。対象効果と中立カードを再確認してください。')
  await expect(view.confirmation(changed.instanceId)).not.toBeChecked()
  await expect(view.neutral(changed.instanceId)).not.toBeChecked()
  await expect(view.lowerCard(changed.instanceId)).toHaveValue('')
  await expect(view.upperCard(changed.instanceId)).toHaveValue('')
  await expect(view.confirmation(normalArmor.instanceId)).not.toBeChecked()
  await expect(view.builds).toHaveCount(0)
  const changedDocument = await readDocument(page)

  await view.model.check()
  await view.confirmArmor(normalArmor)
  await view.confirmWeapons(changed.instanceId)
  await view.search.click()
  await expect(view.builds).toHaveCount(0)
  await expect(view.held(changed.instanceId)).toBeVisible()

  await view.observe(changed.instanceId, 151, 378)
  await view.search.click()
  await expect(view.builds).toHaveCount(1)
  const newM = requireInverse([50, 125], [151, 378])
  await checkRange(view.build(changed.instanceId), rawLabel, expectedHit(newM, 125, 2, false))
  expect(await readDocument(page)).toBe(changedDocument)

  await importInventory({ ...updated, armors: [] })
  await expect(view.candidate(normalArmor.instanceId)).toHaveCount(0)
  await view.model.check()
  await view.observe(changed.instanceId, 151, 378)
  await view.search.click()
  await expect(view.builds).toHaveCount(0)
  const missingDocument = await readDocument(page)
  await view.purpose.selectOption('emeralds')
  await expect(view.panel).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'エメラルド獲得の構成比較', exact: true })).toBeVisible()
  expect(await readDocument(page)).toBe(missingDocument)
  await editor.close()
})
