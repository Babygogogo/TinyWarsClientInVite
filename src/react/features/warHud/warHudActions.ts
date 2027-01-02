import type { MouseEvent, PointerEvent, WheelEvent } from "react";
import {
    ActionPlanners_Constants,
    ActionPlanners_States_ChoosingCoActiveSkillTarget,
    ActionPlanners_States_Idle,
    ActionPlanners_States_RequestingPlayerEndTurn,
    ActionPlanners_States_RequestingPlayerUseCoActiveSkill,
    AppSessions_WarSessionController,
    type AppSessions_NavigationTypes,
    AuxiliaryTypes_ChatToTarget,
    BaseWar_Model_BwHudHelpers,
    Campaigns_Mains_Gateway,
    CoSkills_Constants,
    Helpers_GameFlow,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwProxy,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    Players_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_Utils,
    RogueLike_War,
    SinglePlayerMode_Model_SpmModel,
    SinglePlayerMode_Model_SpmProxy,
    SinglePlayerWars_LocalGateway,
    SinglePlayerWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Turns_Constants,
    UiBridges_AppUiBridge,
    Users_Model,
    Utils_ClientErrorCode,
    WarOperations_AutoWarOpManager,
    WarTypes_Constants,
    WarTypes_Utils,
    type BaseWar_Model_War,
    type HalfwayReplayWar_Model_HrwWar,
    type ReplayWar_Model_RwWar,
    type ReplayWar_Model_RwWarBase,
    type Units_Unit,
} from "../../../internal.ts";
import { SpmWarSaveSlotExtraData } from "../../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import { SerialWar } from "../../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";
import { WoContainer } from "../../../proto/schema/CommonProto/WarOperation/WoContainer.ts";
import { closePanelOrLegacy, openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import type { SerialUnit } from "../../../proto/schema/CommonProto/WarSerialization/SerialUnit.ts";

export type SupportedActiveWarEntry = Extract<
    AppSessions_NavigationTypes.ActiveWarEntry,
    { readonly kind: "MultiPlayerWar" | "SinglePlayerWar" | "ReplayWar" | "HalfwayReplayWar" }
>;

export interface HudSurfaceEventHandlers {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    readonly onMouseDown: (event: MouseEvent<HTMLElement>) => void;
    readonly onMouseUp: (event: MouseEvent<HTMLElement>) => void;
    readonly onClick: (event: MouseEvent<HTMLElement>) => void;
    readonly onWheel: (event: WheelEvent<HTMLElement>) => void;
}

const _HUD_SURFACE_EVENT_HANDLERS: HudSurfaceEventHandlers = Object.freeze({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
        event.stopPropagation();
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
        event.stopPropagation();
    },
    onMouseDown: (event: MouseEvent<HTMLElement>) => {
        event.stopPropagation();
    },
    onMouseUp: (event: MouseEvent<HTMLElement>) => {
        event.stopPropagation();
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
        event.stopPropagation();
    },
    onWheel: (event: WheelEvent<HTMLElement>) => {
        event.stopPropagation();
    },
});

export function getHudSurfaceEventHandlers(): HudSurfaceEventHandlers {
    return _HUD_SURFACE_EVENT_HANDLERS;
}

function _closeWarMenuIfOpen(entry: SupportedActiveWarEntry): void {
    if (entry.kind === "MultiPlayerWar") {
        void closePanelOrLegacy("MpwWarMenuPanel");
    } else if (entry.kind === "SinglePlayerWar") {
        void closePanelOrLegacy("SpwWarMenuPanel");
    }
}

function _checkCanPerformSpwSaveLoad(war: SinglePlayerWars_War.War): boolean {
    return war.checkIsHumanInTurn()
        && (war.getTurnManager().getPhaseCode() === Turns_Constants.PhaseCode.Main)
        && ((war.getActionPlanner()?.getStateId() ?? ActionPlanners_Constants.StateId.Idle) === ActionPlanners_Constants.StateId.Idle);
}

