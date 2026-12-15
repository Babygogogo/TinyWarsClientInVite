# Excel Config Parsing, Layout Edits, and CO Skill Migration Rules

## 1. Spreadsheet Parsing Contract (`ConfigGenerator/index.ts`)
- Uses **ExcelJS**. The `Help` worksheet is skipped; every other worksheet maps to a `FullConfig` field by sheet name.
- **Column A markers**:
  - `##key`: multiple rows build each column's nested property path; merged headers propagate via master cells.
  - `##comment`: ignored.
  - `##type`: must appear after `##key` and match `keyArray.length`.
  - Blank: data row. Parsing stops at the first row where `actualCellCount === 0` — removing a skill must never leave an empty row mid-table.
  - Determine boundaries and paths from these markers rather than assuming fixed header rows or column letters.
- **Supported types (`##type`) & cell rules**:
  - `bool`: numeric (`0` / `1`), **not** Excel boolean `TRUE`/`FALSE` or strings.
  - `int`: numeric int32 (`-2147483648..2147483647`); `float`: finite number; `string`: trimmed string.
  - `int[]`, `float[]`, `bool[]`: comma-separated (`,`), preserving element order.
  - `string[]`: double-pipe separated (`||`), preserving element order.
  - Formula cells are read via `cell.result`.
- **Blank cells vs. defaults**: Blank cells omit properties; they do **not** automatically mean unrestricted conditions. Filling an absent nested branch can instantiate a new effect or an invalid conditions-only object — populate defaults only for effects that already exist or are deliberately introduced.
- **Category semantics**: Read category membership and validation semantics from the specific version and runtime helpers; never assume custom category IDs mean the same thing across versions or treat missing values as category `1`.
- **Sanity check limitation**: `ConfigGenerator` only compares `JSON.stringify` lengths of raw vs. decoded data; this is not a substitute for deep structural comparison, semantic equivalence, or server validation.

## 2. Safe Workbook Layout Changes
- Close affected workbooks before writing and check for `~$` lock files or concurrent edits. Snapshot original workbook bytes, parsed config, and `.bin` outputs outside the repos before mutation.
- Keep related columns together: new sub-properties belong beside existing properties of their parent, not at the far-right edge. Use header paths to locate columns (column letters describe current layout, not stable IDs).
- Use ExcelJS to read/validate logical cell values; for surgical layout edits, ZIP/XML manipulation (using existing generator dependencies rather than adding new tools) preserves workbook features a full rewrite can normalize or discard.
- Resolve sheet XML paths via `xl/workbook.xml` and its relationships — never infer the ZIP part from sheet order or `sheetId` (the same sheet name can map to different ZIP parts across versions).
- Moving/inserting/deleting cells must keep cell references and order, column widths, row heights, merged headers (remove collapsed merges, keep header groups extended over new children), dimensions, row spans, filters and filter-column indices, defined names, conditional-formatting/data-validation ranges, and formulas consistent.
- Move comments and their associated VML drawing anchors (VML row/col coordinates are 0-based; drawing positions/sizes may also need adjustment). Inspect relationships for other dependent drawings or tables before editing.
- Validate the candidate workbook in memory before writing: compare full parsed config against the intended result, verify exact column order, preserve unrelated cells/styles/comments, compare untouched ZIP entries byte-for-byte where practical, and verify source files did not change during preparation.

## 3. CO Skill Splitting, Merging, and Deletion
- `CoBasic` defines one CO per row. `passiveSkillIds`, `powerSkillIds`, and `superPowerSkillIds` are separate ordered groups; the active group replaces other groups rather than implicitly adding passive skills. Every referenced ID must resolve to one `CoSkill` row.
- For merges, compare full condition tuples within the same version, CO, and group, preserving the distinction between absent values and explicit valid `0`. Confirm runtime meaning of all filters and exemptions before assuming interchangeability.
- Reuse only the first matching skill in group order; if none matches, create an independent skill and add its ID only to that group. Verify ID uniqueness and block conventions (e.g., next free ID above existing IDs in the source's 100-ID block).
- Audit every reference to source and target IDs before changing shared rows (a skill can be shared by multiple COs/groups, including shared IDs such as `99999999`).
- Preserve aggregation semantics: combine additive offsets only when valid, never assume multipliers/flags/order-dependent effects can be added, and never attach an extracted effect to every matching skill.
- Preserve unrelated effects, behavior-sensitive group ordering, and display flags (`showZone`). If extraction leaves a source skill empty, remove or replace that row and update all references (no empty skills, duplicate IDs, dangling references, or unused newly created skills).
- Plan changes across all active versions first, keeping a temporary per-version source-to-target mapping until validation passes and snapshots are cleaned up.
