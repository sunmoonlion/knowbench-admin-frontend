'use client'

import { ApprovalTimeline } from './approval-timeline'

import { useEffect, useState, useRef } from 'react'
import { useLocale } from 'next-intl'
import { z } from 'zod'
import { ClaimHistory } from './command-claims'
import { Button } from '@/components/ui/button'
import {
  category,
  changed,
  inspection,
  revisionSignal,
  peers,
  queue,
  type Item,
  type Peer,
  type Page,
  type Facts,
  type ExecutionSummary,
} from '@/contracts/runtime-issues'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'

const api = '/api/admin/v1/runtime-issues'
const input = 'min-w-0 rounded-md border bg-background px-3 py-2 text-sm'
const titles = {
  progress: ['进度没有更新', 'Progress stalled'],
  decision: ['待办或审批有疑问', 'Pending decision'],
  receipt: ['操作结果不明确', 'Unclear outcome'],
  ask: ['请原端补证', 'Request evidence'],
  answer: ['已答复', 'Reply received'],
  withdraw: ['撤回补证', 'Withdraw request'],
  finding: ['记录核对结果', 'Record findings'],
  cancel: ['本人已停止本项核对', 'Owner stopped this check'],
  decline: ['说明原因并退回服务大厅', 'Decline with reason'],
  close: ['办结问题', 'Close issue'],
  status: ['原状态和时间', 'Original status and time'],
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
  const assignment = useRef<string | null>(null)
  const review = useRef<((before?: number) => Promise<void>) | null>(null)
  const [version, refresh] = useState(0)
  function reload() {
    if (!active.current) return
    active.current = false
    wait(false)
    show(null)
    select(0)
    setChoices(null)
    refresh((v) => v + 1)
  }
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
    async function current(before?: number) {
      const page = before
        ? '?' +
          new URLSearchParams({
            before_claim: String(before),
            current_assignment: assignment.current ?? '',
          }).toString()
        : ''
      const facts = inspection.parse(
        await requestJson(endpoint + page, { signal: controller.signal }),
      )
      if (before && facts.continuation?.claims?.items.some((item) => item.ordinal >= before))
        throw Error()
      if (facts.summary.issue_id !== id || facts.summary.queue !== 'mine') throw Error()
      if (assignment.current && assignment.current !== facts.assignment_id) throw Error()
      return facts
    }
    async function read() {
      try {
        let facts = await current()
        if (ended) return
        assignment.current = facts.assignment_id
        // A read of the same assignment keeps the operator's unsent form
        // mounted. The stream must also retain the latest checked result.
        review.current = async (before) => {
          wait(true)
          try {
            const next = await current(before)
            if (ended || !active.current) return
            if (next.summary.revision !== facts.summary.revision) return reload()
            facts = next
            show(facts)
          } catch (e) {
            stop(failure(e, zh))
          } finally {
            if (!ended) wait(false)
          }
        }
        const source = new EventSource(endpoint + '/stream?assignment=' + facts.assignment_id)
        stream = source
        source.addEventListener('current', (event) => {
          if (ended || !active.current) return
          try {
            const { revision } = revisionSignal.parse(JSON.parse(event.data))
            if (revision !== facts.summary.revision) {
              source.close()
              reload()
            } else show(facts)
          } catch {
            stop(failure(null, zh))
          }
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
      review.current = null
      controller.abort()
      window.removeEventListener('pagehide', hide)
    }
  }, [endpoint, id, zh, version])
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
  async function decide(form: FormData) {
    if (!active.current || !data || busy || data.closed) return
    wait(true)
    fail('')
    try {
      const action = form.get('action')
      const operation_id = randomUUID()
      const result = changed.parse(
        await requestJson(endpoint + '/dispositions', {
          method: 'POST',
          csrfToken: csrf,
          body: {
            operation_id,
            assignment_id: data.assignment_id,
            revision: data.summary.revision,
            basis_revision: Number(form.get('basis_revision')),
            action,
            message: form.get('message'),
            next_step: form.get('next_step'),
            piece: action === 'ask' ? form.get('piece') || null : null,
            evidence_id: action === 'withdraw' ? data.pending : null,
          },
        }),
      )
      if (result.operation_id !== operation_id || result.revision !== data.summary.revision + 1)
        throw Error()
      if (action === 'decline')
        back(
          zh
            ? '已记录退回原因，请由原服务单继续跟进。'
            : 'Declined. The service team will follow up.',
        )
      else if (action === 'close')
        back(zh ? '问题已办结，原业务保持不变。' : 'Issue closed. Original work unchanged.')
      else reload()
    } catch (e) {
      if (active.current) back(failure(e, zh))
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
  const selected = data.history[history] ?? data.history[0]
  const statusName =
    (
      {
        WAITING: ['等待处理', 'Waiting'],
        RECEIVED: ['已受理', 'Received'],
        RUNNING: ['运行中', 'Running'],
        SUCCEEDED: ['已完成', 'Completed'],
        FAILED: ['失败', 'Failed'],
        CANCELLED: ['已取消', 'Cancelled'],
        REJECTED: ['未通过', 'Rejected'],
        location_verified: ['已核实原位置和版本', 'Original location and version checked'],
        accepted: ['已受理', 'Accepted'],
        started: ['已启动', 'Started'],
        finished: ['原回合已结束', 'Turn ended'],
        cancelled: ['启动前已取消', 'Cancelled before start'],
        unconfirmed: ['受理待核', 'Acceptance unconfirmed'],
        device_hold: ['等待原电脑和目录', 'Waiting for computer and folder'],
        project_hold: ['原项目正在使用', 'Project in use'],
        version_hold: ['等待兼容版本', 'Waiting for a compatible version'],
        verification_required: ['执行结果待核', 'Result unverified'],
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
          {data.service
            ? (zh ? '服务大厅转交 · ' : 'From Service Hall · ') +
              {
                project: ['原项目', 'Project'],
                task: ['原委托', 'Task'],
                conversation: ['原会话', 'Conversation'],
                interaction: ['原待办', 'Pending item'],
              }[data.service.kind][zh ? 0 : 1]
            : data.task_id
              ? zh
                ? '原委托'
                : 'Task'
              : zh
                ? '原提交'
                : 'Submission'}{' '}
          · {data.service?.key ?? data.task_id ?? data.turn_request_id}
        </p>
        <p className="text-muted-foreground text-sm break-all">
          {zh ? '问题号' : 'Issue'} · {id}
        </p>
        <p className="text-sm">
          {zh ? '运行管理 · 本人办理至 ' : 'Runtime · Assigned until '}
          {new Date(data.valid_until).toLocaleString(zh ? 'zh-CN' : 'en')}
        </p>
      </header>
      {data.continuation && (
        <Continuation
          check={data.continuation}
          zh={zh}
          busy={busy}
          reload={(before) => void review.current?.(before)}
        />
      )}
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
              {data.task_id ? (
                <>
                  <p>
                    {zh ? '任务修订' : 'Revision'} {data.task_revision} ·{' '}
                    {(data.step_number ?? 0) > 0
                      ? (zh ? '步骤 ' : 'Step ') + data.step_number
                      : zh
                        ? '未确认具体步骤'
                        : 'Step not identified'}
                  </p>
                  <p className="break-all">
                    {zh ? '尝试' : 'Attempt'} ·{' '}
                    {data.attempt_id ?? (zh ? '尚未核实' : 'Unconfirmed')}
                  </p>
                </>
              ) : data.service ? (
                <p>
                  {zh
                    ? '仅核对所选对象与本人说明。没有提交运行或批准请求。'
                    : 'Review the selected item and the submitted question only. No run or approval was requested.'}
                </p>
              ) : (
                <>
                  <p className="break-all">
                    {zh ? '原会话' : 'Session'} ·{' '}
                    {data.source_session ?? (zh ? '未核实受理' : 'Acceptance unconfirmed')}
                  </p>
                  <FactList zh={zh} values={data.facts} />
                </>
              )}
              {data.execution && (
                <section className="grid gap-2 rounded-lg border p-3">
                  <h3 className="font-medium">
                    {zh ? '报告人确认的执行摘要' : 'Execution summary confirmed by the reporter'}
                  </h3>
                  <Summary value={data.execution} zh={zh} />
                  {data.execution.approvals && (
                    <ApprovalTimeline items={data.execution.approvals} zh={zh} />
                  )}
                  <p className="text-muted-foreground">
                    {zh
                      ? '仅反映提交报告时的记录，不能据此审批或恢复执行。'
                      : 'Recorded when reported. This grants no approval or execution rights.'}
                  </p>
                </section>
              )}
              {data.execution?.approvals && (
                <section className="grid min-w-0 gap-2 rounded-lg border p-3">
                  <h3 className="font-medium">
                    {zh ? '原请求当前核查' : 'Current check of reported requests'}
                  </h3>
                  {data.approval_check ? (
                    <>
                      <p className="text-muted-foreground text-sm">
                        <time dateTime={data.approval_check.checked_at}>
                          {new Date(data.approval_check.checked_at).toLocaleString(
                            zh ? 'zh-CN' : 'en',
                          )}
                        </time>
                      </p>
                      <ApprovalTimeline items={data.approval_check.items} zh={zh} />
                      <p className="text-muted-foreground text-sm">
                        {zh
                          ? '开始派发只表示进入派发流程。结果待核时，请原端查证，勿重发。授权记录不能替代执行时核权。'
                          : 'Dispatch start records entry to the dispatch process. Verify missing receipts with the original service before any retry. Execution requires its own access check.'}
                      </p>
                    </>
                  ) : (
                    <p role="status">
                      {zh
                        ? '当前无法核实原请求，请保留报告时的记录。'
                        : 'Current status unavailable. Refer to the original report.'}
                    </p>
                  )}
                </section>
              )}
              {data.explanations.map((value, i) => (
                <p key={i} className="wrap-anywhere">
                  {value}
                </p>
              ))}
              <p className="text-muted-foreground">
                {zh
                  ? '当前原因待核。报告不改变审批，仍由本人在原委托办理。'
                  : 'Cause unconfirmed. Decisions remain with the owner.'}
              </p>
            </>
          ) : (
            <p>
              {zh
                ? '此记录仅用于问题办理，原业务状态不变。'
                : 'The issue record does not change the original work.'}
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
          <Button variant="outline" disabled={busy || data.closed} onClick={choose}>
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
      <FeedbackPanel key={data.summary.revision} data={data} zh={zh} busy={busy} submit={decide} />
    </section>
  )
}

const factNames: Record<string, [string, string]> = {
  command_id: ['派发请求', 'Dispatch request'],
  cursor: ['原序号', 'Cursor'],
  dispatch: ['派发阶段', 'Dispatch'],
  acknowledged: ['执行端确认', 'Acknowledgement'],
  message: ['首条消息', 'First message'],
  usage: ['用量', 'Usage'],
  task_revision: ['任务修订', 'Task revision'],
  step: ['步骤', 'Step'],
  status: ['原状态', 'Original status'],
  observed_at: ['核对时间', 'Observed'],
}
const summaryTerms = {
  program: ['程序直调', 'Program'],
  interactor: ['交互者', 'Interactor'],
  planner: ['规划者', 'Planner'],
  executor: ['执行者', 'Executor'],
  reviewer: ['复核者', 'Reviewer'],
  synthesizer: ['综合者', 'Synthesizer'],
  coordinator: ['协调者', 'Coordinator'],
  blind: ['盲审', 'Blind review'],
  comparison: ['封存后对照', 'Comparison'],
  review: ['复核', 'Review'],
  revision: ['返修', 'Revision'],
  matched: ['与预选相符', 'Matches plan'],
  different: ['与预选不同', 'Differs from plan'],
  conflict: ['回报不一致', 'Conflicting reports'],
  unknown: ['待核', 'Unverified'],
  not_required: ['无需模型', 'No model required'],
  verified: ['已核实', 'Verified'],
  reported: ['有记录', 'Recorded'],
  original: ['本单原参与者', 'Original participant'],
  separate: ['本单另行指派的参与者', 'Separately assigned participant'],
  unverified: ['待核实', 'Unverified'],
  awaiting_approval: ['待审批', 'Awaiting approval'],
  pending_dispatch: ['已批准，等待派发', 'Approved, awaiting dispatch'],
  not_dispatched: ['已批准，未执行', 'Approved, not dispatched'],
  dispatching: ['派发中', 'Dispatching'],
  succeeded: ['调用成功', 'Succeeded'],
  failed: ['调用失败', 'Failed'],
  declined: ['已拒绝', 'Declined'],
  cancelled: ['已取消', 'Cancelled'],
  expired: ['已过期', 'Expired'],
}
function Summary({ value, zh }: { value: ExecutionSummary; zh: boolean }) {
  const text = (key: keyof typeof summaryTerms) => summaryTerms[key][zh ? 0 : 1]
  const selected = value.selected
  const comparison = {
    different: ['模型家族不同', 'Different model families'],
    same: ['模型家族相同', 'Same model family'],
    model_changed: ['回报与约定不符', 'Reported model differs from plan'],
    unverified: ['待核实', 'Unverified'],
  }
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm wrap-anywhere">
      {value.file && (
        <>
          <dt>{zh ? '文件改动来源' : 'File change source'}</dt>
          <dd>
            {value.file.target === 'sandbox'
              ? zh
                ? '原沙箱回合'
                : 'Original sandbox turn'
              : zh
                ? '所选执行尝试'
                : 'Selected attempt'}
          </dd>
          <dt>{zh ? '执行器回报' : 'Executor report'}</dt>
          <dd>
            {
              {
                completed: zh ? '改动已完成' : 'Change completed',
                declined: zh ? '改动请求被拒绝' : 'Change declined',
                failed: zh ? '改动失败' : 'Change failed',
              }[value.file.outcome]
            }
          </dd>
          <dt>{zh ? '内容版本' : 'Content versions'}</dt>
          <dd>
            {
              {
                created: zh ? '新增，已核新版本' : 'New version verified',
                changed: zh ? '已核修改前后版本' : 'Before and after versions verified',
                deleted: zh ? '删除，已核原版本' : 'Deletion with original version verified',
                unverified: zh ? '前后版本待核' : 'Versions unverified',
              }[value.file.versions]
            }
          </dd>
          <dd className="text-muted-foreground col-span-2">
            {zh
              ? '设备落盘回执待核。请在原设备确认文件，结果未明时不要重复写入。'
              : 'Device write receipt unverified. Check the original device before considering another write.'}
          </dd>
        </>
      )}
      {selected && (
        <>
          <dt>{zh ? '所选尝试' : 'Selected attempt'}</dt>
          <dd>
            {zh ? '第 ' + selected.number + ' 次' : 'Attempt ' + selected.number} ·{' '}
            <time dateTime={selected.opened_at}>
              {new Date(selected.opened_at).toLocaleString(zh ? 'zh-CN' : 'en')}
            </time>
          </dd>
          {selected.member && (
            <>
              <dt>{zh ? '本步派工' : 'Assignment'}</dt>
              <dd>{text(selected.member)}</dd>
            </>
          )}
          {selected.isolation && (
            <>
              <dt>{zh ? '执行隔离' : 'Isolation'}</dt>
              <dd>{text(selected.isolation)}</dd>
            </>
          )}
          {selected.comparison && (
            <>
              <dt>{zh ? '家族对照' : 'Family check'}</dt>
              <dd>{comparison[selected.comparison][zh ? 0 : 1]}</dd>
            </>
          )}
          {selected.operation && (
            <>
              <dt>{zh ? '调用结果' : 'Operation'}</dt>
              <dd>{text(selected.operation)}</dd>
            </>
          )}
        </>
      )}
      <dt>{zh ? '职责' : 'Duty'}</dt>
      <dd>
        {text(value.duty)}
        {value.role_version && ' v' + value.role_version}
        {value.phase && ' · ' + text(value.phase)}
      </dd>
      {value.definition_version && (
        <>
          <dt>{zh ? '默认定义' : 'Default agent'}</dt>
          <dd>v{value.definition_version}</dd>
        </>
      )}
      <dt>{zh ? '模型回报' : 'Model report'}</dt>
      <dd>{text(value.model)}</dd>
      <dt>{zh ? '模型家族' : 'Model family'}</dt>
      <dd>{text(value.family)}</dd>
      <dt>{zh ? '实际操作' : 'Recorded actions'}</dt>
      <dd>{text(value.operations)}</dd>
      <dt>{zh ? '预算扣减' : 'Budget debit'}</dt>
      <dd>{text(value.debit)}</dd>
    </dl>
  )
}

function Continuation({
  check,
  zh,
  busy,
  reload,
}: {
  check: NonNullable<Facts['continuation']>
  zh: boolean
  busy: boolean
  reload: (before?: number) => void
}) {
  const state = {
    unverified: [
      '无法唯一核对原提交或步骤，请查原回执。',
      'Verify the original submission or step against its receipt.',
    ],
    returned: ['原回合已结束，请查原结果。', 'The turn ended. Check the original result.'],
    started: ['原回合已接收，请查原处进度。', 'The turn was accepted. Check its progress.'],
    cancelled: ['已在启动前取消。', 'Cancelled before start.'],
    stopping: ['已请求停止，请等原回执。', 'Stop requested. Await the receipt.'],
    check: ['执行结果待核，请勿重派。', 'Result unverified. Do not dispatch again.'],
    queued: ['原命令等待领取。', 'Waiting for the original command to be claimed.'],
    claimed: ['原命令已领取，尚未确认执行。', 'Command claimed. Execution is unconfirmed.'],
    device_hold: [
      '原命令尚未派出。请本人核对原电脑的 Link 连接和项目目录授权，无需重新提交。',
      'The command has not been sent. The owner can check Link and folder access on the original computer without resubmitting.',
    ],
    project_hold: [
      '原项目由另一委托占用，等待交回，不能代停。',
      'Another task holds the project. Wait for handback.',
    ],
    version_hold: [
      '等待平台恢复兼容的 Agent 和职责版本，原工作已保留。',
      'Original work retained. A compatible Agent and role version is required.',
    ],
    task_closed: ['原委托已结束，请核对原结果。', 'The task ended. Check the original result.'],
    changed: [
      '原步骤、尝试或修订已变化，请回原工作核对。',
      'The step, attempt or revision changed. Check the original work.',
    ],
    awaiting: [
      '原委托有待办，请由有权人在原处处理。',
      'An authorized person must respond in the original task.',
    ],
    attempt: [
      '本次尝试尚未结束，请先查原调用回执。',
      'This attempt is open. Check the original call receipt first.',
    ],
    paused: [
      '委托仍暂停，需由执行服务复核。',
      'The task remains paused for the execution service to check.',
    ],
    pending: ['原委托未结束。', 'The original task remains open.'],
  }[check.state]
  const version = {
    original: ['当前登记为原版。', 'Original version registered.'],
    retained: ['可沿用保留的原版。', 'Original version retained.'],
    compatible: [
      '新版本声明兼容，仍须核对原约定。',
      'Compatibility declared. Verify the original terms.',
    ],
    unavailable: ['版本暂不可用。', 'Version unavailable.'],
    unknown: ['', ''],
  }[check.definition]
  const title = zh ? '原工作复查' : 'Original work check'
  return (
    <section aria-label={title} className="space-y-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{title}</h3>
        <Button variant="outline" disabled={busy} onClick={() => reload()}>
          {zh ? '重新核对原工作' : 'Check original work again'}
        </Button>
      </div>
      <p>
        {state[zh ? 0 : 1]} {version[zh ? 0 : 1]}
      </p>
      <p className="text-muted-foreground">
        {new Date(check.checked_at).toLocaleString(zh ? 'zh-CN' : 'en')} ·{' '}
        {zh
          ? '仅查证，续办仍由原工作核对资格、批准和预算。'
          : 'Read only. Permissions, approval and budget remain with the original work.'}
      </p>
      {check.claims && <ClaimHistory claims={check.claims} busy={busy} zh={zh} load={reload} />}
    </section>
  )
}

function FactList({ zh, values }: { zh: boolean; values: Record<string, string> }) {
  const display: Record<string, string> = {
    yes: '已核实',
    reported: '已回报',
    unknown: '待核',
    ready: '尚未发出',
    sent: '已发出',
    confirmed: '已确认',
    check: '待核',
    cancelled: '已取消',
    queued: '排队中',
    unconfirmed: '受理待核',
  }
  return (
    <dl className="grid gap-1 text-sm">
      {Object.entries(values).map(([key, value]) =>
        factNames[key] ? (
          <div key={key} className="flex flex-wrap gap-2">
            <dt className="text-muted-foreground">{factNames[key][zh ? 0 : 1]}</dt>
            <dd className="break-all">{zh ? (display[value] ?? value) : value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}
function FeedbackPanel({
  data,
  zh,
  busy,
  submit,
}: {
  data: Facts
  zh: boolean
  busy: boolean
  submit: (form: FormData) => Promise<void>
}) {
  const [action, set] = useState('finding')
  const first = data.history.find((e) => e.action === 'report')
  const allowed = new Set(
    data.feedback.filter((e) => e.action === 'answer' && !e.restricted).map((e) => e.revision),
  )
  const basis = data.history.filter((e) => e.action === 'report' || allowed.has(e.revision))
  const receipt = Boolean(data.task_id || data.facts.dispatch)
  return (
    <div className="grid min-w-0 gap-4 border-t pt-4 text-sm md:grid-cols-2">
      <section
        className="min-w-0 space-y-3"
        aria-label={zh ? '补证及回告' : 'Evidence and updates'}
      >
        <h3 className="font-medium">{zh ? '补证及回告' : 'Evidence and updates'}</h3>
        {!data.feedback.length ? <p>{zh ? '尚无回告' : 'No updates yet'}</p> : null}
        {data.feedback.map((e) => (
          <article key={e.revision} className="space-y-1 border-l pl-3 wrap-anywhere">
            <h4>
              #{e.revision} · {copy(zh, e.action)} ·{' '}
              {new Date(e.at).toLocaleString(zh ? 'zh-CN' : 'en')}
            </h4>
            {e.restricted ? (
              <p>
                {zh
                  ? '原答复超出本次分派范围，需重新核对。'
                  : 'Previous evidence is outside this assignment.'}
              </p>
            ) : (
              <>
                <p>{e.message}</p>
                {e.next_step ? (
                  <p>
                    {zh ? '下一步' : 'Next'} · {e.next_step}
                  </p>
                ) : null}
                {e.unavailable ? <p>{zh ? '报告人未能提供依据' : 'Evidence unavailable'}</p> : null}
                {e.piece && (
                  <p>
                    {e.piece === 'receipt'
                      ? zh
                        ? '回执片段'
                        : 'Receipt excerpt'
                      : copy(zh, 'status')}
                  </p>
                )}
                {e.fragment && <FactList values={e.fragment} zh={zh} />}
              </>
            )}
          </article>
        ))}
      </section>
      {data.closed ? (
        <p>{zh ? '已办结' : 'Closed'}</p>
      ) : (
        <form
          className="grid min-w-0 content-start gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(new FormData(e.currentTarget))
          }}
        >
          <label className="grid gap-1">
            {zh ? '办理动作' : 'Action'}
            <select
              name="action"
              className={input}
              value={action}
              onChange={(e) => set(e.target.value)}
            >
              {data.service?.can_decline && <option value="decline">{copy(zh, 'decline')}</option>}
              {(['finding', 'ask', 'withdraw', 'close'] as const).map((k) => (
                <option
                  key={k}
                  value={k}
                  disabled={
                    k === 'withdraw'
                      ? !data.pending
                      : (k === 'ask' || k === 'close') && !!data.pending
                  }
                >
                  {copy(zh, k)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            {zh ? '核对依据' : 'Based on'}
            <select name="basis_revision" required className={input} defaultValue={first?.revision}>
              {basis.map((e) => (
                <option key={e.revision} value={e.revision}>
                  #{e.revision} · {copy(zh, e.action)}
                </option>
              ))}
            </select>
          </label>
          {action === 'ask' && !data.service && (
            <label className="grid gap-1">
              {zh ? '只供本次经办查看' : 'For this assignment only'}
              <select name="piece" className={input}>
                <option value="">{zh ? '仅请说明' : 'Explanation only'}</option>
                <option value="status">{copy(zh, 'status')}</option>
                {receipt && <option value="receipt">{zh ? '回执片段' : 'Receipt excerpt'}</option>}
              </select>
            </label>
          )}
          <p className="text-muted-foreground">
            {data.service
              ? zh
                ? '说明和下一步会回到原服务单。请勿填写文件、账号或内部信息。'
                : 'The explanation and next steps go to the original service ticket. Omit files, accounts and private information.'
              : zh
                ? '以下内容会回告报告人。请勿填写文件、账号或内部信息。'
                : 'These details reach the reporter. Omit files, accounts and internal information.'}
          </p>
          <label className="grid gap-1">
            {action === 'ask'
              ? zh
                ? '缺失事实及补证用途'
                : 'Missing facts and purpose'
              : zh
                ? '核对说明'
                : 'Explanation'}
            <input name="message" className={input} maxLength={360} required pattern=".*[^ ].*" />
          </label>
          <label className="grid gap-1">
            {zh ? '下一步及待办事项' : 'Next steps and remaining work'}
            <input name="next_step" maxLength={360} required className={input} pattern=".*[^ ].*" />
          </label>
          <Button disabled={busy || !basis.length} type="submit">
            {zh ? '确认并回告' : 'Confirm and notify'}
          </Button>
        </form>
      )}
    </div>
  )
}