export function focusNextIdleUnit(war: BaseWar_Model_War.War): void {
    const field = war.getField();
    const actionPlanner = field.getActionPlanner();
    if (actionPlanner == null) {
        return;
    }
    if (actionPlanner.checkIsStateRequesting() || (actionPlanner.getStateId() === ActionPlanners_Constants.StateId.ExecutingAction)) {
        return;
    }

    ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner);
    const gridIndex = war.getIdleUnitGridIndex();
    if (gridIndex == null) {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        return;
    }

    const cursor = field.getCursor();
    cursor?.setGridIndex(gridIndex);
    cursor?.updateView();
    war.getView()?.tweenGridToCentralArea(gridIndex);
    war.getGridVisualEffect()?.showEffectAiming(gridIndex, 800);
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
}

export function focusNextIdleTile(war: BaseWar_Model_War.War): void {
    const field = war.getField();
    const actionPlanner = field.getActionPlanner();
    if (actionPlanner == null) {
        return;
    }
    if (actionPlanner.checkIsStateRequesting() || (actionPlanner.getStateId() === ActionPlanners_Constants.StateId.ExecutingAction)) {
        return;
    }

    ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner);
    const gridIndex = war.getIdleBuildingGridIndex();
    if (gridIndex == null) {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        return;
    }

    const cursor = field.getCursor();
    cursor?.setGridIndex(gridIndex);
    cursor?.updateView();
    war.getView()?.tweenGridToCentralArea(gridIndex);
    war.getGridVisualEffect()?.showEffectAiming(gridIndex, 800);
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
}

export function triggerCoSkill(
    war: BaseWar_Model_War.War,
    skillType: CoSkills_Constants.SkillTypeId.Power | CoSkills_Constants.SkillTypeId.SuperPower,
): void {
    const playerInTurn = war.getPlayerInTurn();
    if (!playerInTurn.checkCanUseCoSkill(skillType)) {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        return;
    }

    const actionPlanner = war.getActionPlanner();
    if (actionPlanner == null) {
        return;
    }

    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    const targetsCount = playerInTurn.getPowerSkillTargetsCount(skillType);
    if (targetsCount <= 0) {
        const isPower = skillType === CoSkills_Constants.SkillTypeId.Power;
        UiBridges_AppUiBridge.showConfirm({
            getTitle: () => Lang_Utils.getText(isPower ? Lang_TextType.TextType.B0142 : Lang_TextType.TextType.B0144),
            getContent: () => Lang_Utils.getText(isPower ? Lang_TextType.TextType.A0054 : Lang_TextType.TextType.A0058),
            callback: () => {
                ActionPlanners_States_RequestingPlayerUseCoActiveSkill.RequestingPlayerUseCoActiveSkill
                    .getInstance()
                    .doApplyOnChooseAction(actionPlanner, skillType, null);
            },
        });
    } else {
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0205, targetsCount),
            callback: () => {
                ActionPlanners_States_ChoosingCoActiveSkillTarget.ChoosingCoActiveSkillTarget
                    .getInstance()
                    .doApplyOnTouchButton(actionPlanner, skillType);
            },
        });
    }
}

export function triggerTalentDraw(
    entry: SupportedActiveWarEntry,
    onWaitingMpwTalentDraw: () => void,
): void {
    if ((entry.kind !== "MultiPlayerWar") && (entry.kind !== "SinglePlayerWar")) {
        return;
    }
    const war = entry.war;
    if (!war.getIsRunning() || war.getIsExecutingAction()) {
        return;
    }
    if (
        (war.getActionPlanner()?.getStateId() !== ActionPlanners_Constants.StateId.Idle)
        || (war.getTurnManager().getPhaseCode() !== Turns_Constants.PhaseCode.Main)
    ) {
        return;
    }

    const playerInTurn = war.getPlayerInTurn();
    if (
        playerInTurn.checkIsNeutral()
        || (playerInTurn.getAliveState() !== Players_Constants.AliveStateId.Alive)
        || (playerInTurn.getUserId() !== Users_Model.getSelfUserId())
    ) {
        return;
    }

    if (entry.kind === "MultiPlayerWar") {
        if (playerInTurn.getPlayerIndex() !== entry.war.getPlayerIndexLoggedIn()) {
            return;
        }
    } else if (!entry.war.checkIsHumanInTurn()) {
        return;
    }

    if (playerInTurn.getActiveTalentDraw() != null) {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void openPanelOrLegacyUnsafe("BwTalentDrawPanel", { war });
        return;
    }

    const pendingTickets = playerInTurn.getPendingTalentDrawTicketArray();
    if (pendingTickets.length <= 0) {
        return;
    }

    if (!RogueLike_Utils.checkHasEligibleTalentForInBattleDraw(
        war.getGcData(),
        playerInTurn,
        pendingTickets[0].getRarityWeightMultipliers(),
    )) {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.NoEligibleTalentsAvailable);
        return;
    }

    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    if (entry.kind === "MultiPlayerWar") {
        onWaitingMpwTalentDraw();
        MultiPlayerWar_Model_MpwProxy.reqMpwExecuteWarOperation(
            entry.war,
            WoContainer.fromJson({
                WoPlayerOpenTalentDraw: { recordedOfferedTalentIdArray: [] },
            }),
        );
    } else {
        void (async () => {
            await SinglePlayerWars_LocalGateway.reqPlayerOpenTalentDraw(entry.war);
            if (entry.war.getIsRunning() && (entry.war.getPlayerInTurn().getActiveTalentDraw() != null)) {
                void openPanelOrLegacyUnsafe("BwTalentDrawPanel", { war: entry.war });
            }
        })();
    }
}

