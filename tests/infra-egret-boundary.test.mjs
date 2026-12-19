import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))

const BOUNDARY_PREFIXES = [
  'src/networks/',
  'src/notifications/',
  'src/localData/',
  'src/timer/',
  'src/sounds/',
  'src/gameConfigs/',
]

const BOUNDARY_EXACT = new Set([
  'src/Logger.ts',
  'src/auxiliaryTypes/CachedDataAccessor.ts',
  'src/common/model/CommonModel.ts',
  'src/replayWar/model/RwWarBase.ts',
  'src/warEvents/actions/utils/SetViewpointExpr.ts',
])

// Legacy UiPanel views living under src/sounds/panels/ that legitimately handle PointerUnifiedEventData via Egret events.
const SOUNDS_LEGACY_UI_ALLOWLIST = new Set([
  'src/sounds/panels/ChooseSingleBgmPanel.ts',
  'src/sounds/panels/SettingsPanel.ts',
])

function toPosixRelative(fileName) {
  return path.relative(root, fileName).split(path.sep).join('/')
}

test('infra boundary modules and all Gateway/Proxy files contain zero Egret_* imports or references, and src/networks/ contains zero UI references', () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)

  const matchedExact = new Set()
  const matchedPrefixes = new Set()
  const matchedAllowlist = new Set()
  let gatewayCount = 0
  let proxyCount = 0

  const egretViolations = []
  const networkUiViolations = []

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

    if (isExact) matchedExact.add(rel)
    if (matchedPrefix) matchedPrefixes.add(matchedPrefix)
    if (isGateway) ++gatewayCount
    if (isProxy) ++proxyCount

    if (!isExact && !matchedPrefix && !isGateway && !isProxy) continue

    const isNetworkFile = rel.startsWith('src/networks/')

    function scan(node) {
      if (ts.isIdentifier(node)) {
        const name = node.text
        if (name.startsWith('Egret_')) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          egretViolations.push(`${rel}:${line + 1} -> ${name}`)
        }
        if (
          isNetworkFile
          && (name === 'FloatText'
            || name.endsWith('_FloatText')
            || name.startsWith('Ui_')
            || name.startsWith('GamePanels_'))
        ) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          networkUiViolations.push(`${rel}:${line + 1} -> ${name}`)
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

  assert.deepEqual(egretViolations, [], `Unexpected Egret_* references in cleaned modules:\n${egretViolations.join('\n')}`)
  assert.deepEqual(networkUiViolations, [], `Unexpected UI references in src/networks/:\n${networkUiViolations.join('\n')}`)
})
