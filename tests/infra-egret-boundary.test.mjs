import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const FORBIDDEN_GLOBALS = new Set([
  'CLIENT_VERSION',
  'GAME_VERSION',
  'TW_APK_INJECT',
  'TEXT_INPUT_CONTAINER',
  'TRANSPARENT_TOUCH_LAYER',
])

function listReactSourceFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return listReactSourceFiles(full)
    if (entry.name.endsWith('.d.ts')) return []
    return (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) ? [full] : []
  })
}

function findForbiddenGlobalAccesses(sourceFile, rel) {
  const violations = []

  function scan(node) {
    if (
      ts.isPropertyAccessExpression(node)
      && ts.isIdentifier(node.expression)
      && (node.expression.text === 'window' || node.expression.text === 'globalThis')
      && FORBIDDEN_GLOBALS.has(node.name.text)
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ${node.expression.text}.${node.name.text}`)
    }
    if (
      ts.isElementAccessExpression(node)
      && ts.isIdentifier(node.expression)
      && (node.expression.text === 'window' || node.expression.text === 'globalThis')
      && ts.isStringLiteral(node.argumentExpression)
      && FORBIDDEN_GLOBALS.has(node.argumentExpression.text)
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ${node.expression.text}["${node.argumentExpression.text}"]`)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

const BOUNDARY_PREFIXES = [
  'src/networks/',
  'src/notifications/',
  'src/localData/',
  'src/timer/',
  'src/sounds/',
  'src/gameConfigs/',
  'src/appSessions/',
  'src/auxiliaryTypes/',
  'src/lang/',
  'src/warSettings/',
  'src/warOperations/',
  'src/coSkills/',
  'src/warRules/',
  'src/warEvents/',
  'src/visualAssets/',
  'src/keyboard/',
]

const BOUNDARY_EXACT = new Set([
  'src/Logger.ts',
  'src/auxiliaryTypes/CachedDataAccessor.ts',
  'src/common/model/CommonModel.ts',
  'src/baseWar/model/BwHudHelpers.ts',
  'src/replayWar/model/RwWarBase.ts',
  'src/warEvents/actions/utils/SetViewpointExpr.ts',
  'src/helpers/GameFlow.ts',
  'src/helpers/Compatibility.ts',
  'src/helpers/NoSleep.ts',
  'src/helpers/FrameScheduler.ts',
  'src/helpers/InputGate.ts',
  'src/tween/Executor.ts',
  'src/graphics/Utils.ts',
  'src/mapEditors/models/MeDrawer.ts',
  'src/replayWar/Types.ts',
  'src/uiBridges/AppUiBridge.ts',
  'src/uiBridges/WarUiBridge.ts',
  'src/uiBridges/PanelOpenDataMap.ts',
  'src/uiBridges/PanelOverrideRegistry.ts',
  'src/uiBridges/BoardCameraBridge.ts',
  'src/uiBridges/BoardViewFactory.ts',
  'src/uiBridges/LegacyRuntime.ts',
  'src/uiBridges/MapPreviewBridge.ts',
  'src/uiBridges/MapPreviewActions.ts',
  'src/uiBridges/CanvasSurfaceBridge.ts',
  'src/helpers/AppEnv.ts',
  'src/helpers/ImageSource.ts',
  'src/lobby/model/LobbyBadgeStore.ts',
  'src/lobby/model/LobbyBadgeGateway.ts',
  'src/lobby/model/LobbyBadgeController.ts',
  'src/stages/DomHost.ts',
])

// Legacy UiPanel views living under src/sounds/panels/ that legitimately handle PointerUnifiedEventData via Egret events.
const SOUNDS_LEGACY_UI_ALLOWLIST = new Set([
  'src/sounds/panels/ChooseSingleBgmPanel.ts',
  'src/sounds/panels/SettingsPanel.ts',
])

function toPosixRelative(fileName) {
  return path.relative(root, fileName).split(path.sep).join('/')
}

function isForbiddenUiOrHostIdentifier(name) {
  return (
    name === 'FloatText'
    || name.endsWith('_FloatText')
    || name.endsWith('_LegacyFloatText')
    || name.startsWith('Ui_')
    || name.startsWith('GamePanels_')
    || name === 'ResManager'
    || name.startsWith('Stages_')
    || name.includes('_View_')
    || name.includes('_Views_')
  )
}

test('isForbiddenUiOrHostIdentifier matches forbidden UI/host identifiers without false positives', () => {
  const allowed = [
    'showFloatText',
    'UiBridges_AppUiBridge',
    'UiBridges_WarUiBridge',
    'UiBridges_PanelOpenDataMap',
    'UiBridges_PanelOverrideRegistry',
    'UiBridges_BoardCameraBridge',
    'UiBridges_BoardViewFactory',
    'UiBridges_LegacyRuntime',
    'UiBridges_MapPreviewBridge',
    'UiBridges_MapPreviewActions',
    'UiBridges_CanvasSurfaceBridge',
    'UiBridges_LegacyUiShell',
  ]
  for (const name of allowed) {
    assert.equal(isForbiddenUiOrHostIdentifier(name), false, `Should allow identifier: ${name}`)
  }

  const forbidden = [
    'FloatText',
    'Foo_FloatText',
    'UiBridges_LegacyFloatText',
    'Ui_Components_UiPanel',
    'GamePanels_Dict',
    'GamePanels_Manager',
    'ResManager',
    'Stages_StageManager',
    'ReplayWar_View_RwReplayListPanel',
    'Users_Views_UserLoginBackgroundPanel',
  ]
  for (const name of forbidden) {
    assert.equal(isForbiddenUiOrHostIdentifier(name), true, `Should forbid identifier: ${name}`)
  }
})

test('boundary modules and all Gateway/Proxy/Model/Provider/Store files contain zero Egret_* and zero forbidden UI/host references', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const matchedFiles = new Set()
  const matchedExact = new Set()
  const matchedPrefixes = new Set()
  const matchedAllowlist = new Set()
  let gatewayCount = 0
  let proxyCount = 0
  let modelCount = 0
  let providerCount = 0
  let storeCount = 0

  const egretViolations = []
  const uiOrHostViolations = []

  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile) continue
    const rel = toPosixRelative(sourceFile.fileName)
    if (!rel.startsWith('src/') || rel.startsWith('src/proto/')) continue

    if (SOUNDS_LEGACY_UI_ALLOWLIST.has(rel)) {
      matchedAllowlist.add(rel)
      continue
    }

    const isExact = BOUNDARY_EXACT.has(rel)
    const matchedPrefix = BOUNDARY_PREFIXES.find(prefix => rel.startsWith(prefix))
    const isGateway = rel.endsWith('Gateway.ts')
    const isProxy = rel.endsWith('Proxy.ts')
    const isModel = rel.endsWith('Model.ts')
    const isProvider = rel.endsWith('Provider.ts')
    const isStore = rel.endsWith('Store.ts')

    if (isExact) matchedExact.add(rel)
    if (matchedPrefix) matchedPrefixes.add(matchedPrefix)
    if (isGateway) ++gatewayCount
    if (isProxy) ++proxyCount
    if (isModel) ++modelCount
    if (isProvider) ++providerCount
    if (isStore) ++storeCount

    if (!isExact && !matchedPrefix && !isGateway && !isProxy && !isModel && !isProvider && !isStore) continue
    matchedFiles.add(rel)

    function scan(node) {
      if (ts.isIdentifier(node)) {
        const name = node.text
        if (name.startsWith('Egret_')) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          egretViolations.push(`${rel}:${line + 1} -> ${name}`)
        }
        if (isForbiddenUiOrHostIdentifier(name)) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          uiOrHostViolations.push(`${rel}:${line + 1} -> ${name}`)
        }
      }
      ts.forEachChild(node, scan)
    }

    scan(sourceFile)
  }

  // Non-vacuous coverage assertions
  for (const file of BOUNDARY_EXACT) {
    assert.ok(matchedExact.has(file), `Expected boundary file not found in TS program: ${file}`)
  }
  for (const prefix of BOUNDARY_PREFIXES) {
    assert.ok(matchedPrefixes.has(prefix), `Expected boundary prefix matched zero files: ${prefix}`)
  }
  for (const file of SOUNDS_LEGACY_UI_ALLOWLIST) {
    assert.ok(matchedAllowlist.has(file), `Stale sounds UI allowlist entry (file not found): ${file}`)
  }
  assert.ok(gatewayCount > 0, 'Expected at least one *Gateway.ts file in TS program')
  assert.ok(proxyCount > 0, 'Expected at least one *Proxy.ts file in TS program')
  assert.ok(modelCount > 0, 'Expected at least one *Model.ts file in TS program')
  assert.ok(providerCount > 0, 'Expected at least one *Provider.ts file in TS program')
  assert.ok(storeCount > 0, 'Expected at least one *Store.ts file in TS program')
  assert.ok(matchedFiles.has('src/chat/Provider.ts'), 'Expected src/chat/Provider.ts to be scanned')
  assert.ok(matchedFiles.has('src/users/Model.ts'), 'Expected src/users/Model.ts to be scanned')
  assert.ok(matchedFiles.has('src/auxiliaryTypes/ReadResource.ts'), 'Expected src/auxiliaryTypes/ReadResource.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/DomainReadModelRegistry.ts'), 'Expected src/appSessions/DomainReadModelRegistry.ts to be scanned')
  assert.ok(matchedFiles.has('src/chat/Store.ts'), 'Expected src/chat/Store.ts to be scanned')
  assert.ok(matchedFiles.has('src/mail/model/MailStore.ts'), 'Expected src/mail/model/MailStore.ts to be scanned')
  assert.ok(matchedFiles.has('src/broadcasts/Store.ts'), 'Expected src/broadcasts/Store.ts to be scanned')
  assert.ok(matchedFiles.has('src/changeLogs/Store.ts'), 'Expected src/changeLogs/Store.ts to be scanned')
  assert.ok(matchedFiles.has('src/visualAssets/SpriteManifest.ts'), 'Expected src/visualAssets/SpriteManifest.ts to be scanned')
  assert.ok(matchedFiles.has('src/visualAssets/ColorTokens.ts'), 'Expected src/visualAssets/ColorTokens.ts to be scanned')
  assert.ok(matchedFiles.has('src/visualAssets/TileIconLayers.ts'), 'Expected src/visualAssets/TileIconLayers.ts to be scanned')
  assert.ok(matchedFiles.has('src/visualAssets/UnitIconLayers.ts'), 'Expected src/visualAssets/UnitIconLayers.ts to be scanned')
  assert.ok(matchedFiles.has('src/visualAssets/IconLayerResolver.ts'), 'Expected src/visualAssets/IconLayerResolver.ts to be scanned')
  assert.ok(matchedFiles.has('src/visualAssets/MapThumbnailRenderer.ts'), 'Expected src/visualAssets/MapThumbnailRenderer.ts to be scanned')
  assert.ok(matchedFiles.has('src/uiBridges/CanvasSurfaceBridge.ts'), 'Expected src/uiBridges/CanvasSurfaceBridge.ts to be scanned')
  assert.ok(matchedFiles.has('src/uiBridges/PanelOpenDataMap.ts'), 'Expected src/uiBridges/PanelOpenDataMap.ts to be scanned')
  assert.ok(matchedFiles.has('src/uiBridges/BoardViewFactory.ts'), 'Expected src/uiBridges/BoardViewFactory.ts to be scanned')
  assert.ok(matchedFiles.has('src/uiBridges/LegacyRuntime.ts'), 'Expected src/uiBridges/LegacyRuntime.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/NavigationTypes.ts'), 'Expected src/appSessions/NavigationTypes.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/SessionDraftStore.ts'), 'Expected src/appSessions/SessionDraftStore.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/ActiveWarStore.ts'), 'Expected src/appSessions/ActiveWarStore.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/NavigationStore.ts'), 'Expected src/appSessions/NavigationStore.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/NavigationOverlayCoordinator.ts'), 'Expected src/appSessions/NavigationOverlayCoordinator.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/NavigationBackController.ts'), 'Expected src/appSessions/NavigationBackController.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/BlockStore.ts'), 'Expected src/appSessions/BlockStore.ts to be scanned')
  assert.ok(matchedFiles.has('src/baseWar/model/BwHudHelpers.ts'), 'Expected src/baseWar/model/BwHudHelpers.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/WarHudStore.ts'), 'Expected src/appSessions/WarHudStore.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/MeEditorStore.ts'), 'Expected src/appSessions/MeEditorStore.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/UnloadGuard.ts'), 'Expected src/appSessions/UnloadGuard.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/WarInputController.ts'), 'Expected src/appSessions/WarInputController.ts to be scanned')
  assert.ok(matchedFiles.has('src/appSessions/AuthController.ts'), 'Expected src/appSessions/AuthController.ts to be scanned')
  assert.ok(matchedFiles.has('src/lobby/model/LobbyBadgeStore.ts'), 'Expected src/lobby/model/LobbyBadgeStore.ts to be scanned')
  assert.ok(matchedFiles.has('src/lobby/model/LobbyBadgeGateway.ts'), 'Expected src/lobby/model/LobbyBadgeGateway.ts to be scanned')
  assert.ok(matchedFiles.has('src/lobby/model/LobbyBadgeController.ts'), 'Expected src/lobby/model/LobbyBadgeController.ts to be scanned')

  assert.deepEqual(egretViolations, [], `Unexpected Egret_* references in cleaned modules:\n${egretViolations.join('\n')}`)
  assert.deepEqual(uiOrHostViolations, [], `Unexpected UI/host references in cleaned modules:\n${uiOrHostViolations.join('\n')}`)
})

test('business source files never access window/globalThis env or legacy DOM globals directly', () => {
  const ALLOWLIST = new Set([
    'src/helpers/AppEnv.ts',
    'src/global.d.ts',
  ])

  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const scannedFiles = new Set()
  let sawAppEnv = false
  const violations = []

  for (const sourceFile of program.getSourceFiles()) {
    const rel = toPosixRelative(sourceFile.fileName)
    if (!rel.startsWith('src/') || rel.startsWith('src/proto/')) continue
    if (rel === 'src/helpers/AppEnv.ts') {
      sawAppEnv = true
      continue
    }
    if (sourceFile.isDeclarationFile || ALLOWLIST.has(rel)) continue
    scannedFiles.add(rel)
    violations.push(...findForbiddenGlobalAccesses(sourceFile, rel))
  }

  for (const file of listReactSourceFiles(path.join(root, 'src', 'react'))) {
    const rel = toPosixRelative(file)
    if (scannedFiles.has(rel) || ALLOWLIST.has(rel)) continue
    scannedFiles.add(rel)
    const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    const sourceFile = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, scriptKind)
    violations.push(...findForbiddenGlobalAccesses(sourceFile, rel))
  }

  assert.ok(scannedFiles.size > 500, `Expected >500 scanned src files, got ${scannedFiles.size}`)
  assert.equal(sawAppEnv, true, 'Expected src/helpers/AppEnv.ts in TS program')
  assert.deepEqual(violations, [], `Direct global env/DOM accesses found:\n${violations.join('\n')}`)
})