export function triggerEndTurn(war: BaseWar_Model_War.War): void {
    if (war.getDrawVoteManager().checkNeedVoteBeforeEndTurn(war.getPlayerIndexInTurn())) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0034));
        return;
    }
    const planner = war.getActionPlanner();
    if (planner == null) {
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0036),
        getContent: () => war.getHintForEndTurn(),
        callback: () => {
            ActionPlanners_States_RequestingPlayerEndTurn.RequestingPlayerEndTurn
                .getInstance()
                .doApplyOnChooseAction(planner);
        },
    });
}

export function triggerCancelAction(war: BaseWar_Model_War.War): void {
    const planner = war.getActionPlanner();
    if (planner == null) {
        return;
    }
    if (!war.getIsExecutingAction() && !planner.checkIsStateRequesting()) {
        ActionPlanners_States_Idle.Idle.getInstance().apply(planner);
    }
}

export function triggerSpwUndo(war: SinglePlayerWars_War.War): void {
    if (war.getIsExecutingAction()) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0374));
        return;
    }
    if (!war.checkIsHumanInTurn()) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
        return;
    }

    const retractManager = war.getRetractManager();
    const retractId = retractManager.getNextRetractId() - 2;
    const retractState = retractManager.getRetractState(retractId);
    if (retractState == null) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0318));
        return;
    }

    war.fastLoadState(SerialWar.decode(retractState));
    retractManager.setNextRetractId(retractId + 1);
    Notifications_Dispatcher.dispatch("SpwRetractStateLoaded");
}

export function triggerSpwRedo(war: SinglePlayerWars_War.War): void {
    if (war.getIsExecutingAction()) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0374));
        return;
    }
    if (!war.checkIsHumanInTurn()) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
        return;
    }

    const retractManager = war.getRetractManager();
    const retractId = Math.max(1, retractManager.getNextRetractId());
    const retractState = retractManager.getRetractState(retractId);
    if (retractState == null) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0319));
        return;
    }

    war.fastLoadState(SerialWar.decode(retractState));
    retractManager.setNextRetractId(retractId + 1);
    Notifications_Dispatcher.dispatch("SpwRetractStateLoaded");
}

