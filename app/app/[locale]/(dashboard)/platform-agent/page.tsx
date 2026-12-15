import { PlatformAgent } from '@/components/admin/platform-agent'
import { requireAnyRole } from '@/lib/server/auth-session'
import { rolesForPage } from '@/lib/staff-access'

export const dynamic = 'force-dynamic'

export default async function PlatformAgentPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const session = await requireAnyRole(locale, rolesForPage('platform-agent'))
  return <PlatformAgent csrf={session.csrf_token} />
}
