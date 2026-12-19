import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
import { loadModules } from "./helpers/load-modules.mjs";

const runtime = (async () => {
    const module    = await loadModules(fileURLToPath(new URL("../src/proto/schema/CommonProto/Structure/GridIndex.ts", import.meta.url)));
    const proto     = await module(fileURLToPath(new URL("../src/proto/schema/CommonProto/Structure/GridIndex.ts", import.meta.url)));

    const internal = {
        Graphics_Utils : {
            getCurrentTextureResolutionConfig : () => ({ gridWidth : 24, gridHeight : 24 }),
        },
        Maps_Constants : {},
        Players_Constants : {
            PlayerIndex : {
                Neutral : 0,
                First   : 1,
                Max     : 4,
            },
        },
    };

    function loadSource(filename) {
        const source    = readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), "utf8");
        const compiled  = ts.transpileModule(source, {
            compilerOptions : {
                target : ts.ScriptTarget.ES2023,
                module : ts.ModuleKind.CommonJS,
            },
        }).outputText;
        const context = {
            exports : {},
            require(specifier) {
                if (/\/internal(?:\.ts)?$/.test(specifier)) {
                    return internal;
                }
                if (/\/proto\//.test(specifier)) {
                    return proto;
                }
                throw new Error(`Unexpected require in ${filename}: ${specifier}`);
            },
        };
        vm.runInNewContext(compiled, context);
        return context.exports;
    }

    for (const [name, filename] of Object.entries({
        Helpers_Misc                    : "helpers/Misc",
        Numbers_Constants               : "numbers/Constants",
        Numbers_Utils                   : "numbers/Utils",
        Geometries_Constants            : "geometries/Constants",
        AuxiliaryTypes_GridIndex        : "auxiliaryTypes/GridIndex",
        AuxiliaryTypes_MapSize          : "auxiliaryTypes/MapSize",
        Tiles_Constants_Common          : "tiles/constants/Common",
        TileBases_Utils                 : "tileBases/Utils",
        TileDecorations_Utils           : "tileDecorations/Utils",
        TileObjects_Utils               : "tileObjects/Utils",
        Geometries_Utils_BoardViewTransform   : "geometries/utils/BoardViewTransform",
    })) {
        internal[name] = loadSource(filename);
    }

    return internal;
})();

const ALL_TRANSFORM_IDS         = [0, 1, 2, 3, 4, 5, 6, 7];
const SWAPPING_TRANSFORM_IDS    = new Set([1, 3, 6, 7]); // Rotate90, Rotate270, Transpose, AntiTranspose

test("board view transform coordinates, dimensions, and continuous round-trips on non-square map", async () => {
    const internal  = await runtime;
    const Transform = internal.Geometries_Utils_BoardViewTransform;
    const MapSize   = internal.AuxiliaryTypes_MapSize.MapSize;
    const GridIndex = internal.AuxiliaryTypes_GridIndex.GridIndex;

    const mapSize = new MapSize(5, 3);
    for (const transformId of ALL_TRANSFORM_IDS) {
        const visualMapSize = Transform.getVisualMapSize(mapSize, transformId);
        if (SWAPPING_TRANSFORM_IDS.has(transformId)) {
            assert.equal(visualMapSize.getWidth(), 3);
            assert.equal(visualMapSize.getHeight(), 5);
        } else {
            assert.equal(visualMapSize.getWidth(), 5);
            assert.equal(visualMapSize.getHeight(), 3);
        }

        const seenVisual = new Set();
        for (let x = 0; x < 5; ++x) {
            for (let y = 0; y < 3; ++y) {
                const logical   = new GridIndex(x, y);
                const visual    = Transform.getVisualGridIndex(logical, mapSize, transformId);
                assert.ok(visual.checkIsInsideMap(visualMapSize), `visual out of bounds for transform ${transformId}: ${visual.getX()},${visual.getY()}`);
                seenVisual.add(`${visual.getX()},${visual.getY()}`);

                const roundTrip = Transform.getLogicalGridIndex(visual, mapSize, transformId);
                assert.equal(roundTrip.getX(), x);
                assert.equal(roundTrip.getY(), y);

                const contVisual    = Transform.getVisualContinuousGridPoint(x + 0.25, y + 0.75, mapSize, transformId);
                const contLogical   = Transform.getLogicalContinuousGridPoint(contVisual.x, contVisual.y, mapSize, transformId);
                assert.ok(Math.abs(contLogical.x - (x + 0.25)) < 1e-9);
                assert.ok(Math.abs(contLogical.y - (y + 0.75)) < 1e-9);
            }
        }
        assert.equal(seenVisual.size, 15);
    }
});

