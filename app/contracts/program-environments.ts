import { z } from 'zod'

export const api = '/api/admin/v1/program-environments'
const revision = z.int().positive()
const stamp = z.iso.datetime({ offset: true })
const action = z.enum(['claim', 'prepare', 'decline', 'transfer', 'verify'])
const environment = z.strictObject({
  runtime: z.literal('python'),
  version: z.string().min(1),
  dependencies: z.array(z.string()).max(64),
})
const image = environment.extend({ image_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/) })
const result = z.strictObject({ check_id: z.uuid(), image, completed_at: stamp })
const status = z.strictObject({
  check_id: z.uuid(),
  revision,
  state: z.enum(['checking', 'cleaning', 'passed', 'failed']),
  image,
  reason: z.string().nullable(),
  submitted_at: stamp,
  completed_at: stamp.nullable(),
})
export const builds = z.array(
  z.strictObject({
    preparation_id: z.uuid(),
    environment,
    grant_digest: z.string().regex(/^[a-f0-9]{64}$/),
    expires_at: stamp,
    image,
    latest: status.nullable(),
  }),
)
export const checked = status.extend({ preparation_id: z.uuid(), operation_id: z.uuid() })
export const checking = z.strictObject({
  id: z.uuid(),
  operation: z.uuid(),
  revision,
  command: z.literal('check'),
})
export type Checking = z.infer<typeof checking>
export type Image = z.infer<typeof image>
const item = z.strictObject({
  request_id: z.uuid(),
  revision,
  submitted_at: stamp,
  state: z.enum([
    'pending',
    'reviewing',
    'preparing',
    'verification',
    'ready',
    'unavailable',
    'disabled',
    'stopped',
  ]),
  environment,
  public_reason: z.string().nullable(),
  mine: z.boolean(),
  preparation_id: z.uuid().nullable(),
  result: result.nullable(),
  actions: z.array(action),
})
export const page = z.strictObject({
  items: z.array(item),
  cursor: z.strictObject({ request_id: z.uuid(), submitted_at: stamp }).nullable(),
  baseline: environment,
})
export const reviewers = z.array(z.strictObject({ actor_id: z.uuid(), name: z.string() }))
export const pending = z.strictObject({
  id: z.uuid(),
  revision,
  command: action,
  operation: z.uuid(),
})
export const receipt = z.strictObject({
  request_id: z.uuid(),
  operation_id: z.uuid(),
  revision,
  action,
})
export type Item = z.infer<typeof item>
export type Pending = z.infer<typeof pending>
export type Action = z.infer<typeof action>
