import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { ProgramEnvironments } from '@/components/admin/program-environments'
import { api, page } from '@/contracts/program-environments'
import { requestJson } from '@/lib/api/client'
import zh from '@/messages/zh-CN.json'

vi.mock('@/lib/api/client', () => ({
  requestJson: vi.fn(),
  ApiClientError: class extends Error {},
}))
const actor = crypto.randomUUID()
const baseline = { runtime: 'python', version: '3.13', dependencies: [] }
const row = {
  request_id: crypto.randomUUID(),
  revision: 2,
  state: 'reviewing',
  submitted_at: new Date().toISOString(),
  environment: { ...baseline, version: '3.13.0', dependencies: ['a==1'] },
  public_reason: null,
  mine: true,
  preparation_id: null,
  result: null,
  actions: ['prepare', 'decline', 'transfer'],
}
const initial = { items: [row], cursor: null, baseline }
const mock = vi.mocked(requestJson)
const t = zh.environments
const recovery = zh.reviewReceipt
function desk(role = 'environment') {
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={zh} timeZone="Asia/Shanghai">
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ProgramEnvironments roles={['knowbench.' + role]} actor={actor} csrf="test" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
}
afterEach(() => {
  sessionStorage.clear()
  vi.resetAllMocks()
})
it('blocks unrelated jobs and rejects unrequested private evidence', () => {
  desk('runtime')
  expect(mock).not.toHaveBeenCalled()
  expect(page.safeParse(initial).success).toBe(true)
  for (const k of ['owner_actor_id', 'content', 'source_id', 'program_contract', 'reviewer']) {
    expect(page.safeParse({ ...initial, items: [{ ...row, [k]: 'private' }] }).success).toBe(false)
  }
})
it('keeps only a reference for an ambiguous response and checks the exact receipt after reopening', async () => {
  const reason = 'This dependency is unavailable'
  let operation = ''
  let mismatch = true
  mock.mockImplementation(async (url, options) => {
    if (options?.method === 'POST') {
      const body = options.body as { operation_id: string }
      operation = body.operation_id
      throw new Error('response lost')
    }
    if (url.includes('/receipts/'))
      return {
        action: 'decline',
        request_id: row.request_id,
        operation_id: operation,
        revision: mismatch ? 4 : 3,
      }
    return initial
  })
  const first = desk()
  fireEvent.click(await screen.findByText(t.open))
  fireEvent.click(screen.getByText(t.decline))
  const submit = screen.getByRole('button', { name: '确认无法提供' })
  expect(submit).toBeDisabled()
  fireEvent.change(screen.getByLabelText(t.reason), { target: { value: reason } })
  fireEvent.click(submit)
  await screen.findByText(recovery.unknownReceipt)
  const key = 'bench.environment.receipt.' + actor + '.knowbench.environment'
  expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual({
    id: row.request_id,
    revision: 2,
    operation,
    command: 'decline',
  })
  first.unmount()
  const manager = desk('manager')
  await screen.findByText(t.open)
  expect(screen.queryByText(recovery.checkReceipt)).toBeNull()
  manager.unmount()
  desk()
  fireEvent.click(await screen.findByText(recovery.checkReceipt))
  await screen.findByText(recovery.unknownReceipt)
  expect(sessionStorage.getItem(key)).not.toBeNull()
  mismatch = false
  fireEvent.click(screen.getByText(recovery.checkReceipt))
  await waitFor(() => expect(sessionStorage.getItem(key)).toBeNull())
  expect(mock.mock.calls.filter(([, opt]) => opt?.method === 'POST')).toEqual([
    [
      api + '/' + row.request_id + '/review',
      {
        method: 'POST',
        csrfToken: 'test',
        body: {
          operation_id: operation,
          action: 'decline',
          revision: 2,
          public_reason: reason,
        },
      },
    ],
  ])
})
it('uses a separate transfer endpoint and discards a cancelled decision', async () => {
  const person = crypto.randomUUID()
  mock.mockImplementation(async (url, options) => {
    if (url.endsWith('/reviewers')) return [{ actor_id: person, name: 'Reviewer' }]
    if (options?.method === 'POST')
      return {
        action: 'transfer',
        operation_id: (options.body as { operation_id: string }).operation_id,
        request_id: row.request_id,
        revision: 3,
      }
    return { ...initial, items: [{ ...row, mine: false, actions: ['transfer'] }] }
  })
  desk('manager')
  expect(screen.queryByText(t.queues.closed)).toBeNull()
  fireEvent.click(await screen.findByText(t.open))
  expect(screen.queryByText(t.prepare)).toBeNull()
  fireEvent.click(screen.getByText(t.transfer))
  const field = await screen.findByLabelText(t.target)
  fireEvent.change(field, { target: { value: person } })
  fireEvent.click(screen.getByText(t.cancel))
  expect(mock.mock.calls.every(([, opts]) => !opts?.method)).toBe(true)
  fireEvent.click(screen.getByText(t.transfer))
  expect(screen.getByRole('button', { name: '确认改派' })).toBeDisabled()
  fireEvent.change(await screen.findByLabelText(t.target), { target: { value: person } })
  fireEvent.click(screen.getByRole('button', { name: '确认改派' }))
  await screen.findByText(/已记录/)
  expect(mock).toHaveBeenCalledWith(
    api + '/' + row.request_id + '/transfer',
    expect.objectContaining({
      method: 'POST',
      body: { operation_id: expect.any(String), action: 'transfer', target: person, revision: 2 },
    }),
  )
})

