import { describe, it, expect } from 'vitest'
import { damageCardInverseNative, damageCardNative, damageCoefficientNative, damageFromBits, damageHitNative, guardianSuperchargeNative } from '../src/domain/damageComposition'
const hit = { attack: 'ranged', base: 50, itemPowerMagnitude: 1, increase: 10, directCue: true, records: [], preModifiers: [] }
const u = { kind: 'unchanting', tier: 3, role: 3, gearMatches: true, targetResolved: true, targetIsMob: true, enchanted: true }
function known<T>(value: {status:'known';value:T}|{status:string;reason?:string}) { if(value.status !== 'known' || !('value' in value)) throw new Error('unavailable'); return value.value }
describe('Damage composition development regression', () => {
  it('uses the reviewed power/sharpness binary32 coefficients', () => {
    expect(damageFromBits(known(damageCoefficientNative({kind:'power',level:3,role:3})).multiplierBits)).toBeCloseTo(1.3310000896453857, 7)
    expect(damageFromBits(known(damageCoefficientNative({kind:'sharpness',level:6,role:3})).multiplierBits)).toBeCloseTo(1.7715612649917603, 7)
  })
  it('inverts the published neutral card across all matching binary32 magnitudes', () => {
    const result = known(damageCardInverseNative({weaponId:'bow',readings:[818,2045]}))
    expect(result.state).toBe('bounded')
    if (result.state !== 'bounded') throw new Error('missing interval')
    expect(result.count).toBe(5243)
    for(const itemPowerMagnitudeBits of [result.minBits,result.maxBits]) expect(damageCardNative({weaponId:'bow',itemPowerMagnitudeBits})).toEqual({status:'known',value:{readings:[818,2045]}})
    expect(damageCardInverseNative({weaponId:'bow',readings:[0,0]})).toEqual({status:'known',value:{state:'empty'}})
  })
  it('applies Unchanting before the additive increase and excludes role2', () => {
    const res = known(damageHitNative({...hit,preModifiers:[u]}))
    expect(damageFromBits(res.signedCustomBits)).toBe(-110)
    expect(damageFromBits(known(damageHitNative({...hit,preModifiers:[{...u,role:2}]})).signedCustomBits)).toBe(-60)
    expect(known(damageHitNative({...hit,directCue:false})).hudInteger).toBeUndefined()
  })
  it('keeps the fixed Guardian Tier separate from rarity and applies charged-only multiplier', () => {
    const input = {tier:1,role:3,charged:true,base:50,chargeMultiplier:2.5,aux:1}
    const res = known(guardianSuperchargeNative(input)); expect([res.fixedTier,res.rarity]).toEqual([1,2]); expect(damageFromBits(res.chargedBaseBits)).toBe(150)
    expect(damageFromBits(known(guardianSuperchargeNative({...input,charged:false})).chargedBaseBits)).toBe(50)
  })
  it('rejects missing, sparse and foreign fields', () => {
    expect(damageHitNative({...hit,increase:undefined})).toMatchObject({status:'unknown'})
    expect(damageHitNative({...hit,records:Array(1)})).toMatchObject({status:'unknown'})
    expect(damageHitNative({...hit,actualHpLoss:true})).toMatchObject({status:'unsupported'})
    expect(damageCardInverseNative({weaponId:'bow',readings:[818,undefined]})).toMatchObject({status:'unknown'})
  })
})
