import type {
    AppSessions_NavigationTypes,
    AuxiliaryTypes_ChatToTarget,
    AuxiliaryTypes_GridIndex,
    AuxiliaryTypes_RoomFilter,
    AuxiliaryTypes_WarFilter,
    BaseWar_Model_BwTypes,
    BaseWar_Model_War,
    CoopCustomRoom_Model_CcrRoomCreator,
    HalfwayReplayWar_Model_HrwWar,
    MultiCustomRoom_Model_McrRoomCreator,
    MultiFreeRoom_Model_MfrRoomCreator,
    MultiPlayerRooms_Constants,
    MultiPlayerWar_Model_MpwWar,
    ReplayWar_Model_RwWar,
    ReplayWar_Types,
    SingleCustomRoom_Model_ScrWarCreator,
    SinglePlayerWars_War,
    SingleRankRoom_Model_SrrWarCreator,
    UiBridges_AppUiBridge,
    UiBridges_WarUiBridge,
} from "../internal.ts";

export interface KnownPanelOpenDataMap {
    // AppUiBridge (28)
    CommonAlertPanel                     : UiBridges_AppUiBridge.AlertOptions;
    CommonConfirmPanel                   : UiBridges_AppUiBridge.ConfirmOptions;
    CommonErrorPanel                     : { content : string; callback? : () => unknown };
    CommonBlockPanel                     : UiBridges_AppUiBridge.BlockOptions;
    CommonHelpPanel                      : UiBridges_AppUiBridge.HelpOptions;
    CommonInputPanel                     : UiBridges_AppUiBridge.InputTextOptions;
    CommonInputIntegerPanel              : UiBridges_AppUiBridge.InputIntegerOptions;
    CommonInputNullableIntegerPanel      : UiBridges_AppUiBridge.InputNullableIntegerOptions;
    CommonInputShortLangTextPanel        : UiBridges_AppUiBridge.InputShortLangTextOptions;
    CommonInputLanguageTextPanel         : UiBridges_AppUiBridge.InputLanguageTextOptions;
    CommonInputDurationPanel             : UiBridges_AppUiBridge.InputDurationOptions;
    CommonChooseSingleNumberPanel        : UiBridges_AppUiBridge.ChooseSingleNumberOptions;
    CommonChooseMultiNumberPanel         : UiBridges_AppUiBridge.ChooseMultiNumberOptions;
    CommonChooseMultiIntegerPanel        : UiBridges_AppUiBridge.ChooseMultiIntegerOptions;
    CommonChooseCoAndColorPanel          : UiBridges_AppUiBridge.ChooseCoAndColorOptions;
    CommonChooseSingleMapEditorSlotPanel : UiBridges_AppUiBridge.ChooseSingleMapEditorSlotOptions;
    CommonChooseSingleSkinIdPanel        : UiBridges_AppUiBridge.ChooseSingleSkinIdOptions;
    CommonChooseSingleCoIdPanel          : UiBridges_AppUiBridge.ChooseSingleCoIdOptions;
    CommonChooseMultiUnitTypePanel       : UiBridges_AppUiBridge.ChooseMultiUnitTypeOptions;
    CommonChooseSingleNormalMapIdPanel   : UiBridges_AppUiBridge.ChooseSingleNormalMapIdOptions;
    CommonChooseSingleSpmSaveSlotPanel   : UiBridges_AppUiBridge.ChooseSingleSpmSaveSlotOptions;
    CommonShowMapPanel                   : UiBridges_AppUiBridge.ShowMapOptions;
    CommonCoInfoPanel                    : UiBridges_AppUiBridge.ShowCoInfoOptions;
    UserPanel                            : { userId : number };
    ChatPanel                            : { toTarget : AuxiliaryTypes_ChatToTarget.ChatToTarget };
    RlwPostBattleConfirmPanel            : void;
    RlwTalentRewardPanel                 : void;
    RlwRunSummaryPanel                   : UiBridges_AppUiBridge.RlwRunSummaryOptions | void;

    // WarUiBridge (4)
    BwBeginTurnPanel       : UiBridges_WarUiBridge.BeginTurnOptions & { callbackOnFinish : () => void };
    BwCaptureProgressPanel : UiBridges_WarUiBridge.CaptureProgressOptions & { callbackOnFinish : () => void };
    BwBigDialoguePanel     : UiBridges_WarUiBridge.BigDialogueOptions & { callbackOnClose : () => void };
    BwSmallDialoguePanel   : UiBridges_WarUiBridge.SmallDialogueOptions & { callbackOnClose : () => void };

    // Auth (6)
    UserLoginBackgroundPanel      : void;
    UserLoginPanel                : void;
    UserRegisterPanel             : void;
    UserCompleteAccountPanel      : void;
    UserSetPasswordPanel          : void;
    UserSetPasswordWithEmailPanel : { account : string };