export async function triggerSpwSave(war: SinglePlayerWars_War.War): Promise<void> {
    if (!_checkCanPerformSpwSaveLoad(war)) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0273));
        return;
    }

    if (war instanceof RogueLike_War.War) {
        UiBridges_AppUiBridge.showConfirm({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RlwSaveWar),
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0071),
            callback: () => {
                RogueLike_Mains_Gateway.reqRlwSaveWar(war, war.getSaveSlotExtraData());
            },
        });
        return;
    }

    if (war.getSaveSlotIndex() == null) {
        const currentSlotIndex = await SinglePlayerMode_Model_SpmModel.getAvailableSlotIndex();
        UiBridges_AppUiBridge.chooseSingleSpmSaveSlot({
            currentSlotIndex,
            needComment: true,
            needConfirmOverwrite: true,
            callback: (slotIndex, comment) => {
                const saveSlotExtraData = war.getSaveSlotExtraData();
                SinglePlayerMode_Model_SpmProxy.reqSpmCreateSfw({
                    slotIndex,
                    slotExtraData: SpmWarSaveSlotExtraData.fromJson({
                        slotComment: comment,
                        mpwWarId: saveSlotExtraData.getMpwWarId(),
                        overridingSkinIdArray: [],
                        gridMarkData: saveSlotExtraData.getGridMarkData()?.toJson(),
                    }),
                    warData: war.serializeForCreateSfw(),
                });
            },
        });
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0260),
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0071),
        callback: () => {
            const warType = war.getWarType();
            if ((warType === WarTypes_Constants.WarTypeId.ScwFog) || (warType === WarTypes_Constants.WarTypeId.ScwStd)) {
                SinglePlayerMode_Model_SpmProxy.reqSpmSaveScw(war);
            } else if ((warType === WarTypes_Constants.WarTypeId.SfwFog) || (warType === WarTypes_Constants.WarTypeId.SfwStd)) {
                SinglePlayerMode_Model_SpmProxy.reqSpmSaveSfw(war);
            } else if ((warType === WarTypes_Constants.WarTypeId.SrwFog) || (warType === WarTypes_Constants.WarTypeId.SrwStd)) {
                SinglePlayerMode_Model_SpmProxy.reqSpmSaveSrw(war);
            } else if ((warType === WarTypes_Constants.WarTypeId.CampFog) || (warType === WarTypes_Constants.WarTypeId.CampStd)) {
                Campaigns_Mains_Gateway.reqCampaignSaveWar(war);
            } else {
                throw Helpers_Misc.newError(
                    `Invalid warType: ${warType}`,
                    Utils_ClientErrorCode.ClientErrorCode.SpwWarMenuPanel_OnTOuchedBtnSaveGame_00,
                );
            }
        },
    });
}

export async function triggerSpwLoad(war: SinglePlayerWars_War.War): Promise<void> {
    if (!_checkCanPerformSpwSaveLoad(war)) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0273));
        return;
    }

    if (war instanceof RogueLike_War.War) {
        const save = await RogueLike_Mains_Provider.getUserSave();
        const worldSave = save?.worldSave ?? null;
        const warSave = save?.warSave ?? null;
        if (RogueLike_Mains_Provider.checkHasValidWarSave(worldSave, warSave) && (warSave != null)) {
            UiBridges_AppUiBridge.showConfirm({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0261),
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0072),
                getTextForConfirm: () => Lang_Utils.getText(Lang_TextType.TextType.RlwLoadWarSave),
                getTextForCancel: () => Lang_Utils.getText(Lang_TextType.TextType.RlwRestartLevel),
                showButtonClose: true,
                callback: () => {
                    void Helpers_GameFlow.gotoSinglePlayerWar({
                        slotIndex: null,
                        warData: RogueLike_Mains_Provider.decodeWarSaveData(warSave),
                        slotExtraData: warSave.getExtraData() ?? null,
                        overridingBgmCode: war.getOverridingBgmCode(),
                    });
                },
                callbackOnCancel: () => {
                    UiBridges_AppUiBridge.showConfirm({
                        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RlwRestartLevel),
                        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A1040),
                        callback: () => Helpers_GameFlow.gotoRlwCampPanel(),
                    });
                },
            });
        } else {
            UiBridges_AppUiBridge.showConfirm({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RlwRestartLevel),
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A1040),
                callback: () => Helpers_GameFlow.gotoRlwCampPanel(),
            });
        }
        return;
    }

    const slotIndex = war.getSaveSlotIndex();
    if (slotIndex == null) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0930);
        return;
    }

    const slotInfo = await SinglePlayerMode_Model_SpmModel.getSlotFullData(slotIndex);
    if (slotInfo == null) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0303));
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0261),
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0072),
        callback: () => {
            void Helpers_GameFlow.gotoSinglePlayerWar({
                slotIndex: slotInfo.slotIndex,
                warData: slotInfo.warData,
                slotExtraData: slotInfo.extraData,
                overridingBgmCode: war.getOverridingBgmCode(),
            });
        },
    });
}

export function toggleSpwAiPaused(war: SinglePlayerWars_War.War): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    const isPaused = !war.getIsAiPaused();
    war.setIsAiPaused(isPaused);
    if (!isPaused) {
        void WarOperations_AutoWarOpManager.generateAndRunAutoOps(war);
    }
}

export function cycleVisionTeam(
    war: MultiPlayerWar_Model_MpwWar.MpwWar | ReplayWar_Model_RwWar.RwWar | HalfwayReplayWar_Model_HrwWar.HrwWar,
): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    war.tickVisionTeamIndex();
    war.updateTilesAndUnitsOnVisibilityChanged(false);
}

