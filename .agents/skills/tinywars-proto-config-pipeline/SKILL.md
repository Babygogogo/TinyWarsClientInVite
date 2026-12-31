---
name: tinywars-proto-config-pipeline
description: >-
  Use when modifying CommonProto.proto, Excel game config workbooks (FullConfig*.xlsx),
  CO skills, client/server error codes, multilingual texts (langTextGenerator), or client UI skins (.exml / AllSkins.json),
  or when running ProtoGenerator, ConfigGenerator, ErrorCodeGenerator, langTextGenerator, or UiSkinGenerator
  and verifying generated outputs across TinyWarsClientInVite, TinyWarsGameServerCs,
  and TinyWarsExternals.
---

# TinyWars Proto, Config, Error Code, and UI Skin Pipeline

Work spans three sibling repositories under `d:\Project\TinyWars\`: `TinyWarsClientInVite`, `TinyWarsGameServerCs`, and `TinyWarsExternals`. Inspect each worktree before editing and preserve unrelated staged/unstaged changes.

## 1. Generators, Sources, and Outputs

### `ProtoGenerator` (`../TinyWarsExternals/utils/ProtoGenerator/`)
- **Authoritative source**: `protoSrc/CommonProto.proto` (edition `2024`, `package CommonProto`, `option features.enforce_naming_style = STYLE_LEGACY`). Never read it whole — use [common-proto-map.md](./references/common-proto-map.md) or targeted search.
- **Generator source**: `index.ts` -> compiled `index.js`. `publish.bat` runs `pbjs`/`pbts`, `node index.js`, `protoc`, and `dotnet publish ../CsharpDllGenerator/CommonProto/ -c Release`; it does **not** run `tsc` on `index.ts` (rebuild `index.js` first if `index.ts` changes).
- **Outputs**:
  - `TinyWarsClientInVite/src/networks/MessageCodes.ts`
  - `TinyWarsClientInVite/src/proto/schema/` (deleted & recreated; never put hand-written code here)
  - `TinyWarsGameServerCs/Twgs.Common/src/proto/accessors/` (deleted & recreated)
  - `TinyWarsExternals/serverDependencies/CsharpDll/CommonProto.dll` (via `../CsharpDllGenerator/CommonProto/CommonProto.cs`)
  - Note: Legacy client outputs (`clientDependencies\libs\ProtoSchema`) and map-cache converter schema generation have been removed from `ProtoGenerator`.
- **Pitfall**: `publish.bat` does not reliably halt after intermediate command failures and can still exit with code `0`. Always inspect the full output, check expected generated file diffs, and confirm via client `npm run check` and server `dotnet build`.

### `ConfigGenerator` (`../TinyWarsExternals/utils/ConfigGenerator/`)
- **Authoritative sources**: 7 active workbooks explicitly listed in `index.ts` (`Files`): `configSrc/FullConfigA0000000.xlsx` (Legacy), `FullConfigB0000000.xlsx`–`FullConfigB0000003.xlsx` (Test), `FullConfigC0000000.xlsx` (Dor), `FullConfigD0000000.xlsx` (Trilogy). Each is a complete independent version sharing the same schema; migrate each independently. Do **not** edit `oldConfigSrc/` or Excel `~$*` lock files.
- **Generator source**: `index.ts` (`publish.bat` runs `node index.js` directly; run `tsc` or `npm start` first if `index.ts` changes).
- **Outputs**: Binary outputs are written **only** to `TinyWarsGameServerCs/Resource/GameConfiguration/FullConfig*.bin` (single source of truth; the old client copy under `TinyWarsClientInVite/src/assets/resource/config/` has been removed, clients fetch configs via HTTP `/api/config/{ver}.bin` with IndexedDB `StoreGameConfig` caching, and client unit tests read server fixtures through `tests/helpers/load-game-config.mjs`, overridable via `TW_GAME_CONFIG_DIR`).
- **Spreadsheet & CO skill rules**: See [excel-config-and-co-skills.md](./references/excel-config-and-co-skills.md).

### `ErrorCodeGenerator` (`../TinyWarsExternals/utils/ErrorCodeGenerator/`)
- **Authoritative sources**: `src/SrcClientErrorCode.ts`, `src/SrcServerErrorCode.ts`.
- **Execution**: `publish.bat` runs `call tsc` then `call node ./dist/index.js`.
- **Outputs**:
  - `TinyWarsGameServerCs/Twgs.Common/src/Helpers/ServerErrorCode.cs`
  - `TinyWarsClientInVite/src/utils/ServerErrorCode.ts`
  - `TinyWarsClientInVite/src/utils/ClientErrorCode.ts`
- **Production inlining**: Client production builds inline `Utils_ServerErrorCode.ServerErrorCode.*` and `Utils_ClientErrorCode.ClientErrorCode.*` via `utils/vite/inlineConstantMaps.ts` and replace both runtime objects with `Object.freeze({})`. Use static 3-segment member access only (enforced by `tests/constant-map-inlining.test.mjs`).

### `langTextGenerator` (`../TinyWarsExternals/utils/langTextGenerator/`)
- **Authoritative sources**: `src/TextType.ts`, `src/CommonText.ts` (huge manual multilingual source — never read `src/CommonText.ts` whole; use targeted search or line-range reads near the end of `A`/`B`/`F` sections).
- **Execution**: `publish.bat` runs `call tsc` then `call node ./dist/index.js`, performing publish-time validation (`validateCommonText`: key/value structure, valid `TextType` ids, non-empty strings, and `F*` printf placeholder syntax and count consistency across zh/en/es) before writing outputs.
- **Outputs**:
  - `TinyWarsClientInVite/src/lang/TextType.ts` (inlined in client production builds via `utils/vite/inlineConstantMaps.ts`, enforced by `tests/constant-map-inlining.test.mjs`)
  - `TinyWarsClientInVite/src/lang/CommonText.{0,1,2}.json` (flat per-locale `Record<string, string>` dictionaries; the old monolithic `src/lang/CommonText.json` has been removed)

### `UiSkinGenerator` (`../TinyWarsExternals/utils/UiSkinGenerator/`)
- **Authoritative sources**: `resource/skins/**/*.exml` (do not place stray or backup files inside `resource/skins/`, as the converter recursively reads every file in that directory).
- **Locating skins from client code**: Find panel skin paths via `skinName` in `TinyWarsClientInVite/src/gamePanels/Dict.ts` (and non-panel pages, item renderers, or subcomponents via `Ui_Utils_UiSkinHelpers.loadSkinByPath(...)` or nested `skinName`/`itemRendererSkinName` attributes in `.exml`).
- **Generator source & execution**: `publish.bat` runs `cd utils\skinConverter` then `node index.js` (does **not** run `tsc` on `utils/skinConverter/index.ts`; rebuild `index.js` first if `index.ts` changes). Ignore unrelated legacy Egret subdirectories inside `UiSkinGenerator/` (`node_modules/`, `bin-debug/`, `bin-release/`, `libs/`, `src/`, `scripts/`, and `utils/*` other than `utils/skinConverter/` and `utils/defaultResUpdater/`) unless explicitly requested.
- **Output**: Overwrites `TinyWarsClientInVite/src/assets/resource/AllSkins.json` (never hand-edit this file).
- **Verification**: Confirm `publish.bat` completes with `fail: 0` (the converter throws if `failCount > 0`) and inspect the targeted skin entry diff in `AllSkins.json`.

### Resource Manifest (`defaultResUpdater`, `../TinyWarsExternals/utils/UiSkinGenerator/utils/defaultResUpdater/`)
- **Authoritative sources**: `UiSkinGenerator/resource/default.res.json` plus texture sheet JSONs (for the slim client output, client sheet JSONs under `TinyWarsClientInVite/src/assets/resource/` take precedence over upstream copies).
- **Execution**: Run `node index.js` directly from `../TinyWarsExternals/utils/UiSkinGenerator/utils/defaultResUpdater/` (kept separate from `UiSkinGenerator/publish.bat` so routine `.exml` skin rebuilds stay fast and noise-free).
- **Dual outputs & invariants**: Validates non-empty, unique resource `name`s (throws on duplicates), writes full `subkeys` back to `UiSkinGenerator/resource/default.res.json` for Egret Wing, and writes the slim manifest to `TinyWarsClientInVite/src/assets/resource/default.res.json` (never hand-edit) by stripping standard board keys matching `STANDARD_BOARD_KEY_REGEX` while preserving non-standard/legacy keys (such as `v00_*`/`v01_*`). Keep `STANDARD_BOARD_KEY_REGEX` strictly synced with `BOARD_SPRITE_KEY_REGEX` in `TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts`.
- **Verification**: Run `node --experimental-vm-modules --test tests/visual-assets-sprite-manifest.test.mjs` in `TinyWarsClientInVite` (checks manifest size, unique names, all 116 sheets / 74,882 frames, and cross-repo regex sync).

## 2. Execution & Schema Migration Rules
- **Run from each generator's own directory**: From Windows PowerShell, invoke `& $env:ComSpec /c publish.bat` (working-directory changes do not persist across separate tool calls).
- **Proto edition `2024` rules**: Preserve existing wire field numbers, and `reserve` removed field numbers rather than reusing them. Moving a field into another message is a wire-format change even if its name stays identical. Use numeric `reserved` declarations only (the installed protobufjs/protoc toolchain rejected quoted reserved field names).
- **Deployment order**: Apply schema, workbook, client/server runtime, validation, and focused regression-test changes together. Run `ProtoGenerator\publish.bat` **before** `ConfigGenerator\publish.bat`. Never hand-patch generated files; deploy runtime code, `CommonProto.dll`, and `.bin` configs as a matched set.
- **Trace all consumers beyond generated getters**:
  - Client: `src/coSkills/utils/{persistent,instantManual,instantMisc}/`, `src/units/Unit.ts`
  - Server: `Twgs.Common/src/coSkills/utils/{persistent,instantManual,instantMisc}/`, `Twgs.Common/src/units/Unit.cs`, `Twgs.Common/src/ProtoHelpers/PhCfgFullConfig.cs`, and `Twgs.Common/src/GameConfig/GcData.cs` (`GcData` invokes `PhCfgFullConfig` before extracting config data; new/moved effects must participate in both value checks and the enclosing "has at least one effect" check).

## 3. Verification Checklist
1. Compare decoded generated `.bin` configurations structurally against the intended parsed workbook data (do not rely solely on `ConfigGenerator`'s raw/decoded JSON length sanity check).
2. Verify each generated `.bin` in `TinyWarsGameServerCs/Resource/GameConfiguration/` is byte-identical to originals for layout-only workbook edits, and confirm no `.bin` files exist under `TinyWarsClientInVite/src/assets/resource/config/`.
3. For CO skill migrations, compare every CO and skill group before/after: ID validity & uniqueness, effect totals keyed by full condition tuple, ordered non-migrated effects, and `showZone` behavior.
4. Run full offline server legality validation for every active version using a temporary external console harness referencing `Twgs.Common`: parse each `.bin` with `FullConfig.Parser`, assert `getErrorCode() == NoError`, construct `GcData`, and verify cloned invalid/missing-condition and zero/empty-effect rejection cases.
5. Test actual runtime behavior: matching/nonmatching categories, CO-onboard exemptions, skill-area boundaries, positive/negative stacking, absent effects, affected unit call sites, and agreeing attribute helpers.
6. Run client `npm run check` + relevant focused tests (`node --experimental-vm-modules --test tests/<file>.test.mjs`) and server `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`.
7. Remove task-created temporary scripts, snapshots, and validation harnesses (keep them outside the repos while active). Update `AGENTS.md` / `.agents/skills/` if workflows or schemas change.
