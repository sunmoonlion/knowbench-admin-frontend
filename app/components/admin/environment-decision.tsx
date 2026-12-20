'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { api, reviewers, type Item, type Action } from '@/contracts/program-environments'
import { requestJson } from '@/lib/api/client'

export function EnvironmentDecision({
  row,
  scope,
  blocked,
  send,
}: {
  row: Item
  scope: string[]
  blocked: boolean
  send: (command: Action, fields: Record<string, string>) => Promise<void>
}) {
  const t = useTranslations('environments')
  const [mode, choose] = useState<Action | null>(null)
  const [reason, edit] = useState('')
  const [target, select] = useState('')
  const people = useQuery({
    queryKey: [...scope, 'reviewers', row.request_id, row.revision],
    enabled: mode === 'transfer',
    queryFn: async ({ signal }) =>
      reviewers.parse(await requestJson(api + '/' + row.request_id + '/reviewers', { signal })),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  })
  if (!mode)
    return (
      <div className="flex flex-wrap gap-2">
        {row.actions.map((command) => (
          <Button
            key={command}
            className="min-h-11"
            disabled={blocked}
            variant={
              command === 'decline' ? 'destructive' : command === 'transfer' ? 'outline' : 'default'
            }
            onClick={() => choose(command)}
          >
            {t(command)}
          </Button>
        ))}
      </div>
    )
  const ready =
    mode === 'transfer'
      ? !people.isError && !people.isFetching && people.data?.some((p) => p.actor_id === target)
      : mode === 'decline'
        ? !!reason.trim()
        : mode === 'verify'
          ? !!row.result
          : true
  return (
    <form
      className="min-w-0 space-y-3 border-t pt-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready || blocked || !row.actions.includes(mode)) return
        const fields: Record<string, string> = {}
        if (mode === 'transfer') fields.target = target
        if (mode === 'decline') fields.public_reason = reason.trim()
        if (mode === 'verify' && row.result) fields.check_id = row.result.check_id
        void send(mode, fields)
      }}
    >
      <h4 className="font-semibold">{t(mode)}</h4>
      <p>{t(`confirm.${mode}`)}</p>
      {mode === 'decline' && (
        <label className="block">
          {t('reason')}
          <textarea
            className="mt-1 block min-h-28 w-full rounded-md border p-2 text-base"
            required
            maxLength={1000}
            value={reason}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
      )}
      {mode === 'transfer' && (
        <>
          {people.isFetching ? (
            <p role="status">{t('loading')}</p>
          ) : people.isError ? (
            <p role="alert">{t('failed')}</p>
          ) : people.data?.length ? (
            <label className="block">
              {t('target')}
              <select
                required
                className="bg-background mt-1 block min-h-11 w-full rounded-md border p-2 text-base"
                value={target}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">{t('choose')}</option>
                {people.data.map((p) => (
                  <option value={p.actor_id} key={p.actor_id}>
                    {p.name} · {p.actor_id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>{t('noPeers')}</p>
          )}
          <Button
            type="button"
            className="min-h-11"
            variant="outline"
            disabled={people.isFetching}
            onClick={() => void people.refetch()}
          >
            {t('refreshPeers')}
          </Button>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11" type="submit" disabled={blocked || !ready}>
          {t('submit', { action: t(mode) })}
        </Button>
        <Button
          className="min-h-11"
          type="button"
          variant="outline"
          disabled={blocked}
          onClick={() => {
            choose(null)
            edit('')
            select('')
          }}
        >
          {t('cancel')}
        </Button>
      </div>
    </form>
  )
}