export function toggleReplayShowAllUnits(war: ReplayWar_Model_RwWar.RwWar): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    war.setIsShowAllUnits(!war.getIsShowAllUnits());
    war.updateTilesAndUnitsOnVisibilityChanged(false);
}

export function openWeatherHelp(war: BaseWar_Model_War.War): void {
    const desc = war.getWeatherManager().getDesc() ?? Lang_Constants.UndefinedError;
    UiBridges_AppUiBridge.showHelp({
        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Weather),
        getContent: () => desc,
    });
}

export function openTimerHelp(): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    UiBridges_AppUiBridge.showHelp({
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0826),
    });
}

export function openScoreHelp(): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    UiBridges_AppUiBridge.showHelp({
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0997),
    });
}

export function openCoListPanel(entry: SupportedActiveWarEntry, playerIndex: number): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    _closeWarMenuIfOpen(entry);
    void openPanelOrLegacy("CommonCoListPanel", {
        war: entry.war,
        playerIndex,
    });
}

export function openWarPlayerListLegacy(entry: SupportedActiveWarEntry): void {
    const war = entry.war;
    const playerInfoArray = war.getPlayerManager().getAllPlayers(false).map(player => ({
        playerIndex: player.getPlayerIndex(),
        teamIndex: player.getTeamIndex(),
        userId: player.getUserId(),
        coId: player.getCoId(),
        skinId: player.getUnitAndTileSkinId(),
        isAlive: player.getAliveState() !== Players_Constants.AliveStateId.Dead,
    }));

    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    void openPanelOrLegacyUnsafe("CommonShowPlayerListPanel", {
        warId: entry.kind === "MultiPlayerWar" ? entry.war.getWarId() : null,
        gameConfig: war.getGcData(),
        playerInfoArray,
    });
}

export function openWarUserProfile(userId: number): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    UiBridges_AppUiBridge.showUserInfo(userId);
}

export function openWarInfoPanel(war: BaseWar_Model_War.War): void {
    const actionPlanner = war.getActionPlanner();
    if ((actionPlanner != null) && !actionPlanner.checkIsStateRequesting()) {
        ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner);
    }
    void openPanelOrLegacy("BwWarInfoPanel", { war });
}

export function openWarMenuPanel(entry: SupportedActiveWarEntry): void {
    const actionPlanner = entry.war.getActionPlanner();
    if ((actionPlanner != null) && !actionPlanner.checkIsStateRequesting()) {
        ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner);
    }
    if (entry.kind === "MultiPlayerWar") {
        void openPanelOrLegacy("MpwWarMenuPanel", { war: entry.war });
    } else if (entry.kind === "SinglePlayerWar") {
        void openPanelOrLegacy("SpwWarMenuPanel", { war: entry.war });
    } else if (entry.kind === "ReplayWar") {
        void openPanelOrLegacy("RwWarMenuPanel", { war: entry.war });
    } else {
        void openPanelOrLegacy("HrwWarMenuPanel", { war: entry.war });
    }
}

export function openWarChatPanel(entry: SupportedActiveWarEntry): void {
    _closeWarMenuIfOpen(entry);
    void openPanelOrLegacy("ChatPanel", {
        toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({}),
    });
}

export function openReplayProgressPanel(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    if (war.getIsAutoReplay()) {
        war.setIsAutoReplay(false);
    }
    if (!war.getIsRunning()) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0040));
    } else if (war.getIsExecutingAction()) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0044));
    } else {
        void openPanelOrLegacyUnsafe("RwReplayProgressPanel", { war });
    }
}

export function openReplayPauseTimePanel(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    void openPanelOrLegacyUnsafe("RwPauseTimePanel", { war });
}

export function openReplayUnitListPanel(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    if (war.getIsAutoReplay() || war.getIsExecutingAction()) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0412);
        return;
    }

    void openPanelOrLegacy("BwUnitListPanel", {
        war,
        callbackForMoveCursor: unit => {
            const gridIndex = unit.getGridIndex();
            const cursor = war.getCursor();
            cursor?.setGridIndex(gridIndex);
            cursor?.updateView();
            war.getView()?.tweenGridToCentralArea(gridIndex);
            war.getGridVisualEffect()?.showEffectAiming(gridIndex, 800);
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        },
        callbackForSelectUnit: unit => {
            const gridIndex = unit.getGridIndex();
            war.getCursor()?.setGridIndex(gridIndex);
            Notifications_Dispatcher.dispatch("BwCursorTapped", {
                current: gridIndex,
                tappedOn: gridIndex,
            });
            void closePanelOrLegacy("BwUnitListPanel");
        },
    });
}