test('findForbiddenGlobalAccesses catches forbidden globals in synthetic src/react TSX and allows Helpers_AppEnv', () => {
  const sampleFile = path.join(root, 'src', 'react', 'Sample.tsx')
  const badSource = `
export function Bad() {
  const a = window.CLIENT_VERSION;
  const b = window.GAME_VERSION;
  const c = window.TW_APK_INJECT;
  const d = window.TEXT_INPUT_CONTAINER;
  const e = window.TRANSPARENT_TOUCH_LAYER;
  const f = globalThis["GAME_VERSION"];
  return <div>{a}{b}{c}{d}{e}{f}</div>;
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const badViolations = findForbiddenGlobalAccesses(badSf, 'src/react/Sample.tsx')
  assert.equal(badViolations.length, 6)
  assert.match(badViolations.join('\n'), /window\.CLIENT_VERSION/)
  assert.match(badViolations.join('\n'), /window\.GAME_VERSION/)
  assert.match(badViolations.join('\n'), /window\.TW_APK_INJECT/)
  assert.match(badViolations.join('\n'), /window\.TEXT_INPUT_CONTAINER/)
  assert.match(badViolations.join('\n'), /window\.TRANSPARENT_TOUCH_LAYER/)
  assert.match(badViolations.join('\n'), /globalThis\["GAME_VERSION"\]/)

  const goodSource = `
import { Helpers_AppEnv } from "../internal.ts";
export function Good() {
  return <div>{Helpers_AppEnv.getGameVersion()}</div>;
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  assert.deepEqual(findForbiddenGlobalAccesses(goodSf, 'src/react/Sample.tsx'), [])
})

function collectLegacyOnlyFilesFromBarrel() {
  const legacyBarrelPath = path.join(root, 'src', 'internalLegacy.ts')
  const legacySource = ts.createSourceFile(legacyBarrelPath, readFileSync(legacyBarrelPath, 'utf8'), ts.ScriptTarget.Latest, true)
  const legacyFiles = new Set()

  for (const stmt of legacySource.statements) {
    if (
      ts.isExportDeclaration(stmt)
      && !stmt.isTypeOnly
      && stmt.exportClause
      && ts.isNamespaceExport(stmt.exportClause)
      && stmt.moduleSpecifier
      && ts.isStringLiteral(stmt.moduleSpecifier)
    ) {
      const resolved = path.resolve(path.join(root, 'src'), stmt.moduleSpecifier.text)
      legacyFiles.add(toPosixRelative(resolved))
    }
  }

  return legacyFiles
}

function findForbiddenAsConcreteReferences(sourceFile, rel) {
  const boardRuntimeAliases = new Set(['Stages_BoardRuntime'])
  const violations = []

  function collectImportAliases(node) {
    if (
      ts.isImportSpecifier(node)
      && node.propertyName
      && node.propertyName.text === 'Stages_BoardRuntime'
    ) {
      boardRuntimeAliases.add(node.name.text)
    }
    ts.forEachChild(node, collectImportAliases)
  }
  collectImportAliases(sourceFile)

  let addedAlias = true
  while (addedAlias) {
    addedAlias = false
    function collectVarAliases(node) {
      if (
        ts.isVariableDeclaration(node)
        && ts.isIdentifier(node.name)
        && node.initializer
        && ts.isIdentifier(node.initializer)
        && boardRuntimeAliases.has(node.initializer.text)
        && !boardRuntimeAliases.has(node.name.text)
      ) {
        boardRuntimeAliases.add(node.name.text)
        addedAlias = true
      }
      ts.forEachChild(node, collectVarAliases)
    }
    collectVarAliases(sourceFile)
  }

  function scan(node) {
    if (
      ts.isPropertyAccessExpression(node)
      && ts.isIdentifier(node.expression)
      && boardRuntimeAliases.has(node.expression.text)
      && node.name.text.startsWith('asConcrete')
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ${node.expression.text}.${node.name.text}`)
    } else if (
      ts.isElementAccessExpression(node)
      && ts.isIdentifier(node.expression)
      && boardRuntimeAliases.has(node.expression.text)
      && (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
      && node.argumentExpression.text.startsWith('asConcrete')
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ${node.expression.text}["${node.argumentExpression.text}"]`)
    } else if (
      ts.isVariableDeclaration(node)
      && ts.isObjectBindingPattern(node.name)
      && node.initializer
      && ts.isIdentifier(node.initializer)
      && boardRuntimeAliases.has(node.initializer.text)
    ) {
      for (const element of node.name.elements) {
        const prop = element.propertyName ?? element.name
        if (
          (ts.isIdentifier(prop) || ts.isStringLiteral(prop) || ts.isNoSubstitutionTemplateLiteral(prop))
          && prop.text.startsWith('asConcrete')
        ) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(element.getStart(sourceFile))
          violations.push(`${rel}:${line + 1} -> destructured ${prop.text} from ${node.initializer.text}`)
        }
      }
    } else if (
      ts.isQualifiedName(node)
      && ts.isIdentifier(node.left)
      && boardRuntimeAliases.has(node.left.text)
      && node.right.text.startsWith('asConcrete')
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ${node.left.text}.${node.right.text}`)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('Legacy modules in internalLegacy.ts contain zero Stages_BoardRuntime.asConcrete* references (zero allowlist)', () => {
  const legacyFiles = collectLegacyOnlyFilesFromBarrel()
  assert.ok(legacyFiles.size > 300, `Expected >300 legacy-only modules in internalLegacy.ts, got ${legacyFiles.size}`)

  for (const expectedLegacy of [
    'src/baseWar/view/BwBoardTransformPanel.ts',
    'src/baseWar/view/BwDamagePreviewPanel.ts',
    'src/mapEditors/views/MeVisibilityPanel.ts',
    'src/singlePlayerWar/view/SpwTopPanel.ts',
    'src/mapEditors/views/MeTopPanel.ts',
    'src/uiBridges/LegacyUiShell.ts',
  ]) {
    assert.equal(legacyFiles.has(expectedLegacy), true, `Expected legacy module in internalLegacy.ts: ${expectedLegacy}`)
  }
  for (const expectedBoard of [
    'src/stages/BoardRuntime.ts',
    'src/stages/BoardHost.ts',
    'src/fields/FieldView.ts',
  ]) {
    assert.equal(legacyFiles.has(expectedBoard), false, `Board module must be excluded from legacy-only scan: ${expectedBoard}`)
  }

  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const scannedLegacyFiles = new Set()
  const violations = []

  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile) continue
    const rel = toPosixRelative(sourceFile.fileName)
    if (!legacyFiles.has(rel)) continue
    scannedLegacyFiles.add(rel)
    violations.push(...findForbiddenAsConcreteReferences(sourceFile, rel))
  }

  for (const file of listReactSourceFiles(path.join(root, 'src', 'react'))) {
    const rel = toPosixRelative(file)
    const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    const sourceFile = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, scriptKind)
    violations.push(...findForbiddenAsConcreteReferences(sourceFile, rel))
  }

  assert.equal(
    scannedLegacyFiles.size,
    legacyFiles.size,
    `Expected all ${legacyFiles.size} legacy modules in TS program, scanned ${scannedLegacyFiles.size}`,
  )
  assert.deepEqual(
    violations,
    [],
    `Unexpected Stages_BoardRuntime.asConcrete* references in legacy modules:\n${violations.join('\n')}`,
  )
})

test('findForbiddenAsConcreteReferences catches synthetic legacy casts and allows non-cast BoardRuntime lifecycle calls', () => {
  const sampleFile = path.join(root, 'src', 'baseWar', 'view', 'SyntheticPanel.ts')
  const goodSource = `
import { Stages_BoardRuntime, UiBridges_BoardCameraBridge } from "../../internalLegacy.ts";
export function ok(helper: { asConcreteCustom: (v: unknown) => unknown }, v: unknown) {
  Stages_BoardRuntime.install();
  Stages_BoardRuntime.uninstallForTest();
  helper.asConcreteCustom(v);
  UiBridges_BoardCameraBridge.rotateClockwise90();
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenAsConcreteReferences(goodSf, 'src/baseWar/view/SyntheticPanel.ts'), [])

  const badSource = `
import { Stages_BoardRuntime, Stages_BoardRuntime as BR } from "../../internalLegacy.ts";
export function bad(v: any) {
  Stages_BoardRuntime.asConcreteWarView(v);
  Stages_BoardRuntime?.asConcreteFieldView?.(v);
  Stages_BoardRuntime["asConcreteTileView"](v);
  Stages_BoardRuntime[\`asConcreteUnitView\`](v);
  const { asConcreteWeatherView, asConcreteCursorView: castCursor } = Stages_BoardRuntime;
  BR.asConcreteTileMapView(v);
  const rt = Stages_BoardRuntime;
  rt.asConcreteUnitMapView(v);
  type Fn = typeof Stages_BoardRuntime.asConcreteActionPlannerView;
  return { asConcreteWeatherView, castCursor, fn: null as unknown as Fn };
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenAsConcreteReferences(badSf, 'src/baseWar/view/SyntheticPanel.ts')
  assert.equal(badViolations.length, 9, `Expected 9 violations, got:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  for (const name of [
    'asConcreteWarView',
    'asConcreteFieldView',
    'asConcreteTileView',
    'asConcreteUnitView',
    'asConcreteWeatherView',
    'asConcreteCursorView',
    'asConcreteTileMapView',
    'asConcreteUnitMapView',
    'asConcreteActionPlannerView',
  ]) {
    assert.match(joined, new RegExp(name), `Expected violation mentioning ${name}`)
  }
})

function collectBoardOnlyFilesFromBarrel() {
  const boardBarrelPath = path.join(root, 'src', 'internalBoard.ts')
  const boardSource = ts.createSourceFile(boardBarrelPath, readFileSync(boardBarrelPath, 'utf8'), ts.ScriptTarget.Latest, true)
  const boardFiles = new Set()

  for (const stmt of boardSource.statements) {
    if (
      ts.isExportDeclaration(stmt)
      && !stmt.isTypeOnly
      && stmt.exportClause
      && ts.isNamespaceExport(stmt.exportClause)
      && stmt.moduleSpecifier
      && ts.isStringLiteral(stmt.moduleSpecifier)
    ) {
      const resolved = path.resolve(path.join(root, 'src'), stmt.moduleSpecifier.text)
      boardFiles.add(toPosixRelative(resolved))
    }
  }

  return boardFiles
}

function findForbiddenKeyboardManagerReferences(sourceFile, rel) {
  const violations = []

  function scan(node) {
    if (ts.isIdentifier(node) && node.text === 'Keyboard_KbManager') {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> Keyboard_KbManager`)
    } else if (
      ts.isElementAccessExpression(node)
      && (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
      && node.argumentExpression.text === 'Keyboard_KbManager'
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ["Keyboard_KbManager"]`)
    } else if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
      && node.moduleSpecifier
      && ts.isStringLiteral(node.moduleSpecifier)
      && /(?:^|\/)KbManager(?:\.ts)?$/.test(node.moduleSpecifier.text)
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> direct import ${node.moduleSpecifier.text}`)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('Board modules in internalBoard.ts contain zero Keyboard_KbManager references (zero allowlist)', () => {
  const boardFiles = collectBoardOnlyFilesFromBarrel()
  assert.ok(boardFiles.size >= 60, `Expected >=60 board-only modules in internalBoard.ts, got ${boardFiles.size}`)

  for (const expectedBoard of [
    'src/baseWar/view/BwCursorView.ts',
    'src/baseWar/view/WarView.ts',
    'src/stages/BoardHost.ts',
    'src/stages/BoardRuntime.ts',
  ]) {
    assert.equal(boardFiles.has(expectedBoard), true, `Expected board module in internalBoard.ts: ${expectedBoard}`)
  }
  for (const excludedFile of [
    'src/appSessions/WarInputController.ts',
    'src/keyboard/KbManager.ts',
    'src/baseWar/view/BwProduceUnitPanel.ts',
  ]) {
    assert.equal(boardFiles.has(excludedFile), false, `Non-board module must be excluded from board-only scan: ${excludedFile}`)
  }

  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const scannedBoardFiles = new Set()
  const violations = []

  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile) continue
    const rel = toPosixRelative(sourceFile.fileName)
    if (!boardFiles.has(rel)) continue
    scannedBoardFiles.add(rel)
    violations.push(...findForbiddenKeyboardManagerReferences(sourceFile, rel))
  }

  assert.equal(
    scannedBoardFiles.size,
    boardFiles.size,
    `Expected all ${boardFiles.size} board modules in TS program, scanned ${scannedBoardFiles.size}`,
  )
  assert.deepEqual(
    violations,
    [],
    `Unexpected Keyboard_KbManager references in board modules:\n${violations.join('\n')}`,
  )
})

test('findForbiddenKeyboardManagerReferences catches synthetic Board references and allows non-keyboard Board code', () => {
  const sampleFile = path.join(root, 'src', 'baseWar', 'view', 'SyntheticBoardView.ts')
  const goodSource = `
import { Helpers_PointerInput, Notifications_Dispatcher, Stages_BoardRuntime } from "../../internalBoard.ts";
// Keyboard_KbManager was moved to AppSessions_WarInputController.
export function onKeyboardHint() {
  void Helpers_PointerInput.PointerEventType.Press;
  void Notifications_Dispatcher.dispatch;
  void Stages_BoardRuntime.asConcreteWarView;
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenKeyboardManagerReferences(goodSf, 'src/baseWar/view/SyntheticBoardView.ts'), [])

  const badSource = `
import { Keyboard_KbManager, Keyboard_KbManager as KB } from "../../internalBoard.ts";
import type { Keyboard_KbManager as KBType } from "../../internalBoard.ts";
import * as Direct from "../../keyboard/KbManager.ts";
export function bad(board: Record<string, unknown>, cb: () => void) {
  Keyboard_KbManager.addListener(cb, this);
  void board["Keyboard_KbManager"];
  void board[\`Keyboard_KbManager\`];
  void KB;
  void (null as unknown as KBType);
  void Direct;
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenKeyboardManagerReferences(badSf, 'src/baseWar/view/SyntheticBoardView.ts')
  assert.equal(badViolations.length, 7, `Expected 7 violations, got:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /Keyboard_KbManager/)
  assert.match(joined, /\["Keyboard_KbManager"\]/)
  assert.match(joined, /direct import \.\.\/\.\.\/keyboard\/KbManager\.ts/)
})

const HOISTED_SPW_TOP_PANEL_NOTIFICATIONS = new Set([
  'MsgSpmCreateSfw',
  'MsgSpmSaveScw',
  'MsgSpmSaveSfw',
  'MsgSpmSaveSrw',
  'MsgCampaignSaveWar',
  'MsgRlwSaveWar',
])

const HOISTED_ME_TOP_PANEL_NOTIFICATIONS = new Set([
  'MsgMeSubmitNormalMap',
  'MsgMmReviewMap',
  'MsgMeDeleteSlot',
  'MsgCmSetCampaignMapRawData',
  'MsgRmSetLevelMapRawData',
])

function getPropertyNameText(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return name.text
  }
  return null
}

