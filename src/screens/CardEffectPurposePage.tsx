import { useEffect, useMemo, useState } from 'react'
import { readRouteItem } from '../app/routes'
import { CARD_EFFECT_GRANTS } from '../core/purpose/cardEffectSupport'
import { cardEnchantForEquipment, evaluateCardEffect, type CardEffectCandidate } from '../core/purpose/cardEffects'
import type { EnchantmentTier } from '../core/types'
import { EQUIPMENT_CATALOG, type EquipmentCatalogEntry } from '../data/equipmentCatalog'
import { resolveEnchantment } from '../data/enchantmentCatalog'
import { CARD_EFFECTS, CARD_EFFECT_GAME_VERSION, cardEquipmentIsObtainable, type CardEffectFact, type CardEffectId, type CardEffectPurpose } from '../domain/equipmentCardEffects'
import { inventoryGridItems, type InventoryGridItem } from '../inventory/gridPresentation'
import { loadInventoryState } from '../inventory/storage'
import styles from './purposeEvaluation.module.css'

const emptyInventory = { weapons: [], artifacts: [] }
const equipment = EQUIPMENT_CATALOG.filter(({ category, id }) => category !== 'artifact' && cardEquipmentIsObtainable(category, id))
const equipmentKey = ({ category, id }: EquipmentCatalogEntry) => `${category}:${id}`
const purposeLabels: Record<CardEffectPurpose, string> = {
  emeralds: 'エメラルド獲得', souls: 'Soul獲得', defense: '防御',
  healing: '回復', movement: '移動・探索', 'artifact-use': 'Artifact利用',
}
const enchantLabel = (id: string, fallback: string) => resolveEnchantment(id)?.name.ja ?? fallback
const effectLabels: Record<CardEffectId, string> = {
  'exploration-emeralds': `${enchantLabel('lucky-explorer', 'Lucky Explorer')}の生成数`,
  'emerald-drop-bonus': `${enchantLabel('prospector', 'Prospector')}のドロップ確率への補正`,
  'soul-gathering-bonus': '固有のSoul獲得ボーナス',
  'flat-soul-gathering': '装備カードのSoul Gathering加算',
  'soul-siphon-pickups': `${enchantLabel('soul-siphon', 'Soul Siphon')}の発動1回あたりの生成数`,
  'negate-hit-chance': '固有のヒット無効化確率',
  'armor-damage-reduction': '防具固有のダメージ軽減',
  'protection-reduction': '防護の表示軽減率',
  'potion-barrier-seconds': 'ポーションバリアの表示時間',
  'life-steal-aura': '固有のライフスティールの割合',
  'potion-heals-allies': 'ポーションによる近くの味方の回復',
  'artifact-activation-healing': 'ヘルスシナジーの表示回復率',
  'soul-pickup-healing': `${enchantLabel('anima-conduit', 'Anima Conduit')}の表示回復率`,
  'movement-speed-aura': '固有の移動速度オーラ',
  'roll-speed': '固有のローリング速度',
  'roll-teleport': 'ローリングでテレポート',
  'post-roll-speed': '俊足のローリング後速度補正',
  'positive-status-duration': '固有のプラス効果時間補正',
  'armor-artifact-cooldown': '防具固有のArtifactクールダウン短縮',
  'enchant-artifact-cooldown': 'クールダウンEnchantの表示短縮率',
  'potion-resets-artifacts': 'ポーション使用時のArtifactクールダウンリセット',
}
const sourceLabels: Record<CardEffectFact['source'], string> = {
  intrinsic: '固有効果', 'built-in': '固有Enchant', selected: '保存済みの選択Enchant',
  gilded: '金色Enchant', trial: '候補カードのEnchant',
}
const units = { '%': '%', emeralds: '個', pickups: '個', seconds: '秒', 'soul-gathering': ' Soul Gathering', property: '' }

function equipmentFields(catalog: EquipmentCatalogEntry) {
  return { category: catalog.category, equipmentId: catalog.id }
}

