---
'payload-onpage': minor
---

Move, duplicate and delete Blocks from the Canvas. The selected Block gets a floating toolbar (move up, move down, duplicate, delete) at any depth; moves are disabled at the edges of the Block's Drop Zone. Operations run on the Edit view's form state the way Payload's own row menu does, so the Form Column updates in place and autosave and versions run as usual. The Selection follows a moved or duplicated Block (a duplicate shows a Placeholder until the refresh) and a delete clears it. Until the refresh lands, a Drop Zone with a pending change ignores clicks, hover and "+" there, since its Paths are stale; a moved Block keeps its outline and a deleted one is dimmed. The protocol gains an `operation` message (Bridge → admin) behind an `operation` capability.
