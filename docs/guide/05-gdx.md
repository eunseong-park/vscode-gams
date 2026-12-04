# GDX files

The GDX viewer works without GAMS. You can open, filter, compare and export GDX files on a computer that has no GAMS. Only **GAMS: GDX Diff...** needs GAMS.

## How do I open a GDX file?

Click a `.gdx` file in the Explorer. It opens in the viewer. The left side lists the symbols (sets, parameters, variables, equations). Click a symbol to see its data on the right.

To see all GDX files of your folder, use the **GDX Files** view in the GAMS sidebar. Click a symbol there to open it directly. If you changed the file outside VS Code, the viewer shows a note and reloads it.

![GDX viewer](images/gdx-list.png)

## How do I find a symbol?

- Type in **Filter symbols** above the symbol list. It accepts a regular expression.
- Click a column title to sort. Click again to reverse.
- To search all GDX files of your folder, run **GAMS: Find Symbol in GDX Files** (extra). Write words, or `type:par,var`, `dim:2`, `file:*scen*`, `/regex/`.
- To find which symbols use a label, run **GAMS: Find Element in GDX Files** (extra).
- Use the search box in the data area to find labels and values in the current view. Press `Enter` or `F3` to go to the next match; the matches are marked from then on. `Esc` removes the marks and keeps the text. The buttons `Aa`, `.*` and `ab` mean match case, regular expression and whole cell.

## What are the list, table and chart views?

Use the buttons **List**, **Table** and **Chart** above the data.

- **List**: one row per record. Variables and equations show Level, Marginal, Lower, Upper and Scale.
- **Table**: a pivot table for symbols with one or more dimensions. Drag a dimension between the Rows and Columns boxes, or use **Transpose**. For variables and equations, **Attribute** (Level, Marginal, ...) is a dimension too, so you can drag it to the rows or the columns.
- **Chart**: bars or lines. Choose which dimension forms the series. **SVG** saves the chart as an image.

![Table view](images/gdx-table.png)

![Chart view](images/gdx-chart.png)

## How do I show only some records?

In the list view, click the filter icon in a column title.

- On a label column, you get a list of labels. Search, tick or untick, then **Apply**. Regex, Case and Exact refine the search. `Ctrl+click` (or middle click) a label to show only that label at once, `Shift+click` to tick or untick a range. **Selected first** puts the ticked labels on top; the viewer remembers this choice.
- On a value column, enter a minimum and maximum. You can hide a range and choose to show UNDF, NA, +INF, -INF and EPS.

**Reset** removes all filters and view settings of the symbol.

![Label filter](images/gdx-filter.png)

## How do I change what the columns show?

- **Attributes** chooses which columns (Level, Marginal, ...) of a variable or equation are visible. `Ctrl+click` (or middle click) an attribute to show only that one.
- **Heatmap** colors the numbers from low (green) to high (red), per column. **Use Filter** scales the colors to the bounds of the value filter instead of the whole symbol. In the table view of a variable or equation, click an attribute name in the option row to choose which attribute is colored (`Ctrl+click` for several). The colors follow your color theme; set `gams.gdxViewer.heatmapLowColor` and `gams.gdxViewer.heatmapHighColor` to choose your own.
- The line above the data shows how many records the view shows and how many the symbol has, for example `120/500 records`.
- `Ctrl+Shift+Home` and `Ctrl+Shift+End` select from the current cell to the start or the end of the data.
- **Preferences** sets the number format (general, fixed or scientific), precision and a thousands separator.
- Columns fit their content by default, for each symbol in the list view and in the table view separately. Drag (or double-click) a column edge to set a width yourself; the columns of that view then keep your widths. **Auto Resize Columns** (`Ctrl+R`, the toolbar button or the context menu) fits them again and turns fitting back on. The toolbar button looks pressed while fitting is on.
- `Ctrl+G` goes to a row number.

## How do I follow a domain?

The line above the data shows the domain of the symbol, for example `domain d s`. Click a set name to go to that set. `Alt+Left` and `Alt+Right` move back and forward through the symbols you visited. You can also right-click a column title and choose **Go to domain set**.

## How do I compare two GDX files?

1. In the Explorer, select two `.gdx` files (hold `Ctrl` for the second one).
2. Right-click and choose **GAMS: Compare with...** (extra). With one file selected, you pick the second.

The symbols are listed with a status (only in A, only in B, equal, different) and the number of changed, added and removed rows. Changed cells are colored, added rows green and removed rows red. `F7` and `Shift+F7` jump to the next and previous difference. **Only differences** hides equal rows. **Options** sets tolerances (Eps, RelEps) and what counts as a difference.

![Compare](images/gdx-compare.png)

To use the GAMS tool gdxdiff instead, right-click and choose **GAMS: GDX Diff...**. You answer a few questions and get a difference file. It opens in a colored view. If you prefer the plain viewer, set `gams.gdxDiff.coloredView` to false.

## How do I export data?

- **Export** in the viewer saves the current view (with filters) as a CSV file. The first row holds the column names.
- **Excel** opens a dialog. Choose symbols, whether filters and hidden attributes apply, and the file names. It writes an `.xlsx` file and a GAMS Connect file that rebuilds it. Tick **Header row with domain names** (extra) to get a frozen header row with domain names in the workbook. It is off by default.
- In the compare view, **CSV** and **Excel** export the differences.
- `Ctrl+C` copies selected cells (comma separated). `Ctrl+Shift+C` copies tab separated.

The viewer only reads. It never changes your GDX file.