function findForbiddenNotificationSubscriptions(sourceFile, rel, forbiddenEventTypes) {
  const constStringBindings = new Map()

  function collectConstStrings(node) {
    if (
      ts.isVariableDeclaration(node)
      && ts.isIdentifier(node.name)
      && node.initializer
      && (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer))
      && node.parent
      && ts.isVariableDeclarationList(node.parent)
      && (node.parent.flags & ts.NodeFlags.Const) !== 0
    ) {
      constStringBindings.set(node.name.text, node.initializer.text)
    }
    ts.forEachChild(node, collectConstStrings)
  }
  collectConstStrings(sourceFile)

  function resolveStringValue(expr) {
    if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
      return expr.text
    }
    if (ts.isIdentifier(expr) && constStringBindings.has(expr.text)) {
      return constStringBindings.get(expr.text)
    }
    return null
  }

  const violations = []

  function scan(node) {
    if (ts.isPropertyAssignment(node) && getPropertyNameText(node.name) === 'type') {
      const val = resolveStringValue(node.initializer)
      if (val != null && forbiddenEventTypes.has(val)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> listener type "${val}"`)
      }
    } else if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const isAddEventListener = (
        ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'addEventListener'
      ) || (
        ts.isElementAccessExpression(node.expression)
        && (ts.isStringLiteral(node.expression.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.expression.argumentExpression))
        && node.expression.argumentExpression.text === 'addEventListener'
      )
      if (isAddEventListener) {
        const val = resolveStringValue(node.arguments[0])
        if (val != null && forbiddenEventTypes.has(val)) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          violations.push(`${rel}:${line + 1} -> addEventListener("${val}")`)
        }
      }
    } else if (
      ts.isIndexedAccessTypeNode(node)
      && ts.isLiteralTypeNode(node.indexType)
      && ts.isStringLiteral(node.indexType.literal)
      && forbiddenEventTypes.has(node.indexType.literal.text)
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> mapping type ["${node.indexType.literal.text}"]`)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('SpwTopPanel.ts and MeTopPanel.ts contain zero subscriptions to the 11 hoisted protocol notifications', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const spwRel = 'src/singlePlayerWar/view/SpwTopPanel.ts'
  const meRel = 'src/mapEditors/views/MeTopPanel.ts'
  const spwSf = program.getSourceFile(path.join(root, spwRel))
  const meSf = program.getSourceFile(path.join(root, meRel))
  assert.ok(spwSf != null, `Expected ${spwRel} in TS program`)
  assert.ok(meSf != null, `Expected ${meRel} in TS program`)

  // Non-vacuous check: verify scanner detects real active subscriptions in both panels
  assert.ok(
    findForbiddenNotificationSubscriptions(spwSf, spwRel, new Set(['LanguageChanged'])).length >= 1,
    `Expected AST scanner to match LanguageChanged subscription in ${spwRel}`,
  )
  assert.ok(
    findForbiddenNotificationSubscriptions(meSf, meRel, new Set(['MeDrawerModeChanged'])).length >= 1,
    `Expected AST scanner to match MeDrawerModeChanged subscription in ${meRel}`,
  )

  const spwViolations = findForbiddenNotificationSubscriptions(spwSf, spwRel, HOISTED_SPW_TOP_PANEL_NOTIFICATIONS)
  const meViolations = findForbiddenNotificationSubscriptions(meSf, meRel, HOISTED_ME_TOP_PANEL_NOTIFICATIONS)

  assert.deepEqual(spwViolations, [], `Unexpected hoisted subscriptions in ${spwRel}:\n${spwViolations.join('\n')}`)
  assert.deepEqual(meViolations, [], `Unexpected hoisted subscriptions in ${meRel}:\n${meViolations.join('\n')}`)
})

test('findForbiddenNotificationSubscriptions catches synthetic panel subscriptions and allows non-hoisted notifications and request calls', () => {
  const allHoisted = new Set([
    ...HOISTED_SPW_TOP_PANEL_NOTIFICATIONS,
    ...HOISTED_ME_TOP_PANEL_NOTIFICATIONS,
  ])
  const sampleFile = path.join(root, 'src', 'singlePlayerWar', 'view', 'SyntheticTopPanel.ts')
  const goodSource = `
// MsgSpmCreateSfw is handled by WarSessionController.
export class GoodPanel {
  public init() {
    const label = "MsgSpmCreateSfw";
    void label;
    this._setNotifyListenerArray([
      { type: "LanguageChanged", callback: this.onLang },
      { type: "MsgChatAddMessage", callback: this.onChat },
      { type: "MeDrawerModeChanged", callback: this.onMode },
    ]);
    SinglePlayerMode_Model_SpmProxy.reqSpmCreateSfw({});
  }
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenNotificationSubscriptions(goodSf, 'src/singlePlayerWar/view/SyntheticTopPanel.ts', allHoisted), [])

  const badSource = `
const EV = "MsgMeSubmitNormalMap";
const EV2 = "MsgMeDeleteSlot";
export class BadPanel {
  public init(dispatcher: any, e: Notifications_Mapping.Mapping["MsgSpmSaveScw"]) {
    void e;
    this._setNotifyListenerArray([
      { type: "MsgSpmCreateSfw", callback: this.a },
      { type: \`MsgRlwSaveWar\`, callback: this.b },
      { type: EV, callback: this.c },
    ]);
    Notifications_Dispatcher.addEventListener("MsgMmReviewMap", this.d);
    dispatcher["addEventListener"](EV2, this.f);
  }
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenNotificationSubscriptions(badSf, 'src/singlePlayerWar/view/SyntheticTopPanel.ts', allHoisted)
  assert.equal(badViolations.length, 6, `Expected 6 violations, got:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  for (const eventName of [
    'MsgSpmSaveScw',
    'MsgSpmCreateSfw',
    'MsgRlwSaveWar',
    'MsgMeSubmitNormalMap',
    'MsgMmReviewMap',
    'MsgMeDeleteSlot',
  ]) {
    assert.match(joined, new RegExp(eventName), `Expected violation mentioning ${eventName}`)
  }
})

const COORDINATOR_FORBIDDEN_WAR_NAMESPACES = new Set([
  'HalfwayReplayWar_Model_HrwWar',
  'MultiPlayerWar_Model_MpwWar',
  'ReplayWar_Model_RwWar',
  'SinglePlayerWars_War',
])

const COORDINATOR_FORBIDDEN_WAR_CLASSES = new Set([
  'HrwWar',
  'MpwWar',
  'RwWar',
  'SpwWar',
])

function unwrapParenthesized(expr) {
  let cur = expr
  while (ts.isParenthesizedExpression(cur)) {
    cur = cur.expression
  }
  return cur
}

function hasIdentifier(sourceFile, targetName) {
  let found = false
  function scan(node) {
    if (found) return
    if (ts.isIdentifier(node) && node.text === targetName) {
      found = true
      return
    }
    ts.forEachChild(node, scan)
  }
  scan(sourceFile)
  return found
}

function findForbiddenBwWarHudCoordinatorPatterns(sourceFile, rel) {
  const violations = [
    ...findForbiddenNotificationSubscriptions(sourceFile, rel, new Set(['ActionPlannerStateSet'])),
  ]

  const forbiddenNamespaceAliases = new Set(COORDINATOR_FORBIDDEN_WAR_NAMESPACES)
  const forbiddenClassAliases = new Set(COORDINATOR_FORBIDDEN_WAR_CLASSES)

  function collectImportAliases(node) {
    if (
      ts.isImportSpecifier(node)
      && node.propertyName
      && COORDINATOR_FORBIDDEN_WAR_NAMESPACES.has(node.propertyName.text)
    ) {
      forbiddenNamespaceAliases.add(node.name.text)
    }
    ts.forEachChild(node, collectImportAliases)
  }
  collectImportAliases(sourceFile)

  let changed = true
  while (changed) {
    changed = false
    function collectVarAliases(node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const init = unwrapParenthesized(node.initializer)
        if (ts.isIdentifier(node.name)) {
          if (ts.isIdentifier(init)) {
            if (forbiddenNamespaceAliases.has(init.text) && !forbiddenNamespaceAliases.has(node.name.text)) {
              forbiddenNamespaceAliases.add(node.name.text)
              changed = true
            }
            if (forbiddenClassAliases.has(init.text) && !forbiddenClassAliases.has(node.name.text)) {
              forbiddenClassAliases.add(node.name.text)
              changed = true
            }
          } else if (
            ts.isPropertyAccessExpression(init)
            && ts.isIdentifier(init.expression)
            && forbiddenNamespaceAliases.has(init.expression.text)
            && !forbiddenClassAliases.has(node.name.text)
          ) {
            forbiddenClassAliases.add(node.name.text)
            changed = true
          } else if (
            ts.isElementAccessExpression(init)
            && ts.isIdentifier(init.expression)
            && forbiddenNamespaceAliases.has(init.expression.text)
            && !forbiddenClassAliases.has(node.name.text)
          ) {
            forbiddenClassAliases.add(node.name.text)
            changed = true
          }
        } else if (
          ts.isObjectBindingPattern(node.name)
          && ts.isIdentifier(init)
          && forbiddenNamespaceAliases.has(init.text)
        ) {
          for (const element of node.name.elements) {
            if (ts.isIdentifier(element.name) && !forbiddenClassAliases.has(element.name.text)) {
              forbiddenClassAliases.add(element.name.text)
              changed = true
            }
          }
        }
      }
      ts.forEachChild(node, collectVarAliases)
    }
    collectVarAliases(sourceFile)
  }

  function scan(node) {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) {
      const rhs = unwrapParenthesized(node.right)
      if (ts.isIdentifier(rhs) && forbiddenClassAliases.has(rhs.text)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> instanceof ${rhs.text}`)
      } else if (
        ts.isPropertyAccessExpression(rhs)
        && ts.isIdentifier(rhs.expression)
        && forbiddenNamespaceAliases.has(rhs.expression.text)
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> instanceof ${rhs.getText(sourceFile)}`)
      } else if (
        ts.isElementAccessExpression(rhs)
        && ts.isIdentifier(rhs.expression)
        && forbiddenNamespaceAliases.has(rhs.expression.text)
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> instanceof ${rhs.getText(sourceFile)}`)
      }
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('BwWarHudCoordinator.ts contains zero ActionPlannerStateSet subscriptions and zero war subclass instanceof checks', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const coordRel = 'src/baseWar/view/BwWarHudCoordinator.ts'
  const coordSf = program.getSourceFile(path.join(root, coordRel))
  assert.ok(coordSf != null, `Expected ${coordRel} in TS program`)
  assert.equal(
    hasIdentifier(coordSf, 'AppSessions_WarHudStore'),
    true,
    `Expected thinned ${coordRel} to reference AppSessions_WarHudStore`,
  )

  const violations = findForbiddenBwWarHudCoordinatorPatterns(coordSf, coordRel)
  assert.deepEqual(violations, [], `Unexpected coordinator violations in ${coordRel}:\n${violations.join('\n')}`)
})

test('findForbiddenBwWarHudCoordinatorPatterns catches synthetic subscriptions and instanceof checks while allowing WarHudStore subscription', () => {
  const sampleFile = path.join(root, 'src', 'baseWar', 'view', 'SyntheticCoordinator.ts')
  const goodSource = `
import { AppSessions_WarHudStore } from "../../internalLegacy.ts";
// ActionPlannerStateSet and SinglePlayerWars_War.War were moved to WarHudStore.
export function init(err: unknown) {
  const label = "ActionPlannerStateSet";
  void label;
  if (err instanceof Error) {
    throw err;
  }
  return AppSessions_WarHudStore.subscribeSelector(s => s.overlays, () => {});
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenBwWarHudCoordinatorPatterns(goodSf, 'src/baseWar/view/SyntheticCoordinator.ts'), [])

  const badSource = `
import {
  HalfwayReplayWar_Model_HrwWar,
  MultiPlayerWar_Model_MpwWar,
  Notifications_Dispatcher,
  ReplayWar_Model_RwWar,
  SinglePlayerWars_War,
  SinglePlayerWars_War as SPW,
  type Notifications_Mapping,
} from "../../internalLegacy.ts";
const EV = "ActionPlannerStateSet";
const MpwCtor = MultiPlayerWar_Model_MpwWar.MpwWar;
const { War: SpwCtor } = SinglePlayerWars_War;
export function bad(war: any, fn: () => void, SpwWar: any, e: Notifications_Mapping.Mapping["ActionPlannerStateSet"]) {
  void e;
  const listeners = [{ type: "ActionPlannerStateSet", callback: fn }];
  Notifications_Dispatcher.addEventListener(EV, fn);
  void listeners;
  return (
    war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar
    || war instanceof MultiPlayerWar_Model_MpwWar.MpwWar
    || war instanceof ReplayWar_Model_RwWar.RwWar
    || war instanceof SinglePlayerWars_War.War
    || war instanceof SPW.War
    || war instanceof MpwCtor
    || war instanceof SpwCtor
    || war instanceof SpwWar
  );
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenBwWarHudCoordinatorPatterns(badSf, 'src/baseWar/view/SyntheticCoordinator.ts')
  assert.equal(badViolations.length, 11, `Expected 11 violations, got:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  for (const snippet of [
    'ActionPlannerStateSet',
    'HalfwayReplayWar_Model_HrwWar.HrwWar',
    'MultiPlayerWar_Model_MpwWar.MpwWar',
    'ReplayWar_Model_RwWar.RwWar',
    'SinglePlayerWars_War.War',
    'SPW.War',
    'instanceof MpwCtor',
    'instanceof SpwCtor',
    'instanceof SpwWar',
  ]) {
    assert.ok(joined.includes(snippet), `Expected violation mentioning ${snippet}\n${joined}`)
  }
})

function isSpliceMemberAccess(expr) {
  return (
    ts.isPropertyAccessExpression(expr)
    && expr.name.text === 'splice'
  ) || (
    ts.isElementAccessExpression(expr)
    && (ts.isStringLiteral(expr.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(expr.argumentExpression))
    && expr.argumentExpression.text === 'splice'
  )
}

function findForbiddenMeTopPanelRecentBrushHistory(sourceFile, rel) {
  const violations = []

  function scan(node) {
    if (ts.isIdentifier(node) && node.text === 'MaxLengthForListRecent') {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> MaxLengthForListRecent`)
    } else if (ts.isCallExpression(node)) {
      if (
        isSpliceMemberAccess(node.expression)
        || (
          ts.isPropertyAccessExpression(node.expression)
          && (node.expression.name.text === 'call' || node.expression.name.text === 'apply')
          && isSpliceMemberAccess(node.expression.expression)
        )
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> splice(...)`)
      }
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('MeTopPanel.ts contains zero local MaxLengthForListRecent constants and zero brush-history splice calls', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const meRel = 'src/mapEditors/views/MeTopPanel.ts'
  const meSf = program.getSourceFile(path.join(root, meRel))
  assert.ok(meSf != null, `Expected ${meRel} in TS program`)
  assert.equal(
    hasIdentifier(meSf, 'AppSessions_MeEditorStore'),
    true,
    `Expected ${meRel} to reference AppSessions_MeEditorStore`,
  )
  assert.equal(
    hasIdentifier(meSf, '_listRecent'),
    true,
    `Expected ${meRel} to reference _listRecent`,
  )

  const violations = findForbiddenMeTopPanelRecentBrushHistory(meSf, meRel)
  assert.deepEqual(violations, [], `Unexpected recent-brush history violations in ${meRel}:\n${violations.join('\n')}`)
})

test('findForbiddenMeTopPanelRecentBrushHistory catches synthetic MaxLengthForListRecent and splice calls while allowing MeEditorStore sync', () => {
  const sampleFile = path.join(root, 'src', 'mapEditors', 'views', 'SyntheticMeTopPanel.ts')
  const goodSource = `
import { AppSessions_MeEditorStore } from "../../internalLegacy.ts";
// MaxLengthForListRecent and newDataArray.splice were moved to MeEditorStore.
export class GoodMeTopPanel {
  private _listRecent: { bindData: (items: unknown[]) => void } = { bindData: () => {} };
  public subscribe() {
    const label = "MaxLengthForListRecent";
    void label;
    return AppSessions_MeEditorStore.subscribeSelector(
      s => s.recentBrushes,
      recentBrushes => {
        const dataArray = recentBrushes.map(item => item);
        this._listRecent.bindData(dataArray);
      },
    );
  }
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenMeTopPanelRecentBrushHistory(goodSf, 'src/mapEditors/views/SyntheticMeTopPanel.ts'), [])

  const badSource = `
const MaxLengthForListRecent = 30;
export function bad(newDataArray: unknown[], item: unknown) {
  newDataArray.splice(0, 0, item);
  newDataArray["splice"](0, 0, item);
  newDataArray[\`splice\`](0, 0, item);
  Array.prototype.splice.call(newDataArray, 0, 0, item);
  newDataArray.length = Math.min(MaxLengthForListRecent, newDataArray.length);
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenMeTopPanelRecentBrushHistory(badSf, 'src/mapEditors/views/SyntheticMeTopPanel.ts')
  assert.equal(badViolations.length, 6, `Expected 6 violations, got:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /MaxLengthForListRecent/)
  assert.match(joined, /splice/)
})

const COMMON_BLOCK_PANEL_ALLOWLIST = new Set([
  'src/gamePanels/Dict.ts',
  'src/gamePanels/Manager.ts',
  'src/common/view/CommonBlockPanel.ts',
  'src/uiBridges/LegacyUiBridgeAdapter.ts',
  'src/uiBridges/LegacyScenePanelSync.ts',
  'src/uiBridges/LegacyUiShell.ts',
  'src/uiBridges/PanelOpenDataMap.ts',
  'src/internalLegacy.ts',
  'src/react/bridge/ReactPanelRegistry.ts',
])

function findForbiddenCommonBlockPanelReferences(sourceFile, rel) {
  const violations = []

  function scan(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (
        node.moduleSpecifier
        && ts.isStringLiteral(node.moduleSpecifier)
        && /(?:^|\/)CommonBlockPanel(?:\.ts)?$/.test(node.moduleSpecifier.text)
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> module specifier "${node.moduleSpecifier.text}"`)
      }
      if (node.importClause) ts.forEachChild(node.importClause, scan)
      if (node.exportClause) ts.forEachChild(node.exportClause, scan)
      return
    }
    if (ts.isIdentifier(node) && (node.text === 'CommonBlockPanel' || node.text === 'Common_View_CommonBlockPanel')) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ${node.text}`)
    } else if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      && node.text === 'CommonBlockPanel'
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> "${node.text}"`)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('src files outside the 9-file infrastructure allowlist contain zero CommonBlockPanel references', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const scannedFiles = new Set()
  const matchedAllowlist = new Set()
  const violations = []

  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile) continue
    const rel = toPosixRelative(sourceFile.fileName)
    if (!rel.startsWith('src/') || rel.startsWith('src/proto/')) continue
    if (COMMON_BLOCK_PANEL_ALLOWLIST.has(rel)) {
      matchedAllowlist.add(rel)
      continue
    }
    scannedFiles.add(rel)
    violations.push(...findForbiddenCommonBlockPanelReferences(sourceFile, rel))
  }

  for (const file of listReactSourceFiles(path.join(root, 'src', 'react'))) {
    const rel = toPosixRelative(file)
    if (scannedFiles.has(rel)) continue
    if (COMMON_BLOCK_PANEL_ALLOWLIST.has(rel)) {
      matchedAllowlist.add(rel)
      continue
    }
    scannedFiles.add(rel)
    const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    const sourceFile = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, scriptKind)
    violations.push(...findForbiddenCommonBlockPanelReferences(sourceFile, rel))
  }

  assert.ok(scannedFiles.size > 500, `Expected >500 scanned src files, got ${scannedFiles.size}`)
  for (const allowedFile of COMMON_BLOCK_PANEL_ALLOWLIST) {
    assert.ok(matchedAllowlist.has(allowedFile), `Stale CommonBlockPanel allowlist entry (file not found): ${allowedFile}`)
  }
  assert.deepEqual(
    violations,
    [],
    `Unexpected CommonBlockPanel references outside infrastructure allowlist:\n${violations.join('\n')}`,
  )
})

test('findForbiddenCommonBlockPanelReferences catches synthetic violations and allows AppUiBridge block helpers and comments', () => {
  const sampleFile = path.join(root, 'src', 'replayWar', 'view', 'SyntheticPanel.ts')
  const goodSource = `
import { UiBridges_AppUiBridge } from "../../internalLegacy.ts";
// CommonBlockPanel is managed internally by AppSessions_BlockStore and LegacyUiBridgeAdapter.
export async function ok(task: () => Promise<void>) {
  const release = UiBridges_AppUiBridge.acquireBlock({ title: "T", content: "C" });
  release();
  UiBridges_AppUiBridge.releaseBlockByKey("k");
  await UiBridges_AppUiBridge.withBlock({ title: "T", content: "C" }, task);
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenCommonBlockPanelReferences(goodSf, 'src/replayWar/view/SyntheticPanel.ts'), [])

  const badSource = `
import { Common_View_CommonBlockPanel } from "../../internalLegacy.ts";
import * as Blk from "../common/view/CommonBlockPanel.ts";
export function bad(GamePanels_Dict: any, dict: any) {
  void GamePanels_Dict.getDict().CommonBlockPanel;
  void dict["CommonBlockPanel"];
  void dict[\`CommonBlockPanel\`];
  const { CommonBlockPanel } = dict;
  const id = "CommonBlockPanel";
  void Common_View_CommonBlockPanel;
  void Blk;
  void CommonBlockPanel;
  void id;
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenCommonBlockPanelReferences(badSf, 'src/replayWar/view/SyntheticPanel.ts')
  assert.ok(badViolations.length >= 7, `Expected >=7 violations, got:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /Common_View_CommonBlockPanel/)
  assert.match(joined, /module specifier "\.\.\/common\/view\/CommonBlockPanel\.ts"/)
  assert.match(joined, /-> CommonBlockPanel/)
  assert.match(joined, /-> "CommonBlockPanel"/)
})

function isNonReferencePropertyName(node) {
  const parent = node.parent
  if (!parent) return false
  return (ts.isPropertyAccessExpression(parent) && parent.name === node)
    || (ts.isEnumMember(parent) && parent.name === node)
    || (ts.isPropertyAssignment(parent) && parent.name === node)
    || (ts.isPropertyDeclaration(parent) && parent.name === node)
    || (ts.isPropertySignature(parent) && parent.name === node)
    || (ts.isMethodDeclaration(parent) && parent.name === node)
    || (ts.isMethodSignature(parent) && parent.name === node)
    || (ts.isGetAccessorDeclaration(parent) && parent.name === node)
    || (ts.isSetAccessorDeclaration(parent) && parent.name === node)
    || (ts.isQualifiedName(parent) && parent.right === node)
}

function findForbiddenLegacyUiShellSymbolReferences(sourceFile, rel, { symbolName, moduleSpecifierPattern }) {
  const barrelNamespaceAliases = new Set()
  const forbiddenAliases = new Set([symbolName])
  const violations = []

  const isBarrelSpecifier = specifier => /(?:^|\/)internal(?:Board|Legacy)?(?:\.ts)?$/.test(specifier)
  const isForbiddenModuleSpecifier = specifier => moduleSpecifierPattern.test(specifier)

  function collectImports(node) {
    if (
      ts.isImportDeclaration(node)
      && node.importClause
      && node.importClause.namedBindings
      && ts.isNamespaceImport(node.importClause.namedBindings)
      && ts.isStringLiteral(node.moduleSpecifier)
      && isBarrelSpecifier(node.moduleSpecifier.text)
    ) {
      barrelNamespaceAliases.add(node.importClause.namedBindings.name.text)
    }
    if (ts.isImportSpecifier(node)) {
      const imported = node.propertyName ?? node.name
      if (imported.text === symbolName) {
        forbiddenAliases.add(node.name.text)
      }
    }
    ts.forEachChild(node, collectImports)
  }
  collectImports(sourceFile)

  const isBarrelSymbolExpr = expr => {
    const unwrapped = unwrapParenthesized(expr)
    if (
      ts.isPropertyAccessExpression(unwrapped)
      && ts.isIdentifier(unwrapped.expression)
      && barrelNamespaceAliases.has(unwrapped.expression.text)
      && unwrapped.name.text === symbolName
    ) {
      return true
    }
    if (
      ts.isElementAccessExpression(unwrapped)
      && ts.isIdentifier(unwrapped.expression)
      && barrelNamespaceAliases.has(unwrapped.expression.text)
      && (ts.isStringLiteral(unwrapped.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(unwrapped.argumentExpression))
      && unwrapped.argumentExpression.text === symbolName
    ) {
      return true
    }
    return false
  }

  let changed = true
  while (changed) {
    changed = false
    function collectVarAliases(node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const init = unwrapParenthesized(node.initializer)
        if (ts.isIdentifier(node.name)) {
          const referencesSymbol = (ts.isIdentifier(init) && forbiddenAliases.has(init.text))
            || isBarrelSymbolExpr(init)
          if (referencesSymbol && !forbiddenAliases.has(node.name.text)) {
            forbiddenAliases.add(node.name.text)
            changed = true
          }
        } else if (
          ts.isObjectBindingPattern(node.name)
          && ts.isIdentifier(init)
          && barrelNamespaceAliases.has(init.text)
        ) {
          for (const element of node.name.elements) {
            const prop = element.propertyName ?? element.name
            if (
              (ts.isIdentifier(prop) || ts.isStringLiteral(prop) || ts.isNoSubstitutionTemplateLiteral(prop))
              && prop.text === symbolName
              && ts.isIdentifier(element.name)
              && !forbiddenAliases.has(element.name.text)
            ) {
              forbiddenAliases.add(element.name.text)
              changed = true
            }
          }
        }
      }
      ts.forEachChild(node, collectVarAliases)
    }
    collectVarAliases(sourceFile)
  }

  const reportedBindingLhs = new Set()

  function markViolation(node, detail) {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
    violations.push(`${rel}:${line + 1} -> ${detail}`)
  }

  function scan(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
      && node.moduleSpecifier
      && ts.isStringLiteral(node.moduleSpecifier)
      && isForbiddenModuleSpecifier(node.moduleSpecifier.text)
    ) {
      markViolation(node, `module specifier "${node.moduleSpecifier.text}"`)
    }
    if (
      ts.isCallExpression(node)
      && node.expression.kind === ts.SyntaxKind.ImportKeyword
      && node.arguments.length >= 1
      && ts.isStringLiteral(node.arguments[0])
      && isForbiddenModuleSpecifier(node.arguments[0].text)
    ) {
      markViolation(node, `dynamic import "${node.arguments[0].text}"`)
    }
    if (ts.isImportSpecifier(node)) {
      const imported = node.propertyName ?? node.name
      if (imported.text === symbolName) {
        markViolation(node, `import ${imported.text}`)
      }
      return
    }
    if (
      ts.isVariableDeclaration(node)
      && node.initializer
      && ts.isIdentifier(node.name)
    ) {
      const init = unwrapParenthesized(node.initializer)
      if ((ts.isIdentifier(init) && forbiddenAliases.has(init.text)) || isBarrelSymbolExpr(init)) {
        reportedBindingLhs.add(node.name)
      }
    }
    if (
      ts.isBindingElement(node)
      && node.parent
      && ts.isObjectBindingPattern(node.parent)
      && node.parent.parent
      && ts.isVariableDeclaration(node.parent.parent)
      && node.parent.parent.initializer
      && ts.isIdentifier(unwrapParenthesized(node.parent.parent.initializer))
      && barrelNamespaceAliases.has(unwrapParenthesized(node.parent.parent.initializer).text)
    ) {
      const prop = node.propertyName ?? node.name
      if (
        (ts.isIdentifier(prop) || ts.isStringLiteral(prop) || ts.isNoSubstitutionTemplateLiteral(prop))
        && prop.text === symbolName
      ) {
        markViolation(node, `destructured ${prop.text}`)
        if (ts.isIdentifier(node.name)) {
          reportedBindingLhs.add(node.name)
        }
        return
      }
    }
    if (
      ts.isPropertyAccessExpression(node)
      && ts.isIdentifier(node.expression)
      && barrelNamespaceAliases.has(node.expression.text)
      && node.name.text === symbolName
    ) {
      markViolation(node, `${node.expression.text}.${symbolName}`)
      return
    }
    if (
      ts.isElementAccessExpression(node)
      && ts.isIdentifier(node.expression)
      && barrelNamespaceAliases.has(node.expression.text)
      && (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
      && node.argumentExpression.text === symbolName
    ) {
      markViolation(node, `${node.expression.text}["${symbolName}"]`)
      return
    }
    if (
      ts.isIdentifier(node)
      && forbiddenAliases.has(node.text)
      && !isNonReferencePropertyName(node)
      && !reportedBindingLhs.has(node)
    ) {
      markViolation(node, node.text)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

function findForbiddenLegacyUiShellBoardRuntimeReferences(sourceFile, rel) {
  return findForbiddenLegacyUiShellSymbolReferences(sourceFile, rel, {
    symbolName: 'Stages_BoardRuntime',
    moduleSpecifierPattern: /(?:^|\/)BoardRuntime(?:\.ts)?$/,
  })
}

function findForbiddenLegacyUiShellUiSizerHelpersReferences(sourceFile, rel) {
  return findForbiddenLegacyUiShellSymbolReferences(sourceFile, rel, {
    symbolName: 'Ui_Utils_UiSizerHelpers',
    moduleSpecifierPattern: /(?:^|\/)UiSizerHelpers(?:\.ts)?$/,
  })
}

test('LegacyUiShell.ts contains zero Stages_BoardRuntime references (zero allowlist)', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const shellRel = 'src/uiBridges/LegacyUiShell.ts'
  const shellSf = program.getSourceFile(path.join(root, shellRel))
  assert.ok(shellSf != null, `Expected ${shellRel} in TS program`)
  assert.equal(hasIdentifier(shellSf, 'Stages_DomHost'), true, `Expected ${shellRel} to reference Stages_DomHost`)
  assert.equal(hasIdentifier(shellSf, 'Stages_EgretHost'), true, `Expected ${shellRel} to reference Stages_EgretHost`)

  const violations = findForbiddenLegacyUiShellBoardRuntimeReferences(shellSf, shellRel)
  assert.deepEqual(violations, [], `Unexpected Stages_BoardRuntime references in ${shellRel}:\n${violations.join('\n')}`)
})

test('findForbiddenLegacyUiShellBoardRuntimeReferences catches imports, aliases, destructuring, and barrel accesses while allowing comments and property keys', () => {
  const sampleFile = path.join(root, 'src', 'uiBridges', 'SyntheticLegacyUiShell.ts')
  const goodSource = `
// Stages_BoardRuntime is owned exclusively by boardLoader.
interface DebugMeta {
  Stages_BoardRuntime?: string;
}
export function ok(meta: DebugMeta) {
  const info = { Stages_BoardRuntime: "boardLoader" };
  const label = "Stages_BoardRuntime";
  return meta.Stages_BoardRuntime ?? info.Stages_BoardRuntime ?? label;
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(
    findForbiddenLegacyUiShellBoardRuntimeReferences(goodSf, 'src/uiBridges/SyntheticLegacyUiShell.ts'),
    [],
  )

  const badSource = `
import * as Legacy from "../internalLegacy.ts";
import { Stages_BoardRuntime, Stages_BoardRuntime as BR } from "../internalLegacy.ts";
import type { Stages_BoardRuntime as BRType } from "../internalLegacy.ts";
import * as DirectBoardRuntime from "../stages/BoardRuntime.ts";
export async function bad() {
  Stages_BoardRuntime.install();
  BR.uninstallForTest();
  const alias = Stages_BoardRuntime;
  alias.install();
  const { Stages_BoardRuntime: destructured } = Legacy;
  destructured.install();
  Legacy.Stages_BoardRuntime.install();
  Legacy["Stages_BoardRuntime"].install();
  await import("../stages/BoardRuntime.ts");
  return null as unknown as BRType | typeof DirectBoardRuntime;
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenLegacyUiShellBoardRuntimeReferences(badSf, 'src/uiBridges/SyntheticLegacyUiShell.ts')
  assert.ok(badViolations.length >= 11, `Expected >=11 violations, got ${badViolations.length}:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /import Stages_BoardRuntime/)
  assert.match(joined, /module specifier "\.\.\/stages\/BoardRuntime\.ts"/)
  assert.match(joined, /dynamic import "\.\.\/stages\/BoardRuntime\.ts"/)
  assert.match(joined, /destructured Stages_BoardRuntime/)
  assert.match(joined, /Legacy\.Stages_BoardRuntime/)
  assert.match(joined, /Legacy\["Stages_BoardRuntime"\]/)
  assert.match(joined, /-> alias/)
})

test('LegacyUiShell.ts contains zero Ui_Utils_UiSizerHelpers references (zero allowlist)', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const shellRel = 'src/uiBridges/LegacyUiShell.ts'
  const shellSf = program.getSourceFile(path.join(root, shellRel))
  assert.ok(shellSf != null, `Expected ${shellRel} in TS program`)
  assert.equal(hasIdentifier(shellSf, 'Stages_DomHost'), true, `Expected ${shellRel} to reference Stages_DomHost`)
  assert.equal(hasIdentifier(shellSf, 'Stages_EgretHost'), true, `Expected ${shellRel} to reference Stages_EgretHost`)

  const violations = findForbiddenLegacyUiShellUiSizerHelpersReferences(shellSf, shellRel)
  assert.deepEqual(violations, [], `Unexpected Ui_Utils_UiSizerHelpers references in ${shellRel}:\n${violations.join('\n')}`)
})

test('findForbiddenLegacyUiShellUiSizerHelpersReferences catches imports, aliases, destructuring, and barrel accesses while allowing comments and property keys', () => {
  const sampleFile = path.join(root, 'src', 'uiBridges', 'SyntheticLegacyUiShell.ts')
  const goodSource = `
// Ui_Utils_UiSizerHelpers is owned exclusively by StageManager.
interface DebugMeta {
  Ui_Utils_UiSizerHelpers?: string;
}
export function ok(meta: DebugMeta) {
  const info = { Ui_Utils_UiSizerHelpers: "StageManager" };
  const label = "Ui_Utils_UiSizerHelpers";
  return meta.Ui_Utils_UiSizerHelpers ?? info.Ui_Utils_UiSizerHelpers ?? label;
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(
    findForbiddenLegacyUiShellUiSizerHelpersReferences(goodSf, 'src/uiBridges/SyntheticLegacyUiShell.ts'),
    [],
  )

  const badSource = `
import * as Legacy from "../internalLegacy.ts";
import { Ui_Utils_UiSizerHelpers, Ui_Utils_UiSizerHelpers as Sizer } from "../internalLegacy.ts";
import type { Ui_Utils_UiSizerHelpers as SizerType } from "../internalLegacy.ts";
import * as DirectSizer from "../ui/utils/UiSizerHelpers.ts";
export async function bad() {
  Ui_Utils_UiSizerHelpers.init();
  Sizer.resetForTest();
  const alias = Ui_Utils_UiSizerHelpers;
  alias.init();
  const { Ui_Utils_UiSizerHelpers: destructured } = Legacy;
  destructured.init();
  Legacy.Ui_Utils_UiSizerHelpers.init();
  Legacy["Ui_Utils_UiSizerHelpers"].init();
  await import("../ui/utils/UiSizerHelpers.ts");
  return null as unknown as SizerType | typeof DirectSizer;
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenLegacyUiShellUiSizerHelpersReferences(badSf, 'src/uiBridges/SyntheticLegacyUiShell.ts')
  assert.ok(badViolations.length >= 11, `Expected >=11 violations, got ${badViolations.length}:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /import Ui_Utils_UiSizerHelpers/)
  assert.match(joined, /module specifier "\.\.\/ui\/utils\/UiSizerHelpers\.ts"/)
  assert.match(joined, /dynamic import "\.\.\/ui\/utils\/UiSizerHelpers\.ts"/)
  assert.match(joined, /destructured Ui_Utils_UiSizerHelpers/)
  assert.match(joined, /Legacy\.Ui_Utils_UiSizerHelpers/)
  assert.match(joined, /Legacy\["Ui_Utils_UiSizerHelpers"\]/)
  assert.match(joined, /-> alias/)
})

function unwrapExpr(expr) {
  let cur = expr
  while (
    ts.isParenthesizedExpression(cur)
    || ts.isAsExpression(cur)
    || ts.isSatisfiesExpression(cur)
    || ts.isNonNullExpression(cur)
    || ts.isTypeAssertionExpression(cur)
  ) {
    cur = cur.expression
  }
  return cur
}

function findForbiddenLegacyUiBridgeAdapterHandlerCalls(sourceFile, rel) {
  const TARGET_BRIDGE_NAMESPACES = new Set(['UiBridges_AppUiBridge', 'UiBridges_WarUiBridge'])
  const FORBIDDEN_MEMBERS = new Set(['setHandler', 'resetHandler'])
  const DIRECT_BRIDGE_MODULE_PATTERN = /(?:^|\/)(?:AppUiBridge|WarUiBridge)(?:\.ts)?$/
  const BARREL_SPECIFIER_PATTERN = /(?:^|\/)internal(?:Board|Legacy)?(?:\.ts)?$/

  const constStringBindings = new Map()
  const barrelNamespaceAliases = new Set()
  const bridgeNamespaceAliases = new Set(TARGET_BRIDGE_NAMESPACES)
  const violations = []

  function collectConstStrings(node) {
    if (
      ts.isVariableDeclaration(node)
      && ts.isIdentifier(node.name)
      && node.initializer
      && node.parent
      && ts.isVariableDeclarationList(node.parent)
      && (node.parent.flags & ts.NodeFlags.Const) !== 0
    ) {
      const init = unwrapExpr(node.initializer)
      if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) {
        constStringBindings.set(node.name.text, init.text)
      }
    }
    ts.forEachChild(node, collectConstStrings)
  }
  collectConstStrings(sourceFile)

  function resolveStringValue(expr) {
    const unwrapped = unwrapExpr(expr)
    if (ts.isStringLiteral(unwrapped) || ts.isNoSubstitutionTemplateLiteral(unwrapped)) {
      return unwrapped.text
    }
    if (ts.isIdentifier(unwrapped) && constStringBindings.has(unwrapped.text)) {
      return constStringBindings.get(unwrapped.text)
    }
    return null
  }

  function resolvePropertyKey(nameNode) {
    if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNoSubstitutionTemplateLiteral(nameNode)) {
      return nameNode.text
    }
    if (ts.isComputedPropertyName(nameNode)) {
      return resolveStringValue(nameNode.expression)
    }
    return null
  }

  function collectImports(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text
      const namedBindings = node.importClause?.namedBindings
      if (namedBindings && ts.isNamespaceImport(namedBindings)) {
        if (BARREL_SPECIFIER_PATTERN.test(specifier)) {
          barrelNamespaceAliases.add(namedBindings.name.text)
        } else if (DIRECT_BRIDGE_MODULE_PATTERN.test(specifier)) {
          bridgeNamespaceAliases.add(namedBindings.name.text)
        }
      } else if (namedBindings && ts.isNamedImports(namedBindings)) {
        for (const spec of namedBindings.elements) {
          const imported = spec.propertyName ?? spec.name
          if (TARGET_BRIDGE_NAMESPACES.has(imported.text)) {
            bridgeNamespaceAliases.add(spec.name.text)
          }
          if (DIRECT_BRIDGE_MODULE_PATTERN.test(specifier) && FORBIDDEN_MEMBERS.has(imported.text)) {
            const { line } = sourceFile.getLineAndCharacterOfPosition(spec.getStart(sourceFile))
            violations.push(`${rel}:${line + 1} -> direct import ${imported.text} from "${specifier}"`)
          }
        }
      }
    }
    ts.forEachChild(node, collectImports)
  }
  collectImports(sourceFile)

  function isBarrelTargetBridgeExpr(expr) {
    const unwrapped = unwrapExpr(expr)
    if (
      ts.isPropertyAccessExpression(unwrapped)
      && ts.isIdentifier(unwrapped.expression)
      && barrelNamespaceAliases.has(unwrapped.expression.text)
      && TARGET_BRIDGE_NAMESPACES.has(unwrapped.name.text)
    ) {
      return true
    }
    if (
      ts.isElementAccessExpression(unwrapped)
      && ts.isIdentifier(unwrapped.expression)
      && barrelNamespaceAliases.has(unwrapped.expression.text)
    ) {
      const key = resolveStringValue(unwrapped.argumentExpression)
      return key != null && TARGET_BRIDGE_NAMESPACES.has(key)
    }
    return false
  }

  function isBridgeNamespaceExpr(expr) {
    const unwrapped = unwrapExpr(expr)
    if (ts.isIdentifier(unwrapped) && bridgeNamespaceAliases.has(unwrapped.text)) {
      return true
    }
    return isBarrelTargetBridgeExpr(unwrapped)
  }

  let changed = true
  while (changed) {
    changed = false
    function collectVarAliases(node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const init = unwrapExpr(node.initializer)
        if (ts.isIdentifier(node.name)) {
          if (isBridgeNamespaceExpr(init) && !bridgeNamespaceAliases.has(node.name.text)) {
            bridgeNamespaceAliases.add(node.name.text)
            changed = true
          }
        } else if (
          ts.isObjectBindingPattern(node.name)
          && ts.isIdentifier(init)
          && barrelNamespaceAliases.has(init.text)
        ) {
          for (const element of node.name.elements) {
            const prop = element.propertyName ?? element.name
            const propKey = resolvePropertyKey(prop)
            if (
              propKey != null
              && TARGET_BRIDGE_NAMESPACES.has(propKey)
              && ts.isIdentifier(element.name)
              && !bridgeNamespaceAliases.has(element.name.text)
            ) {
              bridgeNamespaceAliases.add(element.name.text)
              changed = true
            }
          }
        }
      }
      ts.forEachChild(node, collectVarAliases)
    }
    collectVarAliases(sourceFile)
  }

  function scan(node) {
    if (
      ts.isPropertyAccessExpression(node)
      && isBridgeNamespaceExpr(node.expression)
      && FORBIDDEN_MEMBERS.has(node.name.text)
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ${node.expression.getText(sourceFile)}.${node.name.text}`)
    } else if (
      ts.isElementAccessExpression(node)
      && isBridgeNamespaceExpr(node.expression)
    ) {
      const key = resolveStringValue(node.argumentExpression)
      if (key != null && FORBIDDEN_MEMBERS.has(key)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> ${node.expression.getText(sourceFile)}["${key}"]`)
      }
    } else if (
      ts.isVariableDeclaration(node)
      && ts.isObjectBindingPattern(node.name)
      && node.initializer
      && isBridgeNamespaceExpr(node.initializer)
    ) {
      for (const element of node.name.elements) {
        const prop = element.propertyName ?? element.name
        const propKey = resolvePropertyKey(prop)
        if (propKey != null && FORBIDDEN_MEMBERS.has(propKey)) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(element.getStart(sourceFile))
          violations.push(`${rel}:${line + 1} -> destructured ${propKey} from ${node.initializer.getText(sourceFile)}`)
        }
      }
    } else if (
      ts.isQualifiedName(node)
      && ts.isIdentifier(node.left)
      && bridgeNamespaceAliases.has(node.left.text)
      && FORBIDDEN_MEMBERS.has(node.right.text)
    ) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`${rel}:${line + 1} -> ${node.left.text}.${node.right.text}`)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('LegacyUiBridgeAdapter.ts contains zero setHandler/resetHandler calls on AppUiBridge or WarUiBridge (zero allowlist)', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const adapterRel = 'src/uiBridges/LegacyUiBridgeAdapter.ts'
  const adapterSf = program.getSourceFile(path.join(root, adapterRel))
  assert.ok(adapterSf != null, `Expected ${adapterRel} in TS program`)
  assert.equal(hasIdentifier(adapterSf, 'UiBridges_AppUiBridge'), true, `Expected ${adapterRel} to reference UiBridges_AppUiBridge`)
  assert.equal(hasIdentifier(adapterSf, 'UiBridges_WarUiBridge'), true, `Expected ${adapterRel} to reference UiBridges_WarUiBridge`)
  assert.equal(hasIdentifier(adapterSf, 'setBaseHandler'), true, `Expected ${adapterRel} to call setBaseHandler`)
  assert.equal(hasIdentifier(adapterSf, 'clearBaseHandler'), true, `Expected ${adapterRel} to call clearBaseHandler`)

  const violations = findForbiddenLegacyUiBridgeAdapterHandlerCalls(adapterSf, adapterRel)
  assert.deepEqual(violations, [], `Unexpected setHandler/resetHandler calls in ${adapterRel}:\n${violations.join('\n')}`)
})

test('findForbiddenLegacyUiBridgeAdapterHandlerCalls catches property, element, alias, barrel, destructuring, and direct-import accesses while allowing setBaseHandler/clearBaseHandler', () => {
  const sampleFile = path.join(root, 'src', 'uiBridges', 'SyntheticLegacyUiBridgeAdapter.ts')
  const goodSource = `
import { UiBridges_AppUiBridge, UiBridges_WarUiBridge } from "../internalLegacy.ts";
// LegacyUiBridgeAdapter must never call setHandler or resetHandler on either bridge.
export function ok(otherBridge: { setHandler: () => void; resetHandler: () => void }) {
  UiBridges_AppUiBridge.setBaseHandler({});
  UiBridges_AppUiBridge.clearBaseHandler();
  UiBridges_WarUiBridge.setBaseHandler({});
  UiBridges_WarUiBridge.clearBaseHandler();
  const revoke = UiBridges_WarUiBridge.patchHandler({});
  revoke();
  otherBridge.setHandler();
  otherBridge.resetHandler();
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(
    findForbiddenLegacyUiBridgeAdapterHandlerCalls(goodSf, 'src/uiBridges/SyntheticLegacyUiBridgeAdapter.ts'),
    [],
  )

  const badSource = `
import * as Legacy from "../internalLegacy.ts";
import { UiBridges_AppUiBridge, UiBridges_AppUiBridge as AUB, UiBridges_WarUiBridge } from "../internalLegacy.ts";
import { setHandler as directSet } from "./AppUiBridge.ts";
import * as DirectWarBridge from "./WarUiBridge.ts";
const SET_KEY = "setHandler";
const RESET_KEY = "resetHandler";
export function bad() {
  UiBridges_AppUiBridge.setHandler({});
  UiBridges_WarUiBridge?.resetHandler?.();
  UiBridges_AppUiBridge["setHandler"]({});
  UiBridges_WarUiBridge[\`resetHandler\`]();
  UiBridges_AppUiBridge[SET_KEY]({});
  AUB.resetHandler();
  const wub = UiBridges_WarUiBridge;
  wub.setHandler({});
  const { setHandler, resetHandler: r } = UiBridges_AppUiBridge;
  const { [RESET_KEY]: dynReset } = UiBridges_WarUiBridge;
  Legacy.UiBridges_AppUiBridge.setHandler({});
  Legacy["UiBridges_WarUiBridge"]["resetHandler"]();
  const { UiBridges_AppUiBridge: aub } = Legacy;
  aub.setHandler({});
  DirectWarBridge.resetHandler();
  type Fn = typeof UiBridges_AppUiBridge.setHandler;
  return { setHandler, r, dynReset, directSet, fn: null as unknown as Fn };
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenLegacyUiBridgeAdapterHandlerCalls(badSf, 'src/uiBridges/SyntheticLegacyUiBridgeAdapter.ts')
  assert.ok(badViolations.length >= 16, `Expected >=16 violations, got ${badViolations.length}:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /direct import setHandler from "\.\/AppUiBridge\.ts"/)
  assert.match(joined, /UiBridges_AppUiBridge\.setHandler/)
  assert.match(joined, /UiBridges_WarUiBridge\.resetHandler/)
  assert.match(joined, /UiBridges_AppUiBridge\["setHandler"\]/)
  assert.match(joined, /UiBridges_WarUiBridge\["resetHandler"\]/)
  assert.match(joined, /AUB\.resetHandler/)
  assert.match(joined, /wub\.setHandler/)
  assert.match(joined, /destructured setHandler/)
  assert.match(joined, /destructured resetHandler/)
  assert.match(joined, /Legacy\.UiBridges_AppUiBridge\.setHandler/)
  assert.match(joined, /Legacy\["UiBridges_WarUiBridge"\]\["resetHandler"\]/)
  assert.match(joined, /aub\.setHandler/)
  assert.match(joined, /DirectWarBridge\.resetHandler/)
})

function findForbiddenDocumentKeydownCaptureCalls(sourceFile, rel) {
  const LISTENER_METHODS = new Set(['addEventListener', 'removeEventListener'])
  const constStringBindings = new Map()
  const constBoolBindings = new Map()
  const constObjectBindings = new Map()
  const documentAliases = new Set(['document'])
  const violations = []

  function collectConstBindings(node) {
    if (
      ts.isVariableDeclaration(node)
      && ts.isIdentifier(node.name)
      && node.initializer
      && node.parent
      && ts.isVariableDeclarationList(node.parent)
      && (node.parent.flags & ts.NodeFlags.Const) !== 0
    ) {
      const init = unwrapExpr(node.initializer)
      if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) {
        constStringBindings.set(node.name.text, init.text)
      } else if (init.kind === ts.SyntaxKind.TrueKeyword) {
        constBoolBindings.set(node.name.text, true)
      } else if (init.kind === ts.SyntaxKind.FalseKeyword) {
        constBoolBindings.set(node.name.text, false)
      } else if (ts.isObjectLiteralExpression(init)) {
        constObjectBindings.set(node.name.text, init)
      }
    }
    ts.forEachChild(node, collectConstBindings)
  }
  collectConstBindings(sourceFile)

  function resolveStringValue(expr) {
    const unwrapped = unwrapExpr(expr)
    if (ts.isStringLiteral(unwrapped) || ts.isNoSubstitutionTemplateLiteral(unwrapped)) {
      return unwrapped.text
    }
    if (ts.isIdentifier(unwrapped) && constStringBindings.has(unwrapped.text)) {
      return constStringBindings.get(unwrapped.text)
    }
    return null
  }

  function resolveBoolValue(expr) {
    const unwrapped = unwrapExpr(expr)
    if (unwrapped.kind === ts.SyntaxKind.TrueKeyword) {
      return true
    }
    if (unwrapped.kind === ts.SyntaxKind.FalseKeyword) {
      return false
    }
    if (ts.isIdentifier(unwrapped) && constBoolBindings.has(unwrapped.text)) {
      return constBoolBindings.get(unwrapped.text)
    }
    return null
  }

  function isGlobalDocumentExpr(expr) {
    const unwrapped = unwrapExpr(expr)
    if (
      ts.isPropertyAccessExpression(unwrapped)
      && ts.isIdentifier(unwrapped.expression)
      && (unwrapped.expression.text === 'window' || unwrapped.expression.text === 'globalThis')
      && unwrapped.name.text === 'document'
    ) {
      return true
    }
    if (
      ts.isElementAccessExpression(unwrapped)
      && ts.isIdentifier(unwrapped.expression)
      && (unwrapped.expression.text === 'window' || unwrapped.expression.text === 'globalThis')
    ) {
      return resolveStringValue(unwrapped.argumentExpression) === 'document'
    }
    return false
  }

  function isDocumentExpr(expr) {
    const unwrapped = unwrapExpr(expr)
    if (ts.isIdentifier(unwrapped) && documentAliases.has(unwrapped.text)) {
      return true
    }
    return isGlobalDocumentExpr(unwrapped)
  }

  let changed = true
  while (changed) {
    changed = false
    function collectDocAliases(node) {
      if (
        ts.isVariableDeclaration(node)
        && ts.isIdentifier(node.name)
        && node.initializer
        && isDocumentExpr(node.initializer)
        && !documentAliases.has(node.name.text)
      ) {
        documentAliases.add(node.name.text)
        changed = true
      }
      ts.forEachChild(node, collectDocAliases)
    }
    collectDocAliases(sourceFile)
  }

  function resolveObjectCaptureBool(objNode, visited) {
    let captureVal = null
    for (const prop of objNode.properties) {
      if (ts.isSpreadAssignment(prop)) {
        const spreadTarget = unwrapExpr(prop.expression)
        if (ts.isObjectLiteralExpression(spreadTarget)) {
          const inner = resolveObjectCaptureBool(spreadTarget, visited)
          if (inner !== null) captureVal = inner
        } else if (
          ts.isIdentifier(spreadTarget)
          && constObjectBindings.has(spreadTarget.text)
          && !visited.has(spreadTarget.text)
        ) {
          visited.add(spreadTarget.text)
          const inner = resolveObjectCaptureBool(constObjectBindings.get(spreadTarget.text), visited)
          visited.delete(spreadTarget.text)
          if (inner !== null) captureVal = inner
        }
      } else if (ts.isPropertyAssignment(prop)) {
        let key = null
        if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) || ts.isNoSubstitutionTemplateLiteral(prop.name)) {
          key = prop.name.text
        } else if (ts.isComputedPropertyName(prop.name)) {
          key = resolveStringValue(prop.name.expression)
        }
        if (key === 'capture') {
          captureVal = resolveBoolValue(prop.initializer)
        }
      } else if (ts.isShorthandPropertyAssignment(prop) && prop.name.text === 'capture') {
        captureVal = constBoolBindings.has('capture') ? constBoolBindings.get('capture') : null
      }
    }
    return captureVal
  }

  function resolveCaptureFlag(expr, visited = new Set()) {
    const unwrapped = unwrapExpr(expr)
    if (unwrapped.kind === ts.SyntaxKind.TrueKeyword) {
      return 'true'
    }
    if (unwrapped.kind === ts.SyntaxKind.FalseKeyword) {
      return null
    }
    if (ts.isIdentifier(unwrapped)) {
      if (constBoolBindings.get(unwrapped.text) === true) {
        return 'true'
      }
      if (constObjectBindings.has(unwrapped.text) && !visited.has(unwrapped.text)) {
        visited.add(unwrapped.text)
        const objCapture = resolveObjectCaptureBool(constObjectBindings.get(unwrapped.text), visited)
        visited.delete(unwrapped.text)
        if (objCapture === true) {
          return '{ capture: true }'
        }
      }
      return null
    }
    if (ts.isObjectLiteralExpression(unwrapped)) {
      if (resolveObjectCaptureBool(unwrapped, visited) === true) {
        return '{ capture: true }'
      }
    }
    return null
  }

  function scan(node) {
    if (ts.isCallExpression(node) && node.arguments.length >= 3) {
      const callee = unwrapExpr(node.expression)
      let methodName = null
      let targetExpr = null
      if (ts.isPropertyAccessExpression(callee) && LISTENER_METHODS.has(callee.name.text)) {
        methodName = callee.name.text
        targetExpr = callee.expression
      } else if (ts.isElementAccessExpression(callee)) {
        const key = resolveStringValue(callee.argumentExpression)
        if (key != null && LISTENER_METHODS.has(key)) {
          methodName = key
          targetExpr = callee.expression
        }
      }
      if (
        methodName != null
        && targetExpr != null
        && isDocumentExpr(targetExpr)
        && resolveStringValue(node.arguments[0]) === 'keydown'
      ) {
        const detail = resolveCaptureFlag(node.arguments[2])
        if (detail != null) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          violations.push(`${rel}:${line + 1} -> ${methodName}("keydown", ..., ${detail})`)
        }
      }
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('NavigationOverlayCoordinator.ts contains zero document keydown capture listeners (zero allowlist)', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const coordRel = 'src/appSessions/NavigationOverlayCoordinator.ts'
  const coordSf = program.getSourceFile(path.join(root, coordRel))
  assert.ok(coordSf != null, `Expected ${coordRel} in TS program`)
  assert.equal(hasIdentifier(coordSf, 'addDomKeydownListener'), true, `Expected ${coordRel} to define addDomKeydownListener`)
  assert.equal(hasIdentifier(coordSf, 'addEventListener'), true, `Expected ${coordRel} to call addEventListener`)
  assert.equal(hasIdentifier(coordSf, 'handleDomEscape'), true, `Expected ${coordRel} to call handleDomEscape`)

  const violations = findForbiddenDocumentKeydownCaptureCalls(coordSf, coordRel)
  assert.deepEqual(violations, [], `Unexpected document keydown capture listeners in ${coordRel}:\n${violations.join('\n')}`)
})

test('findForbiddenDocumentKeydownCaptureCalls catches boolean/object/aliased capture keydown calls while allowing bubble keydown and non-document/non-keydown capture', () => {
  const sampleFile = path.join(root, 'src', 'appSessions', 'SyntheticCoordinator.ts')
  const goodSource = `
// document.addEventListener("keydown", fn, true) is forbidden in NavigationOverlayCoordinator.
export function ok(fn: (e: KeyboardEvent) => void, modalRoot: HTMLElement) {
  document.addEventListener("keydown", fn);
  document.addEventListener("keydown", fn, false);
  document.addEventListener("keydown", fn, { capture: false });
  document.addEventListener("keydown", fn, { passive: true });
  document.removeEventListener("keydown", fn, false);
  document.addEventListener("click", fn, true);
  modalRoot.addEventListener("keydown", fn, true);
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(
    findForbiddenDocumentKeydownCaptureCalls(goodSf, 'src/appSessions/SyntheticCoordinator.ts'),
    [],
  )

  const badSource = `
const EVT = "keydown";
const CAPTURE = true;
const OPTS = { capture: true };
const capture = true;
const doc = document;
export function bad(fn: (e: KeyboardEvent) => void) {
  document.addEventListener("keydown", fn, true);
  document.addEventListener("keydown", fn, { capture: true });
  document.addEventListener("keydown", fn, { passive: false, capture: true } as const);
  document["addEventListener"]("keydown", fn, true);
  window.document.addEventListener("keydown", fn, true);
  doc.addEventListener(EVT, fn, CAPTURE);
  document.addEventListener("keydown", fn, OPTS);
  document.addEventListener("keydown", fn, { capture });
  document.removeEventListener("keydown", fn, true);
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenDocumentKeydownCaptureCalls(badSf, 'src/appSessions/SyntheticCoordinator.ts')
  assert.equal(badViolations.length, 9, `Expected 9 violations, got ${badViolations.length}:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /addEventListener\("keydown", \.\.\., true\)/)
  assert.match(joined, /addEventListener\("keydown", \.\.\., \{ capture: true \}\)/)
  assert.match(joined, /removeEventListener\("keydown", \.\.\., true\)/)
})

function findForbiddenUsersModelForceBumpRevision(sourceFile, rel) {
  const constStringBindings = new Map()
  const constBoolBindings = new Map()
  const constObjectBindings = new Map()
  const syncFnAliases = new Set(['_syncAuthUserStore'])
  const violations = []

  function collectConstBindings(node) {
    if (
      ts.isVariableDeclaration(node)
      && ts.isIdentifier(node.name)
      && node.initializer
      && node.parent
      && ts.isVariableDeclarationList(node.parent)
      && (node.parent.flags & ts.NodeFlags.Const) !== 0
    ) {
      const init = unwrapExpr(node.initializer)
      if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) {
        constStringBindings.set(node.name.text, init.text)
      } else if (init.kind === ts.SyntaxKind.TrueKeyword) {
        constBoolBindings.set(node.name.text, true)
      } else if (init.kind === ts.SyntaxKind.FalseKeyword) {
        constBoolBindings.set(node.name.text, false)
      } else if (ts.isObjectLiteralExpression(init)) {
        constObjectBindings.set(node.name.text, init)
      }
    }
    ts.forEachChild(node, collectConstBindings)
  }
  collectConstBindings(sourceFile)

  let changed = true
  while (changed) {
    changed = false
    function collectSyncAliases(node) {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const init = unwrapExpr(node.initializer)
        if (ts.isIdentifier(init) && syncFnAliases.has(init.text) && !syncFnAliases.has(node.name.text)) {
          syncFnAliases.add(node.name.text)
          changed = true
        }
      }
      ts.forEachChild(node, collectSyncAliases)
    }
    collectSyncAliases(sourceFile)
  }

  function resolveStringValue(expr) {
    const unwrapped = unwrapExpr(expr)
    if (ts.isStringLiteral(unwrapped) || ts.isNoSubstitutionTemplateLiteral(unwrapped)) {
      return unwrapped.text
    }
    if (ts.isIdentifier(unwrapped) && constStringBindings.has(unwrapped.text)) {
      return constStringBindings.get(unwrapped.text)
    }
    return null
  }

  function resolveBoolValue(expr) {
    const unwrapped = unwrapExpr(expr)
    if (unwrapped.kind === ts.SyntaxKind.TrueKeyword) {
      return true
    }
    if (unwrapped.kind === ts.SyntaxKind.FalseKeyword) {
      return false
    }
    if (ts.isIdentifier(unwrapped) && constBoolBindings.has(unwrapped.text)) {
      return constBoolBindings.get(unwrapped.text)
    }
    if (ts.isPrefixUnaryExpression(unwrapped) && unwrapped.operator === ts.SyntaxKind.ExclamationToken) {
      const inner = resolveBoolValue(unwrapped.operand)
      return inner === null ? null : !inner
    }
    return null
  }

  function resolvePropertyKey(nameNode) {
    if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNoSubstitutionTemplateLiteral(nameNode)) {
      return nameNode.text
    }
    if (ts.isComputedPropertyName(nameNode)) {
      return resolveStringValue(nameNode.expression)
    }
    return null
  }

  function resolveObjectForceBumpBool(objNode, visited) {
    let forceVal = null
    for (const prop of objNode.properties) {
      if (ts.isSpreadAssignment(prop)) {
        const spreadTarget = unwrapExpr(prop.expression)
        if (ts.isObjectLiteralExpression(spreadTarget)) {
          const inner = resolveObjectForceBumpBool(spreadTarget, visited)
          if (inner !== null) forceVal = inner
        } else if (
          ts.isIdentifier(spreadTarget)
          && constObjectBindings.has(spreadTarget.text)
          && !visited.has(spreadTarget.text)
        ) {
          visited.add(spreadTarget.text)
          const inner = resolveObjectForceBumpBool(constObjectBindings.get(spreadTarget.text), visited)
          visited.delete(spreadTarget.text)
          if (inner !== null) forceVal = inner
        }
      } else if (ts.isPropertyAssignment(prop)) {
        if (resolvePropertyKey(prop.name) === 'forceBumpRevision') {
          forceVal = resolveBoolValue(prop.initializer)
        }
      } else if (ts.isShorthandPropertyAssignment(prop) && prop.name.text === 'forceBumpRevision') {
        forceVal = constBoolBindings.has('forceBumpRevision') ? constBoolBindings.get('forceBumpRevision') : null
      }
    }
    return forceVal
  }

  function scan(node) {
    if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const callee = unwrapExpr(node.expression)
      if (
        ts.isIdentifier(callee)
        && syncFnAliases.has(callee.text)
        && resolveBoolValue(node.arguments[0]) === true
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> ${callee.text}(true)`)
      }
    } else if (ts.isObjectLiteralExpression(node)) {
      if (resolveObjectForceBumpBool(node, new Set()) === true) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> { forceBumpRevision: true }`)
      }
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const lhs = unwrapExpr(node.left)
      const isForceBumpTarget = (
        ts.isPropertyAccessExpression(lhs)
        && lhs.name.text === 'forceBumpRevision'
      ) || (
        ts.isElementAccessExpression(lhs)
        && resolveStringValue(lhs.argumentExpression) === 'forceBumpRevision'
      )
      if (isForceBumpTarget && resolveBoolValue(node.right) === true) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> forceBumpRevision = true`)
      }
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('Users_Model.ts contains zero _syncAuthUserStore(true) calls and zero forceBumpRevision: true overrides (zero allowlist)', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const modelRel = 'src/users/Model.ts'
  const modelSf = program.getSourceFile(path.join(root, modelRel))
  assert.ok(modelSf != null, `Expected ${modelRel} in TS program`)
  assert.equal(hasIdentifier(modelSf, '_syncAuthUserStore'), true, `Expected ${modelRel} to define _syncAuthUserStore`)
  assert.equal(hasIdentifier(modelSf, 'AppSessions_AuthUserStore'), true, `Expected ${modelRel} to reference AppSessions_AuthUserStore`)
  assert.equal(hasIdentifier(modelSf, 'applyProjection'), true, `Expected ${modelRel} to call applyProjection`)

  const violations = findForbiddenUsersModelForceBumpRevision(modelSf, modelRel)
  assert.deepEqual(violations, [], `Unexpected forceBumpRevision violations in ${modelRel}:\n${violations.join('\n')}`)
})

