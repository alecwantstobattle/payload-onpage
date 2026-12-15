---
'payload-onpage': minor
---

Add Block selection. Render your blocks fields with `<RenderBlocks>` from `payload-onpage/react` (a server component) and every Block and Drop Zone is marked with its Path automatically; pass `blockPath` on to nested `<RenderBlocks>` for blocks inside blocks. Clicking a Block on the Canvas selects it: the Overlay outlines it (in a shadow DOM, isolated from site CSS) and the Form Column expands it, collapses its siblings and scrolls to it. Clicking or focusing a Block's row in the Form Column outlines it on the Canvas. The Selection and scroll position survive Canvas refreshes. The protocol gains a `select` message and capability.
