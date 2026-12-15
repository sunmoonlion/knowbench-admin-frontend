import { describe, expect, it } from 'vitest'
import { filterNavigationByRoles, findNavigationItem } from '@/lib/navigation'

describe('admin navigation', () => {
  it('uses the same metadata for role filtering and locale-aware route matching', () => {
    for (const jobs of [[], ['admin'], ['operator'], ['admin', 'operator']]) {
      expect(filterNavigationByRoles(jobs).map((item) => item.key)).toEqual([
        'dashboard',
        'settings',
      ])
    }
    expect(findNavigationItem('/zh-CN/reference/details')).toBeUndefined()
    expect(findNavigationItem('/en/rich-reference')).toBeUndefined()
    expect(findNavigationItem('/zh-CN/research/runtime')).toBeUndefined()
    expect(filterNavigationByRoles(['knowbench.runtime']).map((item) => item.path)).toEqual([
      '/dashboard',
      '/runtime-issues',
      '/platform-agent',
      '/settings',
    ])
    expect(findNavigationItem('/zh-CN/platform-agent')?.key).toBe('platform-agent')
    for (const roles of [
      ['knowbench.integration'],
      ['knowbench.operations'],
      ['knowbench.runtime', 'knowbench.integration'],
    ]) {
      expect(filterNavigationByRoles(roles).some((x) => x.key === 'platform-agent')).toBe(false)
    }
    expect(findNavigationItem('/en/settings')?.key).toBe('settings')
    expect(findNavigationItem('/zh-CN/workbench/missing-data')).toBeUndefined()
  })
})
