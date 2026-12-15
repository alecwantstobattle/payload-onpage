import type { JSXElementConstructor } from 'react'

import { blockMarker, dropZoneMarker } from '../markers'
import { joinPath } from '../path'

/** The minimum shape of a Block as Payload returns it. */
export type BlockData = { blockType: string; id?: null | string }

/** What `<RenderBlocks>` passes to each block component, on top of the Block's own data. */
export type BlockRenderProps = {
  /**
   * The Block's Path, e.g. `layout.2`. Pass it on to nested `<RenderBlocks>` so their Blocks
   * get Paths too: `<RenderBlocks path={`${blockPath}.columns.${i}.blocks`} … />`.
   */
  blockPath: string
}

/** One component per block type, keyed by slug. Server and client components both work. */
export type BlockComponents<B extends BlockData, P extends object = object> = {
  [K in B['blockType']]?: JSXElementConstructor<BlockRenderProps & Extract<B, { blockType: K }> & P>
}

export type RenderBlocksProps<B extends BlockData, P extends object = object> = {
  /** Block types this blocks field accepts. Defaults to the keys of `components`. */
  allowedBlocks?: readonly string[]
  /** Class for each Block's wrapper element. */
  blockClassName?: string
  /** Extra props passed to every block component. */
  blockProps?: P
  /** The blocks field's value. */
  blocks: B[] | null | undefined
  /** Class for the Drop Zone element that contains the Blocks. */
  className?: string
  components: BlockComponents<B, P>
  /** The blocks field's Path: `layout`, or `${blockPath}.columns.0.blocks` when nested. */
  path: string
}

/**
 * Renders a blocks field and marks it for the editor: each Block's wrapper carries its Path and
 * type, and the container is marked as a Drop Zone. Works as a server component. The markers are
 * inert data attributes; nothing editor-related loads unless the Bridge is running.
 */
export function RenderBlocks<B extends BlockData, P extends object = object>({
  allowedBlocks,
  blockClassName,
  blockProps,
  blocks,
  className,
  components,
  path,
}: RenderBlocksProps<B, P>) {
  const allowed = allowedBlocks ?? Object.keys(components)
  return (
    <div className={className} {...dropZoneMarker(path, allowed)}>
      {(blocks ?? []).map((block, index) => {
        const Component = components[block.blockType as B['blockType']] as
          JSXElementConstructor<BlockRenderProps & P & B> | undefined
        if (!Component) {
          return null
        }
        const blockPath = joinPath(path, index)
        return (
          <div
            className={blockClassName}
            key={block.id ?? index}
            {...blockMarker(blockPath, block.blockType)}
          >
            <Component {...(blockProps as P)} {...block} blockPath={blockPath} />
          </div>
        )
      })}
    </div>
  )
}
