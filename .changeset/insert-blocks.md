---
'payload-onpage': minor
---

Insert Blocks from the Canvas. Hovering or selecting a Block shows "+" buttons before and after it, and every empty Drop Zone shows "+ Add block", at any depth. A "+" opens Payload's own block drawer offering only the block types that blocks field allows, and the chosen Block is added through the form (`addFieldRow`), so autosave and versions run as usual. A Placeholder labelled with the block type shows on the Canvas at once and is replaced when the refresh lands; the new Block becomes the Selection, expanded in the Form Column. The protocol gains `insert` (Bridge → admin) and `placeholder` (admin → Bridge) messages behind an `insert` capability.
