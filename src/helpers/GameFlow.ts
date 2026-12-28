import {
    AppSessions_ActiveWarStore,
    AppSessions_AppCore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
    AppSessions_SessionDraftStore,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_RoomFilter,
    type AuxiliaryTypes_WarFilter,
    type BaseWar_Model_War,
    type CoopCustomRoom_Model_CcrRoomCreator,
    GameConfigs_Provider,
    type Geometries_Constants,
    HalfwayReplayWar_Model_HrwModel,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeMfwModel,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeSimModel,
    MapEditor_Models_MeWar,
    Maps_Constants,
    type MultiCustomRoom_Model_McrRoomCreator,
    MultiFreeRoom_Model_MfrRoomCreator,
    MultiPlayerWar_Model_MpwModel,
    ReplayWar_Model_RwModel,
    type ReplayWar_Types,
    RogueLike_Constants,
    RogueLike_Utils,
    type SingleCustomRoom_Model_ScrWarCreator,
    SinglePlayerWars_ProviderForDualWars,
    SinglePlayerWars_ProviderForUnifiedWar,
    type SingleRankRoom_Model_SrrWarCreator,
    Sounds_SoundPlayer,
    TestWar_Model_TwWar,
    UiBridges_AppUiBridge,
    UiBridges_BoardViewFactory,
    Users_Model,
    Utils_ClientErrorCode,
    WarOperations_AutoWarOpManager,
    WarTypes_Constants,
} from "../internal.ts";

import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import { SpmWarSaveSlotExtraData } from "../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import type { GridMarkData } from "../proto/schema/CommonProto/Structure/GridMarkData.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export function gotoLogin(): void {
    _unloadAllWars();

    AppSessions_NavigationStore.resetRoute({ type : "Login" }, { isLoginReset : true, force : true });

    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForLobby());
}
export function gotoLobby(): void {
    AppSessions_AppCore.markEnteredLobby();

    _unloadAllWars();
    AppSessions_NavigationStore.resetRoute({ type : "Lobby" }, { force : true });

    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForLobby());
}

