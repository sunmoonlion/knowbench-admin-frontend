import { z } from 'zod'

import {
  approvalStatus,
  executionSummary,
  reportedProgram,
} from '@/components/issue-evidence/contract'

const id = z.string().uuid()
const timestamp = z.string().datetime({ offset: true })
const intervention = z.enum(['suspend', 'reopen', 'suspend_environment', 'reopen_environment'])
const count = z.number().int().nonnegative()
export const decisionRef = z.strictObject({
  id,
  operation: id,
  command: intervention,
  revision: count,
  call_id: id,
  version: z.number().int().positive(),
})
export const decisionReceipt = z.strictObject({
  issue_id: id,
  operation_id: id,
  action: intervention,
  revision: z.number().int().positive(),
  call_id: id,
  version: z.number().int().positive(),
  state: z.enum(['disabled', 'active']),
  changed_at: timestamp,
})
const preview = z.strictObject({
  action: intervention,
  revision: count,
  owner_disabled: z.boolean(),
  fingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
  versions: count,
  preview: z.string().regex(/^[a-f0-9]{64}$/),
  impact: z.strictObject({
    frozen: count,
    guaranteed: count,
    tasks: count,
    calls: count,
    unsettled: count,
    requests: count,
    unverified: z.boolean(),
  }),
})
export const category = z.enum(['progress', 'decision', 'receipt'])
const row = z
  .object({
    issue_id: id,
    revision: z.number().int().positive(),
    category,
    received_at: timestamp,
    due_at: timestamp.nullable(),
    queue: z.enum(['mine', 'available']),
  })
  .strict()
export const queue = z
  .object({
    items: z.array(row),
    cursor: z.object({ issue_id: id, due_at: timestamp.nullable() }).strict().nullable(),
  })
  .strict()
export const revisionSignal = z.object({ revision: z.number().int().positive() }).strict()
const fragment = z.record(z.string(), z.string())
const feedback = z
  .object({
    revision: z.number().int().positive(),
    action: z.enum(['ask', 'answer', 'withdraw', 'finding', 'close', 'decline', 'cancel']),
    at: timestamp,
    evidence_id: id.nullable(),
    message: z.string().nullable(),
    next_step: z.string().nullable(),
    piece: z.enum(['status', 'receipt']).nullable(),
    fragment: fragment.nullable(),
    unavailable: z.boolean(),
    restricted: z.boolean(),
  })
  .strict()
const ordinal = z.number().int().positive()
export const commandClaims = z
  .strictObject({
    acknowledgement: z.enum(['received', 'unknown', 'ambiguous']),
    items: z
      .array(
        z.strictObject({
          ordinal,
          claimed_at: timestamp,
          dispatch_started_at: timestamp.nullable(),
          closed_at: timestamp.nullable(),
          recovered_at: timestamp.nullish(),
          changed_generation: z.boolean().nullable(),
          state: z.enum(['claimed', 'dispatching', 'requeued', 'confirmed', 'cancelled', 'check']),
        }),
      )
      .max(5),
    before: ordinal.nullable(),
  })
  .refine(
    (p) =>
      (p.before === null || p.before === p.items.at(-1)?.ordinal) &&
      p.items.every((item, i) => !i || item.ordinal < p.items[i - 1].ordinal),
  )
export type CommandClaims = z.infer<typeof commandClaims>

export const inspection = z
  .object({
    summary: row,
    service: z
      .strictObject({
        kind: z.enum(['project', 'conversation', 'interaction', 'task']),
        key: id,
        can_decline: z.boolean(),
      })
      .optional(),
    task_id: id.nullable(),
    source_session: id.nullable(),
    turn_request_id: id.nullable(),
    facts: fragment,
    continuation: z
      .strictObject({
        checked_at: timestamp,
        claims: commandClaims.nullish(),
        state: z.enum([
          'unverified',
          'returned',
          'started',
          'cancelled',
          'stopping',
          'check',
          'queued',
          'claimed',
          'version_hold',
          'project_hold',
          'device_hold',
          'task_closed',
          'changed',
          'awaiting',
          'attempt',
          'paused',
          'pending',
        ]),
        definition: z.enum(['original', 'retained', 'compatible', 'unavailable', 'unknown']),
      })
      .nullish(),
    program_check: z
      .strictObject({
        checked_at: timestamp,
        receipt: reportedProgram,
        interventions: z.array(preview).max(2),
        access: z.enum([
          'eligible',
          'method',
          'disabled',
          'suspended',
          'environment_suspended',
          'withdrawn',
          'environment',
          'unverified',
        ]),
      })
      .optional(),
    approval_check: z
      .strictObject({ checked_at: timestamp, items: z.array(approvalStatus).min(1) })
      .optional(),
    execution: executionSummary.nullish(),
    explanations: z.array(z.string()),
    pending: id.nullable(),
    feedback: z.array(feedback),
    closed: z.boolean(),
    assignment_id: id,
    valid_until: timestamp,
    history: z
      .array(
        z
          .object({
            action: z.enum([
              'report',
              'claim',
              'handover',
              'expired',
              'revoked',
              'conflict',
              'ask',
              'answer',
              'withdraw',
              'finding',
              'close',
              'decline',
              'cancel',
            ]),
            revision: z.number().int().positive(),
            at: timestamp,
          })
          .strict(),
      )
      .min(1),
    task_revision: z.number().int().nullable(),
    step_number: z.number().int().nullable(),
    attempt_id: id.nullable(),
    observed_state: z.string(),
    observed_at: timestamp,
  })
  .strict()
  .refine((data) => {
    if (
      data.service &&
      (data.turn_request_id ||
        data.source_session ||
        (data.service.kind === 'task' ? data.service.key !== data.task_id : !!data.task_id))
    )
      return false
    if (data.program_check) {
      const original = data.execution?.program
      const receipt = data.program_check.receipt
      const { interventions, access } = data.program_check
      if (
        (data.service && interventions.length > 0) ||
        new Set(interventions.map((d) => !!d.fingerprint)).size !== interventions.length ||
        interventions.some((d) => {
          if (d.action === 'reopen_environment' || d.action === 'suspend_environment')
            return !d.fingerprint || (d.action === 'reopen_environment') !== (d.revision % 2 === 1)
          return (
            !!d.fingerprint ||
            d.versions !== 1 ||
            (access !== 'environment_suspended' &&
              (d.action === 'reopen') !== (access === 'suspended'))
          )
        }) ||
        data.closed ||
        !data.task_id ||
        !original ||
        original.call_id !== receipt.call_id ||
        original.version !== receipt.version ||
        original.origin !== receipt.origin ||
        (data.program_check.access === 'eligible' && receipt.origin !== 'direct') ||
        (data.program_check.access === 'method' && receipt.origin !== 'method') ||
        original.entry !== receipt.entry
      )
        return false
    }
    if (!data.approval_check) return true
    const original = data.execution?.approvals
    return (
      !data.closed &&
      !!data.task_id &&
      original?.length === data.approval_check.items.length &&
      original.every(
        (item, n) =>
          item.kind === data.approval_check?.items[n]?.kind &&
          item.requested_at === data.approval_check?.items[n]?.requested_at,
      )
    )
  })
export const peers = z.array(z.object({ actor_id: id, name: z.string() }).strict())
export const changed = z.object({ operation_id: id, revision: z.number().int() }).strict()
export type Item = z.infer<typeof row>
export type Page = z.infer<typeof queue>
export type Facts = z.infer<typeof inspection>
export type Peer = z.infer<typeof peers>[number]
