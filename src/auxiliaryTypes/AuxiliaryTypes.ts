import {
    type Utils_ClientErrorCode,
    type Egret_Egret,
    type Maps_Constants,
} from "../internal.ts";
import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import type { WarSave } from "../proto/schema/CommonProto/RogueLike/WarSave.ts";
import type { WorldSave } from "../proto/schema/CommonProto/RogueLike/WorldSave.ts";
import type { SpmWarSaveSlotExtraData } from "../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import type { GridMarkData } from "../proto/schema/CommonProto/Structure/GridMarkData.ts";
import type { InstanceWarRule } from "../proto/schema/CommonProto/WarRule/InstanceWarRule.ts";
import type { TemplateWarRule } from "../proto/schema/CommonProto/WarRule/TemplateWarRule.ts";
import type { SerialTile } from "../proto/schema/CommonProto/WarSerialization/SerialTile.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export interface UiListener<TData = undefined> {
    ui          : Egret_Egret.DisplayObject,
    callback    : (e: Egret_Egret.Event<TData>) => void,
    eventType?  : string,
    thisObject? : any,
}

export interface Point {
    x   : number;
    y   : number;
}
export interface Size {
    width   : number;
    height  : number;
}

export interface Rectangle {
    x       : number;
    y       : number;
    width   : number;
    height  : number;
}

export type TouchPoints = Map<number, Point>;

export interface RepairHpAndCost {
    hp      : number;
    cost    : number;
}

export interface WarMapTileViewData extends SerialTile {
    skinId  : Undefinable<number>;
}

export interface DecodedMapEditorData {
    slotIndex                   : number;
    reviewStatus                : number;
    reviewComment               : string | null;
    mapRawData                  : MapRawData | null;
    srcNormalMapIdForAddEvent   : number | null;
    dataTimestamp               : number | null;
    gridMarkData                : Undefinable<GridMarkData>;
}

export interface DecodedSpmWarSaveSlotData {
    slotIndex   : number;
    extraData   : SpmWarSaveSlotExtraData;
    warData     : SerialWar;
}

export interface DecodedRlwUserSave {
    worldSave   : WorldSave | null;
    warSave     : WarSave | null;
}

export type BaseWarRule = InstanceWarRule | TemplateWarRule;

export interface ReplayCheckpointInfo {
    checkpointId    : number;
    nextOperationId : number;
    turnIndex       : number;
    playerIndex     : number;
}

export type ReplayCheckpointData = {
    warData         : Uint8Array;
    nextOperationId : number;
};

export type PlayerInfo = {
    playerIndex         : number;
    teamIndex           : number;
    isAi                : boolean;
    userId              : number | null;
    coId                : number | null;
    unitAndTileSkinId   : number | null;
    isReady             : boolean | null;
    isInTurn            : boolean | null;
    isDefeat            : boolean | null;
    restTimeToBoot      : number | null;
};

export interface PlayerInfo2 {
    skinId      : number;
    coId        : number;
    playerIndex : number;
    teamIndex   : Undefinable<number>;
    isAlive     : boolean;
    userId      : Undefinable<number>;
}

export interface MapSorter {
    sortType            : Maps_Constants.SortType;
    isAscending         : boolean;
}

export interface UserOnlineState {
    isOnline                : boolean;
    lastActivityTimestamp   : number;
}

 
export const enum UserWarHistoryType {
    RankStd,
    RankFow,
    Unranked,
}

export type Undefinable<T> = T | null | undefined;

export interface CustomError extends Error {
    isShown?    : boolean;
    errorCode?  : Utils_ClientErrorCode.ClientErrorCode;
}
