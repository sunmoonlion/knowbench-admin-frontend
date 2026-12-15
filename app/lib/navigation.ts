import { rolesForPage } from './staff-access'
import { Activity, Gauge, Library, Settings, type LucideIcon } from 'lucide-react'

export type AdminNavigationItem = {
  key: string
  path: string
  labelKey: 'dashboard' | 'settings' | 'runtimeIssues' | 'platformAgent' | 'methodSkillCenter'
  icon: LucideIcon
  requiredRoles?: readonly string[]
  pinned?: boolean
}

export const adminNavigation: readonly AdminNavigationItem[] = [
  {
    key: 'dashboard',
    path: '/dashboard',
    labelKey: 'dashboard',
    icon: Gauge,
    pinned: true,
  },
  {
    key: 'runtime-issues',
    path: '/runtime-issues',
    labelKey: 'runtimeIssues',
    icon: Gauge,
    requiredRoles: rolesForPage('runtime-issues'),
  },
  {
    key: 'platform-agent',
    path: '/platform-agent',
    labelKey: 'platformAgent',
    icon: Activity,
    requiredRoles: rolesForPage('platform-agent'),
  },
  {
    key: 'method-skill-center',
    path: '/method-skill-center',
    labelKey: 'methodSkillCenter',
    icon: Library,
    requiredRoles: rolesForPage('method-skill-center'),
  },
  {
    key: 'settings',
    path: '/settings',
    labelKey: 'settings',
    icon: Settings,
  },
]

export function filterNavigationByRoles(
  roles: readonly string[],
  items: readonly AdminNavigationItem[] = adminNavigation,
) {
  const roleSet = new Set(roles.length === 1 ? roles : [])
  return items.filter(
    (item) => !item.requiredRoles || item.requiredRoles.some((role) => roleSet.has(role)),
  )
}

export function findNavigationItem(pathname: string) {
  const pathWithoutLocale = pathname.replace(/^\/(?:en|zh-CN)(?=\/|$)/, '') || '/'
  return adminNavigation.find(
    (item) =>
      pathWithoutLocale === item.path ||
      (item.path !== '/dashboard' && pathWithoutLocale.startsWith(`${item.path}/`)),
  )
}
