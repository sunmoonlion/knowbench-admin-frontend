'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { Button } from '@/components/ui/button'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import {
  specialDetail,
  specialDirectory,
  specialReceipt,
  type SpecialChange,
  type SpecialDetail,
  type SpecialDirectory,
  type SpecialProfile,
} from '@/contracts/special-agents'

const endpoint = '/api/admin/v1/special-agents'
const blank: SpecialProfile = {
  name: '',
  duty: '',
  matters: '',
  prohibited: '',
  delivery: '',
  budget_reference: '',
}
const fields = [
  ['name', '名称', 'Name', 80],
  ['duty', '职责', 'Responsibilities', 500],
  ['matters', '允许事项', 'Allowed work', 500],
  ['prohibited', '禁止动作', 'Prohibited actions', 500],
  ['delivery', '交付位置', 'Delivery location', 200],
  ['budget_reference', '平台预算依据', 'Platform budget reference', 120],
] as const
type Props = { csrf: string; denied: () => void }
type Position = { scope: string; cursor: SpecialDirectory['next'] }
const beginning: Position = { scope: '', cursor: null }
const deniedAccess = (e: unknown) => e instanceof ApiClientError && [401, 403].includes(e.status)

async function readDetail(scope: string, id: string, signal: AbortSignal) {
  const row = specialDetail.parse(
    await requestJson(endpoint + '/' + id + '?assignment=' + scope, { signal }),
  )
  if (row.assignment_id !== scope || row.agent_id !== id) throw new Error('Wrong draft')
  return row
}

