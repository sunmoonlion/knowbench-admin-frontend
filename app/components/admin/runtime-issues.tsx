'use client'

import { useEffect, useState, useRef } from 'react'
import { useLocale } from 'next-intl'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import {
  category,
  changed,
  inspection,
  peers,
  queue,
  type Item,
  type Peer,
  type Page,
  type Facts,
} from '@/contracts/runtime-issues'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'

const api = '/api/admin/v1/runtime-issues'
const input = 'min-w-0 rounded-md border bg-background px-3 py-2 text-sm'
const titles = {
  progress: ['进度没有更新', 'Progress stalled'],
  decision: ['待办或审批有疑问', 'Pending decision'],
  receipt: ['操作结果不明确', 'Unclear outcome'],
  report: ['已受理', 'Received'],
  claim: ['已领取', 'Claimed'],
  handover: ['已改派', 'Reassigned'],
  expired: ['分派到期', 'Assignment expired'],
  revoked: ['岗位已撤，退回待领', 'Role revoked'],
  conflict: ['回避，已退回待领', 'Returned due to conflict'],
}
const copy = (zh: boolean, key: keyof typeof titles) => titles[key][zh ? 0 : 1]

function failure(error: unknown, zh: boolean) {
  if (error instanceof ApiClientError) {
    if (error.problem.code === 'independent_review_required')
      return zh
        ? '暂不能确认独立经办资格，请核实关联或由其他人员领取。'
        : 'Independence is unconfirmed. Check the account relationship or choose another handler.'
    if (error.status === 409)
      return zh ? '此事项已经变化，请刷新后核对。' : 'The issue has changed. Refresh to review.'
    if ([401, 403, 404].includes(error.status))
      return zh ? '当前无法办理，请核对岗位和分派。' : 'Check the current role and assignment.'
  }
  return zh ? '暂时无法核实，请刷新查询原记录。' : 'Unable to verify. Refresh the original record.'
}

