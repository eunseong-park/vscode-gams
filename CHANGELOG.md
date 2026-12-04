# Changelog

## [0.4.1] - 2026-12-04

### Fixed
- README: removed the outdated pre-release notice and install step from 0.3; 0.4 is a regular release.

## [0.4.0] - 2026-12-04

### Added
- The run button above GAMS files has GAMS Studio's run menu: Run, Compile, Run with Debugger, Step Start with Debugger, Run with..., Compile with..., Run on NEOS, Interrupt and Stop (while a run is active), and Show Listing File. `F11` starts the debugger and `Shift+F11` starts it in step mode, as in Studio (`Ctrl+F11` on macOS).
- **GDX Creation**, **Reference File Creation** and **Profiling** in the run menu, with a check mark, as in GAMS Studio: GDX and reference file creation apply to Run with... and Compile with... and are on at first, Profiling applies to Run with... (settings `gams.run.createGdx`, `gams.run.createRf`, `gams.run.profiling`).
- **Run with...** and **Compile with...** take their parameters from a keybinding's `args` (a string), without the parameter box.
- **GAMS Listing** view in the Explorer while a listing is open: the sections of the listing as in GAMS Studio's listing tree. A click jumps to the section, moving the cursor selects the matching section, and the start line of the current section is marked. It opens by itself the first time a listing has sections (`gams.listing.showSectionsOnOpen`).
- A `files.associations` entry that sends a GAMS file type to another GAMS language, such as `"*.lst": "gams"`, is reported once with an offer to remove it. Such an entry made listings open as GAMS models, without the listing view, sections and links.
- GAMS Studio 1.26's code snippets (declarations in short and extended form, `loop`, `for`, `while`, `repeat`, `if`, `solve`, `sum`, embedded code, `$onEcho`, `$ifThen` and more) for `.gms` and `.inc` files. Own snippets can be added with VS Code's **Snippets: Configure Snippets**.
- **GAMS: Blank Operations** commands from GAMS Studio 1.26 (trim leading, trailing or both, EOL to space, TAB to space), also in an editor context submenu. Unlike in Studio, EOL to Space has no shortcut (VS Code uses `Ctrl+J` for the panel); it can be bound in Keyboard Shortcuts.
- Optional Studio-style indentation on Enter (`gams.editor.studioAutoIndent`, off by default): the new line gets the bigger indentation of the neighboring non-empty lines, trailing blanks are removed, and Enter inside the leading blanks pushes the line down.
- Double-clicking a dollar control option at the start of a line selects the `$` too (`gams.editor.studioDoubleClickDollar`).
- GDX viewer heatmap (GAMS Studio 1.26): numbers are colored from low to high per column, optionally scaled to the value filter bounds ("Use Filter"); disabled when it makes no sense. In the table view, choose which variable/equation attributes are colored (Ctrl+click for several). Colors follow the theme or `gams.gdxViewer.heatmapLowColor`/`heatmapHighColor`.
- GDX viewer table view: the attribute (Level, Marginal, ...) of variables and equations is a dimension that can be moved between rows and columns; copy, CSV, Excel export and the generated Connect file follow the layout. The table view is also available for one-dimensional symbols.
- GDX viewer: the symbol info shows visible/total records; label filters can list selected labels first (remembered) with a distinct background for unselected ones; Ctrl+click or middle-click selects a single label or attribute, Shift+click toggles a range; Ctrl+Shift+Home/End selects from the current cell to the start/end of the data.
- Equation shortcut: typing `name..` (or `name(i,j)..`) offers the equation template with the name kept and the cursor on the first blank; a bare `..` offers the whole template.

