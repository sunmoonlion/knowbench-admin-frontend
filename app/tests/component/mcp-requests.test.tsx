import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { McpRequests } from '@/components/admin/mcp-requests'
import { api, page, registry } from '@/contracts/mcp-intake'
import { requestJson } from '@/lib/api/client'
import zh from '@/messages/zh-CN.json'

vi.mock('@/lib/api/client', () => ({
  requestJson: vi.fn(),
  ApiClientError: class extends Error {},
}))
const actor = crypto.randomUUID()
const item = {
  request_id: crypto.randomUUID(),
  name: 'Office',
  documentation: 'https://office.example/docs',
  revision: 1,
  submitted_at: new Date().toISOString(),
  state: 'submitted',
  public_reason: null,
  applicant: crypto.randomUUID(),
  reviewer: null,
  internal_note: null,
  service_id: null,
  actions: ['claim'],
}
const t = zh.mcpRequests
function desk(role: string) {
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={zh} timeZone="Asia/Shanghai">
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <McpRequests roles={[role]} actor={actor} csrf="test" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
}
afterEach(() => {
  sessionStorage.clear()
  vi.resetAllMocks()
})
it('rejects private account fields on the intake desk', () => {
  expect(page.safeParse({ items: [item], cursor: null }).success).toBe(true)
  for (const key of ['token', 'connection_id', 'account_label', 'private_tools']) {
    expect(page.safeParse({ items: [{ ...item, [key]: 'private' }], cursor: null }).success).toBe(
      false,
    )
  }
})
it('looks up a lost receipt only in the original job and does not repeat the decision', async () => {
  const role = 'knowbench.integration'
  const operation = crypto.randomUUID()
  const storage = 'bench.mcp.receipt.' + actor + '.' + role
  sessionStorage.setItem(
    storage,
    JSON.stringify({
      id: item.request_id,
      operation,
      revision: 1,
      command: 'claim',
      service: null,
      version: null,
    }),
  )
  const mock = vi.mocked(requestJson)
  mock.mockImplementation(async (path) =>
    String(path).includes('receipts/')
      ? { request_id: item.request_id, revision: 2, action: 'claim', operation_id: operation }
      : { items: [], cursor: null },
  )
  const other = desk('knowbench.manager')
  await screen.findByText(t.empty)
  expect(screen.queryByText(zh.reviewReceipt.checkReceipt)).toBeNull()
  other.unmount()
  desk(role)
  fireEvent.click(await screen.findByRole('button', { name: zh.reviewReceipt.checkReceipt }))
  await waitFor(() => expect(sessionStorage.getItem(storage)).toBeNull())
  expect(mock.mock.calls.some(([path]) => path === api + '/receipts/' + operation)).toBe(true)
  expect(mock.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true)
})
it.each(['date', 'cloud', 'paired', 'changed'])(
  'shows registration and public catalog separately without exposing personal tools (listing %s)',
  async (mode) => {
    const listing = mode === 'cloud'
    const service = {
      service_id: crypto.randomUUID(),
      revision: 1,
      provider: 'Lab',
      name: 'Mail',
      purpose: 'Read',
      environment: 'test',
      endpoint: 'https://mail.example/mcp',
      authentication: ['bearer'],
      lookup_operations: [
        {
          location: 'local_desktop',
          driver: 'cua-driver',
          version: '0.76.8',
          source: 'Delivery.exe',
          application_version: '1.2.3',
          heading: 'Delivery',
          submit_label: 'Check',
          input_label: 'Order',
          result_label: 'Received',
          sends: 'order',
          returns: 'date',
          format:
            mode === 'paired'
              ? {
                  kind: 'file_manifest',
                  version_label: '版本',
                  bytes_label: '大小',
                  sha256_label: '摘要',
                }
              : 'date',
          operation: 'check_delivery',
          revision: '3',
          policy_digest: 'b'.repeat(64),
        },
      ],
      audience: 'personal',
      basis: 'f'.repeat(64),
      status: 'ready',
      attempt: crypto.randomUUID(),
      fault: null,
      checked_at: item.submitted_at,
      public_status: 'login',
      public_count: null,
    }
    expect(registry.safeParse([{ ...service, private_count: 3 }]).success).toBe(false)
    const listed = {
      ...service,
      service_id: crypto.randomUUID(),
      authentication: ['none'],
      lookup_operations: [
        {
          location: 'cloud_browser',
          site: 'https://orders.example/form',
          driver: '@playwright/mcp',
          version: '0.0.88',
          browser: '149',
          input_label: '编号',
          result_label: '发货明细',
          sends: 'order',
          returns: 'file',
          format: {
            kind: 'file_manifest',
            path: '/export',
            version_label: '文件版本',
            bytes_label: '字节数',
            sha256_label: 'SHA-256',
          },
          result_path: '/result',
          operation: 'check_list',
          revision: '1',
          policy_digest: 'c'.repeat(64),
        },
      ],
    }
    expect(registry.safeParse([listed]).success).toBe(true)
    expect(
      registry.safeParse([
        {
          ...service,
          lookup_operations: [
            { ...service.lookup_operations[0], format: listed.lookup_operations[0].format },
          ],
        },
      ]).success,
    ).toBe(false)
    vi.mocked(requestJson).mockImplementation(async (path) =>
      path === api + '/registry'
        ? [
            mode === 'changed'
              ? {
                  ...service,
                  status: 'unknown',
                  fault: 'registration_changed',
                  attempt: null,
                  checked_at: null,
                  public_status: null,
                }
              : listing
                ? listed
                : service,
          ]
        : {
            items: [
              {
                ...item,
                state: 'accepted',
                service_id: listing ? listed.service_id : service.service_id,
                actions: [],
              },
            ],
            cursor: null,
          },
    )
    desk('knowbench.operations')
    fireEvent.click(await screen.findByRole('button', { name: t.detail }))
    if (mode === 'changed') {
      expect(await screen.findByText(t.registrationChanged)).toBeVisible()
      for (const name of [t.stop, t.check, t.retry, t.verify]) {
        expect(screen.queryByRole('button', { name })).toBeNull()
      }
      return
    }
    await screen.findByText(t.ready)
    if (listing) {
      expect(await screen.findByText(/核对同站 \/export/)).toBeVisible()
      expect(screen.queryByText(t.localScope)).toBeNull()
    } else {
      if (mode === 'paired') expect(screen.getByText(/在已放行的窗口按/)).toBeVisible()
      expect(screen.getByText(t.localScope)).toBeVisible()
      expect(screen.getByText(/Delivery.exe/)).toBeVisible()
      expect(screen.queryByText(t.cloudBrowser)).toBeNull()
    }
    expect(await screen.findByText(new RegExp(t.login))).toBeVisible()
    expect(screen.queryByRole('button', { name: t.accept })).toBeNull()
  },
)

