import {
    AppSessions_LocalSettingsStore,
    Geometries_Constants,
    Geometries_Utils_BoardViewTransform,
    Helpers_Cookies,
    Helpers_Gzip,
    Helpers_Misc,
    Lang_Constants,
    Lang_Utils,
    LocalData_IndexedDbAccessor,
    LocalData_Utils,
    Logger,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internal.ts";
import { CcrRoomStaticInfo } from "../proto/schema/CommonProto/CoopCustomRoom/CcrRoomStaticInfo.ts";
import { MapEditorData } from "../proto/schema/CommonProto/Map/MapEditorData.ts";
import { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import { NormalMapBriefData } from "../proto/schema/CommonProto/Map/NormalMapBriefData.ts";
import { McrRoomStaticInfo } from "../proto/schema/CommonProto/MultiCustomRoom/McrRoomStaticInfo.ts";
import { MfrRoomStaticInfo } from "../proto/schema/CommonProto/MultiFreeRoom/MfrRoomStaticInfo.ts";
import { MpwWarProgressInfo } from "../proto/schema/CommonProto/MultiPlayerWar/MpwWarProgressInfo.ts";
import { MpwWarSettings } from "../proto/schema/CommonProto/MultiPlayerWar/MpwWarSettings.ts";
import { S as MpwCommonGetUnitStatisticsResponse } from "../proto/schema/CommonProto/NetMessage/MsgMpwCommonGetUnitStatistics/S.ts";
import { S as RlwGetUserSaveFullDataResponse } from "../proto/schema/CommonProto/NetMessage/MsgRlwGetUserSaveFullData/S.ts";
import { ReplayInfo } from "../proto/schema/CommonProto/Replay/ReplayInfo.ts";
import { SpmWarSaveSlotExtraData } from "../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import { SpmWarSaveSlotFullData } from "../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotFullData.ts";
import { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

const KEY_ACCOUNT                               = "Account";
const LEGACY_KEY_PASSWORD                       = "Password";
const LEGACY_KEY_REMEMBER_PASSWORD              = "RememberPassword";
const KEY_SAVED_SESSION_TOKEN                   = "SavedSessionToken";
const KEY_SAVED_SESSION_ACCOUNT                 = "SavedSessionAccount";
const KEY_REMEMBER_SESSION                      = "RememberSession";
const KEY_SILENT_LOGIN_TOKEN                    = "SilentLoginToken";
const KEY_LANGUAGE                              = "Language";
const KEY_SCREEN_ORIENTATION                    = "ScreenOrientation";
const KEY_SHOW_TILE_ANIMATION                   = "ShowTileAnimation";
const KEY_SHOW_UNIT_ANIMATION                   = "ShowUnitAnimation";
const KEY_SHOW_WEATHER_ANIMATION                = "ShowWeatherAnimation";
const KEY_SHOW_MAP_EDITOR_AUTO_ADJUST_TOGGLE    = "ShowMapEditorAutoAdjustToggle";
const KEY_SHOW_EXPORT_MAP_CACHE_POPUP           = "ShowExportMapCachePopup";
// const KEY_MAP_RAW_DATA_PREFIX                   = "MapRawData_";
const KEY_SOUND_MAIN_MUTE                       = "SoundMainMute";
const KEY_SOUND_MAIN_VOLUME                     = "SoundMainVolume";
const KEY_SOUND_BGM_MUTE                        = "SoundBgmMute";
const KEY_SOUND_BGM_VOLUME                      = "SoundBgmVolume";
const KEY_SOUND_EFFECT_MUTE                     = "SoundEffectMute";
const KEY_SOUND_EFFECT_VOLUME                   = "SoundEffectVolume";
const KEY_STAGE_SCALE                           = "StageScale";
// const KEY_STAGE_CAN_ROTATE                      = "StageCanRotate";
const KEY_AUTO_TOURNEY_NOTIFICATION             = "AutoTourneyNotification";
const KEY_REPLAY_PAUSE_TIME                     = "ReplayPauseTime";
const KEY_SHOW_REPLAY_TURN_START_POPUP          = "ShowReplayTurnStartPopup";
const KEY_MPW_OVERRIDING_SKIN_ID_ARRAY          = "MpwOverridingSkinIdArray";
const KEY_RW_OVERRIDING_SKIN_ID_ARRAY           = "RwOverridingSkinIdArray";
const KEY_MPW_BOARD_VIEW_TRANSFORM_ID           = "MpwBoardViewTransformId";
const KEY_RW_BOARD_VIEW_TRANSFORM_ID            = "RwBoardViewTransformId";
const KEY_SPW_BOARD_VIEW_TRANSFORM_ID           = "SpwBoardViewTransformId";

const VALUE_TRUE                    = "1";
const VALUE_FALSE                   = "0";
const DEFAULT_STAGE_SCALE           = 100;

export function init(): Promise<void> {
    purgeLegacyPassword();
    return LocalData_IndexedDbAccessor.initDatabase((database, context) => {
        Logger.warn(`IndexedDB onUpgradeNeeded triggered (v${context.oldVersion} -> v${context.newVersion ?? database.version}).`);
        LocalData_IndexedDbAccessor.applySchemaUpgrade(database, context, STORAGE_SCHEMA);
    });
}

export function setAccount(account: string): void {
    setValue(KEY_ACCOUNT, account);
}
export function getAccount(): string {
    return getString(KEY_ACCOUNT) ?? ``;
}

export function purgeLegacyPassword(): void {
    deleteValue(LEGACY_KEY_PASSWORD);
    deleteValue(LEGACY_KEY_REMEMBER_PASSWORD);
}

export function setSavedSessionToken(token: string): void {
    setValue(KEY_SAVED_SESSION_TOKEN, token);
}
export function getSavedSessionToken(): string | null {
    const value = getString(KEY_SAVED_SESSION_TOKEN);
    return (value == null) || (value.length === 0) ? null : value;
}
export function clearSavedSessionToken(): void {
    deleteValue(KEY_SAVED_SESSION_TOKEN);
}

export function setSavedSessionAccount(account: string): void {
    setValue(KEY_SAVED_SESSION_ACCOUNT, account);
}
export function getSavedSessionAccount(): string | null {
    const value = getString(KEY_SAVED_SESSION_ACCOUNT);
    return (value == null) || (value.length === 0) ? null : value;
}
export function clearSavedSessionAccount(): void {
    deleteValue(KEY_SAVED_SESSION_ACCOUNT);
}

export function getSavedSessionTokenStorageKey(): string {
    return LocalData_Utils.getKeyPrefix() + KEY_SAVED_SESSION_TOKEN;
}
export function getSavedSessionAccountStorageKey(): string {
    return LocalData_Utils.getKeyPrefix() + KEY_SAVED_SESSION_ACCOUNT;
}

export function setIsRememberSession(remember: boolean): void {
    setValue(KEY_REMEMBER_SESSION, remember ? VALUE_TRUE : VALUE_FALSE);
}
export function getIsRememberSession(): boolean {
    const value = getString(KEY_REMEMBER_SESSION);
    return (value == null) || (value === VALUE_TRUE);
}

export function setSilentLoginToken(token: string): void {
    setValue(KEY_SILENT_LOGIN_TOKEN, token);
}
export function getSilentLoginToken(): string | null {
    return getString(KEY_SILENT_LOGIN_TOKEN);
}
export function clearSilentLoginToken(): void {
    deleteValue(KEY_SILENT_LOGIN_TOKEN);
}

export function setLanguageType(language: Lang_Constants.LanguageType): void {
    setValue(KEY_LANGUAGE, "" + language);
}
export function getLanguageType(): Lang_Constants.LanguageType {
    const t = getInt(KEY_LANGUAGE);
    if ((t != null) && (Lang_Utils.checkIsValidLanguageType(t))) {
        return t;
    } else {
        return Lang_Constants.LanguageType.English;
    }
}

export function syncGlobalSettingsToStore(): void {
    AppSessions_LocalSettingsStore.hydrate({
        audio : {
            isMainMute   : getIsSoundMainMute(),
            mainVolume   : getSoundMainVolume(),
            isBgmMute    : getIsSoundBgmMute(),
            bgmVolume    : getSoundBgmVolume(),
            isEffectMute : getIsSoundEffectMute(),
            effectVolume : getSoundEffectVolume(),
        },
        graphics : {
            showTileAnimation    : getShowTileAnimation(),
            showUnitAnimation    : getShowUnitAnimation(),
            showWeatherAnimation : getShowWeatherAnimation(),
        },
        replay : {
            pauseTime            : getReplayPauseTime(),
            isShowTurnStartPopup : getIsShowReplayTurnStartPopup(),
        },
        mapEditor : {
            showAutoAdjustToggle    : getShowMapEditorAutoAdjustToggle(),
            showExportMapCachePopup : getShowExportMapCachePopup(),
        },
        display : {
            screenOrientation : getScreenOrientation(),
            stageScale        : getStageScale(),
        },
    });
}

export function getScreenOrientation(): number {
    return getInt(KEY_SCREEN_ORIENTATION) ?? 0;
}
export function setScreenRotation(orientation: number): void {
    setValue(KEY_SCREEN_ORIENTATION, `${orientation}`);
    AppSessions_LocalSettingsStore.updateSlices({ display : { screenOrientation : orientation } });
}

export function setShowTileAnimation(show: boolean): void {
    setValue(KEY_SHOW_TILE_ANIMATION, show ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ graphics : { showTileAnimation : show } });
}
export function getShowTileAnimation(): boolean {
    const data = getString(KEY_SHOW_TILE_ANIMATION);
    return (data == null) || (data === VALUE_TRUE);
}

export function setShowUnitAnimation(show: boolean): void {
    setValue(KEY_SHOW_UNIT_ANIMATION, show ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ graphics : { showUnitAnimation : show } });
}
export function getShowUnitAnimation(): boolean {
    const data = getString(KEY_SHOW_UNIT_ANIMATION);
    return (data == null) || (data === VALUE_TRUE);
}

export function setShowWeatherAnimation(show: boolean): void {
    setValue(KEY_SHOW_WEATHER_ANIMATION, show ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ graphics : { showWeatherAnimation : show } });
}
export function getShowWeatherAnimation(): boolean {
    const data = getString(KEY_SHOW_WEATHER_ANIMATION);
    return (data == null) || (data === VALUE_TRUE);
}