### Changed
- GDX viewer: column widths fit their contents by default, per symbol for the list and the table view, as in GAMS Studio. Resizing a column by hand turns this off for that view; Auto Resize Columns (`Ctrl+R`) turns it on again, and the toolbar button shows the state.
- GDX viewer: the panel orientation button sits next to the symbol table button and no longer moves into the overflow menu.
- In GAMS files `F11` starts the debugger instead of toggling full screen (outside debug sessions). The debugger commands are named as in GAMS Studio: **Run with Debugger** and **Step Start with Debugger**.
- Run with... adds `GDX=default` unless a `gdx` parameter is given, as GAMS Studio does with its default GDX Creation setting. Turn off **GDX Creation** in the run menu to run without it. Likewise `RF=default` unless an `rf` parameter is given; with **Reference File Creation** off, Run with... and Compile with... write no reference file (before, the Create reference file switch of the Run with... box had no effect). Plain Run and Compile always write it.
- File icons are drawn at the size of VS Code's own file icons and centered under them.
- The GAMS log jumps to its end when a run starts and follows the output while the view is at the end, as in GAMS Studio; a log scrolled up stays where it is.
- GDX viewer search highlights matches only once a search starts (Enter/F3); Esc removes the highlight and keeps the term. Label columns without a matching label are skipped.
- Runs honor the output locations (`curdir`, `workdir`, `filestem`, `output`, `gdx`, `reference`) set in `gamsconfig.yaml` when finding the listing, GDX and reference files, as GAMS Studio 1.26.1 does. The configuration files are read from the GAMS standard locations, and entries limited by `minVersion`/`maxVersion` only apply to matching GAMS versions. Command-line values take precedence.
- GDX Diff: one warning names the symbols whose differences are missing from the diff file because they would exceed the maximum dimension.
- Model Library: a missing or broken library file no longer hides the other libraries (their errors are collected in the "GAMS Model Library" output), and the GAMS test library is no longer offered.

### Fixed
- GDX viewer table view: fitted column headers in bold (such as Marginal or a label) were cut off.
- Reference (`.ref`) and GDX files written by a run, debug, profile or Connect run are detected from their modification stamp (time and size before and after the run), not by comparing file times with the system clock. A clock that jumps (seen on WSL2) could make a fresh file look older than the run, so references or GDX results were not refreshed.
- The outline and breadcrumbs of an open listing (`.lst`) were not updated after a new run: they kept the entries of the previous `.lxi`, which could point to wrong lines.
- Debugger on Windows: the file of the current stop is reported with the path VS Code uses (backslashes, its drive letter case) instead of a forward-slash path that could open the file a second time. Stopping a paused debug session no longer prints a socket error.
- Debugger: Continue and Step are sent only after GAMS has written the variable snapshot of the pause. GAMS 49 on Windows could hang when both requests arrived together, for example when continuing quickly through many breakpoints.
- Debugger: continuing or stepping right after a stop could make GAMS hang. The GDX snapshot of a stop is now always requested before GAMS continues, as GAMS Studio does. If GAMS itself crashes during a debug session, a GAMS process it leaves behind is stopped, so it no longer keeps the license (Linux and macOS).
- Debugger: GAMS could hang or quit during a debug session with many breakpoints. Every call to GAMS is now sent as one fixed-size 255-byte packet, and long breakpoint lists go out as separate calls (as in GAMS Studio 1.26.1). Debug and profile runs also honor the output locations in `gamsconfig.yaml`.
- Syntax highlighting (from GAMS Studio 1.26.1): a missing `;` at the end of a statement no longer spoils the highlighting of the next statement when it starts with a statement keyword (declarations, `solve`, `option`, `put`, `display`, `loop`, ...), where GAMS allows leaving the `;` out.
- Bracket nesting colors: the brackets of `alias(i,ip), (j,jp);` (no blank after the keyword) are colored and matched; the highlighter leaves that rest of the line uncolored, as GAMS Studio does.
- Syntax highlighting: unquoted descriptions that start with `(` or `[` after a symbol's domain (e.g. `Parameter c(i) (cost in $) / ... /`) are shown as descriptions, and their brackets are no longer colored.
- Syntax highlighting: positional parameters such as `%1` or `%12` (arguments in `$batInclude` files) are highlighted like `%name%` parameters.
- Bracket nesting colors: brackets at the 4th to 6th nesting level were invisible with most themes. The colors cycled over all six `editorBracketHighlight.foreground1..6`, but most themes (all built-in ones included) define only the first three and leave 4 to 6 transparent. Like VS Code's own colorizer, the cycle now only uses the colors the active theme (plus `workbench.colorCustomizations`) makes visible.

## [0.3.2] - 2026-11-07 - Pre-release

### Fixed
- With `$eolCom //`, a `//` comment right after a declaration (`Parameter p(i) // text (x)`) was highlighted as an empty data block and code, with colored brackets. It is now a comment (GAMS Studio has the same flaw).
- Docs: wrong link for the `gamsapi` package (it has no public GitHub repository) and a broken relative link.

## [0.3.1] - 2026-11-05 - Pre-release

