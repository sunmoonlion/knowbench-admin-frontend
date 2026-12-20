'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { canPerform } from '@/lib/staff-access'
import { requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import { api, page, pending, receipt, type Pending } from '@/contracts/program-environments'
import { useReviewReceipt } from './review-receipt'
import { EnvironmentDecision } from './environment-decision'
import { EnvironmentChecks, ImageDetails } from './environment-checks'

type Props = { actor: string; csrf: string; roles: readonly string[] }
const queues = ['pending', 'preparing', 'verification', 'closed'] as const
const input = 'bg-background min-h-11 w-full min-w-0 rounded-md border p-2 text-base'

export function ProgramEnvironments(props: Props) {
  if (canPerform(props.roles, 'environment_checks')) {
    return <EnvironmentChecks key={props.actor} actor={props.actor} csrf={props.csrf} />
  }
  if (!canPerform(props.roles, 'environment_desk')) return null
  return <Desk key={props.actor + '-' + props.roles[0]} {...props} />
}

function Desk({ actor, roles, csrf }: Props) {
  const t = useTranslations('environments')
  const status = useTranslations('reviewReceipt')
  const locale = useLocale()
  const role = roles[0]
  const manager = !canPerform(roles, 'environment_review')
  const scope = ['program-environments', actor, role]
  const cache = useQueryClient()
  const [queue, change] = useState<(typeof queues)[number]>('pending')
  const [filter, apply] = useState('')
  const [cursors, move] = useState<string[]>([])
  const [selection, select] = useState('')
  const [invalid, warn] = useState(false)
  const { submit, blocked, notice, denied, report } = useReviewReceipt<Pending>({
    storage: 'bench.environment.receipt.' + actor + '.' + role,
    csrf,
    schema: pending,
    lookup: (ref) => api + '/receipts/' + ref.operation,
    label: (cmd) => t(cmd),
    matches(ref, result) {
      const ack = receipt.parse(result)
      return (
        ack.operation_id === ref.operation &&
        ack.request_id === ref.id &&
        ack.action === ref.command &&
        ack.revision === ref.revision + 1
      )
    },
    refresh() {
      select('')
      void cache.invalidateQueries({ queryKey: scope })
    },
  })
  const params = new URLSearchParams(filter)
  params.set('queue', queue)
  const path = api + '?' + params + (cursors.at(-1) ?? '')
  const results = useQuery({
    queryKey: [...scope, path],
    queryFn: async ({ signal }) => page.parse(await requestJson(path, { signal })),
    enabled: !denied,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const data = results.isError || denied ? undefined : results.data
  const next = data?.cursor
  function reset() {
    select('')
    report('')
    move([])
  }
  return (
    <section
      className="my-6 min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]"
      aria-label={t('title')}
    >
      <h2 className="text-xl font-semibold">{t('title')}</h2>
      <p className="text-muted-foreground">{manager ? t('manager') : t('scope')}</p>
      {notice}
      {denied ? (
        <p role="alert">{status('denied')}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {queues
              .filter((q) => q !== 'closed' || !manager)
              .map((q) => (
                <Button
                  key={q}
                  aria-pressed={queue === q}
                  className="min-h-11"
                  variant={queue === q ? 'default' : 'outline'}
                  onClick={() => {
                    reset()
                    change(q)
                  }}
                >
                  {t(`queues.${q}`)}
                </Button>
              ))}
          </div>
          <form
            className="flex min-w-0 flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              const query = new URLSearchParams()
              const q = String(form.get('q')).trim()
              const since = String(form.get('since'))
              const until = String(form.get('until'))
              if (since && until && since >= until) {
                warn(true)
                return
              }
              if (q) query.set('q', q)
              if (since) query.set('since', new Date(since).toISOString())
              if (until) query.set('until', new Date(until).toISOString())
              warn(false)
              reset()
              apply(query.toString())
            }}
          >
            <label className="min-w-0 flex-[2_1_17rem]">
              {t('query')}
              <input className={input} name="q" type="search" maxLength={170} />
            </label>
            {(['since', 'until'] as const).map((key) => (
              <label key={key} className="min-w-0 flex-[1_1_15rem]">
                {t(key)}
                <input type="datetime-local" className={input} name={key} />
              </label>
            ))}
            <Button className="min-h-11" type="submit">
              {t('search')}
            </Button>
            <Button
              className="min-h-11"
              type="button"
              variant="outline"
              onClick={() => void results.refetch()}
              disabled={results.isFetching}
            >
              {t('refresh')}
            </Button>
          </form>
          {invalid && <p role="alert">{t('period')}</p>}
          {results.isFetching && <p role="status">{t('loading')}</p>}
          {results.isError && <p role="alert">{t('failed')}</p>}
          {data && (
            <>
              <p className="text-muted-foreground">
                {t('baseline', { version: data.baseline.version })}
              </p>
              {!data.items.length && <p>{t('empty')}</p>}
              {selection &&
                !data.items.some((i) => selection === i.request_id + '/' + i.revision) && (
                  <p role="alert">{status('conflict')}</p>
                )}
              {data.items.map((row) => {
                const key = row.request_id + '/' + row.revision
                const open = key === selection
                return (
                  <article key={key} className="min-w-0 space-y-3 rounded-lg border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">
                        {t('requested', { version: row.environment.version })}
                      </h3>
                      <span>
                        {t(`states.${row.state}`)}
                        {row.mine ? ' · ' + t('mine') : ''}
                      </span>
                    </div>
                    <p>{t('request', { id: row.request_id, revision: row.revision })}</p>
                    <p className="text-muted-foreground">
                      {t('submitted', { time: new Date(row.submitted_at).toLocaleString(locale) })}
                    </p>
                    <Button
                      variant="outline"
                      className="min-h-11"
                      aria-expanded={open}
                      onClick={() => select(open ? '' : key)}
                    >
                      {open ? t('close') : t('open')}
                    </Button>
                    {open && (
                      <>
                        <p>{t('dependencies')}</p>
                        {row.environment.dependencies.length ? (
                          <ul>
                            {row.environment.dependencies.map((d) => (
                              <li key={d}>
                                <code>{d}</code>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p>{t('none')}</p>
                        )}
                        {row.preparation_id && (
                          <p>{t('preparation', { id: row.preparation_id })}</p>
                        )}
                        {row.result && (
                          <div className="space-y-2 rounded-md border p-3">
                            <p>
                              {t('evidence', {
                                id: row.result.check_id,
                                time: new Date(row.result.completed_at).toLocaleString(locale),
                              })}
                            </p>
                            <ImageDetails image={row.result.image} />
                          </div>
                        )}
                        {row.public_reason && (
                          <p className="whitespace-pre-wrap">{row.public_reason}</p>
                        )}
                        <EnvironmentDecision
                          row={row}
                          scope={scope}
                          blocked={blocked || results.isFetching}
                          send={(command, fields) =>
                            submit(
                              {
                                id: row.request_id,
                                operation: randomUUID(),
                                revision: row.revision,
                                command,
                              },
                              api +
                                '/' +
                                row.request_id +
                                (command === 'transfer' ? '/transfer' : '/review'),
                              { ...fields, revision: row.revision },
                            )
                          }
                        />
                      </>
                    )}
                  </article>
                )
              })}
              <div className="flex flex-wrap gap-2">
                {cursors.length > 0 && (
                  <Button
                    className="min-h-11"
                    variant="outline"
                    onClick={() => {
                      select('')
                      move(cursors.slice(0, -1))
                    }}
                  >
                    {t('prev')}
                  </Button>
                )}
                {next && (
                  <Button
                    className="min-h-11"
                    variant="outline"
                    onClick={() => {
                      select('')
                      move([
                        ...cursors,
                        '&' +
                          new URLSearchParams({ after: next.request_id, stamp: next.submitted_at }),
                      ])
                    }}
                  >
                    {t('next')}
                  </Button>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
