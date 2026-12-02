import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PackageObjectResolver } from '../../../src/research/ue4/objectResolver.ts'
import { parseUePackage } from '../../../src/research/ue4/packageReader.ts'

const [packagePath, uassetPath, uexpPath] = process.argv.slice(2)
const uexp = readFileSync(uexpPath)
const parsed = parseUePackage(readFileSync(uassetPath), uexp, { assetPath: packagePath, strict: true })
const resolver = new PackageObjectResolver(parsed.imports, parsed.exports)
assert.deepEqual(parsed.diagnostics, [])
const generated = parsed.exports.filter((row) => resolver.resolve(row.classIndex).objectName === 'BlueprintGeneratedClass')
assert.deepEqual(generated.map(({ objectName }) => objectName.value), ['BP_ShadowSplinterInstance_C'])
const nativeParent = resolver.resolve(generated[0].superIndex)
assert.equal(nativeParent.kind, 'import')
const parentPackage = resolver.resolve(parsed.imports[nativeParent.index].outerIndex)
assert.equal(parentPackage.kind, 'import')
assert.equal(parentPackage.className, 'Package')
assert.equal(nativeParent.objectName, 'ShadowSplinterInstance')
assert.equal(parsed.exports.some((row) => resolver.resolve(row.classIndex).objectName === 'Function'), false)

assert.equal(parsed.objects.length, 1)
const [cdo] = parsed.objects
assert.equal(cdo.objectName, 'Default__BP_ShadowSplinterInstance_C')
assert.equal(cdo.className, generated[0].objectName.value)
assert.equal(cdo.exportIndex + 1, 2)
assert.equal(cdo.propertyStream.termination, 'terminated')
assert.deepEqual(cdo.propertyStream.unparsedByteRanges, [])
const names = cdo.properties.map(({ name }) => name)
assert.equal(cdo.properties.find((row) => row.name === 'ItemIdName')?.value, 'ShadowSplinter')
assert.equal(names.includes('PercentageDurationRemainingToCancel'), false)
const refund = cdo.properties.find((row) => row.name === 'PercentageOfTotalCooldownRefunded')
assert.equal(refund?.type, 'FloatProperty')
assert.deepEqual(refund.valueByteRange, { start: 159, end: 163 })
const effectiveRefundBits = uexp.readUInt32LE(refund.valueByteRange.start).toString(16).padStart(8, '0')
assert.equal(effectiveRefundBits, '3ecccccd')
console.log(JSON.stringify({
  packagePath,
  nativeParent: `${parentPackage.objectName}.${nativeParent.objectName}`,
  cdoName: cdo.objectName,
  exportPackageIndex: cdo.exportIndex + 1,
  cdoProperties: names,
  cdoPropertyStream: cdo.propertyStream,
  refund: { field: refund.name, rangeInUexp: refund.valueByteRange, effectiveRefundBits },
  threshold: { field: 'PercentageDurationRemainingToCancel', cookedOverride: false },
}))
