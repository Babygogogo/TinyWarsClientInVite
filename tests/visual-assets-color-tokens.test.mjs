import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')
const HEX6_UPPER_REGEX = /^#[0-9A-F]{6}$/

const FORCE_SKIN_CSS_VAR_KEYS = [
  '--tw-skin-primary',
  '--tw-skin-primary-hover',
  '--tw-skin-surface',
  '--tw-skin-surface-strong',
  '--tw-skin-border',
  '--tw-skin-badge',
  '--tw-skin-accent',
  '--tw-skin-text-on-primary',
  '--tw-skin-text-on-surface',
]

const CO_FORCE_CSS_VAR_KEYS = [
  '--tw-co-force-primary',
  '--tw-co-force-surface',
  '--tw-co-force-border',
  '--tw-co-force-text-on-primary',
]

const SAMPLED_FORCE_SKIN_PRIMARIES = {
  0: '#3D4D65',
  1: '#FF5A73',
  2: '#0A96BA',
  3: '#FFCB3C',
  4: '#33BF6B',
  5: '#666F7F',
  6: '#C770EF',
  7: '#49D9E1',
  8: '#E149BB',
}

const SAMPLED_CO_FORCE_PRIMARIES = {
  1: '#FF6E53',
  2: '#34A7DE',
  3: '#FFCB3C',
  4: '#33BF6B',
  5: '#1E2327',
  6: '#AAAAAA',
}

async function loadModulesForTest() {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  return {
    colorTokens: internal.VisualAssets_ColorTokens,
    forceSkinsConstants: internal.ForceSkins_Constants,
    graphicsConstants: internal.Graphics_Constants,
  }
}

function srgbToLinear(channel) {
  const c = channel / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function relativeLuminance(hex) {
  const normalized = hex.slice(1)
  const r = Number.parseInt(normalized.slice(0, 2), 16)
  const g = Number.parseInt(normalized.slice(2, 4), 16)
  const b = Number.parseInt(normalized.slice(4, 6), 16)
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b)
}

function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA)
  const lumB = relativeLuminance(hexB)
  const lighter = Math.max(lumA, lumB)
  const darker = Math.min(lumA, lumB)
  return (lighter + 0.05) / (darker + 0.05)
}

function isForbiddenUiOrHostIdentifier(name) {
  return (
    name === 'FloatText'
    || name.endsWith('_FloatText')
    || name.startsWith('Egret_')
    || name.startsWith('Ui_')
    || name.startsWith('GamePanels_')
    || name === 'ResManager'
    || name.startsWith('Stages_')
    || name.includes('_View_')
    || name.includes('_Views_')
  )
}

