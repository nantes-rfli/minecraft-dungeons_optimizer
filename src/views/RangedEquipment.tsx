import { useId, useState, type ReactNode } from 'react'
import type { Inventory, Scenario, Evaluation } from '../core/types'
import type { OwnedRangedWeapon, RangedObservation, RangedShotMode } from '../core/rangedTypes'
import { parseRangedWeapon, rangedAmmoObservationIssue, rangedModeCandidates, rangedWeaponUnsupportedReason, requiresExplicitRangedAmmoCost, supportsRangedModeComparison } from '../core/ranged'
import { isFixedPowerBow } from '../core/fixedPowerBowReuse'
import { isFixedRapidFireWeapon } from '../core/fixedRapidFireReuse'
import { rangedObservationMatchesPower, requiresBoundRangedObservation } from '../core/rangedFixedEffects'
import { RANGED_WEAPON_AUDIT } from '../research/rangedAudit'
import { rangedEnchantmentName, RANGED_SHOT_MODE_LABELS, RANGED_WEAPONS } from '../data/ranged'
import { japaneseEquipmentName } from '../data/equipmentNames.ja'
import { getEquipmentCatalogEntry } from '../data/equipmentCatalog'
import { EquipmentArtwork } from '../components/EquipmentArtwork'
import { EquipmentInstanceEditor } from '../components/EquipmentInstanceEditor'
import { selectedEnchantmentSummary } from '../inventory/enchantmentSummary'
import { updateRangedPower } from '../inventory/updateRangedPower'
import { RangedTimeAllocationControls } from './RangedTimeAllocationControls'
export function OwnedRangedEditor({ weapon, onChange, onRemove }: { weapon: OwnedRangedWeapon; onChange: (value: OwnedRangedWeapon) => void; onRemove: () => void }) {
  const errorId = useId()
  const observed = weapon.observation
  const fixedPower = isFixedPowerBow(weapon.weaponId)
  const rapidFire = isFixedRapidFireWeapon(weapon.weaponId)
  const pairedAtCurrentPower = !weapon.modeComparison || weapon.modeComparison.powerLevel === weapon.powerLevel
  const observationDraft = () => {
    const matching = pairedAtCurrentPower && rangedObservationMatchesPower(weapon) ? observed : undefined
    return {
      mode: observed?.mode ?? (RANGED_WEAPONS[weapon.weaponId]?.modes[0] ?? (weapon.weaponId.includes('crossbow') ? 'single' : 'uncharged')),
      damage: matching?.projectileDamage.toString() ?? '', cycle: matching?.shotCycleSeconds.toString() ?? '', ammo: observed?.availableAmmo?.toString() ?? '',
      note: matching?.sourceNote ?? '', arrowsConsumedPerShot: matching?.arrowsConsumedPerShot?.toString() ?? '',
    }
  }
  const [draft, setDraft] = useState(observationDraft)
  const [invalidAmmo, setInvalidAmmo] = useState(false)
  const [previousObservation, setPreviousObservation] = useState(observed)
  const [previousPowerLevel, setPreviousPowerLevel] = useState(weapon.powerLevel)
  // Sync imported/reset observations without remounting the focused editor.
  if (previousObservation !== observed || (requiresBoundRangedObservation(weapon.weaponId) && previousPowerLevel !== weapon.powerLevel)) {
    setPreviousObservation(observed)
    setPreviousPowerLevel(weapon.powerLevel)
    setDraft(observationDraft())
    setInvalidAmmo(false)
  }
  const [error, setError] = useState('')
  const audited = RANGED_WEAPON_AUDIT.entries.find((item) => item.id === weapon.weaponId)!
  const catalog = getEquipmentCatalogEntry('ranged', weapon.weaponId)!
  const storedAlternate = weapon.modeComparison?.observation
  const showConsumedArrows = requiresExplicitRangedAmmoCost(weapon.weaponId) || observed?.arrowsConsumedPerShot !== undefined
    || (storedAlternate?.mode === draft.mode && storedAlternate.arrowsConsumedPerShot !== undefined)
  const canSaveOtherMode = observed !== undefined && supportsRangedModeComparison(weapon.weaponId)
    && observed.mode !== draft.mode && observed.mode !== 'single' && draft.mode !== 'single'
    && pairedAtCurrentPower && rangedObservationMatchesPower(weapon) && !rangedAmmoObservationIssue(weapon)
  const alternate = weapon.modeComparison && rangedModeCandidates(weapon)[1]
  const alternateIssue = alternate && rangedWeaponUnsupportedReason(alternate)
  const changeMode = (mode: RangedShotMode) => {
    if (mode === draft.mode) return
    // Mode-specific observations cannot be relabeled. Keep the independent
    // ammo stock (including known zero), and leave saved equipment untouched.
    setDraft({ ...draft, mode, damage: '', cycle: '', note: '', arrowsConsumedPerShot: '' })
    setError('')
  }
  const saveObservation = (compareModes: boolean) => {
    try {
      if ([draft.damage, draft.cycle, draft.note].some((value) => value.trim() === '')) throw new Error('ダメージ・周期の観測値とメモをすべて入力してください。')
      if (invalidAmmo) throw new Error('開始時の通常矢数を0以上の整数で入力するか、欄を空にしてください。')
      if (showConsumedArrows && draft.arrowsConsumedPerShot.trim() === '') throw new Error('1完全発射周期あたりの消費矢数を再入力してください。1本消費の観測のみ対応します。')
      const modeObservation: Omit<RangedObservation, 'availableAmmo'> = {
        gameVersion: '1.17.0.0', mode: draft.mode, projectileDamage: Number(draft.damage),
        shotCycleSeconds: Number(draft.cycle), sourceNote: draft.note,
        ...(fixedPower ? { fixedPowerObservation: { powerLevel: weapon.powerLevel } } : {}),
        ...(rapidFire ? { fixedCadenceObservation: { powerLevel: weapon.powerLevel } } : {}),
        ...(draft.arrowsConsumedPerShot.trim() === '' ? {} : { arrowsConsumedPerShot: Number(draft.arrowsConsumedPerShot) }),
      }
      const stock = draft.ammo.trim() === '' ? {} : { availableAmmo: Number(draft.ammo) }
      const parsed = parseRangedWeapon({ ...weapon, observation: { ...modeObservation, ...stock }, modeComparison: undefined })
      const ammoIssue = rangedAmmoObservationIssue(parsed)
      if (ammoIssue) throw new Error(ammoIssue.message)
      if (compareModes) {
        if (!observed || !canSaveOtherMode) throw new Error('同じ個体・現在のPowerの、もう一方の発射モードを記録してください。')
        onChange(parseRangedWeapon({
          ...parsed, observation: { ...observed, availableAmmo: undefined, ...stock },
          modeComparison: { powerLevel: weapon.powerLevel, observation: modeObservation },
        }))
      } else {
        const keepComparison = observed?.mode === draft.mode && weapon.modeComparison?.powerLevel === weapon.powerLevel
        onChange(keepComparison ? { ...parsed, modeComparison: weapon.modeComparison } : parsed)
      }
      setError('')
    } catch (err) { setError(err instanceof Error ? err.message : '観測値の形式が不正です。') }
  }
  return <details data-instance-id={weapon.instanceId} className="inventory-item equipment-card"><summary><EquipmentArtwork catalog={catalog} compact /><span className="equipment-title"><strong>{japaneseEquipmentName('ranged', weapon.weaponId, audited.name.ja)}</strong><small lang="en">{audited.name.en}</small></span><span className="equipment-meta">Power {weapon.powerLevel}<small>{selectedEnchantmentSummary(weapon.enchantmentSlots)}</small></span>{(weapon.gilded || weapon.research?.enchantments?.some((item) => item.source === 'gilded')) && <span className="gilded-badge">金色</span>}<span className="edit-label">編集</span></summary>
    <EquipmentInstanceEditor category="ranged" catalog={catalog} powerLevel={weapon.powerLevel} rarity={weapon.rarity} notes={weapon.notes} enchantmentSlots={weapon.enchantmentSlots} gilded={weapon.gilded} onPowerChange={(powerLevel) => onChange(updateRangedPower(weapon, powerLevel))} onRarityChange={(rarity) => onChange({ ...weapon, rarity })} onNotesChange={(notes) => onChange({ ...weapon, notes })} onEnchantmentSlotsChange={(enchantmentSlots) => onChange({ ...weapon, enchantmentSlots })} onGildedChange={(gilded) => onChange({ ...weapon, gilded })} onDelete={onRemove} extraFields={<><p>固有効果: {[...audited.intrinsic.own, ...audited.intrinsic.inherited].join(' / ') || '追加効果なし'}</p>
    <details className="advanced-collection-fields"><summary>最適化に使う詳しい数値を入力する</summary><div><p>{rangedWeaponUnsupportedReason(weapon) ?? '入力した数値を使って、対応している組み合わせを比較します。'}</p><fieldset aria-describedby={error ? errorId : undefined} aria-invalid={Boolean(error)}><legend>通常矢の記録（1.17.0.0）</legend>
      <p>通常矢1本のダメージと完全発射周期を記録してください。モードを変更するとダメージ・周期・観測メモ・消費矢数は入力し直します。開始矢数は両モードで共通です。</p>
      {fixedPower && <p>現在のPowerで、固定パワー I が含まれた1矢ダメージを記録してください。フルチャージ時は固有のチャージ補正も観測値に含め、ほかのEnchant・防具・バフ・敵の軽減は除きます。装備のPowerを変更すると観測値は解除されます。</p>}
      {rapidFire && <p>固定「速射 I」が働く状態で、現在のPowerと発射モードの完全発射周期を記録してください。ほかの速度・ダメージ補正は外してください。装備のPowerを変更すると観測値は解除されます。</p>}
      {observed && weapon.modeComparison && <p>記録した発射モードは {RANGED_SHOT_MODE_LABELS[observed.mode]} と {RANGED_SHOT_MODE_LABELS[weapon.modeComparison.observation.mode]} です。Powerを変更すると両方の観測を解除します。</p>}
      {alternate && alternateIssue && <p>{RANGED_SHOT_MODE_LABELS[alternate.observation!.mode]} · {alternateIssue}</p>}
      <label>発射モード<select aria-label={`${weapon.instanceId} 発射モード`} value={draft.mode} onChange={(e) => changeMode(e.target.value as RangedShotMode)}>{(['uncharged', 'charged', 'single'] as const).filter((mode) => mode === draft.mode || !RANGED_WEAPONS[weapon.weaponId] || RANGED_WEAPONS[weapon.weaponId]!.modes.includes(mode)).map((mode) => <option key={mode} value={mode}>{RANGED_SHOT_MODE_LABELS[mode]}</option>)}</select></label>
      {(['damage', 'cycle'] as const).map((field) => <label key={field}>{field === 'damage' ? (fixedPower ? '固定パワー I を含む1矢ダメージ' : 'neutral 1矢damage') : '完全発射周期（秒・charge/recovery込み）'}<input aria-label={`${weapon.instanceId} ${field}`} type="number" min="0.000001" step="any" value={draft[field]} onChange={(e) => setDraft({ ...draft, [field]: e.target.value })} /></label>)}
      <label>通常矢数（条件が未指定の場合に使用）<input aria-label={`${weapon.instanceId} ammo`} type="number" min="0" step="1"
        value={draft.ammo} onInput={({ currentTarget }) => {
          setInvalidAmmo(currentTarget.validity.badInput)
          setDraft({ ...draft, ammo: currentTarget.value })
        }} /></label>
      {showConsumedArrows && <label>1完全発射周期あたりの通常矢消費数（1本のみ対応）<input aria-label={`${weapon.instanceId} arrowsConsumedPerShot`} type="number" min="0" step="1" value={draft.arrowsConsumedPerShot} onChange={(event) => setDraft({ ...draft, arrowsConsumedPerShot: event.target.value })} /></label>}
      <label>観測メモ / 出典<input aria-label={`${weapon.instanceId} 観測メモ`} value={draft.note} placeholder="対象・装備・版・記録箇所" onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></label>
      <button type="button" onClick={() => saveObservation(false)}>{weapon.modeComparison && observed?.mode !== draft.mode ? 'この発射モードだけに切り替える' : '観測値を適用'}</button>
      {canSaveOtherMode && <>
        <p>どちらもこの個体・現在のPowerで観測した場合は、同じ矢数で比較できます。</p>
        <button type="button" onClick={() => saveObservation(true)}>もう一方の発射モードとして保存</button>
      </>}
      {weapon.modeComparison && pairedAtCurrentPower && <button type="button" onClick={() => onChange({ ...weapon, modeComparison: undefined })}>比較用の発射モードを解除</button>}
      {observed && <button type="button" onClick={() => onChange({ ...weapon, observation: undefined, modeComparison: undefined })}>{weapon.modeComparison ? '両方の観測値を解除' : '観測値を解除'}</button>}
      {error && <p id={errorId} role="alert">{error}</p>}
    </fieldset></div></details></>} />
  </details>
}

