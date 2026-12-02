import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PackageObjectResolver } from '../../../src/research/ue4/objectResolver.ts'
import { parseUePackage } from '../../../src/research/ue4/packageReader.ts'

const [packagePath, uassetPath, uexpPath] = process.argv.slice(2)
const uexp = readFileSync(uexpPath)
const parsed = parseUePackage(readFileSync(uassetPath), uexp, { assetPath: packagePath, strict: true })
const resolver = new PackageObjectResolver(parsed.imports, parsed.exports)
assert.deepEqual(parsed.diagnostics, [])
const classes = parsed.exports.filter((row) => resolver.resolve(row.classIndex).objectName === 'BlueprintGeneratedClass')
assert.deepEqual(classes.map(({ objectName }) => objectName.value), ['BP_GongOfWeakeningInstance_C'])
const [generated] = classes
const parent = resolver.resolve(generated.superIndex)
assert.equal(parent.kind, 'import')
assert.equal(parent.objectName, 'GongOfWeakeningInstance')
const parentPackage = resolver.resolve(parsed.imports[parent.index].outerIndex)
assert.equal(parentPackage.objectName, '/Script/Dungeons')
assert.equal(parentPackage.className, 'Package')
assert.equal(parsed.exports.some((row) => resolver.resolve(row.classIndex).objectName === 'Function'), false)

assert.equal(parsed.objects.length, 1)
const [cdo] = parsed.objects
assert.equal(cdo.objectName, 'Default__BP_GongOfWeakeningInstance_C')
assert.equal(cdo.className, generated.objectName.value)
assert.equal(cdo.exportIndex + 1, 2)
const template = resolver.resolve(parsed.exports[cdo.exportIndex].templateIndex)
assert.equal(template.objectName, 'Default__GongOfWeakeningInstance')
assert.equal(cdo.propertyStream.termination, 'terminated')
assert.deepEqual(cdo.propertyStream.unparsedByteRanges, [])
assert.equal(cdo.properties.find((row) => row.name === 'ItemIdName')?.value, 'GongOfWeakening')
const range = cdo.properties.find((row) => row.name === 'WeakenRange')
assert.equal(range?.type, 'IntProperty')
assert.deepEqual(range.valueByteRange, { start: 159, end: 163 })
const effective = uexp.readInt32LE(range.valueByteRange.start)
assert.equal(effective, 500)
assert.equal(effective, range.value)
console.log(JSON.stringify({
  packagePath,
  nativeParent: `${parentPackage.objectName}.${parent.objectName}`,
  template: template.objectName,
  cdoName: cdo.objectName,
  exportPackageIndex: cdo.exportIndex + 1,
  cdoProperties: cdo.properties.map(({ name }) => name),
  cdoPropertyStream: cdo.propertyStream,
  range: { field: range.name, type: range.type, rangeInUexp: range.valueByteRange, effective },
}))
