import { fireEvent, render, screen } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { ClaimHistory } from '@/components/admin/command-claims'
import { commandClaims, inspection } from '@/contracts/runtime-issues'
const item = {
  ordinal: 6,
  state: 'check',
  claimed_at: '2026-12-16T00:12:00Z',
  dispatch_started_at: '2026-12-16T00:12:01Z',
  closed_at: '2026-12-16T00:12:40Z',
  changed_generation: true,
}
const page = { acknowledgement: 'unknown', items: [item], before: 6 }
it('shows claim history separately from turn acknowledgements and checks the next page by ordinal', () => {
  const load = vi.fn()
  render(<ClaimHistory zh busy={false} claims={commandClaims.parse(page)} load={load} />)
  expect(screen.getByText(/领取次数不能用来计算模型调用或费用/)).toBeVisible()
  expect(screen.getByText(/尚未核到回合受理/)).toBeVisible()
  expect(screen.getByText(/租约代次已变化/)).toBeVisible()
  expect(screen.getByText(/#6 · 结果待核/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '更早的领取' }))
  fireEvent.click(screen.getByRole('button', { name: '查最新领取' }))
  expect(load.mock.calls).toEqual([[6], []])
})
it('rejects sensitive and misordered history', () => {
  for (const extra of [
    { runner: 'hidden' },
    { items: [{ ...item, sandbox: 'hidden' }] },
    { items: [item, item] },
    { before: 5 },
  ]) {
    expect(commandClaims.safeParse({ ...page, ...extra }).success).toBe(false)
  }
})

it('keeps the original unknown outcome distinct from the later verified reply', () => {
  const claims = commandClaims.parse({
    ...page,
    acknowledgement: 'received',
    items: [{ ...item, recovered_at: '2026-12-16T00:13:00Z' }],
  })
  render(<ClaimHistory zh busy={false} claims={claims} load={vi.fn()} />)
  expect(screen.getByText(/#6 · 派发结束时结果待核/)).toBeVisible()
  expect(screen.getByText(/从原会话核回回复/)).toBeVisible()
  expect(screen.getByText(/已核到回合受理/)).toBeVisible()
})

it('distinguishes no claim from an acknowledgement and rejects the removed field', () => {
  const empty = commandClaims.parse({ ...page, items: [], before: null })
  render(<ClaimHistory zh busy={false} claims={empty} load={vi.fn()} />)
  expect(screen.getByText('尚无领取记录。')).toBeVisible()
  expect(screen.getByText(/尚未核到回合受理/)).toBeVisible()
  expect(commandClaims.safeParse({ ...page, since_submission: false }).success).toBe(false)
})

it('accepts a device hold without revealing the computer or directory', () => {
  const state = inspection.shape.continuation
  const waiting = {
    checked_at: item.claimed_at,
    state: 'device_hold',
    definition: 'unknown',
    claims: { ...page, items: [], before: null },
  }
  expect(state.parse(waiting)).toEqual(waiting)
  for (const extra of [{ device_id: 'private' }, { directory: '/private' }, { restart: true }]) {
    expect(state.safeParse({ ...waiting, ...extra }).success).toBe(false)
  }
})
