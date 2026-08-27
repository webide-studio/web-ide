# Task Plan: Touch interaction support

## Goal

Make the Web IDE dependable and comfortable to operate on touch devices without regressing desktop pointer and keyboard workflows.

## Phases

- [x] Phase 1: Audit current pointer, drag, overlay, and responsive interaction paths.
- [x] Phase 2: Define touch interaction rules and targeted implementation changes.
- [x] Phase 3: Implement touch-safe resize, gesture, and control behavior.
- [x] Phase 4: Add regression tests and verify mobile/desktop builds.
- [x] Phase 5: Document delivered touch behavior.

## Key Questions

1. Which existing pointer interactions block scroll or fail to capture touches during panel resizing?
2. Which mobile actions need a touch-native equivalent rather than a desktop-only gesture?
3. How can changes preserve keyboard and mouse behavior?

## Decisions Made

- Treat the IDE as an operational interface: prioritize predictable manipulation, visible affordances, and recovery over decorative motion.
- Keep desktop panel resizing intact; expose it to coarse pointers only where the layout has sufficient space.
- Use `touch-action: none` and Pointer Capture only on explicit resize handles; leave editor, terminal, and scroll surfaces to their native touch behavior.
- Use Pointer Events for dialog backdrops so a touch tap and a mouse click share the same dismissal path.

## Errors Encountered

- None yet.

## Status

**Complete** - pointer capture, coarse-pointer affordances, pointer-based overlays, and regression coverage are in place.
