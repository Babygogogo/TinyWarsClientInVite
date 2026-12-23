import {
    AuxiliaryTypes_MapSize,
    AuxiliaryTypes_ReplayFilter,
    Helpers_GameFlow,
    Helpers_Misc,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    Maps_Constants,
    Maps_Utils_MapRawData,
    NormalMap_Model_NormalMapModel,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    Users_Model,
    Users_Proxy,
    type ReplayWar_Types,
} from "../internal.ts";
import { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import type { LanguageText } from "../proto/schema/CommonProto/Structure/LanguageText.ts";

export interface MapPreviewMeta {
    readonly title          : string;
    readonly normalMapId    : number | null;
    readonly designerUserId : number | null;
    readonly canPlay        : boolean;
    readonly userRating     : number | null;
}

export interface MapPreviewActionsRuntimeAdapter {
    getNormalMapRawData        : (normalMapId: number) => Promise<MapRawData | null>;
    getServerTimestamp         : () => number;
    getMapRawDataErrorCode     : (mapRawData: MapRawData) => Promise<number>;
    getUserMapRating           : (normalMapId: number) => number | null;
    reqUserSetMapRating        : (normalMapId: number, rating: number) => void;
    reqMeSubmitNormalMap       : (params: Parameters<typeof MapEditor_Models_MeProxy.reqMeSubmitNormalMap>[0]) => void;
    getMapEditorData           : (slotIndex: number) => ReturnType<typeof MapEditor_Models_MeModel.getMapEditorData>;
    checkAndCreateSimulation   : (mapRawData: MapRawData) => Promise<void>;
    checkAndCreateMultiFreeWar : (mapRawData: MapRawData) => Promise<void>;
    gotoRwReplayListPanel      : (openData: ReplayWar_Types.ReplayListOpenData) => void;
    gotoMapEditorWar           : (params: Parameters<typeof Helpers_GameFlow.gotoMapEditorWar>[0]) => Promise<void>;
    getText                    : (textType: Lang_TextType.TextType) => string;
    getLanguageText            : (textArray: LanguageText[]) => string | null;
}

const _defaultRuntimeAdapter: MapPreviewActionsRuntimeAdapter = {
    getNormalMapRawData    : async normalMapId => (await NormalMap_Model_NormalMapModel.getRawData(normalMapId)) ?? null,
    getServerTimestamp     : () => Timer_TimerModel.getServerTimestamp(),
    getMapRawDataErrorCode : mapRawData => Maps_Utils_MapRawData.getErrorCode({
        mapRawData                       : mapRawData,
        allowRedundantWarEvents          : false,
        allowRedundantMapSimpleDialogues : false,
    }),
    getUserMapRating           : normalMapId => Users_Model.getMapRating(normalMapId) ?? null,
    reqUserSetMapRating        : (normalMapId, rating) => Users_Proxy.reqUserSetMapRating(normalMapId, rating),
    reqMeSubmitNormalMap       : params => MapEditor_Models_MeProxy.reqMeSubmitNormalMap(params),
    getMapEditorData           : slotIndex => MapEditor_Models_MeModel.getMapEditorData(slotIndex),
    checkAndCreateSimulation   : mapRawData => Helpers_GameFlow.checkAndCreateSimulation(mapRawData, null),
    checkAndCreateMultiFreeWar : mapRawData => Helpers_GameFlow.checkAndCreateMultiFreeWar(mapRawData),
    gotoRwReplayListPanel      : openData => Helpers_GameFlow.gotoRwReplayListPanel(openData),
    gotoMapEditorWar           : params => Helpers_GameFlow.gotoMapEditorWar(params),
    getText                    : textType => Lang_Utils.getText(textType),
    getLanguageText            : textArray => Lang_Utils.getLanguageText({ textArray : textArray }) ?? null,
};

let _runtimeAdapter: MapPreviewActionsRuntimeAdapter = _defaultRuntimeAdapter;

export async function generateRevisedMapRawData(source: UiBridges_AppUiBridge.ShowMapOptions): Promise<MapRawData | null> {
    {
        const mapInfo = source.mapInfo;
        if (mapInfo) {
            return mapInfo.mapRawData.clone();
        }
    }

    {
        const warInfo = source.warInfo;
        if (warInfo) {
            const warData                = warInfo.warData.clone();
            const normalMapId            = Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(warData);
            const mapRawData             = normalMapId == null ? null : await _runtimeAdapter.getNormalMapRawData(normalMapId);
            const instanceWarRule        = warData.getSettingsForCommon()?.getInstanceWarRule();
            const warEventFullData       = instanceWarRule?.getWarEventFullData();
            const mapSimpleDialogueArray = instanceWarRule?.getMapSimpleDialogueArray();
            const field                  = warData.getField();
            const tileMap                = field?.getTileMap();
            const unitMap                = field?.getUnitMap();
            const mapSize                = AuxiliaryTypes_MapSize.MapSize.createWithSerialTileMap(tileMap);
            const timestamp              = _runtimeAdapter.getServerTimestamp();

            return MapRawData.fromJson({
                normalMapId           : null,
                designerName          : mapRawData?.getDesignerName(),
                designerUserId        : mapRawData?.getDesignerUserId(),
                mapNameArray          : mapRawData?.getMapNameArray().map(v => v.toJson()) ?? [],
                mapWidth              : mapSize.getWidth(),
                mapHeight             : mapSize.getHeight(),
                playersCountUnneutral : (warData.getPlayerManager()?.getPlayers()?.length ?? 0) - 1,
                modifiedTime          : timestamp,
                campaignMapData       : null,
                rogueLikeMapData      : null,
                tileDataArray         : tileMap?.getTiles().map(v => v.toJson()) ?? [],
                unitDataArray         : unitMap?.getUnits().map(v => v.toJson()) ?? [],
                templateWarRuleArray  : [{
                    warEventIdArray          : warEventFullData?.getEventArray()?.map(v => v.getEventId()) ?? [],
                    ruleAvailability         : null,
                    ruleId                   : 0,
                    warRuleCommonData        : instanceWarRule?.getWarRuleCommonData()?.toJson(),
                    ruleNameArray            : instanceWarRule?.getRuleNameArray().map(v => v.toJson()) ?? [],
                    lastModifiedTimestamp    : timestamp,
                    mapSimpleDialogueIdArray : mapSimpleDialogueArray?.map(v => v.getDialogueId()) ?? [],
                    taskObjectiveIdArray     : [],
                }],
                warEventFullData       : warEventFullData?.toJson(),
                taskObjectiveFullData  : instanceWarRule?.getTaskObjectiveFullData()?.toJson(),
                mapExtraText           : mapRawData?.getMapExtraText()?.toJson(),
                mapTagIdFlags          : mapRawData?.getMapTagIdFlags(),
                mapSimpleDialogueArray : mapSimpleDialogueArray?.map(v => v.toJson()) ?? [],
                tileCustomNameArray    : tileMap?.getTileCustomNameArray().map(v => v.toJson()) ?? [],
                unitCustomNameArray    : unitMap?.getUnitCustomNameArray().map(v => v.toJson()) ?? [],
            });
        }
    }

    return null;
}

export async function buildMapPreviewMeta(
    source: UiBridges_AppUiBridge.ShowMapOptions,
    revisedMapRawData: MapRawData | null,
): Promise<MapPreviewMeta> {
    let title = "";
    const mapInfo = source.mapInfo;
    if (mapInfo) {
        const mapRawData       = mapInfo.mapRawData;
        const campaignMapData  = mapRawData.getCampaignMapData();
        const rogueLikeMapData = mapRawData.getRogueLikeMapData();
        const mapName          = _runtimeAdapter.getLanguageText(mapRawData.getMapNameArray()) ?? "----";
        if (campaignMapData) {
            title = `${_runtimeAdapter.getText(Lang_TextType.TextType.B1135)} #${campaignMapData.getCampaignId()}-${campaignMapData.getCampaignMapId()} ${mapName}`;
        } else if (rogueLikeMapData) {
            title = `${_runtimeAdapter.getText(Lang_TextType.TextType.RlwCampaign)} #${rogueLikeMapData.getRlwCampaignId()}-${rogueLikeMapData.getLevelId()} ${mapName}`;
        } else {
            title = `#${mapRawData.getNormalMapId()} ${mapName}`;
        }
    }

    const normalMapId    = revisedMapRawData?.getNormalMapId() ?? null;
    const designerUserId = revisedMapRawData?.getDesignerUserId() ?? null;
    const canPlay        = (revisedMapRawData != null) && (!(await _runtimeAdapter.getMapRawDataErrorCode(revisedMapRawData)));
    const userRating     = normalMapId == null ? null : (_runtimeAdapter.getUserMapRating(normalMapId) ?? null);

    return {
        title          : title,
        normalMapId    : normalMapId,
        designerUserId : designerUserId,
        canPlay        : canPlay,
        userRating     : userRating,
    };
}

export function openDesignerProfile(designerUserId: number | null): void {
    if (designerUserId != null) {
        UiBridges_AppUiBridge.showUserInfo(designerUserId);
    }
}

export async function playPreviewMap(revisedMapRawData: MapRawData | null): Promise<boolean> {
    if ((revisedMapRawData == null) || (await _runtimeAdapter.getMapRawDataErrorCode(revisedMapRawData))) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        return false;
    }

    UiBridges_AppUiBridge.chooseSingleNumber({
        availableNumberArray : [1, 2],
        currentNumber        : 1,
        getTitleText         : () => _runtimeAdapter.getText(Lang_TextType.TextType.B0401),
        getNumberMainText    : num => {
            switch (num) {
                case 1  : return _runtimeAdapter.getText(Lang_TextType.TextType.B0325);
                case 2  : return _runtimeAdapter.getText(Lang_TextType.TextType.B0557);
                default : throw Helpers_Misc.newError(`Invalid num: ${num}`);
            }
        },
        callbackOnConfirm : num => {
            switch (num) {
                case 1  : return _runtimeAdapter.checkAndCreateSimulation(revisedMapRawData);
                case 2  : return _runtimeAdapter.checkAndCreateMultiFreeWar(revisedMapRawData);
                default : throw Helpers_Misc.newError(`Invalid num: ${num}`);
            }
        },
    });
    return true;
}