    // Lobby & Broadcast (7)
    BroadcastPanel       : void;
    LobbyBackgroundPanel : void;
    LobbyTopPanel        : void;
    LobbyTopRightPanel   : void;
    LobbyBottomPanel     : void;
    LobbyPanel           : void;
    LobbyStartPanel      : void;

    // Lobby Mode Main Menus (8)
    McrMainMenuPanel : void;
    CcrMainMenuPanel : void;
    MfrMainMenuPanel : void;
    MmrMainMenuPanel : void;
    MrrMainMenuPanel : void;
    AtrMainMenuPanel : void;
    SpmMainMenuPanel : void;
    WwMainMenuPanel  : void;

    // Room / War / Replay Lists & Room Info (11)
    MpwMyWarListPanel    : void;
    MpwJoinRoomListPanel : {
        preferredRoomType : MultiPlayerRooms_Constants.MultiPlayerRoomType;
        filter            : AuxiliaryTypes_RoomFilter.RoomFilter | null;
    };
    MpwMyRoomListPanel : void;
    McrRoomInfoPanel   : { roomId : number };
    CcrRoomInfoPanel   : { roomId : number };
    MfrRoomInfoPanel   : { roomId : number };
    MmrRoomInfoPanel   : { roomId : number };
    MrrRoomInfoPanel   : { roomId : number };
    AtrRoomInfoPanel   : { roomId : number };
    RwReplayListPanel  : ReplayWar_Types.ReplayListOpenData;
    SpmWarListPanel    : void;

    // Create Map List & Create Settings (9)
    McrCreateMapListPanel  : AppSessions_NavigationTypes.CreateMapListOpenDraft;
    CcrCreateMapListPanel  : AppSessions_NavigationTypes.CreateMapListOpenDraft;
    ScrCreateMapListPanel  : AppSessions_NavigationTypes.CreateMapListOpenDraft;
    SrrCreateMapListPanel  : AppSessions_NavigationTypes.CreateMapListOpenDraft;
    McrCreateSettingsPanel : { roomCreator : MultiCustomRoom_Model_McrRoomCreator.McrRoomCreator };
    CcrCreateSettingsPanel : { roomCreator : CoopCustomRoom_Model_CcrRoomCreator.CcrRoomCreator };
    MfrCreateSettingsPanel : { roomCreator : MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator };
    ScrCreateSettingsPanel : { warCreator : SingleCustomRoom_Model_ScrWarCreator.ScrWarCreator };
    SrrCreateSettingsPanel : { warCreator : SingleRankRoom_Model_SrrWarCreator.SrrWarCreator };

    // Preview Map List, Watch War, Campaigns & RogueLike (11)
    MrrPreviewMapListPanel       : { hasFog : boolean };
    MmrPreviewMapListPanel       : { hasFog : boolean };
    AtrPreviewMapListPanel       : { tourneyId : number };
    WwOngoingWarsPanel           : void;
    WwMakeRequestWarsPanel       : { filter : AuxiliaryTypes_WarFilter.WarFilter | null };
    WwHandleRequestWarsPanel     : void;
    WwDeleteWatcherWarsPanel     : void;
    CampaignCreateCampaignsPanel : void;
    CampaignCreateMapsPanel      : { campaignId : number };
    RlwCampaignListPanel         : void;
    RlwCampPanel                 : void;

    // War HUD (14)
    BwBackgroundPanel    : void;
    MpwTopPanel          : { war : MultiPlayerWar_Model_MpwWar.MpwWar };
    MpwSidePanel         : { war : MultiPlayerWar_Model_MpwWar.MpwWar };
    SpwTopPanel          : { war : SinglePlayerWars_War.War };
    SpwSidePanel         : { war : SinglePlayerWars_War.War };
    RwTopPanel           : { war : ReplayWar_Model_RwWar.RwWar };
    HrwTopPanel          : { war : HalfwayReplayWar_Model_HrwWar.HrwWar };
    MeTopPanel           : void;
    ActionPlannerPanel   : { war : BaseWar_Model_War.War };
    BwTileBriefPanel     : { war : BaseWar_Model_War.War };
    BwUnitBriefPanel     : { war : BaseWar_Model_War.War };
    BwDamagePreviewPanel : { war : BaseWar_Model_War.War };
    BwUnitActionsPanel   : {
        war         : BaseWar_Model_War.War;
        destination : AuxiliaryTypes_GridIndex.GridIndex;
        actionList  : BaseWar_Model_BwTypes.DataForUnitAction[];
    };
    BwProduceUnitPanel   : {
        gridIndex : AuxiliaryTypes_GridIndex.GridIndex;
        war       : BaseWar_Model_War.War;
    };
}

export type KnownPanelId = keyof KnownPanelOpenDataMap;
export type PanelOpenData<K extends KnownPanelId> = KnownPanelOpenDataMap[K];
