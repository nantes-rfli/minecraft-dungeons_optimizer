import { useState } from 'react'
import { BOOTS_TIMING_SCOPE, calculateBootsTiming } from '../core/bootsNativeTiming'
import { decimalTimingInput, displayTimingOutput } from './nativeTimingPresentation'

export function BootsNativeTiming() {
  const [confirmed, setConfirmed] = useState(false)
  const [power, setPower] = useState('')
  const [duration, setDuration] = useState('')
  const [multiplier, setMultiplier] = useState('')
  const [override, setOverride] = useState('')
  const result = calculateBootsTiming({
    ...(confirmed && BOOTS_TIMING_SCOPE),
    internalPowerBits: power.trim() || undefined,
    statusDurationMagnitude: decimalTimingInput(duration),
    cooldown: { multiplier: decimalTimingInput(multiplier), overrideSeconds: decimalTimingInput(override) },
  })

  return <section className="method-card boots-native-timing" aria-labelledby="boots-native-timing-heading">
    <h3 id="boots-native-timing-heading">Boots of Swiftness の条件付き時間計算</h3>
    <p>公式 Windows x64 版 1.17.0.0、build {BOOTS_TIMING_SCOPE.build} の既定経路が対象です。
      ItemPower と有効属性には、確認済みの内部値を入力してください。</p>
    <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      Windows 1.17.0.0 の既定経路を確認した</label>
    <div className="method-grid boots-native-timing-fields">
      <div>
        <label>内部 ItemPower（16進8桁）<input value={power} onChange={(event) => setPower(event.target.value)} /></label>
        <label>有効 Positive Status Duration<input inputMode="decimal" value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
        <p>Custom duration（秒） <output aria-label="Custom duration（秒）">{displayTimingOutput(result.customDuration)}</output></p>
      </div>
      <div>
        <label>有効 cooldown multiplier<input inputMode="decimal" value={multiplier} onChange={(event) => setMultiplier(event.target.value)} /></label>
        <label>有効 cooldown override（秒）<input inputMode="decimal" value={override} onChange={(event) => setOverride(event.target.value)} /></label>
        <p>Cooldown getter（秒） <output aria-label="Cooldown getter（秒）">{displayTimingOutput(result.cooldownGetter)}</output></p>
      </div>
    </div>
    <p>秒数は custom duration 関数と通常 cooldown getter の返り値です。有効 override が 0 の場合は 0 と入力してください。
      効果終了・初回再使用・稼働率・移動距離は未確認です。入力はこの画面でのみ使用します。</p>
  </section>
}
