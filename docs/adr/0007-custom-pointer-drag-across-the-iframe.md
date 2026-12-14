---
status: proposed
---

# Custom pointer-event drag across the iframe boundary

In v2 the Palette lives in the admin and the drop targets live in the Canvas iframe. The admin owns the drag with plain pointer events and forwards coordinates to the Bridge, which hit-tests Drop Zones and draws the drop indicator inside the page. We rejected HTML5 drag-and-drop (inconsistent across iframes and browsers) and off-the-shelf libraries such as dnd-kit (not designed to cross a document boundary). Proposed until v2 implementation begins; v1 only guarantees the protocol can grow to carry it.
