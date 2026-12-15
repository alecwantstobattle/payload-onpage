---
status: accepted
---

# Builder Mode lives in the Editor Pane

The v2 Puck-style builder (Palette | Canvas | Fields Panel) is a full-width mode of the Editor Pane that visually hides the Form Column, rather than a replacement for the whole Edit view, so it keeps the Edit view's form state, autosave and publish. The Fields Panel renders the selected Block's fields with `RenderFields` at its Path, so the same fields can be mounted twice (once in the Form Column). The v1 spike (#2) confirmed this works on Payload 3.96: edits, add / move / duplicate / remove row operations (top-level and nested), autosave and publish all stay consistent across both mounts.

## Consequences

- **Rich text must be resynced.** Each Lexical editor keeps its own state, so a second mount goes stale and, if typed into, overwrites newer content. Whenever a rich text editor in either surface loses focus (and before the Form Column is shown again), the editor promotes rich text values to their `initialValue` via the form's `UPDATE` action; Payload's rich text field then remounts only the stale editors.
- **Row DOM ids are duplicated** across the two mounts (Payload ids rows by Path), so the Editor Pane can't rely on `scrollToID` for its own copy.
- The Form Column only mounts its active tab, so the double mount happens only while the tab holding the blocks field is open.
