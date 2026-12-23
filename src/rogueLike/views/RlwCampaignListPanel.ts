import {
    FloatText,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Tween_Executor,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    Ui_Interfaces_IUiLayout,
    Users_Model,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internalLegacy.ts";
import type { WorldSave } from "../../proto/schema/CommonProto/RogueLike/WorldSave.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _btnBack!           : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupNavigator!    : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelSinglePlayer! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelRogueLike!    : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnAllTalents!     : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupCampaignList! : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _listCampaign!      : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForCampaignRenderer>;
    private readonly _labelNoCampaign!   : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupRight!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelCampaignName! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelLevelCount!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnExtraLink!      : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnLeaderboard!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelCampaignDesc! : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelSlotTitle!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelSlotInfo!     : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupRun!          : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnNewRun!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnContinueRun!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnAbandonRun!     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnReview!         : Ui_Interfaces_IUiButton.IUiButton;

    private _worldSave : WorldSave | null = null;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnBack,        callback : this._onTouchedBtnBack },
            { ui : this._btnAllTalents,  callback : this._onTouchedBtnAllTalents },
            { ui : this._btnExtraLink,   callback : this._onTouchedBtnExtraLink },
            { ui : this._btnLeaderboard, callback : this._onTouchedBtnLeaderboard },
            { ui : this._btnNewRun,      callback : this._onTouchedBtnNewRun },
            { ui : this._btnContinueRun, callback : this._onTouchedBtnContinueRun },
            { ui : this._btnReview,      callback : this._onTouchedBtnReview },
            { ui : this._btnAbandonRun,  callback : this._onTouchedBtnAbandonRun },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                callback : this._onNotifyLanguageChanged },
            { type : "MsgRlwAbandonRun",               callback : this._onNotifySaveChanged },
            { type : "MsgRlwStartRun",                 callback : this._onNotifyMsgRlwStartRun },
            { type : "MsgRlwConfirmLevelClear",        callback : this._onNotifySaveChanged },
            { type : "MsgRlwDiscardPendingLevelClear", callback : this._onNotifySaveChanged },
            { type : "MsgRlwLevelClearValidated",      callback : this._onNotifySaveChanged },
        ]);
        this._enableKeyEscapeToClosePanel(() => {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            this._onTouchedBtnBack();
        });

        this._listCampaign.setItemRendererClass(CampaignRenderer);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        await this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        await this._listCampaign.removeAllItems();
        await super._onClosed();
    }

    public setAndReviseSelectedCampaignId(newCampaignId: number | null): void {
        const listCampaign = this._listCampaign;
        const newIndex     = listCampaign.getRevisedFirstIndex(v => v?.rlwCampaignId === newCampaignId);
        listCampaign.setSelectedItemIndex(newIndex);
        this._updateSelectedCampaignInfo();
        this._updateGroupRun();
    }

    private _onTouchedBtnBack(): void {
        this.closePanel();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpmMainMenuPanel, void 0);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyTopPanel, void 0);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyBottomPanel, void 0);
    }

    private async _onTouchedBtnAllTalents(): Promise<void> {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwAllTalentListPanel, {
            gameConfig  : await GameConfigs_Provider.getLatestGameConfig(),
            initialCoId : this._worldSave?.getCoId() ?? null,
        });
    }

    private async _onTouchedBtnExtraLink(): Promise<void> {
        if ((!window) || (!window.open)) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        const rlwCampaignId = this._listCampaign.getFirstSelectedData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }
        const extraLink = (await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId))?.getExtraLink() ?? ``;
        if (extraLink.length > 0) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getContent : () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0269, extraLink),
                callback   : () => window.open(extraLink),
            });
        }
    }

    private _onTouchedBtnLeaderboard(): void {
        const rlwCampaignId = this._listCampaign.getFirstSelectedData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwLeaderboardPanel, {
            rlwCampaignId : rlwCampaignId,
        });
    }

    private _onTouchedBtnNewRun(): void {
        if (this._checkIsGuestUser()) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        const rlwCampaignId = this._listCampaign.getFirstSelectedData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const openSelectCo = async () => {
            const gameConfig         = await GameConfigs_Provider.getLatestGameConfig();
            const availableCoIdArray = gameConfig.getEnabledRlwInitialCoIdArray();
            if (availableCoIdArray.length <= 0) {
                FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                return;
            }

            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleCoIdPanel, {
                gameConfig         : gameConfig,
                availableCoIdArray : availableCoIdArray,
                currentCoId        : null,
                isBan              : false,
                keepOpenOnConfirm  : true,
                callbackOnConfirm  : coId => {
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwNewRun),
                        getContent : () => [
                            `CO: ${gameConfig.getCoBasicCfg(coId)?.getName() ?? `CO#${coId}`}`,
                            Lang_Utils.getText(Lang_TextType.TextType.A1041),
                            Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
                        ].join(`\n\n`),
                        callback : () => {
                            RogueLike_Mains_Gateway.reqRlwStartRun(rlwCampaignId, coId);
                            GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonChooseSingleCoIdPanel);
                        },
                    });
                },
            });
        };

        const worldSave = this._worldSave;
        if ((worldSave == null)                                                 ||
            (worldSave.getPhase() === RogueLike_Constants.RunPhase.Completed)
        ) {
            openSelectCo();
        } else {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwNewRun),
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1030),
                callback   : openSelectCo,
            });
        }
    }

    private _onTouchedBtnContinueRun(): void {
        const worldSave = this._worldSave;
        if (worldSave != null) {
            this.closePanel();
            RogueLike_Mains_Provider.openRlwFlowForWorldSave(worldSave);
        }
    }

    private _onTouchedBtnReview(): void {
        if (this._worldSave == null) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwRunSummaryPanel, {
            worldSave : this._worldSave,
        });
    }

    private _onTouchedBtnAbandonRun(): void {
        if (this._worldSave == null) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwAbandonRun),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1031),
            callback   : () => RogueLike_Mains_Gateway.reqRlwAbandonRun(),
        });
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
        this._updateSelectedCampaignInfo();
        this._updateSlotStatus();
    }

    private async _onNotifySaveChanged(): Promise<void> {
        await this._refreshWorldSave();
    }

    private _onNotifyMsgRlwStartRun(): void {
        this.closePanel();
        Helpers_GameFlow.gotoRlwCampPanel();
    }

    private _checkIsGuestUser(): boolean {
        const userId = Users_Model.getSelfUserId();
        return (!Users_Model.getIsLoggedIn()) || (userId == null) || ((userId >= 10000) && (userId <= 10099));
    }

    private async _updateView(): Promise<void> {
        this._updateComponentsForLanguage();

        const campaignIds = (await RogueLike_Mains_Provider.getEnabledCampaignIdArray()) ?? [];
        const dataArray   : DataForCampaignRenderer[] = campaignIds
            .concat()
            .sort((v1, v2) => v1 - v2)
            .map(rlwCampaignId => ({ rlwCampaignId : rlwCampaignId, panel : this }));

        if (dataArray.length <= 0) {
            this._labelNoCampaign.setIsVisible(true);
            this._listCampaign.setIsVisible(false);
            await this._listCampaign.removeAllItems();
        } else {
            this._labelNoCampaign.setIsVisible(false);
            this._listCampaign.setIsVisible(true);
            await this._listCampaign.bindData(dataArray);
            this.setAndReviseSelectedCampaignId(this._worldSave?.getRlwCampaignId() ?? null);
        }

        await this._refreshWorldSave();
    }

    private _updateComponentsForLanguage(): void {
        this._btnBack.setLangText(Lang_TextType.TextType.B0146);
        this._btnAllTalents.setLangText(Lang_TextType.TextType.RlwAllTalents);
        this._labelSinglePlayer.setLangText(Lang_TextType.TextType.B0138);
        this._labelRogueLike.setLangText(Lang_TextType.TextType.RogueLike);
        this._labelNoCampaign.setLangText(Lang_TextType.TextType.B0278);
        this._btnExtraLink.setLangText(Lang_TextType.TextType.B0423);
        this._btnLeaderboard.setLangText(Lang_TextType.TextType.B0436);
        this._labelSlotTitle.setLangText(Lang_TextType.TextType.B1221);
        this._btnNewRun.setLangText(Lang_TextType.TextType.RlwNewRun);
        this._btnContinueRun.setLangText(Lang_TextType.TextType.RlwContinueRun);
        this._btnReview.setLangText(Lang_TextType.TextType.B1541);
        this._btnAbandonRun.setLangText(Lang_TextType.TextType.RlwAbandonRun);

        this._groupNavigator.arrangeItems();
    }

    private async _updateSelectedCampaignInfo(): Promise<void> {
        const rlwCampaignId = this._listCampaign.getFirstSelectedData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            this._labelCampaignName.setText(Lang_Utils.getText(Lang_TextType.TextType.None));
            this._labelLevelCount.setText(``);
            this._labelCampaignDesc.setText(``);
            this._btnExtraLink.setIsVisible(false);
            this._btnLeaderboard.setIsVisible(false);
            return;
        }

        this._btnLeaderboard.setIsVisible(true);

        const info = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if (rlwCampaignId !== this._listCampaign.getFirstSelectedData()?.rlwCampaignId) {
            return;
        }

        const name        = Lang_Utils.getLanguageText({ textArray : info?.getNameArray() }) ?? `#${rlwCampaignId}`;
        const desc        = Lang_Utils.getLanguageText({ textArray : info?.getDescArray() }) ?? ``;
        const stageCount  = RogueLike_Utils.getActiveStages(info).length;
        const levelCount  = info?.getEnabledLevelIdArray().length ?? 0;
        const initialGold = info?.getRlwCampaignCfg()?.getInitialGold() ?? 0;
        const extraLink   = info?.getExtraLink() ?? ``;

        const countText   = levelCount > stageCount
            ? `${Lang_Utils.getText(Lang_TextType.TextType.RlwStage)}: ${stageCount} (${levelCount})`
            : `${Lang_Utils.getText(Lang_TextType.TextType.B1535)}: ${levelCount}`;
        this._labelCampaignName.setText(`#${rlwCampaignId} ${name}`);
        this._labelLevelCount.setText(`${countText} | ${Lang_Utils.getText(Lang_TextType.TextType.RlwInitialGold)}: ${initialGold}`);
        this._labelCampaignDesc.setText(desc);
        this._btnExtraLink.setIsVisible(extraLink.length > 0);
    }

    private async _refreshWorldSave(): Promise<void> {
        if (this._checkIsGuestUser()) {
            this._worldSave = null;
        } else {
            this._worldSave = await RogueLike_Mains_Provider.getWorldSave(true);
        }

        this._updateGroupRun();
        await this._updateSlotStatus();
    }

    private async _updateSlotStatus(): Promise<void> {
        const worldSave = this._worldSave;
        if (worldSave == null) {
            this._labelSlotInfo.setLangText(Lang_TextType.TextType.None);
            return;
        }

        const configVersion = worldSave.getConfigVersion();
        const [campaignInfo, gameConfig] = await Promise.all([
            RogueLike_Mains_Provider.getCampaignInfo(worldSave.getRlwCampaignId()),
            configVersion
                ? GameConfigs_Provider.getGameConfig(configVersion).catch(() => GameConfigs_Provider.getLatestGameConfig())
                : GameConfigs_Provider.getLatestGameConfig(),
        ]);
        if (this._worldSave !== worldSave) {
            return;
        }

        const campaignName = Lang_Utils.getLanguageText({ textArray : campaignInfo?.getNameArray() }) ?? `#${worldSave.getRlwCampaignId()}`;
        const coName       = gameConfig.getCoBasicCfg(worldSave.getCoId())?.getName() ?? `CO#${worldSave.getCoId()}`;
        const totalStages  = RogueLike_Utils.getActiveStages(campaignInfo).length || (campaignInfo?.getEnabledLevelIdArray().length ?? 0);
        const clearedCount = worldSave.getClearedLevelRecordArray().length;
        const phaseText    = getPhaseDisplayText(worldSave);

        this._labelSlotInfo.setText([
            `${Lang_Utils.getText(Lang_TextType.TextType.RlwCampaign)}: #${worldSave.getRlwCampaignId()} ${campaignName}`,
            `CO: ${coName} | ${Lang_Utils.getText(Lang_TextType.TextType.RlwStage)}: ${clearedCount}/${totalStages} | ${phaseText}`,
            `${Lang_Utils.getText(Lang_TextType.TextType.RlwGold)}: ${worldSave.getGold()} | ${Lang_Utils.getText(Lang_TextType.TextType.B1114)}: ${worldSave.getTotalScore()}`,
        ].join(`\n`));
    }

    private _updateGroupRun(): void {
        const group = this._groupRun;
        group.removeAllItems(false);

        const worldSave     = this._worldSave;
        const hasWorldSave  = worldSave != null;
        const isCompleted   = worldSave?.getPhase() === RogueLike_Constants.RunPhase.Completed;
        if (((!hasWorldSave) || (isCompleted))                                  &&
            (!this._checkIsGuestUser())                                         &&
            (this._listCampaign.getFirstSelectedData()?.rlwCampaignId != null)
        ) {
            group.addItem(this._btnNewRun, false);
        }

        if (hasWorldSave) {
            if (isCompleted) {
                group.addItem(this._btnReview, false);
            } else {
                group.addItem(this._btnContinueRun, false);
                group.addItem(this._btnAbandonRun, false);
            }
        }

        group.arrangeItems();
    }

    protected override async _showOpenAnimation(): Promise<void> {
        Tween_Executor.Executor.reset({
            obj        : this._btnBack,
            beginProps : { customAlpha : 0, customY : -20 },
            endProps   : { customAlpha : 1, customY : 20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupNavigator,
            beginProps : { customAlpha : 0, customY : -20 },
            endProps   : { customAlpha : 1, customY : 20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._btnAllTalents,
            beginProps : { customAlpha : 0, customY : -20 },
            endProps   : { customAlpha : 1, customY : 20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupCampaignList,
            beginProps : { customAlpha : 0, customX : -20 },
            endProps   : { customAlpha : 1, customX : 20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupRight,
            beginProps : { customAlpha : 0 },
            endProps   : { customAlpha : 1 },
        });
        await Timer_TimerModel.wait();
    }
    protected override async _showCloseAnimation(): Promise<void> {
        Tween_Executor.Executor.reset({
            obj        : this._btnBack,
            beginProps : { customAlpha : 1, customY : 20 },
            endProps   : { customAlpha : 0, customY : -20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupNavigator,
            beginProps : { customAlpha : 1, customY : 20 },
            endProps   : { customAlpha : 0, customY : -20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._btnAllTalents,
            beginProps : { customAlpha : 1, customY : 20 },
            endProps   : { customAlpha : 0, customY : -20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupCampaignList,
            beginProps : { customAlpha : 1, customX : 20 },
            endProps   : { customAlpha : 0, customX : -20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupRight,
            beginProps : { customAlpha : 1 },
            endProps   : { customAlpha : 0 },
        });
        await Timer_TimerModel.wait();
    }
}

function getPhaseDisplayText(worldSave: WorldSave): string {
    if (worldSave.getPendingLevelClear() != null) {
        return Lang_Utils.getText(Lang_TextType.TextType.RlwPendingClear);
    }
    switch (worldSave.getPhase()) {
        case RogueLike_Constants.RunPhase.PostBattleReward : return Lang_Utils.getText(Lang_TextType.TextType.RlwPostBattleTalent);
        case RogueLike_Constants.RunPhase.Completed        : return Lang_Utils.getText(Lang_TextType.TextType.RlwRunSummary);
        case RogueLike_Constants.RunPhase.InWar            : return Lang_Utils.getText(Lang_TextType.TextType.RlwContinueRun);
        case RogueLike_Constants.RunPhase.LevelReady       :
        default                                            : return Lang_Utils.getText(Lang_TextType.TextType.RlwCamp);
    }
}

interface DataForCampaignRenderer extends Ui_Types_UiListItemData.UiListItemData {
    rlwCampaignId : number;
    panel         : Panel;
}
class CampaignRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForCampaignRenderer> {
    private readonly _groupName!    : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelId!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelName!    : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._applySettingsForWholeTouch();
    }
    protected override _doApplyOpenData(): void {
        this._updateLabelName();
    }
    public override onItemTapEvent(): void {
        const openData = this.getOpenData();
        openData?.panel.setAndReviseSelectedCampaignId(openData.rlwCampaignId);
    }

    private async _updateLabelName(): Promise<void> {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        this._labelId.setText(`#${rlwCampaignId}`);
        this._labelName.setText(``);
        this._groupName.arrangeItems();

        const info = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if (rlwCampaignId === this.getOpenData()?.rlwCampaignId) {
            this._labelName.setText(Lang_Utils.getLanguageText({ textArray : info?.getNameArray() }) ?? Lang_Constants.UndefinedError);
            this._groupName.arrangeItems();
        }
    }
}