export async function gotoMultiPlayerWar(data: SerialWar): Promise<void> {
    await UiBridges_BoardViewFactory.ensureBoardLoaded();
    const war = await MultiPlayerWar_Model_MpwModel.loadWar(data);
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    AppSessions_ActiveWarStore.setActiveWar({
        kind : "MultiPlayerWar",
        war  : war,
    });
    AppSessions_NavigationStore.resetRoute({
        type  : "MultiPlayerWar",
        warId : war.getWarId() ?? null,
    }, { force : true });

    Sounds_SoundPlayer.playCoBgmWithWar({
        war                            : war,
        force                          : true,
        coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });
}
export async function gotoReplayWar(warData: SerialWar, replayId: number): Promise<void> {
    await UiBridges_BoardViewFactory.ensureBoardLoaded();
    const war = await ReplayWar_Model_RwModel.loadWar(warData, replayId);
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    MultiPlayerWar_Model_MpwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    AppSessions_ActiveWarStore.setActiveWar({
        kind : "ReplayWar",
        war  : war,
    });
    AppSessions_NavigationStore.resetRoute({
        type     : "ReplayWar",
        replayId : replayId,
    }, { force : true });

    Sounds_SoundPlayer.playCoBgmWithWar({
        war                            : war,
        force                          : true,
        coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });
}
export async function gotoHalfwayReplayWar(warData: SerialWar): Promise<void> {
    await UiBridges_BoardViewFactory.ensureBoardLoaded();
    const war = await HalfwayReplayWar_Model_HrwModel.loadWar(warData);
    ReplayWar_Model_RwModel.unloadWar();
    MultiPlayerWar_Model_MpwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    AppSessions_ActiveWarStore.setActiveWar({
        kind : "HalfwayReplayWar",
        war  : war,
    });
    AppSessions_NavigationStore.resetRoute({
        type  : "HalfwayReplayWar",
        warId : war.getWarId() ?? null,
    }, { force : true });

    Sounds_SoundPlayer.playCoBgmWithWar({
        war                            : war,
        force                          : true,
        coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });
}
export async function gotoSinglePlayerWar({ warData, slotIndex, slotExtraData, overridingBgmCode, initialBoardViewTransformId }: {
    slotIndex                       : number | null;
    slotExtraData                   : SpmWarSaveSlotExtraData | null;
    warData                         : SerialWar;
    overridingBgmCode?              : number | null;
    initialBoardViewTransformId?    : Geometries_Constants.BoardViewTransformId | null;
}): Promise<void> {
    await UiBridges_BoardViewFactory.ensureBoardLoaded();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    const war = (warData.getSettingsForSrw() || warData.getSettingsForCaw() || warData.getSettingsForRlw())
        ? await SinglePlayerWars_ProviderForDualWars.loadWar({
            warData                     : warData,
            slotIndex                   : slotIndex,
            slotExtraData               : slotExtraData,
            initialBoardViewTransformId : initialBoardViewTransformId,
        })
        : await SinglePlayerWars_ProviderForUnifiedWar.loadWar({
            warData                     : warData,
            slotIndex                   : slotIndex,
            slotExtraData               : slotExtraData,
            initialBoardViewTransformId : initialBoardViewTransformId,
        });
    war.setOverridingBgmCode(overridingBgmCode ?? null);

    MultiPlayerWar_Model_MpwModel.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    AppSessions_ActiveWarStore.setActiveWar({
        kind : "SinglePlayerWar",
        war  : war,
    });
    AppSessions_NavigationStore.resetRoute({
        type      : "SinglePlayerWar",
        slotIndex : slotIndex,
    }, { force : true });

    Sounds_SoundPlayer.playCoBgmWithWar({
        war                            : war,
        force                          : true,
        coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });

    await WarOperations_AutoWarOpManager.generateAndRunAutoOps(war);
}
export async function gotoMapEditorWar({ mapRawData, slotIndex, isReview, srcNormalMapIdForAddEvent, gridMarkData }: {
    mapRawData                  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<MapRawData>;
    slotIndex                   : number;
    isReview                    : boolean;
    srcNormalMapIdForAddEvent   : number | null;
    gridMarkData                : AuxiliaryTypes_AuxiliaryTypes.Undefinable<GridMarkData>;
 }): Promise<void> {
    await UiBridges_BoardViewFactory.ensureBoardLoaded();
    const war = await MapEditor_Models_MeModel.loadWar({
        mapRawData                : mapRawData,
        slotIndex                 : slotIndex,
        isReview                  : isReview,
        srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
        gridMarkData              : gridMarkData,
    });
    MultiPlayerWar_Model_MpwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();

    AppSessions_ActiveWarStore.setActiveWar({
        kind : "MapEditorWar",
        war  : war,
    });
    AppSessions_NavigationStore.resetRoute({
        type      : "MapEditorWar",
        slotIndex : slotIndex,
        isReview  : isReview,
    }, { force : true });

    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForMapEditor());
}

