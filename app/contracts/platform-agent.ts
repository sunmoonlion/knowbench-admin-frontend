import { z } from 'zod'

const count = z.number().int().nonnegative()
const time = z.iso.datetime({ offset: true })
const version = z.string().min(1).max(64)
export const platformActivity = z
  .strictObject({
    definition: z.string().min(1).max(128).nullable(),
    version: version.nullable(),
    retained: z.array(version),
    compatible_from: z.array(version),
    checked_at: time,
    last_report: time.nullable(),
    polling: count,
    failing: count,
    other_versions: count,
    stale: count,
    connections: count.nullable(),
    live_leases: count,
    waiting: count,
    claimed: count,
    needs_check: count,
    oldest_seconds: count,
    claim_batch: count.positive(),
  })
  .refine(
    (row) =>
      (row.definition === null) === (row.version === null) &&
      (row.polling === 0) === (row.connections === null) &&
      (row.polling === 0 || !!(row.definition && row.last_report)),
  )

const backlog = z.strictObject({ pending: count, oldest_seconds: count, alert: z.boolean() })
export const cleanupActivity = z.strictObject({
  alert_after_seconds: count,
  queues: z.strictObject({
    metered_scripts: backlog,
    instruction_units: backlog,
  }),
})