export function openMapReplays(normalMapId: number | null): void {
    if (normalMapId == null) {
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getContent : () => _runtimeAdapter.getText(Lang_TextType.TextType.A0952),
        callback   : () => _runtimeAdapter.gotoRwReplayListPanel({
            usePreviousFilter    : false,
            usePreviousPageIndex : false,
            filter               : new AuxiliaryTypes_ReplayFilter.ReplayFilter({
                normalMapId : normalMapId,
            }),
        }),
    });
}

export function ratePreviewMap(normalMapId: number | null): void {
    if (normalMapId == null) {
        return;
    }

    const minValue = Maps_Constants.Common.MinRating;
    const maxValue = Maps_Constants.Common.MaxRating;
    UiBridges_AppUiBridge.inputInteger({
        getTitle     : () => _runtimeAdapter.getText(Lang_TextType.TextType.B0363),
        currentValue : _runtimeAdapter.getUserMapRating(normalMapId) || 0,
        minValue     : minValue,
        maxValue     : maxValue,
        getHelpText  : () => _runtimeAdapter.getText(Lang_TextType.TextType.A0238),
        callback     : value => {
            _runtimeAdapter.reqUserSetMapRating(normalMapId, value);
        },
    });
}

export function requestEditPreviewMap(revisedMapRawData: MapRawData | null): void {
    const mapRawData = revisedMapRawData?.clone();
    if (!mapRawData) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0871);
        return;
    }

    for (const rule of mapRawData.getTemplateWarRuleArray()) {
        rule.getRuleAvailability()?.setCanMrw(false);
    }
    mapRawData.setCampaignMapData(null);
    mapRawData.setRogueLikeMapData(null);

    UiBridges_AppUiBridge.chooseSingleMapEditorSlot({
        currentSlotIndex     : 0,
        needConfirmOverwrite : true,
        needNonEmptySlot     : false,
        getHelpText          : null,
        getTitleText         : () => _runtimeAdapter.getText(Lang_TextType.TextType.B1454),
        callback             : slotIndex => _runtimeAdapter.reqMeSubmitNormalMap({
            slotIndex                 : slotIndex,
            mapRawData                : mapRawData,
            needReview                : false,
            srcNormalMapIdForAddEvent : null,
            gridMarkData              : null,
        }),
    });
}