test('findForbiddenUsersModelForceBumpRevision catches _syncAuthUserStore(true) and forceBumpRevision: true variants while allowing normal projection and forceBumpRevision: false', () => {
  const sampleFile = path.join(root, 'src', 'users', 'SyntheticModel.ts')
  const goodSource = `
// Do not call _syncAuthUserStore(true) or pass forceBumpRevision: true.
interface ProjectionLike {
  forceBumpRevision?: boolean;
}
const NO_FORCE = false;
function _syncAuthUserStore(flag?: boolean) {
  return flag;
}
export function ok(applyProjection: (p: ProjectionLike) => void) {
  const label = "forceBumpRevision";
  void label;
  _syncAuthUserStore();
  _syncAuthUserStore(false);
  _syncAuthUserStore(NO_FORCE);
  applyProjection({ forceBumpRevision: false });
  applyProjection({ forceBumpRevision: NO_FORCE });
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenUsersModelForceBumpRevision(goodSf, 'src/users/SyntheticModel.ts'), [])

  const badSource = `
const FORCE = true;
const KEY = "forceBumpRevision";
const forceBumpRevision = true;
const OPTS = { forceBumpRevision: true };
function _syncAuthUserStore(flag?: boolean) {
  return flag;
}
export function bad(applyProjection: (p: any) => void, payload: any) {
  _syncAuthUserStore(true);
  _syncAuthUserStore(FORCE);
  _syncAuthUserStore(!false);
  const sync = _syncAuthUserStore;
  sync(true);
  applyProjection({ auth: {}, forceBumpRevision: true });
  applyProjection({ auth: {}, "forceBumpRevision": true });
  applyProjection({ auth: {}, [KEY]: FORCE });
  applyProjection({ auth: {}, forceBumpRevision });
  applyProjection({ ...OPTS });
  payload.forceBumpRevision = true;
  payload["forceBumpRevision"] = true;
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenUsersModelForceBumpRevision(badSf, 'src/users/SyntheticModel.ts')
  assert.equal(badViolations.length, 12, `Expected 12 violations, got ${badViolations.length}:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /_syncAuthUserStore\(true\)/)
  assert.match(joined, /sync\(true\)/)
  assert.match(joined, /\{ forceBumpRevision: true \}/)
  assert.match(joined, /forceBumpRevision = true/)
})

function findForbiddenBareSetIntervalCalls(sourceFile, rel) {
  const constStringBindings = new Map()
  const globalObjectAliases = new Set(['globalThis', 'window', 'self'])
  const setIntervalAliases = new Set(['setInterval'])
  const violations = []
  const reportedCalls = new Set()

  function collectConstStrings(node) {
    if (
      ts.isVariableDeclaration(node)
      && ts.isIdentifier(node.name)
      && node.initializer
      && node.parent
      && ts.isVariableDeclarationList(node.parent)
      && (node.parent.flags & ts.NodeFlags.Const) !== 0
    ) {
      const init = unwrapExpr(node.initializer)
      if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) {
        constStringBindings.set(node.name.text, init.text)
      }
    }
    ts.forEachChild(node, collectConstStrings)
  }
  collectConstStrings(sourceFile)

  function resolveStringValue(expr) {
    const unwrapped = unwrapExpr(expr)
    if (ts.isStringLiteral(unwrapped) || ts.isNoSubstitutionTemplateLiteral(unwrapped)) {
      return unwrapped.text
    }
    if (ts.isIdentifier(unwrapped) && constStringBindings.has(unwrapped.text)) {
      return constStringBindings.get(unwrapped.text)
    }
    return null
  }

  function resolvePropertyKey(nameNode) {
    if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNoSubstitutionTemplateLiteral(nameNode)) {
      return nameNode.text
    }
    if (ts.isComputedPropertyName(nameNode)) {
      return resolveStringValue(nameNode.expression)
    }
    return null
  }

  function isGlobalObjectExpr(expr) {
    const unwrapped = unwrapExpr(expr)
    return ts.isIdentifier(unwrapped) && globalObjectAliases.has(unwrapped.text)
  }

  function isSetIntervalCallee(expr) {
    const unwrapped = unwrapExpr(expr)
    if (ts.isIdentifier(unwrapped) && setIntervalAliases.has(unwrapped.text)) {
      return true
    }
    if (
      ts.isPropertyAccessExpression(unwrapped)
      && isGlobalObjectExpr(unwrapped.expression)
      && unwrapped.name.text === 'setInterval'
    ) {
      return true
    }
    if (
      ts.isElementAccessExpression(unwrapped)
      && isGlobalObjectExpr(unwrapped.expression)
      && resolveStringValue(unwrapped.argumentExpression) === 'setInterval'
    ) {
      return true
    }
    if (
      ts.isPropertyAccessExpression(unwrapped)
      && (unwrapped.name.text === 'call' || unwrapped.name.text === 'apply')
      && isSetIntervalCallee(unwrapped.expression)
    ) {
      return true
    }
    return false
  }

  let changed = true
  while (changed) {
    changed = false
    function collectAliases(node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const init = unwrapExpr(node.initializer)
        if (ts.isIdentifier(node.name)) {
          if (isGlobalObjectExpr(init) && !globalObjectAliases.has(node.name.text)) {
            globalObjectAliases.add(node.name.text)
            changed = true
          }
          if (isSetIntervalCallee(init) && !setIntervalAliases.has(node.name.text)) {
            setIntervalAliases.add(node.name.text)
            changed = true
          }
        } else if (ts.isObjectBindingPattern(node.name) && isGlobalObjectExpr(init)) {
          for (const element of node.name.elements) {
            const prop = element.propertyName ?? element.name
            if (
              resolvePropertyKey(prop) === 'setInterval'
              && ts.isIdentifier(element.name)
              && !setIntervalAliases.has(element.name.text)
            ) {
              setIntervalAliases.add(element.name.text)
              changed = true
            }
          }
        }
      }
      ts.forEachChild(node, collectAliases)
    }
    collectAliases(sourceFile)
  }

  function isSetIntervalCall(node) {
    return ts.isCallExpression(node) && isSetIntervalCallee(node.expression)
  }

  function checkDiscardedExpression(expr) {
    const unwrapped = unwrapExpr(expr)
    if (ts.isVoidExpression(unwrapped)) {
      checkDiscardedExpression(unwrapped.expression)
      return
    }
    if (isSetIntervalCall(unwrapped)) {
      if (!reportedCalls.has(unwrapped)) {
        reportedCalls.add(unwrapped)
        const { line } = sourceFile.getLineAndCharacterOfPosition(unwrapped.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> bare ${unwrapped.expression.getText(sourceFile)}(...)`)
      }
      return
    }
    if (ts.isBinaryExpression(unwrapped)) {
      const kind = unwrapped.operatorToken.kind
      if (kind === ts.SyntaxKind.CommaToken) {
        checkDiscardedExpression(unwrapped.left)
        checkDiscardedExpression(unwrapped.right)
      } else if (
        kind === ts.SyntaxKind.AmpersandAmpersandToken
        || kind === ts.SyntaxKind.BarBarToken
        || kind === ts.SyntaxKind.QuestionQuestionToken
      ) {
        checkDiscardedExpression(unwrapped.right)
      }
      return
    }
    if (ts.isConditionalExpression(unwrapped)) {
      checkDiscardedExpression(unwrapped.whenTrue)
      checkDiscardedExpression(unwrapped.whenFalse)
    }
  }

  function scan(node) {
    if (ts.isExpressionStatement(node)) {
      checkDiscardedExpression(node.expression)
    } else if (ts.isVoidExpression(node)) {
      checkDiscardedExpression(node.expression)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

test('CommonModel.ts contains zero unassigned bare setInterval calls (zero allowlist)', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const cmRel = 'src/common/model/CommonModel.ts'
  const cmSf = program.getSourceFile(path.join(root, cmRel))
  assert.ok(cmSf != null, `Expected ${cmRel} in TS program`)
  assert.equal(hasIdentifier(cmSf, 'setInterval'), true, `Expected ${cmRel} to call setInterval`)
  assert.equal(hasIdentifier(cmSf, 'clearInterval'), true, `Expected ${cmRel} to call clearInterval`)
  assert.equal(hasIdentifier(cmSf, '_intervalIdForTileAnimation'), true, `Expected ${cmRel} to track _intervalIdForTileAnimation`)
  assert.equal(hasIdentifier(cmSf, '_intervalIdForGridAnimation'), true, `Expected ${cmRel} to track _intervalIdForGridAnimation`)
  assert.equal(hasIdentifier(cmSf, '_intervalIdForStateIndicator'), true, `Expected ${cmRel} to track _intervalIdForStateIndicator`)

  const violations = findForbiddenBareSetIntervalCalls(cmSf, cmRel)
  assert.deepEqual(violations, [], `Unexpected bare setInterval calls in ${cmRel}:\n${violations.join('\n')}`)
})

test('findForbiddenBareSetIntervalCalls catches unassigned bare setInterval calls while allowing handle assignments and returns', () => {
  const sampleFile = path.join(root, 'src', 'common', 'model', 'SyntheticCommonModel.ts')
  const goodSource = `
// Bare setInterval(fn, 100) is forbidden in CommonModel.ts.
export function ok(fn: () => void, handles: any[], state: { timer: any }, customScheduler: { setInterval: (cb: () => void, ms: number) => number }) {
  let _id: any = null;
  _id = setInterval(fn, 100);
  _id = globalThis.setInterval(fn, 200);
  const h = window.setInterval(fn, 300);
  handles.push(globalThis.setInterval(fn, 400));
  state.timer ??= setInterval(fn, 500);
  customScheduler.setInterval(fn, 100);
  void _id;
  void h;
  const make = () => setInterval(fn, 700);
  void make;
  function start() {
    return globalThis.setInterval(fn, 600);
  }
  return start();
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenBareSetIntervalCalls(goodSf, 'src/common/model/SyntheticCommonModel.ts'), [])

  const badSource = `
export function bad(fn: () => void, ready: boolean, clear: () => void) {
  setInterval(fn, 100);
  globalThis.setInterval(fn, 100);
  window.setInterval(fn, 100);
  self.setInterval(fn, 100);
  globalThis["setInterval"](fn, 100);
  window[\`setInterval\`](fn, 100);
  const SET_INT = "setInterval";
  globalThis[SET_INT](fn, 100);
  void setInterval(fn, 100);
  (globalThis.setInterval(fn, 100));
  ready && setInterval(fn, 100);
  ready ? window.setInterval(fn, 100) : clear();
  const schedule = globalThis.setInterval;
  schedule(fn, 100);
  const { setInterval: si } = globalThis;
  si(fn, 100);
  const fire = () => void globalThis.setInterval(fn, 100);
  return fire;
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenBareSetIntervalCalls(badSf, 'src/common/model/SyntheticCommonModel.ts')
  assert.equal(badViolations.length, 14, `Expected 14 violations, got ${badViolations.length}:\n${badViolations.join('\n')}`)
  const joined = badViolations.join('\n')
  assert.match(joined, /bare setInterval\(\.\.\.\)/)
  assert.match(joined, /bare globalThis\.setInterval\(\.\.\.\)/)
  assert.match(joined, /bare window\.setInterval\(\.\.\.\)/)
  assert.match(joined, /bare self\.setInterval\(\.\.\.\)/)
  assert.match(joined, /bare globalThis\["setInterval"\]\(\.\.\.\)/)
  assert.match(joined, /bare globalThis\[SET_INT\]\(\.\.\.\)/)
  assert.match(joined, /bare schedule\(\.\.\.\)/)
  assert.match(joined, /bare si\(\.\.\.\)/)
})

function findForbiddenBundledGameConfigReferences(sourceFile, rel) {
  const pattern = /resource\/config\/FullConfig/i
  const violations = []

  function scan(node) {
    if (
      ts.isStringLiteral(node)
      || ts.isNoSubstitutionTemplateLiteral(node)
      || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node)
      || ts.isTemplateTail(node)
    ) {
      if (pattern.test(node.text)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> "${node.text}"`)
      }
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  return violations
}

function collectFilesRecursively(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collectFilesRecursively(full, out)
    else out.push(full)
  }
  return out
}

test('src/assets/resource/config contains zero .bin files and src/ contains zero resource/config/FullConfig references', () => {
  const configDir = path.join(root, 'src', 'assets', 'resource', 'config')
  const binFiles = collectFilesRecursively(configDir)
    .filter(file => file.toLowerCase().endsWith('.bin'))
    .map(toPosixRelative)
  assert.deepEqual(binFiles, [], `Unexpected bundled config .bin files found:\n${binFiles.join('\n')}`)

  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const scannedFiles = new Set()
  const violations = []
  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile) continue
    const rel = toPosixRelative(sourceFile.fileName)
    if (!rel.startsWith('src/') || rel.startsWith('src/proto/')) continue
    scannedFiles.add(rel)
    violations.push(...findForbiddenBundledGameConfigReferences(sourceFile, rel))
  }
  for (const file of listReactSourceFiles(path.join(root, 'src', 'react'))) {
    const rel = toPosixRelative(file)
    if (scannedFiles.has(rel)) continue
    scannedFiles.add(rel)
    const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, scriptKind)
    violations.push(...findForbiddenBundledGameConfigReferences(sf, rel))
  }

  assert.ok(scannedFiles.size > 500, `Expected >500 scanned src files, got ${scannedFiles.size}`)
  assert.deepEqual(
    violations,
    [],
    `Unexpected bundled FullConfig path references in src/:\n${violations.join('\n')}`,
  )
})

