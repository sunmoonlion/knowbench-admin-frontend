'use client'

import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslations, useLocale } from 'next-intl'
import { PublicLabels } from './public-labels'
import { Button } from '@/components/ui/button'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import {
  api,
  page,
  registry,
  reviewers,
  receipt,
  deployment,
  isDeployment,
  pending,
  type Command,
  type Pending,
  type Service,
  type Item,
} from '@/contracts/mcp-intake'

const input = 'min-h-11 min-w-0 rounded-md border bg-background p-2 text-base'
const card = 'min-w-0 space-y-3 rounded-lg border p-4 text-sm [overflow-wrap:anywhere]'
const jobs = {
  'knowbench.integration': ['mine', 'unclaimed', 'decided'],
  'knowbench.manager': ['assigned'],
  'knowbench.operations': ['approved'],
} as const
type Job = keyof typeof jobs
type Queue = (typeof jobs)[Job][number]
type Props = { roles: readonly string[]; actor: string; csrf: string }

export function McpRequests({ roles, actor, csrf }: Props) {
  const role = roles[0]
  if (roles.length !== 1 || !Object.hasOwn(jobs, role)) return null
  return <Desk key={actor + '-' + role} role={role as Job} actor={actor} csrf={csrf} />
}

function Desk({ role, actor, csrf }: { role: Job; actor: string; csrf: string }) {
  const t = useTranslations('mcpRequests')
  const locale = useLocale()
  const cache = useQueryClient()
  const storage = 'bench.mcp.receipt.' + actor + '.' + role
  const [queue, setQueue] = useState<Queue>(jobs[role][0])
  const [query, setQuery] = useState('')
  const [phrase, edit] = useState('')
  const [cursors, move] = useState<string[]>([])
  const [chosen, choose] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const sending = useRef(false)
  const [unresolved, hold] = useState<Pending | null>(null)
  const [feedback, report] = useState('')
  const [access, lost] = useState(false)
  const base = ['mcp-requests', actor, role]
  const params = new URLSearchParams(cursors.at(-1) ?? '')
  params.set('queue', queue === 'approved' ? 'accepted' : queue)
  if (query) params.set('q', query)
  const path = api + '?' + params
  const results = useQuery({
    queryKey: [...base, path],
    queryFn: async ({ signal }) => page.parse(await requestJson(path, { signal })),
    gcTime: 0,
    enabled: !access,
    refetchOnWindowFocus: 'always',
  })
  const registryAllowed = role !== 'knowbench.manager'
  const catalog = useQuery({
    queryKey: [...base, 'registry'],
    queryFn: async ({ signal }) => registry.parse(await requestJson(api + '/registry', { signal })),
    gcTime: 0,
    enabled: !access && registryAllowed && (!!chosen || role === 'knowbench.integration'),
    refetchOnWindowFocus: 'always',
  })
  const refresh = () => cache.invalidateQueries({ queryKey: base })
  const finish = () => {
    sessionStorage.removeItem(storage)
    hold(null)
  }
  useEffect(() => {
    try {
      const reference = sessionStorage.getItem(storage)
      if (reference) hold(pending.parse(JSON.parse(reference)))
      setBusy(false)
    } catch {
      report(t('storage'))
    }
  }, [storage, t])
  const recover = async (ref: Pending) => {
    const endpoint = isDeployment(ref.command) ? '/deployment-receipts/' : '/receipts/'
    const response = await requestJson(api + endpoint + ref.operation)
    confirm(ref, response)
  }
  const confirm = (ref: Pending, response: unknown) => {
    const ack = isDeployment(ref.command) ? deployment.parse(response) : receipt.parse(response)
    if (
      ack.operation_id !== ref.operation ||
      ack.action !== ref.command ||
      ('request_id' in ack
        ? ack.request_id !== ref.id || ack.revision !== ref.revision + 1
        : ack.service_id !== ref.service || ack.revision !== ref.version)
    )
      throw new Error('receipt mismatch')
    finish()
    report(t('recorded', { action: t(ref.command), id: ref.id }))
    choose(null)
    void refresh()
  }
  async function send(
    row: Item,
    command: Command,
    fields: Record<string, unknown>,
    service?: Service,
  ) {
    if (unresolved || busy || sending.current) return
    sending.current = true
    setBusy(true)
    const ref = {
      id: row.request_id,
      revision: row.revision,
      command,
      operation: randomUUID(),
      service: service?.service_id ?? null,
      version: service?.revision ?? null,
    }
    const deploy = isDeployment(command)
    try {
      try {
        sessionStorage.setItem(storage, JSON.stringify(ref))
      } catch {
        report(t('storage'))
        return
      }
      hold(ref)
      report('')
      const result = await requestJson(api + '/' + ref.id + (deploy ? '/deployments' : '/review'), {
        method: 'POST',
        csrfToken: csrf,
        body: {
          operation_id: ref.operation,
          action: command,
          ...(deploy ? { request_revision: row.revision } : { revision: row.revision }),
          ...fields,
        },
      })
      confirm(ref, result)
    } catch (e) {
      if (e instanceof ApiClientError && [400, 401, 403, 404, 409, 422].includes(e.status)) {
        finish()
        if (e.status === 401 || e.status === 403) lost(true)
        report(
          t(
            e.status === 409 || e.status === 404
              ? 'conflict'
              : e.status === 422
                ? 'invalid'
                : 'denied',
          ),
        )
        choose(null)
        await refresh()
      } else report(t('unknownReceipt'))
    } finally {
      setBusy(false)
      sending.current = false
    }
  }
  const accountError = results.isError || catalog.isError
  const active =
    access || accountError ? undefined : results.data?.items.find((r) => r.request_id === chosen)
  const after = results.data?.cursor
  const reset = () => {
    choose(null)
    move([])
    report('')
  }
  const open = (row: Item) => {
    report('')
    choose(row.request_id)
    if (role !== 'knowbench.manager')
      void requestJson(api + '/' + row.request_id + '/seen/' + row.revision, {
        method: 'POST',
        csrfToken: csrf,
      }).catch(() => report(t('unread')))
  }
  return (
    <section className="my-6 min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <h2 className="text-xl font-semibold">{t('title')}</h2>
      <p className="text-muted-foreground text-sm">{t('boundary')}</p>
      {feedback && <p role="status">{feedback}</p>}
      {unresolved && (
        <div className={card} role="alert">
          <p>{t('pendingCheck', { id: unresolved.id })}</p>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await recover(unresolved)
              } catch {
                report(t('unknownReceipt'))
              } finally {
                setBusy(false)
              }
            }}
          >
            {t('checkReceipt')}
          </Button>
        </div>
      )}
      {access ? (
        <p role="alert">{t('denied')}</p>
      ) : (
        <>
          {role === 'knowbench.integration' && !catalog.isError && catalog.data && (
            <PublicLabels actor={actor} csrf={csrf} services={catalog.data} />
          )}
          <div className="flex flex-wrap gap-2">
            {jobs[role].map((k) => (
              <Button
                key={k}
                aria-pressed={k === queue}
                variant={queue === k ? 'default' : 'outline'}
                onClick={() => {
                  reset()
                  setQueue(k)
                }}
              >
                {t(k)}
              </Button>
            ))}
          </div>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              reset()
              setQuery(phrase.trim())
            }}
          >
            <label className="min-w-0 grow text-sm">
              {t('filter')}
              <input
                type="search"
                maxLength={110}
                className={input + ' block w-full'}
                value={phrase}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            <Button>{t('search')}</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                reset()
                setQuery('')
                edit('')
                void refresh()
              }}
            >
              {t('reload')}
            </Button>
          </form>
          {accountError ? (
            <p role="alert">{t('loadError')}</p>
          ) : active ? (
            <div>
              <Button variant="outline" onClick={() => choose(null)}>
                {t('back')}
              </Button>
              {registryAllowed && !catalog.data ? (
                <p role="status">{t('loading')}</p>
              ) : (
                <ReviewPanel
                  key={active.request_id + '-' + active.revision}
                  item={active}
                  owner={actor}
                  role={role}
                  options={catalog.data ?? []}
                  blocked={busy || !!unresolved || catalog.isFetching || results.isFetching}
                  submit={send}
                />
              )}
            </div>
          ) : results.data ? (
            <>
              {chosen && <p role="alert">{t('conflict')}</p>}
              {!results.data.items.length && <p>{t('empty')}</p>}
              {results.data.items.map((row) => (
                <article key={row.request_id} className={card}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <h3 className="text-base font-semibold">{row.name}</h3>
                    <span>{t(row.state)}</span>
                  </div>
                  <p>
                    {new URL(row.documentation).host} ·{' '}
                    {new Date(row.submitted_at).toLocaleString(locale)}
                  </p>
                  <p>
                    {t('number')} {row.request_id}
                  </p>
                  <Button variant="outline" onClick={() => open(row)}>
                    {t('detail')}
                  </Button>
                </article>
              ))}
              <div className="flex flex-wrap gap-2">
                {!!cursors.length && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      choose(null)
                      move(cursors.slice(0, -1))
                    }}
                  >
                    {t('previous')}
                  </Button>
                )}
                {after && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      choose(null)
                      move([
                        ...cursors,
                        new URLSearchParams({
                          after: after.request_id,
                          before: after.submitted_at,
                        }).toString(),
                      ])
                    }}
                  >
                    {t('next')}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <p role="status">{t('loading')}</p>
          )}
        </>
      )}
    </section>
  )
}

