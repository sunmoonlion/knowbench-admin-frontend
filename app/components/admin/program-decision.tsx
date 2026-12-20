'use client'

import { useState } from 'react'
import type { z } from 'zod'
import { Button } from '@/components/ui/button'
import { decisionReceipt, decisionRef, type Facts } from '@/contracts/runtime-issues'
import { randomUUID } from '@/lib/browser/random-uuid'
import { useReviewReceipt } from './review-receipt'

type Props = { data: Facts; csrf: string; zh: boolean; disabled: boolean; refresh: () => void }
type Ref = z.infer<typeof decisionRef>

export function ProgramDecision({ data, csrf, zh, disabled, refresh }: Props) {
  const id = data.summary.issue_id
  const check = data.program_check
  const path = '/api/admin/v1/runtime-issues/' + id + '/program-decisions'
  const label = (command: Ref['command']) =>
    ({
      suspend: zh ? '紧急禁用' : 'Suspend version',
      reopen: zh ? '解除平台限制' : 'Lift version restriction',
      suspend_environment: zh ? '禁用云端环境' : 'Suspend cloud environment',
      reopen_environment: zh ? '恢复云端环境' : 'Reopen cloud environment',
    })[command]
  const { submit, blocked, notice, denied } = useReviewReceipt<Ref>({
    issue: true,
    storage: 'bench.program.issue.' + data.assignment_id,
    csrf,
    schema: decisionRef,
    lookup: (ref) => path + '/' + ref.operation,
    label,
    refresh,
    matches: (ref, raw) => {
      const parsed = decisionReceipt.safeParse(raw)
      if (!parsed.success) return false
      const r = parsed.data
      return (
        r.issue_id === id &&
        r.issue_id === ref.id &&
        r.call_id === ref.call_id &&
        r.call_id === check?.receipt.call_id &&
        r.operation_id === ref.operation &&
        r.version === ref.version &&
        r.action === ref.command &&
        r.revision === ref.revision + 1 &&
        (ref.command === 'reopen' ||
          r.state === (ref.command === 'reopen_environment' ? 'active' : 'disabled'))
      )
    },
  })
  return (
    <>
      {notice}
      {check &&
        !denied &&
        check.interventions.map((offer) => (
          <DecisionForm
            key={offer.preview}
            offer={offer}
            version={check.receipt.version}
            disabled={disabled || blocked}
            zh={zh}
            label={label(offer.action)}
            confirm={async (reason) => {
              const { call_id, version } = check.receipt
              await submit(
                {
                  id,
                  operation: randomUUID(),
                  command: offer.action,
                  revision: offer.revision,
                  call_id,
                  version,
                },
                path,
                {
                  assignment_id: data.assignment_id,
                  issue_revision: data.summary.revision,
                  call_id,
                  version,
                  revision: offer.revision,
                  preview: offer.preview,
                  reason,
                },
              )
            }}
          />
        ))}
    </>
  )
}

type Offer = NonNullable<Facts['program_check']>['interventions'][number]

function DecisionForm({
  offer,
  version,
  disabled,
  zh,
  label,
  confirm,
}: {
  offer: Offer
  version: number
  disabled: boolean
  zh: boolean
  label: string
  confirm: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState('')
  const [ready, review] = useState(false)
  const i = offer.impact
  const suspend = offer.action === 'suspend' || offer.action === 'suspend_environment'
  const target = offer.fingerprint ? offer.fingerprint.slice(0, 12) : 'v' + version
  const pending = !suspend && (i.calls > 0 || i.unverified)
  return (
    <section className="grid min-w-0 gap-3 rounded-lg border p-3 text-sm wrap-anywhere">
      <h3 className="font-medium">
        {label} · {target}
      </h3>
      {offer.fingerprint && (
        <>
          <p className="font-medium">
            {zh
              ? `影响所有使用此环境的维护者，共 ${offer.versions} 个程序版本。原问题来自 v${version}。`
              : `Applies to all maintainers using this environment across ${offer.versions} program versions. Reported on v${version}.`}
          </p>
          <code className="text-xs break-all">{offer.fingerprint}</code>
        </>
      )}
      <p>
        {zh
          ? `涉及冻结引用 ${i.frozen} 项、未完任务 ${i.tasks} 项、在途调用 ${i.calls} 次、待核费用 ${i.unsettled} 笔、环境申请 ${i.requests} 份。`
          : `Frozen references ${i.frozen} · unfinished tasks ${i.tasks} · in-flight calls ${i.calls} · unsettled charges ${i.unsettled} · environment requests ${i.requests}`}
      </p>
      {i.unverified && <p>{zh ? '另有影响待核实。' : 'Some impact remains unverified.'}</p>}
      <p>
        {offer.fingerprint
          ? suspend
            ? zh
              ? '禁用后不能新选用该环境，相关程序停止新派发。请逐笔查原回执，勿重发。'
              : 'Suspension blocks new selections and dispatches. Check original receipts and avoid resubmission.'
            : zh
              ? '提交时复核此环境和所有受影响版本。程序自身的停用决定仍有效，原调用不会重发。'
              : 'This rechecks the environment and all affected versions. Separate program restrictions remain in effect. Prior calls stay stopped.'
          : suspend
            ? zh
              ? '禁用将阻止本版新派发。已派出或结果未明的调用请逐笔查原回执，勿重发。'
              : 'New dispatches will stop. Check original receipts for calls already sent or unconfirmed. Avoid resubmission.'
            : zh
              ? '提交时复核本版及原环境。解除限制不会重发旧任务。'
              : 'The version and environment will be verified before lifting the restriction. Earlier tasks will stay stopped.'}
      </p>
      {!offer.fingerprint && offer.owner_disabled && (
        <p>
          {zh
            ? '维护者已停用此版本。解除平台限制后仍保持停用。'
            : 'The maintainer has disabled this version. Lifting the restriction will leave it disabled.'}
        </p>
      )}
      {pending ? (
        <p role="status">
          {zh
            ? '请先核清在途调用及其影响。'
            : 'Resolve outstanding calls and verify their impact first.'}
        </p>
      ) : (
        <>
          <label className="grid gap-1">
            {zh ? '处置原因（请勿填写私密信息）' : 'Reason for decision (omit private information)'}
            <textarea
              className="min-h-20 w-full min-w-0 rounded-md border p-2 text-base"
              maxLength={360}
              disabled={disabled || ready}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {ready ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="min-h-11"
                variant={suspend ? 'destructive' : 'default'}
                disabled={disabled}
                onClick={() => {
                  review(false)
                  void confirm(reason.trim())
                  setReason('')
                }}
              >
                {zh ? `确认${label} ${target}` : `Confirm ${label} ${target}`}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={disabled}
                onClick={() => review(false)}
              >
                {zh ? '取消' : 'Cancel'}
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={disabled || !reason.trim()}
              onClick={() => review(true)}
            >
              {zh ? '核对处置' : 'Review decision'}
            </Button>
          )}
        </>
      )}
    </section>
  )
}