export function SpecialAgents({ csrf, denied }: Props) {
  const locale = useLocale()
  const zh = locale.startsWith('zh')
  const [position, go] = useState(beginning)
  const [page, setPage] = useState<SpecialDirectory>()
  const [failed, setFailed] = useState(false)
  const [editor, open] = useState<{ scope: string; row?: SpecialDetail }>()
  const [reading, setReading] = useState(false)
  const [message, setMessage] = useState('')
  const when = (v: string) => new Date(v).toLocaleString(locale)
  const navigate = useCallback((next: Position) => {
    open(undefined)
    setPage(undefined)
    setMessage('')
    setFailed(false)
    go({ ...next })
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (position.scope) params.set('assignment', position.scope)
    if (position.cursor) {
      params.set('at', position.cursor.at)
      params.set('after', position.cursor.after)
    }
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
    requestJson(endpoint + (params.size ? '?' + params.toString() : ''), { signal })
      .then((result) => specialDirectory.parse(result))
      .then((result) => {
        if (!controller.signal.aborted) setPage(result)
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return
        if (deniedAccess(e)) return denied()
        setFailed(true)
      })
    return () => controller.abort()
  }, [denied, position])
  const select = async (scope: string, id: string) => {
    setReading(true)
    setMessage('')
    try {
      const row = await readDetail(scope, id, AbortSignal.timeout(10000))
      open({ scope, row })
    } catch (e) {
      if (deniedAccess(e)) denied()
      else navigate(beginning)
      setMessage(zh ? '未能核对原草稿，已重查分派。' : 'Draft unavailable. Rechecking assignments.')
    } finally {
      setReading(false)
    }
  }
  const label = (a: SpecialDirectory['assignments'][number]) =>
    a.app + ' · ' + a.business_name + ' · ' + a.business_id.slice(0, 8)
  const assignment = page?.assignments.find(
    (a) => a.assignment_id === (editor?.scope || position.scope),
  )
  const title = zh ? '平台专项身份' : 'Platform special agents'
  return (
    <section
      aria-label={title}
      className="min-w-0 space-y-4 rounded-xl border p-4 text-sm wrap-anywhere sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {!editor && (
          <Button variant="outline" disabled={reading} onClick={() => navigate(beginning)}>
            {zh ? '重查分派' : 'Check assignments'}
          </Button>
        )}
      </div>
      <p className="text-muted-foreground">
        {zh
          ? '这里只登记草稿。聊天、工作、专家委托和即时编排均未开放。计划与平台预算待责任应用核验。'
          : 'Draft registration only. Chat, work, expert requests and immediate orchestration are closed. Plans and platform budgets await verification.'}
      </p>
      {message && <p role="status">{message}</p>}
      {failed ? (
        <p role="alert">{zh ? '未能核对专项分派。' : 'Could not verify appointments.'}</p>
      ) : !page ? (
        <p role="status">{zh ? '正在核对…' : 'Checking…'}</p>
      ) : !page.assignments.length ? (
        <p>{zh ? '本人暂无有效专项分派。' : 'No current specialist assignment.'}</p>
      ) : (
        <>
          {!editor && (
            <label className="block space-y-1">
              <span>{zh ? '责任应用与业务主体' : 'Responsible app and business'}</span>
              <select
                className="bg-background w-full rounded-md border p-2"
                disabled={reading}
                value={position.scope}
                onChange={(e) => navigate({ scope: e.target.value, cursor: null })}
              >
                <option value="">{zh ? '我的全部分派' : 'All my assignments'}</option>
                {page.assignments.map((a) => (
                  <option key={a.assignment_id} value={a.assignment_id}>
                    {label(a)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {assignment && (
            <p>
              {label(assignment)} · {zh ? '本人负责，有效至 ' : 'Assigned to me until '}
              {when(assignment.valid_until)}
            </p>
          )}
          {editor ? (
            <Draft
              csrf={csrf}
              denied={denied}
              scope={editor.scope}
              original={editor.row}
              back={() => navigate({ scope: editor.scope, cursor: null })}
            />
          ) : (
            <>
              {assignment ? (
                <Button
                  disabled={reading}
                  onClick={() => open({ scope: assignment.assignment_id })}
                >
                  {zh ? '新建专项草稿' : 'New platform draft'}
                </Button>
              ) : (
                <p>
                  {zh ? '选择一项分派后可新建草稿。' : 'Select an assignment to create a draft.'}
                </p>
              )}
              {!page.items.length && <p>{zh ? '暂无专项草稿。' : 'No platform drafts.'}</p>}
              <ul className="divide-y">
                {page.items.map((row) => {
                  const a = page.assignments.find((a) => a.assignment_id === row.assignment_id)
                  return (
                    <li key={row.agent_id}>
                      <button
                        type="button"
                        className="hover:bg-muted w-full space-y-1 rounded-md p-3 text-left"
                        disabled={reading}
                        onClick={() => select(row.assignment_id, row.agent_id)}
                      >
                        <span className="block font-medium">
                          {row.name} · {zh ? '草稿' : 'Draft'} v{row.revision}
                        </span>
                        <span className="text-muted-foreground block">
                          {a && label(a)} · {when(row.saved_at)}
                        </span>
                        <span className="font-mono text-xs">{row.agent_id}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <div className="flex flex-wrap gap-2">
                {position.cursor && (
                  <Button
                    variant="outline"
                    disabled={reading}
                    onClick={() => navigate({ ...position, cursor: null })}
                  >
                    {zh ? '回到首页' : 'First page'}
                  </Button>
                )}
                {page.next && (
                  <Button
                    variant="outline"
                    disabled={reading}
                    onClick={() => navigate({ ...position, cursor: page.next })}
                  >
                    {zh ? '下一页' : 'Next page'}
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

function Draft({
  scope,
  original,
  csrf,
  denied,
  back,
}: Props & { scope: string; original?: SpecialDetail; back: () => void }) {
  const zh = useLocale().startsWith('zh')
  const [row, setRow] = useState(original)
  const [input, setInput] = useState(original?.profile ?? blank)
  const [conflict, setConflict] = useState<SpecialDetail>()
  const [uncertain, setUncertain] = useState<SpecialChange>()
  const [canReplay, setReplay] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const dirty = fields.some(([key]) => input[key] !== row?.profile[key])
  const change = async (body: SpecialChange, lookup = false) => {
    if (active.current) return
    active.current = true
    setBusy(true)
    setMessage('')
    setReplay(false)
    try {
      const signal = AbortSignal.timeout(12000)
      const response = lookup
        ? await requestJson(endpoint + '/receipts/' + body.operation_id + '?assignment=' + scope, {
            signal,
          })
        : await requestJson(endpoint, { method: 'POST', body, csrfToken: csrf, signal })
      const result = specialReceipt.parse(response)
      if (
        result.operation_id !== body.operation_id ||
        result.action !== body.action ||
        result.current.assignment_id !== scope ||
        (body.action === 'edit' && body.agent_id !== result.saved.agent_id)
      )
        throw new Error('Wrong receipt')
      setUncertain(undefined)
      setConflict(undefined)
      setRow(result.current)
      setInput(result.current.profile)
      setMessage((zh ? '原请求已保存为 ' : 'Request saved as ') + 'v' + result.saved.revision)
    } catch (e) {
      if (deniedAccess(e)) return denied()
      if (
        e instanceof ApiClientError &&
        e.status === 409 &&
        body.agent_id &&
        e.problem.code === 'special_revision_conflict'
      ) {
        setUncertain(undefined)
        try {
          setConflict(await readDetail(scope, body.agent_id, AbortSignal.timeout(10000)))
        } catch (err) {
          if (deniedAccess(err)) return denied()
          setMessage(
            zh
              ? '原版本已变化，读取现版失败。输入已保留。'
              : 'Version changed. Could not load the current draft. Your input is retained.',
          )
        }
        return
      }
      if (!lookup && e instanceof ApiClientError && [400, 404, 409, 422].includes(e.status)) {
        setUncertain(undefined)
        setMessage(
          zh ? '保存被拒绝，请核对原身份和输入。' : 'Save rejected. Check the identity and fields.',
        )
        return
      }
      setUncertain(body)
      setReplay(lookup && e instanceof ApiClientError && e.status === 404)
    } finally {
      active.current = false
      setBusy(false)
    }
  }
  const submit = (copy: boolean) =>
    change({
      assignment_id: scope,
      operation_id: randomUUID(),
      expected_revision: row?.revision ?? 0,
      agent_id: row?.agent_id,
      action: copy ? 'copy' : row ? 'edit' : 'create',
      profile: copy ? undefined : input,
    })
  return (
    <form
      className="min-w-0 space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy && !uncertain && !conflict && input.name.trim() && dirty) void submit(false)
      }}
    >
      {row && (
        <div className="space-y-1">
          <h3 className="font-semibold">
            {row.name} · {zh ? '草稿' : 'Draft'} v{row.revision}
          </h3>
          <p className="font-mono text-xs">{row.agent_id}</p>
          <p>
            {zh ? '执行未开放。' : 'Execution closed.'}{' '}
            {row.missing.length > 0 &&
              (zh ? '本版缺少' : 'Missing ') +
                fields
                  .filter(([key]) => row.missing.includes(key))
                  .map((f) => f[zh ? 1 : 2])
                  .join(zh ? '、' : ', ')}
          </p>
        </div>
      )}
      <p className="text-muted-foreground">
        {zh
          ? '仅填事项说明及依据编号。请勿填写密钥、提示词或私人材料。'
          : 'Use work descriptions and reference numbers. Omit secrets, prompts and private content.'}
      </p>
      {conflict && (
        <p role="alert">
          {zh
            ? '已有新版本，请对照输入和现版。'
            : 'A newer draft exists. Compare your input with the current version.'}{' '}
          v{conflict.revision}
        </p>
      )}
      <fieldset disabled={busy || !!uncertain} className="min-w-0 space-y-3">
        {fields.map(([key, cn, en, max]) => (
          <div key={key} className={conflict ? 'grid min-w-0 gap-2 sm:grid-cols-2' : ''}>
            <label className="block min-w-0 space-y-1">
              <span>{zh ? cn : en}</span>
              <textarea
                rows={key === 'name' ? 1 : 2}
                className="bg-background block w-full rounded-md border px-3 py-2"
                required={key === 'name'}
                maxLength={max}
                value={input[key]}
                onChange={(e) => {
                  setMessage('')
                  setInput({ ...input, [key]: e.target.value })
                }}
              />
            </label>
            {conflict && (
              <p className="bg-muted rounded-md p-2 whitespace-pre-wrap">
                {zh ? '现版 ' : 'Current '}
                {conflict.profile[key] || '—'}
              </p>
            )}
          </div>
        ))}
      </fieldset>
      {message && <p role="status">{message}</p>}
      {uncertain && (
        <p role="alert">
          {canReplay
            ? zh
              ? '未查到回执，可用原号重投。'
              : 'Receipt absent. Retry under the same request ID.'
            : zh
              ? '保存结果待核，请查原回执。'
              : 'Save unconfirmed. Check the original receipt.'}{' '}
          {uncertain.operation_id}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {uncertain ? (
          <>
            <Button type="button" disabled={busy} onClick={() => change(uncertain, true)}>
              {zh ? '查原回执' : 'Check receipt'}
            </Button>
            {canReplay && (
              <Button type="button" disabled={busy} onClick={() => change(uncertain)}>
                {zh ? '原号重投' : 'Retry same request'}
              </Button>
            )}
          </>
        ) : conflict ? (
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              setRow(conflict)
              setConflict(undefined)
              setMessage(
                zh
                  ? '已切换基准，输入未提交。'
                  : 'Current version selected. Input is still unsaved.',
              )
            }}
          >
            {zh ? '保留输入，以现版为基准' : 'Keep input against current version'}
          </Button>
        ) : (
          <>
            <Button type="submit" disabled={busy || !dirty || !input.name.trim()}>
              {zh ? '保存草稿' : 'Save draft'}
            </Button>
            {row && (
              <Button
                type="button"
                variant="outline"
                disabled={busy || dirty}
                onClick={() => submit(true)}
              >
                {zh ? '复制已存版本' : 'Copy saved version'}
              </Button>
            )}
          </>
        )}
        <Button variant="outline" type="button" disabled={busy} onClick={back}>
          {zh ? '返回列表' : 'Back to list'}
        </Button>
      </div>
      {row && (
        <p className="text-muted-foreground">
          {zh
            ? '复制不带交付位置、预算、凭据、授权或记忆。'
            : 'Copies exclude delivery, budgets, credentials, permissions and memory.'}
        </p>
      )}
    </form>
  )
}
