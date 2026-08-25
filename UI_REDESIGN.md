# UI redesign delivery

## Direction

Orbit now uses a compact graphite workbench system. Signal blue is the single action accent; green, amber, and red are reserved for semantic state.

## Delivered changes

- Rebuilt global color, surface, border, focus, scrollbar, dialog, and control tokens.
- Replaced purple gradients and decorative outer glows across the IDE shell, preview, AI, Git, asset, PWA, terminal, and SOLO surfaces.
- Tightened control radii and hover/press behavior for a more precise, less floaty interaction feel.
- Unified selected, primary, input, status, console, and message states around the shared tokens.
- Preserved the existing information architecture, keyboard flows, and browser-only runtime behavior.

## Verification

- `npm test` - 82 tests passed.
- `npm run lint` - passed.
- `npm run build` - passed.

## Notes

The redesign uses the existing dark theme intentionally. A dual light/dark theme would change product behavior and needs a separate user decision.
