import { z } from 'zod'
export const api = '/api/admin/v1/mcp-requests'
const revision = z.int().positive()
const stamp = z.iso.datetime({ offset: true })
export const action = z.enum(['claim', 'transfer', 'accept', 'decline', 'link'])
const deploy = z.enum(['check', 'stop', 'verify', 'retry'])
export type Command = z.infer<typeof action> | z.infer<typeof deploy>
const item = z.strictObject({
  request_id: z.uuid(),
  name: z.string(),
  documentation: z.string(),
  revision,
  submitted_at: stamp,
  state: z.enum(['submitted', 'reviewing', 'accepted', 'declined']),
  public_reason: z.string().nullable(),
  reviewer: z.uuid().nullable(),
  applicant: z.uuid(),
  internal_note: z.string().nullable(),
  service_id: z.uuid().nullable(),
  actions: z.array(action),
})
export type Item = z.infer<typeof item>
export const page = z.strictObject({
  items: z.array(item),
  cursor: z.strictObject({ request_id: z.uuid(), submitted_at: stamp }).nullable(),
})
export const reviewers = z.array(z.strictObject({ actor_id: z.uuid(), name: z.string() }))
export const registry = z.array(
  z.strictObject({
    service_id: z.uuid(),
    revision,
    provider: z.string(),
    name: z.string(),
    purpose: z.string(),
    endpoint: z.string(),
    environment: z.string(),
    authentication: z.array(z.string()),
    browser_operations: z.array(
      z.strictObject({
        location: z.literal('cloud_browser'),
        site: z.string().startsWith('https://'),
        result_path: z.string().startsWith('/'),
        input_label: z.string(),
        result_label: z.string(),
        sends: z.string(),
        returns: z.string(),
        format: z.enum(['date', 'decimal']),
        driver: z.literal('@playwright/mcp'),
        version: z.string(),
        browser: z.string(),
        operation: z.string(),
        revision: z.string(),
        policy_digest: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    ),
    audience: z.enum(['personal', 'restricted']),
    basis: z.string().regex(/^[a-f0-9]{64}$/),
    status: z.enum(['pending', 'checking', 'ready', 'failed', 'unknown', 'stopped']),
    attempt: z.uuid().nullable(),
    fault: z.string().nullable(),
    checked_at: stamp.nullable(),
    public_status: z
      .enum(['fetching', 'complete', 'login', 'incomplete', 'unknown', 'stale'])
      .nullable(),
    public_count: z.int().nonnegative().nullable(),
  }),
)
export type Service = z.infer<typeof registry>[number]
export const receipt = z.strictObject({
  request_id: z.uuid(),
  revision,
  operation_id: z.uuid(),
  action,
})
export const deployment = z.strictObject({
  service_id: z.uuid(),
  revision,
  operation_id: z.uuid(),
  action: deploy,
  attempt: z.uuid(),
})
export const pending = z.strictObject({
  id: z.uuid(),
  revision,
  command: z.union([action, deploy]),
  operation: z.uuid(),
  service: z.uuid().nullable(),
  version: revision.nullable(),
})
export type Pending = z.infer<typeof pending>
export const isDeployment = (cmd: Command) => deploy.safeParse(cmd).success