export function confirmOpenSubmittedEditorSlot(slotIndex: number): void {
    UiBridges_AppUiBridge.showConfirm({
        getContent : () => _runtimeAdapter.getText(Lang_TextType.TextType.A0872),
        callback   : async () => {
            const mapEditorData             = await _runtimeAdapter.getMapEditorData(slotIndex);
            const srcNormalMapIdForAddEvent = mapEditorData?.srcNormalMapIdForAddEvent ?? null;
            if (srcNormalMapIdForAddEvent == null) {
                await _runtimeAdapter.gotoMapEditorWar({
                    mapRawData                : mapEditorData?.mapRawData,
                    slotIndex                 : slotIndex,
                    isReview                  : false,
                    srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                    gridMarkData              : mapEditorData?.gridMarkData,
                });
            } else {
                UiBridges_AppUiBridge.showConfirm({
                    getContent : () => _runtimeAdapter.getText(Lang_TextType.TextType.R0015),
                    callback   : () => _runtimeAdapter.gotoMapEditorWar({
                        mapRawData                : mapEditorData?.mapRawData,
                        slotIndex                 : slotIndex,
                        isReview                  : false,
                        srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                        gridMarkData              : mapEditorData?.gridMarkData,
                    }),
                });
            }
        },
    });
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Test helpers
////////////////////////////////////////////////////////////////////////////////////////////////////
export function setRuntimeAdapterForTest(adapter: Partial<MapPreviewActionsRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    _runtimeAdapter = _defaultRuntimeAdapter;
}
