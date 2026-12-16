import { useDocumentEvents, useLivePreviewContext } from '@payloadcms/ui'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { type BridgeConnection, useBridge } from './useBridge'
import { useBlockOperations } from './useBlockOperations'
import { useCanvasErrors } from './useCanvasErrors'
import { useInlineFields } from './useInlineFields'
import { useInsert } from './useInsert'
import { useSelection } from './useSelection'

const CANVAS_PADDING = 16

type Size = { height: number; width: number }

function useElementSize(ref: React.RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ height: 0, width: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) {
      return
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setSize({ height: entry.contentRect.height, width: entry.contentRect.width })
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return size
}

const toNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

/**
 * The Editor Pane: replaces Payload's Live Preview window inside the Edit view's form. Holds the
 * Canvas (the frontend in draft mode) and its viewport presets.
 */
export const EditorPane: React.FC = () => {
  const {
    breakpoint,
    breakpoints,
    iframeRef,
    isLivePreviewing,
    loadedURL,
    setBreakpoint,
    setHeight,
    setLoadedURL,
    setWidth,
    shouldRenderIframe,
    size,
    url,
  } = useLivePreviewContext()
  const { mostRecentUpdate } = useDocumentEvents()

  const paneRef = useRef<HTMLDivElement>(null)
  const showOnCanvas = useRef<BridgeConnection['select']>(() => {})
  const selection = useSelection({
    paneRef,
    showOnCanvas: (path, options) => showOnCanvas.current(path, options),
  })
  const placeholderRef = useRef<BridgeConnection['placeholder']>(() => {})
  const insert = useInsert({
    onInserted: ({ index, label, path, rowId, zonePath }) => {
      placeholderRef.current(zonePath, index, label)
      selection.selectAfterChange(path, (rows) => rows[index]?.id === rowId)
    },
  })
  const operate = useBlockOperations({
    placeholder: (zonePath, index, label) => placeholderRef.current(zonePath, index, label),
    selectAfterChange: selection.selectAfterChange,
  })
  const inline = useInlineFields({ revealField: selection.revealField })
  const errors = useCanvasErrors()
  const showErrors = useRef<BridgeConnection['errors']>(() => {})
  const bridge = useBridge(iframeRef, url, {
    // A Bridge that (re)connects — after a reload or locale switch — gets the current Selection
    // and errors.
    onConnect: () => {
      if (selection.selectedPath) {
        showOnCanvas.current(selection.selectedPath)
      }
      if (errors.length > 0) {
        showErrors.current(errors)
      }
    },
    onEdit: inline.edit,
    onInsert: insert.requestInsert,
    onOperation: operate,
    onPatch: inline.patch,
    onSelect: selection.fromCanvas,
  })
  const { connected, errors: sendErrors, placeholder, refresh, select } = bridge
  useEffect(() => {
    showOnCanvas.current = select
    showErrors.current = sendErrors
    placeholderRef.current = placeholder
  }, [placeholder, select, sendErrors])

  // Validation errors follow the form: shown after a failed save or publish, cleared as they're
  // fixed.
  useEffect(() => {
    if (connected) {
      sendErrors(errors)
    }
  }, [connected, errors, sendErrors])

  // After every save and autosave, ask the Bridge to re-render the Canvas from the server.
  useEffect(() => {
    if (mostRecentUpdate && url && loadedURL === url) {
      refresh()
    }
  }, [mostRecentUpdate, loadedURL, refresh, url])

  const stageRef = useRef<HTMLDivElement>(null)
  const stage = useElementSize(stageRef)

  const isFit = !breakpoint || breakpoint === 'responsive'
  const deviceWidth = toNumber(size.width)
  const deviceHeight = toNumber(size.height)
  const fixed = !isFit && deviceWidth && deviceHeight ? { h: deviceHeight, w: deviceWidth } : null
  const scale =
    fixed && stage.width > 0 && stage.height > 0
      ? Math.min(
          1,
          (stage.width - CANVAS_PADDING * 2) / fixed.w,
          (stage.height - CANVAS_PADDING * 2) / fixed.h,
        )
      : 1

  const presets = (breakpoints ?? []).filter((bp) => bp.name !== 'responsive')
  const setCustom = (dimension: 'height' | 'width', value: number) => {
    if (!(value > 0)) {
      return
    }
    if (breakpoint !== 'custom') {
      // Start the custom size from what is on screen, then change one dimension.
      setWidth(fixed?.w ?? Math.round(stage.width))
      setHeight(fixed?.h ?? Math.round(stage.height))
      setBreakpoint('custom')
    }
    if (dimension === 'width') {
      setWidth(value)
    } else {
      setHeight(value)
    }
  }

  return (
    <div
      data-onpage-editor-pane=""
      data-onpage-selection={selection.selectedPath ?? undefined}
      ref={paneRef}
      style={{
        background: 'var(--theme-bg)',
        borderLeft: '1px solid var(--theme-elevation-100)',
        display: isLivePreviewing ? 'flex' : 'none',
        flexDirection: 'column',
        flexGrow: 0,
        flexShrink: 0,
        height: 'calc(100vh - var(--doc-controls-height))',
        overflow: 'hidden',
        position: 'sticky',
        top: 'var(--doc-controls-height)',
        width: '60%',
      }}
    >
      <div
        aria-label="Canvas viewport"
        data-onpage-toolbar=""
        role="toolbar"
        style={{
          alignItems: 'center',
          borderBottom: '1px solid var(--theme-elevation-100)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          padding: '8px 12px',
        }}
      >
        <PresetButton active={isFit} label="Fit" onClick={() => setBreakpoint('responsive')} />
        {presets.map((bp) => (
          <PresetButton
            active={breakpoint === bp.name}
            key={bp.name}
            label={bp.label}
            onClick={() => setBreakpoint(bp.name)}
            title={`${bp.width} × ${bp.height}`}
          />
        ))}
        <span style={{ alignItems: 'center', display: 'inline-flex', gap: 4, marginLeft: 8 }}>
          <SizeInput
            label="Width"
            onCommit={(v) => setCustom('width', v)}
            value={fixed?.w ?? Math.round(stage.width)}
          />
          <span aria-hidden>×</span>
          <SizeInput
            label="Height"
            onCommit={(v) => setCustom('height', v)}
            value={fixed?.h ?? Math.round(stage.height)}
          />
        </span>
        {fixed && scale < 1 && (
          <span data-onpage-zoom="" style={{ color: 'var(--theme-elevation-500)', fontSize: 12 }}>
            {Math.round(scale * 100)}%
          </span>
        )}
        <span
          data-onpage-bridge={bridge.connected ? 'connected' : 'waiting'}
          style={{
            alignItems: 'center',
            color: 'var(--theme-elevation-500)',
            display: 'inline-flex',
            fontSize: 12,
            gap: 4,
            marginLeft: 'auto',
          }}
          title={
            bridge.connected
              ? 'The page is connected to the editor.'
              : 'Waiting for the page to connect. Is <OnpageBridge /> rendered in draft mode?'
          }
        >
          <span
            aria-hidden
            style={{
              background: bridge.connected
                ? 'var(--theme-success-500)'
                : 'var(--theme-elevation-300)',
              borderRadius: '50%',
              display: 'inline-block',
              height: 8,
              width: 8,
            }}
          />
          {bridge.connected ? 'Connected' : 'Connecting…'}
        </span>
        {url && (
          <a
            href={url}
            rel="noreferrer"
            style={{ color: 'var(--theme-elevation-600)', fontSize: 12 }}
            target="_blank"
          >
            Open page ↗
          </a>
        )}
      </div>
      <div
        data-onpage-stage=""
        ref={stageRef}
        style={{
          background: fixed ? 'var(--theme-elevation-50)' : undefined,
          flexGrow: 1,
          minHeight: 0,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {shouldRenderIframe && url && (
          <div
            style={
              fixed
                ? {
                    height: fixed.h * scale,
                    left: '50%',
                    position: 'absolute',
                    top: CANVAS_PADDING,
                    transform: 'translateX(-50%)',
                    width: fixed.w * scale,
                  }
                : { inset: 0, position: 'absolute' }
            }
          >
            <iframe
              data-onpage-canvas=""
              onLoad={() => setLoadedURL(url)}
              ref={iframeRef}
              src={url}
              style={{
                background: '#fff',
                border: fixed ? '1px solid var(--theme-elevation-150)' : 0,
                display: 'block',
                height: fixed ? fixed.h : '100%',
                transform: fixed && scale !== 1 ? `scale(${scale})` : undefined,
                transformOrigin: '0 0',
                width: fixed ? fixed.w : '100%',
              }}
              title="Canvas"
            />
          </div>
        )}
      </div>
      {/* Payload's block drawer renders in a portal; it opens from the Canvas's "+" buttons. */}
      {insert.drawer}
    </div>
  )
}

function PresetButton({
  active,
  label,
  onClick,
  title,
}: {
  active: boolean
  label: string
  onClick: () => void
  title?: string
}) {
  return (
    <button
      aria-pressed={active}
      data-onpage-preset={label}
      onClick={onClick}
      style={{
        background: active ? 'var(--theme-elevation-800)' : 'var(--theme-elevation-50)',
        border: '1px solid var(--theme-elevation-150)',
        borderRadius: 4,
        color: active ? 'var(--theme-elevation-0)' : 'var(--theme-elevation-800)',
        cursor: 'pointer',
        fontSize: 12,
        padding: '4px 10px',
      }}
      title={title}
      type="button"
    >
      {label}
    </button>
  )
}

function SizeInput({
  label,
  onCommit,
  value,
}: {
  label: string
  onCommit: (value: number) => void
  value: number
}) {
  const [draft, setDraft] = useState<string>()
  const commit = () => {
    if (draft !== undefined) {
      onCommit(Number.parseInt(draft, 10))
      setDraft(undefined)
    }
  }
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      onBlur={commit}
      onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }}
      style={{
        background: 'var(--theme-input-bg)',
        border: '1px solid var(--theme-elevation-150)',
        borderRadius: 4,
        color: 'var(--theme-elevation-800)',
        fontSize: 12,
        padding: '3px 6px',
        width: 56,
      }}
      value={draft ?? String(value || '')}
    />
  )
}