test("screen-space incremental transform composition obeys D4 group laws", async () => {
    const internal  = await runtime;
    const Transform = internal.Geometries_Utils_BoardViewTransform;
    const MapSize   = internal.AuxiliaryTypes_MapSize.MapSize;

    const mapSize = new MapSize(5, 3);

    for (const t of ALL_TRANSFORM_IDS) {
        // 4 CW rotations = identity
        let r = t;
        for (let i = 0; i < 4; ++i) {
            r = Transform.rotateClockwise90(r);
        }
        assert.equal(r, t);

        // CW then CCW = identity
        assert.equal(Transform.rotateCounterClockwise90(Transform.rotateClockwise90(t)), t);
        assert.equal(Transform.rotateClockwise90(Transform.rotateCounterClockwise90(t)), t);

        // Double flips = identity
        assert.equal(Transform.flipHorizontal(Transform.flipHorizontal(t)), t);
        assert.equal(Transform.flipVertical(Transform.flipVertical(t)), t);

        // FlipH then FlipV == 180 rotation
        assert.equal(
            Transform.flipVertical(Transform.flipHorizontal(t)),
            Transform.rotateClockwise90(Transform.rotateClockwise90(t)),
        );

        // Check geometric equivalence: compose(t, op) matches applying t then screen-space op
        const vSize = Transform.getVisualMapSize(mapSize, t);
        for (let x = 0; x < 5; ++x) {
            for (let y = 0; y < 3; ++y) {
                const p = Transform.getVisualGridXY(x, y, mapSize, t);

                // CW90 on screen
                const pCw90 = Transform.getVisualGridXY(x, y, mapSize, Transform.rotateClockwise90(t));
                assert.equal(pCw90.x, vSize.getHeight() - 1 - p.y);
                assert.equal(pCw90.y, p.x);

                // CCW90 on screen
                const pCcw90 = Transform.getVisualGridXY(x, y, mapSize, Transform.rotateCounterClockwise90(t));
                assert.equal(pCcw90.x, p.y);
                assert.equal(pCcw90.y, vSize.getWidth() - 1 - p.x);

                // FlipH on screen
                const pFlipH = Transform.getVisualGridXY(x, y, mapSize, Transform.flipHorizontal(t));
                assert.equal(pFlipH.x, vSize.getWidth() - 1 - p.x);
                assert.equal(pFlipH.y, p.y);

                // FlipV on screen
                const pFlipV = Transform.getVisualGridXY(x, y, mapSize, Transform.flipVertical(t));
                assert.equal(pFlipV.x, p.x);
                assert.equal(pFlipV.y, vSize.getHeight() - 1 - p.y);
            }
        }
    }
});