export function gotoMyWarListPanel(warType: WarTypes_Constants.WarTypeId): void {
    if ((warType === WarTypes_Constants.WarTypeId.AtwFog) || (warType === WarTypes_Constants.WarTypeId.AtwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.CcwFog) || (warType === WarTypes_Constants.WarTypeId.CcwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.McwFog) || (warType === WarTypes_Constants.WarTypeId.McwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.MfwFog) || (warType === WarTypes_Constants.WarTypeId.MfwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.MmwFog) || (warType === WarTypes_Constants.WarTypeId.MmwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.MrwFog) || (warType === WarTypes_Constants.WarTypeId.MrwStd)
    ) {
        _gotoMpwMyWarListPanel();
    } else if (
        (warType === WarTypes_Constants.WarTypeId.ScwFog)  || (warType === WarTypes_Constants.WarTypeId.ScwStd)   ||
        (warType === WarTypes_Constants.WarTypeId.SfwFog)  || (warType === WarTypes_Constants.WarTypeId.SfwStd)   ||
        (warType === WarTypes_Constants.WarTypeId.SrwFog)  || (warType === WarTypes_Constants.WarTypeId.SrwStd)   ||
        (warType === WarTypes_Constants.WarTypeId.CampFog) || (warType === WarTypes_Constants.WarTypeId.CampStd)
    ) {
        _gotoSpmWarListPanel();
    } else if ((warType === WarTypes_Constants.WarTypeId.RlwFog) || (warType === WarTypes_Constants.WarTypeId.RlwStd)) {
        gotoRlwCampPanel();
    } else if (warType === WarTypes_Constants.WarTypeId.Me) {
        UiBridges_AppUiBridge.chooseSingleMapEditorSlot({
            currentSlotIndex     : 0,
            needConfirmOverwrite : false,
            needNonEmptySlot     : false,
            allowPlay            : true,
            getHelpText          : null,
            callback             : async slotIndex => {
                const mapEditorData             = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
                const reviewStatus              = mapEditorData?.reviewStatus;
                const srcNormalMapIdForAddEvent = mapEditorData?.srcNormalMapIdForAddEvent ?? null;
                if (reviewStatus === Maps_Constants.ReviewStatus.Rejected) {
                    UiBridges_AppUiBridge.showAlert({
                        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0305),
                        getContent : () => mapEditorData?.reviewComment || Lang_Utils.getText(Lang_TextType.TextType.None),
                        callback   : () => {
                            gotoMapEditorWar({
                                mapRawData                : Helpers_Misc.getExisted(mapEditorData?.mapRawData),
                                slotIndex                 : slotIndex,
                                isReview                  : false,
                                srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                                gridMarkData              : mapEditorData?.gridMarkData,
                            });
                        },
                    });
                } else if (reviewStatus === Maps_Constants.ReviewStatus.Accepted) {
                    UiBridges_AppUiBridge.showAlert({
                        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0326),
                        getContent : () => mapEditorData?.reviewComment || Lang_Utils.getText(Lang_TextType.TextType.None),
                        callback   : () => {
                            gotoMapEditorWar({
                                mapRawData                : Helpers_Misc.getExisted(mapEditorData?.mapRawData),
                                slotIndex                 : slotIndex,
                                isReview                  : false,
                                srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                                gridMarkData              : mapEditorData?.gridMarkData,
                            });
                        },
                    });
                } else {
                    if (srcNormalMapIdForAddEvent == null) {
                        gotoMapEditorWar({
                            mapRawData                : mapEditorData?.mapRawData,
                            slotIndex                 : slotIndex,
                            isReview                  : false,
                            srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                            gridMarkData              : mapEditorData?.gridMarkData,
                        });
                    } else {
                        UiBridges_AppUiBridge.showConfirm({
                            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.R0015),
                            callback   : () => {
                                gotoMapEditorWar({
                                    mapRawData                : mapEditorData?.mapRawData,
                                    slotIndex                 : slotIndex,
                                    isReview                  : false,
                                    srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                                    gridMarkData              : mapEditorData?.gridMarkData,
                                });
                            },
                        });
                    }
                }
            },
        });
    } else {
        throw Helpers_Misc.newError(`gotoMyWarListPanel() invalid warType: ${warType}.`, Utils_ClientErrorCode.ClientErrorCode.FlowManager_GotoMyWarListPanel_00);
    }
}
export function openLobbyMenu(menu: AppSessions_NavigationTypes.LobbyMenuId): void {
    AppSessions_NavigationStore.pushRoute({ type : "LobbyMenu", menu : menu });
}
export function replaceLobbyMenu(menu: AppSessions_NavigationTypes.LobbyMenuId): void {
    const current = AppSessions_NavigationStore.getCurrentRoute();
    if ((menu !== "Ww") && (current.type === "LobbyMenu") && (current.menu === "Ww")) {
        AppSessions_NavigationStore.resetStack(
            AppSessions_NavigationStore.buildCanonicalStack({ type : "LobbyMenu", menu : menu }),
        );
        return;
    }
    AppSessions_NavigationStore.replaceRoute({ type : "LobbyMenu", menu : menu });
}
export function openMpwMyWarList(): void {
    AppSessions_NavigationStore.pushRoute({ type : "MpwMyWarList" });
}
export function openMpwJoinRoomList(
    preferredRoomType : AppSessions_NavigationTypes.JoinableRoomRouteType,
    filter?           : AuxiliaryTypes_RoomFilter.RoomFilter | null,
): void {
    AppSessions_NavigationStore.pushRoute(_createMpwJoinRoomListRoute(preferredRoomType, filter));
}
export function replaceMpwJoinRoomList(
    preferredRoomType : AppSessions_NavigationTypes.JoinableRoomRouteType,
    filter?           : AuxiliaryTypes_RoomFilter.RoomFilter | null,
): void {
    AppSessions_NavigationStore.replaceRoute(_createMpwJoinRoomListRoute(preferredRoomType, filter));
}
export function openMpwMyRoomList(): void {
    AppSessions_NavigationStore.pushRoute({ type : "MpwMyRoomList" });
}
export function openRoomInfo(roomType: AppSessions_NavigationTypes.RoomRouteType, roomId: number): void {
    AppSessions_NavigationStore.pushRoute({
        type     : "RoomInfo",
        roomType : roomType,
        roomId   : roomId,
    });
}
export function leaveRoomInfoToMyRoomList(): void {
    const stack = AppSessions_NavigationStore.getMainStack();
    if ((stack.length >= 2) && (stack[stack.length - 2].type === "MpwMyRoomList")) {
        AppSessions_NavigationStore.popRoute();
        return;
    }
    AppSessions_NavigationStore.replaceRoute({ type : "MpwMyRoomList" });
}
export function openCreateMapList(
    mode      : AppSessions_NavigationTypes.CreateMapListMode,
    openData? : AppSessions_NavigationTypes.CreateMapListOpenDraft,
): void {
    AppSessions_NavigationStore.pushRoute(_createCreateMapListRoute(mode, openData));
}
export function replaceCreateMapList(
    mode      : AppSessions_NavigationTypes.CreateMapListMode,
    openData? : AppSessions_NavigationTypes.CreateMapListOpenDraft,
): void {
    AppSessions_NavigationStore.replaceRoute(_createCreateMapListRoute(mode, openData));
}
export function openCreateSettings(mode: "Mcr", creator: MultiCustomRoom_Model_McrRoomCreator.McrRoomCreator): void;
export function openCreateSettings(mode: "Ccr", creator: CoopCustomRoom_Model_CcrRoomCreator.CcrRoomCreator): void;
export function openCreateSettings(mode: "Mfr", creator: MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator): void;
export function openCreateSettings(mode: "Scr", creator: SingleCustomRoom_Model_ScrWarCreator.ScrWarCreator): void;
export function openCreateSettings(mode: "Srr", creator: SingleRankRoom_Model_SrrWarCreator.SrrWarCreator): void;
export function openCreateSettings(
    mode    : AppSessions_NavigationTypes.CreateSettingsMode,
    creator :
        | MultiCustomRoom_Model_McrRoomCreator.McrRoomCreator
        | CoopCustomRoom_Model_CcrRoomCreator.CcrRoomCreator
        | MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator
        | SingleCustomRoom_Model_ScrWarCreator.ScrWarCreator
        | SingleRankRoom_Model_SrrWarCreator.SrrWarCreator,
): void {
    const draftId = AppSessions_SessionDraftStore.putDraft(creator, { prefix : `${mode.toLowerCase()}-create` });
    AppSessions_NavigationStore.pushRoute({
        type    : "CreateSettings",
        mode    : mode,
        draftId : draftId,
    });
}
export function openPreviewMapList(
    params :
        | { readonly mode : "Mrr" | "Mmr"; readonly hasFog : boolean }
        | { readonly mode : "Atr"; readonly tourneyId : number },
): void {
    AppSessions_NavigationStore.pushRoute(_createPreviewMapListRoute(params));
}
export function replacePreviewMapList(
    params :
        | { readonly mode : "Mrr" | "Mmr"; readonly hasFog : boolean }
        | { readonly mode : "Atr"; readonly tourneyId : number },
): void {
    AppSessions_NavigationStore.replaceRoute(_createPreviewMapListRoute(params));
}
export function openWatchWar(
    tab     : AppSessions_NavigationTypes.WatchWarTabId,
    filter? : AuxiliaryTypes_WarFilter.WarFilter | null,
): void {
    AppSessions_NavigationStore.pushRoute(_createWatchWarRoute(tab, filter));
}
export function replaceWatchWar(
    tab     : AppSessions_NavigationTypes.WatchWarTabId,
    filter? : AuxiliaryTypes_WarFilter.WarFilter | null,
): void {
    AppSessions_NavigationStore.replaceRoute(_createWatchWarRoute(tab, filter));
}
export function openRwReplayList(openData?: ReplayWar_Types.ReplayListOpenData): void {
    AppSessions_NavigationStore.pushRoute(_createRwReplayListRoute(openData));
}
export function replaceRwReplayList(openData?: ReplayWar_Types.ReplayListOpenData): void {
    AppSessions_NavigationStore.replaceRoute(_createRwReplayListRoute(openData));
}
export function openSpmWarList(): void {
    AppSessions_NavigationStore.pushRoute({ type : "SpmWarList" });
}
export function openCampaignCreateCampaigns(): void {
    AppSessions_NavigationStore.pushRoute({ type : "CampaignCreateCampaigns" });
}
export function openCampaignCreateMaps(campaignId: number): void {
    AppSessions_NavigationStore.pushRoute({
        type       : "CampaignCreateMaps",
        campaignId : campaignId,
    });
}
export function openRlwCampaignList(): void {
    AppSessions_NavigationStore.pushRoute({ type : "RlwCampaignList" });
}
export function openRlwCamp(): void {
    AppSessions_NavigationStore.pushRoute({ type : "RlwCamp" });
}
export function goBack(): AppSessions_NavigationTypes.BackResult {
    return AppSessions_NavigationBackController.requestBack("ui");
}