const image = { ...row.environment, image_digest: 'sha256:' + 'b'.repeat(64) }
const preparation_id = crypto.randomUUID()
const check_id = crypto.randomUUID()
it('limits operations to the grant and recovers a lost check receipt without dispatching twice', async () => {
  const grant_digest = 'a'.repeat(64)
  let operation_id = ''
  mock.mockImplementation(async (url, options) => {
    if (options?.method === 'POST') {
      operation_id = (options.body as { operation_id: string }).operation_id
      throw new Error('lost response')
    }
    const latest = {
      check_id,
      revision: 1,
      image,
      reason: null,
      state: 'checking',
      submitted_at: row.submitted_at,
      completed_at: null,
    }
    if (url.includes('/receipts/')) return { ...latest, operation_id, preparation_id }
    if (url !== api + '/checks') throw new Error('unexpected desk')
    return [
      {
        preparation_id,
        grant_digest,
        image,
        latest: operation_id ? latest : null,
        environment: row.environment,
        expires_at: new Date(Date.now() + 3600000).toISOString(),
      },
    ]
  })
  desk('operations')
  fireEvent.click(await screen.findByText(t.check))
  fireEvent.click(screen.getByText('确认启动自检'))
  fireEvent.click(await screen.findByText(recovery.checkReceipt))
  await screen.findByText(t.checkState.checking)
  expect(screen.queryByText(t.check)).toBeNull()
  expect(screen.queryByText(t.verify)).toBeNull()
  expect(mock.mock.calls.filter(([, opt]) => opt?.method === 'POST')).toEqual([
    [
      api + '/checks/' + preparation_id,
      {
        method: 'POST',
        csrfToken: 'test',
        body: { operation_id, action: 'check', grant_digest, revision: 1 },
      },
    ],
  ])
})
it('binds per-request acceptance to the displayed result', async () => {
  const result = { check_id, image, completed_at: row.submitted_at }
  mock.mockImplementation(async (_, options) =>
    options?.method === 'POST'
      ? {
          action: 'verify',
          revision: 3,
          request_id: row.request_id,
          operation_id: (options.body as { operation_id: string }).operation_id,
        }
      : {
          ...initial,
          items: [
            {
              ...row,
              preparation_id,
              result,
              state: 'verification',
              actions: ['verify', 'transfer'],
            },
          ],
        },
  )
  desk()
  fireEvent.click(await screen.findByText(t.open))
  expect(screen.getByText(image.image_digest)).toBeVisible()
  fireEvent.click(screen.getByText(t.verify))
  fireEvent.click(screen.getByText('确认核验通过'))
  await screen.findByText(/已记录/)
  expect(mock).toHaveBeenCalledWith(
    api + '/' + row.request_id + '/review',
    expect.objectContaining({
      method: 'POST',
      body: { operation_id: expect.any(String), action: 'verify', check_id, revision: 2 },
    }),
  )
})
