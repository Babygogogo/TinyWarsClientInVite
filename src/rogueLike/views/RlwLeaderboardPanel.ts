import {
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ImageSource,
    Helpers_Text,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Constants,
    RogueLike_Mains_Provider,
    RogueLike_Utils,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    Users_Model,
    type GameConfigs_GameConfig,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internalLegacy.ts";
import type { SingleData } from "../../proto/schema/CommonProto/Leaderboard/LbRlwCampaign/SingleData.ts";
import type { ClearedLevelRecord } from "../../proto/schema/CommonProto/RogueLike/ClearedLevelRecord.ts";

export interface OpenData {
    rlwCampaignId : number;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!               : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                 : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!            : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelVersion!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelNoData!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listRank!              : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForRankRenderer>;

    private readonly _imgDetailCoHead!       : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelDetailHeader!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnDetailUser!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnDetailCo!           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelDetailTalentsTitle!: Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listDetailTalent!      : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForDetailTalentRenderer>;
    private readonly _labelDetailLevelsTitle!: Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listDetailLevel!       : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForDetailLevelRenderer>;

    private _gameConfig    : GameConfigs_GameConfig.GameConfig | null = null;
    private _selectedEntry : SingleData | null = null;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnClose,      callback : this.closePanel },
            { ui : this._btnDetailUser, callback : this._onTouchedBtnDetailUser },
            { ui : this._btnDetailCo,   callback : this._onTouchedBtnDetailCo },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listRank.setItemRendererClass(RankRenderer);
        this._listDetailTalent.setItemRendererClass(DetailTalentRenderer);
        this._listDetailLevel.setItemRendererClass(DetailLevelRenderer);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        await this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        this._selectedEntry = null;
        await Promise.all([
            this._listRank.removeAllItems(),
            this._listDetailTalent.removeAllItems(),
            this._listDetailLevel.removeAllItems(),
        ]);
        await super._onClosed();
    }

    public async setSelectedIndex(index: number): Promise<void> {
        this._listRank.setSelectedItemIndex(index);
        this._selectedEntry = this._listRank.getBoundDataArray()?.[index]?.entry ?? null;
        await this._updateDetailArea();
    }

    private _onTouchedBtnDetailUser(): void {
        const userId = this._selectedEntry?.getUserId();
        if (userId != null) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, { userId : userId });
        }
    }

    private _onTouchedBtnDetailCo(): void {
        const coId       = this._selectedEntry?.getCoId();
        const gameConfig = this._gameConfig;
        if ((coId != null) && (gameConfig != null)) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonCoInfoPanel, { gameConfig : gameConfig, coId : coId });
        }
    }

    private _onNotifyLanguageChanged(): void {
        this._updateView();
    }

    private async _updateView(): Promise<void> {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        this._labelTitle.setLangText(Lang_TextType.TextType.B0436);
        this._labelNoData.setLangText(Lang_TextType.TextType.B0278);
        this._labelDetailTalentsTitle.setLangText(Lang_TextType.TextType.RlwOwnedTalents);
        this._labelDetailLevelsTitle.setLangText(Lang_TextType.TextType.RlwLevel);
        this._btnDetailUser.setLangText(Lang_TextType.TextType.B0031);
        this._btnDetailCo.setText(`CO`);

        const [campaignInfo, leaderboard] = await Promise.all([
            RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId),
            RogueLike_Mains_Provider.getLeaderboard(rlwCampaignId, true),
        ]);
        if (rlwCampaignId !== this.getOpenData()?.rlwCampaignId) {
            return;
        }

        const campaignName = Lang_Utils.getLanguageText({ textArray : campaignInfo?.getNameArray() }) ?? `#${rlwCampaignId}`;
        this._labelTitle.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B0436)} - #${rlwCampaignId} ${campaignName}`);

        const configVersion = leaderboard?.getConfigVersion() ?? ``;
        this._labelVersion.setText(configVersion ? `${Lang_Utils.getText(Lang_TextType.TextType.B1104)}\n${configVersion}` : ``);

        const gameConfig = configVersion
            ? await GameConfigs_Provider.getGameConfig(configVersion).catch(() => GameConfigs_Provider.getLatestGameConfig())
            : await GameConfigs_Provider.getLatestGameConfig();
        this._gameConfig = gameConfig;

        const entries = leaderboard?.getDataArray() ?? [];
        const dataArray: DataForRankRenderer[] = entries.map((entry, index) => ({
            index      : index,
            rank       : index + 1,
            entry      : entry,
            gameConfig : gameConfig,
            panel      : this,
        }));

        if (dataArray.length <= 0) {
            this._labelNoData.setIsVisible(true);
            this._selectedEntry = null;
            await this._listRank.removeAllItems();
            await this._updateDetailArea();
        } else {
            this._labelNoData.setIsVisible(false);
            await this._listRank.bindData(dataArray);
            await this.setSelectedIndex(0);
        }
    }

    private async _updateDetailArea(): Promise<void> {
        const entry      = this._selectedEntry;
        const gameConfig = this._gameConfig;
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if ((entry == null) || (gameConfig == null) || (rlwCampaignId == null)) {
            this._imgDetailCoHead.setIsVisible(false);
            this._labelDetailHeader.setText(``);
            this._btnDetailUser.setIsVisible(false);
            this._btnDetailCo.setIsVisible(false);
            await Promise.all([
                this._listDetailTalent.removeAllItems(),
                this._listDetailLevel.removeAllItems(),
            ]);
            return;
        }

        this._imgDetailCoHead.setIsVisible(true);
        this._btnDetailUser.setIsVisible(true);
        this._btnDetailCo.setIsVisible(true);

        const coId   = entry.getCoId();
        const userId = entry.getUserId();
        const coName = gameConfig.getCoBasicCfg(coId)?.getName() ?? `CO#${coId}`;
        this._imgDetailCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, coId) ?? Lang_Constants.UndefinedError);

        const nickname  = (await Users_Model.getUserNickname(userId)) ?? `#${userId}`;
        const timeText  = Lang_Utils.getTimestampShortText(entry.getCompletedTimestamp());
        this._labelDetailHeader.setText(
            `${nickname}\n${Lang_Utils.getText(Lang_TextType.TextType.B0579)}: ${entry.getScore()} | ${coName}\n${timeText}`,
        );

        const talentData: DataForDetailTalentRenderer[] = [];
        for (const owned of entry.getOwnedTalentArray()) {
            const count = owned.getCount();
            if (count > 0) {
                talentData.push({
                    talentId   : owned.getTalentId(),
                    count      : count,
                    gameConfig : gameConfig,
                });
            }
        }
        const levelData: DataForDetailLevelRenderer[] = entry.getClearedLevelRecordArray().map((record, index) => ({
            index         : index,
            rlwCampaignId : rlwCampaignId,
            record        : record,
        }));
        await Promise.all([
            this._listDetailTalent.bindData(talentData),
            this._listDetailLevel.bindData(levelData),
        ]);
    }
}