export function RangedInventorySection({ inventory, onChange, scenario, onScenarioChange, showScenario = true, visibleWeapons, additionalItems, additionalCount = 0 }: { inventory: Inventory; onChange: (value: Inventory) => void; scenario: Scenario; onScenarioChange: (value: Scenario) => void; showScenario?: boolean; visibleWeapons?: readonly OwnedRangedWeapon[]; additionalItems?: ReactNode; additionalCount?: number }) {
  const weapons = inventory.rangedWeapons ?? []
  const renderedWeapons = visibleWeapons ?? weapons
  return <section className="control-section inventory-group"><div className="section-heading"><div><p className="section-label">RANGED</p><h2>遠距離武器</h2></div><span>{renderedWeapons.length + additionalCount}</span></div>
    {weapons.length > 0 && showScenario && <RangedTimeAllocationControls scenario={scenario} onChange={onScenarioChange} />}
    <div className="equipment-list">{renderedWeapons.map((weapon) => <OwnedRangedEditor key={weapon.instanceId} weapon={weapon} onChange={(next) => onChange({ ...inventory, rangedWeapons: weapons.map((item) => item.instanceId === next.instanceId ? next : item) })} onRemove={() => onChange({ ...inventory, rangedWeapons: weapons.filter((item) => item.instanceId !== weapon.instanceId) })} />)}{additionalItems}</div>
  </section>
}

