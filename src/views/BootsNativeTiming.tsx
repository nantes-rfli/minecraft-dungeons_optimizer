import { useState } from 'react'
import { BOOTS_TIMING_SCOPE, calculateBootsTiming } from '../core/bootsNativeTiming'

function decimalInput(value: string): number | undefined {
  const text = value.trim()
  if (text === '') return undefined
  const decimal = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:e[+-]?\d+)?$/i.exec(text)
  if (!decimal) return Number.NaN
  const parsed = Number(text)
  if (parsed === 0 && /[1-9]/.test(decimal[1] ?? '')) return Number.NaN
  return parsed
}

function display(result: ReturnType<typeof calculateBootsTiming>['customDuration']) {
  switch (result.state) {
    case 'known':
      return `Known · ${Number(result.seconds.toPrecision(9))}`
    case 'unknown':
      return 'Unknown · 入力が未確認です'
    case 'unsupported':
      return 'Unsupported · 入力が対応範囲外です'
  }
}

export function BootsNativeTiming() {
  const [confirmed, setConfirmed] = useState(false)
  const [power, setPower] = useState('')
  const [duration, setDuration] = useState('')
  const [multiplier, setMultiplier] = useState('')
  const [override, setOverride] = useState('')
  const result = calculateBootsTiming({
    ...(confirmed && BOOTS_TIMING_SCOPE),
    internalPowerBits: power.trim() || undefined,
    statusDurationMagnitude: decimalInput(duration),
    cooldown: { multiplier: decimalInput(multiplier), overrideSeconds: decimalInput(override) },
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
        <p>Custom duration（秒） <output aria-label="Custom duration（秒）">{display(result.customDuration)}</output></p>
      </div>
      <div>
        <label>有効 cooldown multiplier<input inputMode="decimal" value={multiplier} onChange={(event) => setMultiplier(event.target.value)} /></label>
        <label>有効 cooldown override（秒）<input inputMode="decimal" value={override} onChange={(event) => setOverride(event.target.value)} /></label>
        <p>Cooldown getter（秒） <output aria-label="Cooldown getter（秒）">{display(result.cooldownGetter)}</output></p>
      </div>
    </div>
    <p>秒数は custom duration 関数と通常 cooldown getter の返り値です。有効 override が 0 の場合は 0 と入力してください。
      効果終了・初回再使用・稼働率・移動距離は未確認です。入力はこの画面でのみ使用します。</p>
  </section>
}
