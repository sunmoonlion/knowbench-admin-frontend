import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { NextIntlClientProvider } from 'next-intl'
import { ProgramDecision } from '@/components/admin/program-decision'
import { requestJson } from '@/lib/api/client'
import zh from '@/messages/zh-CN.json'
vi.mock('@/lib/api/client', () => ({
  requestJson: vi.fn(),
  ApiClientError: class extends Error {},
}))
import { ApprovalTimeline } from '@/components/issue-evidence/approval-timeline'
import { ProgramRecheck } from '@/components/admin/program-recheck'
import { inspection } from '@/contracts/runtime-issues'
const at = '2026-12-16T08:12:12Z'
const id = crypto.randomUUID()
const item = {
  kind: 'business',
  requested_at: at,
  decision: 'pending',
  decided_at: null,
  started_at: null,
  sent_at: null,
  result: 'waiting',
  received_at: null,
  access: 'unverified',
  withdrawn_at: null,
}
const result = {
  ...item,
  decision: 'approved',
  decided_at: at,
  result: 'unknown',
  started_at: at,
  access: 'withdrawn',
  withdrawn_at: at,
}
const data = {
  summary: {
    issue_id: id,
    revision: 2,
    category: 'decision',
    received_at: at,
    due_at: null,
    queue: 'mine',
  },
  task_id: id,
  source_session: null,
  turn_request_id: null,
  facts: {},
  explanations: [],
  pending: null,
  feedback: [],
  closed: false,
  assignment_id: id,
  valid_until: at,
  history: [{ action: 'report', revision: 1, at }],
  task_revision: 2,
  step_number: 1,
  attempt_id: id,
  observed_state: 'WAITING',
  observed_at: at,
  execution: {
    approvals: [item],
    duty: 'executor',
    phase: null,
    definition_version: '1',
    role_version: '1',
    model: 'unknown',
    family: 'unknown',
    operations: 'reported',
    debit: 'unknown',
  },
  approval_check: { checked_at: at, items: [result] },
}
it('原报告和刷新范围逐项一致，拒绝新增请求、换审批来源、泄漏字段和无分享核查', () => {
  const view = inspection.parse(data)
  expect(view.execution?.approvals?.[0].decision).toBe('pending')
  render(<ApprovalTimeline zh items={view.approval_check!.items} />)
  expect(screen.getByText(/业务审批/)).toBeVisible()
  expect(screen.getByText(/已撤回/)).toBeVisible()
  expect(screen.getByText('结果待核')).toBeVisible()
  expect(screen.queryByRole('button')).toBeNull()
  for (const items of [
    [result, result],
    [{ ...result, kind: 'codex' }],
    [{ ...result, requested_at: '2026-12-15T07:00:00Z' }],
    [{ ...result, token: 'private' }],
  ]) {
    expect(
      inspection.safeParse({ ...data, approval_check: { checked_at: at, items } }).success,
    ).toBe(false)
  }
  for (const patch of [{ closed: true }, { task_id: null }, { execution: null }])
    expect(inspection.safeParse({ ...data, ...patch }).success).toBe(false)
})

it('核验原调用、版本和入口，不能冒认已执行或更换回执', () => {
  const program = {
    call_id: crypto.randomUUID(),
    version: 2,
    origin: 'direct',
    entry: 'function',
    result: 'unverified',
    python: null,
  }
  const receipt = {
    ...program,
    result: 'succeeded',
    python: '3.13.1',
    usage: { container: 'ended', seconds: '4', stop_requested: false },
  }
  const current = { checked_at: at, receipt, access: 'withdrawn', interventions: [] }
  const issue = { ...data, execution: { ...data.execution, program }, program_check: current }
  const view = inspection.parse(issue)
  const { rerender } = render(<ProgramRecheck zh check={view.program_check} />)
  expect(screen.getByText(/本版已撤下/)).toBeVisible()
  expect(screen.getByText(/v2 · 本人直调 · 函数/)).toBeVisible()
  expect(
    inspection.safeParse({ ...issue, program_check: { ...current, access: 'method' } }).success,
  ).toBe(false)
  expect(screen.getByText(/v2 · Python 3.13.1/)).toBeVisible()
  expect(screen.getByText('4 秒')).toBeVisible()
  expect(screen.getByText('已确认退出')).toBeVisible()
  expect(screen.queryByRole('button')).toBeNull()
  for (const patch of [
    { version: 3 },
    { entry: 'script_file' },
    { call_id: crypto.randomUUID() },
    { origin: 'method' },
    { python: null },
    { content: 'secret' },
  ])
    expect(
      inspection.safeParse({
        ...issue,
        program_check: { ...current, receipt: { ...receipt, ...patch } },
      }).success,
    ).toBe(false)
  for (const patch of [{ closed: true }, { task_id: null }, { execution: data.execution }])
    expect(inspection.safeParse({ ...issue, ...patch }).success).toBe(false)
  rerender(<ProgramRecheck zh check={undefined} />)
  expect(screen.getByText(/当前无法核实原程序/)).toBeVisible()
  expect(screen.queryByText(receipt.call_id)).toBeNull()
})

