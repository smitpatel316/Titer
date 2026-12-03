# Build a Titer plugin

A plugin is a ZIP with `plugin.json` at its root. Start with the analysis
below. It adds **Example mean** to the Analyze picker for a Column table.

```json
{
  "id": "org.example.mean",
  "name": "Example mean",
  "version": "1.0.0",
  "apiVersion": "3.0",
  "minAppVersion": "2.0.20",
  "author": "Example author",
  "license": "GPL-3.0-or-later",
  "permissions": ["read-table"],
  "analyses": [
    {
      "id": "mean",
      "label": "Example mean",
      "description": "Mean of the first selected column.",
      "notes": "The analysis computes the arithmetic mean.",
      "tableTypes": ["column"],
      "minColumns": 1,
      "parameters": [],
      "questions": [],
      "compute": { "kind": "r", "code": "c(mean_value=mean(g0))" }
    }
  ]
}
```

Add a `README.md` with installation instructions, expected input, and the
method you used. From the directory containing both files, run
`zip example-mean.zip plugin.json README.md`. Use a unique lowercase plugin
ID. Keep that ID across versions so Titer can resolve saved results. Increase
`version` for each release and use `minAppVersion` when you rely on a feature
introduced in a specific Titer release.

The analysis receives each selected numeric column in a numbered R vector
starting with `g0`. Return a named numeric vector. Define input fields with
`parameters` and wizard prompts with `questions`. The SDK validates both the
configuration and values submitted by users. See the [analysis spec](../src/plugins/analysis-spec.ts)
and [parameter kinds](../src/plugins/parameters.ts) for fields and constraints.

## Add a panel

Set `entry` to a JavaScript file at the root of the package and add that file
to the ZIP. A panel can use ordinary DOM elements and the provided `titer`
bridge. Bundle any code you need with the entry. Ask for each permission in
`plugin.json`. Users review permissions when enabling a plugin, and host calls
reject unless the required permission was granted.

| Task | Bridge call | Permission |
| --- | --- | --- |
| Read the user’s table or chosen columns | `titer.readTable`, `titer.readColumns` | `read-table` |
| Run a registered analysis or create a result | `titer.runAnalysis`, `titer.createAnalysis` | `run-analysis`, `write-analysis` respectively |
| Write a user-selected file or export a result | `titer.saveFile`, `titer.exportResults` | `save-file` |
| Open a URL in the system browser | `titer.openLink` | `open-link` |
| Call a remote service | `titer.fetch` | `network` |
| Import a data file into the open project | `titer.importData` | `import-data` |
| Store or clear a connection credential | `titer.secureGet`, `titer.secureSet`, `titer.secureDelete` | `secure-storage` |

List the service origins in `networkHosts`, including scheme and port if
needed. To send multipart data, set the bridge request body to
`{ multipart: { fields, files } }`. Each file identifies `field`,
`filename`, and `dataBase64`; `contentType` is optional. Titer supplies the
multipart content type and boundary. Use the secure-storage bridge for secrets
that need to survive an app restart.

## Verify and submit

For local development in the Titer checkout, pass package files to
`parsePluginPackage` from `src/plugins/loader.ts` or use `loadPluginFromZip`
with the ZIP bytes. The repository’s `plugin-sdk` tests provide an example of
installing, approving, enabling, and running an analysis on synthetic data.
Test the example above on a Column table containing 2, 4, and 6 and expect
a mean of 4. For a panel, exercise allowed and declined permissions.

Submit your ZIP and listing to the [Titer marketplace index](https://github.com/smitpatel316/titer-marketplace)
by pull request. Listings are free. After the listing is accepted, users can
open **Marketplace…**, install the plugin, and approve its requested
permissions.
