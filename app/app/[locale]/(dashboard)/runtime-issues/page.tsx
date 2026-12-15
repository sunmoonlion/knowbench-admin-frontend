import { RuntimeIssues } from '@/components/admin/runtime-issues'
import { requireAnyRole } from '@/lib/server/auth-session'
import { rolesForPage } from '@/lib/staff-access'

export const dynamic = 'force-dynamic'

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ issue?: string }>
}) {
  const { locale } = await params
  const session = await requireAnyRole(locale, rolesForPage('runtime-issues'))
  const { issue } = await searchParams
  return <RuntimeIssues csrf={session.csrf_token} initial={issue} />
}
