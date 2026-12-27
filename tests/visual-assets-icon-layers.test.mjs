import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')
const assetsDir = path.join(srcDir, 'assets')

function toPlain(value) {
  if (Array.isArray(value)) {
    return Array.from(value, toPlain)
  }
  if (value != null && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = toPlain(v)
    }
    return out
  }
  return value
}

function assertDeepPlain(actual, expected, message) {
  assert.deepEqual(toPlain(actual), toPlain(expected), message)
}

function createFsTransport() {
  const fetchCounts = new Map()
  const transport = {
    resolveAssetUrl(virtualPath) {
      const normalized = virtualPath.replace(/^\/+/, '')
      const fullPath = path.join(assetsDir, normalized)
      return existsSync(fullPath) ? `/virtual/${normalized}` : ''
    },
    async fetchJson(url) {
      fetchCounts.set(url, (fetchCounts.get(url) ?? 0) + 1)
      const prefix = '/virtual/'
      if (!url.startsWith(prefix)) return null
      const fullPath = path.join(assetsDir, url.slice(prefix.length))
      return JSON.parse(readFileSync(fullPath, 'utf8'))
    },
  }
  return { transport, fetchCounts }
}

async function loadModulesForTest(gameVersion) {
  const win = { URL, Number, CLIENT_VERSION: 'DEVELOP', console }
  if (gameVersion !== undefined) {
    win.GAME_VERSION = gameVersion
  }
  const load = await loadInternalModules({ window: win })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  return {
    window: win,
    imageSource: internal.Helpers_ImageSource,
    manifest: internal.VisualAssets_SpriteManifest,
    tileLayers: internal.VisualAssets_TileIconLayers,
    unitLayers: internal.VisualAssets_UnitIconLayers,
    layerResolver: internal.VisualAssets_IconLayerResolver,
    graphicsConstants: internal.Graphics_Constants,
    forceSkinsConstants: internal.ForceSkins_Constants,
    unitsConstants: internal.Units_Constants,
    coSkillsConstants: internal.CoSkills_Constants,
    tileBuffsConstants: internal.TileBuffs_Constants,
    unitBuffsConstants: internal.UnitBuffs_Constants,
    commonModel: internal.Common_Model_CommonModel,
    usersModel: internal.Users_Model,
  }
}

function makeTileViewData(overrides = {}) {
  return {
    baseTypeId: 1,
    baseShapeId: 0,
    objectTypeId: -1,
    objectShapeId: -1,
    decorationTypeId: -1,
    decorationShapeId: -1,
    gridX: 0,
    gridY: 0,
    playerIndex: 0,
    themeTypeId: 0,
    skinId: 0,
    hasFog: false,
    isHighlighted: false,
    buffTypeIdList: [],
    ...overrides,
  }
}