export function gotoRwReplayListPanel(openData?: ReplayWar_Types.ReplayListOpenData): void {
    _enterLobbySubScene(_createRwReplayListRoute(openData));
}
export function gotoMpwMyWarList(): void {
    _gotoMpwMyWarListPanel();
}
export function gotoSpmWarList(): void {
    _gotoSpmWarListPanel();
}
export function gotoMpwMyRoomList(): void {
    _enterLobbySubScene({ type : "MpwMyRoomList" });
}
export function gotoMpwJoinRoomList(
    preferredRoomType : AppSessions_NavigationTypes.JoinableRoomRouteType,
    filter?           : AuxiliaryTypes_RoomFilter.RoomFilter | null,
): void {
    _enterLobbySubScene(_createMpwJoinRoomListRoute(preferredRoomType, filter));
}
export function gotoCreateMapList(
    mode      : AppSessions_NavigationTypes.CreateMapListMode,
    openData? : AppSessions_NavigationTypes.CreateMapListOpenDraft,
): void {
    _enterLobbySubScene(_createCreateMapListRoute(mode, openData));
}
export function gotoPreviewMapList(
    params :
        | { readonly mode : "Mrr" | "Mmr"; readonly hasFog : boolean }
        | { readonly mode : "Atr"; readonly tourneyId : number },
): void {
    _enterLobbySubScene(_createPreviewMapListRoute(params));
}
export function gotoWatchWar(
    tab     : AppSessions_NavigationTypes.WatchWarTabId,
    filter? : AuxiliaryTypes_WarFilter.WarFilter | null,
): void {
    _enterLobbySubScene(_createWatchWarRoute(tab, filter));
}
export function gotoCampaignCreateCampaigns(): void {
    _enterLobbySubScene({ type : "CampaignCreateCampaigns" });
}
export function gotoWatchWarListPanel(): void {
    _enterLobbySubScene({ type : "WatchWar", tab : "Ongoing" });
}

