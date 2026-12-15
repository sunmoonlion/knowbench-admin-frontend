import { z } from 'zod'

const id = z.uuid()
const when = z.iso.datetime({ offset: true })
const revision = z.number().int().positive()
const action = z.enum(['create', 'edit', 'copy'])
const assignment = z.strictObject({
  assignment_id: id,
  app: z.string().min(1),
  business_id: id,
  business_name: z.string().min(1),
  responsible: id,
  valid_until: when,
})
const profile = z.strictObject({
  name: z.string().min(1).max(80),
  duty: z.string().max(500),
  matters: z.string().max(500),
  prohibited: z.string().max(500),
  delivery: z.string().max(200),
  budget_reference: z.string().max(120),
})
const ref = z.strictObject({ agent_id: id, revision })
const item = ref.extend({
  assignment_id: id,
  name: z.string().min(1).max(80),
  saved_at: when,
  state: z.literal('draft'),
  execution: z.literal('not_open'),
})
export const specialDetail = item
  .extend({
    profile,
    action,
    missing: z.array(profile.keyof()),
    entry_points: z.tuple([]),
    actions: z.tuple([z.literal('edit'), z.literal('copy')]),
    plan_check: z.literal('unverified'),
    budget_check: z.literal('unverified'),
  })
  .refine((row) => row.profile.name === row.name)
export const specialDirectory = z
  .strictObject({
    assignments: z.array(assignment),
    items: z.array(item),
    next: z.strictObject({ at: when, after: id }).nullable(),
  })
  .refine((page) =>
    page.items.every((row) => page.assignments.some((a) => a.assignment_id === row.assignment_id)),
  )
export const specialReceipt = z
  .strictObject({
    operation_id: id,
    action,
    saved: ref,
    current: specialDetail,
  })
  .refine(
    (row) =>
      row.saved.agent_id === row.current.agent_id && row.current.revision >= row.saved.revision,
  )

export type SpecialProfile = z.infer<typeof profile>
export type SpecialDetail = z.infer<typeof specialDetail>
export type SpecialDirectory = z.infer<typeof specialDirectory>
export type SpecialChange = {
  assignment_id: string
  operation_id: string
  action: z.infer<typeof action>
  agent_id?: string
  expected_revision: number
  profile?: SpecialProfile
}
