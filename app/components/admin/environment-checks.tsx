'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import {
  api,
  builds,
  checked,
  checking,
  type Checking,
  type Image,
} from '@/contracts/program-environments'
import { useReviewReceipt } from './review-receipt'

const path = api + '/checks'

export function ImageDetails({ image }: { image: Image }) {
  const t = useTranslations('environments')
  return (
    <>
      <p>{t('image', { version: image.version })}</p>
      <code className="block">{image.image_digest}</code>
      <p>{image.dependencies.join(' · ') || t('none')}</p>
    </>
  )
}

export function EnvironmentChecks({ actor, csrf }: { actor: string; csrf: string }) {
  const t = useTranslations('environments')
  const locale = useLocale()
  const [review, select] = useState('')
  const { blocked, notice, denied, submit } = useReviewReceipt<Checking>({
    csrf,
    schema: checking,
    storage: 'bench.environment.check.' + actor,
    label: () => t('check'),
    lookup: (ref) => path + '/receipts/' + ref.operation,
    matches(ref, raw) {
      const receipt = checked.parse(raw)
      return (
        receipt.operation_id === ref.operation &&
        receipt.preparation_id === ref.id &&
        receipt.revision === ref.revision
      )
    },
    refresh() {
      select('')
      void query.refetch()
    },
  })
  const query = useQuery({
    queryKey: ['environment-checks', actor],
    queryFn: async ({ signal }) => builds.parse(await requestJson(path, { signal })),
    enabled: !denied,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchInterval: (q) =>
      !q.state.error &&
      q.state.data?.some(({ latest }) => latest && ['checking', 'cleaning'].includes(latest.state))
        ? 6000
        : false,
  })
  const items = denied || query.isError ? undefined : query.data
  return (
    <section
      className="my-6 min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]"
      aria-label={t('checks')}
    >
      <h2 className="text-xl font-semibold">{t('checks')}</h2>
      <p>{t('checkScope')}</p>
      {notice}
      {!denied && (
        <Button
          className="min-h-11"
          variant="outline"
          disabled={query.isFetching}
          onClick={() => {
            select('')
            void query.refetch()
          }}
        >
          {t('refreshChecks')}
        </Button>
      )}
      {denied || query.isError ? (
        <p role="alert">{t('failed')}</p>
      ) : !items ? (
        <p role="status">{t('loading')}</p>
      ) : !items.length ? (
        <p>{t('noChecks')}</p>
      ) : null}
      {items?.map((row) => {
        const id = row.preparation_id
        const latest = row.latest
        const revision = (latest?.revision ?? 0) + 1
        const key = id + row.grant_digest + revision
        const available = !latest || latest.state === 'failed'
        return (
          <article key={key} className="min-w-0 space-y-3 rounded-lg border p-4">
            <h3 className="font-semibold">{t('preparation', { id })}</h3>
            <p>{t('requested', { version: row.environment.version })}</p>
            <p>{t('expires', { time: new Date(row.expires_at).toLocaleString(locale) })}</p>
            <ImageDetails image={row.image} />
            {latest && (
              <div className="space-y-2 border-t pt-2">
                <p>{t('attempt', { id: latest.check_id, revision: latest.revision })}</p>
                <p role="status">{t(`checkState.${latest.state}`)}</p>
                {latest.image.image_digest !== row.image.image_digest && (
                  <ImageDetails image={latest.image} />
                )}
                {latest.reason && (
                  <p>
                    {t('cause', {
                      reason: t.has(`reasons.${latest.reason}`)
                        ? t(`reasons.${latest.reason}`)
                        : t('unknownReason'),
                    })}
                  </p>
                )}
              </div>
            )}
            {available &&
              (review === key ? (
                <div className="space-y-2">
                  <p>{t('confirmCheck')}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      className="min-h-11"
                      disabled={blocked || query.isFetching}
                      onClick={() =>
                        void submit(
                          { id, command: 'check', revision, operation: randomUUID() },
                          path + '/' + id,
                          { revision, grant_digest: row.grant_digest },
                        )
                      }
                    >
                      {t('submit', { action: t('check') })}
                    </Button>
                    <Button variant="outline" className="min-h-11" onClick={() => select('')}>
                      {t('cancel')}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  className="min-h-11"
                  disabled={blocked || query.isFetching}
                  onClick={() => select(key)}
                >
                  {t('check')}
                </Button>
              ))}
          </article>
        )
      })}
    </section>
  )
}
