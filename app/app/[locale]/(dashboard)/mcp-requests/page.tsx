import { McpRequests } from '@/components/admin/mcp-requests'
import { requireAnyRole } from '@/lib/server/auth-session'
import { rolesForPage } from '@/lib/staff-access'

export const dynamic = 'force-dynamic'
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const session = await requireAnyRole(locale, rolesForPage('mcp-requests'))
  return (
    <McpRequests
      csrf={session.csrf_token}
      actor={session.user.actor_id}
      roles={session.user.roles}
    />
  )
}
