import {
    ActionPlanners_Constants,
    ActionPlanners_States_RequestingPlayerDeleteUnit,
    ActionPlanners_States_RequestingPlayerSurrender,
    ActionPlanners_States_RequestingPlayerVoteForDraw,
    Helpers_GameFlow,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    MultiPlayerWar_Model_MpwWar,
    Players_Constants,
    SinglePlayerWars_War,
    TestWar_Model_TwWar,
    Turns_Constants,
    UiBridges_AppUiBridge,
    Units_Constants,
    Users_Model,
    type BaseWar_Model_War,
    type HalfwayReplayWar_Model_HrwWar,
    type Notifications_Mapping,
    type ReplayWar_Model_RwWar,
} from "../../../internal.ts";
import { SpmWarSaveSlotExtraData } from "../../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import { GridMarkData } from "../../../proto/schema/CommonProto/Structure/GridMarkData.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";

export function checkCanDoWarMenuAction(war: BaseWar_Model_War.War): boolean {
    return war.checkIsHumanInTurn()
        && (war.getTurnManager().getPhaseCode() === Turns_Constants.PhaseCode.Main)
        && ((war.getActionPlanner()?.getStateId() ?? ActionPlanners_Constants.StateId.Idle) === ActionPlanners_Constants.StateId.Idle);
}

export function openMapSimpleDialogueFromMenu(
    war: BaseWar_Model_War.War,
    closeMenu: () => void,
): void {
    if (war.getWarEventManager().getCalledDialogueActionIdArray().length > 0) {
        void openPanelOrLegacyUnsafe("BwMapSimpleDialogueListPanel", { war });
        closeMenu();
        return;
    }

    const dialogueArray = war.getInstanceWarRule().getMapSimpleDialogueArray();
    if (dialogueArray.length <= 0) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.B0278);
        return;
    }

    if (dialogueArray.length === 1) {
        void openPanelOrLegacyUnsafe("BwMapSimpleDialoguePanel", {
            war,
            dialogueData: dialogueArray[0],
            callbackOnClose: () => {
                // nothing to do
            },
        });
        closeMenu();
        return;
    }

    void openPanelOrLegacyUnsafe("BwMapSimpleDialogueListPanel", { war });
    closeMenu();
}

export function triggerSimulationFromWar(
    war:
        | MultiPlayerWar_Model_MpwWar.MpwWar
        | SinglePlayerWars_War.War
        | ReplayWar_Model_RwWar.RwWar
        | HalfwayReplayWar_Model_HrwWar.HrwWar,
    mode: "mpw" | "spw" | "rw" | "hrw",
): void {
    if ((mode === "mpw") || (mode === "spw")) {
        if (!checkCanDoWarMenuAction(war)) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }
    } else if (war.getIsExecutingAction()) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0103));
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0931),
        callback: () => {
            const warData = war.serializeForCreateSfw();
            warData.createIfNotExistsSettingsForSfw();

            if (mode === "mpw") {
                const mpwWar = war as MultiPlayerWar_Model_MpwWar.MpwWar;
                const playerLoggedIn = mpwWar.getPlayerLoggedIn();
                void Helpers_GameFlow.gotoSinglePlayerWar({
                    warData,
                    slotIndex: null,
                    initialBoardViewTransformId: mpwWar.getView()?.getBoardViewTransformId(),
                    slotExtraData: SpmWarSaveSlotExtraData.fromJson({
                        mpwWarId: mpwWar.getWarId(),
                        overridingSkinIdArray: [],
                        gridMarkData: GridMarkData.fromJson({
                            gridIdAndMarkTypeIdList: playerLoggedIn?.getGridMarkList().map(v => v.toJson()) ?? [],
                            hiddenMarkTypeIdList: playerLoggedIn?.getHiddenGridMarkTypeIdList() ?? [],
                        }).toJson(),
                    }),
                });
            } else if (mode === "spw") {
                const spwWar = war as SinglePlayerWars_War.War;
                const saveSlotExtraData = spwWar.getSaveSlotExtraData();
                void Helpers_GameFlow.gotoSinglePlayerWar({
                    warData,
                    slotIndex: null,
                    initialBoardViewTransformId: spwWar.getView()?.getBoardViewTransformId(),
                    slotExtraData: SpmWarSaveSlotExtraData.fromJson({
                        mpwWarId: saveSlotExtraData.getMpwWarId(),
                        overridingSkinIdArray: [],
                        gridMarkData: saveSlotExtraData.getGridMarkData()?.toJson(),
                    }),
                });
            } else if (mode === "rw") {
                void Helpers_GameFlow.gotoSinglePlayerWar({
                    warData,
                    slotIndex: null,
                    slotExtraData: null,
                    initialBoardViewTransformId: war.getView()?.getBoardViewTransformId(),
                });
            } else {
                const hrwWar = war as HalfwayReplayWar_Model_HrwWar.HrwWar;
                void Helpers_GameFlow.gotoSinglePlayerWar({
                    warData,
                    slotIndex: null,
                    initialBoardViewTransformId: hrwWar.getView()?.getBoardViewTransformId(),
                    slotExtraData: SpmWarSaveSlotExtraData.fromJson({
                        mpwWarId: hrwWar.getWarId(),
                        overridingSkinIdArray: [],
                        gridMarkData: hrwWar.getGridMarkData().toJson(),
                    }),
                });
            }
        },
    });
}

