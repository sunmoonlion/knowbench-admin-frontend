'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { z } from 'zod'
import { SpecialAgents } from './special-agents'
import { Button } from '@/components/ui/button'
import { cleanupActivity, platformActivity } from '@/contracts/platform-agent'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { Link } from '@/i18n/navigation'

function Reading<T>({
  name,
  title,
  schema,
  denied,
  children,
}: {
  name: 'platform-agent' | 'cleanup'
  title: string
  schema: z.ZodType<T>
  denied: () => void
  children: (row: T) => ReactNode
}) {
  const zh = useLocale().startsWith('zh')
  const [sequence, reload] = useState(0)
  const [state, setState] = useState<{ row: T } | { error: boolean }>({ error: false })
  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
    requestJson('/api/admin/v1/diagnostics/tasks/' + name, { signal })
      .then((raw) => schema.parse(raw))
      .then((row) => {
        if (!controller.signal.aborted) setState({ row })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiClientError && [401, 403].includes(error.status)) return denied()
        setState({ error: true })
      })
    return () => controller.abort()
  }, [name, schema, sequence, denied])
  const pending = 'error' in state && !state.error
  return (
    <section
      aria-label={title}
      aria-busy={pending}
      className="space-y-4 rounded-xl border p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => {
            setState({ error: false })
            reload((n) => n + 1)
          }}
        >
          {zh ? '刷新' : 'Refresh'}
        </Button>
      </div>
      {'row' in state ? (
        children(state.row)
      ) : pending ? (
        <p role="status">{zh ? '正在核对…' : 'Checking…'}</p>
      ) : (
        <p role="alert">
          {zh
            ? '本组暂时无法核实，请刷新重查。'
            : 'This reading is unavailable. Refresh to try again.'}
        </p>
      )}
    </section>
  )
}