export function gotoRoomInfo(roomType: AppSessions_NavigationTypes.RoomRouteType, roomId: number): void {
    _enterLobbySubScene({
        type     : "RoomInfo",
        roomType : roomType,
        roomId   : roomId,
    });
}
export function gotoMcrRoomInfoPanel(roomId: number): void {
    gotoRoomInfo("Mcr", roomId);
}
export function gotoCcrRoomInfoPanel(roomId: number): void {
    gotoRoomInfo("Ccr", roomId);
}
export function gotoMfrRoomInfoPanel(roomId: number): void {
    gotoRoomInfo("Mfr", roomId);
}

export async function gotoMfrCreateSettingsPanel(warData: SerialWar): Promise<void> {
    const roomCreator = new MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator(
        await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion())),
        warData,
    );
    const draftId = AppSessions_SessionDraftStore.putDraft(roomCreator, { prefix : "mfr-create" });
    _enterLobbySubScene({
        type    : "CreateSettings",
        mode    : "Mfr",
        draftId : draftId,
    });
}

export function gotoSrrCreateMapListPanel(): void {
    _enterLobbySubScene({ type : "CreateMapList", mode : "Srr" });
}

export function gotoCampaignCreateMapsPanel(campaignId: number): void {
    _enterLobbySubScene({
        type       : "CampaignCreateMaps",
        campaignId : campaignId,
    });
}

