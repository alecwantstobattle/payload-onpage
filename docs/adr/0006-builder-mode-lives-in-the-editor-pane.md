---
status: proposed
---

# Builder Mode lives in the Editor Pane

The v2 Puck-style builder (Palette | Canvas | Fields Panel) is a full-width mode of the Editor Pane that visually hides the form column, rather than a replacement for the whole Edit view, so it keeps the Edit view's form state, autosave and publish. The Fields Panel renders the selected block's fields with `RenderFields` at its path, which means the same fields are mounted twice (once in the hidden form column). That double mount is unverified, so this decision is **proposed** until the v1 spike confirms edits, row operations and autosave stay consistent; if the spike fails, Builder Mode moves to replacing `views.edit.default`.
