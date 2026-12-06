import { useState } from 'react'
import { calculateMeleePrimaryLunge, MELEE_PRIMARY_LUNGE_GRANTS } from '../core/meleePrimaryLunge'
import {
  MELEE_PRIMARY_LUNGE_CAPTURES, MELEE_PRIMARY_LUNGE_POWER_EFFECT, MELEE_PRIMARY_LUNGE_PROFILES,
  MELEE_PRIMARY_LUNGE_PROVIDER, MELEE_PRIMARY_LUNGE_SCOPE, type MeleePrimaryLungeId,
} from '../domain/meleePrimaryLunge'
import { displayTimingOutput } from './nativeTimingPresentation'

const magnitudeLabel = 'Health 適用前の signed custom magnitude'

function LungeInputs({ meleeId }: { readonly meleeId: MeleePrimaryLungeId }) {
  const [power, setPower] = useState('')
  const [referenceConfirmed, setReferenceConfirmed] = useState(false)
  const [attackConfirmed, setAttackConfirmed] = useState(false)
  const [siphonDidNotProc, setSiphonDidNotProc] = useState(false)
  const [powerEffectConfirmed, setPowerEffectConfirmed] = useState(false)
  const [captures, setCaptures] = useState<Readonly<Record<string, string>>>({})
  const [targetHealth, setTargetHealth] = useState('')
  const [targetMaxHealth, setTargetMaxHealth] = useState('')
  const requiresSiphonCheck = meleeId === 'eternal-knife'
  const requiresCommittedHealth = meleeId === 'truthseeker'
  const confirmedAttack = attackConfirmed && (!requiresSiphonCheck || siphonDidNotProc)
  const result = calculateMeleePrimaryLunge({
    ...MELEE_PRIMARY_LUNGE_SCOPE,
    meleeId,
    internalPowerBits: power.trim() || undefined,
    provider: referenceConfirmed ? MELEE_PRIMARY_LUNGE_PROVIDER : undefined,
    attack: confirmedAttack ? MELEE_PRIMARY_LUNGE_PROFILES[meleeId].attack : undefined,
    powerEffect: powerEffectConfirmed ? MELEE_PRIMARY_LUNGE_POWER_EFFECT : undefined,
    attributes: Object.fromEntries(MELEE_PRIMARY_LUNGE_CAPTURES.map((name) => [name, captures[name]?.trim() || undefined])),
    ...(requiresCommittedHealth ? { targetHealthBits: targetHealth.trim() || undefined, targetMaxHealthBits: targetMaxHealth.trim() || undefined } : {}),
  })

  return <>
    <label><input type="checkbox" checked={referenceConfirmed} onChange={(event) => setReferenceConfirmed(event.target.checked)} />
      SDK 22621 の参照 CRT、SSE2、MXCSR 0x1f80 を使う条件付き計算</label>
    <label><input type="checkbox" checked={attackConfirmed} onChange={(event) => setAttackConfirmed(event.target.checked)} />
      {requiresCommittedHealth
        ? '通常プレイヤーの通常 Lunge が一次対象1体に受理され、新規付与した固定 Committed I 1件だけが命中値を書き換えることを確認した。チャージ、範囲・追加命中、迎撃・無効化、ガード、クリティカルは含めない'
        : '受理済みの通常 Lunge が一次対象1体に届き、範囲・追加命中、ガード、クリティカル、命中値の書き換えがないと確認した'}</label>
    {requiresSiphonCheck && <label>
      <input type="checkbox" checked={siphonDidNotProc} onChange={(event) => setSiphonDidNotProc(event.target.checked)} />
      固定 Soul Siphon I が発動しなかったことを確認した
    </label>}
    <label><input type="checkbox" checked={powerEffectConfirmed} onChange={(event) => setPowerEffectConfirmed(event.target.checked)} />
      Power 効果の基準1、既定の Custom 設定、単一チャネル・単一スタック・適格 modifier 1件を確認した</label>
    <div className="boots-native-timing-fields">
      <label>内部 ItemPower（16進8桁）<input value={power} onChange={(event) => setPower(event.target.value)} /></label>
    </div>
    {requiresCommittedHealth && <fieldset className="boots-native-timing-fields">
      <legend>Committed I が読む同じ一次対象の有効HP</legend>
      <label>対象の現在 Health（16進8桁）<input value={targetHealth} onChange={(event) => setTargetHealth(event.target.value)} /></label>
      <label>対象の MaxHealth（16進8桁）<input value={targetMaxHealth} onChange={(event) => setTargetMaxHealth(event.target.value)} /></label>
    </fieldset>}
    <fieldset className="boots-native-timing-fields">
      <legend>確認済みの有効属性（各 binary32、16進8桁）</legend>
      <div className="method-grid">
        {MELEE_PRIMARY_LUNGE_CAPTURES.map((name) => <label key={name}>{name}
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

export function MeleePrimaryLunge() {
  const [meleeId, setMeleeId] = useState<string>(MELEE_PRIMARY_LUNGE_GRANTS[0]?.id ?? '')
  const grant = MELEE_PRIMARY_LUNGE_GRANTS.find((item) => item.id === meleeId)
  if (!grant) return null

  return <section className="panel method-card boots-native-timing" aria-labelledby="melee-primary-lunge-heading">
    <h2 id="melee-primary-lunge-heading">近接武器の条件付き一次 Lunge damage</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {MELEE_PRIMARY_LUNGE_SCOPE.build}。内部 ItemPower は参照環境で照合した268種類のビット列に対応します。</p>
    <label>対象の近接武器<select value={meleeId} onChange={(event) => setMeleeId(event.target.value)}>
      {MELEE_PRIMARY_LUNGE_GRANTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <LungeInputs key={grant.id} meleeId={grant.id} />
    <p>出力は Health 適用前の符号付き計算値です。実際の HP 減少、ソウル獲得量、攻撃周期、DPS は未確認です。</p>
  </section>
}
