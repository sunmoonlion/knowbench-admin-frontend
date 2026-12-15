import { fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { PlatformAgent } from '@/components/admin/platform-agent'
import en from '@/messages/en.json'

vi.mock('@/i18n/navigation', () => ({
  Link: (props: React.ComponentProps<'a'>) => <a {...props} />,
}))

afterEach(() => vi.unstubAllGlobals())

const scopes = { assignments: [], items: [], next: null }
const registered = {
  definition: 'knowbench.default',
  version: '1',
  retained: [],
  compatible_from: [],
  checked_at: '2026-12-16T01:45:00Z',
  last_report: null,
  polling: 0,
  failing: 0,
  other_versions: 0,
  stale: 0,
  connections: null,
  live_leases: 0,
  waiting: 7,
  claimed: 0,
  needs_check: 3,
  oldest_seconds: 20,
  claim_batch: 20,
}
const cleanup = {
  alert_after_seconds: 300,
  queues: {
    metered_scripts: { pending: 2, oldest_seconds: 306, alert: true },
    instruction_units: { pending: 0, oldest_seconds: 0, alert: false },
  },
}
function show() {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <PlatformAgent csrf="test" />
    </NextIntlClientProvider>,
  )
}
const refresh = (name: RegExp) =>
  fireEvent.click(
    within(screen.getByRole('region', { name })).getByRole('button', { name: 'Refresh' }),
  )

it('keeps an absent poll distinct from no connected sandboxes and refreshes one group only', async () => {
  let reads = 0
  const fetcher = vi.fn(async (path: string) => {
    if (path.endsWith('/special-agents')) return Response.json(scopes)
    if (path.endsWith('/cleanup')) return Response.json(cleanup)
    if (++reads === 1) return Response.json(registered)
    if (reads === 2) return Response.json({}, { status: 503 })
    return Response.json({
      ...registered,
      polling: 1,
      connections: 0,
      last_report: registered.checked_at,
    })
  })
  vi.stubGlobal('fetch', fetcher)
  show()
  expect(await screen.findByText('knowbench.default')).toBeVisible()
  expect(screen.getByText(/No recent successful poll/)).toBeVisible()
  expect(screen.getAllByText('No verified report')).toHaveLength(2)
  expect(screen.getByText('Overdue')).toBeVisible()
  refresh(/Default definition/)
  expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable/)
  expect(screen.queryByText('knowbench.default')).toBeNull()
  expect(screen.getByText('Overdue')).toBeVisible()
  refresh(/Default definition/)
  expect(await screen.findByText('knowbench.default')).toBeVisible()
  expect(screen.queryByText(/No recent successful poll/)).toBeNull()
  expect(screen.queryByText('No verified report')).toBeNull()
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/cleanup'))).toHaveLength(1)
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/special-agents'))).toHaveLength(1)
  expect(fetcher).toHaveBeenCalledTimes(5)
})

it('hides both readings after loss of the runtime role', async () => {
  let authorized = true
  vi.stubGlobal('fetch', async (path: string) =>
    authorized
      ? Response.json(
          path.endsWith('/special-agents')
            ? scopes
            : path.endsWith('/cleanup')
              ? cleanup
              : registered,
        )
      : Response.json({}, { status: 403 }),
  )
  show()
  expect(await screen.findByText('Overdue')).toBeVisible()
  expect(await screen.findByText('knowbench.default')).toBeVisible()
  authorized = false
  refresh(/Metering/)
  expect(await screen.findByRole('alert')).toHaveTextContent(/Access changed/)
  expect(screen.queryByText('Overdue')).toBeNull()
  expect(screen.queryByText('knowbench.default')).toBeNull()
})

it('rejects private extra fields and incompatible measurements', async () => {
  let additional = true
  vi.stubGlobal('fetch', async (path: string) =>
    Response.json(
      path.endsWith('/special-agents')
        ? scopes
        : path.endsWith('/cleanup')
          ? cleanup
          : additional
            ? { ...registered, session: 'private' }
            : { ...registered, polling: 1 },
    ),
  )
  show()
  expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable/)
  additional = false
  refresh(/Default definition/)
  expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable/)
  expect(screen.queryByText('knowbench.default')).toBeNull()
  expect(screen.getByText('Overdue')).toBeVisible()
})
