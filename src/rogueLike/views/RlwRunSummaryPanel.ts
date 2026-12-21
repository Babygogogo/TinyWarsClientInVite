import {
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ImageSource,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Constants,
    RogueLike_Mains_Provider,
    RogueLike_Utils,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    type GameConfigs_GameConfig,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internalLegacy.ts";
import type { ClearedLevelRecord } from "../../proto/schema/CommonProto/RogueLike/ClearedLevelRecord.ts";
import type { WorldSave } from "../../proto/schema/CommonProto/RogueLike/WorldSave.ts";

export type OpenData = {
    worldSave?             : WorldSave | null;
    isLeaderboardEligible? : boolean | null;
} | void;

export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!               : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                 : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!            : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _imgCoHead!             : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelHeaderInfo!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelLeaderboardNotice!: Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelTalentsTitle!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listTalent!            : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTalentRenderer>;
    private readonly _labelLevelsTitle!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listLevel!             : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForLevelRenderer>;
    private readonly _btnLeaderboard!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnBack!               : Ui_Interfaces_IUiButton.IUiButton;

    private _rlwCampaignId : number | null = null;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnLeaderboard, callback : this._onTouchedBtnLeaderboard },
            { ui : this._btnBack,        callback : this.closePanel },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listTalent.setItemRendererClass(TalentRenderer);
        this._listLevel.setItemRendererClass(LevelRenderer);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        await this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        await Promise.all([
            this._listTalent.removeAllItems(),
            this._listLevel.removeAllItems(),
        ]);
        await super._onClosed();
    }

    private _onTouchedBtnLeaderboard(): void {
        if (this._rlwCampaignId != null) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwLeaderboardPanel, {
                rlwCampaignId : this._rlwCampaignId,
            });
        }
    }

    private _onNotifyLanguageChanged(): void {
        this._updateView();
    }

    private async _updateView(): Promise<void> {
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwRunSummary);
        this._labelTalentsTitle.setLangText(Lang_TextType.TextType.RlwOwnedTalents);
        this._labelLevelsTitle.setLangText(Lang_TextType.TextType.RlwLevel);
        this._btnLeaderboard.setLangText(Lang_TextType.TextType.B0436);
        this._btnBack.setLangText(Lang_TextType.TextType.B0146);

        const openData  = this.getOpenData();
        const worldSave = openData?.worldSave ?? (await RogueLike_Mains_Provider.getWorldSave());
        if (worldSave == null) {
            return;
        }

        const rlwCampaignId = worldSave.getRlwCampaignId();
        this._rlwCampaignId = rlwCampaignId;

        const configVersion = worldSave.getConfigVersion();
        const [campaignInfo, gameConfig] = await Promise.all([
            RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId),
            configVersion
                ? GameConfigs_Provider.getGameConfig(configVersion).catch(() => GameConfigs_Provider.getLatestGameConfig())
                : GameConfigs_Provider.getLatestGameConfig(),
        ]);

        const campaignName = Lang_Utils.getLanguageText({ textArray : campaignInfo?.getNameArray() }) ?? `#${rlwCampaignId}`;
        const coId         = worldSave.getCoId();
        const coCfg        = gameConfig.getCoBasicCfg(coId);
        const coName       = coCfg?.getName() ?? `CO#${coId}`;
        const energyName   = Lang_Utils.getCoEnergyTypeName(worldSave.getLockedCoEnergyTypeId()) ?? Lang_Constants.UndefinedError;

        this._imgCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, coId) ?? Lang_Constants.UndefinedError);
        this._labelHeaderInfo.setText([
            `${Lang_Utils.getText(Lang_TextType.TextType.RlwCampaign)}: #${rlwCampaignId} ${campaignName}`,
            `CO: ${coName} (${energyName}) | ${Lang_Utils.getText(Lang_TextType.TextType.B1114)}: ${worldSave.getTotalScore()}`,
        ].join(`\n`));

        if (openData?.isLeaderboardEligible === false) {
            this._labelLeaderboardNotice.setIsVisible(true);
            this._labelLeaderboardNotice.setLangText(Lang_TextType.TextType.A1035);
        } else {
            this._labelLeaderboardNotice.setIsVisible(false);
            this._labelLeaderboardNotice.setText(``);
        }

        const talentDataArray: DataForTalentRenderer[] = [];
        for (const owned of worldSave.getOwnedTalentArray()) {
            const count = owned.getCount();
            if (count > 0) {
                talentDataArray.push({
                    talentId   : owned.getTalentId(),
                    count      : count,
                    gameConfig : gameConfig,
                });
            }
        }
        const levelDataArray: DataForLevelRenderer[] = worldSave.getClearedLevelRecordArray().map((record, index) => ({
            index         : index,
            rlwCampaignId : rlwCampaignId,
            record        : record,
        }));
        await Promise.all([
            this._listTalent.bindData(talentDataArray),
            this._listLevel.bindData(levelDataArray),
        ]);
    }
}

interface DataForTalentRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    count      : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}
class TalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForTalentRenderer> {
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        const cfg = openData.gameConfig.getRogueLikeTalentCfg(openData.talentId);
        if (cfg == null) {
            this._labelName.setText(`#${openData.talentId}`);
            this._labelOwnedCount.setText(RogueLike_Utils.formatOwnedTalentCountText(openData.count));
            return;
        }
        this._labelName.setText(RogueLike_Utils.getTalentName(openData.gameConfig, cfg));
        this._labelName.setTextColor(RogueLike_Utils.getRarityColor(cfg.getRarity() as RogueLike_Constants.RarityId));
        this._labelOwnedCount.setText(RogueLike_Utils.formatOwnedTalentCountText(openData.count));
    }
}

interface DataForLevelRenderer extends Ui_Types_UiListItemData.UiListItemData {
    index         : number;
    rlwCampaignId : number;
    record        : ClearedLevelRecord;
}
class LevelRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForLevelRenderer> {
    private readonly _labelLevelInfo! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelScore!     : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override async _doApplyOpenData(): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        const { index, rlwCampaignId, record } = openData;
        const levelId  = record.getLevelId();
        const diffName = Lang_Utils.getText(RogueLike_Utils.getDifficultyNameTextType(record.getDifficultyId() as RogueLike_Constants.DifficultyId));
        this._labelLevelInfo.setText(`#${index + 1} (ID ${levelId}) (${diffName})`);
        this._labelScore.setText(`${record.getInitialGold()} + ${record.getScore()}`);

        const mapRawData = await RogueLike_Mains_Provider.getLevelMapRawData(rlwCampaignId, levelId);
        if (this.getOpenData() === openData) {
            const levelName = Lang_Utils.getLanguageText({ textArray : mapRawData?.getMapNameArray() }) ?? `#${levelId}`;
            this._labelLevelInfo.setText(`#${index + 1} ${levelName} (${diffName})`);
        }
    }
}
