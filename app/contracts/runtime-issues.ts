import { z } from 'zod'

const approvalTime = z.string().datetime({ offset: true })
const approvalStatus = z.strictObject({
  kind: z.enum(['business', 'codex', 'unverified']),
  requested_at: approvalTime,
  decision: z.enum(['pending', 'approved', 'declined', 'expired', 'cancelled', 'unverified']),
  decided_at: approvalTime.nullable(),
  started_at: approvalTime.nullable(),
  sent_at: approvalTime.nullable(),
  result: z.enum([
    'unverified',
    'waiting',
    'unsent',
    'in_flight',
    'completed',
    'failed',
    'declined',
    'unknown',
  ]),
  received_at: approvalTime.nullable(),
  access: z.enum(['unverified', 'recorded', 'expired', 'changed', 'withdrawn', 'ended', 'paused']),
  withdrawn_at: approvalTime.nullable(),
})
export type ApprovalStatus = z.infer<typeof approvalStatus>

const executionSummary = z.strictObject({
  approvals: z.array(approvalStatus).min(1).optional(),
  file: z
    .strictObject({
      target: z.enum(['sandbox', 'attempt']),
      outcome: z.enum(['completed', 'failed', 'declined']),
      versions: z.enum(['created', 'deleted', 'changed', 'unverified']),
    })
    .optional(),
  selected: z
    .strictObject({
      number: z.number().int().positive(),
      opened_at: z.string().datetime({ offset: true }),
      member: z.enum(['original', 'separate']).nullable(),
      isolation: z.enum(['verified', 'unverified']).nullable(),
      comparison: z.enum(['different', 'same', 'unverified', 'model_changed']).nullable(),
      operation: z
        .enum([
          'awaiting_approval',
          'pending_dispatch',
          'not_dispatched',
          'dispatching',
          'succeeded',
          'failed',
          'declined',
          'cancelled',
          'expired',
          'unknown',
        ])
        .nullable(),
    })
    .nullish(),
  duty: z.enum([
    'program',
    'interactor',
    'planner',
    'executor',
    'reviewer',
    'synthesizer',
    'coordinator',
  ]),
  phase: z.enum(['blind', 'comparison', 'review', 'revision']).nullable(),
  definition_version: z
    .string()
    .max(24)
    .regex(/^[0-9]+(?:[.][0-9]+)*$/)
    .nullable(),
  role_version: z
    .string()
    .max(24)
    .regex(/^[0-9]+(?:[.][0-9]+)*$/)
    .nullable(),
  model: z.enum(['matched', 'different', 'conflict', 'unknown', 'not_required']),
  family: z.enum(['verified', 'unknown', 'not_required']),
  operations: z.enum(['reported', 'unknown']),
  debit: z.enum(['reported', 'unknown']),
})
export type ExecutionSummary = z.infer<typeof executionSummary>

const id = z.string().uuid()
const timestamp = z.string().datetime({ offset: true })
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
