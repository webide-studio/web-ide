# Task Plan: IDE UI/UX redesign

## Goal

Refine the existing Orbit Web IDE into a coherent, high-density developer workbench without changing its information architecture or core workflows.

## Phases

- [x] Phase 1: Audit the current visual system and interaction patterns.
- [x] Phase 2: Establish the redesigned token system and shared control primitives.
- [x] Phase 3: Apply the system to the IDE shell and operational panels.
- [x] Phase 4: Verify functionality, accessibility, responsiveness, and build output.
- [x] Phase 5: Document the delivered visual direction.

## Decisions Made

- Preserve the existing dark-only product theme and React/Tailwind stack.
- Use graphite surfaces with a single restrained signal-blue accent; semantic success, warning, and danger colors remain exceptions.
- Keep the dense IDE topology; improve hierarchy and tactile feedback rather than converting it into a marketing layout.
- Keep automatic motion restrained and purpose-driven: hover, press, panel entry, and semantic status only.

## Audit Findings

- Purple/cyan gradients, outer glows, and hard-coded panel colors compete with the semantic token system.
- Panels use several visually unrelated dark shades, weakening hierarchy.
- Common controls are too glassy and animated for a precision developer tool.

## Errors Encountered

- The Impeccable mechanical detector script is absent from the installed skill package. Source-level and build verification will be used instead.

## Status

**Complete** - the visual system and core operating surfaces have been redesigned and verified.
