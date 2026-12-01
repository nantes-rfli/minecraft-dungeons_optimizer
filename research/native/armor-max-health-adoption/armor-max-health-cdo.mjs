import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PackageObjectResolver } from '../../../src/research/ue4/objectResolver.ts'
import { parseUePackage } from '../../../src/research/ue4/packageReader.ts'

const [localRoot, ...specifications] = process.argv.slice(2)
const records = specifications.map((specification) => {
  const [packagePath, parent, scopeId, itemId, uassetSha, uexpSha] = specification.split('|')
  const sources = ['.uasset', '.uexp'].map((extension) => readFileSync(join(localRoot, packagePath + extension)))
  assert.deepEqual(sources.map((source) => createHash('sha256').update(source).digest('hex')), [uassetSha, uexpSha])
  const [uasset, uexp] = sources
  const parsed = parseUePackage(uasset, uexp, { assetPath: packagePath, strict: true })
  const resolver = new PackageObjectResolver(parsed.imports, parsed.exports)
  assert.equal(parsed.diagnostics.length, 0)
  const classes = parsed.exports.filter((entry) => resolver.resolve(entry.classIndex).objectName === 'BlueprintGeneratedClass')
  const generated = packagePath.split('/').at(-1) + '_C'
  const cdoName = 'Default__' + generated
  assert.equal(classes.length, 1)
  assert.equal(classes[0].objectName.value, generated)
  const root = resolver.resolve(classes[0].superIndex)
  assert.equal(root.kind, 'import')
  const outer = resolver.resolve(parsed.imports[root.index].outerIndex)
  assert.equal(outer.kind, 'import')
  assert.equal(outer.className, 'Package')
  const fullParent = outer.objectName + '.' + root.objectName
  assert.equal(fullParent, parent)
  assert.equal(parsed.exports.some((entry) => resolver.resolve(entry.classIndex).objectName === 'Function'), false)
  assert.equal(parsed.objects.length, 1)
  const [cdo] = parsed.objects
  assert.equal(cdo.objectName, cdoName)
  assert.equal(cdo.propertyStream.termination, 'terminated')
  assert.equal(cdo.propertyStream.unparsedByteRanges.length, 0)
  assert.equal(cdo.properties.find((field) => field.name === 'ItemIdName')?.value, itemId)
  const serializedId = cdo.properties.find((field) => field.name === 'ItemId')?.value
  assert.equal(Array.isArray(serializedId) && serializedId.find((field) => field.name === 'SerializedId')?.value, itemId)
  const modifierFields = cdo.properties.map(({ name }) => name)
  assert(!modifierFields.some((field) => /PowerEffect|ItemPower|MaxHealth|AttributeSet|AbilitySystem|HealthComponent/.test(field)))
  return { scopeId, packagePath, cdoName, parent: fullParent, itemId, fields: modifierFields, sourceSha256: [uassetSha, uexpSha] }
})
console.log(JSON.stringify(records))
