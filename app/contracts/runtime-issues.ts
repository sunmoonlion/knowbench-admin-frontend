import { z } from 'zod'

const executionSummary = z.strictObject({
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
    action: z.enum(['ask', 'answer', 'withdraw', 'finding', 'close']),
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
export const inspection = z
  .object({
    summary: row,
    task_id: id.nullable(),
    source_session: id.nullable(),
    turn_request_id: id.nullable(),
    facts: fragment,
    continuation: z
      .strictObject({
        checked_at: timestamp,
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
            ]),
            revision: z.number().int().positive(),
            at: timestamp,
          })
          .strict(),
      )
      .min(1),
    task_revision: z.number().int().nullable(),
    step_index: z.number().int().nullable(),
    attempt_id: id.nullable(),
    observed_state: z.string(),
    observed_at: timestamp,
  })
  .strict()
export const peers = z.array(z.object({ actor_id: id, name: z.string() }).strict())
export const changed = z.object({ operation_id: id, revision: z.number().int() }).strict()
export type Item = z.infer<typeof row>
export type Page = z.infer<typeof queue>
export type Facts = z.infer<typeof inspection>
export type Peer = z.infer<typeof peers>[number]
