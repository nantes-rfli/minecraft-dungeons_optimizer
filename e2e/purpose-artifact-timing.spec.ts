import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

const terms = {
  'gong-of-weakening': {
    duration: '対象の Negative Custom duration',
    cooldown: '通常 cooldown getter',
  },
  'shadow-shifter': {
    duration: '自己の Positive Custom duration',
    cooldown: '初回保存 cooldown 候補',
  },
  'totem-of-shielding': {
    duration: '解決済み盾 Actor のタイマー入力',
    cooldown: '通常 cooldown getter',
  },
} as const

type ArtifactId = keyof typeof terms

async function openArtifactTiming(page: Page) {
  await page.getByRole('link', { name: '用途別評価', exact: true }).click()
  await expect(page).toHaveURL(/#\/purpose$/)
  const section = page.getByRole('region', { name: 'その他の Artifact の名目時間', exact: true })
  await expect(section).toBeVisible()
  return section
}

async function selectArtifact(section: Locator, artifactId: ArtifactId) {
  const termsForArtifact = terms[artifactId]
  await section.getByRole('combobox', { name: '時間を判定する Artifact', exact: true }).selectOption(artifactId)
  return {
    duration: section.getByLabel(termsForArtifact.duration + ' の判定', { exact: true }),
    cooldown: section.getByLabel(termsForArtifact.cooldown + ' の判定', { exact: true }),
    confirmDuration: section.getByRole('checkbox', { name: termsForArtifact.duration + ' の経路を確認した', exact: true }),
    confirmCooldown: section.getByRole('checkbox', { name: termsForArtifact.cooldown + ' の経路を確認した', exact: true }),
    power: section.getByLabel('内部 ItemPower（16進8桁）', { exact: true }),
    minimum: section.getByLabel('名目時間の下限（秒）', { exact: true }),
    multiplier: section.getByLabel('所有者の有効 cooldown multiplier', { exact: true }),
    override: section.getByLabel('所有者の有効 cooldown override（秒）', { exact: true }),
    maximum: section.getByLabel('cooldown の上限（秒）', { exact: true }),
  }
}

async function readSeconds(output: Locator) {
  await expect(output).toHaveText(/^\d+(?:\.\d+)?秒 · 要求未指定$/)
  const value = Number((await output.innerText()).split('秒')[0])
  expect(value).toBeGreaterThan(0)
  return value
}

test('Gong independently applies target Negative duration and an ordinary cooldown requirement', async ({ page }) => {
  await page.goto('/#/inventory')
  const section = await openArtifactTiming(page)
  await expect(section).toContainText('Windows x64 版 1.17.0.0')
  await expect(section).toContainText('実際の効果終了、再使用、対象選択、盾による遮断、稼働率は未評価です。')
  const view = await selectArtifact(section, 'gong-of-weakening')
  const negative = section.getByLabel('対象の有効 Negative Status Duration', { exact: true })
  await expect(section.getByLabel('所有者の有効 Positive Status Duration', { exact: true })).toHaveCount(0)

  await view.power.fill('3fa80000')
  await negative.fill('1.21875')
  await view.multiplier.fill('1.375')
  await view.override.fill('0')
  await expect(view.duration).toHaveText(/^未評価/)
  await expect(view.cooldown).toHaveText(/^未評価/)

  await view.confirmCooldown.check()
  expect(await readSeconds(view.cooldown)).toBeGreaterThan(7.3125)
  await view.override.fill('7.3125')
  await expect(view.duration).toHaveText(/^未評価/)
  await expect(view.cooldown).toHaveText('7.3125秒 · 要求未指定')

  await view.confirmDuration.check()
  const seconds = await readSeconds(view.duration)
  await view.minimum.fill(String(seconds))
  await view.maximum.fill('7.3125')
  await expect(view.duration).toHaveText(seconds + '秒 · 充足')
  await expect(view.cooldown).toHaveText('7.3125秒 · 充足')

  await view.minimum.fill(String(seconds + 0.00000001))
  await view.maximum.fill('7.31249999')
  await expect(view.duration).toHaveText(seconds + '秒 · 未達')
  await expect(view.cooldown).toHaveText('7.3125秒 · 未達')
  await negative.fill('')
  await expect(view.duration).toHaveText(/^未評価/)
  await expect(view.cooldown).toHaveText('7.3125秒 · 未達')
})

test('Shadow keeps the first saved cooldown candidate distinct and evaluates a known zero', async ({ page }) => {
  await page.goto('/#/inventory')
  const section = await openArtifactTiming(page)
  const view = await selectArtifact(section, 'shadow-shifter')
  const positive = section.getByLabel('所有者の有効 Positive Status Duration', { exact: true })
  await expect(section.getByLabel('通常 cooldown getter の判定', { exact: true })).toHaveCount(0)

  await view.power.fill('3fb00000')
  await positive.fill('0.84375')
  await view.minimum.fill('0')
  await view.confirmDuration.check()
  await expect(view.duration).toHaveText(/^\d+(?:\.\d+)?秒 · 充足$/)
  await view.multiplier.fill('0')
  await view.maximum.fill('0')
  await view.confirmCooldown.check()
  await expect(view.cooldown).toHaveText(/^未評価/)

  await view.override.fill('0')
  await expect(view.cooldown).toHaveText('0秒 · 充足')
  await view.maximum.fill('')
  await expect(view.cooldown).toHaveText('0秒 · 要求未指定')
  await view.multiplier.fill('-0.1875')
  await expect(view.cooldown).toHaveText('対応範囲外')
  await expect(view.duration).toHaveText(/秒 · 充足$/)

  await view.multiplier.fill('1.6875')
  const seconds = await readSeconds(view.cooldown)
  await view.maximum.fill(String(seconds))
  await view.power.fill('3.25')
  await expect(view.cooldown).toHaveText(seconds + '秒 · 充足')
  await expect(view.duration).toHaveText('対応範囲外')
})

test('artifact switching clears both scopes and Totem uses its shield actor timer input', async ({ page }) => {
  await page.goto('/#/inventory')
  const section = await openArtifactTiming(page)
  const gong = await selectArtifact(section, 'gong-of-weakening')
  await gong.power.fill('3f980000')
  await section.getByLabel('対象の有効 Negative Status Duration', { exact: true }).fill('1.1875')
  await gong.minimum.fill('0.375')
  await gong.multiplier.fill('1.875')
  await gong.override.fill('4.5625')
  await gong.maximum.fill('4.5625')
  await gong.confirmDuration.check()
  await gong.confirmCooldown.check()
  await expect(gong.duration).toHaveText(/秒 · 充足$/)
  await expect(gong.cooldown).toHaveText('4.5625秒 · 充足')

  const totem = await selectArtifact(section, 'totem-of-shielding')
  await expect(totem.confirmDuration).not.toBeChecked()
  await expect(totem.confirmCooldown).not.toBeChecked()
  for (const input of [totem.power, totem.minimum, totem.multiplier, totem.override, totem.maximum]) {
    await expect(input).toHaveValue('')
  }
  await expect(totem.duration).toHaveText(/^未評価/)
  await expect(totem.cooldown).toHaveText(/^未評価/)
  await expect(section.getByLabel(/有効 (Negative|Positive) Status Duration/)).toHaveCount(0)
  await totem.confirmDuration.check()
  await expect(totem.duration).toHaveText(/^未評価/)

  await totem.power.fill('00000000')
  const seconds = await readSeconds(totem.duration)
  await totem.minimum.fill(String(seconds))
  await expect(totem.duration).toHaveText(seconds + '秒 · 充足')
  await expect(totem.cooldown).toHaveText(/^未評価/)

  await totem.multiplier.fill('1.5625')
  await totem.override.fill('5.1875')
  await totem.maximum.fill('5.1875')
  await totem.confirmCooldown.check()
  await expect(totem.cooldown).toHaveText('5.1875秒 · 充足')
  await totem.confirmDuration.uncheck()
  await expect(totem.duration).toHaveText(/^未評価/)
  await expect(totem.cooldown).toHaveText('5.1875秒 · 充足')

  await selectArtifact(section, 'gong-of-weakening')
  await expect(gong.confirmDuration).not.toBeChecked()
  await expect(gong.confirmCooldown).not.toBeChecked()
  await expect(gong.power).toHaveValue('')
  await expect(section.getByLabel('対象の有効 Negative Status Duration', { exact: true })).toHaveValue('')
  await expect(gong.override).toHaveValue('')
  await expect(gong.duration).toHaveText(/^未評価/)
  await expect(gong.cooldown).toHaveText(/^未評価/)
})

test('withdrawing the Shadow saved candidate grant preserves its peer, Totem, and legacy Evidence', async ({ page }) => {
  const manifest = JSON.parse(await readFile(new URL('../research/runtime/artifact-purpose-timing-support.json', import.meta.url), 'utf8'))
  const withdrawn = 'artifact.shadow-shifter.initial-cooldown-candidate'
  expect(manifest.grants.filter((grant: { claimId: string }) => grant.claimId === withdrawn)).toHaveLength(1)
  const grants = manifest.grants.filter((grant: { claimId: string }) => grant.claimId !== withdrawn)
  await page.route(/\/artifact-purpose-timing-support\.json(?:\?.*)?$/, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default ' + JSON.stringify({ ...manifest, grants }),
  }))

  await page.goto('/#/inventory')
  const section = await openArtifactTiming(page)
  const shadow = await selectArtifact(section, 'shadow-shifter')
  await shadow.power.fill('3f8c0000')
  await section.getByLabel('所有者の有効 Positive Status Duration', { exact: true }).fill('1.171875')
  await shadow.minimum.fill('0.25')
  await shadow.multiplier.fill('1.71875')
  await shadow.override.fill('2.8125')
  await shadow.maximum.fill('2.8125')
  await shadow.confirmDuration.check()
  await shadow.confirmCooldown.check()
  await expect(shadow.duration).toHaveText(/秒 · 充足$/)
  await expect(shadow.cooldown).toHaveText('用途の採用記録を確認できません')

  const totem = await selectArtifact(section, 'totem-of-shielding')
  await totem.multiplier.fill('1.71875')
  await totem.override.fill('2.8125')
  await totem.maximum.fill('2.8125')
  await totem.confirmCooldown.check()
  await expect(totem.cooldown).toHaveText('2.8125秒 · 充足')

  await page.goto('/#/model/evidence/details')
  const reference = page.getByRole('region', { name: 'その他の Artifact の条件付き時間計算', exact: true })
  await reference.getByRole('combobox', { name: 'Artifact', exact: true }).selectOption({ label: 'Shadow Shifter' })
  await reference.getByRole('checkbox', { name: 'Windows 1.17.0.0 の既定経路を確認した', exact: true }).check()
  await reference.getByLabel('内部 ItemPower（16進8桁）', { exact: true }).fill('3f8c0000')
  await reference.getByLabel('有効 Status Duration', { exact: true }).fill('1.171875')
  await reference.getByLabel('有効 cooldown multiplier', { exact: true }).fill('1.71875')
  await reference.getByLabel('有効 cooldown override（秒）', { exact: true }).fill('2.8125')
  await expect(reference.getByLabel('Custom duration（秒）', { exact: true })).toHaveText(/^Known · \d+(?:\.\d+)?$/)
  await expect(reference.getByLabel('初回保存 cooldown 候補（秒）', { exact: true })).toHaveText('Known · 2.8125')
})

