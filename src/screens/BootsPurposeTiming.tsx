import { useState } from 'react'
import { evaluateBootsForPurpose, type BootsTimingEvaluation } from '../core/purpose/bootsTiming'
import { BOOTS_TIMING_SCOPE } from '../domain/bootsNativeTiming'
import { decimalTimingInput } from '../views/nativeTimingPresentation'
import styles from './purposeEvaluation.module.css'

function TimingResult({ result, label }: { result: BootsTimingEvaluation['result']; label: string }) {
  return <p>{label}{' '}
    <output aria-label={label}>
      {result.state === 'known' ? <>
        {Object.is(result.value, -0) ? '−0' : result.value}秒{' · '}
        {result.requirement === 'unspecified' ? '要求未指定' : result.requirement === 'met' ? '充足' : '未達'}
      </> : result.state === 'unsupported' ? '対応範囲外'
        : result.state === 'unknown' && result.reasons.includes('purpose-grant-unavailable') ? '用途の採用記録を確認できません'
          : '未評価 · 条件または内部値を確認してください'}
    </output>
  </p>
}

export function BootsPurposeTiming() {
  const [confirmed, setConfirmed] = useState(false)
  const [power, setPower] = useState('')
  const [duration, setDuration] = useState('')
  const [minimum, setMinimum] = useState('')
  const [multiplier, setMultiplier] = useState('')
  const [override, setOverride] = useState('')
  const [maximum, setMaximum] = useState('')
  const { customDuration, cooldownGetter } = evaluateBootsForPurpose({
    scope: BOOTS_TIMING_SCOPE,
    boundRoute: confirmed || undefined,
    internalPowerBits: power.trim() || undefined,
    statusDurationMagnitude: decimalTimingInput(duration),
    minimumDurationSeconds: decimalTimingInput(minimum),
    cooldownMultiplier: decimalTimingInput(multiplier),
    cooldownOverrideSeconds: decimalTimingInput(override),
    maximumGetterSeconds: decimalTimingInput(maximum),
  })
  const timing = [customDuration.result, cooldownGetter.result]
  const requirementsEvaluated = timing.every((result) => result.state === 'known' && result.requirement !== 'unspecified')

  return <section className="panel method-card" aria-labelledby="boots-purpose-title">
    <h2 id="boots-purpose-title">Boots of Swiftness の名目時間</h2>
    <p>必要な Custom duration の下限と通常 cooldown getter の上限を指定できます。
      Windows x64 版 {BOOTS_TIMING_SCOPE.gameVersion}、build {BOOTS_TIMING_SCOPE.build} の内部値を入力してください。</p>
    <fieldset className={styles.assumptions}>
      <legend>適用条件</legend>
      <p>同じ Boots 個体と所有者を解決した既定経路で、Custom duration は自己への Positive 効果、cooldown は保存値を使わない通常 getter が所有者の有効属性を読む場合を扱います。</p>
      <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        既定経路を使う同じ Boots 個体と、所有者の有効属性を前提にする</label>
    </fieldset>
    <div className="method-grid">
      <fieldset className={styles.fields}>
        <legend>Custom duration</legend>
        <label>内部 ItemPower（16進8桁）<input value={power} onChange={(event) => setPower(event.target.value)} /></label>
        <label>有効 Positive Status Duration<input inputMode="decimal" value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
        <label>必要な名目時間の下限（秒）<input inputMode="decimal" value={minimum} onChange={(event) => setMinimum(event.target.value)} /></label>
        <TimingResult result={customDuration.result} label="Custom duration の名目時間" />
      </fieldset>
      <fieldset className={styles.fields}>
        <legend>通常 cooldown getter</legend>
        <label>有効 cooldown multiplier<input inputMode="decimal" value={multiplier} onChange={(event) => setMultiplier(event.target.value)} /></label>
        <label>有効 cooldown override（秒）<input inputMode="decimal" value={override} onChange={(event) => setOverride(event.target.value)} /></label>
        <label>通常 getter の上限（秒）<input inputMode="decimal" value={maximum} onChange={(event) => setMaximum(event.target.value)} /></label>
        <TimingResult result={cooldownGetter.result} label="通常 cooldown getter の名目時間" />
        <small>有効 override が0秒の場合は、0を入力してください。</small>
      </fieldset>
    </div>
    {requirementsEvaluated && <p role="status">{timing.every((result) => result.state === 'known' && result.requirement === 'met')
      ? '指定した2件の時間要件を充足します。' : '指定した時間要件に未達があります。'}</p>}
    <p>効果の実際の終了時刻、再使用、移動距離と稼働率は未評価です。</p>
  </section>
}
