import { z } from 'zod'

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
export const inspection = z
  .object({
    summary: row,
    task_id: id,
    assignment_id: id,
    valid_until: timestamp,
    history: z.array(
      z
        .object({
          action: z.enum(['report', 'claim', 'handover', 'expired', 'revoked', 'conflict']),
          at: timestamp,
        })
        .strict(),
    ),
    task_revision: z.number().int(),
    step_index: z.number().int(),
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
