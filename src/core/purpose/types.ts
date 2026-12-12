import type { EvidenceRef } from '../../domain/formal/identityEvidence'

export type MetricResult<Detail extends object = Record<never, never>> =
  | ({ readonly state: 'known'; readonly value: number; readonly binary32Bits?: string; readonly proof: ProofRef } & Detail)
  | { readonly state: 'bounded'; readonly lower: number; readonly upper: number; readonly proof: ProofRef }
  | { readonly state: 'unknown' | 'unsupported'; readonly reasons: readonly string[] }

export interface ProofRef {
  readonly method: 'exact-integer' | 'native-binary32'
  readonly formula: string
  readonly consumerRevision: string
  readonly claimId: string
  readonly nativeContractSha256: string
}

export interface BoundInput {
  readonly id: string
  readonly terminal: string
  readonly unit: 'arrows' | 'shots' | 'predicate' | 'seconds' | 'binary32' | 'multiplier'
  readonly role: 'user-assumption' | 'authenticated-fact' | 'observation'
  readonly value: number | boolean | string | undefined
  readonly binary32Bits?: string
}

export interface PurposeScope {
  readonly gameVersion: string
  readonly build: string
  readonly platform: string
}

export interface ConditionRef<Candidate, Conditions> {
  readonly scope: PurposeScope | undefined
  readonly direction: 'maximize' | 'minimize'
  readonly candidate: Candidate
  readonly tactics: 'fixed'
  readonly window: string
  readonly inputs: Conditions
}

export interface PurposeEvaluation<Metric extends string, Terminal extends string, Candidate, Conditions, Detail extends object> {
  readonly metricId: Metric
  readonly terminalId: Terminal
  readonly unit: 'arrows' | 'seconds'
  readonly modelRevision: string
  readonly condition: ConditionRef<Candidate, Conditions>
  readonly dependencies: readonly BoundInput[]
  readonly assumptions: readonly string[]
  readonly claimEvidence: readonly EvidenceRef[]
  readonly gameplayVerification?: EvidenceRef
  readonly result: MetricResult<Detail>
}