it('紧急禁用单独授权。取消不写入，断线后只读核对同一问题和调用', async () => {
  const receipt = {
    call_id: crypto.randomUUID(),
    version: 2,
    origin: 'direct',
    entry: 'script_file',
    python: '3.13.14',
    result: 'succeeded',
  }
  const intervention = {
    action: 'suspend',
    revision: 1,
    owner_disabled: true,
    versions: 1,
    fingerprint: null,
    preview: 'a'.repeat(64),
    impact: {
      frozen: 1,
      guaranteed: 0,
      tasks: 0,
      calls: 0,
      requests: 0,
      unsettled: 1,
      unverified: false,
    },
  }
  const check = { receipt, access: 'disabled', checked_at: at }
  const issue = { ...data, execution: { ...data.execution, program: receipt } }
  const refresh = vi.fn()
  const show = (...interventions: unknown[]) =>
    render(
      <NextIntlClientProvider locale="zh-CN" timeZone="Asia/Shanghai" messages={zh}>
        <ProgramDecision
          zh
          csrf="test"
          disabled={false}
          refresh={refresh}
          data={inspection.parse({ ...issue, program_check: { ...check, interventions } })}
        />
      </NextIntlClientProvider>,
    )
  const mock = vi.mocked(requestJson)
  const plain = show()
  expect(screen.queryByRole('textbox')).toBeNull()
  plain.unmount()
  expect(
    inspection.safeParse({ ...issue, program_check: { ...check, intervention } }).success,
  ).toBe(false)
  const environment = {
    ...intervention,
    action: 'suspend_environment',
    fingerprint: 'd'.repeat(64),
    revision: 0,
    versions: 12,
    preview: 'e'.repeat(64),
  }
  for (const invalid of [
    [environment, environment],
    [{ ...environment, fingerprint: null }],
    [{ ...intervention, versions: 2 }],
  ]) {
    expect(
      inspection.safeParse({ ...issue, program_check: { ...check, interventions: invalid } })
        .success,
    ).toBe(false)
  }
  const both = show(intervention, environment)
  expect(screen.getByText(/共 12 个程序版本/)).toBeVisible()
  expect(screen.getByText(environment.fingerprint)).toBeVisible()
  expect(screen.getAllByRole('textbox')).toHaveLength(2)
  both.unmount()
  const first = show(intervention)
  const reason = '等待检查回执'
  const edit = screen.getByRole('textbox')
  await waitFor(() => expect(edit).toBeEnabled())
  fireEvent.change(edit, { target: { value: reason } })
  fireEvent.click(screen.getByText('核对处置'))
  fireEvent.click(screen.getByText('取消'))
  expect(mock).not.toHaveBeenCalled()
  mock.mockRejectedValueOnce(new Error('lost'))
  fireEvent.click(screen.getByText('核对处置'))
  fireEvent.click(screen.getByText('确认紧急禁用 v2'))
  await screen.findByText(zh.reviewReceipt.unknownReceipt)
  expect(mock).toHaveBeenCalledTimes(1)
  const body = mock.mock.calls[0][1]?.body as { operation_id: string }
  expect(body).toMatchObject({
    call_id: receipt.call_id,
    assignment_id: id,
    reason,
    issue_revision: 2,
    action: 'suspend',
    version: 2,
    revision: 1,
    preview: intervention.preview,
  })
  const key = 'bench.program.issue.' + id
  expect(sessionStorage.getItem(key)).not.toContain(reason)
  first.unmount()
  show()
  const saved = {
    operation_id: body.operation_id,
    issue_id: id,
    version: 2,
    action: 'suspend',
    revision: 2,
    state: 'disabled',
    changed_at: at,
    call_id: receipt.call_id,
  }
  mock
    .mockResolvedValueOnce({ ...saved, call_id: crypto.randomUUID() })
    .mockResolvedValueOnce(saved)
  fireEvent.click(await screen.findByText(zh.reviewReceipt.checkReceipt))
  await screen.findByText(zh.reviewReceipt.unknownReceipt)
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText(zh.reviewReceipt.checkReceipt))
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
  expect(sessionStorage.getItem(key)).toBeNull()
  expect(mock.mock.calls.filter(([, o]) => o?.method === 'POST')).toHaveLength(1)
})

it('binds a service referral to its original and admits no private payload', () => {
  const service = { kind: 'task', key: id, can_decline: false }
  expect(inspection.safeParse({ ...data, service }).success).toBe(true)
  for (const patch of [
    { key: crypto.randomUUID() },
    { kind: 'project' },
    { private: 'private note' },
  ]) {
    expect(inspection.safeParse({ ...data, service: { ...service, ...patch } }).success).toBe(false)
  }
})
