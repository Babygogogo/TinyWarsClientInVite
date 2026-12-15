import {
    AuxiliaryTypes_GridIndex,
    AuxiliaryTypes_MapSize,
    BaseWar_Model_War,
    Geometries_Constants,
    HalfwayReplayWar_Model_HrwWar,
    LocalData_Storage,
    MultiPlayerWar_Model_MpwWar,
    ReplayWar_Model_RwWar,
    SinglePlayerWars_War,
    TileBases_Utils,
    TileDecorations_Utils,
    TileObjects_Utils,
    Users_Model,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";

const SYMMETRY_SEQUENCE_MAP: Record<Geometries_Constants.BoardViewTransformId, readonly Geometries_Constants.SymmetryTypeId[]> = {
    [Geometries_Constants.BoardViewTransformId.Identity]      : [],
    [Geometries_Constants.BoardViewTransformId.Rotate90]      : [Geometries_Constants.SymmetryTypeId.UpToDown, Geometries_Constants.SymmetryTypeId.UpRightToDownLeft],
    [Geometries_Constants.BoardViewTransformId.Rotate180]     : [Geometries_Constants.SymmetryTypeId.Rotation],
    [Geometries_Constants.BoardViewTransformId.Rotate270]     : [Geometries_Constants.SymmetryTypeId.LeftToRight, Geometries_Constants.SymmetryTypeId.UpRightToDownLeft],
    [Geometries_Constants.BoardViewTransformId.FlipH]         : [Geometries_Constants.SymmetryTypeId.LeftToRight],
    [Geometries_Constants.BoardViewTransformId.FlipV]         : [Geometries_Constants.SymmetryTypeId.UpToDown],
    [Geometries_Constants.BoardViewTransformId.Transpose]     : [Geometries_Constants.SymmetryTypeId.UpRightToDownLeft],
    [Geometries_Constants.BoardViewTransformId.AntiTranspose] : [Geometries_Constants.SymmetryTypeId.UpLeftToDownRight],
};

const ROTATE_CW90_MAP: Record<Geometries_Constants.BoardViewTransformId, Geometries_Constants.BoardViewTransformId> = {
    [Geometries_Constants.BoardViewTransformId.Identity]      : Geometries_Constants.BoardViewTransformId.Rotate90,
    [Geometries_Constants.BoardViewTransformId.Rotate90]      : Geometries_Constants.BoardViewTransformId.Rotate180,
    [Geometries_Constants.BoardViewTransformId.Rotate180]     : Geometries_Constants.BoardViewTransformId.Rotate270,
    [Geometries_Constants.BoardViewTransformId.Rotate270]     : Geometries_Constants.BoardViewTransformId.Identity,
    [Geometries_Constants.BoardViewTransformId.FlipH]         : Geometries_Constants.BoardViewTransformId.AntiTranspose,
    [Geometries_Constants.BoardViewTransformId.AntiTranspose] : Geometries_Constants.BoardViewTransformId.FlipV,
    [Geometries_Constants.BoardViewTransformId.FlipV]         : Geometries_Constants.BoardViewTransformId.Transpose,
    [Geometries_Constants.BoardViewTransformId.Transpose]     : Geometries_Constants.BoardViewTransformId.FlipH,
};

const ROTATE_CCW90_MAP: Record<Geometries_Constants.BoardViewTransformId, Geometries_Constants.BoardViewTransformId> = {
    [Geometries_Constants.BoardViewTransformId.Identity]      : Geometries_Constants.BoardViewTransformId.Rotate270,
    [Geometries_Constants.BoardViewTransformId.Rotate270]     : Geometries_Constants.BoardViewTransformId.Rotate180,
    [Geometries_Constants.BoardViewTransformId.Rotate180]     : Geometries_Constants.BoardViewTransformId.Rotate90,
    [Geometries_Constants.BoardViewTransformId.Rotate90]      : Geometries_Constants.BoardViewTransformId.Identity,
    [Geometries_Constants.BoardViewTransformId.FlipH]         : Geometries_Constants.BoardViewTransformId.Transpose,
    [Geometries_Constants.BoardViewTransformId.Transpose]     : Geometries_Constants.BoardViewTransformId.FlipV,
    [Geometries_Constants.BoardViewTransformId.FlipV]         : Geometries_Constants.BoardViewTransformId.AntiTranspose,
    [Geometries_Constants.BoardViewTransformId.AntiTranspose] : Geometries_Constants.BoardViewTransformId.FlipH,
};

const FLIP_H_MAP: Record<Geometries_Constants.BoardViewTransformId, Geometries_Constants.BoardViewTransformId> = {
    [Geometries_Constants.BoardViewTransformId.Identity]      : Geometries_Constants.BoardViewTransformId.FlipH,
    [Geometries_Constants.BoardViewTransformId.FlipH]         : Geometries_Constants.BoardViewTransformId.Identity,
    [Geometries_Constants.BoardViewTransformId.Rotate90]      : Geometries_Constants.BoardViewTransformId.Transpose,
    [Geometries_Constants.BoardViewTransformId.Transpose]     : Geometries_Constants.BoardViewTransformId.Rotate90,
    [Geometries_Constants.BoardViewTransformId.Rotate180]     : Geometries_Constants.BoardViewTransformId.FlipV,
    [Geometries_Constants.BoardViewTransformId.FlipV]         : Geometries_Constants.BoardViewTransformId.Rotate180,
    [Geometries_Constants.BoardViewTransformId.Rotate270]     : Geometries_Constants.BoardViewTransformId.AntiTranspose,
    [Geometries_Constants.BoardViewTransformId.AntiTranspose] : Geometries_Constants.BoardViewTransformId.Rotate270,
};

const FLIP_V_MAP: Record<Geometries_Constants.BoardViewTransformId, Geometries_Constants.BoardViewTransformId> = {
    [Geometries_Constants.BoardViewTransformId.Identity]      : Geometries_Constants.BoardViewTransformId.FlipV,
    [Geometries_Constants.BoardViewTransformId.FlipV]         : Geometries_Constants.BoardViewTransformId.Identity,
    [Geometries_Constants.BoardViewTransformId.Rotate90]      : Geometries_Constants.BoardViewTransformId.AntiTranspose,
    [Geometries_Constants.BoardViewTransformId.AntiTranspose] : Geometries_Constants.BoardViewTransformId.Rotate90,
    [Geometries_Constants.BoardViewTransformId.Rotate180]     : Geometries_Constants.BoardViewTransformId.FlipH,
    [Geometries_Constants.BoardViewTransformId.FlipH]         : Geometries_Constants.BoardViewTransformId.Rotate180,
    [Geometries_Constants.BoardViewTransformId.Rotate270]     : Geometries_Constants.BoardViewTransformId.Transpose,
    [Geometries_Constants.BoardViewTransformId.Transpose]     : Geometries_Constants.BoardViewTransformId.Rotate270,
};

/** Returns true if the given numeric id is a valid BoardViewTransformId. */
export function checkIsValidBoardViewTransformId(transformId: number): transformId is Geometries_Constants.BoardViewTransformId {
    return (Number.isInteger(transformId))
        && (transformId >= Geometries_Constants.BoardViewTransformId.Identity)
        && (transformId <= Geometries_Constants.BoardViewTransformId.AntiTranspose);
}

/** Returns true if the transform swaps map width and height. */
export function checkIsSwappingWidthAndHeight(transformId: Geometries_Constants.BoardViewTransformId): boolean {
    return (transformId === Geometries_Constants.BoardViewTransformId.Rotate90)
        || (transformId === Geometries_Constants.BoardViewTransformId.Rotate270)
        || (transformId === Geometries_Constants.BoardViewTransformId.Transpose)
        || (transformId === Geometries_Constants.BoardViewTransformId.AntiTranspose);
}

/** Returns the visual map dimensions after applying the board transform. */
export function getVisualMapSize(
    mapSize     : AuxiliaryTypes_MapSize.MapSize,
    transformId : Geometries_Constants.BoardViewTransformId,
): AuxiliaryTypes_MapSize.MapSize {
    return checkIsSwappingWidthAndHeight(transformId)
        ? new AuxiliaryTypes_MapSize.MapSize(mapSize.getHeight(), mapSize.getWidth())
        : mapSize.clone();
}

/** Maps a logical grid (x, y) to its visual grid (vx, vy). */
export function getVisualGridXY(
    x           : number,
    y           : number,
    mapSize     : AuxiliaryTypes_MapSize.MapSize,
    transformId : Geometries_Constants.BoardViewTransformId,
): AuxiliaryTypes_AuxiliaryTypes.Point {
    const width     = mapSize.getWidth();
    const height    = mapSize.getHeight();
    switch (transformId) {
        case Geometries_Constants.BoardViewTransformId.Identity      : return { x : x,              y : y };
        case Geometries_Constants.BoardViewTransformId.Rotate90      : return { x : height - 1 - y, y : x };
        case Geometries_Constants.BoardViewTransformId.Rotate180     : return { x : width - 1 - x,  y : height - 1 - y };
        case Geometries_Constants.BoardViewTransformId.Rotate270     : return { x : y,              y : width - 1 - x };
        case Geometries_Constants.BoardViewTransformId.FlipH         : return { x : width - 1 - x,  y : y };
        case Geometries_Constants.BoardViewTransformId.FlipV         : return { x : x,              y : height - 1 - y };
        case Geometries_Constants.BoardViewTransformId.Transpose     : return { x : y,              y : x };
        case Geometries_Constants.BoardViewTransformId.AntiTranspose : return { x : height - 1 - y, y : width - 1 - x };
    }
}

/** Maps a logical GridIndex to its visual GridIndex. */
export function getVisualGridIndex(
    gridIndex   : AuxiliaryTypes_GridIndex.GridIndex,
    mapSize     : AuxiliaryTypes_MapSize.MapSize,
    transformId : Geometries_Constants.BoardViewTransformId,
): AuxiliaryTypes_GridIndex.GridIndex {
    const { x, y } = getVisualGridXY(gridIndex.getX(), gridIndex.getY(), mapSize, transformId);
    return new AuxiliaryTypes_GridIndex.GridIndex(x, y);
}

/** Maps a visual grid (vx, vy) back to its logical grid (x, y). */
export function getLogicalGridXY(
    vx              : number,
    vy              : number,
    logicalMapSize  : AuxiliaryTypes_MapSize.MapSize,
    transformId     : Geometries_Constants.BoardViewTransformId,
): AuxiliaryTypes_AuxiliaryTypes.Point {
    const width     = logicalMapSize.getWidth();
    const height    = logicalMapSize.getHeight();
    switch (transformId) {
        case Geometries_Constants.BoardViewTransformId.Identity      : return { x : vx,             y : vy };
        case Geometries_Constants.BoardViewTransformId.Rotate90      : return { x : vy,             y : height - 1 - vx };
        case Geometries_Constants.BoardViewTransformId.Rotate180     : return { x : width - 1 - vx, y : height - 1 - vy };
        case Geometries_Constants.BoardViewTransformId.Rotate270     : return { x : width - 1 - vy, y : vx };
        case Geometries_Constants.BoardViewTransformId.FlipH         : return { x : width - 1 - vx, y : vy };
        case Geometries_Constants.BoardViewTransformId.FlipV         : return { x : vx,             y : height - 1 - vy };
        case Geometries_Constants.BoardViewTransformId.Transpose     : return { x : vy,             y : vx };
        case Geometries_Constants.BoardViewTransformId.AntiTranspose : return { x : width - 1 - vy, y : height - 1 - vx };
    }
}

/** Maps a visual GridIndex back to its logical GridIndex. */
export function getLogicalGridIndex(
    visualGridIndex : AuxiliaryTypes_GridIndex.GridIndex,
    logicalMapSize  : AuxiliaryTypes_MapSize.MapSize,
    transformId     : Geometries_Constants.BoardViewTransformId,
): AuxiliaryTypes_GridIndex.GridIndex {
    const { x, y } = getLogicalGridXY(visualGridIndex.getX(), visualGridIndex.getY(), logicalMapSize, transformId);
    return new AuxiliaryTypes_GridIndex.GridIndex(x, y);
}

/** Maps a continuous logical point (in grid units, [0..W] x [0..H]) to continuous visual coordinates. */
export function getVisualContinuousGridPoint(
    lx              : number,
    ly              : number,
    logicalMapSize  : AuxiliaryTypes_MapSize.MapSize,
    transformId     : Geometries_Constants.BoardViewTransformId,
): AuxiliaryTypes_AuxiliaryTypes.Point {
    const width     = logicalMapSize.getWidth();
    const height    = logicalMapSize.getHeight();
    switch (transformId) {
        case Geometries_Constants.BoardViewTransformId.Identity      : return { x : lx,          y : ly };
        case Geometries_Constants.BoardViewTransformId.Rotate90      : return { x : height - ly, y : lx };
        case Geometries_Constants.BoardViewTransformId.Rotate180     : return { x : width - lx,  y : height - ly };
        case Geometries_Constants.BoardViewTransformId.Rotate270     : return { x : ly,          y : width - lx };
        case Geometries_Constants.BoardViewTransformId.FlipH         : return { x : width - lx,  y : ly };
        case Geometries_Constants.BoardViewTransformId.FlipV         : return { x : lx,          y : height - ly };
        case Geometries_Constants.BoardViewTransformId.Transpose     : return { x : ly,          y : lx };
        case Geometries_Constants.BoardViewTransformId.AntiTranspose : return { x : height - ly, y : width - lx };
    }
}

/** Maps a continuous visual point (in grid units) back to continuous logical coordinates. */
export function getLogicalContinuousGridPoint(
    vx              : number,
    vy              : number,
    logicalMapSize  : AuxiliaryTypes_MapSize.MapSize,
    transformId     : Geometries_Constants.BoardViewTransformId,
): AuxiliaryTypes_AuxiliaryTypes.Point {
    const width     = logicalMapSize.getWidth();
    const height    = logicalMapSize.getHeight();
    switch (transformId) {
        case Geometries_Constants.BoardViewTransformId.Identity      : return { x : vx,         y : vy };
        case Geometries_Constants.BoardViewTransformId.Rotate90      : return { x : vy,         y : height - vx };
        case Geometries_Constants.BoardViewTransformId.Rotate180     : return { x : width - vx, y : height - vy };
        case Geometries_Constants.BoardViewTransformId.Rotate270     : return { x : width - vy, y : vx };
        case Geometries_Constants.BoardViewTransformId.FlipH         : return { x : width - vx, y : vy };
        case Geometries_Constants.BoardViewTransformId.FlipV         : return { x : vx,         y : height - vy };
        case Geometries_Constants.BoardViewTransformId.Transpose     : return { x : vy,         y : vx };
        case Geometries_Constants.BoardViewTransformId.AntiTranspose : return { x : width - vy, y : height - vx };
    }
}

/** Composes a screen-space 90-degree clockwise rotation after the current transform. */
export function rotateClockwise90(transformId: Geometries_Constants.BoardViewTransformId): Geometries_Constants.BoardViewTransformId {
    return ROTATE_CW90_MAP[transformId];
}

/** Composes a screen-space 90-degree counter-clockwise rotation after the current transform. */
export function rotateCounterClockwise90(transformId: Geometries_Constants.BoardViewTransformId): Geometries_Constants.BoardViewTransformId {
    return ROTATE_CCW90_MAP[transformId];
}

/** Composes a screen-space horizontal mirror after the current transform. */
export function flipHorizontal(transformId: Geometries_Constants.BoardViewTransformId): Geometries_Constants.BoardViewTransformId {
    return FLIP_H_MAP[transformId];
}

/** Composes a screen-space vertical mirror after the current transform. */
export function flipVertical(transformId: Geometries_Constants.BoardViewTransformId): Geometries_Constants.BoardViewTransformId {
    return FLIP_V_MAP[transformId];
}

/** Returns the ordered SymmetryTypeId operations equivalent to the given board transform. */
export function getSymmetrySequence(transformId: Geometries_Constants.BoardViewTransformId): readonly Geometries_Constants.SymmetryTypeId[] {
    return SYMMETRY_SEQUENCE_MAP[transformId];
}

/** Returns the visual shapeId for a tile base under the given board transform. */
export function getVisualTileBaseShapeId(
    baseTypeId  : number,
    baseShapeId : number,
    transformId : Geometries_Constants.BoardViewTransformId,
): number {
    let shapeId = baseShapeId;
    for (const symmetryType of getSymmetrySequence(transformId)) {
        shapeId = TileBases_Utils.getSymmetricalTileBaseShapeId(baseTypeId, shapeId, symmetryType) ?? shapeId;
    }
    return shapeId;
}

/** Returns the visual shapeId for a tile decoration under the given board transform. */
export function getVisualTileDecorationShapeId(
    decorationTypeId    : number,
    decorationShapeId   : number,
    transformId         : Geometries_Constants.BoardViewTransformId,
): number {
    let shapeId = decorationShapeId;
    for (const symmetryType of getSymmetrySequence(transformId)) {
        shapeId = TileDecorations_Utils.getSymmetricalTileDecorationShapeId(decorationTypeId, shapeId, symmetryType) ?? shapeId;
    }
    return shapeId;
}

/** Returns the visual objectTypeId and objectShapeId for a tile object under the given board transform. */
export function getVisualTileObjectTypeAndShapeId(
    objectTypeId    : number,
    objectShapeId   : number,
    transformId     : Geometries_Constants.BoardViewTransformId,
): { objectTypeId: number, objectShapeId: number } {
    let curTypeId   = objectTypeId;
    let curShapeId  = objectShapeId;
    for (const symmetryType of getSymmetrySequence(transformId)) {
        const nextShapeId   = TileObjects_Utils.getSymmetricalTileObjectShapeId(curTypeId, curShapeId, symmetryType) ?? curShapeId;
        const nextTypeId    = TileObjects_Utils.getSymmetricalTileObjectType(curTypeId, symmetryType);
        curShapeId          = nextShapeId;
        curTypeId           = nextTypeId;
    }
    return {
        objectTypeId  : curTypeId,
        objectShapeId : curShapeId,
    };
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export function loadBoardViewTransformId(war: BaseWar_Model_War.War): Geometries_Constants.BoardViewTransformId {
    if ((war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) || (war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar)) {
        const warId = war.getWarId();
        return warId == null
            ? Geometries_Constants.BoardViewTransformId.Identity
            : LocalData_Storage.getMpwBoardViewTransformId(warId);
    }

    if (war instanceof ReplayWar_Model_RwWar.RwWar) {
        const replayId = war.getRawReplayId();
        return (replayId != null) && (replayId >= 0)
            ? LocalData_Storage.getRwBoardViewTransformId(replayId)
            : Geometries_Constants.BoardViewTransformId.Identity;
    }

    if (war instanceof SinglePlayerWars_War.War) {
        const slotIndex = war.getSaveSlotIndex();
        const userId    = Users_Model.getSelfUserId();
        return (slotIndex != null) && (userId != null)
            ? LocalData_Storage.getSpwBoardViewTransformId(userId, slotIndex)
            : Geometries_Constants.BoardViewTransformId.Identity;
    }

    return Geometries_Constants.BoardViewTransformId.Identity;
}

export function saveBoardViewTransformId(war: BaseWar_Model_War.War, transformId: Geometries_Constants.BoardViewTransformId): void {
    if ((war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) || (war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar)) {
        const warId = war.getWarId();
        if (warId != null) {
            LocalData_Storage.setMpwBoardViewTransformId(warId, transformId);
        }
        return;
    }

    if (war instanceof ReplayWar_Model_RwWar.RwWar) {
        const replayId = war.getRawReplayId();
        if ((replayId != null) && (replayId >= 0)) {
            LocalData_Storage.setRwBoardViewTransformId(replayId, transformId);
        }
        return;
    }

    if (war instanceof SinglePlayerWars_War.War) {
        const slotIndex = war.getSaveSlotIndex();
        const userId    = Users_Model.getSelfUserId();
        if ((slotIndex != null) && (userId != null)) {
            LocalData_Storage.setSpwBoardViewTransformId(userId, slotIndex, transformId);
        }
        return;
    }
}
