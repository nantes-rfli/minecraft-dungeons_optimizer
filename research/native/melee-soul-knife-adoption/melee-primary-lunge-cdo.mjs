import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PackageObjectResolver } from '../../../src/research/ue4/objectResolver.ts'
import { parseUePackage } from '../../../src/research/ue4/packageReader.ts'

const [inputDir, ...packages] = process.argv.slice(2)
const results = packages.map((packagePath) => {
  const uasset = readFileSync(join(inputDir, packagePath + '.uasset'))
  const uexp = readFileSync(join(inputDir, packagePath + '.uexp'))
  const parsed = parseUePackage(uasset, uexp, { assetPath: packagePath, strict: true })
  const resolver = new PackageObjectResolver(parsed.imports, parsed.exports)
  const kind = (entry) => resolver.resolve(entry.classIndex).objectName
  assert.deepEqual(parsed.diagnostics, [])
  const classes = parsed.exports.filter((entry) => kind(entry) === 'BlueprintGeneratedClass')
  assert.equal(classes.length, 1)
  assert.equal(parsed.exports.some((entry) => kind(entry) === 'Function'), false)
  assert.equal(parsed.objects.length, 1)
  const [cdo] = parsed.objects
  const shortName = packagePath.split('/').at(-1)
  assert.equal(cdo.objectName, 'Default__' + shortName + '_C')
  assert.equal(cdo.propertyStream.termination, 'terminated')
  assert.deepEqual(cdo.propertyStream.unparsedByteRanges, [])
  const parent = resolver.resolve(classes[0].superIndex).objectName
  const properties = Object.fromEntries(cdo.properties.map((field) => [field.name, field]))
  const word = (field) => {
    const { start, end } = field.valueByteRange
    assert.equal(end - start, 4)
    return { bits: uexp.readUInt32LE(start).toString(16).padStart(8, '0'), range: [start, end] }
  }
  if (shortName === 'BP_SoulSiphon') {
    assert.equal(parent, 'SoulSiphon')
    assert.deepEqual(Object.keys(properties).sort(), ['BaseSoulSpawnAmount', 'TriggerChance'])
    return { parent, chance: word(properties.TriggerChance) }
  }
  if (shortName === 'BP_Committed') {
    assert.equal(parent, 'Committed')
    assert.deepEqual(Object.keys(properties), [])
    return { parent }
  }
  assert.equal(properties.ConfiguredAttackVariants.value.length, 1)
  const [row] = properties.ConfiguredAttackVariants.value
  const f = Object.fromEntries(row.map((field) => [field.name, field]))
  assert.equal(f.Name.value, 'Lunge')
  assert.equal(f.AttackVariantType.value, 'EMeleeAttackVariantType::TargetAndSplash')
  assert.equal(f.ContinuousDamageInterval.value, 0)
  assert.deepEqual(f.DamageType.value.map(({ name, value }) => [name, value]), [['TagName', 'None']])
  assert.equal(f.VariantActiveEffect.value.kind, 'null')
  assert.equal(f.VariantChangeEffect.value.kind, 'null')
  const id = properties.ItemIdName.value
  assert.equal(properties.ItemId.value.find((field) => field.name === 'SerializedId').value, id)
  return { parent, itemId: id, gearActor: properties.GearActor.value.objectName,
    animation: f.AttackSequence.value.objectName, name: f.Name.value, type: f.AttackVariantType.value,
    damage: word(f.Damage), splash: word(f.DamageSplashMultiplier), delay: word(f.DamageDelaySeconds) }
})
console.log(JSON.stringify(results))