export function RuntimeIssues({ csrf, initial }: { csrf: string; initial?: string }) {
  const locale = useLocale()
  const zh = locale.startsWith('zh')
  const [filters, setFilters] = useState(() =>
    initial ? 'issue_id=' + encodeURIComponent(initial) : '',
  )
  const [version, refresh] = useState(0)
  const [opened, open] = useState<string | null>(() =>
    initial && z.string().uuid().safeParse(initial).success ? initial : null,
  )
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(false)
  const [mode, setMode] = useState<'mine' | 'available'>('mine')
  const label = zh ? '运行问题' : 'Runtime issues'
  function back(message = '') {
    open(null)
    setStatus(message)
    refresh((x) => x + 1)
  }
  async function claim(row: Item) {
    if (pending) return
    setPending(true)
    setStatus('')
    try {
      const operation_id = randomUUID()
      const result = changed.parse(
        await requestJson(api + '/' + row.issue_id + '/claim', {
          method: 'POST',
          csrfToken: csrf,
          body: { revision: row.revision, operation_id },
        }),
      )
      if (result.operation_id !== operation_id) throw Error()
      open(row.issue_id)
      setMode('mine')
    } catch (e) {
      back(failure(e, zh))
    } finally {
      setPending(false)
    }
  }
  if (opened) return <IssueDetails key={opened} id={opened} csrf={csrf} zh={zh} back={back} />
  return (
    <section aria-label={label} className="mt-4 min-w-0 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{label}</h2>
        <Button variant="outline" disabled={pending} onClick={() => back()}>
          {zh ? '刷新' : 'Refresh'}
        </Button>
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const params = new URLSearchParams()
          for (const key of ['issue_id', 'category', 'since']) {
            const s = String(form.get(key) ?? '').trim()
            if (s) params.set(key, key === 'since' ? new Date(s + 'T00:00:00').toISOString() : s)
          }
          setFilters(params.toString())
          back()
        }}
      >
        <label className="grid min-w-0 flex-1 gap-1 text-sm">
          {zh ? '问题号' : 'Issue ID'}
          <input
            className={input}
            name="issue_id"
            maxLength={36}
            defaultValue={new URLSearchParams(filters).get('issue_id') ?? ''}
          />
        </label>
        <label className="grid max-w-full gap-1 text-sm">
          {zh ? '类型' : 'Category'}
          <select
            name="category"
            className={input}
            defaultValue={new URLSearchParams(filters).get('category') ?? ''}
          >
            <option value="">{zh ? '全部' : 'All'}</option>
            {category.options.map((k) => (
              <option key={k} value={k}>
                {copy(zh, k)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid max-w-full gap-1 text-sm">
          {zh ? '受理起日' : 'From'}
          <input
            type="date"
            name="since"
            className={input}
            defaultValue={new URLSearchParams(filters).get('since')?.slice(0, 10)}
          />
        </label>
        <Button type="submit" disabled={pending}>
          {zh ? '查找' : 'Find'}
        </Button>
      </form>
      {status ? (
        <p role="status" className="text-sm">
          {status}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {(['mine', 'available'] as const).map((q) => (
          <Button
            key={q}
            variant={q === mode ? 'default' : 'outline'}
            aria-pressed={q === mode}
            disabled={pending}
            onClick={() => {
              setMode(q)
              setStatus('')
            }}
          >
            {q === 'mine' ? (zh ? '本人待办' : 'Assigned to me') : zh ? '可领取' : 'Available'}
          </Button>
        ))}
      </div>
      <IssueList
        key={mode + filters + version}
        mode={mode}
        zh={zh}
        filters={filters}
        pending={pending}
        claim={claim}
        open={open}
        refresh={() => back()}
      />
    </section>
  )
}

function IssueList({
  mode,
  zh,
  filters,
  pending,
  claim,
  open,
  refresh,
}: {
  mode: 'mine' | 'available'
  zh: boolean
  filters: string
  pending: boolean
  claim: (item: Item) => void
  open: (id: string) => void
  refresh: () => void
}) {
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState('')
  const [more, setMore] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams(filters)
    params.set('queue', mode)
    async function load() {
      try {
        const first = queue.parse(
          await requestJson(api + '?' + params, { signal: controller.signal }),
        )
        if (!controller.signal.aborted) setPage(first)
      } catch (e) {
        if (!controller.signal.aborted) setError(failure(e, zh))
      }
    }
    void load()
    return () => controller.abort()
  }, [mode, filters, zh])
  async function next() {
    if (!page?.cursor || more) return
    const params = new URLSearchParams(filters)
    params.set('queue', mode)
    params.set('after', page.cursor.issue_id)
    if (page.cursor.due_at) params.set('due', page.cursor.due_at)
    setMore(true)
    try {
      const following = queue.parse(await requestJson(api + '?' + params))
      setPage({ ...following, items: [...page.items, ...following.items] })
    } catch (e) {
      setPage(null)
      setError(failure(e, zh))
    } finally {
      setMore(false)
    }
  }
  if (error)
    return (
      <p role="alert">
        {error}
        <Button variant="link" onClick={refresh}>
          {zh ? '重查' : 'Retry'}
        </Button>
      </p>
    )
  if (!page) return <p role="status">{zh ? '正在核对待办…' : 'Loading…'}</p>
  if (!page.items.length)
    return mode === 'mine' ? (
      <>
        <p className="text-muted-foreground text-sm">
          {zh ? '暂无本人待办。以下是可领取的问题。' : 'Nothing assigned. Available issues follow.'}
        </p>
        <IssueList
          mode="available"
          zh={zh}
          filters={filters}
          pending={pending}
          claim={claim}
          open={open}
          refresh={refresh}
        />
      </>
    ) : (
      <p className="text-muted-foreground text-sm">
        {zh ? '没有可领取的问题。' : 'No issues available.'}
      </p>
    )
  return (
    <div className="divide-y">
      {page.items.map((i) => (
        <article
          key={i.issue_id}
          className="flex flex-wrap items-center justify-between gap-3 py-4"
        >
          <div className="min-w-0 space-y-1">
            <h3 className="text-sm font-medium">{copy(zh, i.category)}</h3>
            <p className="text-muted-foreground text-sm">
              {new Date(i.received_at).toLocaleString(zh ? 'zh-CN' : 'en')}
              {i.due_at && (
                <span>
                  {' '}
                  · {zh ? '到期' : 'Due'} {new Date(i.due_at).toLocaleString(zh ? 'zh-CN' : 'en')}
                </span>
              )}
            </p>
            <p className="text-xs break-all">{i.issue_id}</p>
          </div>
          {mode === 'mine' ? (
            <Button onClick={() => open(i.issue_id)}>{zh ? '查看问题' : 'View issue'}</Button>
          ) : (
            <Button disabled={pending} onClick={() => claim(i)}>
              {zh ? '领取' : 'Claim'}
            </Button>
          )}
        </article>
      ))}
      {page.cursor ? (
        <Button disabled={more} onClick={next} variant="link">
          {zh ? '加载更多' : 'Load more'}
        </Button>
      ) : null}
    </div>
  )
}

function IssueDetails({
  id,
  csrf,
  zh,
  back,
}: {
  id: string
  csrf: string
  zh: boolean
  back: (message?: string) => void
}) {
  const [data, show] = useState<Facts | null>(null)
  const [choices, setChoices] = useState<Peer[] | null>(null)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [history, select] = useState(0)
  const endpoint = api + '/' + id
  const active = useRef(true)
  const close = useRef(back)
  useEffect(() => {
    close.current = back
  }, [back])
  useEffect(() => {
    let ended = false
    let stream: EventSource | undefined
    const controller = new AbortController()
    active.current = true
    function stop(message: string) {
      if (ended) return
      ended = true
      active.current = false
      stream?.close()
      show(null)
      setChoices(null)
      close.current(message)
    }
    async function read() {
      try {
        const facts = inspection.parse(await requestJson(endpoint, { signal: controller.signal }))
        if (ended) return
        if (facts.summary.issue_id !== id || facts.summary.queue !== 'mine') throw Error()
        stream = new EventSource(endpoint + '/stream?assignment=' + facts.assignment_id)
        stream.addEventListener('current', () => {
          if (!ended) show(facts)
        })
        stream.addEventListener('unavailable', () =>
          stop(zh ? '该分派已失效，请重新查看待办。' : 'Assignment ended. Check your queue.'),
        )
        stream.onerror = () =>
          stop(
            zh
              ? '连接中断，请从原问题重新核对。'
              : 'Connection lost. Reopen this issue to check access.',
          )
      } catch (e) {
        stop(failure(e, zh))
      }
    }
    const hide = () => stop(zh ? '请重新核对分派。' : 'Recheck the assignment.')
    window.addEventListener('pagehide', hide)
    void read()
    return () => {
      ended = true
      active.current = false
      stream?.close()
      controller.abort()
      window.removeEventListener('pagehide', hide)
    }
  }, [endpoint, id, zh])
  async function choose() {
    if (!data) return
    wait(true)
    fail('')
    try {
      const list = peers.parse(
        await requestJson(endpoint + '/peers?assignment=' + data.assignment_id),
      )
      if (active.current) setChoices(list)
    } catch (e) {
      if (active.current) back(failure(e, zh))
    } finally {
      wait(false)
    }
  }
  async function pass(form: FormData) {
    if (!data || busy) return
    wait(true)
    fail('')
    try {
      const operation_id = randomUUID()
      const result = changed.parse(
        await requestJson(endpoint + '/handover', {
          method: 'POST',
          csrfToken: csrf,
          body: {
            operation_id,
            revision: data.summary.revision,
            assignment_id: data.assignment_id,
            target: form.get('target'),
            reason: form.get('reason'),
          },
        }),
      )
      if (result.operation_id !== operation_id) throw Error()
      if (active.current)
        back(zh ? '已改派。原委托继续保留。' : 'Reassigned. The original task is unchanged.')
    } catch (e) {
      if (active.current) {
        if (e instanceof ApiClientError && e.problem.code === 'target_unavailable') {
          setChoices(null)
          fail(zh ? '接手人当前不可用，请重新选择。' : 'Choose another available handler.')
        } else back(failure(e, zh))
      }
    } finally {
      wait(false)
    }
  }
  if (!data)
    return (
      <div className="flex flex-wrap items-center gap-2" role="status">
        {zh ? '正在核对分派和查看范围…' : 'Checking assignment and evidence access…'}
        <Button variant="outline" onClick={() => back()}>
          {zh ? '返回待办' : 'Back'}
        </Button>
      </div>
    )
  const selected = data.history[history]
  const statusName =
    (
      {
        WAITING: ['等待处理', 'Waiting'],
        RECEIVED: ['已受理', 'Received'],
        RUNNING: ['运行中', 'Running'],
        SUCCEEDED: ['已完成', 'Completed'],
        FAILED: ['失败', 'Failed'],
        CANCELLED: ['已取消', 'Cancelled'],
      } as Record<string, string[]>
    )[data.observed_state]?.[zh ? 0 : 1] ?? data.observed_state
  return (
    <section aria-label={zh ? '运行问题详情' : 'Issue details'} className="min-w-0 space-y-4 py-4">
      <Button variant="outline" onClick={() => back()}>
        {zh ? '返回待办' : 'Back to queue'}
      </Button>
      <header className="space-y-2 border-b pb-3">
        <h2 className="font-semibold">{copy(zh, data.summary.category)}</h2>
        <p className="text-sm break-all">
          {zh ? '原委托' : 'Task'} · {data.task_id}
        </p>
        <p className="text-muted-foreground text-sm break-all">
          {zh ? '问题号' : 'Issue'} · {id}
        </p>
        <p className="text-sm">
          {zh ? '运行管理 · 本人办理至 ' : 'Runtime · Assigned until '}
          {new Date(data.valid_until).toLocaleString(zh ? 'zh-CN' : 'en')}
        </p>
      </header>
      <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr_1fr]">
        <div className="min-w-0 space-y-2">
          <h3 className="text-sm font-medium">{zh ? '办理记录' : 'History'}</h3>
          {data.history.map((entry, i) => (
            <button
              key={i}
              className="aria-pressed:bg-muted block w-full rounded-md border p-2 text-left text-sm"
              onClick={() => select(i)}
              aria-pressed={history === i}
            >
              {copy(zh, entry.action)}
              <span className="text-muted-foreground block text-xs">
                {new Date(entry.at).toLocaleString(zh ? 'zh-CN' : 'en')}
              </span>
            </button>
          ))}
        </div>
        <div className="min-w-0 space-y-2 text-sm">
          <h3 className="font-medium">{copy(zh, selected.action)}</h3>
          {selected.action === 'report' ? (
            <>
              <p>
                {zh ? '报告时的状态' : 'Reported status'} · {statusName}
              </p>
              <p>
                {zh ? '任务修订' : 'Revision'} {data.task_revision} ·{' '}
                {data.step_index > 0
                  ? (zh ? '步骤 ' : 'Step ') + data.step_index
                  : zh
                    ? '未确认具体步骤'
                    : 'Step not identified'}
              </p>
              <p className="break-all">
                {zh ? '尝试' : 'Attempt'} · {data.attempt_id ?? (zh ? '尚未核实' : 'Unconfirmed')}
              </p>
              <p className="text-muted-foreground">
                {zh
                  ? '当前原因待核。报告不改变审批，仍由本人在原委托办理。'
                  : 'Cause unconfirmed. Decisions remain with the owner.'}
              </p>
            </>
          ) : (
            <p>
              {zh
                ? '此记录只变更经办责任，原委托的办理状态不变。'
                : 'This records responsibility only. Task state is unchanged.'}
            </p>
          )}
        </div>
        <div className="min-w-0 space-y-3 text-sm">
          <h3 className="font-medium">{zh ? '获准查看的依据' : 'Permitted evidence'}</h3>
          <a
            className="block underline"
            download
            href={endpoint + '/receipt?assignment=' + data.assignment_id}
          >
            {zh ? '下载状态回执' : 'Download status receipt'}
          </a>
          <p className="text-muted-foreground">
            {new Date(data.observed_at).toLocaleString(zh ? 'zh-CN' : 'en')}
          </p>
          <Button variant="outline" disabled={busy} onClick={choose}>
            {choices ? (zh ? '刷新接手人' : 'Refresh handlers') : zh ? '改派' : 'Reassign'}
          </Button>
          {error ? <p role="alert">{error}</p> : null}
          {choices?.length === 0 ? (
            <p>
              {zh
                ? '暂无可用接手人。请对方在运行管理岗打开待办后刷新。'
                : 'No available handler. Ask them to open the runtime queue.'}
            </p>
          ) : null}
          {choices?.length ? (
            <form
              className="grid min-w-0 gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                void pass(new FormData(e.currentTarget))
              }}
            >
              <label className="grid gap-1">
                {zh ? '接手人' : 'Handler'}
                <select className={input} name="target" required defaultValue="">
                  <option value="">{zh ? '请选择' : 'Choose'}</option>
                  {choices.map((c) => (
                    <option key={c.actor_id} value={c.actor_id}>
                      {c.name} · {c.actor_id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                {zh ? '改派原因' : 'Reason'}
                <select className={input} name="reason" required defaultValue="">
                  <option value="">{zh ? '请选择' : 'Choose'}</option>
                  <option value="shift">{zh ? '交班' : 'Shift change'}</option>
                  <option value="expertise">{zh ? '需要专业协助' : 'Specialist needed'}</option>
                  <option value="availability">{zh ? '当前无法继续办理' : 'Unavailable'}</option>
                </select>
              </label>
              <Button disabled={busy} type="submit">
                {zh ? '确认改派' : 'Confirm reassignment'}
              </Button>
            </form>
          ) : null}
        </div>
      </div>
    </section>
  )
}