export function RangedResult({ evaluation }: { evaluation: Evaluation }) {
  const state = evaluation.damage.ranged
  if (!state || !evaluation.build.rangedWeapon) return null
  return <section aria-label="遠距離の評価内訳"><h3>{RANGED_WEAPONS[state.weaponId]!.name.ja} · Limited</h3>
    <p>Power {evaluation.build.rangedWeapon.powerLevel} · {state.mode} · {state.shots}射 / 矢{state.ammoConsumed}本{state.ammoLimited ? '（弾数上限）' : ''}</p>
    <p>{(evaluation.build.rangedEnchantments ?? []).map((item) => `${rangedEnchantmentName(item.enchantmentId)?.ja ?? item.enchantmentId} ${['I', 'II', 'III'][item.tier - 1]} (${item.source})`).join(' / ') || 'Enchantなし'}</p>
    <dl><dt>直接近接DPS</dt><dd>{evaluation.damage.directWeaponSingleTargetDps.toFixed(2)}</dd><dt>間接近接DPS（proc / DoTは既存内訳）</dt><dd>{evaluation.damage.indirectSingleTargetDps.toFixed(2)}</dd><dt>直接遠距離DPS</dt><dd>{state.directSingleTargetDps.toFixed(2)}</dd><dt>間接遠距離DPS</dt><dd>0（対応効果未選択。Research-onlyの0点評価ではありません）</dd></dl>
    <p>根拠: {evaluation.build.rangedWeapon.observation!.sourceNote}（利用者観測、独立検証なし）</p>
    <p>{RANGED_WEAPONS[state.weaponId]!.intrinsic}</p>
  </section>
}