export function triggerFreeModeFromWar(
    war: BaseWar_Model_War.War & { serializeForCreateMfr: () => ReturnType<MultiPlayerWar_Model_MpwWar.MpwWar["serializeForCreateMfr"]> },
    requireCanDoAction: boolean,
): void {
    if (requireCanDoAction && !checkCanDoWarMenuAction(war)) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
        return;
    }

    if (war.getPlayerManager().getAliveOrDyingTeamsCount(false) < 2) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0199));
        return;
    }

    const warData = war.serializeForCreateMfr();
    const errorCode = TestWar_Model_TwWar.TwWar.getErrorCodeForInitForMfw(warData, war.getGcData());
    if (errorCode) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getErrorText(errorCode));
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getContent: () => `${Lang_Utils.getText(Lang_TextType.TextType.R0007)}\n\n\n${Lang_Utils.getText(Lang_TextType.TextType.A0201)}`,
        callback: () => {
            void Helpers_GameFlow.gotoMfrCreateSettingsPanel(warData);
        },
    });
}

export function triggerEditMapFromWar(war: BaseWar_Model_War.War): void {
    void openPanelOrLegacy("CommonChooseSingleMapEditorSlotPanel", {
        currentSlotIndex: 0,
        needConfirmOverwrite: true,
        needNonEmptySlot: false,
        getHelpText: null,
        callback: async slotIndex => MapEditor_Models_MeProxy.reqMeSubmitNormalMap({
            slotIndex,
            mapRawData: await war.serializeForMap(),
            needReview: false,
            srcNormalMapIdForAddEvent: null,
            gridMarkData: null,
        }),
    });
}

export function handleSubmitNormalMapSuccess(
    data: Notifications_Mapping.Mapping["MsgMeSubmitNormalMap"],
): void {
    const slotIndex = data.msg.getSlotIndex() ?? 0;
    UiBridges_AppUiBridge.showConfirm({
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0872),
        callback: async () => {
            const mapEditorData = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
            const srcNormalMapIdForAddEvent = mapEditorData?.srcNormalMapIdForAddEvent ?? null;
            if (srcNormalMapIdForAddEvent == null) {
                void Helpers_GameFlow.gotoMapEditorWar({
                    mapRawData: mapEditorData?.mapRawData,
                    slotIndex,
                    isReview: false,
                    srcNormalMapIdForAddEvent,
                    gridMarkData: mapEditorData?.gridMarkData,
                });
            } else {
                UiBridges_AppUiBridge.showConfirm({
                    getContent: () => Lang_Utils.getText(Lang_TextType.TextType.R0015),
                    callback: () => Helpers_GameFlow.gotoMapEditorWar({
                        mapRawData: mapEditorData?.mapRawData,
                        slotIndex,
                        isReview: false,
                        srcNormalMapIdForAddEvent,
                        gridMarkData: mapEditorData?.gridMarkData,
                    }),
                });
            }
        },
    });
}

