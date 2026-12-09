import {
    Lang_TextType,
    RogueLike_Constants,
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
} from "../../internal.ts";
import type { OwnedTalentData } from "../../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";

export interface OpenData {
    gameConfig       : GameConfigs_GameConfig.GameConfig;
    ownedTalentArray : readonly OwnedTalentData[];
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!         : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!           : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelNoOwned!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listOwnedTalent! : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForOwnedTalentRenderer>;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnClose, callback : this.closePanel },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listOwnedTalent.setItemRendererClass(OwnedTalentRenderer);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        await this._updateView();
    }

    protected override async _onClosed(): Promise<void> {
        await this._listOwnedTalent.removeAllItems();
        await super._onClosed();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateView();
    }

    private async _updateView(): Promise<void> {
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwOwnedTalents);
        this._labelNoOwned.setLangText(Lang_TextType.TextType.None);

        const openData = this.getOpenData();
        if (openData == null) {
            this._labelNoOwned.setIsVisible(true);
            await this._listOwnedTalent.removeAllItems();
            return;
        }

        const { gameConfig, ownedTalentArray } = openData;
        const dataArray: DataForOwnedTalentRenderer[] = [];
        for (const owned of ownedTalentArray) {
            const count = owned.getCount();
            if (count <= 0) {
                continue;
            }
            const talentId = owned.getTalentId();
            if (gameConfig.getRogueLikeTalentCfg(talentId) != null) {
                dataArray.push({
                    talentId,
                    count,
                    gameConfig,
                });
            }
        }

        this._labelNoOwned.setIsVisible(dataArray.length <= 0);
        await this._listOwnedTalent.bindData(dataArray);
    }
}

interface DataForOwnedTalentRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    count      : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}
class OwnedTalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForOwnedTalentRenderer> {
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!       : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, count, gameConfig } = openData;
        const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
        if (cfg == null) {
            return;
        }

        const rarity        = cfg.getRarity() as RogueLike_Constants.RarityId;
        const maxStackCount = cfg.getMaxStackCount();
        this._labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
        this._labelName.setTextColor(RogueLike_Utils.getRarityColor(rarity));
        this._labelOwnedCount.setText(`x ${RogueLike_Utils.formatTalentCountText(count, maxStackCount)}`);
        this._labelDesc.setText(RogueLike_Utils.getTalentDesc(gameConfig, cfg));
    }
}