test('FORCE_SKIN_COLOR_TOKENS covers skinId 0..8 with valid frozen HEX tokens and Neutral fallback', async () => {
  const { colorTokens, forceSkinsConstants } = await loadModulesForTest()
  const { FORCE_SKIN_COLOR_TOKENS, getForceSkinColorToken } = colorTokens

  assert.equal(FORCE_SKIN_COLOR_TOKENS.size, 9)
  const keys = new Set()

  const colorFields = [
    'primary',
    'primaryHover',
    'surface',
    'surfaceStrong',
    'border',
    'badge',
    'accent',
    'textOnPrimary',
    'textOnSurface',
  ]

  for (const skinId of forceSkinsConstants.AllSkinIdArrayIncludeNeutral) {
    const token = FORCE_SKIN_COLOR_TOKENS.get(skinId)
    assert.ok(token, `Missing token for skinId ${skinId}`)
    assert.equal(Object.isFrozen(token), true)
    assert.equal(token.skinId, skinId)
    assert.ok(token.key.length > 0)
    assert.equal(keys.has(token.key), false, `Duplicate key: ${token.key}`)
    keys.add(token.key)

    for (const field of colorFields) {
      assert.match(token[field], HEX6_UPPER_REGEX, `Invalid HEX for skin ${skinId}.${field}: ${token[field]}`)
    }

    assert.equal(token.primary, SAMPLED_FORCE_SKIN_PRIMARIES[skinId])
    assert.equal(getForceSkinColorToken(skinId), token)
  }

  const neutral = FORCE_SKIN_COLOR_TOKENS.get(forceSkinsConstants.SkinId.Neutral)
  for (const invalidId of [-1, 9, 999, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(getForceSkinColorToken(invalidId), neutral, `Expected Neutral fallback for skinId ${invalidId}`)
  }
})

test('CO_FORCE_COLOR_TOKENS covers forceId 1..6 with valid frozen HEX tokens and null for invalid IDs', async () => {
  const { colorTokens } = await loadModulesForTest()
  const { CO_FORCE_COLOR_TOKENS, getCoForceColorToken } = colorTokens

  assert.equal(CO_FORCE_COLOR_TOKENS.size, 6)
  const keys = new Set()
  const colorFields = ['primary', 'surface', 'border', 'textOnPrimary']

  for (let forceId = 1; forceId <= 6; ++forceId) {
    const token = CO_FORCE_COLOR_TOKENS.get(forceId)
    assert.ok(token, `Missing token for forceId ${forceId}`)
    assert.equal(Object.isFrozen(token), true)
    assert.equal(token.forceId, forceId)
    assert.ok(token.key.length > 0)
    assert.equal(keys.has(token.key), false, `Duplicate key: ${token.key}`)
    keys.add(token.key)

    for (const field of colorFields) {
      assert.match(token[field], HEX6_UPPER_REGEX, `Invalid HEX for force ${forceId}.${field}: ${token[field]}`)
    }

    assert.equal(token.primary, SAMPLED_CO_FORCE_PRIMARIES[forceId])
    assert.equal(getCoForceColorToken(forceId), token)
  }

  for (const invalidId of [0, -1, 7, 1.5, Number.NaN]) {
    assert.equal(getCoForceColorToken(invalidId), null, `Expected null for forceId ${invalidId}`)
  }
})

test('ONLINE_STATE_COLOR_TOKENS and getOnlineStateId match threshold and fallback rules', async () => {
  const { colorTokens } = await loadModulesForTest()
  const { ONLINE_STATE_COLOR_TOKENS, getOnlineStateId, getOnlineStateColorToken } = colorTokens

  assert.equal(Object.isFrozen(ONLINE_STATE_COLOR_TOKENS), true)
  assert.deepEqual(Object.keys(ONLINE_STATE_COLOR_TOKENS).sort(), ['away', 'offline', 'online'])

  assert.equal(ONLINE_STATE_COLOR_TOKENS.online.color, '#00FF00')
  assert.equal(ONLINE_STATE_COLOR_TOKENS.away.color, '#FFFF00')
  assert.equal(ONLINE_STATE_COLOR_TOKENS.offline.color, '#FF0000')

  for (const stateId of ['online', 'away', 'offline']) {
    const token = getOnlineStateColorToken(stateId)
    assert.equal(token, ONLINE_STATE_COLOR_TOKENS[stateId])
    assert.equal(Object.isFrozen(token), true)
    assert.equal(token.stateId, stateId)
    assert.ok(token.label.length > 0)
    assert.match(token.color, HEX6_UPPER_REGEX)
  }

  // Offline cases
  assert.equal(getOnlineStateId(null, 1000), 'offline')
  assert.equal(getOnlineStateId(undefined, 1000), 'offline')
  assert.equal(getOnlineStateId({}, 1000), 'offline')
  assert.equal(getOnlineStateId({ isOnline: false, lastActivityTimestamp: 1000 }, 1000), 'offline')

  // Online cases (diff <= 60)
  assert.equal(getOnlineStateId({ isOnline: true, lastActivityTimestamp: 1000 }, 1000), 'online')
  assert.equal(getOnlineStateId({ isOnline: true, lastActivityTimestamp: 1000 }, 1060), 'online')
  assert.equal(getOnlineStateId({ isOnline: true, lastActivityTimestamp: 1050 }, 1000), 'online')

  // Away cases (diff > 60 or missing/invalid timestamp)
  assert.equal(getOnlineStateId({ isOnline: true, lastActivityTimestamp: 1000 }, 1061), 'away')
  assert.equal(getOnlineStateId({ isOnline: true }, 1000), 'away')
  assert.equal(getOnlineStateId({ isOnline: true, lastActivityTimestamp: Number.NaN }, 1000), 'away')
})

test('SEMANTIC_COLOR_TOKENS aligns with Graphics_Constants.ColorValue and hexToRgbNumber handles valid/invalid inputs', async () => {
  const { colorTokens, graphicsConstants } = await loadModulesForTest()
  const { SEMANTIC_COLOR_TOKENS, hexToRgbNumber } = colorTokens

  assert.equal(Object.isFrozen(SEMANTIC_COLOR_TOKENS), true)
  assert.equal(SEMANTIC_COLOR_TOKENS.danger, '#FF0000')
  assert.equal(SEMANTIC_COLOR_TOKENS.light, '#FFFFFF')
  assert.equal(SEMANTIC_COLOR_TOKENS.warning, '#FFFF00')
  assert.equal(SEMANTIC_COLOR_TOKENS.success, '#00FF00')
  assert.equal(SEMANTIC_COLOR_TOKENS.muted, '#C9D3DF')

  assert.equal(hexToRgbNumber(SEMANTIC_COLOR_TOKENS.danger), graphicsConstants.ColorValue.Red)
  assert.equal(hexToRgbNumber(SEMANTIC_COLOR_TOKENS.light), graphicsConstants.ColorValue.White)
  assert.equal(hexToRgbNumber(SEMANTIC_COLOR_TOKENS.warning), graphicsConstants.ColorValue.Yellow)
  assert.equal(hexToRgbNumber(SEMANTIC_COLOR_TOKENS.success), graphicsConstants.ColorValue.Green)
  assert.equal(hexToRgbNumber(SEMANTIC_COLOR_TOKENS.muted), graphicsConstants.ColorValue.Dark)

  // Lowercase and shorthand #RGB
  assert.equal(hexToRgbNumber('#ff00aa'), 0xFF00AA)
  assert.equal(hexToRgbNumber('#abc'), 0xAABBCC)
  assert.equal(hexToRgbNumber('#000'), 0x000000)

  for (const invalid of ['', 'FF0000', '#12345', '#GGGGGG', '#1234567']) {
    assert.throws(() => hexToRgbNumber(invalid), { name: 'RangeError' }, `Expected RangeError for "${invalid}"`)
  }
})

test('getForceSkinCssVars and getCoForceCssVars expose full frozen CSS variable contracts', async () => {
  const { colorTokens, forceSkinsConstants } = await loadModulesForTest()
  const {
    FORCE_SKIN_COLOR_TOKENS,
    CO_FORCE_COLOR_TOKENS,
    getForceSkinCssVars,
    getCoForceCssVars,
  } = colorTokens

  for (const skinId of forceSkinsConstants.AllSkinIdArrayIncludeNeutral) {
    const token = FORCE_SKIN_COLOR_TOKENS.get(skinId)
    const vars = getForceSkinCssVars(skinId)
    assert.equal(Object.isFrozen(vars), true)
    assert.deepEqual(Object.keys(vars).sort(), [...FORCE_SKIN_CSS_VAR_KEYS].sort())
    assert.deepEqual({ ...vars }, {
      '--tw-skin-primary': token.primary,
      '--tw-skin-primary-hover': token.primaryHover,
      '--tw-skin-surface': token.surface,
      '--tw-skin-surface-strong': token.surfaceStrong,
      '--tw-skin-border': token.border,
      '--tw-skin-badge': token.badge,
      '--tw-skin-accent': token.accent,
      '--tw-skin-text-on-primary': token.textOnPrimary,
      '--tw-skin-text-on-surface': token.textOnSurface,
    })
  }

  const neutralVars = getForceSkinCssVars(forceSkinsConstants.SkinId.Neutral)
  assert.equal(getForceSkinCssVars(-1), neutralVars)
  assert.equal(getForceSkinCssVars(99), neutralVars)

  for (let forceId = 1; forceId <= 6; ++forceId) {
    const token = CO_FORCE_COLOR_TOKENS.get(forceId)
    const vars = getCoForceCssVars(forceId)
    assert.ok(vars)
    assert.equal(Object.isFrozen(vars), true)
    assert.deepEqual(Object.keys(vars).sort(), [...CO_FORCE_CSS_VAR_KEYS].sort())
    assert.deepEqual({ ...vars }, {
      '--tw-co-force-primary': token.primary,
      '--tw-co-force-surface': token.surface,
      '--tw-co-force-border': token.border,
      '--tw-co-force-text-on-primary': token.textOnPrimary,
    })
  }

  assert.equal(getCoForceCssVars(0), null)
  assert.equal(getCoForceCssVars(7), null)
})

test('all ForceSkin and CoForce text/background pairings satisfy WCAG 2.1 AA (>= 4.5:1)', async () => {
  const { colorTokens } = await loadModulesForTest()
  const { FORCE_SKIN_COLOR_TOKENS, CO_FORCE_COLOR_TOKENS } = colorTokens

  for (const [skinId, token] of FORCE_SKIN_COLOR_TOKENS) {
    const pairs = [
      ['textOnPrimary/primary', token.textOnPrimary, token.primary],
      ['textOnPrimary/primaryHover', token.textOnPrimary, token.primaryHover],
      ['textOnSurface/surface', token.textOnSurface, token.surface],
      ['textOnSurface/surfaceStrong', token.textOnSurface, token.surfaceStrong],
    ]
    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg)
      assert.ok(
        ratio >= 4.5,
        `ForceSkin ${skinId} (${token.key}) ${label} contrast ${ratio.toFixed(2)}:1 < 4.5:1 (${fg} on ${bg})`,
      )
    }
  }

  for (const [forceId, token] of CO_FORCE_COLOR_TOKENS) {
    const ratio = contrastRatio(token.textOnPrimary, token.primary)
    assert.ok(
      ratio >= 4.5,
      `CoForce ${forceId} (${token.key}) textOnPrimary/primary contrast ${ratio.toFixed(2)}:1 < 4.5:1 (${token.textOnPrimary} on ${token.primary})`,
    )
  }
})

test('ColorTokens.ts contains zero Egret_* or forbidden UI/host identifiers', () => {
  const filePath = path.join(srcDir, 'visualAssets', 'ColorTokens.ts')
  const sourceText = readFileSync(filePath, 'utf8')
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.ES2023, true, ts.ScriptKind.TS)
  const violations = []

  function scan(node) {
    if (ts.isIdentifier(node) && isForbiddenUiOrHostIdentifier(node.text)) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      violations.push(`ColorTokens.ts:${line + 1} -> ${node.text}`)
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  assert.deepEqual(violations, [])
})