function makeUnitViewData(overrides = {}) {
  return {
    unitTypeId: 0,
    gridX: 0,
    gridY: 0,
    playerIndex: 1,
    skinId: 1,
    normalizedHp: 10,
    animationTypeId: 0, // Stand
    isDark: false,
    isLoadedByUnit: false,
    isActiveCoSkillReady: false,
    promotion: 0,
    coSkillTypeIdInUse: 0, // Passive
    isCoOnboard: false,
    isFuelInShort: false,
    isAmmoInShort: false,
    isMaterialInShort: false,
    isDived: false,
    isCapturingTile: false,
    isBuildingTile: false,
    hasLoadedUnits: false,
    buffTypeIdList: [],
    ...overrides,
  }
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

test('Helpers_ImageSource 10 functions accept optional resolutionId without touching window.GAME_VERSION and preserve default fallback', async () => {
  // No GAME_VERSION set: explicit resolutionId must work without throwing
  const modNoVersion = await loadModulesForTest(undefined)
  const { imageSource, graphicsConstants, unitsConstants, tileBuffsConstants, unitBuffsConstants } = modNoVersion
  const { Dor, Trilogy } = graphicsConstants.TextureResolutionId
  const { V1 } = graphicsConstants.TextureVersionId

  const cases = [
    [
      'getTileBase',
      resId => imageSource.getTileBase({ version: V1, themeType: 0, skinId: 0, baseType: 1, isDark: false, shapeId: 0, tickCount: 0, resolutionId: resId }),
      res => `tileBase_${res}_ver01_theme00_type01_state00_shape00_skin00_frame00`,
    ],
    [
      'getTileDecoration',
      resId => imageSource.getTileDecoration({ version: V1, themeType: 0, skinId: 0, tileDecorationType: 1, isDark: false, shapeId: 0, tickCount: 0, resolutionId: resId }),
      res => `tileDecoration_${res}_ver01_theme00_type01_state00_shape00_skin00_frame00`,
    ],
    [
      'getTileObject',
      resId => imageSource.getTileObject({ version: V1, themeType: 0, skinId: 1, objectType: 15, isDark: false, shapeId: 0, tickCount: 0, resolutionId: resId }),
      res => `tileObject_${res}_ver01_theme00_type15_state00_shape00_skin01_frame00`,
    ],
    [
      'getTileBuff',
      resId => imageSource.getTileBuff({ version: V1, buffType: tileBuffsConstants.BuffTypeId.NoProduction, isDark: false, resolutionId: resId }),
      res => `tileBuff_${res}_ver01_type0001_state00`,
    ],
    [
      'getUnit',
      resId => imageSource.getUnit({ version: V1, skinId: 1, unitTypeId: 0, isDark: false, animationType: unitsConstants.AnimationTypeId.Stand, tickCount: 0, resolutionId: resId }),
      res => `unit_${res}_ver01_type00_state00_act00_skin01_frame00`,
    ],
    [
      'getUnitFlash',
      resId => imageSource.getUnitFlash({ version: V1, skinId: 1, unitType: 0, resolutionId: resId }),
      res => `unit_${res}_ver01_type00_state99_act00_skin01_frame00`,
    ],
    [
      'getUnitHp',
      resId => imageSource.getUnitHp({ version: V1, hp: 5, isDark: false, isYellow: false, resolutionId: resId }),
      res => `unitHp_${res}_ver01_type05_state00`,
    ],
    [
      'getUnitCornerStateIcon',
      resId => imageSource.getUnitCornerStateIcon({ version: V1, iconTypeId: unitsConstants.CornerStateIconTypeId.LowFuel, isDark: false, skinId: 1, resolutionId: resId }),
      res => `unitState_${res}_ver01_type01_state00_skin01`,
    ],
    [
      'getUnitPromotion',
      resId => imageSource.getUnitPromotion({ version: V1, promotion: 2, isDark: false, skinId: 1, resolutionId: resId }),
      res => `unitPromotion_${res}_ver01_type02_state00_skin01`,
    ],
    [
      'getUnitBuff',
      resId => imageSource.getUnitBuff({ version: V1, buffTypeId: unitBuffsConstants.BuffTypeId.Fire, isDark: false, resolutionId: resId }),
      res => `unitBuff_${res}_ver01_type01_state00`,
    ],
  ]

  for (const [name, fn, expected] of cases) {
    assert.equal(fn(Dor), expected('res01'), `${name} Dor`)
    assert.equal(fn(Trilogy), expected('res02'), `${name} Trilogy`)
  }

  // Fallback to window.GAME_VERSION when resolutionId is omitted
  const modDor = await loadModulesForTest('Dor')
  assert.equal(
    modDor.imageSource.getTileBase({ version: V1, themeType: 0, skinId: 0, baseType: 1, isDark: false, shapeId: 0, tickCount: 0 }),
    'tileBase_res01_ver01_theme00_type01_state00_shape00_skin00_frame00',
  )
  assert.equal(
    modDor.imageSource.getUnit({ version: V1, skinId: 1, unitTypeId: 0, isDark: false, animationType: 0, tickCount: 0 }),
    'unit_res01_ver01_type00_state00_act00_skin01_frame00',
  )

  const modTrilogy = await loadModulesForTest('Trilogy')
  assert.equal(
    modTrilogy.imageSource.getTileBase({ version: V1, themeType: 0, skinId: 0, baseType: 1, isDark: false, shapeId: 0, tickCount: 0 }),
    'tileBase_res02_ver01_theme00_type01_state00_shape00_skin00_frame00',
  )
  assert.equal(
    modTrilogy.imageSource.getUnit({ version: V1, skinId: 1, unitTypeId: 0, isDark: false, animationType: 0, tickCount: 0 }),
    'unit_res02_ver01_type00_state00_act00_skin01_frame00',
  )
})

test('VisualAssets_TileIconLayers builds exact 5-layer geometry, respects object visibility boundary, cycles buffs, and supports custom resolvers', async () => {
  const { tileLayers, graphicsConstants, tileBuffsConstants, window: win } = await loadModulesForTest('Dor')
  const { Dor, Trilogy } = graphicsConstants.TextureResolutionId
  const { V1 } = graphicsConstants.TextureVersionId
  const { NoProduction, NoIncome, Custom } = tileBuffsConstants.BuffTypeId

  // pickCycleSpriteKey handles empty, wrap-around, and negative ticks
  assert.equal(tileLayers.pickCycleSpriteKey([], 0), null)
  assert.equal(tileLayers.pickCycleSpriteKey(['a', 'b', 'c'], 0), 'a')
  assert.equal(tileLayers.pickCycleSpriteKey(['a', 'b', 'c'], 4), 'b')
  assert.equal(tileLayers.pickCycleSpriteKey(['a', 'b', 'c'], -1), 'c')
  assert.equal(tileLayers.pickCycleSpriteKey(['a', 'b', 'c'], -4), 'c')
  assert.equal(tileLayers.pickCycleSpriteKey(['a', 'b', 'c'], 2.9), 'c')

  // Full 5-layer composite in Dor (24x24) and Trilogy (48x48)
  const fullTile = makeTileViewData({
    baseTypeId: 3, // Sea
    baseShapeId: 1,
    decorationTypeId: 1, // Shore
    decorationShapeId: 1,
    objectTypeId: 15, // HQ
    objectShapeId: 0,
    themeTypeId: 0,
    skinId: 2,
    hasFog: false,
    isHighlighted: true,
    buffTypeIdList: [NoProduction, NoIncome, Custom],
  })

  for (const [resId, resText, size] of [[Dor, 'res01', 24], [Trilogy, 'res02', 48]]) {
    const comp = tileLayers.buildTileIconComposite(fullTile, {
      resolutionId: resId,
      version: V1,
      tileAnimationTick: 0,
      stateIndicatorTick: 4, // 4 % 3 === 1 -> NoIncome
    })

    assert.equal(comp.gridWidth, size)
    assert.equal(comp.gridHeight, size)
    assert.equal(comp.overflowTop, size)
    assertDeepPlain(comp.layers.map(l => l.kind), ['base', 'decoration', 'object', 'buff', 'highlight'])
    assertDeepPlain(comp.buffSpriteKeys, [
      `tileBuff_${resText}_ver01_type0001_state00`,
      `tileBuff_${resText}_ver01_type0002_state00`,
      `tileBuff_${resText}_ver01_type0009_state00`,
    ])

    const [base, dec, obj, buff, hl] = comp.layers
    assertDeepPlain(base, {
      kind: 'base',
      spriteKey: `tileBase_${resText}_ver01_theme00_type03_state00_shape01_skin00_frame00`,
      x: 0, y: 0, anchorOffsetX: 0, anchorOffsetY: 0, scaleX: 1, alpha: 1,
    })
    assertDeepPlain(dec, {
      kind: 'decoration',
      spriteKey: `tileDecoration_${resText}_ver01_theme00_type01_state00_shape01_skin00_frame00`,
      x: 0, y: 0, anchorOffsetX: 0, anchorOffsetY: 0, scaleX: 1, alpha: 1,
    })
    assertDeepPlain(obj, {
      kind: 'object',
      spriteKey: `tileObject_${resText}_ver01_theme00_type15_state00_shape00_skin02_frame00`,
      x: 0, y: 0, anchorOffsetX: 0, anchorOffsetY: size, scaleX: 1, alpha: 1,
    })
    assertDeepPlain(buff, {
      kind: 'buff',
      spriteKey: `tileBuff_${resText}_ver01_type0002_state00`,
      x: 0, y: 0, anchorOffsetX: 0, anchorOffsetY: 0, scaleX: 1, alpha: 1,
    })
    assertDeepPlain(hl, {
      kind: 'highlight',
      spriteKey: 'uncompressedColorWhite0000',
      x: 0, y: 0, anchorOffsetX: 0, anchorOffsetY: 0, scaleX: 1, alpha: 0.6,
      width: size, height: size,
    })
  }

  // Critical object visibility boundary: (0, 0) hidden, (0, 1) visible!
  const ctxDor = { resolutionId: Dor, version: V1, tileAnimationTick: 0, stateIndicatorTick: 0 }
  const objHidden = tileLayers.buildTileIconComposite(
    makeTileViewData({ objectTypeId: 0, objectShapeId: 0 }),
    ctxDor,
  )
  assert.equal(objHidden.overflowTop, 0)
  assertDeepPlain(objHidden.layers.map(l => l.kind), ['base'])

  const objRubble = tileLayers.buildTileIconComposite(
    makeTileViewData({ objectTypeId: 0, objectShapeId: 1 }),
    ctxDor,
  )
  assert.equal(objRubble.overflowTop, 24)
  assertDeepPlain(objRubble.layers.map(l => l.kind), ['base', 'object'])
  assert.equal(objRubble.layers[1].spriteKey, 'tileObject_res01_ver01_theme00_type00_state00_shape01_skin00_frame00')

  // Negative/zero guards for base, decoration, and object
  const emptyTile = tileLayers.buildTileIconComposite(
    makeTileViewData({
      baseTypeId: 0, baseShapeId: 0,
      decorationTypeId: 0, decorationShapeId: 0,
      objectTypeId: -1, objectShapeId: 2,
    }),
    ctxDor,
  )
  assert.equal(emptyTile.overflowTop, 0)
  assertDeepPlain(emptyTile.layers, [])

  const negShapesTile = tileLayers.buildTileIconComposite(
    makeTileViewData({
      baseTypeId: 1, baseShapeId: -1,
      decorationTypeId: 1, decorationShapeId: -1,
      objectTypeId: 15, objectShapeId: -1,
    }),
    ctxDor,
  )
  assertDeepPlain(negShapesTile.layers, [])

  // Custom TileSpriteKeyResolvers receive exact arguments
  const calls = {}
  const resolved = tileLayers.buildTileIconComposite(fullTile, ctxDor, {
    resolveBase: args => { calls.base = args; return 'custom_base' },
    resolveDecoration: args => { calls.dec = args; return 'custom_dec' },
    resolveObject: args => { calls.obj = args; return 'custom_obj' },
    resolveBuff: args => { calls.buffs = [...(calls.buffs ?? []), args]; return `custom_buff_${args.buffType}` },
  })
  assertDeepPlain(calls.base, { version: V1, themeType: 0, skinId: 0, shapeId: 1, baseType: 3, isDark: false, tickCount: 0 })
  assertDeepPlain(calls.dec, { version: V1, themeType: 0, skinId: 0, tileDecorationType: 1, shapeId: 1, isDark: false, tickCount: 0 })
  assertDeepPlain(calls.obj, { version: V1, themeType: 0, skinId: 2, shapeId: 0, objectType: 15, isDark: false, tickCount: 0 })
  assert.equal(calls.buffs.length, 3)
  assertDeepPlain(resolved.layers.map(l => l.spriteKey), ['custom_base', 'custom_dec', 'custom_obj', 'custom_buff_1', 'uncompressedColorWhite0000'])

  // buildTileIconCompositeWithCurrentSettings picks up GAME_VERSION and overrides
  win.GAME_VERSION = 'Trilogy'
  const fromCurrent = tileLayers.buildTileIconCompositeWithCurrentSettings(makeTileViewData({ baseTypeId: 1, baseShapeId: 0 }))
  assert.equal(fromCurrent.gridWidth, 48)
  assert.equal(fromCurrent.layers[0].spriteKey, 'tileBase_res02_ver01_theme00_type01_state00_shape00_skin00_frame00')

  const overridden = tileLayers.buildTileIconCompositeWithCurrentSettings(
    makeTileViewData({ baseTypeId: 1, baseShapeId: 0 }),
    { resolutionId: Dor, version: graphicsConstants.TextureVersionId.V0 },
  )
  assert.equal(overridden.gridWidth, 24)
  assert.equal(overridden.layers[0].spriteKey, 'tileBase_res01_ver00_theme00_type01_state00_shape00_skin00_frame00')
})

test('VisualAssets_UnitIconLayers builds exact 4-layer geometry, flip rules, flash matrix, HP threshold, and 10-category corner icon order', async () => {
  const {
    unitLayers,
    graphicsConstants,
    unitsConstants,
    coSkillsConstants,
    unitBuffsConstants,
    window: win,
  } = await loadModulesForTest('Dor')
  const { Dor, Trilogy } = graphicsConstants.TextureResolutionId
  const { V1 } = graphicsConstants.TextureVersionId
  const { Stand, MoveHorizontal } = unitsConstants.AnimationTypeId
  const { Passive, Power, SuperPower } = coSkillsConstants.SkillTypeId
  const { Fire, Disease, Custom } = unitBuffsConstants.BuffTypeId

  // Default flip rule
  assert.equal(unitLayers.getUnitDefaultFlippedX(0), true)
  assert.equal(unitLayers.getUnitDefaultFlippedX(2), true)
  assert.equal(unitLayers.getUnitDefaultFlippedX(1), false)
  assert.equal(unitLayers.getUnitDefaultFlippedX(3), false)

  // All 10 corner icon categories active simultaneously (isCoOnboard suppresses promotion)
  const allFlagsUnit = makeUnitViewData({
    unitTypeId: 0,
    playerIndex: 2, // even -> default flippedX = true
    skinId: 1,
    normalizedHp: 7,
    animationTypeId: Stand,
    isDark: false,
    isActiveCoSkillReady: true,
    coSkillTypeIdInUse: Power,
    isCoOnboard: true,
    promotion: 3,
    isFuelInShort: true,
    isAmmoInShort: true,
    isDived: true,
    isCapturingTile: true,
    isBuildingTile: true,
    hasLoadedUnits: true,
    isMaterialInShort: true,
    buffTypeIdList: [Fire, Disease, Custom],
  })

  const expectedCornerSuffixesPowerOnboard = [
    'unitState_RES_ver01_type11_state00_skin01', // 1. ActivatingCoPower
    'unitState_RES_ver01_type10_state00_skin01', // 2. CoOnboard (promotion suppressed!)
    'unitState_RES_ver01_type01_state00_skin01', // 3. LowFuel
    'unitState_RES_ver01_type02_state00_skin01', // 4. LowPrimaryAmmo
    'unitState_RES_ver01_type05_state00_skin01', // 5. Diving
    'unitState_RES_ver01_type04_state00_skin01', // 6. CapturingTile
    'unitState_RES_ver01_type08_state00_skin01', // 7. BuildingTile
    'unitState_RES_ver01_type03_state00_skin01', // 8. LoadingUnits
    'unitState_RES_ver01_type13_state00_skin01', // 9. LowBuildMaterial
    'unitBuff_RES_ver01_type01_state00',         // 10a. Fire
    'unitBuff_RES_ver01_type08_state00',         // 10b. Disease
    'unitBuff_RES_ver01_type09_state00',         // 10c. Custom
  ]

  for (const [resId, resText, gridSize, stateW, stateH] of [
    [Dor, 'res01', 24, 10, 12],
    [Trilogy, 'res02', 48, 24, 24],
  ]) {
    const comp = unitLayers.buildUnitIconComposite(allFlagsUnit, {
      resolutionId: resId,
      version: V1,
      unitAnimationTick: 0,
      stateIndicatorTick: 2, // LowFuel
      showFlash: true,
    })

    assert.equal(comp.gridWidth, gridSize)
    assert.equal(comp.gridHeight, gridSize)
    assertDeepPlain(comp.layers.map(l => l.kind), ['unit', 'flash', 'cornerIcon', 'hp'])
    assertDeepPlain(
      comp.cornerIconSpriteKeys,
      expectedCornerSuffixesPowerOnboard.map(s => s.replace('RES', resText)),
    )

    const [unitLayer, flashLayer, cornerLayer, hpLayer] = comp.layers
    assertDeepPlain(unitLayer, {
      kind: 'unit',
      spriteKey: `unit_${resText}_ver01_type00_state00_act00_skin01_frame00`,
      x: gridSize * 2 / 4,
      y: 0,
      anchorOffsetX: gridSize * 3 / 4,
      anchorOffsetY: gridSize / 2,
      scaleX: -1,
      alpha: 1,
    })
    assertDeepPlain(flashLayer, {
      kind: 'flash',
      spriteKey: `unit_${resText}_ver01_type00_state99_act00_skin01_frame00`,
      x: gridSize * 2 / 4,
      y: 0,
      anchorOffsetX: gridSize * 3 / 4,
      anchorOffsetY: gridSize / 2,
      scaleX: -1,
      alpha: 0.3,
    })
    assertDeepPlain(cornerLayer, {
      kind: 'cornerIcon',
      spriteKey: `unitState_${resText}_ver01_type01_state00_skin01`,
      x: 0,
      y: gridSize - stateH,
      anchorOffsetX: 0,
      anchorOffsetY: 0,
      scaleX: 1,
      alpha: 1,
    })
    assertDeepPlain(hpLayer, {
      kind: 'hp',
      spriteKey: `unitHp_${resText}_ver01_type07_state00`,
      x: gridSize - stateW - 1,
      y: gridSize - stateH,
      anchorOffsetX: 0,
      anchorOffsetY: 0,
      scaleX: 1,
      alpha: 1,
    })
  }

  // SuperPower + promotion shown when isCoOnboard is false + explicit isFlippedX override
  const promoUnit = makeUnitViewData({
    playerIndex: 2, // default would flip
    coSkillTypeIdInUse: SuperPower,
    isCoOnboard: false,
    promotion: 3,
    isActiveCoSkillReady: true,
    normalizedHp: 10, // HP hidden
  })
  const promoComp = unitLayers.buildUnitIconComposite(promoUnit, {
    resolutionId: Dor,
    version: V1,
    unitAnimationTick: 0,
    stateIndicatorTick: 1,
    showFlash: true,
    isFlippedX: false,
  })
  assertDeepPlain(promoComp.cornerIconSpriteKeys, [
    'unitState_res01_ver01_type12_state00_skin01',     // ActivatingCoSuperPower
    'unitPromotion_res01_ver01_type03_state00_skin01', // promotion 3
  ])
  assertDeepPlain(promoComp.layers.map(l => l.kind), ['unit', 'flash', 'cornerIcon'])
  assert.equal(promoComp.layers[0].scaleX, 1)
  assert.equal(promoComp.layers[1].scaleX, 1)
  assert.equal(promoComp.layers[2].spriteKey, 'unitPromotion_res01_ver01_type03_state00_skin01')

  // Flash visibility matrix
  const baseCtx = { resolutionId: Dor, version: V1, unitAnimationTick: 0, stateIndicatorTick: 0, showFlash: true }
  assert.equal(unitLayers.resolveUnitFlashSpriteKey(makeUnitViewData({ animationTypeId: Stand, isActiveCoSkillReady: true }), baseCtx), 'unit_res01_ver01_type00_state99_act00_skin01_frame00')
  assert.equal(unitLayers.resolveUnitFlashSpriteKey(makeUnitViewData({ animationTypeId: MoveHorizontal, isActiveCoSkillReady: true }), baseCtx), null)
  assert.equal(unitLayers.resolveUnitFlashSpriteKey(makeUnitViewData({ animationTypeId: Stand, isActiveCoSkillReady: false }), baseCtx), null)
  assert.equal(unitLayers.resolveUnitFlashSpriteKey(makeUnitViewData({ animationTypeId: Stand, isActiveCoSkillReady: true }), { ...baseCtx, showFlash: false }), null)

  // HP threshold 1..9 visible, >= 10 hidden
  assert.equal(unitLayers.resolveUnitHpSpriteKey(makeUnitViewData({ normalizedHp: 10 }), baseCtx), null)
  assert.equal(unitLayers.resolveUnitHpSpriteKey(makeUnitViewData({ normalizedHp: 12 }), baseCtx), null)
  for (let hp = 1; hp <= 9; ++hp) {
    assert.equal(unitLayers.resolveUnitHpSpriteKey(makeUnitViewData({ normalizedHp: hp }), baseCtx), `unitHp_res01_ver01_type0${hp}_state00`)
  }

  // Custom UnitSpriteKeyResolvers (resolveUnit receives unitType, not unitTypeId)
  const calls = {}
  const customComp = unitLayers.buildUnitIconComposite(
    makeUnitViewData({ unitTypeId: 4, skinId: 3, isDark: true, isActiveCoSkillReady: true, coSkillTypeIdInUse: Passive }),
    baseCtx,
    {
      resolveUnit: args => { calls.unit = args; return 'custom_unit' },
      resolveFlash: args => { calls.flash = args; return 'custom_flash' },
    },
  )
  assertDeepPlain(calls.unit, { version: V1, skinId: 3, unitType: 4, isDark: true, animationType: Stand, tickCount: 0 })
  assertDeepPlain(calls.flash, { version: V1, skinId: 3, unitType: 4 })
  assertDeepPlain(customComp.layers.map(l => l.spriteKey), ['custom_unit', 'custom_flash'])

  // buildUnitIconCompositeWithCurrentSettings picks up GAME_VERSION and overrides
  win.GAME_VERSION = 'Trilogy'
  const fromCurrent = unitLayers.buildUnitIconCompositeWithCurrentSettings(makeUnitViewData({ unitTypeId: 1 }))
  assert.equal(fromCurrent.gridWidth, 48)
  assert.equal(fromCurrent.layers[0].spriteKey, 'unit_res02_ver01_type01_state00_act00_skin01_frame00')
})

test('IconLayerResolver batches sheet loads and EVERY generated tile/unit key resolves via slim default.res.json and sheet JSONs (with distinct res02_ver00 sheets)', async () => {
  const {
    manifest,
    tileLayers,
    unitLayers,
    layerResolver,
    graphicsConstants,
    coSkillsConstants,
    tileBuffsConstants,
    unitBuffsConstants,
  } = await loadModulesForTest('Dor')
  const { transport, fetchCounts } = createFsTransport()
  manifest.setAssetTransport(transport)

  // Empty array returns [] without initializing manifest
  assertDeepPlain(await layerResolver.resolveSpriteLayersAsync([]), [])
  assert.equal(manifest.isInitialized(), false)
  assert.equal(fetchCounts.size, 0)

  // Verify pre-preload returns null sprites
  const sampleTile = tileLayers.buildTileIconComposite(
    makeTileViewData({
      baseTypeId: 3, baseShapeId: 1,
      decorationTypeId: 1, decorationShapeId: 1,
      objectTypeId: 0, objectShapeId: 1, // rubble boundary case
      isHighlighted: true,
      buffTypeIdList: [tileBuffsConstants.BuffTypeId.NoProduction],
    }),
    { resolutionId: graphicsConstants.TextureResolutionId.Trilogy, version: graphicsConstants.TextureVersionId.V0, tileAnimationTick: 0, stateIndicatorTick: 0 },
  )
  const unloaded = layerResolver.getLoadedSpriteLayers(sampleTile.layers)
  assert.ok(unloaded.every(entry => entry.sprite === null))

  // Resolve real res02_ver00 tile layers (tileObject_res02_ver00_json and tileDecoration_res02_ver00_json are distinct sheets via board rules)
  const resolvedTile = await layerResolver.resolveSpriteLayersAsync(sampleTile.layers)
  assert.equal(resolvedTile.length, 5)
  for (const entry of resolvedTile) {
    assert.ok(entry.sprite, `Missing sprite for res02_ver00 key: ${entry.layer.spriteKey}`)
    assert.equal(entry.sprite.kind, 'sheetFrame')
    assert.ok(entry.sprite.imageUrl.length > 0)
    assert.ok(Number.isFinite(entry.sprite.x) && Number.isFinite(entry.sprite.y))
    assert.ok(Number.isFinite(entry.sprite.w) && Number.isFinite(entry.sprite.h))
    assert.ok(Number.isFinite(entry.sprite.offX) && Number.isFinite(entry.sprite.offY))
    assert.ok(Number.isFinite(entry.sprite.sourceW) && Number.isFinite(entry.sprite.sourceH))
  }
  // Confirm BOTH tileObject_res02_ver00.json AND tileDecoration_res02_ver00.json were fetched once each
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/tileObject/tileObject_res02_ver00.json'), 1)
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/tileDecoration/tileDecoration_res02_ver00.json'), 1)
  const expectedRes02Ver00Sheets = {
    base: 'tileBase_res02_ver00_json',
    decoration: 'tileDecoration_res02_ver00_json',
    object: 'tileObject_res02_ver00_json',
    buff: 'tileObject_res02_ver00_json',
    highlight: 'uncompressed_json',
  }
  for (const entry of resolvedTile) {
    assert.equal(entry.sprite.sheetName, expectedRes02Ver00Sheets[entry.layer.kind], `Unexpected sheetName for layer ${entry.layer.kind}`)
  }

  // Unknown key degrades to sprite: null without throwing
  const withUnknown = await layerResolver.resolveSpriteLayersAsync([{ spriteKey: 'definitely_nonexistent_key_xyz' }])
  assert.equal(withUnknown.length, 1)
  assert.equal(withUnknown[0].sprite, null)

  // Exhaustive matrix across Dor/Trilogy x V0/V1 for representative tile & unit keys
  const allRefs = []
  for (const resId of [graphicsConstants.TextureResolutionId.Dor, graphicsConstants.TextureResolutionId.Trilogy]) {
    for (const ver of [graphicsConstants.TextureVersionId.V0, graphicsConstants.TextureVersionId.V1]) {
      const tileCtx = { resolutionId: resId, version: ver, tileAnimationTick: 0, stateIndicatorTick: 0 }
      const tComp1 = tileLayers.buildTileIconComposite(
        makeTileViewData({
          baseTypeId: 3, baseShapeId: 1,
          decorationTypeId: 1, decorationShapeId: 1,
          objectTypeId: 15, objectShapeId: 0,
          skinId: 1,
          isHighlighted: true,
          buffTypeIdList: [
            tileBuffsConstants.BuffTypeId.NoProduction,
            tileBuffsConstants.BuffTypeId.NoIncome,
            tileBuffsConstants.BuffTypeId.Custom,
          ],
        }),
        tileCtx,
      )
      for (const layer of tComp1.layers) allRefs.push(layer)
      for (const key of tComp1.buffSpriteKeys) allRefs.push({ spriteKey: key })

      const tCompRubble = tileLayers.buildTileIconComposite(
        makeTileViewData({ baseTypeId: 1, baseShapeId: 0, objectTypeId: 0, objectShapeId: 1 }),
        tileCtx,
      )
      for (const layer of tCompRubble.layers) allRefs.push(layer)

      const unitCtx = { resolutionId: resId, version: ver, unitAnimationTick: 0, stateIndicatorTick: 0, showFlash: true }
      const uCompAll = unitLayers.buildUnitIconComposite(
        makeUnitViewData({
          unitTypeId: 0,
          skinId: 1,
          normalizedHp: 5,
          isActiveCoSkillReady: true,
          coSkillTypeIdInUse: coSkillsConstants.SkillTypeId.Power,
          isCoOnboard: true,
          isFuelInShort: true,
          isAmmoInShort: true,
          isDived: true,
          isCapturingTile: true,
          isBuildingTile: true,
          hasLoadedUnits: true,
          isMaterialInShort: true,
          buffTypeIdList: [
            unitBuffsConstants.BuffTypeId.Fire,
            unitBuffsConstants.BuffTypeId.Disease,
            unitBuffsConstants.BuffTypeId.Custom,
          ],
        }),
        unitCtx,
      )
      for (const layer of uCompAll.layers) allRefs.push(layer)
      for (const key of uCompAll.cornerIconSpriteKeys) allRefs.push({ spriteKey: key })

      const uCompSuperPromo = unitLayers.buildUnitIconComposite(
        makeUnitViewData({
          unitTypeId: 1,
          skinId: 2,
          isDark: true,
          normalizedHp: 1,
          coSkillTypeIdInUse: coSkillsConstants.SkillTypeId.SuperPower,
          isCoOnboard: false,
          promotion: 3,
        }),
        unitCtx,
      )
      for (const layer of uCompSuperPromo.layers) allRefs.push(layer)
      for (const key of uCompSuperPromo.cornerIconSpriteKeys) allRefs.push({ spriteKey: key })

      // HP 1..9
      for (let hp = 1; hp <= 9; ++hp) {
        const hpKey = unitLayers.resolveUnitHpSpriteKey(makeUnitViewData({ normalizedHp: hp }), unitCtx)
        allRefs.push({ spriteKey: hpKey })
      }
    }
  }

  const resolvedAll = await layerResolver.resolveSpriteLayersAsync(allRefs)
  const missingKeys = resolvedAll.filter(r => r.sprite == null).map(r => r.layer.spriteKey)
  assertDeepPlain(missingKeys, [], `Generated sprite keys missing from real sheets:\n${[...new Set(missingKeys)].join('\n')}`)

  manifest.resetForTest()
})

test('TileIconLayers, UnitIconLayers, IconLayerResolver, and ImageSource contain zero Egret_* or forbidden UI/host identifiers', () => {
  const files = [
    path.join(srcDir, 'visualAssets', 'TileIconLayers.ts'),
    path.join(srcDir, 'visualAssets', 'UnitIconLayers.ts'),
    path.join(srcDir, 'visualAssets', 'IconLayerResolver.ts'),
    path.join(srcDir, 'helpers', 'ImageSource.ts'),
  ]
  const violations = []

  for (const filePath of files) {
    const sourceText = readFileSync(filePath, 'utf8')
    const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.ES2023, true, ts.ScriptKind.TS)
    const rel = path.relative(root, filePath)

    function scan(node) {
      if (ts.isIdentifier(node) && isForbiddenUiOrHostIdentifier(node.text)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`${rel}:${line + 1} -> ${node.text}`)
      }
      ts.forEachChild(node, scan)
    }

    scan(sourceFile)
  }

  assert.deepEqual(violations, [])
})
