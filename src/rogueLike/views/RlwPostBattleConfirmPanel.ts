import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_Utils,
    Ui_Components_UiPanel,
    type Egret_Egret,
    type Notifications_Mapping,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
} from "../../internal.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!         : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!           : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelSubtitle!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDetails!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnConfirmClear! : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnDiscardClear! : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnConfirmClear, callback : this._onTouchedBtnConfirmClear },
            { ui : this._btnDiscardClear, callback : this._onTouchedBtnDiscardClear },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                callback : this._onNotifyLanguageChanged },
            { type : "MsgRlwConfirmLevelClear",        callback : this._onNotifyMsgRlwConfirmLevelClear },
            { type : "MsgRlwDiscardPendingLevelClear", callback : this._onNotifyMsgRlwDiscardPendingLevelClear },
        ]);
        this._setIsTouchMaskEnabled();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        await this._updateView();
    }

    private _onTouchedBtnConfirmClear(): void {
        RogueLike_Mains_Gateway.reqRlwConfirmLevelClear();
    }

    private _onTouchedBtnDiscardClear(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwDiscardClear),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1034),
            callback   : () => RogueLike_Mains_Gateway.reqRlwDiscardPendingLevelClear(),
        });
    }

    private _onNotifyLanguageChanged(): void {
        this._updateView();
    }

    private _onNotifyMsgRlwConfirmLevelClear(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgRlwConfirmLevelClear"]>): void {
        const msg = e.data?.msg;
        this.closePanel();
        RogueLike_Mains_Provider.openRlwFlowForWorldSave(msg?.getWorldSave() ?? null, msg?.getIsLeaderboardEligible() ?? undefined);
    }

    private _onNotifyMsgRlwDiscardPendingLevelClear(): void {
        this.closePanel();
        Helpers_GameFlow.gotoRlwCampPanel();
    }

    private async _updateView(): Promise<void> {
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwPendingClear);
        this._labelSubtitle.setLangText(Lang_TextType.TextType.A1033);
        this._btnConfirmClear.setLangText(Lang_TextType.TextType.RlwConfirmClear);
        this._btnDiscardClear.setLangText(Lang_TextType.TextType.RlwDiscardClear);

        const worldSave = await RogueLike_Mains_Provider.getWorldSave();
        const pending   = worldSave?.getPendingLevelClear();
        if ((worldSave == null) || (pending == null)) {
            this.closePanel();
            return;
        }

        const levelId     = pending.getLevelId();
        const mapRawData  = await RogueLike_Mains_Provider.getLevelMapRawData(worldSave.getRlwCampaignId(), levelId);
        const levelName   = Lang_Utils.getLanguageText({ textArray : mapRawData?.getMapNameArray() }) ?? `#${levelId}`;
        const diffName    = Lang_Utils.getText(RogueLike_Utils.getDifficultyNameTextType(pending.getDifficultyId() as RogueLike_Constants.DifficultyId));
        const initialGold = Math.max(0, worldSave.getCurrentLevelInitialGold() ?? worldSave.getGold());
        const levelScore  = Math.max(0, pending.getScore());
        const totalScore  = Math.min(2147483647, worldSave.getTotalScore() + initialGold + levelScore);

        this._labelDetails.setText([
            `${Lang_Utils.getText(Lang_TextType.TextType.RlwLevel)}: #${levelId} ${levelName} (${diffName})`,
            `${Lang_Utils.getText(Lang_TextType.TextType.B0191)}: ${pending.getTurns()} | Ops: ${pending.getOperationsCount()}`,
            `${Lang_Utils.getText(Lang_TextType.TextType.B0579)}: ${initialGold} + ${levelScore} | ${Lang_Utils.getText(Lang_TextType.TextType.RlwGold)}: +${levelScore}`,
            `${Lang_Utils.getText(Lang_TextType.TextType.B1114)}: ${worldSave.getTotalScore()} -> ${totalScore}`,
        ].join(`\n`));
    }
}
