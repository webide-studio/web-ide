# Notes: IDE UI/UX redesign

## Design read

An operating interface for developers, with a precise workbench aesthetic rather than a consumer AI product aesthetic.

## Visual direction

- Graphite surfaces with warm-neutral blue undertones.
- One signal-blue action accent, reserved for selected state, primary action, and keyboard focus.
- Dense but calm chrome: compact labels, visible dividers, low-radius controls, and no decorative glow.
- Semantic color remains meaningful: green for success, amber for warnings, red for errors.

## Interaction direction

- Hover clarifies the target with a surface and border change.
- Press feedback is a short 1px translation or 0.98 scale, not a floating animation.
- Focus uses the signal-blue ring consistently.
- Panel entry motion remains brief and respects reduced-motion settings already defined in the app stylesheet.