test('findForbiddenBundledGameConfigReferences catches literal and template references while allowing HTTP /api/config/ paths', () => {
  const sampleFile = path.join(root, 'src', 'gameConfigs', 'SyntheticProvider.ts')
  const goodSource = `
export function ok(ver: string) {
  return \`/api/config/\${ver}.bin\`;
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.deepEqual(findForbiddenBundledGameConfigReferences(goodSf, 'src/gameConfigs/SyntheticProvider.ts'), [])

  const badSource = `
export function bad(ver: string) {
  const a = "resource/config/FullConfigD0000000.bin";
  const b = \`resource/config/FullConfig\${ver}.bin\`;
  const c = \`../assets/resource/config/FullConfigA0000000.bin\`;
  return [a, b, c];
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badViolations = findForbiddenBundledGameConfigReferences(badSf, 'src/gameConfigs/SyntheticProvider.ts')
  assert.equal(badViolations.length, 3, `Expected 3 violations, got:\n${badViolations.join('\n')}`)
})

function parseBarrelExportedNamespacesAndFiles(barrelRel) {
  const barrelPath = path.join(root, barrelRel)
  const sf = ts.createSourceFile(barrelPath, readFileSync(barrelPath, 'utf8'), ts.ScriptTarget.Latest, true)
  const namespaces = new Set()
  const files = new Set()
  for (const stmt of sf.statements) {
    if (
      ts.isExportDeclaration(stmt)
      && stmt.exportClause
      && ts.isNamespaceExport(stmt.exportClause)
      && stmt.moduleSpecifier
      && ts.isStringLiteral(stmt.moduleSpecifier)
    ) {
      namespaces.add(stmt.exportClause.name.text)
      files.add(path.resolve(path.dirname(barrelPath), stmt.moduleSpecifier.text))
    }
  }
  return { namespaces, files }
}

test('PanelOpenDataMap.ts uses only type-only Core barrel imports and has zero Board/Legacy dependencies', () => {
  const boardBarrel = parseBarrelExportedNamespacesAndFiles('src/internalBoard.ts')
  const legacyBarrel = parseBarrelExportedNamespacesAndFiles('src/internalLegacy.ts')
  const forbiddenNamespaces = new Set([...boardBarrel.namespaces, ...legacyBarrel.namespaces])
  const forbiddenFiles = new Set([...boardBarrel.files, ...legacyBarrel.files])
  assert.ok(forbiddenNamespaces.size > 0, 'Expected non-empty Board/Legacy namespace sets')

  const rel = 'src/uiBridges/PanelOpenDataMap.ts'
  const filePath = path.join(root, rel)
  const sf = ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const coreBarrelPath = path.join(root, 'src', 'internal.ts')
  const violations = []

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt)) {
      if (!stmt.importClause?.isTypeOnly) {
        const { line } = sf.getLineAndCharacterOfPosition(stmt.getStart(sf))
        violations.push(`${rel}:${line + 1} -> runtime import is forbidden`)
      }
      if (!ts.isStringLiteral(stmt.moduleSpecifier)) {
        continue
      }
      const spec = stmt.moduleSpecifier.text
      const resolved = spec.startsWith('.') ? path.resolve(path.dirname(filePath), spec) : ''
      if (resolved !== coreBarrelPath || forbiddenFiles.has(resolved)) {
        const { line } = sf.getLineAndCharacterOfPosition(stmt.getStart(sf))
        violations.push(`${rel}:${line + 1} -> import specifier must target ../internal.ts, got "${spec}"`)
      }
    } else if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const spec = stmt.moduleSpecifier.text
      const resolved = spec.startsWith('.') ? path.resolve(path.dirname(filePath), spec) : ''
      if (resolved !== coreBarrelPath || forbiddenFiles.has(resolved)) {
        const { line } = sf.getLineAndCharacterOfPosition(stmt.getStart(sf))
        violations.push(`${rel}:${line + 1} -> export from non-Core module "${spec}"`)
      }
    }
  }

  function scan(node) {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
      violations.push(`${rel}:${line + 1} -> forbidden dynamic import()`)
    }
    if (ts.isIdentifier(node) && forbiddenNamespaces.has(node.text)) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
      violations.push(`${rel}:${line + 1} -> forbidden Board/Legacy namespace "${node.text}"`)
    }
    ts.forEachChild(node, scan)
  }
  scan(sf)

  assert.deepEqual(violations, [], `Unexpected dependencies in ${rel}:\n${violations.join('\n')}`)
})

const NORMAL_MAP_MM_MUTATORS = new Set([
  'updateOnMsgMmSetMapName',
  'updateOnMsgMmAddWarRule',
  'updateOnMsgMmDeleteWarRule',
  'updateOnMsgMmSetWarRuleName',
  'updateOnMsgMmSetWarRuleFixedTileTheme',
  'updateOnMsgMmSetWarRuleAvailability',
  'updateOnMsgMmSetMapTagIdFlags',
])

function isForbiddenNormalMapMutationMethod(name) {
  return /^set[A-Z]/.test(name)
    || /^createIfNotExists/.test(name)
    || name === 'push'
    || name === 'splice'
    || name === 'pop'
    || name === 'shift'
    || name === 'unshift'
}

function getCallMethodName(expr) {
  if (ts.isPropertyAccessExpression(expr)) {
    return expr.name.text
  }
  if (
    ts.isElementAccessExpression(expr)
    && (ts.isStringLiteral(expr.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(expr.argumentExpression))
  ) {
    return expr.argumentExpression.text
  }
  return null
}

function unwrapNormalMapExpr(node) {
  let curr = node
  while (curr != null) {
    if (
      ts.isParenthesizedExpression(curr)
      || ts.isAwaitExpression(curr)
      || ts.isNonNullExpression(curr)
      || ts.isAsExpression(curr)
      || ts.isSatisfiesExpression(curr)
      || ts.isTypeAssertionExpression(curr)
    ) {
      curr = curr.expression
      continue
    }
    if (ts.isCallExpression(curr) && curr.arguments.length >= 1) {
      const callee = curr.expression
      const isGetExisted = (ts.isIdentifier(callee) && callee.text === 'getExisted')
        || (ts.isPropertyAccessExpression(callee) && callee.name.text === 'getExisted')
      if (isGetExisted) {
        curr = curr.arguments[0]
        continue
      }
    }
    break
  }
  return curr
}

function findForbiddenNormalMapModelInPlaceMutations(sourceFile, rel) {
  const scannedFunctions = new Set()
  const violations = []

  function isTaintedExpr(node, taintedVars) {
    const expr = unwrapNormalMapExpr(node)
    if (expr == null) return false
    if (ts.isIdentifier(expr)) {
      return taintedVars.has(expr.text)
    }
    if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
      return isTaintedExpr(expr.expression, taintedVars)
    }
    if (ts.isCallExpression(expr)) {
      const callee = unwrapNormalMapExpr(expr.expression)
      if (ts.isIdentifier(callee) && (callee.text === 'getBriefData' || callee.text === 'getRawData')) {
        return true
      }
      if (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) {
        const methodName = getCallMethodName(callee)
        if (methodName === 'clone') {
          return false
        }
        return isTaintedExpr(callee.expression, taintedVars)
      }
    }
    return false
  }

  function scanFunction(fnNode, fnName) {
    scannedFunctions.add(fnName)
    const body = fnNode.body
    if (body == null) return

    const taintedVars = new Set()
    let changed = true
    while (changed) {
      changed = false
      function collectTaint(node) {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer != null) {
          const tainted = isTaintedExpr(node.initializer, taintedVars)
          if (tainted && !taintedVars.has(node.name.text)) {
            taintedVars.add(node.name.text)
            changed = true
          }
        } else if (
          ts.isBinaryExpression(node)
          && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
          && ts.isIdentifier(node.left)
        ) {
          const tainted = isTaintedExpr(node.right, taintedVars)
          if (tainted && !taintedVars.has(node.left.text)) {
            taintedVars.add(node.left.text)
            changed = true
          }
        }
        ts.forEachChild(node, collectTaint)
      }
      collectTaint(body)
    }

    function checkCalls(node) {
      if (ts.isCallExpression(node)) {
        const callee = unwrapNormalMapExpr(node.expression)
        if (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) {
          const methodName = getCallMethodName(callee)
          if (
            methodName != null
            && isForbiddenNormalMapMutationMethod(methodName)
            && isTaintedExpr(callee.expression, taintedVars)
          ) {
            const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
            violations.push(`${rel}:${line + 1} (${fnName}) -> in-place .${methodName}(...) on uncloned cached proto`)
          }
        }
      }
      ts.forEachChild(node, checkCalls)
    }
    checkCalls(body)
  }

  for (const stmt of sourceFile.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name != null && NORMAL_MAP_MM_MUTATORS.has(stmt.name.text)) {
      scanFunction(stmt, stmt.name.text)
    }
  }

  return { scannedFunctions, violations }
}

test('NormalMapModel.ts updateOnMsgMm* methods contain zero in-place mutations on uncloned cached protos (zero allowlist)', () => {
  const rel = 'src/normalMap/model/NormalMapModel.ts'
  const filePath = path.join(root, rel)
  const sf = ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const { scannedFunctions, violations } = findForbiddenNormalMapModelInPlaceMutations(sf, rel)
  assert.equal(
    scannedFunctions.size,
    NORMAL_MAP_MM_MUTATORS.size,
    `Expected all ${NORMAL_MAP_MM_MUTATORS.size} updateOnMsgMm* functions, scanned: ${[...scannedFunctions].join(', ')}`,
  )
  assert.deepEqual(
    violations,
    [],
    `Unexpected in-place proto mutations in ${rel}:\n${violations.join('\n')}`,
  )
})

test('findForbiddenNormalMapModelInPlaceMutations catches all 7 uncloned mutation patterns and allows clone-based updates', () => {
  const sampleFile = path.join(root, 'src', 'normalMap', 'model', 'SyntheticNormalMapModel.ts')
  const goodSource = `
export async function updateOnMsgMmSetMapName(data: any) {
  const b = await getBriefData(1);
  if (b) { const nb = b.clone(); nb.setMapNameArray(data.names); await setBriefData(1, nb); }
  const r = await getRawData(1);
  if (r) { const nr = r.clone(); nr.setMapNameArray(data.names); await setRawData(1, nr); }
}
export async function updateOnMsgMmAddWarRule(data: any) {
  const r = Helpers_Misc.getExisted(await getRawData(1));
  const nr = r.clone();
  nr.getTemplateWarRuleArray().push(data.rule.clone());
  await setRawData(1, nr);
}
export async function updateOnMsgMmDeleteWarRule(data: any) {
  const r = Helpers_Misc.getExisted(await getRawData(1));
  const idx = r.getTemplateWarRuleArray().findIndex((v: any) => v.getRuleId() === data.ruleId);
  if (idx < 0) return;
  const nr = r.clone();
  nr.getTemplateWarRuleArray().splice(idx, 1);
  await setRawData(1, nr);
}
export async function updateOnMsgMmSetWarRuleName(data: any) {
  const r = await getRawData(1);
  const nr = r.clone();
  nr.getTemplateWarRuleArray().find((v: any) => v.getRuleId() === 1).setRuleNameArray(data.names);
  await setRawData(1, nr);
}
export async function updateOnMsgMmSetWarRuleFixedTileTheme(data: any) {
  const r = await getRawData(1);
  const nr = r.clone();
  nr.getTemplateWarRuleArray().find((v: any) => v.getRuleId() === 1).createIfNotExistsWarRuleCommonData().setFixedTileTheme(data.theme);
  await setRawData(1, nr);
}
export async function updateOnMsgMmSetWarRuleAvailability(data: any) {
  const r = Helpers_Misc.getExisted(await getRawData(1));
  const nr = r.clone();
  nr.getTemplateWarRuleArray().find((v: any) => v.getRuleId() === 1).setRuleAvailability(data.av);
  await setRawData(1, nr);
}
export async function updateOnMsgMmSetMapTagIdFlags(data: any) {
  const r = Helpers_Misc.getExisted(await getRawData(1));
  const nr = r.clone();
  nr.setMapTagIdFlags(data.flags);
  await setRawData(1, nr);
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const goodResult = findForbiddenNormalMapModelInPlaceMutations(goodSf, 'src/normalMap/model/SyntheticNormalMapModel.ts')
  assert.equal(goodResult.scannedFunctions.size, 7)
  assert.deepEqual(goodResult.violations, [])

  const badSource = `
export async function updateOnMsgMmSetMapName(data: any) {
  const b = await getBriefData(1);
  b.setMapNameArray(data.names);
}
export async function updateOnMsgMmAddWarRule(data: any) {
  Helpers_Misc.getExisted((await getRawData(1))?.getTemplateWarRuleArray()).push(data.rule);
}
export async function updateOnMsgMmDeleteWarRule(data: any) {
  const arr = Helpers_Misc.getExisted((await getRawData(1))?.getTemplateWarRuleArray());
  arr.splice(0, 1);
}
export async function updateOnMsgMmSetWarRuleName(data: any) {
  const rule = (await getRawData(1))?.getTemplateWarRuleArray().find((v: any) => v.getRuleId() === 1);
  rule.setRuleNameArray(data.names);
}
export async function updateOnMsgMmSetWarRuleFixedTileTheme(data: any) {
  const rule = (await getRawData(1))?.getTemplateWarRuleArray().find((v: any) => v.getRuleId() === 1);
  rule.createIfNotExistsWarRuleCommonData().setFixedTileTheme(data.theme);
}
export async function updateOnMsgMmSetWarRuleAvailability(data: any) {
  const rule = Helpers_Misc.getExisted((await getRawData(1))?.getTemplateWarRuleArray().find((v: any) => v.getRuleId() === 1));
  rule.setRuleAvailability(data.av);
}
export async function updateOnMsgMmSetMapTagIdFlags(data: any) {
  Helpers_Misc.getExisted(await getRawData(1)).setMapTagIdFlags(data.flags);
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badResult = findForbiddenNormalMapModelInPlaceMutations(badSf, 'src/normalMap/model/SyntheticNormalMapModel.ts')
  assert.equal(badResult.scannedFunctions.size, 7)
  assert.equal(badResult.violations.length, 8, `Expected 8 violations, got:\n${badResult.violations.join('\n')}`)
})

const USER_PANEL_NOTIFY_METHODS_WITHOUT_REFETCH = new Set([
  '_onNotifyMsgUserSetNickname',
  '_onNotifyMsgUserSetAvatarId',
  '_onNotifyMsgUserSetShowMedalIdArray',
  '_onNotifyMsgUserCompleteAccount',
])

function findForbiddenUserPanelPublicInfoRefetches(sourceFile, rel) {
  const scannedMethods = new Set()
  const violations = []

  const proxyAliases = new Set(['Users_Proxy'])
  function collectImportAliases(node) {
    if (
      ts.isImportSpecifier(node)
      && node.propertyName
      && node.propertyName.text === 'Users_Proxy'
    ) {
      proxyAliases.add(node.name.text)
    }
    ts.forEachChild(node, collectImportAliases)
  }
  collectImportAliases(sourceFile)

  let addedAlias = true
  while (addedAlias) {
    addedAlias = false
    function collectVarAliases(node) {
      if (
        ts.isVariableDeclaration(node)
        && ts.isIdentifier(node.name)
        && node.initializer
        && ts.isIdentifier(node.initializer)
        && proxyAliases.has(node.initializer.text)
        && !proxyAliases.has(node.name.text)
      ) {
        proxyAliases.add(node.name.text)
        addedAlias = true
      }
      ts.forEachChild(node, collectVarAliases)
    }
    collectVarAliases(sourceFile)
  }

  function scanMethodBody(methodNode, methodName) {
    scannedMethods.add(methodName)
    const body = methodNode.body
    if (body == null) return

    const destructuredAliases = new Set()
    function collectDestructured(node) {
      if (
        ts.isVariableDeclaration(node)
        && ts.isObjectBindingPattern(node.name)
        && node.initializer
        && ts.isIdentifier(node.initializer)
        && proxyAliases.has(node.initializer.text)
      ) {
        for (const el of node.name.elements) {
          const prop = el.propertyName ?? el.name
          const propName = (ts.isIdentifier(prop) || ts.isStringLiteral(prop) || ts.isNoSubstitutionTemplateLiteral(prop))
            ? prop.text
            : null
          if (propName === 'reqUserGetPublicInfo') {
            const { line } = sourceFile.getLineAndCharacterOfPosition(el.getStart(sourceFile))
            violations.push(`${rel}:${line + 1} (${methodName}) -> destructured reqUserGetPublicInfo from ${node.initializer.text}`)
            if (ts.isIdentifier(el.name)) {
              destructuredAliases.add(el.name.text)
            }
          }
        }
      }
      ts.forEachChild(node, collectDestructured)
    }
    collectDestructured(body)

    function scan(node) {
      if (
        ts.isPropertyAccessExpression(node)
        && node.name.text === 'reqUserGetPublicInfo'
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} (${methodName}) -> .reqUserGetPublicInfo`)
      } else if (
        ts.isElementAccessExpression(node)
        && (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
        && node.argumentExpression.text === 'reqUserGetPublicInfo'
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} (${methodName}) -> ["reqUserGetPublicInfo"]`)
      } else if (
        ts.isCallExpression(node)
        && ts.isIdentifier(node.expression)
        && (node.expression.text === 'reqUserGetPublicInfo' || destructuredAliases.has(node.expression.text))
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} (${methodName}) -> ${node.expression.text}(...)`)
      }
      ts.forEachChild(node, scan)
    }
    scan(body)
  }

  for (const stmt of sourceFile.statements) {
    if (ts.isClassDeclaration(stmt) && stmt.name?.text === 'Panel') {
      for (const member of stmt.members) {
        if (ts.isMethodDeclaration(member)) {
          const methodName = getPropertyNameText(member.name)
          if (methodName != null && USER_PANEL_NOTIFY_METHODS_WITHOUT_REFETCH.has(methodName)) {
            scanMethodBody(member, methodName)
          }
        }
      }
    }
  }

  return { scannedMethods, violations }
}

