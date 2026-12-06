import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    type Notifications_Mapping,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Gateway,
    RogueLike_Utils,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    type Egret_Egret,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../../internal.ts";

export interface OpenData {
    rlwCampaignId : number;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!     : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!       : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnAddMap!   : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _listMap!     : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForRlwLevelRenderer>;
    private readonly _labelNoData! : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",       callback : this._onNotifyLanguageChanged },
            { type : "MsgRmCreateLevel",      callback : this._onNotifyMsgRmCreateLevel },
            { type : "MsgRmSetLevelEnabled",  callback : this._onNotifyMsgRmSetLevelEnabled },
            { type : "MsgRmSetLevelOrder",    callback : this._onNotifyMsgRmSetLevelOrder },
            { type : "MsgMeSubmitNormalMap",  callback : this._onNotifyMsgMeSubmitNormalMap },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,  callback : this.closePanel },
            { ui : this._btnAddMap, callback : this._onTouchedBtnAddMap },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listMap.setItemRendererClass(RlwLevelRenderer);

        this._updateView();
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        await this._listMap.removeAllItems();

        await super._onClosed();
    }

    private _onTouchedBtnAddMap(): void {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
            callback   : () => RogueLike_Managements_Gateway.reqRmCreateLevel(rlwCampaignId),
        });
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyMsgRmCreateLevel(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        this._updateComponentsForListMap();
    }
    private _onNotifyMsgRmSetLevelEnabled(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        this._updateComponentsForListMap();
    }
    private _onNotifyMsgRmSetLevelOrder(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        this._updateComponentsForListMap();
    }
    private _onNotifyMsgMeSubmitNormalMap(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgMeSubmitNormalMap"]>): void {
        const data      = (Helpers_Misc.getExisted(e.data)).msg;
        const slotIndex = data.getSlotIndex() ?? 0;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0440),
            callback   : async () => {
                const mapEditorData = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
                Helpers_GameFlow.gotoMapEditorWar({
                    mapRawData                : mapEditorData?.mapRawData,
                    slotIndex                 : slotIndex,
                    isReview                  : false,
                    srcNormalMapIdForAddEvent : null,
                    gridMarkData              : mapEditorData?.gridMarkData,
                });
            },
        });
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();

        this._updateTopButtons();
        this._updateComponentsForListMap();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B1045);
        this._labelNoData.setLangText(Lang_TextType.TextType.B0278);
    }

    private async _updateTopButtons(): Promise<void> {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        this._btnAddMap.setIsVisible(await RogueLike_Mains_Provider.checkIsSelfDesigner(rlwCampaignId));
    }

    private async _updateComponentsForListMap(): Promise<void> {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const label           = this._labelNoData;
        const list            = this._listMap;
        const allLevelIdArray = (await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId))?.getAllLevelIdArray();
        if (!allLevelIdArray?.length) {
            label.setIsVisible(true);
            await list.removeAllItems();
        } else {
            label.setIsVisible(false);

            const totalCount = allLevelIdArray.length;
            const dataArray  : DataForRlwLevelRenderer[] = allLevelIdArray.map((levelId, index) => ({
                index,
                totalCount,
                rlwCampaignId,
                levelId,
            }));
            await list.bindData(dataArray);
        }
    }
}