export function gotoRlwCampaignListPanel(): void {
    _enterLobbySubScene({ type : "RlwCampaignList" });
}

export function gotoRlwCampPanel(): void {
    _enterLobbySubScene({ type : "RlwCamp" });
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Other private functions.
////////////////////////////////////////////////////////////////////////////////////////////////////
function _unloadAllWars(): void {
    MultiPlayerWar_Model_MpwModel.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();
    AppSessions_ActiveWarStore.clearActiveWar();
}

function _createMpwJoinRoomListRoute(
    preferredRoomType : AppSessions_NavigationTypes.JoinableRoomRouteType,
    filter?           : AuxiliaryTypes_RoomFilter.RoomFilter | null,
): AppSessions_NavigationTypes.MainRoute {
    const draftId = filter != null
        ? AppSessions_SessionDraftStore.putDraft(filter, { prefix : "mpw-join-room" })
        : null;
    return {
        type              : "MpwJoinRoomList",
        preferredRoomType : preferredRoomType,
        draftId           : draftId,
    };
}
function _createCreateMapListRoute(
    mode      : AppSessions_NavigationTypes.CreateMapListMode,
    openData? : AppSessions_NavigationTypes.CreateMapListOpenDraft,
): AppSessions_NavigationTypes.MainRoute {
    const draftId = openData != null
        ? AppSessions_SessionDraftStore.putDraft(openData, { prefix : `${mode.toLowerCase()}-create-map` })
        : null;
    return {
        type    : "CreateMapList",
        mode    : mode,
        draftId : draftId,
    };
}
function _createPreviewMapListRoute(
    params :
        | { readonly mode : "Mrr" | "Mmr"; readonly hasFog : boolean }
        | { readonly mode : "Atr"; readonly tourneyId : number },
): AppSessions_NavigationTypes.MainRoute {
    if (params.mode === "Atr") {
        return {
            type      : "PreviewMapList",
            mode      : "Atr",
            tourneyId : params.tourneyId,
        };
    }
    return {
        type   : "PreviewMapList",
        mode   : params.mode,
        hasFog : params.hasFog,
    };
}
function _createWatchWarRoute(
    tab     : AppSessions_NavigationTypes.WatchWarTabId,
    filter? : AuxiliaryTypes_WarFilter.WarFilter | null,
): AppSessions_NavigationTypes.MainRoute {
    const draftId = (tab === "MakeRequest") && (filter != null)
        ? AppSessions_SessionDraftStore.putDraft(filter, { prefix : "ww-make-request" })
        : null;
    return {
        type    : "WatchWar",
        tab     : tab,
        draftId : draftId,
    };
}
function _createRwReplayListRoute(
    openData?: ReplayWar_Types.ReplayListOpenData,
): AppSessions_NavigationTypes.MainRoute {
    const draftId = openData != null
        ? AppSessions_SessionDraftStore.putDraft(openData, { prefix : "rw-replay-list" })
        : null;
    return {
        type    : "RwReplayList",
        draftId : draftId,
    };
}

function _enterLobbySubScene(route: AppSessions_NavigationTypes.MainRoute): void {
    _unloadAllWars();
    AppSessions_NavigationStore.resetStack(
        AppSessions_NavigationStore.buildCanonicalStack(route),
        { force : true },
    );
    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForLobby());
}