export function setShowMapEditorAutoAdjustToggle(show: boolean): void {
    setValue(KEY_SHOW_MAP_EDITOR_AUTO_ADJUST_TOGGLE, show ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ mapEditor : { showAutoAdjustToggle : show } });
}
export function getShowMapEditorAutoAdjustToggle(): boolean {
    const data = getString(KEY_SHOW_MAP_EDITOR_AUTO_ADJUST_TOGGLE);
    return (data == null) || (data === VALUE_TRUE);
}

export function setShowExportMapCachePopup(show: boolean): void {
    setValue(KEY_SHOW_EXPORT_MAP_CACHE_POPUP, show ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ mapEditor : { showExportMapCachePopup : show } });
}
export function getShowExportMapCachePopup(): boolean {
    const data = getString(KEY_SHOW_EXPORT_MAP_CACHE_POPUP);
    return (data == null) || (data === VALUE_TRUE);
}

export function setIsSoundMainMute(isMute: boolean): void {
    setValue(KEY_SOUND_MAIN_MUTE, isMute ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ audio : { isMainMute : isMute } });
}
export function getIsSoundMainMute(): boolean {
    return getString(KEY_SOUND_MAIN_MUTE) == VALUE_TRUE;
}

export function setSoundMainVolume(volume: number): void {
    setValue(KEY_SOUND_MAIN_VOLUME, `${volume}`);
    AppSessions_LocalSettingsStore.updateSlices({ audio : { mainVolume : volume } });
}
export function getSoundMainVolume(): number {
    const volume = getFloat(KEY_SOUND_MAIN_VOLUME);
    return (volume != null) && (volume >= 0) && (volume <= 1) ? volume : 0.25;
}

