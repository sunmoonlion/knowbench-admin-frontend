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
const manifestLabel = z
  .string()
  .min(1)
  .max(120)
  .refine((s) => s === s.trim())
const manifestLabels = z.strictObject({
  kind: z.literal('file_manifest'),
  version_label: manifestLabel,
  bytes_label: manifestLabel,
  sha256_label: manifestLabel,
})
const lookup = z.strictObject({
  input_label: z.string(),
  result_label: z.string(),
  sends: z.string(),
  returns: z.string(),
  format: z.enum(['date', 'decimal']),
  version: z.string(),
  operation: z.string(),
  revision: z.string(),
  policy_digest: z.string().regex(/^[a-f0-9]{64}$/),
})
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
    lookup_operations: z.array(
      z.discriminatedUnion('location', [
        lookup.extend({
          location: z.literal('cloud_browser'),
          format: z.union([
            lookup.shape.format,
            manifestLabels.extend({
              path: z
                .string()
                .max(512)
                .regex(/^\/[a-zA-Z0-9_/-]*$/)
                .refine((p) => !p.includes('//')),
            }),
          ]),
          driver: z.literal('@playwright/mcp'),
          site: z.string().startsWith('https://'),
          result_path: z.string().startsWith('/'),
          browser: z.string(),
        }),
        lookup.extend({
          location: z.enum(['local_browser', 'local_desktop']),
          format: z.union([lookup.shape.format, manifestLabels]),
          driver: z.literal('cua-driver'),
          source: z.string(),
          application_version: z.string().nullable(),
          heading: z.string(),
          submit_label: z.string(),
        }),
      ]),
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

export const publicLabel = z.strictObject({
  audience: z.literal('public'),
  source: z.enum(['native', 'reviewer', 'model']),
  revision: z.int().nonnegative(),
  wording: z
    .strictObject({
      title: z.string().min(1).max(100),
      purpose: z.string().max(280),
      category: z.string().max(80),
    })
    .nullable(),
})
const publicEntry = z.strictObject({
  name: z.string(),
  description: z.string(),
  descriptor_digest: z.string().regex(/^[a-f0-9]{64}$/),
  inputSchema: z.record(z.string(), z.unknown()),
  outputSchema: z.record(z.string(), z.unknown()).nullish(),
  label: publicLabel,
  reviewed: z.object({ effect: z.enum(['read', 'write', 'send']) }).nullable(),
})
export const publicOperations = z.strictObject({
  service_id: z.uuid(),
  revision,
  listing: z.strictObject({
    status: z.literal('complete'),
    checked_at: stamp,
    count: z.int().nonnegative(),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  total: z.int().nonnegative(),
  offset: z.int().nonnegative(),
  items: z.array(publicEntry).max(10),
})
export type PublicOperation = z.infer<typeof publicEntry>