export function openTileDetailPanel(war: BaseWar_Model_War.War): void {
    const gridIndex = war.getCursor()?.getGridIndex();
    if (gridIndex == null) {
        return;
    }
    const tile = war.getTileMap().getTile(gridIndex);
    const warType = war.getWarType();
    if ((warType === WarTypes_Constants.WarTypeId.Me) || !WarTypes_Utils.checkCanCheatInWar(warType)) {
        void openPanelOrLegacy("BwTileDetailPanel", {
            tile,
            callbackForAddUnit: null,
        });
    } else {
        void openPanelOrLegacy("BwTileDetailPanel", {
            tile,
            callbackForAddUnit: () => {
                void openPanelOrLegacyUnsafe("CommonChooseUnitAttrPanel", {
                    getTitleText: () => Lang_Utils.getText(Lang_TextType.TextType.B0535),
                    war,
                    callback: (unitData: SerialUnit) => {
                        BaseWar_Model_BwHudHelpers.cheatAddUnitOnMap(war, gridIndex, unitData);
                    },
                });
            },
        });
    }
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
}

export function openUnitDetailPanel(war: BaseWar_Model_War.War, unit: Units_Unit.Unit): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    const canDelete = (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar)
        || (war instanceof SinglePlayerWars_War.War)
        || (war instanceof MapEditor_Models_MeWar.MeWar);
    void openPanelOrLegacy("BwUnitDetailPanel", {
        unit,
        canDelete,
    });
}

export function toggleIgnoreAlly(war: BaseWar_Model_War.War, currentValue: boolean): void {
    const actionPlanner = war.getActionPlanner();
    if (actionPlanner == null) {
        return;
    }
    const nextValue = !currentValue;
    if (actionPlanner.getStateId() === ActionPlanners_Constants.StateId.PreviewingUnitAttackableArea) {
        actionPlanner.setIsIgnoreAllyForPreviewingAttackableArea(nextValue);
    }
    Sounds_SoundPlayer.playShortSfx(
        nextValue ? Sounds_Constants.ShortSfxCode.CursorConfirm01 : Sounds_Constants.ShortSfxCode.ButtonCancel01,
    );
}

export function toggleIgnoreEnemy(war: BaseWar_Model_War.War, currentValue: boolean): void {
    const actionPlanner = war.getActionPlanner();
    if (actionPlanner == null) {
        return;
    }
    const nextValue = !currentValue;
    const state = actionPlanner.getStateId();
    if (state === ActionPlanners_Constants.StateId.PreviewingUnitAttackableArea) {
        actionPlanner.setIsIgnoreEnemyForPreviewingAttackableArea(nextValue);
    } else if (state === ActionPlanners_Constants.StateId.PreviewingUnitMovableArea) {
        actionPlanner.setIsIgnoreEnemyForPreviewingMovableArea(nextValue);
    }
    Sounds_SoundPlayer.playShortSfx(
        nextValue ? Sounds_Constants.ShortSfxCode.CursorConfirm01 : Sounds_Constants.ShortSfxCode.ButtonCancel01,
    );
}

export function replayRewindBegin(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    void AppSessions_WarSessionController.replayRewindBegin(war);
}

export function replayRewindTurn(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    void AppSessions_WarSessionController.replayRewindTurn(war);
}

export function replayRewindAction(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    void AppSessions_WarSessionController.replayRewindAction(war);
}

export function replayForwardAction(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    void AppSessions_WarSessionController.replayForwardAction(war);
}

export function replayForwardTurn(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    void AppSessions_WarSessionController.replayForwardTurn(war);
}

export function replayForwardEnd(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    void AppSessions_WarSessionController.replayForwardEnd(war);
}

export function replayTogglePlayPause(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    AppSessions_WarSessionController.replayTogglePlayPause(war);
}

export function replayPlaySingleAction(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    AppSessions_WarSessionController.replayPlaySingleAction(war);
}