test('UserPanel.ts removes redundant reqUserGetPublicInfo refetches from notify handlers while preserving _doApplyOpenData fetch and MsgUserSetShowMedalIdArray listener', () => {
  const rel = 'src/users/views/UserPanel.ts'
  const filePath = path.join(root, rel)
  const sf = ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const { scannedMethods, violations } = findForbiddenUserPanelPublicInfoRefetches(sf, rel)

  assert.equal(
    scannedMethods.size,
    USER_PANEL_NOTIFY_METHODS_WITHOUT_REFETCH.size,
    `Expected all ${USER_PANEL_NOTIFY_METHODS_WITHOUT_REFETCH.size} notify handlers, scanned: ${[...scannedMethods].join(', ')}`,
  )
  assert.deepEqual(
    violations,
    [],
    `Unexpected reqUserGetPublicInfo refetch inside ${rel}:\n${violations.join('\n')}`,
  )

  let hasDoApplyOpenDataFetch = false
  let hasShowMedalListener = false
  let hasCompleteAccountUpdateView = false
  for (const stmt of sf.statements) {
    if (ts.isClassDeclaration(stmt) && stmt.name?.text === 'Panel') {
      for (const member of stmt.members) {
        if (!ts.isMethodDeclaration(member) || member.body == null) continue
        const methodName = getPropertyNameText(member.name)
        if (methodName === '_doApplyOpenData') {
          function findFetch(node) {
            if (
              ts.isCallExpression(node)
              && ts.isPropertyAccessExpression(node.expression)
              && ts.isIdentifier(node.expression.expression)
              && node.expression.expression.text === 'Users_Proxy'
              && node.expression.name.text === 'reqUserGetPublicInfo'
            ) {
              hasDoApplyOpenDataFetch = true
            }
            ts.forEachChild(node, findFetch)
          }
          findFetch(member.body)
        } else if (methodName === '_onNotifyMsgUserCompleteAccount') {
          function findUpdateView(node) {
            if (
              ts.isCallExpression(node)
              && ts.isPropertyAccessExpression(node.expression)
              && node.expression.expression.kind === ts.SyntaxKind.ThisKeyword
              && node.expression.name.text === '_updateView'
            ) {
              hasCompleteAccountUpdateView = true
            }
            ts.forEachChild(node, findUpdateView)
          }
          findUpdateView(member.body)
        } else if (methodName === 'updateOnLoadedSkin') {
          function findListener(node) {
            if (
              ts.isPropertyAssignment(node)
              && getPropertyNameText(node.name) === 'type'
              && ts.isStringLiteral(node.initializer)
              && node.initializer.text === 'MsgUserSetShowMedalIdArray'
            ) {
              hasShowMedalListener = true
            }
            ts.forEachChild(node, findListener)
          }
          findListener(member.body)
        }
      }
    }
  }

  assert.equal(hasDoApplyOpenDataFetch, true, 'Expected _doApplyOpenData to retain Users_Proxy.reqUserGetPublicInfo call')
  assert.equal(hasShowMedalListener, true, 'Expected updateOnLoadedSkin to register MsgUserSetShowMedalIdArray listener')
  assert.equal(hasCompleteAccountUpdateView, true, 'Expected _onNotifyMsgUserCompleteAccount to call this._updateView()')
})