export function triggerDeleteUnitOnCursor(
    war: MultiPlayerWar_Model_MpwWar.MpwWar | SinglePlayerWars_War.War,
    isMpw: boolean,
): void {
    if (!checkCanDoWarMenuAction(war)) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
        return;
    }

    if (isMpw && (war.getPlayerInTurn().getUserId() !== Users_Model.getSelfUserId())) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0242));
        return;
    }

    const gridIndex = war.getCursor()?.getGridIndex();
    if (gridIndex == null) {
        if (!isMpw) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        }
        return;
    }

    const unitMap = war.getUnitMap();
    const unit = unitMap.getVisibleUnitOnMap(gridIndex);
    const playerIndex = war.getPlayerIndexInTurn();
    if (!unit) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0027));
        return;
    }
    if ((unit.getPlayerIndex() !== playerIndex) || (unit.getActionState() !== Units_Constants.ActionStateId.Idle)) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0028));
        return;
    }
    if (unitMap.countUnitsOnMapForPlayer(playerIndex) <= 1) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0076));
        return;
    }

    const planner = war.getActionPlanner();
    if (planner == null) {
        if (!isMpw) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        }
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0081),
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0029),
        callback: () => ActionPlanners_States_RequestingPlayerDeleteUnit.RequestingPlayerDeleteUnit
            .getInstance()
            .doApplyOnChooseAction(planner),
    });
}

export function triggerVoteForDraw(
    war: MultiPlayerWar_Model_MpwWar.MpwWar | SinglePlayerWars_War.War,
    isMpw: boolean,
    onClose: () => void,
): void {
    if ((!isMpw) && (!checkCanDoWarMenuAction(war))) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
        return;
    }

    const playerIndex = isMpw
        ? (war as MultiPlayerWar_Model_MpwWar.MpwWar).getPlayerIndexLoggedIn()
        : war.getPlayerInTurn().getPlayerIndex();
    if (playerIndex == null) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        return;
    }

    const drawVoteManager = war.getDrawVoteManager();
    if ((!drawVoteManager.checkCanVote(playerIndex, true)) && (!drawVoteManager.checkCanVote(playerIndex, false))) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0240));
        return;
    }

    const actionPlanner = war.getActionPlanner();
    if (actionPlanner == null) {
        if (!isMpw) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        }
        return;
    }

    const state = ActionPlanners_States_RequestingPlayerVoteForDraw.RequestingPlayerVoteForDraw.getInstance();
    if (!drawVoteManager.checkHasOngoingVote()) {
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0031),
            callback: () => state.doApplyOnChooseAction(actionPlanner, playerIndex, true),
        });
    } else {
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0241),
            getTextForConfirm: () => Lang_Utils.getText(Lang_TextType.TextType.B0214),
            getTextForCancel: () => Lang_Utils.getText(Lang_TextType.TextType.B0215),
            showButtonClose: true,
            callback: () => {
                state.doApplyOnChooseAction(actionPlanner, playerIndex, true);
                onClose();
            },
            callbackOnCancel: () => {
                state.doApplyOnChooseAction(actionPlanner, playerIndex, false);
                onClose();
            },
        });
    }
}

export function triggerSurrender(
    war: MultiPlayerWar_Model_MpwWar.MpwWar | SinglePlayerWars_War.War,
    isMpw: boolean,
    onClose: () => void,
): void {
    if (!checkCanDoWarMenuAction(war)) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
        return;
    }

    const planner = war.getActionPlanner();
    if (planner == null) {
        if (!isMpw) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        }
        return;
    }

    if (isMpw) {
        const mpwWar = war as MultiPlayerWar_Model_MpwWar.MpwWar;
        const player = mpwWar.getPlayerLoggedIn();
        if (player?.getAliveState() !== Players_Constants.AliveStateId.Alive) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.YouCanNotDoThisRightNow));
            return;
        }
        UiBridges_AppUiBridge.showConfirm({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0055),
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
            showRedConfirm: true,
            callback: () => {
                ActionPlanners_States_RequestingPlayerSurrender.RequestingPlayerSurrender
                    .getInstance()
                    .doApplyOnChooseAction(planner, player.getPlayerIndex());
                onClose();
            },
        });
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0055),
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0026),
        showRedConfirm: true,
        callback: () => {
            ActionPlanners_States_RequestingPlayerSurrender.RequestingPlayerSurrender
                .getInstance()
                .doApplyOnChooseAction(planner, war.getPlayerIndexInTurn());
            onClose();
        },
    });
}