function Figures({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid min-w-0 gap-x-5 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
      {items.map(([key, value]) => (
        <div key={key} className="min-w-0">
          <dt className="text-muted-foreground">{key}</dt>
          <dd className="mt-1 font-medium break-words tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function PlatformAgent({ csrf }: { csrf: string }) {
  const t = useTranslations('nav')
  const locale = useLocale()
  const zh = locale.startsWith('zh')
  const [blocked, setBlocked] = useState(false)
  const denied = useCallback(() => setBlocked(true), [])
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' })
  const when = (time: string) => fmt.format(new Date(time))
  const none = zh ? '无' : 'None'
  const unknown = zh ? '尚无可核回报' : 'No verified report'
  const seconds = (value: number) => (zh ? value + ' 秒' : value + ' s')
  if (blocked)
    return (
      <p role="alert">
        {zh ? '访问资格已变化，请重新核对岗位。' : 'Access changed. Check the current assignment.'}
      </p>
    )
  return (
    <div className="min-w-0 space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">{t('platformAgent')}</h1>
      <Reading
        name="platform-agent"
        title={zh ? '默认定义与运行状态' : 'Default definition and activity'}
        schema={platformActivity}
        denied={denied}
      >
        {(row) => (
          <>
            <p className="text-muted-foreground text-sm">
              {zh ? '核对时间 ' : 'Checked '}
              {when(row.checked_at)}
            </p>
            <Figures
              items={[
                [
                  zh ? '默认定义' : 'Default definition',
                  row.definition ?? (zh ? '未注册' : 'Unregistered'),
                ],
                [zh ? '当前版本' : 'Current version', row.version ?? none],
                [zh ? '保留的原版本' : 'Retained versions', row.retained.join(' · ') || none],
                [
                  zh ? '可兼容的原版本' : 'Compatible prior versions',
                  row.compatible_from.join(' · ') || none,
                ],
              ]}
            />
            <div className="space-y-3 border-t pt-4">
              <h3 className="font-medium">{zh ? '执行服务' : 'Execution service'}</h3>
              {!row.polling && (
                <p role="status" className="text-sm">
                  {zh
                    ? '尚未收到当前版本近期轮询成功的回报。'
                    : 'No recent successful poll for this version.'}
                </p>
              )}
              {row.other_versions > 0 && (
                <p className="text-sm">
                  {zh
                    ? '有执行进程的定义或版本与当前登记不一致。'
                    : 'Some processes report a different definition or version.'}
                </p>
              )}
              <Figures
                items={[
                  [
                    zh ? '最近回报（全部版本）' : 'Last report across all versions',
                    row.last_report ? when(row.last_report) : unknown,
                  ],
                  [zh ? '本版轮询成功的进程' : 'Successful polls, current processes', row.polling],
                  [zh ? '本版轮询或对账异常' : 'Poll or reconciliation errors', row.failing],
                  [zh ? '版本不符的进程' : 'Version mismatches', row.other_versions],
                  [zh ? '已过期的回报' : 'Expired reports', row.stale],
                  [
                    zh ? '本版已连接沙箱数' : 'Connected sandboxes for this version',
                    row.connections ?? unknown,
                  ],
                ]}
              />
              <p className="text-muted-foreground text-sm">
                {zh
                  ? '只统计最近成功轮询时持有租约的连接。具体沙箱和模型的可用性须回原问题核对。'
                  : 'Connections are counted at the latest successful poll under lease. Check the original issue for a specific sandbox and model.'}
              </p>
            </div>
            <div className="space-y-3 border-t pt-4">
              <h3 className="font-medium">{zh ? '工作台命令' : 'Workbench commands'}</h3>
              <Figures
                items={[
                  [zh ? '等待领取' : 'Waiting', row.waiting],
                  [
                    zh ? '最久等待' : 'Longest wait',
                    row.waiting ? seconds(row.oldest_seconds) : none,
                  ],
                  [zh ? '已领取，未确认' : 'Claimed, unconfirmed', row.claimed],
                  [zh ? '结果待核' : 'Awaiting verification', row.needs_check],
                  [zh ? '有效沙箱租约' : 'Live sandbox leases', row.live_leases],
                  [zh ? '每次最多领取' : 'Claim limit per batch', row.claim_batch],
                ]}
              />
              <p className="text-muted-foreground text-sm">
                {zh
                  ? '并行上限暂无可核记录。结果待核时请查原回执，避免重派。'
                  : 'Concurrency limit unverified. Check outstanding receipts before dispatching again.'}
              </p>
            </div>
          </>
        )}
      </Reading>
      <Reading
        name="cleanup"
        title={zh ? '计量与清理' : 'Metering and cleanup'}
        schema={cleanupActivity}
        denied={denied}
      >
        {({ queues, alert_after_seconds }) => (
          <>
            <p className="text-muted-foreground text-sm">
              {zh ? '告警等待时间 ' : 'Alert threshold '}
              {seconds(alert_after_seconds)}
            </p>
            {(['metered_scripts', 'instruction_units'] as const).map((key) => {
              const q = queues[key]
              return (
                <div key={key} className="space-y-2">
                  <h3 className="font-medium">
                    {key === 'metered_scripts'
                      ? zh
                        ? '脚本计量'
                        : 'Script metering'
                      : zh
                        ? '执行单元清理'
                        : 'Execution unit cleanup'}
                  </h3>
                  <Figures
                    items={[
                      [zh ? '待处理' : 'Pending', q.pending],
                      [
                        zh ? '最久等待' : 'Longest wait',
                        q.pending ? seconds(q.oldest_seconds) : none,
                      ],
                      [zh ? '告警' : 'Alert', q.alert ? (zh ? '已超时' : 'Overdue') : none],
                    ]}
                  />
                </div>
              )
            })}
          </>
        )}
      </Reading>
      <section className="space-y-2 rounded-xl border p-4 text-sm">
        <h2 className="text-base font-semibold">{zh ? '原工作能否续办' : 'Resuming prior work'}</h2>
        <p>
          {zh
            ? '请从本人获派的问题核对原回合、派工版本和回执。约定未变且版本兼容才可续办。'
            : 'Open an assigned issue to verify the original turn, version and receipts. Continuation requires unchanged terms and a compatible version.'}
        </p>
        <Link
          href="/runtime-issues"
          className="inline-block font-medium underline underline-offset-4"
        >
          {t('runtimeIssues')}
        </Link>
      </section>
      <SpecialAgents csrf={csrf} denied={denied} />
    </div>
  )
}
