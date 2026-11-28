import { readFileSync } from 'node:fs'
import { calculateConditionalArtifactTiming } from '../src/domain/artifactNativeTiming.ts'

const filename = process.argv[2]
if (!filename) {
  console.error('Usage: npm run calculate:artifact-native-timing -- <explicit-input.json>')
  process.exitCode = 2
} else {
  try {
    const result = calculateConditionalArtifactTiming(JSON.parse(readFileSync(filename, 'utf8')))
    console.log(JSON.stringify(result, null, 2))
    if (result.state !== 'reference' || [result.durationInput, result.customStatusDuration, result.cooldownCandidate]
      .every((stage) => stage.state !== 'known')) process.exitCode = 2
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 2
  }
}