function _gotoMpwMyWarListPanel(): void {
    _enterLobbySubScene({ type : "MpwMyWarList" });
}
function _gotoSpmWarListPanel(): void {
    _enterLobbySubScene({ type : "SpmWarList" });
}

export function getOngoingWar(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<BaseWar_Model_War.War> {
    return (AppSessions_ActiveWarStore.getWarInstance())
        ?? (MultiPlayerWar_Model_MpwModel.getWar())
        ?? (ReplayWar_Model_RwModel.getWar())
        ?? (HalfwayReplayWar_Model_HrwModel.getWar())
        ?? (SinglePlayerWars_ProviderForUnifiedWar.getWar())
        ?? (SinglePlayerWars_ProviderForDualWars.getOuterWar())
        ?? (MapEditor_Models_MeModel.getWar());
}

export async function checkAndCreateSimulation(mapRawData: MapRawData, gridMarkData: AuxiliaryTypes_AuxiliaryTypes.Undefinable<GridMarkData>): Promise<void> {
    const war = new MapEditor_Models_MeWar.MeWar(false);
    await war.initWithMapRawData({
        mapRawData                : mapRawData,
        slotIndex                 : 0,
        gameConfig                : await GameConfigs_Provider.getLatestGameConfig(),
        srcNormalMapIdForAddEvent : null,
        gridMarkData              : null,
    });
    war.startRunning();

    const callbackForChosenWarRule = async () => {
        war.dispose();

        const warData   = MapEditor_Models_MeSimModel.getWarData();
        const errorCode = TestWar_Model_TwWar.TwWar.getErrorCodeForInitForSfw(warData, await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion())));
        if (errorCode) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getErrorText(errorCode));
        } else {
            UiBridges_AppUiBridge.showConfirm({
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0931),
                callback   : () => {
                    warData.createIfNotExistsSettingsForSfw();
                    gotoSinglePlayerWar({
                        warData       : warData,
                        slotIndex     : null,
                        slotExtraData : SpmWarSaveSlotExtraData.fromJson({
                            mpwWarId              : undefined,
                            overridingSkinIdArray : [],
                            gridMarkData          : gridMarkData?.toJson(),
                        }),
                    });
                },
            });
        }
    };

    const templateWarRuleArray = mapRawData.getTemplateWarRuleArray();
    if (templateWarRuleArray.length <= 1) {
        MapEditor_Models_MeSimModel.resetData(mapRawData, war.serializeForCreateSfwWithTemplateWarRule(templateWarRuleArray[0]));
        callbackForChosenWarRule();
    } else {
        UiBridges_AppUiBridge.chooseSingleNumber({
            currentNumber        : null,
            availableNumberArray : templateWarRuleArray.map(v => v.getRuleId()),
            showNumber           : true,
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B1242),
            getNumberMainText    : ruleId => {
                const ruleName = Lang_Utils.getLanguageText({ textArray : templateWarRuleArray.find(v => (v.getRuleId()) === ruleId)?.getRuleNameArray() }) ?? Lang_Constants.UndefinedError;
                const diffRule = mapRawData.getRogueLikeMapData()?.getDifficultyRuleArray().find(v => v.getTemplateWarRuleId() === ruleId);
                if (diffRule == null) {
                    return ruleName;
                }
                const diffId = diffRule.getDifficultyId() as RogueLike_Constants.DifficultyId;
                if (!RogueLike_Constants.AllDifficultyIdArray.includes(diffId)) {
                    return ruleName;
                }
                return `${ruleName} (${Lang_Utils.getText(RogueLike_Utils.getDifficultyNameTextType(diffId))})`;
            },
            callbackOnConfirm : ruleId => {
                const warRule = templateWarRuleArray.find(v => (v.getRuleId()) === ruleId);
                if (warRule) {
                    MapEditor_Models_MeSimModel.resetData(mapRawData, war.serializeForCreateSfwWithTemplateWarRule(warRule));
                    callbackForChosenWarRule();
                }
            },
        });
    }
}
export async function checkAndCreateMultiFreeWar(mapRawData: MapRawData): Promise<void> {
    const war = new MapEditor_Models_MeWar.MeWar(false);
    await war.initWithMapRawData({
        mapRawData                : mapRawData,
        slotIndex                 : 0,
        gameConfig                : await GameConfigs_Provider.getLatestGameConfig(),
        srcNormalMapIdForAddEvent : null,
        gridMarkData              : null,
    });
    war.startRunning();

    const callbackForChosenWarRule = async () => {
        war.dispose();

        MapEditor_Models_MeMfwModel.reviseInstanceWarRuleForAi();
        const warData   = MapEditor_Models_MeMfwModel.getWarData();
        const errorCode = TestWar_Model_TwWar.TwWar.getErrorCodeForInitForMfw(warData, await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion())));
        if (errorCode) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getErrorText(errorCode));
        } else {
            UiBridges_AppUiBridge.showConfirm({
                getContent : () => `${Lang_Utils.getText(Lang_TextType.TextType.R0007)}\n\n\n${Lang_Utils.getText(Lang_TextType.TextType.A0201)}`,
                callback   : () => gotoMfrCreateSettingsPanel(warData),
            });
        }
    };

    const templateWarRuleArray = mapRawData.getTemplateWarRuleArray();
    if (templateWarRuleArray.length <= 1) {
        MapEditor_Models_MeMfwModel.resetData(mapRawData, war.serializeForCreateMfrWithTemplateWarRule(templateWarRuleArray[0]));
        callbackForChosenWarRule();
    } else {
        UiBridges_AppUiBridge.chooseSingleNumber({
            currentNumber        : null,
            availableNumberArray : templateWarRuleArray.map(v => v.getRuleId()),
            showNumber           : true,
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B1242),
            getNumberMainText    : ruleId => Lang_Utils.getLanguageText({ textArray : templateWarRuleArray.find(v => (v.getRuleId()) === ruleId)?.getRuleNameArray() }) ?? Lang_Constants.UndefinedError,
            callbackOnConfirm    : ruleId => {
                const warRule = templateWarRuleArray.find(v => (v.getRuleId()) === ruleId);
                if (warRule) {
                    MapEditor_Models_MeMfwModel.resetData(mapRawData, war.serializeForCreateMfrWithTemplateWarRule(warRule));
                    callbackForChosenWarRule();
                }
            },
        });
    }
}
