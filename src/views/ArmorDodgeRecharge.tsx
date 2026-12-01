import { useState } from 'react'
import {
  ARMOR_DODGE_RECHARGE_GRANTS, ARMOR_DODGE_RECHARGE_SCOPE, calculateArmorDodgeRecharge,
} from '../core/armorDodgeRecharge'
import { decimalTimingInput, displayTimingOutput } from './nativeTimingPresentation'

function DodgeRechargeInputs({ armorId }: { readonly armorId: string }) {
  const [modifierConfirmed, setModifierConfirmed] = useState(false)
  const [writeConfirmed, setWriteConfirmed] = useState(false)
  const [base, setBase] = useState('')
  const result = calculateArmorDodgeRecharge({
    ...ARMOR_DODGE_RECHARGE_SCOPE,
    armorId,
    baseSeconds: decimalTimingInput(base),
    soleId19ModifierConfirmed: modifierConfirmed || undefined,
    rechargeWriteConfirmed: writeConfirmed || undefined,
  })

  return <>
    <label><input type="checkbox" checked={modifierConfirmed} onChange={(event) => setModifierConfirmed(event.target.checked)} />
      権限側の所有者に有効な修飾は、単一チャネル・1スタックの適格な ID 19 だけと確認した</label>
    <label><input type="checkbox" checked={writeConfirmed} onChange={(event) => setWriteConfirmed(event.target.checked)} />
      同じ所有者の既定リチャージで有効属性の取得に成功し、基準時間の更新が許可されていることを確認した</label>
    <div className="boots-native-timing-fields">
      <label>ID 19 適用前の基準回避秒数（秒）<input inputMode="decimal" value={base}
        onChange={(event) => setBase(event.target.value)} /></label>
      <p>リチャージの基準時間（秒） <output aria-label="リチャージの基準時間（秒）">{displayTimingOutput(result)}</output></p>
    </div>
    <p>基準回避秒数は、属性の基準値を更新する処理がある場合は更新後の値を入力してください。
      出力は後段の時間補正に入る前の書き込み値です。実際に再回避できる時刻や使用頻度は未確認です。</p>
  </>
}

export function ArmorDodgeRecharge() {
  const [armorId, setArmorId] = useState<string>(ARMOR_DODGE_RECHARGE_GRANTS[0]?.id ?? '')
  if (!ARMOR_DODGE_RECHARGE_GRANTS.some((grant) => grant.id === armorId)) return null

  return <section className="panel method-card boots-native-timing" aria-labelledby="armor-dodge-recharge-heading">
    <h2 id="armor-dodge-recharge-heading">防具の回避リチャージ基準時間</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {ARMOR_DODGE_RECHARGE_SCOPE.build}。</p>
    <label>対象の防具<select value={armorId} onChange={(event) => setArmorId(event.target.value)}>
      {ARMOR_DODGE_RECHARGE_GRANTS.map((grant) => <option key={grant.id} value={grant.id}>{grant.name}</option>)}
    </select></label>
    <DodgeRechargeInputs key={armorId} armorId={armorId} />
  </section>
}