test("Common.ts tile base, object, decoration, and cannon symmetry mappings hold across all 8 transforms", async () => {
    const internal      = await runtime;
    const Transform     = internal.Geometries_Utils_BoardViewTransform;
    const TileCommon    = internal.Tiles_Constants_Common;
    const TileBases     = internal.TileBases_Utils;
    const TileObjects   = internal.TileObjects_Utils;
    const TileDecos     = internal.TileDecorations_Utils;

    const INVERSE_TRANSFORM = {
        0 : 0, // Identity -> Identity
        1 : 3, // Rotate90 -> Rotate270
        2 : 2, // Rotate180 -> Rotate180
        3 : 1, // Rotate270 -> Rotate90
        4 : 4, // FlipH -> FlipH
        5 : 5, // FlipV -> FlipV
        6 : 6, // Transpose -> Transpose
        7 : 7, // AntiTranspose -> AntiTranspose
    };

    for (const [baseTypeId, shapeMap] of TileCommon.BaseSymmetryCfgDict) {
        for (const [shapeId] of shapeMap) {
            for (const t of ALL_TRANSFORM_IDS) {
                const visualShapeId = Transform.getVisualTileBaseShapeId(baseTypeId, shapeId, t);
                assert.ok(TileBases.checkIsValidTileBaseShapeId(baseTypeId, visualShapeId));
                const backShapeId = Transform.getVisualTileBaseShapeId(baseTypeId, visualShapeId, INVERSE_TRANSFORM[t]);
                assert.equal(backShapeId, shapeId, `baseTypeId=${baseTypeId} shape=${shapeId} t=${t}`);
            }
        }
    }

    for (const [objectTypeId, shapeMap] of TileCommon.ObjectSymmetryCfgDict) {
        for (const [shapeId] of shapeMap) {
            for (const t of ALL_TRANSFORM_IDS) {
                const { objectTypeId: vType, objectShapeId: vShape } = Transform.getVisualTileObjectTypeAndShapeId(objectTypeId, shapeId, t);
                assert.ok(TileObjects.checkIsValidTileObjectShapeId(vType, vShape));
                const back = Transform.getVisualTileObjectTypeAndShapeId(vType, vShape, INVERSE_TRANSFORM[t]);
                assert.equal(back.objectTypeId, objectTypeId, `objectTypeId=${objectTypeId} t=${t}`);
                assert.equal(back.objectShapeId, shapeId, `objectTypeId=${objectTypeId} shape=${shapeId} t=${t}`);
            }
        }
    }

    for (const [decoTypeId, shapeMap] of TileCommon.DecorationSymmetryCfgDict) {
        if (decoTypeId === 0) continue;
        for (const [shapeId] of shapeMap) {
            for (const t of ALL_TRANSFORM_IDS) {
                const visualShapeId = Transform.getVisualTileDecorationShapeId(decoTypeId, shapeId, t);
                assert.ok(TileDecos.checkIsValidTileDecorationShapeId(decoTypeId, visualShapeId));
                const backShapeId = Transform.getVisualTileDecorationShapeId(decoTypeId, visualShapeId, INVERSE_TRANSFORM[t]);
                assert.equal(backShapeId, shapeId, `decoTypeId=${decoTypeId} shape=${shapeId} t=${t}`);
            }
        }
    }

    // Explicit directional cannon checks (27=Up, 28=Down, 29=Left, 30=Right)
    assert.equal(Transform.getVisualTileObjectTypeAndShapeId(27, 0, 1).objectTypeId, 30); // Up + Rot90CW -> Right
    assert.equal(Transform.getVisualTileObjectTypeAndShapeId(27, 0, 2).objectTypeId, 28); // Up + Rot180 -> Down
    assert.equal(Transform.getVisualTileObjectTypeAndShapeId(27, 0, 3).objectTypeId, 29); // Up + Rot270CW -> Left
    assert.equal(Transform.getVisualTileObjectTypeAndShapeId(27, 0, 4).objectTypeId, 27); // Up + FlipH -> Up
    assert.equal(Transform.getVisualTileObjectTypeAndShapeId(27, 0, 5).objectTypeId, 28); // Up + FlipV -> Down
    assert.equal(Transform.getVisualTileObjectTypeAndShapeId(29, 0, 4).objectTypeId, 30); // Left + FlipH -> Right
    assert.equal(Transform.getVisualTileObjectTypeAndShapeId(29, 0, 1).objectTypeId, 27); // Left + Rot90CW -> Up
});
