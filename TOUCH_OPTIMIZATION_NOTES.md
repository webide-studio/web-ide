# Notes: Touch interaction support

## Initial findings

- Desktop panel splitters use Pointer Events but are hidden below 1081px (side panels) and 761px (terminal), leaving mobile users without an equivalent way to resize.
- Existing splitters do not call `setPointerCapture` and do not set `touch-action`, so a finger can be lost to browser scrolling while resizing.
- The app already has a long-press context-menu helper, so touch context menus can be reused rather than reinvented.
- Several modal overlays close on `onMouseDown`, which excludes the intended pointer abstraction on touch input.

## Direction

- Use Pointer Events, pointer capture, and `touch-action: none` only on explicit resize handles.
- Give coarse pointers wider, visible drag targets and retain compact desktop splitters for fine pointers.
- Use pointer-based backdrop handling so tap-to-dismiss works consistently on touch devices.
- Preserve native scrolling and text selection outside explicit manipulation targets.

## Delivered

- Explorer, preview, and terminal splitters now retain the initiating pointer and clean up on both release and cancellation.
- Coarse pointers receive 24px splitter hit areas, a visible resize indicator, and a 44px terminal toggle target; fine pointers retain the compact layout.
- Settings, command-palette, and explorer dialog backdrops dismiss through Pointer Events.
- Long-press menus track the initiating primary pointer so a second finger cannot cancel or trigger the active gesture.
- The viewport opts into `viewport-fit=cover`, while CSS protects text sizing and suppresses tap-flash on buttons without disabling scroll on editor and terminal surfaces.
