import {
    ActionPlanners_Constants,
    ActionPlanners_States_ChoosingCoActiveSkillTarget,
    ActionPlanners_States_Idle,
    ActionPlanners_States_RequestingPlayerEndTurn,
    ActionPlanners_States_RequestingPlayerUseCoActiveSkill,
    Cos_Constants,
    CoSkills_Constants,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    Players_Constants,
    RogueLike_Utils,
    SinglePlayerWars_LocalGateway,
    SinglePlayerWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Turns_Constants,
    Ui_Components_UiContainer,
    Ui_Components_UiLabel,
    Ui_Components_UiPanel,
    Ui_Utils_UiSkinHelpers,
    Units_Constants,
    Users_Model,
    type BaseWar_Model_War,
    type Notifications_Mapping,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScroller,
} from "../../internal.ts";
import type { TaskObjective } from "../../proto/schema/CommonProto/TaskObjectives/TaskObjective.ts";
import type { TaskObjectiveState } from "../../proto/schema/CommonProto/TaskObjectives/TaskObjectiveState.ts";
import { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

let _showTaskObjective = false;

export interface OpenData {
    war : SinglePlayerWars_War.War;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _groupLeft!                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnCop!                   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnScop!                  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnTalentDraw!            : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupRight!               : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnUndo!                  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRedo!                  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNextUnit!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNextTile!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnEndTurn!               : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnCancel!                : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnInfo!                  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnMenu!                  : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _btnTaskObjective!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupTaskObjectiveWindow! : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _scrollerTaskObjective!    : Ui_Interfaces_IUiScroller.IUiScroller<Ui_Interfaces_IUiLayout.IUiLayout>;
    private readonly _groupTaskObjective!       : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnCloseTaskObjective!    : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                 callback : this._onNotifyLanguageChanged },
            { type : "MouseRightButtonClicked",         callback : this._onNotifyMouseRightButtonClicked },
            { type : "BwTurnPhaseCodeChanged",          callback : this._onNotifyBwTurnPhaseCodeChanged },
            { type : "BwPlayerIndexInTurnChanged",      callback : this._onNotifyBwPlayerIndexInTurnChanged },
            { type : "BwCoEnergyChanged",               callback : this._onNotifyBwCoEnergyChanged },
            { type : "BwCoUsingSkillTypeChanged",       callback : this._onNotifyBwCoUsingSkillChanged },
            { type : "ActionPlannerStateSet",           callback : this._onNotifyActionPlannerStateSet },
            { type : "WarOperationNormalExecuted",      callback : this._onNotifyWarOperationNormalExecuted },
            { type : "SpwRetractStateLoaded",           callback : this._onNotifySpwRetractStateLoaded },
            { type : "BwPlayerTalentDrawChanged",       callback : this._onNotifyBwPlayerTalentDrawChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnCop,                 callback : this._onTouchedBtnCop },
            { ui : this._btnScop,                callback : this._onTouchedBtnScop },
            { ui : this._btnTalentDraw,          callback : this._onTouchedBtnTalentDraw },
            { ui : this._btnUndo,                callback : this._onTouchedBtnUndo },
            { ui : this._btnRedo,                callback : this._onTouchedBtnRedo },
            { ui : this._btnNextUnit,            callback : this._onTouchedBtnNextUnit },
            { ui : this._btnNextTile,            callback : this._onTouchedBtnNextTile },
            { ui : this._btnEndTurn,             callback : this._onTouchedBtnEndTurn },
            { ui : this._btnCancel,              callback : this._onTouchedBtnCancel },
            { ui : this._btnInfo,                callback : this._onTouchedBtnInfo },
            { ui : this._btnMenu,                callback : this._onTouchedBtnMenu },
            { ui : this._btnTaskObjective,       callback : this._onTouchedBtnTaskObjective },
            { ui : this._btnCloseTaskObjective,  callback : this._onTouchedBtnCloseTaskObjective },
        ]);
        this._btnCop.setShortSfxCode(Sounds_Constants.ShortSfxCode.None);
        this._btnScop.setShortSfxCode(Sounds_Constants.ShortSfxCode.None);
        this._btnTalentDraw.setShortSfxCode(Sounds_Constants.ShortSfxCode.None);
        this._btnNextUnit.setShortSfxCode(Sounds_Constants.ShortSfxCode.None);
        this._btnNextTile.setShortSfxCode(Sounds_Constants.ShortSfxCode.None);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Callbacks.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }
    private _onNotifyMouseRightButtonClicked(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const planner = war.getActionPlanner();
        if (planner == null) {
            return;
        }

        if ((!war.getIsExecutingAction()) && (!planner.checkIsStateRequesting())) {
            ActionPlanners_States_Idle.Idle.getInstance().apply(planner);
        }
    }
    private _onNotifyBwTurnPhaseCodeChanged(): void {
        this._updateDynamicButtons();
    }
    private _onNotifyBwPlayerIndexInTurnChanged(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        this._updateDynamicButtons();
        Sounds_SoundPlayer.playCoBgmWithWar({
            war                            : war,
            force                          : false,
            coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
        });
    }
    private _onNotifyBwCoEnergyChanged(): void {
        this._updateBtnCop();
        this._updateBtnScop();
    }
    private _onNotifyBwCoUsingSkillChanged(): void {
        this._updateBtnCop();
        this._updateBtnScop();

        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        Sounds_SoundPlayer.playCoBgmWithWar({
            war                            : war,
            force                          : false,
            coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
        });
    }
    private _onNotifyActionPlannerStateSet(data: Notifications_Mapping.Mapping["ActionPlannerStateSet"]): void {
        if ((data.war === this.getOpenData()?.war) && (data.prevStateId !== data.stateId)) {
            this._updateDynamicButtons();
        }
    }
    private _onNotifyWarOperationNormalExecuted(): void {
        this._updateComponentsForTaskObjective();
    }
    private _onNotifyBwPlayerTalentDrawChanged(): void {
        this._updateBtnTalentDraw();
    }
    private _onNotifySpwRetractStateLoaded(): void {
        this._updateView();
    }

    private _onTouchedBtnCop(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const actionPlanner = war.getActionPlanner();
        if (actionPlanner == null) {
            return;
        }

        const skillType     = CoSkills_Constants.SkillTypeId.Power;
        const playerInTurn  = war.getPlayerInTurn();
        if (!playerInTurn.checkCanUseCoSkill(skillType)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);

            const targetsCount  = playerInTurn.getPowerSkillTargetsCount(skillType);
            if (targetsCount <= 0) {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                    getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0142),
                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0054),
                    callback   : () => ActionPlanners_States_RequestingPlayerUseCoActiveSkill.RequestingPlayerUseCoActiveSkill.getInstance().doApplyOnChooseAction(actionPlanner, skillType, null),
                });
            } else {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                    getContent : () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0205, targetsCount),
                    callback   : () => ActionPlanners_States_ChoosingCoActiveSkillTarget.ChoosingCoActiveSkillTarget.getInstance().doApplyOnTouchButton(actionPlanner, skillType),
                });
            }
        }
    }
    private _onTouchedBtnScop(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const actionPlanner = war.getActionPlanner();
        if (actionPlanner == null) {
            return;
        }

        const skillType     = CoSkills_Constants.SkillTypeId.SuperPower;
        const playerInTurn  = war.getPlayerInTurn();
        if (!playerInTurn.checkCanUseCoSkill(skillType)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);

            const targetsCount  = playerInTurn.getPowerSkillTargetsCount(skillType);
            if (targetsCount <= 0) {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                    getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0144),
                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0058),
                    callback   : () => ActionPlanners_States_RequestingPlayerUseCoActiveSkill.RequestingPlayerUseCoActiveSkill.getInstance().doApplyOnChooseAction(actionPlanner, skillType, null),
                });
            } else {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                    getContent : () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0205, targetsCount),
                    callback   : () => ActionPlanners_States_ChoosingCoActiveSkillTarget.ChoosingCoActiveSkillTarget.getInstance().doApplyOnTouchButton(actionPlanner, skillType),
                });
            }
        }
    }
    private _onTouchedBtnUndo(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        if (war.getIsExecutingAction()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0374));
            return;
        }
        if (!war.checkIsHumanInTurn()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        const retractManager    = war.getRetractManager();
        const retractId         = retractManager.getNextRetractId() - 2;
        const retractState      = retractManager.getRetractState(retractId);
        if (retractState == null) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0318));
        } else {
            war.fastLoadState(SerialWar.decode(retractState));
            retractManager.setNextRetractId(retractId + 1);
            Sounds_SoundPlayer.playCoBgmWithWar({
                war                            : war,
                force                          : false,
                coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
            });

            Notifications_Dispatcher.dispatch("SpwRetractStateLoaded");
        }
    }
    private _onTouchedBtnRedo(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        if (war.getIsExecutingAction()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0374));
            return;
        }
        if (!war.checkIsHumanInTurn()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        const retractManager    = war.getRetractManager();
        const retractId         = Math.max(1, retractManager.getNextRetractId());
        const retractState      = retractManager.getRetractState(retractId);
        if (retractState == null) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0319));
        } else {
            war.fastLoadState(SerialWar.decode(retractState));
            retractManager.setNextRetractId(retractId + 1);
            Sounds_SoundPlayer.playCoBgmWithWar({
                war                            : war,
                force                          : false,
                coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
            });

            Notifications_Dispatcher.dispatch("SpwRetractStateLoaded");
        }
    }
    private _onTouchedBtnNextUnit(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const field         = war.getField();
        const actionPlanner = field.getActionPlanner();
        if (actionPlanner == null) {
            return;
        }

        if ((!actionPlanner.checkIsStateRequesting()) && (actionPlanner.getStateId() !== ActionPlanners_Constants.StateId.ExecutingAction)) {
            ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner);

            const gridIndex = war.getIdleUnitGridIndex();
            if (!gridIndex) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            } else {
                const cursor = field.getCursor();
                cursor?.setGridIndex(gridIndex);
                cursor?.updateView();
                war.getView()?.tweenGridToCentralArea(gridIndex);
                war.getGridVisualEffect()?.showEffectAiming(gridIndex, 800);
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            }
        }
    }
    private _onTouchedBtnNextTile(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const field         = war.getField();
        const actionPlanner = field.getActionPlanner();
        if (actionPlanner == null) {
            return;
        }

        if ((!actionPlanner.checkIsStateRequesting()) && (actionPlanner.getStateId() !== ActionPlanners_Constants.StateId.ExecutingAction)) {
            ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner);

            const gridIndex = war.getIdleBuildingGridIndex();
            if (!gridIndex) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            } else {
                const cursor = field.getCursor();
                cursor?.setGridIndex(gridIndex);
                cursor?.updateView();
                war.getView()?.tweenGridToCentralArea(gridIndex);
                war.getGridVisualEffect()?.showEffectAiming(gridIndex, 800);
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            }
        }
    }
    private _onTouchedBtnEndTurn(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const planner = war.getActionPlanner();
        if (planner == null) {
            return;
        }

        if (war.getDrawVoteManager().checkNeedVoteBeforeEndTurn(war.getPlayerIndexInTurn())) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0034));
        } else {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0036),
                getContent : () => war.getHintForEndTurn(),
                callback   : () => ActionPlanners_States_RequestingPlayerEndTurn.RequestingPlayerEndTurn.getInstance().doApplyOnChooseAction(planner),
            });
        }
    }
    private _onTouchedBtnCancel(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const planner = war.getActionPlanner();
        if (planner == null) {
            return;
        }

        if ((!war.getIsExecutingAction()) && (!planner.checkIsStateRequesting())) {
            ActionPlanners_States_Idle.Idle.getInstance().apply(planner);
        }
    }
    private _onTouchedBtnInfo(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const planner = war.getActionPlanner();
        if ((planner != null) && (!planner.checkIsStateRequesting())) {
            ActionPlanners_States_Idle.Idle.getInstance().apply(planner);
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwWarInfoPanel, { war : war });
    }
    private _onTouchedBtnMenu(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const planner = war.getActionPlanner();
        if ((planner != null) && (!planner.checkIsStateRequesting())) {
            ActionPlanners_States_Idle.Idle.getInstance().apply(planner);
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpwWarMenuPanel, {
            war : war,
        });
    }
    private _onTouchedBtnTaskObjective(): void {
        _showTaskObjective = true;
        this._updateComponentsForTaskObjective();
    }
    private _onTouchedBtnCloseTaskObjective(): void {
        _showTaskObjective = false;
        this._updateComponentsForTaskObjective();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Functions for views.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _updateView(): void {
        this._updateComponentsForLanguage();
        this._updateDynamicButtons();
    }
    private _updateDynamicButtons(): void {
        this._updateBtnCop();
        this._updateBtnScop();
        this._updateBtnTalentDraw();
        this._updateButtonsForRetract();
        this._updateBtnEndTurn();
        this._updateBtnNextUnit();
        this._updateBtnNextTile();
        this._updateBtnCancel();
    }

    private _updateComponentsForLanguage(): void {
        this._btnCop.setLangText(Lang_TextType.TextType.B0142);
        this._btnScop.setLangText(Lang_TextType.TextType.B0144);
        this._btnUndo.setLangText(Lang_TextType.TextType.B0923);
        this._btnRedo.setLangText(Lang_TextType.TextType.B0924);
        this._btnNextUnit.setLangText(Lang_TextType.TextType.B0685);
        this._btnNextTile.setLangText(Lang_TextType.TextType.B0686);
        this._btnEndTurn.setLangText(Lang_TextType.TextType.B0036);
        this._btnCancel.setLangText(Lang_TextType.TextType.B0154);
        this._btnInfo.setLangText(Lang_TextType.TextType.B0223);
        this._btnMenu.setLangText(Lang_TextType.TextType.B0155);
        this._btnTaskObjective.setLangText(Lang_TextType.TextType.B1480);

        this._updateBtnTalentDraw();
        this._updateComponentsForTaskObjective();
    }
    private _updateComponentsForTaskObjective(): void {
        const btnTaskObjective  = this._btnTaskObjective;
        const groupWindow       = this._groupTaskObjectiveWindow;

        const war = this.getOpenData()?.war;
        if (war == null) {
            btnTaskObjective.setIsVisible(false);
            groupWindow.setIsVisible(false);
            return;
        }

        const allTaskObjectiveArray = war.getInstanceWarRule().getTaskObjectiveFullData()?.getTaskObjectiveArray() ?? [];
        const stateArray            = war.getTaskObjectiveManager().getStateArray();
        const mainDataArray         = getDataArrayForTaskObjectiveRenderer(war, allTaskObjectiveArray, stateArray, true);
        const subDataArray          = getDataArrayForTaskObjectiveRenderer(war, allTaskObjectiveArray, stateArray, false);
        if (mainDataArray.length + subDataArray.length <= 0) {
            btnTaskObjective.setIsVisible(false);
            groupWindow.setIsVisible(false);
            return;
        }

        if (!_showTaskObjective) {
            btnTaskObjective.setIsVisible(true);
            groupWindow.setIsVisible(false);
        } else {
            btnTaskObjective.setIsVisible(false);
            groupWindow.setIsVisible(true);

            const group = this._groupTaskObjective;
            group.removeAllItems(false);

            if (mainDataArray.length) {
                group.addItem(createLabelForTaskObjectiveCategory(Lang_Utils.getText(Lang_TextType.TextType.B1217)), false);

                for (const data of mainDataArray) {
                    group.addItem(createTaskObjectiveRenderer(data), false);
                }
            }

            if (subDataArray.length) {
                group.addItem(createLabelForTaskObjectiveCategory(Lang_Utils.getText(Lang_TextType.TextType.B1220)), false);

                for (const data of subDataArray) {
                    group.addItem(createTaskObjectiveRenderer(data), false);
                }
            }

            group.arrangeItems();
        }
    }

    private _updateBtnCop(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const player    = war.getPlayerInTurn();
        const btn       = this._btnCop;
        if ((war.getActionPlanner()?.getStateId() !== ActionPlanners_Constants.StateId.Idle)    ||
            (war.getTurnManager().getPhaseCode() !== Turns_Constants.PhaseCode.Main)            ||
            (!war.checkIsHumanInTurn())                                                         ||
            (player.getCoEnergyType() !== Cos_Constants.EnergyTypeId.Trilogy)                   ||
            (!player.getCoSkills(CoSkills_Constants.SkillTypeId.Power).length)                  ||
            (player.getCoPowerEnergy() == null)
        ) {
            btn.setIsVisible(false);
        } else {
            btn.setIsVisible(true);
            btn.setIconSource(player.checkCanUseCoSkill(CoSkills_Constants.SkillTypeId.Power) ? `commonIcon0009` : `commonIcon0010`);
        }
    }

    private _updateBtnScop(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const player    = war.getPlayerInTurn();
        const btn       = this._btnScop;
        if ((war.getActionPlanner()?.getStateId() !== ActionPlanners_Constants.StateId.Idle)    ||
            (war.getTurnManager().getPhaseCode() !== Turns_Constants.PhaseCode.Main)            ||
            (!war.checkIsHumanInTurn())                                                         ||
            (player.getCoEnergyType() !== Cos_Constants.EnergyTypeId.Trilogy)                   ||
            (!player.getCoSkills(CoSkills_Constants.SkillTypeId.SuperPower).length)             ||
            (player.getCoSuperPowerEnergy() == null)
        ) {
            btn.setIsVisible(false);
        } else {
            btn.setIsVisible(true);
            btn.setIconSource(player.checkCanUseCoSkill(CoSkills_Constants.SkillTypeId.SuperPower) ? `commonIcon0011` : `commonIcon0012`);
        }
    }

    private _updateBtnTalentDraw(): void {
        const war = this.getOpenData()?.war;
        const btn = this._btnTalentDraw;
        if ((war == null) || (!war.getIsRunning())) {
            btn.setIsVisible(false);
            return;
        }

        const player = war.getPlayerInTurn();
        if ((war.getActionPlanner()?.getStateId() !== ActionPlanners_Constants.StateId.Idle) ||
            (war.getTurnManager().getPhaseCode() !== Turns_Constants.PhaseCode.Main)         ||
            (!war.checkIsHumanInTurn())                                                      ||
            (player.checkIsNeutral())                                                        ||
            (player.getAliveState() !== Players_Constants.AliveStateId.Alive)                ||
            (player.getUserId() !== Users_Model.getSelfUserId())
        ) {
            btn.setIsVisible(false);
            return;
        }

        const remainingCount = (player.getActiveTalentDraw() != null ? 1 : 0) + player.getPendingTalentDrawTicketArray().length;
        if (remainingCount <= 0) {
            btn.setIsVisible(false);
            return;
        }

        btn.setIsVisible(true);
        btn.setText(`${Lang_Utils.getText(Lang_TextType.TextType.TalentDraw)}(${remainingCount})`);
    }

    private _onTouchedBtnTalentDraw(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning()) || (war.getIsExecutingAction())) {
            return;
        }
        if ((war.getActionPlanner()?.getStateId() !== ActionPlanners_Constants.StateId.Idle) ||
            (war.getTurnManager().getPhaseCode() !== Turns_Constants.PhaseCode.Main)         ||
            (!war.checkIsHumanInTurn())
        ) {
            return;
        }

        const playerInTurn = war.getPlayerInTurn();
        if (playerInTurn.checkIsNeutral() ||
            (playerInTurn.getAliveState() !== Players_Constants.AliveStateId.Alive) ||
            (playerInTurn.getUserId() !== Users_Model.getSelfUserId())
        ) {
            return;
        }

        if (playerInTurn.getActiveTalentDraw() != null) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwTalentDrawPanel, { war : war });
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
            FloatText.showLang(Lang_TextType.TextType.NoEligibleTalentsAvailable);
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void (async () => {
            await SinglePlayerWars_LocalGateway.reqPlayerOpenTalentDraw(war);
            if (war.getIsRunning() && (war.getPlayerInTurn().getActiveTalentDraw() != null)) {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwTalentDrawPanel, { war : war });
            }
        })();
    }

    private _updateButtonsForRetract(): void {
        const canRetract = !!this.getOpenData()?.war.getRetractManager().getCanRetract();
        this._btnUndo.setIsVisible(canRetract);
        this._btnRedo.setIsVisible(canRetract);
    }

    private _updateBtnEndTurn(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        this._btnEndTurn.setIsVisible(
            (war.getActionPlanner()?.getStateId() === ActionPlanners_Constants.StateId.Idle)    &&
            (war.checkIsHumanInTurn())                                                          &&
            (war.getTurnManager().getPhaseCode() === Turns_Constants.PhaseCode.Main),
        );
    }

    private _updateBtnNextUnit(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const turnManager   = war.getTurnManager();
        const btn           = this._btnNextUnit;
        if ((war.getActionPlanner()?.getStateId() !== ActionPlanners_Constants.StateId.Idle)    ||
            (!war.checkIsHumanInTurn())                                                         ||
            (turnManager.getPhaseCode() !== Turns_Constants.PhaseCode.Main)
        ) {
            btn.setIsVisible(false);
        } else {
            btn.setIsVisible(true);
            btn.setIconSource(war.getIdleUnitGridIndex() == null ? `commonIcon0018` : `commonIcon0015`);

            const playerIndex       = turnManager.getPlayerIndexInTurn();
            let groundUnitsCount    = 0;
            let airUnitsCount       = 0;
            let navalUnitsCount     = 0;
            for (const unit of war.getUnitMap().getAllUnitsOnMap()) {
                if ((unit.getActionState() !== Units_Constants.ActionStateId.Idle)  ||
                    (unit.getPlayerIndex() !== playerIndex)
                ) {
                    continue;
                }

                const layer = unit.getTemplateCfg().getLayer();
                if (layer === Units_Constants.DisplayLayerId.Ground) {
                    ++groundUnitsCount;
                } else if (layer === Units_Constants.DisplayLayerId.Air) {
                    ++airUnitsCount;
                } else if (layer === Units_Constants.DisplayLayerId.Sea) {
                    ++navalUnitsCount;
                }
            }
            btn.setExtraText(`${groundUnitsCount} / ${airUnitsCount} / ${navalUnitsCount}`);
        }
    }

    private _updateBtnNextTile(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const btn = this._btnNextTile;
        if ((war.getActionPlanner()?.getStateId() !== ActionPlanners_Constants.StateId.Idle)    ||
            (!war.checkIsHumanInTurn())                                                         ||
            (war.getTurnManager().getPhaseCode() !== Turns_Constants.PhaseCode.Main)
        ) {
            btn.setIsVisible(false);
        } else {
            btn.setIsVisible(true);
            btn.setIconSource(war.getIdleBuildingGridIndex() == null ? `commonIcon0019` : `commonIcon0016`);
        }
    }

    private _updateBtnCancel(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const actionPlanner = war.getActionPlanner();
        if (actionPlanner == null) {
            return;
        }

        const state = actionPlanner.getStateId();
        this._btnCancel.setIsVisible(
            (state !== ActionPlanners_Constants.StateId.Idle)               &&
            (state !== ActionPlanners_Constants.StateId.ExecutingAction)    &&
            (!actionPlanner.checkIsStateRequesting())                       &&
            (war.checkIsHumanInTurn())                                      &&
            (war.getTurnManager().getPhaseCode() === Turns_Constants.PhaseCode.Main),
        );
    }
}