### Added
- **GAMS: Select GAMS Installation** and a status bar item: lists the GAMS versions found (on `PATH` and in the standard folders), shows the version in use (`GAMS 54.6`, or `GAMS: not found`), and saves the choice in `gams.sysdir` for this workspace or all workspaces. The item sits with the run status item, which shows the running job while a model runs.
- New icon set: a new Marketplace icon and an own Explorer icon for every GAMS file type (`.gms`, `.inc`, `.opt`, `.lst`, `.gdx`, `.ref`, `.lxi`, `.gsp`); source files are orange, generated files dark.
- Icon-only languages `gams-gdx` (GAMS Data (GDX), `.gdx`), `gams-ref` (GAMS Reference, `.ref`), `gams-lxi` (GAMS Listing Index, `.lxi`) and `gams-gsp` (GAMS Project, `.gsp`), so these files get their icons. `.gdx` still opens in the GDX viewer.

### Changed
- Documentation: new section on where the extension looks for GAMS and how to set it.
- GitHub workflows use Node 22.
- `.inc` files now have their own language id `gams-inc` ("GAMS Include"), for their own icon. They keep every feature of `gams` (highlighting, language server, run/compile, debugger, commands and keybindings). Language-specific settings under `"[gams]"` no longer apply to `.inc` files: add them under `"[gams-inc]"` as well. A `files.associations` entry that maps a pattern to `gams` still works (that file gets language `gams`).

## [0.3.0] - Pre-release: rebuilt from scratch as a port of GAMS Studio

An unofficial port of features of the open-source GAMS Studio (not affiliated with GAMS Development Corp.).

### BREAKING CHANGES for 0.1.x users
- License changed from Apache-2.0 to GPL-3.0-or-later.
- Keybindings: F10 was "show listing", it is now "Run with parameters" (like Studio); Shift+F9 was "run with GDX creation", it is now "Compile".
- `.lst` and `.gdx` files are no longer registered as language `gams`: listings are language `gams-lst`, GDX files open in the GDX viewer (custom editor).
- Settings were renamed from `GAMS.*` to `gams.*`. They are migrated once on activation (executable path -> `gams.sysdir`, command line parameters -> `gams.defaultParameters`, IDE path/arguments -> `gams.studio.*`); `GAMS.runProject`, `GAMS.runBatchPath`, `GAMS.projectLst`, `GAMS.projectGDX`, `GAMS.terminalCwd`, `GAMS.preserveFocus` and `GAMS.listingFileLocation` stay supported (deprecated) and work as in 0.1.4. Old settings are never deleted automatically.

### Added
- Ctrl+/ column-1 line comment toggle and Shift+Alt+A block comment (`$onText`/`$offText`); Insert New Section (Ctrl+Shift+R) with optional level.
- Open in GAMS Studio for `.gms`, `.gdx`, `.lst` (`gams.studio.path`, `gams.studio.arguments`, `gams.studio.allowRemote`).
- Rust language server: Studio's syntax highlighter (semantic tokens and TextMate grammar), outline, folding, hover, definition, references, workspace symbols, completion, document links; Studio color palettes.
- Run, compile, run/compile with parameters, interrupt, stop, clickable log, projects and main files.
- GDX viewer, GDX diff and compare, workspace GDX search, Excel/CSV export; model library; Symbols view.
- Debugger, step debugger and profiler; NEOS; GAMS Connect (schema validation, run); context help (F1) with offline documentation.
- Extension additions (not in Studio): comment section headers (`* Name ---`) as nested outline sections with folding; MPSGE language support inside `$onText` blocks starting with `$MODEL:` (semantic tokens `gamsMpsgeSection`/`gamsMpsgeField`, TextMate scopes, outline, folding, completion, hover).
- Bracket nesting colors from the Studio highlighter (`gams/bracketDepths`, setting `gams.editor.bracketNestingColors`): brackets in descriptions, custom `$eolCom` comments, comments, strings and `$onText` blocks are not colored; VS Code's own bracket pair colorization is off for `[gams]`.
- Platform-specific packages for linux-x64 and win32-x64.

- Long logs: the GAMS Log document is chunked and capped (`gams.log.maxLines`, default 50000; the complete log goes to `<filestem>.log`), links are built incrementally and output channel writes are batched, so a 400k-line run no longer blocks the extension host.
- Run, compile, debug and profile share one preparation: all modified GAMS files (and project files) are saved, `gams.sysdir` is validated (error with "Open Settings"), the project / main file and its parameters are applied (also for dynamic main files), and errors from the log appear in Problems. Execution errors (`*** Error at line N`) get a Problems entry too (extension addition).
- `gams.defaultParameters` entries may hold several parameters; output locations follow Studio's `curdir`/`workdir`/`filestem` rules; "Run with parameters" shows GDX / reference / profiling as toggles in the same pick.

