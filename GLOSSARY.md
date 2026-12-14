# payload-onpage

An on-page visual editor for Payload CMS: editors change a page by working on the rendered page itself rather than in a form.

## Surfaces

**Editor Pane**:
The editing surface that sits inside a document's Edit view, beside the form column, holding the Canvas and its controls.
_Avoid_: Visual tab, preview panel, live preview

**Canvas**:
The rendered page as the editor sees it while editing — the real site, showing the draft.
_Avoid_: Preview, iframe, frame

**Form Column**:
Payload's ordinary field-by-field form for the document, shown beside the Editor Pane.
_Avoid_: Sidebar, admin form, edit form

**Overlay**:
The editing chrome drawn on top of the Canvas: selection outlines, toolbar, insert buttons, Placeholders and error badges.
_Avoid_: UI layer, HUD

**Builder Mode**:
The full-width page-building mode of the Editor Pane, made of the Palette, the Canvas and the Fields Panel.
_Avoid_: Page builder, design mode

**Palette**:
The list of block types an editor can drag onto the Canvas in Builder Mode.
_Avoid_: Component library, toolbox, sidebar

**Fields Panel**:
Builder Mode's panel showing the fields of the Selection, or the page's own fields when nothing is selected.
_Avoid_: Inspector, properties panel, sidebar

## Content

**Block**:
One entry in a blocks field of a page — a typed, reorderable section such as a Hero or Columns.
_Avoid_: Component, section, module, widget

**Path**:
The address of a Block or field within a document, counting through every level of nesting.
_Avoid_: Field ID, key, selector

**Drop Zone**:
A place on the Canvas where Blocks can be inserted — one per blocks field rendered on the page.
_Avoid_: Slot, container, region

**Inline Field**:
A plain text field that can be edited by typing directly on the Canvas.
_Avoid_: Editable, contenteditable field

**Field Marker**:
A developer's declaration that a rendered element displays a specific field, making it an Inline Field.
_Avoid_: Annotation, binding, data attribute

## Editing

**Selection**:
The single Block or field the editor is currently working on, identified by its Path.
_Avoid_: Focus, active element

**Block Operation**:
A change to the structure of a page: adding, deleting, duplicating or moving a Block.
_Avoid_: Row operation, layout change, structural edit

**Placeholder**:
A stand-in shown on the Canvas where a Block has just been added, until the real Block appears.
_Avoid_: Skeleton, ghost, loading state

**Bridge**:
The part of the editor that runs inside the site's frontend and connects the Canvas to the Editor Pane.
_Avoid_: Client script, agent, listener
