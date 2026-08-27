import { create } from 'zustand'
import {
  useEffect,
  useRef,
  type ComponentType,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
} from 'react'

/** Phosphor icons are stored directly in menu items; the host renders them. */
export type ContextMenuIcon = ComponentType<{
  size?: number | string
  weight?: 'regular' | 'bold' | 'fill'
  className?: string
}>

export type ContextMenuItem =
  | { kind: 'separator' }
  | {
      label: string
      icon?: ContextMenuIcon
      /** Monospace hint rendered on the right, e.g. "Ctrl+S". */
      shortcut?: string
      danger?: boolean
      disabled?: boolean
      onSelect: () => void
    }

type ContextMenuState = {
  open: boolean
  x: number
  y: number
  items: ContextMenuItem[]
  show: (x: number, y: number, items: ContextMenuItem[]) => void
  close: () => void
}

export const useContextMenuStore = create<ContextMenuState>((set) => ({
  open: false,
  x: 0,
  y: 0,
  items: [],
  show: (x, y, items) => set({ open: true, x, y, items }),
  close: () => set({ open: false }),
}))

/** Imperative opener shared by every surface (tree rows, editor, terminal,
 * editable-field fallback). Empty menus are ignored so callers can filter. */
export function showContextMenu(x: number, y: number, items: ContextMenuItem[]) {
  if (!items.length) return
  useContextMenuStore.getState().show(x, y, items)
}

type LongPressHandlers = Pick<
  HTMLAttributes<HTMLElement>,
  'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onClickCapture'
>

/** Touch equivalent of right-click: fires after a held press that stays put,
 * with a short haptic tick. Mouse pointers are ignored (native contextmenu
 * covers them); the click that follows a fired long-press is swallowed so
 * the underlying row action does not also run. */
export function useLongPress(
  onLongPress: (x: number, y: number, event: ReactPointerEvent<HTMLElement>) => void,
): LongPressHandlers {
  // The latest callback lives behind a ref so consumers can pass inline
  // closures without re-registering anything.
  const callback = useRef(onLongPress)
  useEffect(() => {
    callback.current = onLongPress
  })

  const state = useRef({
    timer: null as number | null,
    fired: false,
    pointerId: null as number | null,
    startX: 0,
    startY: 0,
  })
  const clear = () => {
    if (state.current.timer !== null) {
      clearTimeout(state.current.timer)
      state.current.timer = null
    }
  }

  return {
    onPointerDown: (event) => {
      if (event.pointerType === 'mouse' || !event.isPrimary) return
      state.current.fired = false
      state.current.pointerId = event.pointerId
      state.current.startX = event.clientX
      state.current.startY = event.clientY
      event.currentTarget.setPointerCapture(event.pointerId)
      clear()
      const { clientX, clientY } = event
      state.current.timer = window.setTimeout(() => {
        state.current.timer = null
        state.current.fired = true
        navigator.vibrate?.(10)
        callback.current(clientX, clientY, event)
      }, 480)
    },
    onPointerMove: (event) => {
      if (state.current.timer === null || state.current.pointerId !== event.pointerId) return
      if (Math.hypot(event.clientX - state.current.startX, event.clientY - state.current.startY) > 10) clear()
    },
    onPointerUp: (event) => {
      if (state.current.pointerId === event.pointerId) clear()
    },
    onPointerCancel: (event) => {
      if (state.current.pointerId === event.pointerId) clear()
    },
    onClickCapture: (event) => {
      if (!state.current.fired) return
      state.current.fired = false
      event.preventDefault()
      event.stopPropagation()
    },
  }
}
