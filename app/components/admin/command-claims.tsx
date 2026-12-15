import type { CommandClaims } from '@/contracts/runtime-issues'
import { Button } from '@/components/ui/button'

const states = {
  claimed: ['已领取，未见开始派发', 'Claimed. No dispatch start recorded.'],
  dispatching: ['已开始派发，结果待核', 'Dispatch started. Outcome unverified.'],
  requeued: ['派发前回队', 'Returned to queue before dispatch'],
  confirmed: ['命令已确认，回合结果另核', 'Command confirmed. Check turn outcome separately.'],
  cancelled: ['实际发出前已取消', 'Cancelled before sending'],
  check: ['结果待核，请查原回执', 'Unresolved. Check the original receipt.'],
}
const replies = {
  received: ['已核到回合受理', 'Turn acknowledgement verified'],
  unknown: ['尚未核到回合受理', 'Turn acknowledgement unverified'],
  ambiguous: [
    '受理依据不唯一或不完整，请查原记录',
    'Ambiguous or incomplete acknowledgement. Check the original record.',
  ],
}
export function ClaimHistory({
  claims,
  zh,
  busy,
  load,
}: {
  claims: CommandClaims
  zh: boolean
  busy: boolean
  load: (before?: number) => void
}) {
  const index = zh ? 0 : 1
  const when = (value: string) => new Date(value).toLocaleString(zh ? 'zh-CN' : 'en')
  const title = zh ? '原命令领取记录' : 'Original command claims'
  const before = claims.before
  return (
    <section aria-label={title} className="mt-3 min-w-0 space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-medium">{title}</h4>
        <span>{replies[claims.acknowledgement][index]}</span>
      </div>
      <p className="text-muted-foreground">
        {zh
          ? '按领取倒序。领取次数不能用来计算模型调用或费用。'
          : 'Newest claims first. Claim counts cannot establish model use or charges.'}
        {!claims.since_submission &&
          (zh
            ? '旧记录不完整，编号从开始留存时计算。'
            : ' Older history is incomplete. Numbers start when recording began.')}
      </p>
      {claims.since_submission && !claims.items.length && (
        <p>{zh ? '尚无领取记录。' : 'No claim recorded.'}</p>
      )}
      <ol className="divide-y">
        {claims.items.map((item) => (
          <li key={item.ordinal} className="min-w-0 space-y-1 py-2 wrap-anywhere">
            <p className="font-medium">
              #{item.ordinal} ·{' '}
              {item.recovered_at && item.state === 'check'
                ? zh
                  ? '派发结束时结果待核'
                  : 'Unverified at claim closure'
                : states[item.state][index]}
            </p>
            {item.changed_generation !== null && (
              <p>
                {item.changed_generation
                  ? zh
                    ? '与上次领取相比，租约代次已变化。'
                    : 'The lease generation changed since the previous claim.'
                  : zh
                    ? '与上次领取使用同一租约代次。'
                    : 'Same lease generation as the previous claim.'}
              </p>
            )}
            <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
              <span>
                {zh ? '领取 ' : 'Claimed '}
                {when(item.claimed_at)}
              </span>
              {item.dispatch_started_at && (
                <span>
                  {zh ? '开始派发 ' : 'Dispatch started '}
                  {when(item.dispatch_started_at)}
                </span>
              )}
              {item.closed_at && (
                <span>
                  {zh ? '本次领取结束 ' : 'Claim closed '}
                  {when(item.closed_at)}
                </span>
              )}
              {item.recovered_at && item.state === 'check' && (
                <span>
                  {zh ? '从原会话核回回复 ' : 'Reply verified from the original thread '}
                  {when(item.recovered_at)}
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {before !== null && (
          <Button variant="outline" disabled={busy} onClick={() => load(before)}>
            {zh ? '更早的领取' : 'Earlier claims'}
          </Button>
        )}
        {claims.items.length > 0 && (
          <Button variant="outline" disabled={busy} onClick={() => load()}>
            {zh ? '查最新领取' : 'Latest claims'}
          </Button>
        )}
      </div>
    </section>
  )
}