type Submit = (
  row: Item,
  command: Command,
  fields: Record<string, unknown>,
  service?: Service,
) => Promise<void>

function ReviewPanel({
  item,
  role,
  owner,
  options,
  submit,
  blocked,
}: {
  item: Item
  role: Job
  owner: string
  options: Service[]
  submit: Submit
  blocked: boolean
}) {
  const t = useTranslations('mcpRequests')
  const locale = useLocale()
  const [mode, select] = useState<Command | null>(null)
  const [target, assign] = useState('')
  const [reason, explain] = useState('')
  const [note, write] = useState('')
  const [serviceId, link] = useState('')
  const service = options.find((s) => s.service_id === (item.service_id ?? serviceId))
  const [confirmed, confirm] = useState('')
  const peers = useQuery({
    queryKey: ['mcp-requests', owner, role, 'peers', item.request_id, item.revision],
    queryFn: async ({ signal }) =>
      reviewers.parse(await requestJson(api + '/' + item.request_id + '/reviewers', { signal })),
    enabled: mode === 'transfer',
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const deciding = mode === 'accept' || mode === 'decline'
  const deployment = mode && isDeployment(mode)
  const needsNote = mode !== 'claim' && !deployment
  const binding = service ? [service.basis, service.status, service.attempt].join('/') : null
  const deploying: Command[] =
    service?.status === 'pending'
      ? ['check']
      : service?.status === 'failed'
        ? ['retry', 'stop']
        : service?.status === 'checking'
          ? ['verify', 'stop']
          : service?.status === 'ready'
            ? ['stop']
            : []
  const actions: Command[] =
    role === 'knowbench.operations' && item.service_id ? deploying : item.actions
  function start(cmd: Command | null) {
    select(cmd)
    explain('')
    write('')
    assign('')
    confirm('')
    if (!cmd) link('')
  }
  const enabled =
    !!mode &&
    actions.includes(mode) &&
    !blocked &&
    (!needsNote || !!note.trim()) &&
    (!deciding || !!reason.trim()) &&
    (mode !== 'transfer' || (!peers.isError && !!peers.data?.some((p) => p.actor_id === target))) &&
    (!(deployment || mode === 'link') || (!!service && binding === confirmed))
  function commit() {
    if (!mode || !enabled) return
    const fields: Record<string, unknown> = {}
    if (needsNote) fields.internal_note = note.trim()
    if (deciding) fields.public_reason = reason.trim()
    if (mode === 'transfer') fields.target = target
    if (mode === 'link' && service)
      Object.assign(fields, {
        service_id: service.service_id,
        service_revision: service.revision,
        service_basis: service.basis,
      })
    if (deployment && service)
      Object.assign(fields, {
        service_id: service.service_id,
        revision: service.revision,
        basis: service.basis,
        previous_attempt: service.attempt,
      })
    void submit(item, mode, fields, service)
  }
  return (
    <article className={'mt-3 ' + card}>
      <h3 className="text-lg font-semibold">
        {item.name} · {t(item.state)}
      </h3>
      <p>
        {t('number')} {item.request_id} · {t('revision')} {item.revision}
      </p>
      <p>
        {t('applicant')} {item.applicant}
      </p>
      <p>
        {t('documentation')} <bdi>{item.documentation}</bdi>
      </p>
      {item.reviewer && (
        <p>
          {t('reviewer')} {item.reviewer}
        </p>
      )}
      {item.public_reason && (
        <p>
          {t('publicReason')} {item.public_reason}
        </p>
      )}
      {item.internal_note && (
        <p>
          {t('note')} {item.internal_note}
        </p>
      )}
      {role !== 'knowbench.manager' && (
        <section className="bg-muted space-y-2 rounded-md p-3">
          <h4 className="font-medium">{t('registered')}</h4>
          {!item.service_id && mode !== 'link' && <p>{t('notLinked')}</p>}
          {item.service_id && !service && <p>{t('unknown')}</p>}
          {!item.service_id && (mode === 'link' || role === 'knowbench.integration') && (
            <>
              {options.length ? (
                <label>
                  {t('candidate')}
                  <select
                    value={serviceId}
                    className={input + ' block w-full'}
                    onChange={(e) => {
                      link(e.target.value)
                      confirm('')
                    }}
                  >
                    <option value="">{t('select')}</option>
                    {options.map((s) => (
                      <option key={s.service_id} value={s.service_id}>
                        {s.name} · {s.provider} · {s.environment}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p>{t('unconfigured')}</p>
              )}
            </>
          )}
          {service && (
            <div className="space-y-1">
              <p>
                {service.name} · {service.provider} · {service.environment} · {t(service.audience)}
              </p>
              <p>{service.purpose}</p>
              <p>
                {service.service_id} · {t('revision')} {service.revision}
              </p>
              <p>
                {service.endpoint} · {service.authentication.join(' / ')}
              </p>
              {service.lookup_operations.length > 0 && (
                <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
                  {service.lookup_operations.map((op) => (
                    <div key={op.policy_digest} className="rounded border p-2">
                      <p>
                        {op.operation} · {t('revision')} {op.revision}
                      </p>
                      {op.location === 'cloud_browser' ? (
                        <>
                          <p>{t('cloudBrowser')}</p>
                          <p>
                            {op.driver} {op.version} · Chromium {op.browser}
                          </p>
                          <p>
                            {op.site} → {op.result_path}
                          </p>
                        </>
                      ) : (
                        <>
                          <p>
                            {t(op.location === 'local_browser' ? 'localBrowser' : 'localDesktop')}
                          </p>
                          <p>
                            {op.driver} {op.version} · {op.source} {op.application_version}
                          </p>
                          <p>
                            {op.heading} · {op.input_label} → {op.submit_label}
                          </p>
                          <p>{t('localScope')}</p>
                        </>
                      )}
                      <p>{t('browserScope', { input: op.input_label, output: op.result_label })}</p>
                      <p>
                        {op.sends} → {op.returns} · {op.format}
                      </p>
                      <p className="font-mono text-xs">SHA-256 {op.policy_digest}</p>
                    </div>
                  ))}
                </div>
              )}
              <p>{t(service.status)}</p>
              {service.checked_at && (
                <p>
                  {t('checkedAt')} · {new Date(service.checked_at).toLocaleString(locale)}
                </p>
              )}
              {service.public_status && (
                <p>
                  {t('publicTools')} ·{' '}
                  {service.public_status === 'complete' && service.public_count !== null
                    ? t('complete', { count: service.public_count })
                    : t(service.public_status)}
                </p>
              )}
              {service.fault === 'missing_receipt' && <p>{t('missing')}</p>}
              {service.attempt && (
                <p>
                  {t('attempt')} {service.attempt}
                </p>
              )}
            </div>
          )}
        </section>
      )}
      {!mode ? (
        <div className="flex flex-wrap gap-2">
          {actions.map((cmd) => (
            <Button
              key={cmd}
              type="button"
              disabled={blocked}
              variant={cmd === 'stop' || cmd === 'decline' ? 'outline' : 'default'}
              onClick={() => start(cmd)}
            >
              {t(cmd)}
            </Button>
          ))}
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            commit()
          }}
        >
          <h4 className="font-semibold">{t(mode)}</h4>
          {mode === 'transfer' &&
            (peers.isError ? (
              <p role="alert">{t('loadError')}</p>
            ) : (
              <label>
                {t('recipient')}
                <select
                  value={target}
                  className={input + ' block w-full'}
                  onChange={(e) => assign(e.target.value)}
                >
                  <option value="">{t('select')}</option>
                  {peers.data?.map((p) => (
                    <option key={p.actor_id} value={p.actor_id}>
                      {p.name} · {p.actor_id.slice(0, 8)}
                    </option>
                  ))}
                </select>
                {peers.data?.length === 0 && <span>{t('noPeer')}</span>}
              </label>
            ))}
          {deciding && (
            <label className="block">
              {t('publicReason')}
              <textarea
                className={input + ' block w-full'}
                maxLength={600}
                required
                value={reason}
                onChange={(e) => explain(e.target.value)}
              />
            </label>
          )}
          {needsNote && (
            <label className="block">
              {t('note')}
              <textarea
                className={input + ' block w-full'}
                maxLength={600}
                required
                value={note}
                onChange={(e) => write(e.target.value)}
              />
            </label>
          )}
          {(mode === 'link' || deployment) && service && binding && (
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={confirmed === binding}
                onChange={(e) => confirm(e.target.checked ? binding : '')}
              />
              {t('verifyBinding')}
            </label>
          )}
          {mode === 'stop' && <p role="alert">{t('stopWarning')}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!enabled}>
              {t('confirm', { action: t(mode) })}
            </Button>
            <Button type="button" variant="outline" onClick={() => start(null)}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      )}
    </article>
  )
}