interface DataForRankRenderer extends Ui_Types_UiListItemData.UiListItemData {
    index      : number;
    rank       : number;
    entry      : SingleData;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    panel      : Panel;
}
class RankRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForRankRenderer> {
    private readonly _labelRank!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _imgCoHead!         : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelNickname!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelCoAndTalents! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelScore!        : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._applySettingsForWholeTouch();
    }
    protected override async _doApplyOpenData(): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { rank, entry, gameConfig } = openData;
        const userId      = entry.getUserId();
        const coId        = entry.getCoId();
        const coName      = gameConfig.getCoBasicCfg(coId)?.getName() ?? `CO#${coId}`;
        const talentCount = RogueLike_Utils.getTotalOwnedTalentCount(entry.getOwnedTalentArray());

        this._imgCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, coId) ?? Lang_Constants.UndefinedError);
        this._labelRank.setText(`${rank}${Helpers_Text.getSuffixForRankIndex(rank)}`);
        this._labelNickname.setText(`#${userId}`);
        this._labelCoAndTalents.setText(`${coName} | ${talentCount} ${Lang_Utils.getText(Lang_TextType.TextType.RlwOwnedTalents)}`);
        this._labelScore.setText(`${entry.getScore()}`);

        const nickname = await Users_Model.getUserNickname(userId);
        if ((this.getOpenData() === openData) && (nickname != null)) {
            this._labelNickname.setText(nickname);
        }
    }
    public override onItemTapEvent(): void {
        const openData = this.getOpenData();
        if (openData != null) {
            openData.panel.setSelectedIndex(openData.index);
        }
    }
}

interface DataForDetailTalentRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    count      : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}
class DetailTalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForDetailTalentRenderer> {
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const labelName         = this._labelName;
        const labelOwnedCount   = this._labelOwnedCount;
        const cfg               = openData.gameConfig.getRogueLikeTalentCfg(openData.talentId);
        if (cfg == null) {
            labelName.setText(`#${openData.talentId}`);
            labelOwnedCount.setText(RogueLike_Utils.formatOwnedTalentCountText(openData.count));
            return;
        }
        labelName.setText(RogueLike_Utils.getTalentName(openData.gameConfig, cfg));
        labelName.setTextColor(RogueLike_Utils.getRarityColor(cfg.getRarity()));
        labelOwnedCount.setText(`x ${RogueLike_Utils.formatTalentCountText(openData.count)}`);
    }
}

interface DataForDetailLevelRenderer extends Ui_Types_UiListItemData.UiListItemData {
    index         : number;
    rlwCampaignId : number;
    record        : ClearedLevelRecord;
}
class DetailLevelRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForDetailLevelRenderer> {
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