test('artifact requirements stay temporary and leave saved inventory and the legacy optimization result intact', async ({ page }) => {
  const inventoryKey = 'minecraft-dungeons-optimizer.inventory.v1'
  const inventory = {
    weapons: [{ instanceId: 'artifact-purpose-axe', weaponId: 'double-axe', powerLevel: 239,
      observedDamagePerHit: 119, enchantmentSlots: [{ candidates: ['critical-hit'] }] }],
    artifacts: [{ instanceId: 'artifact-purpose-amulet', artifactId: 'iron-hide-amulet', powerLevel: 237 }],
    catalogItems: Object.keys(terms).map((catalogId) => ({
      instanceId: 'artifact-purpose-' + catalogId, category: 'artifact', catalogId, powerLevel: 231,
    })),
  }
  await page.addInitScript(({ inventoryKey, inventory }) => {
    if (!localStorage.getItem(inventoryKey)) localStorage.setItem(inventoryKey, JSON.stringify({ version: 6, inventory }))
  }, { inventoryKey, inventory })
  await page.goto('/#/optimize')
  const optimize = page.getByRole('button', { name: '最適化する', exact: true })
  const completed = page.getByRole('status').filter({ hasText: '探索完了' })
  const result = page.getByRole('article', { name: 'この装備セットを使う' })
  await optimize.click()
  await expect(completed).toBeVisible()
  await expect(result.getByRole('region', { name: 'Artifact', exact: true })).toContainText('Iron Hide Amulet')
  const before = await result.innerText()
  const saved = await page.evaluate(() => ({ ...localStorage }))

  const section = await openArtifactTiming(page)
  const totem = await selectArtifact(section, 'totem-of-shielding')
  await totem.power.fill('3f940000')
  await totem.minimum.fill('0.625')
  await totem.multiplier.fill('1.28125')
  await totem.override.fill('6.1875')
  await totem.maximum.fill('6.1875')
  await totem.confirmDuration.check()
  await totem.confirmCooldown.check()
  await expect(totem.duration).toHaveText(/秒 · 充足$/)
  await expect(totem.cooldown).toHaveText('6.1875秒 · 充足')
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved)

  await page.reload()
  const gong = await selectArtifact(section, 'gong-of-weakening')
  await expect(gong.confirmDuration).not.toBeChecked()
  await expect(gong.confirmCooldown).not.toBeChecked()
  await expect(gong.power).toHaveValue('')
  await expect(gong.override).toHaveValue('')
  await expect(gong.duration).toHaveText(/^未評価/)
  await expect(gong.cooldown).toHaveText(/^未評価/)

  await page.getByRole('link', { name: '最適化', exact: true }).click()
  await optimize.click()
  await expect(completed).toBeVisible()
  await expect(result).toHaveText(before, { useInnerText: true })
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(saved)
})
