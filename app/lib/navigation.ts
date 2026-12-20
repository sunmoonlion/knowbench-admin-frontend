import { rolesForPage } from './staff-access'
import { Activity, Boxes, Gauge, Inbox, Settings, type LucideIcon } from 'lucide-react'

export type AdminNavigationItem = {
  key: string
  path: string
  labelKey:
    | 'dashboard'
    | 'settings'
    | 'runtimeIssues'
    | 'platformAgent'
    | 'mcpRequests'
    | 'environments'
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
    key: 'mcp-requests',
    path: '/mcp-requests',
    labelKey: 'mcpRequests',
    icon: Inbox,
    requiredRoles: rolesForPage('mcp-requests'),
  },
  {
    key: 'program-environments',
    path: '/program-environments',
    labelKey: 'environments',
    icon: Boxes,
    requiredRoles: rolesForPage('program-environments'),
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
