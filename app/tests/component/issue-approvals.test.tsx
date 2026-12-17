import { render, screen } from '@testing-library/react'
import { it, expect } from 'vitest'
import { ApprovalTimeline } from '@/components/admin/approval-timeline'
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