it('corrects one published operation without an intake decision or account fields', async () => {
  const c = zh.publicLabels,
    service_id = crypto.randomUUID(),
    basis = 'b'.repeat(64),
    proof = 'c'.repeat(64)
  const service = {
    service_id,
    revision: 1,
    name: 'Office',
    provider: 'Lab',
    purpose: 'Mail',
    endpoint: 'https://example.test',
    environment: 'test',
    authentication: ['none'],
    lookup_operations: [],
    audience: 'personal',
    basis,
    status: 'ready',
    attempt: crypto.randomUUID(),
    fault: null,
    checked_at: item.submitted_at,
    public_status: 'complete',
    public_count: 1,
  }
  let label: unknown = { audience: 'public', revision: 0, source: 'native', wording: null }
  const mock = vi.mocked(requestJson)
  mock.mockImplementation(async (path, options) => {
    if (path === api + '/registry') return [service]
    if (path === api + '/registry/' + service_id + '/operations/labels') {
      label = {
        audience: 'public',
        revision: 1,
        source: 'reviewer',
        wording: { title: '查邮件', purpose: '', category: '' },
      }
      return label
    }
    if (String(path).includes('/operations?'))
      return {
        service_id,
        revision: 1,
        listing: { status: 'complete', count: 1, digest: basis, checked_at: item.submitted_at },
        offset: 0,
        total: 1,
        items: [
          {
            name: 'read_mail',
            description: 'Read messages',
            inputSchema: {},
            descriptor_digest: proof,
            label,
            reviewed: { effect: 'read' },
          },
        ],
      }
    if (options?.method === 'POST') throw Error('Unexpected write')
    return { items: [], cursor: null }
  })
  desk('knowbench.integration')
  fireEvent.click(await screen.findByText(c.heading))
  fireEvent.change(screen.getByRole('combobox', { name: new RegExp(c.service) }), {
    target: { value: service_id },
  })
  fireEvent.click(await screen.findByText(c.edit))
  fireEvent.change(screen.getByLabelText(c.title), { target: { value: '查邮件' } })
  fireEvent.click(screen.getByText(c.save))
  expect(await screen.findByText(/查邮件 · 平台已纠正/)).toBeVisible()
  const posts = mock.mock.calls.filter(([, options]) => options?.method === 'POST')
  expect(posts).toHaveLength(1)
  expect(posts[0][1]?.body).toEqual({
    operation_id: expect.any(String),
    revision: 1,
    basis,
    name: 'read_mail',
    descriptor_digest: proof,
    label_revision: 0,
    wording: { title: '查邮件', category: '', purpose: '' },
  })
})
