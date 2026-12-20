import type { Facts } from '@/contracts/runtime-issues'
import { ProgramReceipt } from '@/components/issue-evidence/program-receipt'

const eligibility = {
  environment_suspended: [
    '此版本使用的云端环境已禁用。请逐笔核对已发出的调用，勿重发。',
    'The cloud environment for this version is suspended. Check original receipts for dispatched calls. Avoid resubmission.',
  ],
  suspended: [
    '平台已紧急禁用本版。已发出的调用须按原回执核实。维护者不能自行解除平台限制。',
    'The platform has suspended this version. Check existing calls by their original receipt. Only the platform can lift this restriction.',
  ],
  method: [
    '原用户仍可在原方法中引用本版。启动前须另核环境和本次授权。',
    'The original user can still reference this version through the original method. Environment and authorization checks still apply.',
  ],
  eligible: [
    '原用户仍有本版直调资格。启动前须另核环境和本次授权。',
    'The original user remains eligible for direct use. Environment and authorization checks still apply.',
  ],
  withdrawn: [
    '本版已撤下。请由维护者核对原绑定。',
    'Withdrawn. Ask the maintainer to review the original binding.',
  ],
  disabled: [
    '本版已停用。请由维护者核对状态。',
    'Disabled. Ask the maintainer to review its state.',
  ],
  environment: [
    '当前环境使用资格不符。请原用户核对执行环境。',
    'Ask the original user to check their environment access.',
  ],
  unverified: [
    '当前资格待核实。请在原工作核对授权。',
    'Current eligibility is unverified. Check access in the original work.',
  ],
}

export function ProgramRecheck({ check, zh }: { check: Facts['program_check']; zh: boolean }) {
  return (
    <section className="grid min-w-0 gap-2 rounded-lg border p-3">
      <h3 className="font-medium">{zh ? '原程序当前核查' : 'Current program check'}</h3>
      {check ? (
        <>
          <time className="text-muted-foreground" dateTime={check.checked_at}>
            {new Date(check.checked_at).toLocaleString(zh ? 'zh-CN' : 'en')}
          </time>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm wrap-anywhere">
            <ProgramReceipt value={check.receipt} zh={zh} />
          </dl>
          <p>{eligibility[check.access][zh ? 0 : 1]}</p>
          {check.receipt.result === 'unverified' && (
            <p>
              {zh ? '请按原调用号查证，勿重发。' : 'Check the original call without resubmitting.'}
            </p>
          )}
        </>
      ) : (
        <p role="status">
          {zh
            ? '当前无法核实原程序。请保留报告时的记录，勿重发。'
            : 'The original call cannot be verified. Retain the reported evidence and avoid resubmission.'}
        </p>
      )}
    </section>
  )
}