interface DataForRlwLevelRenderer extends Ui_Types_UiListItemData.UiListItemData {
    index         : number;
    totalCount    : number;
    rlwCampaignId : number;
    levelId       : number;
}
class RlwLevelRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForRlwLevelRenderer> {
    private readonly _imgBg!       : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelName!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnMoveUp!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnMoveDown! : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnEnable!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnImport!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnModify!   : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnMoveUp,   callback : this._onTouchedBtnMoveUp },
            { ui : this._btnMoveDown, callback : this._onTouchedBtnMoveDown },
            { ui : this._btnModify,   callback : this._onTouchedBtnModify },
            { ui : this._btnImport,   callback : this._onTouchedBtnImport },
            { ui : this._btnEnable,   callback : this._onTouchedBtnEnable },
        ]);

        this._btnMoveUp.setText(`↑`);
        this._btnMoveDown.setText(`↓`);
    }

    protected override _doApplyOpenData(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private async _onTouchedBtnMoveUp(): Promise<void> {
        await this._swapOrder(-1);
    }
    private async _onTouchedBtnMoveDown(): Promise<void> {
        await this._swapOrder(1);
    }
    private async _swapOrder(offset: -1 | 1): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { rlwCampaignId, index } = openData;
        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if (campaignInfo == null) {
            return;
        }

        const allLevelIdArray = campaignInfo.getAllLevelIdArray().concat();
        const targetIndex     = index + offset;
        if ((targetIndex < 0) || (targetIndex >= allLevelIdArray.length)) {
            return;
        }

        const tmp                    = allLevelIdArray[index];
        allLevelIdArray[index]       = allLevelIdArray[targetIndex];
        allLevelIdArray[targetIndex] = tmp;
        RogueLike_Managements_Gateway.reqRmSetLevelOrder(rlwCampaignId, allLevelIdArray);
    }

    private async _onTouchedBtnModify(): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { rlwCampaignId, levelId } = openData;
        const mapRawData = await RogueLike_Mains_Provider.getLevelMapRawData(rlwCampaignId, levelId);
        if (mapRawData == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0317),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0835),
            callback   : () => {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleMapEditorSlotPanel, {
                    currentSlotIndex     : 0,
                    needConfirmOverwrite : true,
                    needNonEmptySlot     : false,
                    getHelpText          : null,
                    callback             : slotIndex => {
                        MapEditor_Models_MeProxy.reqMeSubmitNormalMap({
                            slotIndex                 : slotIndex,
                            mapRawData                : mapRawData,
                            needReview                : false,
                            srcNormalMapIdForAddEvent : null,
                            gridMarkData              : null,
                        });
                    },
                });
            },
        });
    }
    private async _onTouchedBtnImport(): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { rlwCampaignId, levelId } = openData;
        const mapRawData = await RogueLike_Mains_Provider.getLevelMapRawData(rlwCampaignId, levelId);
        if (mapRawData == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0128),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0836),
            callback   : () => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleMapEditorSlotPanel, {
                currentSlotIndex     : 0,
                needConfirmOverwrite : true,
                needNonEmptySlot     : true,
                getHelpText          : () => Lang_Utils.getText(Lang_TextType.TextType.A0441),
                callback             : async slotIndex => {
                    const existingData = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
                    if (existingData == null) {
                        return;
                    }

                    const existingMapRawData = existingData.mapRawData;
                    if (existingMapRawData == null) {
                        return;
                    }

                    existingMapRawData.setCampaignMapData(null);

                    const rlwMapData = mapRawData.getRogueLikeMapData()?.clone() ?? null;
                    if (rlwMapData != null) {
                        const defaultRuleId = existingMapRawData.getTemplateWarRuleArray()?.[0]?.getRuleId() ?? 0;
                        RogueLike_Utils.ensureAllDifficultyRules(rlwMapData, defaultRuleId);
                    }
                    existingMapRawData.setRogueLikeMapData(rlwMapData);

                    const templateWarRuleArray = existingMapRawData.getTemplateWarRuleArray();
                    if (templateWarRuleArray) {
                        for (const warRule of templateWarRuleArray) {
                            warRule.setRuleAvailability(null);
                        }
                    }

                    MapEditor_Models_MeProxy.reqMeSubmitNormalMap({
                        slotIndex                 : slotIndex,
                        mapRawData                : existingMapRawData,
                        needReview                : false,
                        srcNormalMapIdForAddEvent : null,
                        gridMarkData              : existingData.gridMarkData,
                    });
                },
            }),
        });
    }
    private async _onTouchedBtnEnable(): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const rlwCampaignId = openData.rlwCampaignId;
        const campaignInfo  = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if (campaignInfo == null) {
            return;
        }

        const levelId = openData.levelId;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
            callback   : () => RogueLike_Managements_Gateway.reqRmSetLevelEnabled(
                rlwCampaignId,
                levelId,
                !campaignInfo.getEnabledLevelIdArray().includes(levelId),
            ),
        });
    }

    private _updateComponentsForLanguage(): void {
        this._btnModify.setLangText(Lang_TextType.TextType.B0317);
        this._btnImport.setLangText(Lang_TextType.TextType.B0128);
        this._updateLabelName();
        this._updateButtonsVisibility();
    }

    private async _updateLabelName(): Promise<void> {
        const label = this._labelName;
        label.setText(``);

        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { rlwCampaignId, levelId, index } = openData;
        const mapNameArray = (await RogueLike_Mains_Provider.getLevelMapRawData(rlwCampaignId, levelId))?.getMapNameArray();
        const newOpenData  = this.getOpenData();
        if ((rlwCampaignId === newOpenData?.rlwCampaignId) && (levelId === newOpenData?.levelId)) {
            label.setText(`#${index + 1} (ID ${levelId}) ${Lang_Utils.getLanguageText({ textArray : mapNameArray }) ?? Lang_Utils.getText(Lang_TextType.TextType.B0277)}`);
        }
    }

    private async _updateButtonsVisibility(): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { rlwCampaignId, levelId, index, totalCount } = openData;
        this._btnMoveUp.setIsVisible(false);
        this._btnMoveDown.setIsVisible(false);
        this._btnEnable.setIsVisible(false);
        this._btnModify.setIsVisible(false);
        this._btnImport.setIsVisible(false);

        const campaignInfo   = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        const isSelfDesigner = await RogueLike_Mains_Provider.checkIsSelfDesigner(rlwCampaignId);
        if ((campaignInfo != null)                                  &&
            (isSelfDesigner)                                        &&
            (rlwCampaignId === this.getOpenData()?.rlwCampaignId)   &&
            (levelId === this.getOpenData()?.levelId)
        ) {
            this._btnMoveUp.setIsVisible(index > 0);
            this._btnMoveDown.setIsVisible(index < totalCount - 1);
            this._btnEnable.setIsVisible(true);
            this._btnEnable.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B1140)}: ${Lang_Utils.getTextForYesOrNo(campaignInfo.getEnabledLevelIdArray().includes(levelId))}`);
            this._btnModify.setIsVisible(true);
            this._btnImport.setIsVisible(true);
        }
    }
}
