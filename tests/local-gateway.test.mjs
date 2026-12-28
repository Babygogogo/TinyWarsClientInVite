import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

let _cachedCorePromise = null

function loadCore() {
  if (_cachedCorePromise == null) {
    _cachedCorePromise = (async () => {
      const load = await loadInternalModules()
      const internal = await load(path.join(srcDir, 'internal.ts'))
      const { WoContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarOperation', 'WoContainer.ts'))
      const { MovePath } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Structure', 'MovePath.ts'))
      return { internal, WoContainer, MovePath }
    })()
  }
  return _cachedCorePromise
}

function createIsolatedGateway(WoContainer, handleOpImpl) {
  const source = readFileSync(path.join(srcDir, 'singlePlayerWars', 'LocalGateway.ts'), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText
  const ctx = {
    console,
    exports: {},
    require(specifier) {
      if (/\/internal(?:\.ts)?$/.test(specifier)) {
        return {
          WarOperations_AutoWarOpManager: {
            handlePlayerOpAndAutoOps: (war, action) => handleOpImpl(war, action),
          },
        }
      }
      if (/\/WoContainer(?:\.ts)?$/.test(specifier)) {
        return { WoContainer }
      }
      throw new Error(`Unexpected require in LocalGateway.ts: ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

function createFakeWar(operationId) {
  return {
    getExecutedOperationManager: () => ({
      getExecutedOperationsCount: () => operationId,
    }),
  }
}

function assertGridIndexEqual(actual, expected, label) {
  assert.ok(actual != null, `${label}: expected GridIndex`)
  assert.equal(actual.getX(), expected.getX(), `${label}.x`)
  assert.equal(actual.getY(), expected.getY(), `${label}.y`)
}

function assertMovePathNodes(actualPath, expectedNodes, label) {
  assert.ok(actualPath != null, `${label}: expected MovePath`)
  const nodes = Array.from(actualPath.getNodes())
  assert.equal(nodes.length, expectedNodes.length, `${label}.nodes.length`)
  for (let i = 0; i < expectedNodes.length; ++i) {
    assert.equal(nodes[i].getX(), expectedNodes[i].x, `${label}.nodes[${i}].x`)
    assert.equal(nodes[i].getY(), expectedNodes[i].y, `${label}.nodes[${i}].y`)
  }
}

function buildDescriptors({ GridIndex, DropDestination, MovePath, SkillTypeId }) {
  const g1 = new GridIndex(2, 3)
  const g2 = new GridIndex(4, 1)
  const expectedNodes = [{ x: 1, y: 1 }, { x: 2, y: 1 }]
  const movePath = MovePath.fromJson({ nodes: expectedNodes })
  const dropDest = new DropDestination(g2, 55)
  const skillType = SkillTypeId.Power

  return [
    {
      name: 'reqPlayerDeleteUnit',
      getter: 'getWoPlayerDeleteUnit',
      invoke: (gw, war) => gw.reqPlayerDeleteUnit(war, g1),
      verify: wo => {
        assertGridIndexEqual(wo.getGridIndex(), g1, 'reqPlayerDeleteUnit.gridIndex')
      },
    },
    {
      name: 'reqPlayerEndTurn',
      getter: 'getWoPlayerEndTurn',
      invoke: (gw, war) => gw.reqPlayerEndTurn(war),
      verify: () => {},
    },
    {
      name: 'reqPlayerProduceUnit',
      getter: 'getWoPlayerProduceUnit',
      invoke: (gw, war) => gw.reqPlayerProduceUnit({ war, gridIndex: g1, unitType: 3, unitHp: 100 }),
      verify: wo => {
        assertGridIndexEqual(wo.getGridIndex(), g1, 'reqPlayerProduceUnit.gridIndex')
        assert.equal(wo.getUnitType(), 3)
        assert.equal(wo.getUnitHp(), 100)
      },
    },
    {
      name: 'reqPlayerUseCoActiveSkill',
      getter: 'getWoPlayerUseCoSkill',
      invoke: (gw, war) => gw.reqPlayerUseCoActiveSkill({ war, skillType, targetGridIndexArray: [g1, g2] }),
      verify: wo => {
        assert.equal(wo.getSkillType(), skillType)
        const targets = Array.from(wo.getTargetGridIndexArray())
        assert.equal(targets.length, 2)
        assertGridIndexEqual(targets[0], g1, 'reqPlayerUseCoActiveSkill.targets[0]')
        assertGridIndexEqual(targets[1], g2, 'reqPlayerUseCoActiveSkill.targets[1]')
      },
    },
    {
      name: 'reqPlayerVoteForDraw',
      getter: 'getWoPlayerVoteForDraw',
      invoke: (gw, war) => gw.reqPlayerVoteForDraw(war, 2, true),
      verify: wo => {
        assert.equal(wo.getPlayerIndex(), 2)
        assert.equal(wo.getIsAgree(), true)
      },
    },
    {
      name: 'reqPlayerSurrender',
      getter: 'getWoPlayerSurrender',
      invoke: (gw, war) => gw.reqPlayerSurrender(war, 1),
      verify: wo => {
        assert.equal(wo.getPlayerIndex(), 1)
      },
    },
    {
      name: 'reqPlayerOpenTalentDraw',
      getter: 'getWoPlayerOpenTalentDraw',
      invoke: (gw, war) => gw.reqPlayerOpenTalentDraw(war),
      verify: wo => {
        assert.deepEqual(Array.from(wo.getRecordedOfferedTalentIdArray()), [])
      },
    },
    {
      name: 'reqPlayerClaimTalentDraw',
      getter: 'getWoPlayerClaimTalentDraw',
      invoke: (gw, war) => gw.reqPlayerClaimTalentDraw(war, 42),
      verify: wo => {
        assert.equal(wo.getTalentId(), 42)
      },
    },
    {
      name: 'reqUnitAttackUnit',
      getter: 'getWoUnitAttackUnit',
      invoke: (gw, war) => gw.reqUnitAttackUnit({ war, path: movePath, launchUnitId: 7, targetGridIndex: g2 }),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitAttackUnit.path')
        assert.equal(wo.getLaunchUnitId(), 7)
        assertGridIndexEqual(wo.getTargetGridIndex(), g2, 'reqUnitAttackUnit.targetGridIndex')
      },
    },
    {
      name: 'reqUnitAttackTile',
      getter: 'getWoUnitAttackTile',
      invoke: (gw, war) => gw.reqUnitAttackTile({ war, path: movePath, launchUnitId: null, targetGridIndex: g2 }),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitAttackTile.path')
        assert.equal(wo.checkHasLaunchUnitId(), false)
        assert.equal(wo.getLaunchUnitId(), undefined)
        assertGridIndexEqual(wo.getTargetGridIndex(), g2, 'reqUnitAttackTile.targetGridIndex')
      },
    },
    {
      name: 'reqUnitBeLoaded',
      getter: 'getWoUnitBeLoaded',
      invoke: (gw, war) => gw.reqUnitBeLoaded(war, movePath, 8),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitBeLoaded.path')
        assert.equal(wo.getLaunchUnitId(), 8)
      },
    },
    {
      name: 'reqUnitBuildTile',
      getter: 'getWoUnitBuildTile',
      invoke: (gw, war) => gw.reqUnitBuildTile(war, movePath, null),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitBuildTile.path')
        assert.equal(wo.checkHasLaunchUnitId(), false)
        assert.equal(wo.getLaunchUnitId(), undefined)
      },
    },
    {
      name: 'reqUnitCaptureTile',
      getter: 'getWoUnitCaptureTile',
      invoke: (gw, war) => gw.reqUnitCaptureTile(war, movePath, 9),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitCaptureTile.path')
        assert.equal(wo.getLaunchUnitId(), 9)
      },
    },
    {
      name: 'reqUnitCrushUnit',
      getter: 'getWoUnitCrushUnit',
      invoke: (gw, war) => gw.reqUnitCrushUnit(war, movePath, 10, g2),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitCrushUnit.path')
        assert.equal(wo.getLaunchUnitId(), 10)
        assertGridIndexEqual(wo.getTargetGridIndex(), g2, 'reqUnitCrushUnit.targetGridIndex')
      },
    },
    {
      name: 'reqUnitDive',
      getter: 'getWoUnitDive',
      invoke: (gw, war) => gw.reqUnitDive(war, movePath, null),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitDive.path')
        assert.equal(wo.checkHasLaunchUnitId(), false)
        assert.equal(wo.getLaunchUnitId(), undefined)
      },
    },
    {
      name: 'reqUnitDrop',
      getter: 'getWoUnitDropUnit',
      invoke: (gw, war) => gw.reqUnitDrop({ war, path: movePath, launchUnitId: 11, dropDestinations: [dropDest] }),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitDrop.path')
        assert.equal(wo.getLaunchUnitId(), 11)
        const dests = Array.from(wo.getDropDestinations())
        assert.equal(dests.length, 1)
        assert.equal(dests[0].getUnitId(), 55)
        assertGridIndexEqual(dests[0].getGridIndex(), g2, 'reqUnitDrop.dropDestinations[0].gridIndex')
      },
    },
    {
      name: 'reqUnitJoin',
      getter: 'getWoUnitJoinUnit',
      invoke: (gw, war) => gw.reqUnitJoin(war, movePath, 12),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitJoin.path')
        assert.equal(wo.getLaunchUnitId(), 12)
      },
    },
    {
      name: 'reqUnitLaunchFlare',
      getter: 'getWoUnitLaunchFlare',
      invoke: (gw, war) => gw.reqUnitLaunchFlare({ war, path: movePath, launchUnitId: 13, targetGridIndex: g2 }),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitLaunchFlare.path')
        assert.equal(wo.getLaunchUnitId(), 13)
        assertGridIndexEqual(wo.getTargetGridIndex(), g2, 'reqUnitLaunchFlare.targetGridIndex')
      },
    },
    {
      name: 'reqUnitLaunchSilo',
      getter: 'getWoUnitLaunchSilo',
      invoke: (gw, war) => gw.reqUnitLaunchSilo({ war, path: movePath, launchUnitId: 14, targetGridIndex: g2 }),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitLaunchSilo.path')
        assert.equal(wo.getLaunchUnitId(), 14)
        assertGridIndexEqual(wo.getTargetGridIndex(), g2, 'reqUnitLaunchSilo.targetGridIndex')
      },
    },
    {
      name: 'reqUnitBoardedByCo',
      getter: 'getWoUnitBoardedByCo',
      invoke: (gw, war) => gw.reqUnitBoardedByCo(war, movePath, 15),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitBoardedByCo.path')
        assert.equal(wo.getLaunchUnitId(), 15)
      },
    },
    {
      name: 'reqUnitProduceUnit',
      getter: 'getWoUnitProduceUnit',
      invoke: (gw, war) => gw.reqUnitProduceUnit(war, movePath, 16),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitProduceUnit.path')
        assert.equal(wo.getLaunchUnitId(), 16)
      },
    },
    {
      name: 'reqUnitRepairUnit',
      getter: 'getWoUnitRepairUnit',
      invoke: (gw, war) => gw.reqUnitRepairUnit(war, movePath, 17, g2),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitRepairUnit.path')
        assert.equal(wo.getLaunchUnitId(), 17)
        assertGridIndexEqual(wo.getTargetGridIndex(), g2, 'reqUnitRepairUnit.targetGridIndex')
      },
    },
    {
      name: 'reqUnitSelfDetonate',
      getter: 'getWoUnitSelfDetonate',
      invoke: (gw, war) => gw.reqUnitSelfDetonate(war, movePath, 18),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitSelfDetonate.path')
        assert.equal(wo.getLaunchUnitId(), 18)
      },
    },
    {
      name: 'reqUnitSupply',
      getter: 'getWoUnitSupplyUnit',
      invoke: (gw, war) => gw.reqUnitSupply(war, movePath, 19),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitSupply.path')
        assert.equal(wo.getLaunchUnitId(), 19)
      },
    },
    {
      name: 'reqUnitSurface',
      getter: 'getWoUnitSurface',
      invoke: (gw, war) => gw.reqUnitSurface(war, movePath, 20),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitSurface.path')
        assert.equal(wo.getLaunchUnitId(), 20)
      },
    },
    {
      name: 'reqUnitUseCoActiveSkill',
      getter: 'getWoUnitUseCoSkill',
      invoke: (gw, war) => gw.reqUnitUseCoActiveSkill({
        war,
        skillType,
        path: movePath,
        launchUnitId: 21,
        targetGridIndexArray: [g1, g2],
      }),
      verify: wo => {
        assert.equal(wo.getSkillType(), skillType)
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitUseCoActiveSkill.path')
        assert.equal(wo.getLaunchUnitId(), 21)
        const targets = Array.from(wo.getTargetGridIndexArray())
        assert.equal(targets.length, 2)
        assertGridIndexEqual(targets[0], g1, 'reqUnitUseCoActiveSkill.targets[0]')
        assertGridIndexEqual(targets[1], g2, 'reqUnitUseCoActiveSkill.targets[1]')
      },
    },
    {
      name: 'reqUnitWait',
      getter: 'getWoUnitWait',
      invoke: (gw, war) => gw.reqUnitWait(war, movePath, 22),
      verify: wo => {
        assertMovePathNodes(wo.getPath(), expectedNodes, 'reqUnitWait.path')
        assert.equal(wo.getLaunchUnitId(), 22)
      },
    },
  ]
}

test('SinglePlayerWars_LocalGateway exports exact 27 methods, all return the Promise from handlePlayerOpAndAutoOps, and encode WoContainer payloads accurately', async () => {
  const { internal, WoContainer, MovePath } = await loadCore()
  const descriptors = buildDescriptors({
    GridIndex: internal.AuxiliaryTypes_GridIndex.GridIndex,
    DropDestination: internal.AuxiliaryTypes_DropDestination.DropDestination,
    MovePath,
    SkillTypeId: internal.CoSkills_Constants.SkillTypeId,
  })

  let capturedWar = null
  let capturedAction = null
  let nextPromise = null
  const isolatedGateway = createIsolatedGateway(WoContainer, (war, action) => {
    capturedWar = war
    capturedAction = action
    return nextPromise
  })

  const expectedNames = descriptors.map(d => d.name).sort()
  assert.equal(expectedNames.length, 27)
  assert.deepEqual(Object.keys(isolatedGateway).sort(), expectedNames)
  assert.deepEqual(Object.keys(internal.SinglePlayerWars_LocalGateway).sort(), expectedNames)

  for (let i = 0; i < descriptors.length; ++i) {
    const desc = descriptors[i]
    const operationId = 100 + i
    const fakeWar = createFakeWar(operationId)
    let resolveDeferred = null
    nextPromise = new Promise(resolve => {
      resolveDeferred = resolve
    })
    let settled = false
    nextPromise.then(() => { settled = true })

    capturedWar = null
    capturedAction = null
    const returned = desc.invoke(isolatedGateway, fakeWar)

    assert.equal(returned, nextPromise, `${desc.name} must return handlePlayerOpAndAutoOps promise`)
    assert.ok(returned instanceof Promise, `${desc.name} must return a Promise`)
    await Promise.resolve()
    assert.equal(settled, false, `${desc.name} promise must stay pending until deferred resolves`)

    resolveDeferred()
    await returned
    assert.equal(settled, true, `${desc.name} promise must resolve with deferred`)

    assert.equal(capturedWar, fakeWar, `${desc.name} must forward war instance`)
    assert.equal(capturedAction.getOperationId(), operationId, `${desc.name} must set operationId`)
    const decoded = WoContainer.decode(capturedAction.encode())
    assert.equal(decoded.getOperationId(), operationId, `${desc.name} decoded operationId`)
    const wo = decoded[desc.getter]()
    assert.ok(wo != null, `${desc.name} decoded payload via ${desc.getter}`)
    desc.verify(wo)
  }

  // Verify null targetGridIndexArray encodes to empty array for both CO active skill requests
  const skillType = internal.CoSkills_Constants.SkillTypeId.Power
  const movePath = MovePath.fromJson({ nodes: [{ x: 1, y: 1 }] })
  const fakeWar = createFakeWar(999)
  nextPromise = Promise.resolve()

  await isolatedGateway.reqPlayerUseCoActiveSkill({ war: fakeWar, skillType, targetGridIndexArray: null })
  const decodedPlayerSkill = WoContainer.decode(capturedAction.encode())
  assert.deepEqual(Array.from(decodedPlayerSkill.getWoPlayerUseCoSkill().getTargetGridIndexArray()), [])

  await isolatedGateway.reqUnitUseCoActiveSkill({ war: fakeWar, skillType, path: movePath, launchUnitId: null, targetGridIndexArray: null })
  const decodedUnitSkill = WoContainer.decode(capturedAction.encode())
  assert.deepEqual(Array.from(decodedUnitSkill.getWoUnitUseCoSkill().getTargetGridIndexArray()), [])
})

test('SinglePlayerWars_LocalGateway propagates handlePlayerOpAndAutoOps rejections across all 27 methods without unhandled rejections', async () => {
  const { internal, WoContainer, MovePath } = await loadCore()
  const descriptors = buildDescriptors({
    GridIndex: internal.AuxiliaryTypes_GridIndex.GridIndex,
    DropDestination: internal.AuxiliaryTypes_DropDestination.DropDestination,
    MovePath,
    SkillTypeId: internal.CoSkills_Constants.SkillTypeId,
  })

  const unhandledRejections = []
  const onUnhandled = reason => { unhandledRejections.push(reason) }
  process.on('unhandledRejection', onUnhandled)

  try {
    let nextBoom = null
    const isolatedGateway = createIsolatedGateway(WoContainer, () => Promise.reject(nextBoom))
    const fakeWar = createFakeWar(7)

    for (const desc of descriptors) {
      const boom = new Error(`auto-op boom:${desc.name}`)
      nextBoom = boom
      await assert.rejects(
        () => desc.invoke(isolatedGateway, fakeWar),
        err => err === boom,
        `${desc.name} must propagate exact rejection`,
      )
    }

    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(unhandledRejections, [])
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('Real internal.ts SinglePlayerWars_LocalGateway returns a rejecting Promise from real AutoWarOpManager on invalid war state', async () => {
  const { internal } = await loadCore()
  const endedWar = {
    getIsEnded: () => true,
    getExecutedOperationManager: () => ({
      getExecutedOperationsCount: () => 5,
    }),
  }

  const p = internal.SinglePlayerWars_LocalGateway.reqPlayerEndTurn(endedWar)
  assert.equal(typeof p?.then, 'function')
  await assert.rejects(() => p, /war\.getIsEnded\(\) is true/)
})