function createLabelForTaskObjectiveCategory(text: string): Ui_Interfaces_IUiLabel.IUiLabel {
    const label = new Ui_Components_UiLabel.UiLabel();
    label.setText(text);
    // label.setIsBold(true);
    label.setFontSize(8);
    label.setTextColor(0xC9D3DF);
    return label;
}
function createTaskObjectiveRenderer(data: DataForTaskObjectiveRenderer): TaskObjectiveRenderer {
    const renderer = new TaskObjectiveRenderer();
    renderer.setData(data);
    return renderer;
}
function getDataArrayForTaskObjectiveRenderer(war: BaseWar_Model_War.War, allTaskObjectiveArray: TaskObjective[], stateArray: TaskObjectiveState[], isMain: boolean): DataForTaskObjectiveRenderer[] {
    const dataArray: DataForTaskObjectiveRenderer[] = [];
    for (const taskObjective of allTaskObjectiveArray.filter(v => isMain === !!v.getIsMain())) {
        const objectiveId = taskObjective.getObjectiveId();
        if (!stateArray.find(v => (v.getObjectiveId()) === objectiveId)?.getIsHidden()) {
            dataArray.push({
                war           : war,
                taskObjective : taskObjective,
            });
        }
    }
    return dataArray;
}

interface DataForTaskObjectiveRenderer {
    taskObjective   : TaskObjective;
    war             : BaseWar_Model_War.War;
}
class TaskObjectiveRenderer extends Ui_Components_UiContainer.UiContainer {
    private readonly _groupCompleted!   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgCompleted!     : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelDesc!        : Ui_Interfaces_IUiLabel.IUiLabel;

