import { ProgramEnvironments } from '@/components/admin/program-environments'
import { McpRequests } from '@/components/admin/mcp-requests'
import { RuntimeIssues } from '@/components/admin/runtime-issues'
import { canPerform } from '@/lib/staff-access'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { LogoutButton } from '@/components/auth/logout-button'
import { requireBrowserSession } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta')

  return {
    title: t('workspaceTitle'),
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const session = await requireBrowserSession(locale)
  const t = await getTranslations('auth')
  const tNav = await getTranslations('nav')

  return (
    <div data-route-class="authenticated-workspace">
      <div className="admin-page-heading">
        <h1 className="text-2xl font-semibold tracking-tight">{tNav('dashboard')}</h1>
        <p className="text-muted-foreground mt-2">{t('dashboardWelcome')}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {t('signedInAs', {
            name: session.user.display_name ?? session.user.email ?? session.user.actor_id,
          })}
        </p>
      </div>
      {canPerform(session.user.roles, 'environment_panel') && (
        <ProgramEnvironments
          csrf={session.csrf_token}
          actor={session.user.actor_id}
          roles={session.user.roles}
        />
      )}
      {canPerform(session.user.roles, 'intake_desk') && (
        <McpRequests
          csrf={session.csrf_token}
          actor={session.user.actor_id}
          roles={session.user.roles}
        />
      )}
      {canPerform(session.user.roles, 'runtime_queue') ? (
        <RuntimeIssues csrf={session.csrf_token} />
      ) : null}
      <div className="mt-6">
        <LogoutButton
          csrfToken={session.csrf_token}
          locale={locale}
          label={t('logout')}
          errorLabel={t('logoutFailed')}
        />
      </div>
    </div>
  )
}