test('findForbiddenUserPanelPublicInfoRefetches catches refetches in all 4 notify methods and allows _doApplyOpenData', () => {
  const sampleFile = path.join(root, 'src', 'users', 'views', 'SyntheticUserPanel.ts')
  const goodSource = `
import { Users_Model, Users_Proxy } from "../../internalLegacy.ts";
export class Panel {
  protected async _doApplyOpenData(): Promise<void> {
    Users_Proxy.reqUserGetPublicInfo(1);
  }
  private _onNotifyMsgUserSetNickname(): void {
    if (Users_Model.getSelfUserId() != null) {
      this._updateView();
    }
  }
  private _onNotifyMsgUserSetAvatarId(): void {
    this._updateView();
  }
  private _onNotifyMsgUserSetShowMedalIdArray(): void {
    this._updateView();
  }
  private _onNotifyMsgUserCompleteAccount(): void {
    this._updateView();
  }
  private _updateView(): void {}
}
`
  const goodSf = ts.createSourceFile(sampleFile, goodSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const goodResult = findForbiddenUserPanelPublicInfoRefetches(goodSf, 'src/users/views/SyntheticUserPanel.ts')
  assert.equal(goodResult.scannedMethods.size, 4)
  assert.deepEqual(goodResult.violations, [])

  const badSource = `
import { Users_Proxy, Users_Proxy as UP } from "../../internalLegacy.ts";
export class Panel {
  protected async _doApplyOpenData(): Promise<void> {
    Users_Proxy.reqUserGetPublicInfo(1);
  }
  private _onNotifyMsgUserSetNickname(): void {
    Users_Proxy.reqUserGetPublicInfo(1);
  }
  private _onNotifyMsgUserSetAvatarId(): void {
    const p = UP;
    p["reqUserGetPublicInfo"](2);
  }
  private _onNotifyMsgUserSetShowMedalIdArray(): void {
    const { reqUserGetPublicInfo: fetchPub } = Users_Proxy;
    fetchPub(3);
  }
  private _onNotifyMsgUserCompleteAccount(): void {
    Users_Proxy.reqUserGetPublicInfo(4);
  }
}
`
  const badSf = ts.createSourceFile(sampleFile, badSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const badResult = findForbiddenUserPanelPublicInfoRefetches(badSf, 'src/users/views/SyntheticUserPanel.ts')
  assert.equal(badResult.scannedMethods.size, 4)
  assert.equal(badResult.violations.length, 5, `Expected 5 violations, got:\n${badResult.violations.join('\n')}`)
  const joined = badResult.violations.join('\n')
  assert.match(joined, /_onNotifyMsgUserSetNickname/)
  assert.match(joined, /_onNotifyMsgUserSetAvatarId/)
  assert.match(joined, /_onNotifyMsgUserSetShowMedalIdArray/)
  assert.match(joined, /_onNotifyMsgUserCompleteAccount/)
})
