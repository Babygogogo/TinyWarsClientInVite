---
name: tinywars-local-dev
description: >-
  Use when building, type-checking, running tests, debugging module imports or
  Node VM test loader issues, or executing generator batch scripts across
  TinyWarsClientInVite, TinyWarsGameServerCs, and TinyWarsExternals.
---

# TinyWars Local Development, Build, and Test Guide

## Client (`TinyWarsClientInVite` — Vite 8, TypeScript 6, ESM)
- **Type-check**: `npm run check` (`tsc --noEmit`)
- **Production build**: `npm run build` (`tsc && vite build`)
- **Dev server**: `npm run dev` (`vite --host`)
- **Tests**:
  - Focused test: `node --experimental-vm-modules --test tests/<name>.test.mjs`
  - Full suite: `npm test` | Egret circular-ref check: `npm run testEgretCircleRef`
  - Existing tests include: `co-skill-attack-range.test.mjs`, `co-skill-boarding.test.mjs`, `co-skill-boarding-cost.test.mjs`, `co-skill-fuel-consumption.test.mjs`, `co-skill-luck-range.test.mjs`, `co-skill-self-primary-ammo.test.mjs`, `co-skill-weather-immunity.test.mjs`, `single-player-dual-wars.test.mjs`, `outer-war-executors.test.mjs`, `roguelike-score-and-bonus.test.mjs`, `roguelike-dual-war.test.mjs`, `roguelike-map-validation.test.mjs`, `roguelike-m4-sync.test.mjs`, `roguelike-m5-ui.test.mjs`, `roguelike-m6-regression.test.mjs`.
- **Import convention**: Application implementation imports use the dual barrels enforced by `tests/internal-modules.test.mjs` (export order is significant in both: eager dependencies must precede consumers):
  - Core and board modules import only from `src/internal.ts` (never `src/internalLegacy.ts`, including `import type`).
  - Legacy UI panels, widgets, and shell modules import only from `src/internalLegacy.ts` (re-exports `./internal.ts`). Never add new legacy panels/widgets back into `src/internal.ts`.
- **Test module loaders**:
  - `loadInternalModules()` in `tests/helpers/load-modules.mjs` loads only `src/internal.ts` (fast Core-only default for unit tests).
  - `loadLegacyInternalModules()` in `tests/helpers/load-modules.mjs` (or `loadModules("internalLegacy.ts")` in `tests/module-loader.mjs`) loads `src/internalLegacy.ts` for tests that require legacy panels, widgets, or shell at runtime.
- **Node VM test loader caveat (`tests/module-loader.mjs`)**: Does not evaluate arbitrary Vite asset URL imports (such as `?url&no-inline`). If unrelated app initialization blocks a focused test, follow existing isolated source/schema-loading patterns in `tests/`, report the limitation, and never claim the full suite passed.

## Server (`TinyWarsGameServerCs` — .NET 10, Orleans 9.1.2)
- **Build command**: `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`
- Distinguish pre-existing NuGet warnings from new compilation or validation failures; never silently suppress failures.
- **Projects**: `Twgs.Common` (shared game logic, proto accessors/helpers, `GcData`), `Twgs.Grains.Interfaces`, `Twgs.Grains.Common`, `Twgs.MainServer` (copies `Resource/Certificate` and `Resource/GameConfiguration` on build).

## External Generator Scripts (Windows PowerShell)
- Run each `publish.bat` from its own directory using `& $env:ComSpec /c publish.bat` (working-directory changes do not persist across separate tool calls).
- `ProtoGenerator/publish.bat`, `ConfigGenerator/publish.bat`, and `UiSkinGenerator/publish.bat` (`utils/skinConverter/index.js`) execute `node index.js` directly — rebuild via `tsc` first if `index.ts` changed. `ErrorCodeGenerator/publish.bat` and `langTextGenerator/publish.bat` run `call tsc` automatically.

## Workspace Hygiene
- Inspect `git status` across touched repos before editing; preserve unrelated staged and unstaged changes.
- Keep temporary migration scripts, original snapshots, and validation harnesses outside the repos; delete only task-created temporary files after validation.
- Never update root `README.md` or stage/commit changes unless explicitly requested.
