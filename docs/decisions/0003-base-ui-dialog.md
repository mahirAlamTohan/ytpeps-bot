# ADR-0003 — Dialogs come from shadcn/ui on Base UI primitives

- **Status:** accepted
- **Date:** 2026-12-14
- **Deciders:** operator + agent

## Context

The order-detail dialog was hand-rolled: a `fixed inset-0` overlay plus a panel
inside the page tree. It rendered small, and content sat underneath the page in
places — no portal, no focus trap, no scroll containment, and `z-index` competed
with the sticky header and the product palette.

shadcn/ui switched its default primitives to Base UI in July 2026 and ships the
same component names for both primitives.

## Decision

- `components.json` style: `base-nova` → the CLI installs Base UI variants.
- `src/components/ui/dialog.tsx` is the shadcn Dialog on `@base-ui/react/dialog`
  (portal + backdrop + popup + focus management).
- Feature components use that API (`Dialog`, `DialogContent`, `DialogTitle`), and
  never hand-roll an overlay again.
- Sizing belongs to the caller: `max-w-[820px] max-h-[88dvh]` on `DialogContent`,
  with the body scrolling instead of the page.

## Alternatives considered

- **Keep the hand-rolled overlay, fix z-index.** Treats the symptom; the focus
  trap, Escape handling, `aria-modal` and scroll lock stay missing.
- **Radix variant of the same component.** Would also work; Base UI is the
  current default and the project already had no Radix lock-in worth keeping.

## Consequences

- Dialog content is portaled to `body`, so no ancestor `overflow` or stacking
  context can clip it.
- The close button and `DialogTitle` come from the primitive, satisfying the
  accessibility rules (title required, labelled close, focus return).
- One extra runtime dependency (`@base-ui/react`) and `class-variance-authority`
  for the generated button.

## Revisit when

Base UI's dialog API changes on a major upgrade, or a second overlay type
(popover, sheet) is needed — use the same registry style so the primitives match.
