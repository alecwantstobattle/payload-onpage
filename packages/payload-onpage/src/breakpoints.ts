import type { OnpageBreakpoint } from './types'

export const defaultBreakpoints: OnpageBreakpoint[] = [
  { name: 'desktop', label: 'Desktop', width: 1440, height: 900 },
  { name: 'tablet', label: 'Tablet', width: 768, height: 1024 },
  { name: 'mobile', label: 'Mobile', width: 375, height: 667 },
]

const reserved = new Set(['responsive', 'custom'])

export function assertValidBreakpoints(breakpoints: OnpageBreakpoint[]): void {
  const seen = new Set<string>()
  for (const bp of breakpoints) {
    if (reserved.has(bp.name)) {
      throw new Error(`payload-onpage: breakpoint name "${bp.name}" is reserved.`)
    }
    if (seen.has(bp.name)) {
      throw new Error(`payload-onpage: breakpoint name "${bp.name}" is used more than once.`)
    }
    if (!(bp.width > 0) || !(bp.height > 0)) {
      throw new Error(`payload-onpage: breakpoint "${bp.name}" needs a positive width and height.`)
    }
    seen.add(bp.name)
  }
}