export function setIsSoundBgmMute(isMute: boolean): void {
    setValue(KEY_SOUND_BGM_MUTE, isMute ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ audio : { isBgmMute : isMute } });
}
export function getIsSoundBgmMute(): boolean {
    return getString(KEY_SOUND_BGM_MUTE) == VALUE_TRUE;
}

export function setSoundBgmVolume(volume: number): void {
    setValue(KEY_SOUND_BGM_VOLUME, `${volume}`);
    AppSessions_LocalSettingsStore.updateSlices({ audio : { bgmVolume : volume } });
}
export function getSoundBgmVolume(): number {
    const volume = getFloat(KEY_SOUND_BGM_VOLUME);
    return (volume != null) && (volume >= 0) && (volume <= 1) ? volume : 1;
}

export function setIsSoundEffectMute(isMute: boolean): void {
    setValue(KEY_SOUND_EFFECT_MUTE, isMute ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ audio : { isEffectMute : isMute } });
}
export function getIsSoundEffectMute(): boolean {
    return getString(KEY_SOUND_EFFECT_MUTE) == VALUE_TRUE;
}

export function setSoundEffectVolume(volume: number): void {
    setValue(KEY_SOUND_EFFECT_VOLUME, `${volume}`);
    AppSessions_LocalSettingsStore.updateSlices({ audio : { effectVolume : volume } });
}
export function getSoundEffectVolume(): number {
    const volume = getFloat(KEY_SOUND_EFFECT_VOLUME);
    return (volume != null) && (volume >= 0) && (volume <= 1) ? volume : 1;
}