### Changed
- GDX files are read and written by `gdx-rs`, a pure Rust port of the official GDX library (GAMS-dev/gdx, MIT; no C code, zlib via `flate2`/`miniz_oxide`). The GDX viewer, export, compare, workspace GDX search and GDX Files view no longer need a GAMS installation or `gams.sysdir` (GDX Diff still runs `gdxdiff` from the sysdir). Reading is verified against the GDX C library on every GDX file of GAMS 54.6 and on generated files with millions of records, and is about 2-2.7x faster.

### Legacy support
- The 0.1.x settings `GAMS.runProject` + `GAMS.runBatchPath` (F9 runs the batch file in a terminal), `GAMS.terminalCwd`, `GAMS.projectLst`/`GAMS.projectGDX` (new commands Show Listing File / Open Corresponding GDX File), `GAMS.listingFileLocation` and `GAMS.preserveFocus` keep working (deprecated), including the Run Project status bar toggle.
- New settings `gams.openListingAfterRun`, `gams.editor.openLocation`, `gams.editor.preserveFocus`.
- GAMS tasks (`"type": "gams"` in tasks.json: `file`, `parameters`, `compile`) run through the extension's runner (log, links, Problems) and can be chained with shell tasks via `dependsOn`.

## Earlier versions (0.1.x, Apache-2.0)

### [0.1.4] - 2025-12-08

#### Changed
- `Toggle Line Comment` command now closely matches VS Code's native behavior, improving multi-selection and toggle logic.
- GAMS execution now uses VS Code's Tasks API (`vscode.ShellExecution` for batch files and `vscode.ProcessExecution` for GAMS executable) for better integration and robustness, allowing users to specify `GAMS.executablePath` for reliable execution regardless of system PATH configuration.

#### Removed
- Obsolete `GAMS.terminalLocation` setting and related internal code.

### [0.1.3] - 2025-12-04

#### Changed
- Commands and keybindings now use case-insensitive matching for file extensions, ensuring menu items appear regardless of filename casing (for example `file.GdX` or `file.GMS`).
- Opening GDX files is more reliable across platforms.
- Status bar items (`GAMS Settings`, `Run Project`) only show when editing GAMS files.
- The `Run Project` toggle now saves to the workspace settings when possible.

#### Fixed
- Minor fixes and reliability improvements.

### [0.1.1] - 2025-11-25

#### Added
- Implemented Code Folding for GAMS files, supporting:
  - Comment-based sections (e.g., `*** Section Name ---`).
  - GAMS `$ontext`/`$offtext` blocks.
  - GAMS declaration blocks (e.g., `SET`, `PARAMETER`, `EQUATION`).

### [0.1.0] - 2025-11-24
#### Added
- "Insert New Section" command (`ctrl+shift+r`) to insert a new section with a formatted header.
#### Fixed
- Fixed a bug in the document outline feature that caused it to fail when encountering a section without a name.

### [0.0.11] - 2025-11-24

#### Added
* Added `GAMS.listingFileLocation` setting to customize where the listing file opens.

### [0.0.10] - 2025-11-24

#### Changed

* Updated extension icon to `images/letter-gams.png`.

### [0.0.9] - 2025-11-24

#### Added

* Added tip to `README.md` for MPSGE syntax highlighting.

#### Fixed

* Resolved `vsce package` error by explicitly adding `activationEvents` property.

### [0.0.8] - 2025-11-24

#### Added

* Implemented "Toggle Line Comment" functionality (uses `*`).
* Added Document Symbol Provider for GAMS files, enabling outline view for declarations and sections.

#### Changed

* Updated syntax highlighting for improved accuracy and consistency across various GAMS language constructs (keywords, options, comments, strings).
* Added '#' as a recognized line comment character in syntax highlighting.

### [0.0.7] - 2025-02-20

#### Changed

* Improved syntax highlighting for plural/singular forms of field names in MPSGE.

### [0.0.6] - 2025-01-15

#### Fixed

* Corrected syntax highlighting for variables.

### [0.0.5] - 2024-11-21

#### Added

* Added a button to the status bar to quickly open GAMS extension settings.
* Added a status bar button to toggle the `runProject` setting, displaying the current status (`On`/`Off`).

### [0.0.4] - 2024-06-07

#### Added

* Users can now add command-line parameters.

### [0.0.3] - 2024-05-20

#### Added

* Added "Open GDX with GAMS IDE" button and context menu in the explorer.

#### Fixed

* Fixed syntax highlighting issues.

### [0.0.2] - 2024-05-06

#### Added

* Support for running project batch files.
* Icons for GAMS-related files.

### [0.0.1] - 2024-04-01

#### Added

* Initial release of the extension.
