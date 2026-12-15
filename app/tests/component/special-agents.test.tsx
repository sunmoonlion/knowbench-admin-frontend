import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { SpecialAgents } from '@/components/admin/special-agents'
import { specialDetail, specialDirectory, type SpecialChange } from '@/contracts/special-agents'

const assignment_id = crypto.randomUUID()
const assigned = {
  assignment_id,
  app: 'knowbench',
  business_id: crypto.randomUUID(),
  business_name: 'Test',
  responsible: crypto.randomUUID(),
  valid_until: '2032-12-15T08:00:00Z',
}
const row = {
  agent_id: crypto.randomUUID(),
  assignment_id,
  name: 'Shared name',
  revision: 1,
  state: 'draft',
  execution: 'not_open',
  saved_at: '2026-12-15T08:00:00Z',
}
const directory = { assignments: [assigned], items: [row], next: null }
const profile = {
  name: row.name,
  duty: '',
  matters: '',
  prohibited: '',
  delivery: '',
  budget_reference: '',
}
const detail = {
  ...row,
  action: 'create',
  profile,
  actions: ['edit', 'copy'],
  entry_points: [],
  missing: ['duty'],
  plan_check: 'unverified',
  budget_check: 'unverified',
}
afterEach(() => vi.unstubAllGlobals())
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
async function edit() {
  const denied = vi.fn()
  render(
    <NextIntlClientProvider locale="en" messages={{}}>
      <SpecialAgents csrf="test" denied={denied} />
    </NextIntlClientProvider>,
  )
  fireEvent.click(await screen.findByRole('button', { name: /Shared name/ }))
  fireEvent.change(await screen.findByLabelText('Responsibilities'), {
    target: { value: 'My edit' },
  })
  click('Save draft')
  return denied
}
it('checks a lost response before allowing only the exact same save', async () => {
  const posts: SpecialChange[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const body = JSON.parse(String(init.body))
      posts.push(body)
      if (posts.length === 1) throw new Error('disconnected')
      return Response.json({
        operation_id: body.operation_id,
        action: 'edit',
        saved: { agent_id: row.agent_id, revision: 2 },
        current: { ...detail, profile: body.profile, revision: 2, action: 'edit' },
      })
    }
    if (path.includes('/receipts/')) return Response.json({}, { status: 404 })
    return Response.json(path.includes('?assignment=') ? detail : directory)
  })
  await edit()
  expect(await screen.findByRole('alert')).toHaveTextContent('Save unconfirmed')
  expect(screen.getByLabelText('Responsibilities')).toBeDisabled()
  expect(screen.queryByText('Retry same request')).toBeNull()
  click('Check receipt')
  fireEvent.click(await screen.findByText('Retry same request'))
  expect(await screen.findByText('Request saved as v2')).toBeVisible()
  expect(posts).toEqual([posts[0], posts[0]])
})
it('shows a conflict without replacing input and requires another explicit save after comparison', async () => {
  let changed = false
  const revisions: number[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'POST') {
      revisions.push(JSON.parse(String(init.body)).expected_revision)
      if (changed) return Response.json({}, { status: 403 })
      changed = true
      return Response.json({ code: 'special_revision_conflict' }, { status: 409 })
    }
    return Response.json(
      !path.includes('?assignment=')
        ? directory
        : changed
          ? { ...detail, revision: 2, profile: { ...profile, duty: 'Other edit' } }
          : detail,
    )
  })
  const denied = await edit()
  expect(await screen.findByText('Current Other edit')).toBeVisible()
  click('Keep input against current version')
  expect(screen.getByLabelText('Responsibilities')).toHaveValue('My edit')
  expect(revisions).toEqual([1])
  click('Save draft')
  await vi.waitFor(() => expect(denied).toHaveBeenCalledOnce())
  expect(revisions).toEqual([1, 2])
})
it('rejects unassigned rows, credentials and executable profiles', () => {
  expect(specialDirectory.safeParse({ ...directory, assignments: [] }).success).toBe(false)
  for (const extra of [
    { credential: 'secret' },
    { execution: 'enabled' },
    { entry_points: ['chat'] },
    { profile: { ...profile, prompt: 'private' } },
  ]) {
    expect(specialDetail.safeParse({ ...detail, ...extra }).success).toBe(false)
  }
})
