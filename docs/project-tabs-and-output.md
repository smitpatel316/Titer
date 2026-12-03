# Project tabs, print headers, and clipboard

- **File → Duplicate** opens an unsaved copy of the active project in a new tab. The original stays open. Save the copy when you want to give it a file of its own.
- **File → Next Tab** and **File → Previous Tab** cycle through the open project tabs. You can also use **Control+Tab** and **Control+Shift+Tab**.
- **Preferences → Print** can add the current file name, date, and time to the print header. Turn on each part you want to include. Titer keeps any custom header text you enter.
- **Preferences → Data Entry → Clipboard** controls what goes into a table copy. Enter text to represent missing values, use the displayed decimal places instead of full precision, or include cell backgrounds when pasting into a destination that accepts HTML tables.

## Gallery

Select graphs using their checkboxes. Use **Rename**, **Duplicate**,
**Resize**, **Palette**, or **Highlight** to work on the selection.
**Print** sends one graph per page with the current Page Setup settings.
**Export** saves separate files at the selected format and resolution.
The thumbnails show the saved graph settings.

MCP clients can use `titer_rename_node`, `titer_clone_graph`,
`titer_update_graph`, and `titer_export_all_graphs` with explicit graph
IDs. A print dialog is opened from the Gallery.
