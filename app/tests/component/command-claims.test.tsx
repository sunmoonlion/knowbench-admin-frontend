import { fireEvent, render, screen } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { ClaimHistory } from '@/components/admin/command-claims'
import { commandClaims } from '@/contracts/runtime-issues'
const item = {
  ordinal: 6,
  state: 'check',
  claimed_at: '2026-12-16T00:12:00Z',
  dispatch_started_at: '2026-12-16T00:12:01Z',
  closed_at: '2026-12-16T00:12:40Z',
  changed_generation: true,
}
const page = { since_submission: false, acknowledgement: 'unknown', items: [item], before: 6 }
it('shows claim history separately from turn acknowledgements and checks the next page by ordinal', () => {
  const load = vi.fn()
  render(<ClaimHistory zh busy={false} claims={commandClaims.parse(page)} load={load} />)
  expect(screen.getByText(/旧记录不完整/)).toBeVisible()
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
