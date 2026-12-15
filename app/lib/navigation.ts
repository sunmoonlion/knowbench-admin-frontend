import { rolesForPage } from './staff-access'
import { Gauge, Cpu, Library, Settings, type LucideIcon } from 'lucide-react'

export type AdminNavigationItem = {
  key: string
  path: string
  labelKey: 'dashboard' | 'settings' | 'runtimeIssues' | 'researchRuntime' | 'methodSkillCenter'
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
    key: 'research-runtime',
    path: '/research/runtime',
    labelKey: 'researchRuntime',
    icon: Cpu,
    requiredRoles: rolesForPage('research-runtime'),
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
