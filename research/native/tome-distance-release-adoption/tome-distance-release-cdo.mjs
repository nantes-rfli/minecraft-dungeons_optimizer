import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PackageObjectResolver } from '../../../src/research/ue4/objectResolver.ts'
import { parseUePackage } from '../../../src/research/ue4/packageReader.ts'

const [packagePath, headerLength] = process.argv.slice(2)
const bytes = readFileSync(0)
const split = Number(headerLength)
const parsed = parseUePackage(bytes.subarray(0, split), bytes.subarray(split), { assetPath: packagePath, strict: true })
const resolver = new PackageObjectResolver(parsed.imports, parsed.exports)
assert.deepEqual(parsed.diagnostics, [])
const classes = parsed.exports.filter((row) => resolver.resolve(row.classIndex).objectName === 'BlueprintGeneratedClass')
assert.deepEqual(classes.map(({ objectName }) => objectName.value), ['BP_EnchantersTomeInstance_C'])
const [generated] = classes
const parent = resolver.resolve(generated.superIndex)
assert.equal(parent.kind, 'import')
assert.equal(parent.objectName, 'EnchantersTome')
const parentPackage = resolver.resolve(parsed.imports[parent.index].outerIndex)
assert.equal(parentPackage.objectName, '/Script/Dungeons')
assert.equal(parentPackage.className, 'Package')
const functionExports = parsed.exports.filter((row) => resolver.resolve(row.classIndex).objectName === 'Function')
assert.deepEqual(functionExports, [])

assert.equal(parsed.objects.length, 1)
const [cdo] = parsed.objects
assert.equal(cdo.objectName, 'Default__BP_EnchantersTomeInstance_C')
assert.equal(cdo.className, generated.objectName.value)
assert.equal(cdo.exportIndex + 1, 2)
const template = resolver.resolve(parsed.exports[cdo.exportIndex].templateIndex)
assert.equal(template.objectName, 'Default__EnchantersTome')
assert.equal(cdo.propertyStream.termination, 'terminated')
assert.deepEqual(cdo.propertyStream.unparsedByteRanges, [])
const properties = cdo.properties.map(({ name }) => name)
assert.deepEqual(properties, ['TomeActorClass', 'InventoryDropSound', 'ItemIdName', 'ActivationAnimation', 'ItemId', 'RootComponent'])
assert.equal(cdo.properties.find(({ name }) => name === 'ItemIdName')?.value, 'EnchantersTome')
console.log(JSON.stringify({
  packagePath,
  nativeParent: `${parentPackage.objectName}.${parent.objectName}`,
  template: template.objectName,
  cdoName: cdo.objectName,
  exportPackageIndex: cdo.exportIndex + 1,
  properties,
  propertyStream: cdo.propertyStream,
  functionExportCount: functionExports.length,
  inheritedFields: ['TargetRange', 'TargetBreakRange'],
}))
