import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'
import { loadBoardInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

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

async function createViewHarness(gameVersion) {
  const intervalHandlers = new Map()
  let nextIntervalId = 1

  const fakeSetInterval = (fn, ms) => {
    const id = nextIntervalId++
    intervalHandlers.set(id, { fn, ms })
    return id
  }
  const fakeClearInterval = id => {
    intervalHandlers.delete(id)
  }

  const win = { URL, Number, CLIENT_VERSION: 'DEVELOP', GAME_VERSION: gameVersion, console }
  const load = await loadBoardInternalModules({
    window: win,
    setInterval: fakeSetInterval,
    clearInterval: fakeClearInterval,
  })
  const internal = await load(path.join(srcDir, 'internalBoard.ts'))

  // Patch mutable UiImage prototype to avoid Egret_Res fetches during view construction/refresh.
  const uiImageProto = internal.Ui_Components_UiImage.UiImage.prototype
  uiImageProto.loadSource = function (textureSourceName) {
    this._source = textureSourceName
    return Promise.resolve()
  }

  let pumpFrame = null
  let nowMs = 0
  const frameScheduler = internal.Helpers_FrameScheduler
  frameScheduler.setClockAdapterForTest({
    now: () => nowMs,
    scheduleFrame: onFrame => {
      pumpFrame = onFrame
      return () => {
        pumpFrame = null
      }
    },
  })

  const commonModel = internal.Common_Model_CommonModel
  commonModel.init()

  const stepInterval = ms => {
    let called = 0
    for (const entry of intervalHandlers.values()) {
      if (entry.ms === ms) {
        entry.fn()
        called++
      }
    }
    assert.ok(called > 0, `Expected at least one interval callback for ${ms}ms`)
  }

  const cleanup = () => {
    commonModel.stopTileAnimationTick()
    commonModel.stopUnitAnimationTick()
    frameScheduler.setClockAdapterForTest(null)
    intervalHandlers.clear()
  }

  return {
    internal,
    commonModel,
    TileView: internal.Tiles_TileView.TileView,
    UnitView: internal.Units_UnitView.UnitView,
    tileLayers: internal.VisualAssets_TileIconLayers,
    unitLayers: internal.VisualAssets_UnitIconLayers,
    graphicsConstants: internal.Graphics_Constants,
    unitsConstants: internal.Units_Constants,
    coSkillsConstants: internal.CoSkills_Constants,
    tileBuffsConstants: internal.TileBuffs_Constants,
    unitBuffsConstants: internal.UnitBuffs_Constants,
    stepTileTick: () => stepInterval(200),
    stepStateIndicatorTick: () => stepInterval(720),
    pumpFrame: timestampMs => {
      assert.equal(typeof pumpFrame, 'function', 'Expected test clock frame callback to be active')
      nowMs = timestampMs
      const cb = pumpFrame
      pumpFrame = null
      cb(timestampMs)
    },
    cleanup,
  }
}

function assertTileViewMatchesComposite(tileView, composite, messagePrefix) {
  const layerByKind = new Map(composite.layers.map(layer => [layer.kind, layer]))
  const expectedOffsetX = composite.gridWidth * tileView.getViewData().gridX
  const expectedOffsetY = composite.gridHeight * tileView.getViewData().gridY

  const pairs = [
    ['base', tileView.getImgBase()],
    ['decoration', tileView.getImgDecoration()],
    ['object', tileView.getImgObject()],
    ['buff', tileView.getImgBuff()],
    ['highlight', tileView.getImgHighlight()],
  ]

  for (const [kind, img] of pairs) {
    const layer = layerByKind.get(kind)
    assert.equal(img.getX(), expectedOffsetX, `${messagePrefix} ${kind}.x`)
    assert.equal(img.getY(), expectedOffsetY, `${messagePrefix} ${kind}.y`)

    if (!layer) {
      assert.equal(img.getIsVisible(), false, `${messagePrefix} ${kind}.visible`)
      continue
    }

    assert.equal(img.getIsVisible(), true, `${messagePrefix} ${kind}.visible`)
    assert.equal(img.getSource(), layer.spriteKey, `${messagePrefix} ${kind}.source`)
    assert.equal(img.getAnchorOffsetX(), layer.anchorOffsetX, `${messagePrefix} ${kind}.anchorOffsetX`)
    assert.equal(img.getAnchorOffsetY(), layer.anchorOffsetY, `${messagePrefix} ${kind}.anchorOffsetY`)
    assert.equal(img.getScaleX(), layer.scaleX, `${messagePrefix} ${kind}.scaleX`)
    assert.equal(img.getAlpha(), layer.alpha, `${messagePrefix} ${kind}.alpha`)

    if (kind === 'highlight') {
      assert.equal(img.getUnscaledManualWidth(), layer.width, `${messagePrefix} highlight.width`)
      assert.equal(img.getUnscaledManualHeight(), layer.height, `${messagePrefix} highlight.height`)
    }
  }
}

function assertUnitViewMatchesComposite(unitView, composite, messagePrefix) {
  const [imgUnit, imgFlash, imgCornerIcon, imgHp] = unitView.getUiChildren()
  const layerByKind = new Map(composite.layers.map(layer => [layer.kind, layer]))

  assert.equal(unitView.getX(), composite.gridWidth * unitView.getViewData().gridX, `${messagePrefix} container.x`)
  assert.equal(unitView.getY(), composite.gridHeight * unitView.getViewData().gridY, `${messagePrefix} container.y`)

  // unit & flash
  for (const [kind, img] of [['unit', imgUnit], ['flash', imgFlash]]) {
    const layer = layerByKind.get(kind)
    if (!layer) {
      assert.equal(img.getIsVisible(), false, `${messagePrefix} ${kind}.visible`)
      continue
    }
    assert.equal(img.getIsVisible(), true, `${messagePrefix} ${kind}.visible`)
    assert.equal(img.getSource(), layer.spriteKey, `${messagePrefix} ${kind}.source`)
    assert.equal(img.getX(), layer.x, `${messagePrefix} ${kind}.x`)
    assert.equal(img.getY(), layer.y, `${messagePrefix} ${kind}.y`)
    assert.equal(img.getAnchorOffsetX(), layer.anchorOffsetX, `${messagePrefix} ${kind}.anchorOffsetX`)
    assert.equal(img.getAnchorOffsetY(), layer.anchorOffsetY, `${messagePrefix} ${kind}.anchorOffsetY`)
    assert.equal(img.getScaleX(), layer.scaleX, `${messagePrefix} ${kind}.scaleX`)
    assert.equal(img.getAlpha(), layer.alpha, `${messagePrefix} ${kind}.alpha`)
  }

  // cornerIcon clears source to '' when empty instead of hiding
  const cornerLayer = layerByKind.get('cornerIcon')
  if (!cornerLayer) {
    assert.equal(imgCornerIcon.getSource() ?? '', '', `${messagePrefix} cornerIcon.source (empty)`)
  } else {
    assert.equal(imgCornerIcon.getSource(), cornerLayer.spriteKey, `${messagePrefix} cornerIcon.source`)
    assert.equal(imgCornerIcon.getX(), cornerLayer.x, `${messagePrefix} cornerIcon.x`)
    assert.equal(imgCornerIcon.getY(), cornerLayer.y, `${messagePrefix} cornerIcon.y`)
    assert.equal(imgCornerIcon.getAnchorOffsetX(), cornerLayer.anchorOffsetX, `${messagePrefix} cornerIcon.anchorOffsetX`)
    assert.equal(imgCornerIcon.getAnchorOffsetY(), cornerLayer.anchorOffsetY, `${messagePrefix} cornerIcon.anchorOffsetY`)
    assert.equal(imgCornerIcon.getScaleX(), cornerLayer.scaleX, `${messagePrefix} cornerIcon.scaleX`)
    assert.equal(imgCornerIcon.getAlpha(), cornerLayer.alpha, `${messagePrefix} cornerIcon.alpha`)
  }

  // hp
  const hpLayer = layerByKind.get('hp')
  if (!hpLayer) {
    assert.equal(imgHp.getIsVisible(), false, `${messagePrefix} hp.visible`)
  } else {
    assert.equal(imgHp.getIsVisible(), true, `${messagePrefix} hp.visible`)
    assert.equal(imgHp.getSource(), hpLayer.spriteKey, `${messagePrefix} hp.source`)
    assert.equal(imgHp.getX(), hpLayer.x, `${messagePrefix} hp.x`)
    assert.equal(imgHp.getY(), hpLayer.y, `${messagePrefix} hp.y`)
    assert.equal(imgHp.getAnchorOffsetX(), hpLayer.anchorOffsetX, `${messagePrefix} hp.anchorOffsetX`)
    assert.equal(imgHp.getAnchorOffsetY(), hpLayer.anchorOffsetY, `${messagePrefix} hp.anchorOffsetY`)
    assert.equal(imgHp.getScaleX(), hpLayer.scaleX, `${messagePrefix} hp.scaleX`)
    assert.equal(imgHp.getAlpha(), hpLayer.alpha, `${messagePrefix} hp.alpha`)
  }
}

for (const [gameVersion, expectedGridSize] of [['Dor', 24], ['Trilogy', 48]]) {
  test(`TileView matches VisualAssets_TileIconLayers.buildTileIconCompositeWithCurrentSettings in ${gameVersion}`, async () => {
    const h = await createViewHarness(gameVersion)
    try {
      const { NoProduction, NoIncome, Custom } = h.tileBuffsConstants.BuffTypeId
      const view = new h.TileView()

      // Full 5-layer tile (hasFog false and true)
      for (const hasFog of [false, true]) {
        view.loadViewData({
          baseTypeId: 3, // Sea
          baseShapeId: 1,
          decorationTypeId: 1, // Shore
          decorationShapeId: 1,
          objectTypeId: 15, // HQ
          objectShapeId: 0,
          gridX: 3,
          gridY: 5,
          themeTypeId: 0,
          skinId: 2,
          hasFog,
          isHighlighted: true,
          buffTypeIdList: [NoProduction, NoIncome, Custom],
        }, true)
        view.refreshAllViews()

        const comp = h.tileLayers.buildTileIconCompositeWithCurrentSettings(view.getViewData())
        assert.equal(comp.gridWidth, expectedGridSize)
        assert.equal(comp.gridHeight, expectedGridSize)
        assert.equal(comp.overflowTop, expectedGridSize)
        assertTileViewMatchesComposite(view, comp, `${gameVersion} full hasFog=${hasFog}`)
      }

      // Tile animation tick parity (0..4)
      for (let tick = 0; tick <= 4; ++tick) {
        if (tick > 0) {
          h.stepTileTick()
        }
        view.updateOnNotifyTileAnimationTick()
        const comp = h.tileLayers.buildTileIconCompositeWithCurrentSettings(view.getViewData())
        assertTileViewMatchesComposite(view, comp, `${gameVersion} tileAnimTick=${tick}`)
      }

      // State indicator tick parity across buff cycle (0..5)
      const visitedBuffs = []
      for (let tick = 0; tick <= 5; ++tick) {
        if (tick > 0) {
          h.stepStateIndicatorTick()
        }
        view.updateOnNotifyStateIndicatorTick()
        const comp = h.tileLayers.buildTileIconCompositeWithCurrentSettings(view.getViewData())
        assertTileViewMatchesComposite(view, comp, `${gameVersion} stateTick=${tick}`)
        visitedBuffs.push(view.getImgBuff().getSource())
      }
      const buffComp = h.tileLayers.buildTileIconCompositeWithCurrentSettings(view.getViewData())
      assertDeepPlain(
        visitedBuffs,
        Array.from({ length: 6 }, (_, i) => buffComp.buffSpriteKeys[i % buffComp.buffSpriteKeys.length]),
        `${gameVersion} buff cycle order`,
      )

      // Critical object visibility boundary: (0, 0) hidden, (0, 1) visible
      view.loadViewData({ objectTypeId: 0, objectShapeId: 0, buffTypeIdList: [], isHighlighted: false }, true)
      view.refreshAllViews()
      const hiddenObjComp = h.tileLayers.buildTileIconCompositeWithCurrentSettings(view.getViewData())
      assert.equal(hiddenObjComp.overflowTop, 0)
      assert.equal(view.getImgObject().getIsVisible(), false)
      assertTileViewMatchesComposite(view, hiddenObjComp, `${gameVersion} obj=(0,0)`)

      view.loadViewData({ baseTypeId: 1, baseShapeId: 0, objectTypeId: 0, objectShapeId: 1 }, true)
      view.refreshAllViews()
      const visibleRubbleComp = h.tileLayers.buildTileIconCompositeWithCurrentSettings(view.getViewData())
      assert.equal(visibleRubbleComp.overflowTop, expectedGridSize)
      assert.equal(view.getImgObject().getIsVisible(), true)
      assert.equal(view.getImgObject().getAnchorOffsetY(), expectedGridSize)
      assertTileViewMatchesComposite(view, visibleRubbleComp, `${gameVersion} obj=(0,1)`)

      // Empty/hidden tile
      view.loadViewData({
        baseTypeId: 0,
        baseShapeId: 0,
        decorationTypeId: 0,
        decorationShapeId: 0,
        objectTypeId: -1,
        objectShapeId: -1,
        buffTypeIdList: [],
        isHighlighted: false,
      }, true)
      view.refreshAllViews()
      assertTileViewMatchesComposite(
        view,
        h.tileLayers.buildTileIconCompositeWithCurrentSettings(view.getViewData()),
        `${gameVersion} empty`,
      )
    } finally {
      h.cleanup()
    }
  })

  test(`UnitView matches VisualAssets_UnitIconLayers.buildUnitIconCompositeWithCurrentSettings in ${gameVersion}`, async () => {
    const h = await createViewHarness(gameVersion)
    try {
      const { Stand, MoveHorizontal } = h.unitsConstants.AnimationTypeId
      const { Power, SuperPower } = h.coSkillsConstants.SkillTypeId
      const { Fire, Disease, Custom } = h.unitBuffsConstants.BuffTypeId
      const view = new h.UnitView()

      assert.equal(view.getUiChildren().length, 4, `${gameVersion} UnitView must have 4 child images`)

      // All 10 corner icon categories active simultaneously (Power, isCoOnboard suppresses promotion)
      view.loadViewData({
        unitTypeId: 0,
        gridX: 2,
        gridY: 4,
        playerIndex: 2, // even -> scaleX = -1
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
      }, true)
      view.refreshAllViews()
      h.pumpFrame(0) // flash on (newCount = 0, time = 0)
      view.updateOnNotifyUnitFlashTick()

      const allFlagsComp = h.unitLayers.buildUnitIconCompositeWithCurrentSettings(view.getViewData())
      assert.equal(allFlagsComp.gridWidth, expectedGridSize)
      assert.equal(allFlagsComp.gridHeight, expectedGridSize)
      assert.equal(allFlagsComp.cornerIconSpriteKeys.length, 12)
      assertUnitViewMatchesComposite(view, allFlagsComp, `${gameVersion} allFlags flashOn`)

      // Full corner icon cycle (0..12)
      const visitedCorners = []
      for (let tick = 0; tick <= 12; ++tick) {
        if (tick > 0) {
          h.stepStateIndicatorTick()
        }
        view.updateOnNotifyUnitStateIndicatorTick()
        const comp = h.unitLayers.buildUnitIconCompositeWithCurrentSettings(view.getViewData())
        assertUnitViewMatchesComposite(view, comp, `${gameVersion} cornerTick=${tick}`)
        visitedCorners.push(view.getUiChildren()[2].getSource())
      }
      assertDeepPlain(
        visitedCorners,
        Array.from({ length: 13 }, (_, i) => allFlagsComp.cornerIconSpriteKeys[i % allFlagsComp.cornerIconSpriteKeys.length]),
        `${gameVersion} corner icon cycle order`,
      )

      // Flash tick matrix: on at 0 / 1440, off at 120 / 1550
      for (const [tsMs, expectedVisible] of [[0, true], [120, false], [1440, true], [1550, false]]) {
        h.pumpFrame(tsMs)
        view.updateOnNotifyUnitFlashTick()
        const comp = h.unitLayers.buildUnitIconCompositeWithCurrentSettings(view.getViewData())
        assert.equal(view.getUiChildren()[1].getIsVisible(), expectedVisible, `${gameVersion} flash@${tsMs}ms`)
        assertUnitViewMatchesComposite(view, comp, `${gameVersion} flash@${tsMs}ms`)
      }

      // Unit animation frame stepping (monotonic equivalents of 0, 120, 240, 360, 480)
      for (const tsMs of [2880, 3000, 3120, 3240, 3360]) {
        h.pumpFrame(tsMs)
        view.updateOnNotifyUnitAnimationTick()
        view.updateOnNotifyUnitFlashTick()
        const comp = h.unitLayers.buildUnitIconCompositeWithCurrentSettings(view.getViewData())
        assertUnitViewMatchesComposite(view, comp, `${gameVersion} anim@${tsMs}ms`)
      }

      // Non-Stand animation hides flash even when flash tick is active
      h.pumpFrame(4320)
      view.showAnimation(MoveHorizontal)
      view.updateOnNotifyUnitFlashTick()
      assert.equal(view.getUiChildren()[1].getIsVisible(), false, `${gameVersion} MoveHorizontal hides flash`)
      assertUnitViewMatchesComposite(
        view,
        h.unitLayers.buildUnitIconCompositeWithCurrentSettings(view.getViewData()),
        `${gameVersion} MoveHorizontal`,
      )

      // isActiveCoSkillReady = false hides flash
      view.loadViewData({ animationTypeId: Stand, isActiveCoSkillReady: false }, false)
      view.updateOnNotifyUnitFlashTick()
      assert.equal(view.getUiChildren()[1].getIsVisible(), false, `${gameVersion} not ready hides flash`)

      // SuperPower + promotion visible (isCoOnboard = false) + HP 10 hidden + odd playerIndex (scaleX = 1)
      h.pumpFrame(5760)
      view.loadViewData({
        unitTypeId: 1,
        gridX: 0,
        gridY: 1,
        playerIndex: 1, // odd -> scaleX = 1
        skinId: 2,
        normalizedHp: 10,
        animationTypeId: Stand,
        isDark: true,
        isActiveCoSkillReady: true,
        coSkillTypeIdInUse: SuperPower,
        isCoOnboard: false,
        promotion: 3,
        buffTypeIdList: [],
      }, true)
      view.refreshAllViews()
      view.updateOnNotifyUnitFlashTick()
      const superPromoComp = h.unitLayers.buildUnitIconCompositeWithCurrentSettings(view.getViewData())
      assert.equal(view.getUiChildren()[0].getScaleX(), 1)
      assert.equal(view.getUiChildren()[1].getScaleX(), 1)
      assert.equal(view.getUiChildren()[3].getIsVisible(), false)
      assertUnitViewMatchesComposite(view, superPromoComp, `${gameVersion} superPromo`)

      // Empty corner icons -> source '' and no cornerIcon layer
      view.loadViewData({
        unitTypeId: 0,
        playerIndex: 1,
        skinId: 1,
        normalizedHp: 10,
        buffTypeIdList: [],
      }, true)
      view.refreshAllViews()
      view.updateOnNotifyUnitFlashTick()
      const emptyCornerComp = h.unitLayers.buildUnitIconCompositeWithCurrentSettings(view.getViewData())
      assert.equal(emptyCornerComp.cornerIconSpriteKeys.length, 0)
      assert.equal(view.getUiChildren()[2].getSource(), '')
      assertUnitViewMatchesComposite(view, emptyCornerComp, `${gameVersion} emptyCorner`)
    } finally {
      h.cleanup()
    }
  })
}

test('TileView.ts and UnitView.ts reuse fine-grained visualAssets resolvers without composite allocations on hot paths', () => {
  function collectIdentifiers(relPath) {
    const filePath = path.join(srcDir, relPath)
    const sourceText = readFileSync(filePath, 'utf8')
    const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.ES2023, true, ts.ScriptKind.TS)
    const ids = new Set()
    function scan(node) {
      if (ts.isIdentifier(node)) {
        ids.add(node.text)
      }
      ts.forEachChild(node, scan)
    }
    scan(sourceFile)
    return ids
  }

  const forbiddenComposites = [
    'buildTileIconComposite',
    'buildTileIconCompositeWithCurrentSettings',
    'buildUnitIconComposite',
    'buildUnitIconCompositeWithCurrentSettings',
  ]

  const tileIds = collectIdentifiers(path.join('tiles', 'TileView.ts'))
  for (const name of forbiddenComposites) {
    assert.equal(tileIds.has(name), false, `TileView.ts must not use ${name}`)
  }
  for (const name of [
    'resolveTileBaseSpriteKey',
    'resolveTileDecorationSpriteKey',
    'resolveTileObjectSpriteKey',
    'resolveTileBuffSpriteKeys',
    'pickCycleSpriteKey',
    'getCachedTileBaseImageSource',
    'getCachedTileDecorationImageSource',
    'getCachedTileObjectImageSource',
    'getCachedTileBuffImageSource',
  ]) {
    assert.equal(tileIds.has(name), true, `TileView.ts must reference ${name}`)
  }

  const unitIds = collectIdentifiers(path.join('units', 'UnitView.ts'))
  for (const name of forbiddenComposites) {
    assert.equal(unitIds.has(name), false, `UnitView.ts must not use ${name}`)
  }
  for (const name of [
    'resolveUnitBaseSpriteKey',
    'resolveUnitFlashSpriteKey',
    'resolveUnitHpSpriteKey',
    'resolveUnitCornerIconSpriteKeys',
    'getUnitDefaultFlippedX',
    'pickCycleSpriteKey',
    'getCachedUnitImageSource',
    'getCachedUnitFlashImageSource',
  ]) {
    assert.equal(unitIds.has(name), true, `UnitView.ts must reference ${name}`)
  }
  const legacyCornerMethods = [...unitIds].filter(id => id.startsWith('_getCornerIconSourceFor'))
  assert.deepEqual(legacyCornerMethods, [], `UnitView.ts still has legacy corner helpers: ${legacyCornerMethods.join(', ')}`)
})
