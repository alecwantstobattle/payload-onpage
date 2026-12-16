/**
 * The DOM contract between `<RenderBlocks>` (which writes these attributes) and the Bridge (which
 * reads them). Changing a name here is a breaking change for pages rendered by older versions.
 */

/** On each Block's wrapper: the Block's Path. */
export const BLOCK_ATTR = 'data-onpage-block'
/** On each Block's wrapper: its block type slug. */
export const BLOCK_TYPE_ATTR = 'data-onpage-block-type'
/** On each Drop Zone (a rendered blocks field): the field's Path. */
export const DROP_ZONE_ATTR = 'data-onpage-drop-zone'
/** On each Drop Zone: the block types it accepts, space-separated. */
export const ALLOWED_ATTR = 'data-onpage-allowed'
/** On an element that displays a field's value (a Field Marker): the field's Path. */
export const FIELD_ATTR = 'data-onpage-field'

export function blockMarker(path: string, blockType: string) {
  return { [BLOCK_ATTR]: path, [BLOCK_TYPE_ATTR]: blockType }
}

export function dropZoneMarker(path: string, allowedBlocks: readonly string[]) {
  return { [ALLOWED_ATTR]: allowedBlocks.join(' '), [DROP_ZONE_ATTR]: path }
}

export function fieldMarker(path: string) {
  return { [FIELD_ATTR]: path }
}

/** The innermost Field Marker containing `target`, if any. */
export function closestField(target: EventTarget | null): HTMLElement | null {
  const element =
    target && typeof (target as Element).closest === 'function'
      ? (target as Element)
      : ((target as Node | null)?.parentElement ?? null)
  return (element?.closest(`[${FIELD_ATTR}]`) as HTMLElement | null) ?? null
}

/**
 * The text a Field Marker shows, if it can be edited in place: the element must hold exactly one
 * text node (what React renders for `<h2 {...field(path)}>{heading}</h2>`), so typing edits that
 * node and React can still update it after a refresh. Null for empty elements and for elements
 * with other content (child elements, several text nodes).
 */
export function markerText(element: Element): null | string {
  const nodes = element.childNodes
  return nodes.length === 1 && nodes[0]!.nodeType === 3 ? (nodes[0]!.nodeValue ?? '') : null
}

/** The innermost Block containing `target`, if any. */
export function closestBlock(target: EventTarget | null): HTMLElement | null {
  const element =
    target && typeof (target as Element).closest === 'function'
      ? (target as Element)
      : ((target as Node | null)?.parentElement ?? null)
  return (element?.closest(`[${BLOCK_ATTR}]`) as HTMLElement | null) ?? null
}

/** The Block rendered for `path`, if it is on the page. */
export function findBlock(root: ParentNode, path: string): HTMLElement | null {
  for (const element of root.querySelectorAll<HTMLElement>(`[${BLOCK_ATTR}]`)) {
    if (element.getAttribute(BLOCK_ATTR) === path) {
      return element
    }
  }
  return null
}

/** The Drop Zone rendered for the blocks field at `path`, if it is on the page. */
export function findDropZone(root: ParentNode, path: string): HTMLElement | null {
  for (const element of root.querySelectorAll<HTMLElement>(`[${DROP_ZONE_ATTR}]`)) {
    if (element.getAttribute(DROP_ZONE_ATTR) === path) {
      return element
    }
  }
  return null
}

/** Every Drop Zone on the page. */
export function dropZones(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[${DROP_ZONE_ATTR}]`)]
}

/** The Blocks that belong to `zone` itself, in order — not those of Drop Zones nested in them. */
export function blocksOf(zone: Element): HTMLElement[] {
  return [...zone.querySelectorAll<HTMLElement>(`[${BLOCK_ATTR}]`)].filter(
    (block) => block.parentElement?.closest(`[${DROP_ZONE_ATTR}]`) === zone,
  )
}