function ownedCandidate(item: InventoryGridItem): CardEffectCandidate {
  return { ...equipmentFields(item.catalog), kind: 'owned', instanceId: item.instanceId,
    enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment }
}

function formatValue(id: CardEffectId, value: number) {
  const { unit } = CARD_EFFECTS[id]
  return unit === 'property' ? '効果を確認' : `${value}${units[unit]}`
}

export function CardEffectPurposePage() {
  const [snapshot, setSnapshot] = useState(() => loadInventoryState(emptyInventory))
  const [first, setFirst] = useState(() => readRouteItem() ?? '')
  const [second, setSecond] = useState('')
  const [trial, setTrial] = useState('')
  const [tier, setTier] = useState<EnchantmentTier>()
  const [effectId, setEffectId] = useState(CARD_EFFECT_GRANTS[0])
  const [minimum, setMinimum] = useState('')
  const owned = useMemo(() => inventoryGridItems(snapshot.inventory).filter(({ category }) => category !== 'artifact'), [snapshot.inventory])

  useEffect(() => {
    const refresh = () => setSnapshot(loadInventoryState(emptyInventory))
    const selectFromRoute = () => setFirst(readRouteItem() ?? '')
    refresh()
    window.addEventListener('storage', refresh)
    window.addEventListener('hashchange', selectFromRoute)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('hashchange', selectFromRoute)
    }
  }, [])

  const trialItem = equipment.find((entry) => equipmentKey(entry) === trial)
  const effect = effectId ? CARD_EFFECTS[effectId] : undefined
  const trialEnchantId = trialItem && effectId ? cardEnchantForEquipment(effectId, trialItem) : undefined
  const trialEnchant = trialEnchantId ? resolveEnchantment(trialEnchantId) : undefined
  const candidates = [...new Set([first, second])].flatMap((instanceId) => {
    const item = owned.find((entry) => entry.instanceId === instanceId)
    return item ? [{ id: instanceId, title: item.catalog.name.ja ?? item.catalog.name.en,
      caption: `所持 · Power ${item.powerLevel} · ${instanceId}`, candidate: ownedCandidate(item) }] : []
  })
  if (trialItem) candidates.push({
    id: `trial:${trial}`, title: trialItem.name.ja ?? trialItem.name.en, caption: '入手候補',
    candidate: { ...equipmentFields(trialItem), kind: 'trial',
      enchantment: tier && trialEnchant ? { enchantmentId: trialEnchant.id, tier } : undefined },
  })
  const request = effectId && {
    effectId, gameVersion: CARD_EFFECT_GAME_VERSION,
    minimum: minimum.trim() === '' || effect?.unit === 'property' ? undefined : Number(minimum),
  }
  const results = request ? candidates.map((entry) => ({ ...entry, result: evaluateCardEffect(entry.candidate, request) })) : []
  const ownedOptions = owned.map((item) => <option key={item.instanceId} value={item.instanceId}>
    {item.catalog.name.ja ?? item.catalog.name.en} · Power {item.powerLevel} · {item.instanceId}
  </option>)
  return <main id="main-content" tabIndex={-1} className="page-main">
    <header className="page-intro">
      <h1>装備カードの用途比較</h1>
      <p>装備名とカード上のEnchantのTierで、同じ効果を比較できます。所持装備は保存済みのTierを使います。Powerは個体の識別に使います。</p>
    </header>
    <section className="panel method-card" aria-labelledby="card-effects-compare">
      <h2 id="card-effects-compare">比較する効果と装備</h2>
      {snapshot.error && <p role="alert">{snapshot.error}</p>}
      {!CARD_EFFECT_GRANTS.length && <p>この用途の採用記録を確認できません。</p>}
      <div className={`method-grid ${styles.fields}`}>
        <label>比較する効果<select value={effectId ?? ''} onChange={(event) => {
          const id = CARD_EFFECT_GRANTS.find((entry) => entry === event.target.value)
          if (id) setEffectId(id)
          setMinimum('')
          setTier(undefined)
        }}>
          {Object.entries(purposeLabels).map(([purpose, label]) => <optgroup key={purpose} label={label}>
            {CARD_EFFECT_GRANTS.filter((id) => CARD_EFFECTS[id].purpose === purpose).map((id) =>
              <option key={id} value={id}>{effectLabels[id]}</option>)}
          </optgroup>)}
        </select></label>
        {effect && effect.unit !== 'property' && <label>必要な表示値の下限（{units[effect.unit].trim()}、任意）
          <input type="number" min="0" step="any" value={minimum} onChange={(event) => setMinimum(event.target.value)} />
        </label>}
        <label>所持装備 1<select value={first} onChange={(event) => setFirst(event.target.value)}>
          <option value="">選択なし</option>{ownedOptions}
        </select></label>
        <label>所持装備 2<select value={second} onChange={(event) => setSecond(event.target.value)}>
          <option value="">選択なし</option>{ownedOptions}
        </select></label>
        <label>入手候補<select value={trial} onChange={(event) => { setTrial(event.target.value); setTier(undefined) }}>
          <option value="">選択なし</option>
          {equipment.map((item) => <option key={equipmentKey(item)} value={equipmentKey(item)}>{item.name.ja ?? item.name.en} · {item.name.en}</option>)}
        </select></label>
        {trialEnchant && <label>候補カードの{trialEnchant.name.ja} Tier<select value={tier ?? ''} onChange={(event) => {
          const next = Number(event.target.value)
          setTier(next === 1 || next === 2 || next === 3 ? next : undefined)
        }}>
          <option value="">未入力</option><option value={1}>I</option><option value={2}>II</option><option value={3}>III</option>
        </select></label>}
      </div>
      <p>同じ効果について、確認できた1つ分ずつを比べます。複数の効果の合計や、発動頻度、実際の獲得量、ダメージ、移動時間は未評価です。</p>
      <div role="status" aria-live="polite">
        {results.length === 0 && <p>所持装備または入手候補を選んでください。</p>}
        {results.length > 1 && results.some(({ result }) => result.state !== 'known') && <p>表示値を確認できない装備との比較は保留します。</p>}
        <ul className={styles.candidates}>{effectId && results.map(({ id, title, caption, candidate, result }) => <li key={id}>
          <h3>{title}</h3><small>{caption}</small>
          {result.state === 'known' ? <>
            <ul>{result.facts.map((fact, index) => <li key={index}>
              {sourceLabels[fact.source]}{fact.tier ? ` Tier ${fact.tier}` : ''} · {formatValue(effectId, fact.value)}
            </li>)}</ul>
            {result.meetsRequirement !== undefined && <p>{result.meetsRequirement ? '表示値の要件を充足' : '確認できた表示値は下限未満'}</p>}
            {result.meetsRequirement !== false && <p><strong>{candidate.kind === 'owned' ? 'この用途で残す理由' : 'この用途で入手を検討する理由'}</strong><br />
              {effectLabels[effectId]} · {formatValue(effectId, result.value)}</p>}
          </> : <p>{result.state === 'unsupported' ? (result.reason === 'equipment' ? '対応範囲外 · この装備は用途で評価できません。' : '対応範囲外 · 下限を確認してください。') : '未評価 · 対応する固有効果または選択済みEnchantとTierを確認できません。'}</p>}
          {candidate.kind === 'owned' && <details><summary>この個体で確認できる効果</summary>
            <ul>{CARD_EFFECT_GRANTS.flatMap((id) => {
              const other = evaluateCardEffect(candidate, { effectId: id, gameVersion: CARD_EFFECT_GAME_VERSION })
              return other.state === 'known' ? [<li key={id}>{effectLabels[id]} · {formatValue(id, other.value)}</li>] : []
            })}</ul>
          </details>}
        </li>)}</ul>
      </div>
    </section>
  </main>
}
