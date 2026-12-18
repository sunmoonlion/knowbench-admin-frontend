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
  expect(screen.queryByText(t.checkReceipt)).toBeNull()
  other.unmount()
  desk(role)
  fireEvent.click(await screen.findByRole('button', { name: t.checkReceipt }))
  await waitFor(() => expect(sessionStorage.getItem(storage)).toBeNull())
  expect(mock.mock.calls.some(([path]) => path === api + '/receipts/' + operation)).toBe(true)
  expect(mock.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true)
})
it('shows registration and public catalog separately without exposing personal tools', async () => {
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
        format: 'date',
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
  vi.mocked(requestJson).mockImplementation(async (path) =>
    path === api + '/registry'
      ? [service]
      : {
          items: [{ ...item, state: 'accepted', service_id: service.service_id, actions: [] }],
          cursor: null,
        },
  )
  desk('knowbench.operations')
  fireEvent.click(await screen.findByRole('button', { name: t.detail }))
  await screen.findByText(t.ready)
  expect(screen.getByText(t.localScope)).toBeVisible()
  expect(screen.getByText(/Delivery.exe/)).toBeVisible()
  expect(screen.queryByText(t.cloudBrowser)).toBeNull()
  expect(await screen.findByText(new RegExp(t.login))).toBeVisible()
  expect(screen.queryByRole('button', { name: t.accept })).toBeNull()
})
