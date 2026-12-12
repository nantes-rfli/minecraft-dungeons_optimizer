import { afterEach, describe, expect, it, vi } from 'vitest'
import adoption from '../research/runtime/purpose-evaluation-adoption.json'
import product from '../research/runtime/purpose-evaluation-bundles.json'

const adoptionPath = '../research/runtime/purpose-evaluation-adoption.json'
const bundlePath = '../research/runtime/purpose-evaluation-bundles.json'

async function audit() {
  vi.resetModules()
  const { requirePurposeEvaluationPromotions } = await import('../scripts/purpose-evaluation-promotion')
  return requirePurposeEvaluationPromotions()
}

afterEach(() => {
  vi.doUnmock(adoptionPath)
  vi.doUnmock(bundlePath)
  vi.resetModules()
})

describe('purpose promotion audit', () => {
  it('validates the five published claim-specific grants', async () => {
    await expect(audit()).resolves.toBe(5)
  })

  it('refuses grants without their own accepted decision', async () => {
    vi.doMock(adoptionPath, () => ({ default: { ...adoption, decisions: adoption.decisions.slice(1) } }))
    await expect(audit()).rejects.toThrow('Accepted purpose decisions and grants differ')
  })

  it('refuses grants without the atomic bundle', async () => {
    vi.doMock(bundlePath, () => ({ default: { ...product, bundles: [] } }))
    await expect(audit()).rejects.toThrow('Purpose grants require an atomic bundle')
  })

  it('requires a separate Boots bundle when the arrow bundle is present', async () => {
    vi.doMock(bundlePath, () => ({
      default: { ...product, bundles: product.bundles.filter((bundle) => bundle.metricId !== 'boots-nominal-timing') },
    }))
    await expect(audit()).rejects.toThrow('Purpose grants require an atomic bundle')
  })

  it('requires Product to pin the underlying Boots evaluator', async () => {
    vi.doMock(bundlePath, () => ({
      default: {
        ...product,
        bundles: product.bundles.map((bundle) => bundle.metricId === 'boots-nominal-timing' ? {
          ...bundle,
          regression: {
            ...bundle.regression,
            testedArtifacts: bundle.regression.testedArtifacts.filter((pin) => pin.path !== 'src/domain/bootsNativeTiming.ts'),
          },
        } : bundle),
      },
    }))
    await expect(audit()).rejects.toThrow('Product regression did not pin the Native evaluator')
  })

  it('refuses artifact drift', async () => {
    vi.doMock(bundlePath, () => ({
      default: {
        ...product,
        bundles: product.bundles.map((bundle) => ({
          ...bundle,
          artifacts: { ...bundle.artifacts, runtime: { ...bundle.artifacts.runtime, sha256: '0'.repeat(64) } },
        })),
      },
    }))
    await expect(audit()).rejects.toThrow('artifact drift')
  })

  it('requires an independent Product author', async () => {
    const implementer = adoption.decisions[0]?.implementer
    expect(implementer).toBeTruthy()
    vi.doMock(bundlePath, () => ({
      default: {
        ...product,
        bundles: product.bundles.map((bundle) => ({ ...bundle, regression: { ...bundle.regression, author: implementer } })),
      },
    }))
    await expect(audit()).rejects.toThrow('Product regression authorship is not independent')
  })
})
