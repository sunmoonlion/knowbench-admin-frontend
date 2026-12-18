'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import {
  api,
  publicOperations,
  publicLabel,
  type Service,
  type PublicOperation,
} from '@/contracts/mcp-intake'

const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-md border bg-background p-2 text-base'

export function PublicLabels({
  actor,
  csrf,
  services,
}: {
  actor: string
  csrf: string
  services: Service[]
}) {
  const t = useTranslations('publicLabels')
  const [selected, select] = useState('')
  const available = services.filter((s) => s.status === 'ready' && s.public_status === 'complete')
  const service = available.find((s) => s.service_id === selected)
  return (
    <details className="min-w-0 space-y-3 rounded-lg border px-4 text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-medium">{t('heading')}</summary>
      <p>{t('scope')}</p>
      <label className="block pb-3">
        {t('service')}
        <select
          className={input}
          value={service?.service_id ?? ''}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">{available.length ? t('choose') : t('empty')}</option>
          {available.map((s) => (
            <option key={s.service_id} value={s.service_id}>
              {s.name} · {s.provider} · v{s.revision}
            </option>
          ))}
        </select>
      </label>
      {service && (
        <Published
          key={service.service_id + service.basis}
          service={service}
          csrf={csrf}
          actor={actor}
        />
      )}
    </details>
  )
}

function Published({ service, csrf, actor }: { service: Service; csrf: string; actor: string }) {
  const t = useTranslations('publicLabels'),
    client = useQueryClient()
  const [term, type] = useState('')
  const [{ q, offset }, filter] = useState({ q: '', offset: 0 })
  const path = api + '/registry/' + encodeURIComponent(service.service_id) + '/operations'
  const base = [
    'mcp-requests',
    actor,
    'knowbench.integration',
    'public',
    service.service_id,
    service.basis,
  ]
  const page = useQuery({
    queryKey: [...base, q, offset],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        q,
        offset: String(offset),
        revision: String(service.revision),
      })
      const current = publicOperations.parse(await requestJson(path + '?' + params, { signal }))
      if (
        current.service_id !== service.service_id ||
        current.revision !== service.revision ||
        current.offset !== offset
      )
        throw new Error('Unexpected public listing')
      return current
    },
  })
  const [result, report] = useState('')
  const save = useMutation({
    retry: false,
    mutationFn: async ({ tool, wording }: { tool: PublicOperation; wording: TextFields }) => {
      if (!page.data || page.isFetching || !page.data.items.includes(tool))
        throw new Error('Check current page')
      const saved = publicLabel.parse(
        await requestJson(path + '/labels', {
          method: 'POST',
          csrfToken: csrf,
          body: {
            operation_id: randomUUID(),
            basis: page.data.listing.digest,
            revision: service.revision,
            name: tool.name,
            descriptor_digest: tool.descriptor_digest,
            label_revision: tool.label.revision,
            wording,
          },
        }),
      )
      if (saved.source !== 'reviewer' || saved.revision !== tool.label.revision + 1)
        throw new Error('Check original correction')
      return tool.name
    },
    onMutate: () => report(''),
    onSuccess: (name) => report(t('saved', { name })),
    onError: () => report(t('uncertain')),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: base })
    },
  })
  const rows = page.data,
    busy = page.isFetching || save.isPending
  return (
    <section className="space-y-3 pb-4">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          filter({ q: term.trim(), offset: 0 })
          report('')
        }}
      >
        <label className="min-w-0 grow">
          {t('find')}
          <input
            type="search"
            className={input}
            value={term}
            maxLength={110}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <Button className="min-h-11" type="submit" disabled={busy}>
          {t('search')}
        </Button>
        <Button
          className="min-h-11"
          type="button"
          disabled={busy}
          variant="outline"
          onClick={() => {
            type('')
            filter({ q: '', offset: 0 })
          }}
        >
          {t('clear')}
        </Button>
      </form>
      {result && <p role="status">{result}</p>}
      {page.isError ? (
        <p role="alert">{t('unavailable')}</p>
      ) : rows ? (
        <>
          <p role="status">{t('count', { count: rows.total })}</p>
          {rows.items.map((tool) => (
            <PublicEntry
              key={tool.descriptor_digest + tool.label.revision}
              tool={tool}
              busy={busy}
              submit={(wording) => save.mutate({ tool, wording })}
            />
          ))}
          <div className="flex flex-wrap gap-3">
            {offset > 0 && (
              <Button
                className="min-h-11"
                disabled={busy}
                onClick={() => filter({ q, offset: Math.max(0, offset - 10) })}
              >
                {t('previous')}
              </Button>
            )}
            {offset + 10 < rows.total && (
              <Button
                className="min-h-11"
                disabled={busy}
                onClick={() => filter({ q, offset: offset + 10 })}
              >
                {t('next')}
              </Button>
            )}
          </div>
        </>
      ) : (
        <p role="status">{t('loading')}</p>
      )}
    </section>
  )
}

type TextFields = NonNullable<PublicOperation['label']['wording']>
const limits = { title: 100, purpose: 280, category: 80 } as const

function PublicEntry({
  tool,
  busy,
  submit,
}: {
  tool: PublicOperation
  busy: boolean
  submit: (v: TextFields) => void
}) {
  const t = useTranslations('publicLabels')
  const [draft, edit] = useState<TextFields | null>(null)
  const { name, label, reviewed } = tool
  return (
    <article className="space-y-2 border-t pt-3">
      <h4 className="font-medium">
        {label.wording?.title ?? name} · {t(label.source)}
      </h4>
      {label.wording && (
        <p>
          {label.wording.purpose} · {label.wording.category || t('ungrouped')}
        </p>
      )}
      <p className="text-muted-foreground">
        {t('original')} <code>{name}</code>
      </p>
      {tool.description && <p className="whitespace-pre-wrap">{tool.description}</p>}
      <p>{t(reviewed?.effect ?? 'unknown')}</p>
      {draft ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && draft.title.trim()) {
              submit(draft)
              edit(null)
            }
          }}
        >
          {(Object.keys(limits) as (keyof TextFields)[]).map((key) => (
            <label className="block" key={key}>
              {t(key)}
              <input
                className={input}
                maxLength={limits[key]}
                required={key === 'title'}
                disabled={busy}
                value={draft[key]}
                onChange={(e) => edit({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" type="submit" disabled={busy || !draft.title.trim()}>
              {t('save')}
            </Button>
            <Button className="min-h-11" type="button" variant="outline" onClick={() => edit(null)}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          className="min-h-11"
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            edit(
              label.wording ?? { title: name.length <= 100 ? name : '', category: '', purpose: '' },
            )
          }
        >
          {t('edit')}
        </Button>
      )}
    </article>
  )
}
