# Touch interaction delivery

## What changed

- Panel resizing is reliable during finger drags: explorer, preview, and terminal splitters use Pointer Capture, support cancellation, and opt out of browser gesture handling only while directly manipulated.
- Coarse-pointer splitters have a 24px hit area and a persistent visual affordance. The terminal toggle meets a 44px minimum touch target without changing the desktop layout.
- Modal backdrops use Pointer Events, so taps dismiss settings, command-palette, and explorer dialogs consistently with mouse input.
- Long press now stays bound to the gesture that started it, avoiding accidental cancellation or invocation from a second touch.
- iOS-style viewport and tap behavior are handled through `viewport-fit=cover`, stable text sizing, and tap-highlight suppression.

## Validation

- `npm test -- --run`: 39 files, 251 tests passed.
- `npm run lint`: passed with the pre-existing `CodeEditor.tsx` exhaustive-deps warning.
- `npm run build`: passed without dynamic-import or chunk-size warnings.
