import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PackageObjectResolver } from '../../../src/research/ue4/objectResolver.ts'
import { parseUePackage } from '../../../src/research/ue4/packageReader.ts'

const [localRoot, ...specifications] = process.argv.slice(2)
const records = specifications.map((specification) => {
  const [packagePath, parent, id, uassetSha, uexpSha] = specification.split('|')
  const paths = ['.uasset', '.uexp'].map((extension) => packagePath + extension)
  const sources = paths.map((path) => readFileSync(join(localRoot, path)))
  assert.deepEqual(sources.map((source) => createHash('sha256').update(source).digest('hex')), [uassetSha, uexpSha])
  const [uasset, uexp] = sources
  const parsed = parseUePackage(uasset, uexp, { assetPath: packagePath, strict: true })
  const resolver = new PackageObjectResolver(parsed.imports, parsed.exports)
  assert.equal(parsed.diagnostics.length, 0)
  const classes = parsed.exports.filter((entry) => resolver.resolve(entry.classIndex).objectName === 'BlueprintGeneratedClass')
  const cdoName = `Default__${packagePath.split('/').at(-1)}_C`
  assert.equal(classes.length, 1)
  assert.equal(resolver.resolve(classes[0].superIndex).objectName, parent)
  assert.equal(parsed.exports.some((entry) => resolver.resolve(entry.classIndex).objectName === 'Function'), false)
  assert.equal(parsed.objects.length, 1)
  const [cdo] = parsed.objects
  assert.equal(cdo.objectName, cdoName)
  assert.equal(cdo.propertyStream.termination, 'terminated')
  assert.equal(cdo.propertyStream.unparsedByteRanges.length, 0)
  const itemIdName = cdo.properties.find((field) => field.name === 'ItemIdName')?.value
  const itemId = cdo.properties.find((field) => field.name === 'ItemId')?.value
  const serializedId = Array.isArray(itemId) ? itemId.find((field) => field.name === 'SerializedId')?.value : undefined
  assert.equal(itemIdName, id || undefined)
  assert.equal(serializedId, id || undefined)
  assert.deepEqual(cdo.properties.map((field) => field.name).filter((name) => /Dodge|Cooldown|Recharge|Magnitud|ArmorProperties/.test(name)), [])
  return { packagePath, cdoName, parent, id: id || null, fields: cdo.properties.map(({ name, type }) => ({ name, type })), sourceSha256: [uassetSha, uexpSha] }
})
console.log(JSON.stringify(records))
