'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { Button } from '@/components/ui/button'

type Reference = { id: string; operation: string; command: string; revision: number }
type Options<T extends Reference> = {
  issue?: boolean
  storage: string
  csrf: string
  schema: { parse: (input: unknown) => T }
  label: (command: T['command']) => string
  lookup: (ref: T) => string
  matches: (ref: T, result: unknown) => boolean
  refresh: () => void
}

// Only the reference survives a reload. Recovery can never reconstruct a POST.
export function useReviewReceipt<T extends Reference>({
  issue = false,
  storage,
  csrf,
  schema,
  label,
  lookup,
  matches,
  refresh,
}: Options<T>) {
  const t = useTranslations('reviewReceipt')
  const [busy, setBusy] = useState(true)
  const [unresolved, hold] = useState<T | null>(null)
  const [feedback, report] = useState('')
  const [denied, deny] = useState(false)
  const sending = useRef(false)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storage)
      hold(raw === null ? null : schema.parse(JSON.parse(raw)))
      setBusy(false)
    } catch {
      report(t('storage'))
    }
  }, [storage, schema, t])
  function finish() {
    sessionStorage.removeItem(storage)
    hold(null)
    refresh()
  }
  function confirm(ref: T, result: unknown) {
    if (!matches(ref, result)) throw new Error('Unexpected decision receipt')
    finish()
    report(t(issue ? 'issueRecorded' : 'recorded', { action: label(ref.command), id: ref.id }))
  }
  async function recover(ref: T) {
    if (busy || sending.current) return
    sending.current = true
    setBusy(true)
    try {
      confirm(ref, await requestJson(lookup(ref)))
    } catch (e) {
      if (e instanceof ApiClientError && [401, 403].includes(e.status)) deny(true)
      report(t('unknownReceipt'))
    } finally {
      setBusy(false)
      sending.current = false
    }
  }
  const blocked = busy || !!unresolved || denied
  async function submit(ref: T, path: string, body: Record<string, unknown>) {
    if (blocked || sending.current) return
    sending.current = true
    setBusy(true)
    try {
      try {
        const prior = sessionStorage.getItem(storage)
        if (prior !== null) {
          hold(schema.parse(JSON.parse(prior)))
          return
        }
        sessionStorage.setItem(storage, JSON.stringify(schema.parse(ref)))
      } catch {
        report(t('storage'))
        return
      }
      hold(ref)
      report('')
      const result = await requestJson(path, {
        method: 'POST',
        csrfToken: csrf,
        body: { ...body, operation_id: ref.operation, action: ref.command },
      })
      confirm(ref, result)
    } catch (e) {
      if (e instanceof ApiClientError && [400, 401, 403, 404, 409, 422].includes(e.status)) {
        finish()
        if (e.status === 401 || e.status === 403) deny(true)
        report(
          t(
            e.status === 409 || e.status === 404
              ? issue
                ? 'issueConflict'
                : 'conflict'
              : e.status === 422
                ? 'invalid'
                : 'denied',
          ),
        )
      } else report(t('unknownReceipt'))
    } finally {
      setBusy(false)
      sending.current = false
    }
  }
  const notice = (
    <>
      {feedback && <p role="status">{feedback}</p>}
      {unresolved && !denied && (
        <div
          className="min-w-0 space-y-3 rounded-lg border p-4 text-sm [overflow-wrap:anywhere]"
          role="alert"
        >
          <p>{t(issue ? 'issuePending' : 'pendingCheck', { id: unresolved.id })}</p>
          <Button className="min-h-11" disabled={busy} onClick={() => recover(unresolved)}>
            {t('checkReceipt')}
          </Button>
        </div>
      )}
    </>
  )
  return { blocked, submit, report, notice, denied }
}
