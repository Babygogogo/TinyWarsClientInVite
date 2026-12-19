import type {
    AuxiliaryTypes_AuxiliaryTypes,
    GameConfigs_GameConfig,
    GameModes_Constants,
    Wars_Constants,
} from "../internal.ts";
import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import type { WarEventFullData } from "../proto/schema/CommonProto/WarEvent/WarEventFullData.ts";
import type { InstanceWarRule } from "../proto/schema/CommonProto/WarRule/InstanceWarRule.ts";
import type { SerialPlayer } from "../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export interface WarBasicSettingsItemData {
    settingsType        : Wars_Constants.BasicSettingsTypeId;
    currentValue        : number | string | null;
    instanceWarRule     : InstanceWarRule;
    gameConfig          : GameConfigs_GameConfig.GameConfig;
    warEventFullData    : AuxiliaryTypes_AuxiliaryTypes.Undefinable<WarEventFullData>;
    callbackOnModify    : ((newValue: string | number | null) => void) | null;
}

export type WarBasicSettingsPageData = {
    dataArrayForListSettings    : WarBasicSettingsItemData[];
} | null;

export type WarAdvancedSettingsPageData = {
    canModify       : boolean;
    instanceWarRule : InstanceWarRule;
    gameModeId      : GameModes_Constants.ModeId;
    gcData          : GameConfigs_GameConfig.GameConfig;
} | null;

export type WarPlayerInfoPageData = {
    gameConfig              : GameConfigs_GameConfig.GameConfig;
    playersCountUnneutral   : number;
    enterTurnTime           : number | null;
    roomOwnerPlayerIndex    : number | null;
    isReplay                : boolean;
    playerInfoArray         : AuxiliaryTypes_AuxiliaryTypes.PlayerInfo[];
    callbackOnAddDummy      : ((playerIndex: number) => void) | null;
    callbackOnChangeDummy   : ((playerIndex: number) => void) | null;
    callbackOnExitRoom      : (() => void) | null;
    callbackOnDeletePlayer  : ((playerIndex: number, forbidReentrance: boolean) => void) | null;
} | null;

export type WarMapInfoPageData = {
    warInfo?    : {
        warData             : SerialWar;
        showInitialWarData  : boolean;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    };
    mapInfo?    : {
        hasFog              : boolean | null;
        mapRawData          : MapRawData;
        gameConfig          : GameConfigs_GameConfig.GameConfig;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    };
} | null;
