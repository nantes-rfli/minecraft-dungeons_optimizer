import { expect, test, type Locator, type Page } from '@playwright/test'
import type { EnchantmentTier, Inventory } from '../src/core/types'

const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
const title = '回復イベントの構成比較'
const finalLabel = '条件付き最終Health'
const itemConfirmationLabel = '対象回復効果と有効状態を確認した'

type Tier = EnchantmentTier
type Melee = Inventory['weapons'][number]
type Ranged = NonNullable<Inventory['rangedWeapons']>[number]
type Catalog = NonNullable<Inventory['catalogItems']>[number]
type HealingKind = 'leeching' | 'anima-melee' | 'anima-ranged'
type HealingEvent = (
  | { id: string; kind: 'leeching'; multiplier: number; victimCurrent: number; victimMax: number }
  | { id: string; kind: 'anima-melee' | 'anima-ranged'; multiplier: number }
)
type Event = HealingEvent | { id: string; kind: 'health-observation'; current: number }
type Tiers = Partial<Record<HealingKind, Tier>>

function pick(enchantmentId: string, tier: Tier, alternatives: readonly string[]) {
  return { candidates: [...new Set([enchantmentId, ...alternatives])].slice(0, 3), selected: { enchantmentId, tier } }
}

function knife(instanceId: string, powerLevel: number, tiers: { leech?: Tier; anima?: Tier } = {}, extras: Pick<Melee, 'gilded' | 'research'> = {}): Melee {
  return {
    instanceId, weaponId: 'soul-knife', powerLevel,
    ...(extras.research ? { research: extras.research } : {}),
    enchantmentSlots: [
      tiers.leech ? pick('leeching', tiers.leech, ['looting', 'smiting']) : pick('looting', 1, ['leeching', 'sharpness']),
      tiers.anima ? pick('anima-conduit', tiers.anima, ['prospector', 'freezing']) : pick('prospector', 1, ['anima-conduit', 'freezing']),
      pick('chains', 1, ['guarding-strike', 'gravity']),
    ],
    ...(extras.gilded ? { gilded: extras.gilded } : {}),
    isFavorite: true, notes: 'Independent recovery Product fixture',
  }
}

function bow(instanceId: string, powerLevel: number, tier?: Tier, extras: Pick<Ranged, 'gilded' | 'research'> = {}): Ranged {
  return {
    ...(extras.research ? { research: extras.research } : {}),
    instanceId, weaponId: 'soul-bow', powerLevel,
    enchantmentSlots: [
      tier ? pick('anima-conduit', tier, ['looting', 'infinity']) : pick('looting', 1, ['anima-conduit', 'infinity']),
      pick('punch', 1, ['tempo-theft', 'piercing']),
      pick('power', 1, ['rapid-fire', 'prospector']),
    ],
    ...(extras.gilded ? { gilded: extras.gilded } : {}),
    isFavorite: true, notes: 'Independent recovery Product fixture',
  }
}

function fixedHeartstealer(): Catalog {
  return {
    instanceId: 'built-in-recovery', category: 'melee', catalogId: 'heartstealer', powerLevel: 182,
    isFavorite: true, notes: 'Owned fixed Leeching without a second selected copy',
    enchantmentSlots: [
      pick('sharpness', 1, ['looting', 'rampaging']),
      pick('gravity', 1, ['stunning', 'prospector']),
      pick('guarding-strike', 1, ['smiting', 'committed']),
    ],
  }
}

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

