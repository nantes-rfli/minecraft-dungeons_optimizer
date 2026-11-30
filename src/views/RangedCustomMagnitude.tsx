import { useState } from 'react'
import { calculateRangedCustomMagnitude, RANGED_CUSTOM_MAGNITUDE_GRANTS } from '../core/rangedCustomMagnitude'
import {
  RANGED_CUSTOM_MAGNITUDE_CAPTURES, RANGED_CUSTOM_MAGNITUDE_CONDITIONS,
  RANGED_CUSTOM_MAGNITUDE_PROVIDER, RANGED_CUSTOM_MAGNITUDE_SCOPE,
} from '../domain/rangedCustomMagnitude'
import { displayTimingOutput } from './nativeTimingPresentation'

const modeLabel = { uncharged: '非チャージ', charged: 'チャージ済み', single: '単射' } as const
const magnitudeLabel = 'Health 適用前の signed custom magnitude'

function MagnitudeInputs({ grant }: { readonly grant: (typeof RANGED_CUSTOM_MAGNITUDE_GRANTS)[number] }) {
  const [mode, setMode] = useState('')
  const [power, setPower] = useState('')
  const [referenceConfirmed, setReferenceConfirmed] = useState(false)
  const [projectileConfirmed, setProjectileConfirmed] = useState(false)
  const [powerEffectConfirmed, setPowerEffectConfirmed] = useState(false)
  const [captures, setCaptures] = useState<Readonly<Record<string, string>>>({})
  const result = calculateRangedCustomMagnitude({
    ...RANGED_CUSTOM_MAGNITUDE_SCOPE,
    rangedId: grant.id,
    mode: mode || undefined,
    internalPowerBits: power.trim() || undefined,
    provider: referenceConfirmed ? RANGED_CUSTOM_MAGNITUDE_PROVIDER : undefined,
    projectile: projectileConfirmed ? RANGED_CUSTOM_MAGNITUDE_CONDITIONS.projectile : undefined,
    powerEffect: powerEffectConfirmed ? RANGED_CUSTOM_MAGNITUDE_CONDITIONS.powerEffect : undefined,
    attributes: Object.fromEntries(RANGED_CUSTOM_MAGNITUDE_CAPTURES.map((name) => [name, captures[name]?.trim() || undefined])),
  })

  return <>
    <div className="method-grid boots-native-timing-fields">
      <label>射撃モード
        <select value={mode} onChange={(event) => setMode(event.target.value)}>
          <option value="">選択してください</option>
          {grant.modes.map((shot) => <option key={shot} value={shot}>{modeLabel[shot]}</option>)}
        </select>
      </label>
      <label>内部 ItemPower（16進8桁）<input value={power} onChange={(event) => setPower(event.target.value)} /></label>
    </div>
    <label><input type="checkbox" checked={referenceConfirmed} onChange={(event) => setReferenceConfirmed(event.target.checked)} />
      SDK 22621 の参照 CRT、SSE2、MXCSR 0x1f80 を使う条件付き計算</label>
    <label><input type="checkbox" checked={projectileConfirmed} onChange={(event) => setProjectileConfirmed(event.target.checked)} />
      陸上の通常矢1本で G=1、イベントによるダメージ変更がない経路を確認した</label>
    <label><input type="checkbox" checked={powerEffectConfirmed} onChange={(event) => setPowerEffectConfirmed(event.target.checked)} />
      Power 効果の基準1、既定の Custom 設定、単一チャネル・単一スタック・適格 modifier 1件を確認した</label>
    <fieldset className="boots-native-timing-fields">
      <legend>確認済みの有効属性（各 binary32、16進8桁）</legend>
      <div className="method-grid">
        {RANGED_CUSTOM_MAGNITUDE_CAPTURES.map((name) => <label key={name}>{name}
          <input value={captures[name] ?? ''} onChange={(event) => setCaptures({ ...captures, [name]: event.target.value })} />
        </label>)}
      </div>
    </fieldset>
    <p>{magnitudeLabel} <output aria-label={magnitudeLabel}>
      {result.state === 'known'
        ? `Known · ${Object.is(result.signedMagnitude, -0) ? '-0' : Number(result.signedMagnitude.toPrecision(9))} · ${result.bits}`
        : displayTimingOutput(result)}
    </output></p>
  </>
}

export function RangedCustomMagnitude() {
  const [rangedId, setRangedId] = useState<string>(RANGED_CUSTOM_MAGNITUDE_GRANTS[0]?.id ?? '')
  const grant = RANGED_CUSTOM_MAGNITUDE_GRANTS.find((item) => item.id === rangedId)
  if (!grant) return null

  return <section className="panel method-card boots-native-timing" aria-labelledby="ranged-custom-magnitude-heading">
    <h2 id="ranged-custom-magnitude-heading">遠隔武器の条件付き単発 damage 計算</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {RANGED_CUSTOM_MAGNITUDE_SCOPE.build}。内部 ItemPower は参照環境で照合した268種類のビット列に対応します。</p>
    <label>対象の遠隔武器<select value={rangedId} onChange={(event) => setRangedId(event.target.value)}>
      {RANGED_CUSTOM_MAGNITUDE_GRANTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <MagnitudeInputs key={rangedId} grant={grant} />
    <p>出力は Health 適用前の符号付き計算値です。実際の HP 減少、実ゲームの CRT、DPS は未確認です。入力はこの画面でのみ使用します。</p>
  </section>
}