    private _data           : DataForTaskObjectiveRenderer | null = null;

    public constructor() {
        super();

        Ui_Utils_UiSkinHelpers.loadSkinByPath(this, "component/taskObjective/TaskObjective002.exml");
    }

    public updateOnLoadedSkin(): void {
        this._updateView();
    }

    public setData(data: DataForTaskObjectiveRenderer): void {
        this._data = data;
        this._updateView();
    }
    public getData(): DataForTaskObjectiveRenderer | null {
        return this._data;
    }

    private _updateView(): void {
        const data = this.getData();
        if (data == null) {
            this.setIsVisible(false);
            return;
        } else {
            this.setIsVisible(true);
        }

        const taskObjective     = data.taskObjective;
        const objectiveId       = taskObjective.getObjectiveId();
        const maxProgress       = taskObjective.getMaxProgress();
        const currentProgress   = data.war.getTaskObjectiveManager().getStateArray().find(v => (v.getObjectiveId()) == objectiveId)?.getCurrentProgress() ?? 0;
        const labelDesc         = this._labelDesc;
        labelDesc.setText(`(${currentProgress}${maxProgress == null ? `` : ` / ${maxProgress}`}) ${Lang_Utils.getLanguageText({ textArray : taskObjective.getDesc() })}`);
        this.setUnscaledManualHeight(labelDesc.getScaledHeight());

        const groupCompleted = this._groupCompleted;
        if (maxProgress == null) {
            groupCompleted.setIsVisible(false);
        } else {
            groupCompleted.setIsVisible(true);
            this._imgCompleted.setIsVisible(currentProgress >= maxProgress);
        }
    }
}