function metric(section: Locator, label: string) {
  return section.locator('dt').filter({ hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]')
}

async function expectNumber(section: Locator, label: string, value: number) {
  const entry = metric(section, label)
  await expect(entry).toBeVisible()
  const shown = Number.parseFloat((await entry.innerText()).replaceAll(',', ''))
  expect(shown, `Displayed ${label}`).toBeCloseTo(value, 3)
}

async function openRecovery(page: Page) {
  await page.goto('/#/purpose/inventory')
  const purpose = page.getByRole('region', { name: '用途から候補を探す', exact: true }).getByRole('combobox', { name: '用途', exact: true })
  await purpose.selectOption('healing')
  const panel = page.getByRole('region', { name: title, exact: true })
  await expect(panel.getByRole('heading', { name: title, exact: true })).toBeVisible()
  const current = panel.getByRole('spinbutton', { name: '所有者の開始Health', exact: true })
  const maximum = panel.getByRole('spinbutton', { name: '所有者の最大Health', exact: true })
  const threshold = panel.getByRole('spinbutton', { name: '必要な条件付き最終Health', exact: true })
  const condition = panel.getByRole('checkbox', { name: '指定した回復イベントと条件を確認した', exact: true })
  const submit = panel.getByRole('button', { name: '回復順序で構成を比較', exact: true })
  const add = panel.getByRole('button', { name: 'イベントを追加', exact: true })
  const events = panel.locator('fieldset[data-recovery-event]')
  const event = (index: number) => events.nth(index)
  const eventId = (index: number) => event(index).getByRole('textbox', { name: 'イベントID', exact: true })
  const candidate = (id: string) => panel.locator(`[data-recovery-candidate=${JSON.stringify(id)}]`)
  const confirmation = (id: string) => candidate(id).getByRole('checkbox', { name: itemConfirmationLabel, exact: true })
  const build = (id: string) => panel.locator(`[data-recovery-build*='${JSON.stringify(id)}']`)
  const builds = panel.locator('[data-recovery-build]')
  const held = (id: string) => panel.locator(`[data-recovery-held=${JSON.stringify(id)}]`)
  const retention = (id: string) => candidate(id).getByText('条件付きの保持理由', { exact: true })
  const configureEvent = async (index: number, input: Event) => {
    if (index >= await events.count()) await add.click()
    const row = event(index)
    await eventId(index).fill(input.id)
    await row.getByRole('combobox', { name: 'イベントの種類', exact: true }).selectOption(input.kind)
    if (input.kind === 'health-observation') {
      await row.getByRole('spinbutton', { name: '確認済み現在Health', exact: true }).fill(String(input.current))
      return
    }
    await row.getByRole('spinbutton', { name: '受回復倍率', exact: true }).fill(String(input.multiplier))
    if (input.kind === 'leeching') {
      await row.getByRole('spinbutton', { name: '対象の現在Health', exact: true }).fill(String(input.victimCurrent))
      await row.getByRole('spinbutton', { name: '対象の最大Health', exact: true }).fill(String(input.victimMax))
    }
  }
  return {
    purpose, panel, current, maximum, threshold, condition, submit, event, eventId,
    candidate, confirmation, build, builds, held, retention, configureEvent,
    configure: async (hp: number, max: number, sequence: readonly Event[], needed?: number) => {
      await current.fill(String(hp))
      await maximum.fill(String(max))
      if (needed !== undefined) await threshold.fill(String(needed))
      for (const [index, input] of sequence.entries()) await configureEvent(index, input)
    },
    confirm: async (...items: { instanceId: string }[]) => {
      for (const item of items) await confirmation(item.instanceId).check()
    },
    compare: async () => {
      await condition.check()
      await submit.click()
    },
  }
}

// The Product contract defines event-local binary32 quantization, a cap before
// Anima's multiplier, and a MaxHealth cap at the shared Health write. These
// fixtures and expected values are authored without using Native replay data.
const binary32 = Math.fround
const recoveryBase: Readonly<Record<HealingKind, number>> = {
  leeching: 0.05, 'anima-melee': 0.02, 'anima-ranged': 0.04,
}
type ExpectedStep = {
  id: string; kind: Event['kind']; state: 'observation' | 'absent' | 'rejected' | 'requested'
  nominal?: number; setByCaller?: number; magnified?: number; hp: number
}

function simulate(start: number, maximum: number, events: readonly Event[], tiers: Tiers) {
  const max = binary32(maximum)
  let hp = binary32(start)
  const steps = events.map((event): ExpectedStep => {
    const { id, kind } = event
    if (event.kind === 'health-observation') {
      hp = binary32(event.current)
      return { id, kind, state: 'observation', hp }
    }
    const tier = tiers[event.kind]
    if (tier === undefined) return { id, kind, state: 'absent', hp }
    const leeching = event.kind === 'leeching'
    if (event.kind === 'leeching' ? binary32(event.victimCurrent) > 0 : hp === max) return { id, kind, state: 'rejected', hp }
    const increment = binary32(binary32(0.02) * (tier - 1))
    const coefficient = binary32(binary32(recoveryBase[event.kind]) + increment)
    const nominal = binary32((event.kind === 'leeching' ? binary32(event.victimMax) : max) * coefficient)
    const setByCaller = leeching ? nominal : binary32(Math.min(binary32(hp + nominal), max) - hp)
    const magnified = binary32(setByCaller * binary32(event.multiplier))
    hp = Math.min(max, binary32(hp + magnified))
    return { id, kind, state: 'requested', nominal, setByCaller, magnified, hp }
  })
  return { hp, steps }
}

const step = (row: Locator, id: string) => row.locator(`[data-recovery-step=${JSON.stringify(id)}]`)
const requestText = { requested: '有', rejected: 'なし', absent: '対象効果なし', observation: '観測更新' }

async function expectResult(row: Locator, result: ReturnType<typeof simulate>, detailed = true) {
  await expectNumber(row, finalLabel, result.hp)
  if (!detailed) return
  const detail = row.locator('details').filter({ hasText: 'イベント別の内訳' })
  if (!await detail.evaluate((element) => (element as HTMLDetailsElement).open)) {
    await detail.getByText('イベント別の内訳', { exact: true }).click()
  }
  const rows = row.locator('[data-recovery-step]')
  await expect(rows).toHaveCount(result.steps.length)
  expect(await rows.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-recovery-step')))).toEqual(result.steps.map(({ id }) => id))
  for (const { id, state, nominal, setByCaller, magnified, hp } of result.steps) {
    const event = step(row, id)
    await expectNumber(event, 'イベント後Health', hp)
    await expect(metric(event, '回復要求')).toHaveText(requestText[state])
    if (state === 'requested') {
      await expectNumber(event, '名目回復', nominal!)
      await expectNumber(event, 'SetByCaller', setByCaller!)
      await expectNumber(event, '倍率適用後', magnified!)
    } else {
      for (const key of ['名目回復', 'SetByCaller', '倍率適用後']) await expect(metric(event, key)).toHaveCount(0)
    }
  }
}

const leech = (id: string, multiplier: number, victimMax: number, victimCurrent = 0): HealingEvent => ({ id, kind: 'leeching', multiplier, victimCurrent, victimMax })
const anima = (id: string, multiplier: number, kind: 'anima-melee' | 'anima-ranged' = 'anima-melee'): HealingEvent => ({ id, kind, multiplier })
const observation = (id: string, current: number): Event => ({ id, kind: 'health-observation', current })

test('keeps distinct event IDs and reverses the recommended owned loadout when the recovery order changes', async ({ page }) => {
  const leechIAndII = knife('leech-specialist', 211, { leech: 1, anima: 1 })
  const leechKnife = { ...leechIAndII, enchantmentSlots: [...leechIAndII.enchantmentSlots.slice(0, 2), pick('leeching', 2, ['chains', 'gravity'])] }
  const animaKnife = knife('anima-specialist', 212, { leech: 1, anima: 3 })
  const companion = bow('reversal-companion', 202)
  const document = await seed(page, { weapons: [leechKnife, animaKnife], rangedWeapons: [companion], armors: [], artifacts: [] })
  const view = await openRecovery(page)
  const current = 1198
  const maximum = 1261
  const forward = [leech('kill-A', 1.4, 309, -3.5), anima('soul-B', 0.65)]
  const reverse = [...forward].reverse()
  const leechTiers = { leeching: 3, 'anima-melee': 1 } as const
  const animaTiers = { leeching: 1, 'anima-melee': 3 } as const
  await view.configure(current, maximum, forward)
  await view.confirm(leechKnife, animaKnife, companion)
  await view.compare()
  await expect(view.builds).toHaveCount(2)
  const leechForward = simulate(current, maximum, forward, leechTiers)
  const animaForward = simulate(current, maximum, forward, animaTiers)
  expect(leechForward.hp).toBeGreaterThan(animaForward.hp)
  await expectResult(view.build(leechKnife.instanceId), leechForward)
  await expectResult(view.build(animaKnife.instanceId), animaForward)
  await expect(view.retention(leechKnife.instanceId)).toBeVisible()
  await expect(view.retention(animaKnife.instanceId)).toHaveCount(0)

  await view.event(1).getByRole('button', { name: '上へ', exact: true }).click()
  await expect(view.condition).not.toBeChecked()
  await expect(view.builds).toHaveCount(0)
  await expect(view.eventId(0)).toHaveValue('soul-B')
  await expect(view.eventId(1)).toHaveValue('kill-A')
  await view.compare()
  const leechReverse = simulate(current, maximum, reverse, leechTiers)
  const animaReverse = simulate(current, maximum, reverse, animaTiers)
  expect(animaReverse.hp).toBeGreaterThan(leechReverse.hp)
  await expectResult(view.build(leechKnife.instanceId), leechReverse)
  await expectResult(view.build(animaKnife.instanceId), animaReverse)
  await expect(view.retention(leechKnife.instanceId)).toHaveCount(0)
  await expect(view.retention(animaKnife.instanceId)).toBeVisible()
  await expect(view.retention(companion.instanceId)).toBeVisible()
  expect(await readDocument(page)).toBe(document)
})

test('compares ranged Anima Tiers including gilded, fixed Leeching and an intervening Health reading', async ({ page }) => {
  const fixed = fixedHeartstealer()
  const first = bow('ranged-tier-one', 224, 1)
  const second = bow('ranged-tier-two', 229, 2)
  const third = bow('ranged-gilded-tier-three', 225, undefined, { gilded: { enchantmentId: 'anima-conduit', tier: 3 } })
  const document = await seed(page, { weapons: [], rangedWeapons: [first, second, third], artifacts: [], catalogItems: [fixed] })
  const view = await openRecovery(page)
  const current = 924.75
  const maximum = 1478.25
  const events = [leech('heart-kill', 1.375, 871.375, -19.25), observation('health-read', 1301.625), anima('soul-1', 1.25, 'anima-ranged'), anima('soul-2', 0.5, 'anima-ranged')]
  await view.configure(current, maximum, events)
  await view.confirm(fixed, first, second, third)
  await view.compare()
  await expect(view.builds).toHaveCount(3)
  for (const [item, tier] of [[first, 1], [second, 2], [third, 3]] as const) {
    await expectResult(view.build(item.instanceId), simulate(current, maximum, events, { leeching: 1, 'anima-ranged': tier }))
  }
  await expect(view.candidate(fixed.instanceId)).toContainText(/固有.*Leeching/i)
  await expect(view.candidate(third.instanceId)).toContainText(/金色.*Anima/i)
  await expect(view.retention(first.instanceId)).toHaveCount(0)
  await expect(view.retention(second.instanceId)).toHaveCount(0)
  await expect(view.retention(third.instanceId)).toBeVisible()
  expect(await readDocument(page)).toBe(document)
})

test('distinguishes a full owner, a living victim and a verified zero multiplier from a missing event', async ({ page }) => {
  const melee = knife('branch-check-knife', 232, { leech: 3, anima: 2 })
  const ranged = bow('branch-check-bow', 233)
  const document = await seed(page, { weapons: [melee], rangedWeapons: [ranged], artifacts: [] })
  const view = await openRecovery(page)
  const events = [
    leech('capped-kill', 1.125, 2200), leech('full-still-requests', 1.25, 318, -1), anima('full-owner', 0.75),
    observation('second-health-read', 644.5), leech('living-victim', 1.25, 491, 0.25), anima('zero-snapshot', 0),
  ]
  await view.configure(681, 733, events)
  await view.confirm(melee, ranged)
  await view.compare()
  await expect(view.builds).toHaveCount(1)
  await expectResult(view.build(melee.instanceId), simulate(681, 733, events, { leeching: 3, 'anima-melee': 2 }))
  expect(await readDocument(page)).toBe(document)
})

test('withholds a sequence with duplicate IDs, missing snapshots or invalid observed Health until corrected', async ({ page }) => {
  const melee = knife('input-check-knife', 235, { leech: 2, anima: 2 })
  const ranged = bow('input-check-bow', 236)
  const document = await seed(page, { weapons: [melee], rangedWeapons: [ranged], artifacts: [] })
  const view = await openRecovery(page)
  const events = [leech('duplicate', 0.82, 421), anima('unique-soul', 1.2)]
  await view.configure(627.625, 819.25, events)
  await view.confirm(melee, ranged)
  await view.compare()
  await expect(view.builds).toHaveCount(1)

  await view.eventId(1).fill('duplicate')
  await expect(view.condition).not.toBeChecked()
  await expect(view.builds).toHaveCount(0)
  await view.compare()
  await expect(view.builds).toHaveCount(0)
  await view.eventId(1).fill('')
  await view.compare()
  await expect(view.builds).toHaveCount(0)
  await view.eventId(1).fill('unique-soul')
  const multiplier = view.event(1).getByRole('spinbutton', { name: '受回復倍率', exact: true })
  await multiplier.fill('')
  await view.compare()
  await expect(view.builds).toHaveCount(0)
  await multiplier.fill('4.05')
  await view.compare()
  await expect(view.builds).toHaveCount(0)
  await multiplier.fill('1.2')

  await view.configureEvent(2, observation('beyond-max', 819.875))
  await view.compare()
  await expect(view.builds).toHaveCount(0)
  await view.event(2).getByRole('button', { name: '削除', exact: true }).click()
  await view.compare()
  await expectResult(view.build(melee.instanceId), simulate(627.625, 819.25, events, { leeching: 2, 'anima-melee': 2 }))
  expect(await readDocument(page)).toBe(document)
})

test('distinguishes confirmed absence from unconfirmed, duplicate and research-only Recovery effects', async ({ page }) => {
  const neutral = knife('confirmed-effect-absence', 247)
  const unconfirmed = knife('not-attested', 248, { leech: 3 })
  const duplicate = knife('out-of-scope-leeching', 249, { leech: 3 }, { gilded: { enchantmentId: 'leeching', tier: 2 } })
  const duplicateAnima = knife('duplicate-anima', 250, { anima: 1 }, { gilded: { enchantmentId: 'anima-conduit', tier: 1 } })
  const research = knife('research-only-gold', 253, {}, { research: { enchantments: [{ enchantmentId: 'anima-conduit', tier: 3, source: 'gilded' }] } })
  const companion = bow('scope-check-companion', 251)
  const document = await seed(page, { weapons: [neutral, unconfirmed, duplicate, duplicateAnima, research], rangedWeapons: [companion], artifacts: [] })
  const view = await openRecovery(page)
  const events = [leech('mapped-kill', 1.125, 629), anima('unused-melee-soul', 0.91), anima('unused-ranged-soul', 0.875, 'anima-ranged')]
  await view.configure(688.25, 849.5, events)
  await view.confirm(neutral, companion)
  await view.compare()
  await expect(view.builds).toHaveCount(1)
  await expectResult(view.build(neutral.instanceId), simulate(688.25, 849.5, events, {}))
  for (const item of [unconfirmed, duplicate, duplicateAnima, research]) {
    await expect(view.held(item.instanceId)).toBeVisible()
    await expect(view.build(item.instanceId)).toHaveCount(0)
  }
  await view.confirm(unconfirmed)
  await view.compare()
  await expect(view.builds).toHaveCount(2)
  await expectResult(view.build(unconfirmed.instanceId), simulate(688.25, 849.5, events, { leeching: 3 }))
  await expect(view.retention(neutral.instanceId)).toHaveCount(0)
  await expect(view.retention(unconfirmed.instanceId)).toBeVisible()
  for (const item of [duplicate, duplicateAnima, research]) await expect(view.held(item.instanceId)).toBeVisible()
  expect(await readDocument(page)).toBe(document)
})

test('retains all tied owned pairs and clears recommendations when the required Health is unattained', async ({ page }) => {
  const left = knife('tie-knife-left', 252, { leech: 2 })
  const right = knife('tie-knife-right', 256, {}, { gilded: { enchantmentId: 'leeching', tier: 2 } })
  const rangedA = bow('tie-bow-a', 255)
  const rangedB = bow('tie-bow-b', 257)
  const document = await seed(page, { weapons: [left, right], rangedWeapons: [rangedA, rangedB], artifacts: [] })
  const view = await openRecovery(page)
  const events = [leech('same-heal', 1.5, 625)]
  const expected = simulate(701.25, 889, events, { leeching: 2 })
  await view.configure(701.25, 889, events, expected.hp)
  await view.confirm(left, right, rangedA, rangedB)
  await view.compare()
  await expect(view.builds).toHaveCount(4)
  for (const row of await view.builds.all()) await expectResult(row, expected, false)
  for (const item of [left, right, rangedA, rangedB]) await expect(view.retention(item.instanceId)).toBeVisible()
  await view.threshold.fill('800')
  await expect(view.condition).toBeChecked()
  await view.compare()
  for (const item of [left, right, rangedA, rangedB]) await expect(view.retention(item.instanceId)).toHaveCount(0)
  expect(await readDocument(page)).toBe(document)
})

test('invalidates previous results after a storage edit and checks that a missing ranged seat yields no pair', async ({ page, context }) => {
  const melee = knife('edited-recovery-knife', 260, { leech: 1 })
  const ranged = bow('edited-recovery-bow', 259, 1)
  const initial = { weapons: [melee], rangedWeapons: [ranged], armors: [], artifacts: [] } satisfies Inventory
  const document = await seed(page, initial)
  const view = await openRecovery(page)
  const events = [leech('storage-kill', 1.5, 464), anima('storage-ranged-soul', 0.875, 'anima-ranged')]
  await view.configure(671.5, 950.75, events)
  await view.confirm(melee, ranged)
  await view.compare()
  await expectResult(view.build(melee.instanceId), simulate(671.5, 950.75, events, { leeching: 1, 'anima-ranged': 1 }))
  expect(await readDocument(page)).toBe(document)

  const editor = await context.newPage()
  await editor.goto('/#/storage')
  async function importInventory(inventory: Inventory) {
    const value = { version: 6, inventory }
    await editor.getByRole('textbox', { name: 'Inventory JSON', exact: true }).fill(JSON.stringify(value))
    await editor.getByRole('button', { name: 'JSONを読み込む', exact: true }).click()
    await expect.poll(async () => JSON.parse((await readDocument(page))!)).toEqual(value)
  }
  const updatedMelee = knife(melee.instanceId, 261, { leech: 3 })
  const updated = { ...initial, weapons: [updatedMelee] } satisfies Inventory
  await importInventory(updated)
  await expect(view.candidate(updatedMelee.instanceId)).toContainText('Power 261')
  await expect(view.confirmation(updatedMelee.instanceId)).not.toBeChecked()
  await expect(view.builds).toHaveCount(0)
  const documentAfterEdit = await readDocument(page)
  await view.configure(671.5, 950.75, events)
  await view.confirm(updatedMelee, ranged)
  await view.compare()
  await expectResult(view.build(updatedMelee.instanceId), simulate(671.5, 950.75, events, { leeching: 3, 'anima-ranged': 1 }))
  expect(await readDocument(page)).toBe(documentAfterEdit)

  await importInventory({ ...updated, rangedWeapons: [] })
  await expect(view.candidate(ranged.instanceId)).toHaveCount(0)
  await view.configure(671.5, 950.75, events)
  await view.confirm(updatedMelee)
  await view.compare()
  await expect(view.builds).toHaveCount(0)
  await editor.close()
})