export function setStageScale(scale: number): void {
    setValue(KEY_STAGE_SCALE, `${scale}`);
    AppSessions_LocalSettingsStore.updateSlices({ display : { stageScale : scale } });
}
export function getStageScale(): number {
    return getInt(KEY_STAGE_SCALE) || DEFAULT_STAGE_SCALE;
}

export function setIsAutoTourneyNotified(tourneyId: number, isNotified: boolean): void {
    setValue(`${KEY_AUTO_TOURNEY_NOTIFICATION}${tourneyId}`, isNotified ? VALUE_TRUE : VALUE_FALSE);
}
export function getIsAutoTourneyNotified(tourneyId: number): boolean {
    return getString(`${KEY_AUTO_TOURNEY_NOTIFICATION}${tourneyId}`) === VALUE_TRUE;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export function setReplayPauseTime(pauseTime: number): void {
    setValue(KEY_REPLAY_PAUSE_TIME, `${pauseTime}`);
    AppSessions_LocalSettingsStore.updateSlices({ replay : { pauseTime : pauseTime } });
}
export function getReplayPauseTime(): number {
    return getInt(KEY_REPLAY_PAUSE_TIME) ?? 500;
}

export function getIsShowReplayTurnStartPopup(): boolean {
    return getString(KEY_SHOW_REPLAY_TURN_START_POPUP) !== VALUE_FALSE;
}
export function setIsShowReplayTurnStartPopup(isShow: boolean): void {
    setValue(KEY_SHOW_REPLAY_TURN_START_POPUP, isShow ? VALUE_TRUE : VALUE_FALSE);
    AppSessions_LocalSettingsStore.updateSlices({ replay : { isShowTurnStartPopup : isShow } });
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export function getMpwOverridingSkinIdArray(warId: number): number[] | undefined {
    const str = getString(`${KEY_MPW_OVERRIDING_SKIN_ID_ARRAY}${warId}`);
    return !str ? undefined : str.split(`,`).map(v => parseInt(v));
}
export function setMpwOverridingSkinIdArray(warId: number, skinIdArray: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>): void {
    setValue(`${KEY_MPW_OVERRIDING_SKIN_ID_ARRAY}${warId}`, skinIdArray?.join(`,`) ?? ``);
}

export function getRwOverridingSkinIdArray(replayId: number): number[] | undefined {
    const str = getString(`${KEY_RW_OVERRIDING_SKIN_ID_ARRAY}${replayId}`);
    return !str ? undefined : str.split(`,`).map(v => parseInt(v));
}
export function setRwOverridingSkinIdArray(replayId: number, skinIdArray: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>): void {
    setValue(`${KEY_RW_OVERRIDING_SKIN_ID_ARRAY}${replayId}`, skinIdArray?.join(`,`) ?? ``);
}

export function getMpwBoardViewTransformId(warId: number): Geometries_Constants.BoardViewTransformId {
    return getBoardViewTransformId(`${KEY_MPW_BOARD_VIEW_TRANSFORM_ID}_${warId}`);
}
export function setMpwBoardViewTransformId(warId: number, transformId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Geometries_Constants.BoardViewTransformId>): void {
    setBoardViewTransformId(`${KEY_MPW_BOARD_VIEW_TRANSFORM_ID}_${warId}`, transformId);
}

export function getRwBoardViewTransformId(replayId: number): Geometries_Constants.BoardViewTransformId {
    return getBoardViewTransformId(`${KEY_RW_BOARD_VIEW_TRANSFORM_ID}_${replayId}`);
}
export function setRwBoardViewTransformId(replayId: number, transformId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Geometries_Constants.BoardViewTransformId>): void {
    setBoardViewTransformId(`${KEY_RW_BOARD_VIEW_TRANSFORM_ID}_${replayId}`, transformId);
}

export function getSpwBoardViewTransformId(userId: number, slotIndex: number): Geometries_Constants.BoardViewTransformId {
    return getBoardViewTransformId(`${KEY_SPW_BOARD_VIEW_TRANSFORM_ID}_${userId}_${slotIndex}`);
}
export function setSpwBoardViewTransformId(userId: number, slotIndex: number, transformId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Geometries_Constants.BoardViewTransformId>): void {
    setBoardViewTransformId(`${KEY_SPW_BOARD_VIEW_TRANSFORM_ID}_${userId}_${slotIndex}`, transformId);
}

function getBoardViewTransformId(key: string): Geometries_Constants.BoardViewTransformId {
    const value = getInt(key);
    return (value != null) && (Geometries_Utils_BoardViewTransform.checkIsValidBoardViewTransformId(value))
        ? value
        : Geometries_Constants.BoardViewTransformId.Identity;
}
function setBoardViewTransformId(key: string, transformId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Geometries_Constants.BoardViewTransformId>): void {
    if ((transformId == null)                                                           ||
        (!Geometries_Utils_BoardViewTransform.checkIsValidBoardViewTransformId(transformId))  ||
        (transformId === Geometries_Constants.BoardViewTransformId.Identity)
    ) {
        deleteValue(key);
    } else {
        setValue(key, `${transformId}`);
    }
}

// export function setStageCanRotate(canRotate: boolean): void {
//     setValue(KEY_STAGE_CAN_ROTATE, canRotate ? VALUE_TRUE : VALUE_FALSE);
// }
// export function getStageCanRotate(): boolean {
//     const data = getString(KEY_STAGE_CAN_ROTATE);
//     return (data == null) || (data === VALUE_TRUE);
// }

export const StoreNormalMapBriefData = new LocalData_IndexedDbAccessor.Store1<number, NormalMapBriefData, Uint8Array>({
    storeName : "NormalMapBriefData",
    encode    : mapBriefData  => Helpers_Gzip.compress(mapBriefData.encode()),
    decode    : encodedData   => NormalMapBriefData.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreNormalMapRawData = new LocalData_IndexedDbAccessor.Store1<number, MapRawData, Uint8Array>({
    storeName : "NormalMapRawData",
    encode    : mapRawData    => Helpers_Gzip.compress(mapRawData.encode()),
    decode    : encodedData   => MapRawData.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMpmFullReplayData = new LocalData_IndexedDbAccessor.Store1<number, SerialWar, Uint8Array>({
    storeName : "MpmFullReplayData",
    encode    : replayData    => Helpers_Gzip.compress(replayData.encode()),
    decode    : encodedData   => SerialWar.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMpmFullReplayInfo = new LocalData_IndexedDbAccessor.Store1<number, ReplayInfo, Uint8Array>({
    storeName : "MpmFullReplayInfo",
    encode    : replayInfo    => Helpers_Gzip.compress(replayInfo.encode()),
    decode    : encodedData   => ReplayInfo.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreSpmReplayData = new LocalData_IndexedDbAccessor.Store1<number, SerialWar, Uint8Array>({
    storeName : "SpmReplayData",
    encode    : replayData    => Helpers_Gzip.compress(replayData.encode()),
    decode    : encodedData   => SerialWar.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMcrRoomStaticInfo = new LocalData_IndexedDbAccessor.Store1<number, McrRoomStaticInfo, Uint8Array>({
    storeName : "McrRoomStaticInfo",
    encode    : info          => Helpers_Gzip.compress(info.encode()),
    decode    : encodedData   => McrRoomStaticInfo.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreCcrRoomStaticInfo = new LocalData_IndexedDbAccessor.Store1<number, CcrRoomStaticInfo, Uint8Array>({
    storeName : "CcrRoomStaticInfo",
    encode    : info          => Helpers_Gzip.compress(info.encode()),
    decode    : encodedData   => CcrRoomStaticInfo.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMfrRoomStaticInfo = new LocalData_IndexedDbAccessor.Store1<number, MfrRoomStaticInfo, Uint8Array>({
    storeName : "MfrRoomStaticInfo",
    encode    : info          => Helpers_Gzip.compress(info.encode()),
    decode    : encodedData   => MfrRoomStaticInfo.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMpwWarSettings = new LocalData_IndexedDbAccessor.Store1<number, MpwWarSettings, Uint8Array>({
    storeName : "MpwWarSettings",
    encode    : info          => Helpers_Gzip.compress(info.encode()),
    decode    : encodedData   => MpwWarSettings.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMpwWarProgressInfo = new LocalData_IndexedDbAccessor.Store1<number, MpwWarProgressInfo, Uint8Array>({
    storeName : "MpwWarProgressInfo",
    encode    : info          => Helpers_Gzip.compress(info.encode()),
    decode    : encodedData   => MpwWarProgressInfo.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreSpmWarSaveSlotFullData = new LocalData_IndexedDbAccessor.Store2<AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData, Uint8Array>({   // userId, slotIndex
    storeName : "SpmWarSaveSlotFullData",
    encode    : data => Helpers_Gzip.compress(SpmWarSaveSlotFullData.fromJson({
        slotIndex         : data.slotIndex,
        compressedWarData : Helpers_Gzip.compress(data.warData.encode()),
        encodedExtraData  : data.extraData.encode(),
    }).encode()),
    decode : encodedData => {
        const data = SpmWarSaveSlotFullData.decode(Helpers_Gzip.decompress(encodedData));
        return {
            slotIndex : data.getSlotIndex() ?? 0,
            warData   : SerialWar.decode(Helpers_Gzip.decompress(Helpers_Misc.getExisted(data.getCompressedWarData()))),
            extraData : SpmWarSaveSlotExtraData.decode(Helpers_Misc.getExisted(data.getEncodedExtraData())),
        };
    },
});
export const StoreMeFullData = new LocalData_IndexedDbAccessor.Store2<AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData, Uint8Array>({    // userId, slotIndex
    storeName : "MeFullData",
    encode    : data => Helpers_Gzip.compress(MapEditorData.fromJson({
        slotIndex                 : data.slotIndex,
        reviewComment             : data.reviewComment,
        reviewStatus              : data.reviewStatus,
        encodedMapRawData         : data.mapRawData?.encode(),
        dataTimestamp             : data.dataTimestamp,
        srcNormalMapIdForAddEvent : data.srcNormalMapIdForAddEvent,
        gridMarkData              : data.gridMarkData?.toJson(),
    }).encode()),
    decode : encodedData => {
        const data              = MapEditorData.decode(Helpers_Gzip.decompress(encodedData));
        const encodedMapRawData = data.getEncodedMapRawData();
        return {
            slotIndex                 : data.getSlotIndex(),
            reviewComment             : data.getReviewComment() ?? null,
            reviewStatus              : data.getReviewStatus(),
            mapRawData                : encodedMapRawData ? MapRawData.decode(encodedMapRawData) : null,
            dataTimestamp             : data.getDataTimestamp(),
            srcNormalMapIdForAddEvent : data.getSrcNormalMapIdForAddEvent() ?? null,
            gridMarkData              : data.getGridMarkData(),
        };
    },
});
export const StoreCampaignMapRawData = new LocalData_IndexedDbAccessor.Store2<MapRawData, Uint8Array>({
    storeName : "CampaignMapRawData",
    encode    : mapRawData    => Helpers_Gzip.compress(mapRawData.encode()),
    decode    : encodedData   => MapRawData.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreRlwMapRawData = new LocalData_IndexedDbAccessor.Store2<MapRawData, Uint8Array>({
    storeName : "RlwMapRawData",
    encode    : mapRawData    => Helpers_Gzip.compress(mapRawData.encode()),
    decode    : encodedData   => MapRawData.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreRlwUserSave = new LocalData_IndexedDbAccessor.Store1<number, AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave, Uint8Array>({
    storeName : "RlwUserSave",
    encode    : data => Helpers_Gzip.compress(RlwGetUserSaveFullDataResponse.fromJson({
        worldSave : data.worldSave?.toJson(),
        warSave   : data.warSave?.toJson(),
    }).encode()),
    decode : encodedData => {
        const data = RlwGetUserSaveFullDataResponse.decode(Helpers_Gzip.decompress(encodedData));
        return {
            worldSave : data.getWorldSave() ?? null,
            warSave   : data.getWarSave() ?? null,
        };
    },
});
export const StoreMpwHalfwayReplayData = new LocalData_IndexedDbAccessor.Store2<SerialWar, Uint8Array>({ // userId, warId
    storeName : "MpwHalfwayReplayData",
    encode    : warData       => Helpers_Gzip.compress(warData.encode()),
    decode    : encodedData   => SerialWar.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMpwWatchWarData = new LocalData_IndexedDbAccessor.Store2<SerialWar, Uint8Array>({ // userId, warId
    storeName : "MpwWatchWarData",
    encode    : warData       => Helpers_Gzip.compress(warData.encode()),
    decode    : encodedData   => SerialWar.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMpwOngoingWarData = new LocalData_IndexedDbAccessor.Store2<SerialWar, Uint8Array>({ // userId, warId
    storeName : "MpwOngoingWarData",
    encode    : warData       => Helpers_Gzip.compress(warData.encode()),
    decode    : encodedData   => SerialWar.decode(Helpers_Gzip.decompress(encodedData)),
});
export const StoreMpwUnitStatistics = new LocalData_IndexedDbAccessor.Store2<MpwCommonGetUnitStatisticsResponse, Uint8Array>({   // userId, warId
    storeName : "MpwUnitStatistics",
    encode    : warData       => Helpers_Gzip.compress(warData.encode()),
    decode    : encodedData   => MpwCommonGetUnitStatisticsResponse.decode(Helpers_Gzip.decompress(encodedData)),
});

export interface CachedGameConfigData {
    readonly sha256   : string;
    readonly rawBytes : Uint8Array;
}

export interface EncodedCachedGameConfigData {
    readonly sha256          : string;
    readonly compressedBytes : Uint8Array;
}

function isUint8Array(value: unknown): value is Uint8Array {
    return (value instanceof Uint8Array)
        || (Object.prototype.toString.call(value) === "[object Uint8Array]");
}

export const StoreGameConfig = new LocalData_IndexedDbAccessor.Store1<string, CachedGameConfigData, EncodedCachedGameConfigData>({
    storeName : "GameConfig",
    encode    : data => ({
        sha256          : data.sha256,
        compressedBytes : Helpers_Gzip.compress(data.rawBytes),
    }),
    decode : encoded => {
        if (
            (encoded == null)
            || (typeof encoded !== "object")
            || (typeof encoded.sha256 !== "string")
            || (!isUint8Array(encoded.compressedBytes))
        ) {
            throw new Error("Invalid cached GameConfig record.");
        }
        const rawBytes = Helpers_Gzip.decompress(encoded.compressedBytes);
        if (!isUint8Array(rawBytes)) {
            throw new Error("Invalid decompressed GameConfig bytes.");
        }
        return {
            sha256   : encoded.sha256,
            rawBytes : rawBytes,
        };
    },
});

const STORAGE_SCHEMA: LocalData_IndexedDbAccessor.IndexedDbSchemaDefinition = {
    stores : [
        StoreNormalMapBriefData,
        StoreNormalMapRawData,
        StoreMpmFullReplayInfo,
        StoreMpmFullReplayData,
        StoreSpmReplayData,
        StoreSpmWarSaveSlotFullData,
        StoreMeFullData,
        StoreCampaignMapRawData,
        StoreRlwMapRawData,
        StoreRlwUserSave,
        StoreMcrRoomStaticInfo,
        StoreCcrRoomStaticInfo,
        StoreMfrRoomStaticInfo,
        StoreMpwWarSettings,
        StoreMpwWarProgressInfo,
        StoreMpwHalfwayReplayData,
        StoreMpwWatchWarData,
        StoreMpwOngoingWarData,
        StoreMpwUnitStatistics,
        StoreGameConfig,
    ],
    migrations : [],
};

function getNativeLocalStorage(): Storage | null {
    if ((typeof window !== "undefined") && (window.localStorage != null)) {
        return window.localStorage;
    }
    if ((typeof globalThis.localStorage !== "undefined") && (globalThis.localStorage != null)) {
        return globalThis.localStorage;
    }
    return null;
}

function setValue(key: string, value: string): void {
    key = LocalData_Utils.getKeyPrefix() + key;
    try {
        const storage = getNativeLocalStorage();
        if (storage == null) {
            Helpers_Cookies.setValue(key, value);
        } else {
            storage.setItem(key, value);
        }
    } catch {
        Helpers_Cookies.setValue(key, value);
    }
}
function deleteValue(key: string): void {
    key = LocalData_Utils.getKeyPrefix() + key;
    try {
        const storage = getNativeLocalStorage();
        if (storage == null) {
            Helpers_Cookies.removeValue(key);
        } else {
            storage.removeItem(key);
        }
    } catch {
        Helpers_Cookies.removeValue(key);
    }
}
function getInt(key: string): number | null {
    key = LocalData_Utils.getKeyPrefix() + key;
    try {
        const storage = getNativeLocalStorage();
        if (storage == null) {
            return Helpers_Cookies.getInt(key);
        }
        const value = storage.getItem(key);
        const i = value == null ? NaN : parseInt(value);
        return isNaN(i) ? null : i;
    } catch {
        return Helpers_Cookies.getInt(key);
    }
}
function getFloat(key: string): number | null {
    key = LocalData_Utils.getKeyPrefix() + key;
    try {
        const storage = getNativeLocalStorage();
        if (storage == null) {
            return Helpers_Cookies.getFloat(key);
        }
        const value = storage.getItem(key);
        const f = value == null ? NaN : parseFloat(value);
        return isNaN(f) ? null : f;
    } catch {
        return Helpers_Cookies.getFloat(key);
    }
}
function getString(key: string): string | null {
    key = LocalData_Utils.getKeyPrefix() + key;
    try {
        const storage = getNativeLocalStorage();
        if (storage == null) {
            return Helpers_Cookies.getString(key);
        }
        return storage.getItem(key);
    } catch {
        return Helpers_Cookies.getString(key);
    }
}
