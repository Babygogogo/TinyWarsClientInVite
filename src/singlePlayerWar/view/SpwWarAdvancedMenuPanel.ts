import {
    ActionPlanners_Constants,
    ActionPlanners_States_RequestingPlayerDeleteUnit,
    ActionPlanners_States_RequestingPlayerSurrender,
    ActionPlanners_States_RequestingPlayerVoteForDraw,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    Maps_Constants,
    RogueLike_Wars_War,
    SinglePlayerMode_Model_SpmProxy,
    SinglePlayerWars_War,
    TestWar_Model_TwWar,
    Turns_Constants,
    Ui_Components_UiPanel,
    Units_Constants,
    Users_Model,
    Users_Proxy,
    type Egret_Egret,
    type Notifications_Mapping,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
} from "../../internal.ts";


export interface OpenData {
    war     : SinglePlayerWars_War.War;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!              : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!             : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupButtons!         : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnDeleteUnit!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnDeleteGame!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnUnitOpacity!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnMapRating!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnMarkGrid!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnFreeMode!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnEditMap!           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnOverrideSkin!      : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRotation!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnCustomCounter!     : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _btnSetDraw!           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSurrender!         : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                     callback : this._onNotifyLanguageChanged },
            { type : "UnitAndTileTextureVersionChanged",    callback : this._onNotifyUnitAndTileTextureVersionChanged },
            { type : "UserSettingsOpacitySettingsChanged",  callback : this._onNotifyUserSettingsOpacitySettingsChanged },
            { type : "MsgSpmDeleteWarSaveSlot",             callback : this._onNotifyMsgSpmDeleteWarSaveSlot },
            { type : "MsgUserSetMapRating",                 callback : this._onNotifyMsgUserSetMapRating },
            { type : "MsgMeSubmitNormalMap",                callback : this._onNotifyMsgMeSubmitNormalMap },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,                                   callback : this.closePanel },
            { ui : this._btnDeleteUnit,                              callback : this._onTouchedBtnDeleteUnit },
            { ui : this._btnFreeMode,                                callback : this._onTouchedBtnFreeMode },
            { ui : this._btnDeleteGame,                              callback : this._onTouchedBtnDeleteGame },
            { ui : this._btnUnitOpacity,                             callback : this._onTouchedBtnUnitOpacity },
            { ui : this._btnMapRating,                               callback : this._onTouchedBtnMapRating },
            { ui : this._btnMarkGrid,                                callback : this._onTouchedBtnMarkGrid },
            { ui : this._btnEditMap,                                 callback : this._onTouchedBtnEditMap },
            { ui : this._btnOverrideSkin,                            callback : this._onTouchedBtnOverrideSkin },
            { ui : this._btnRotation,                                callback : this._onTouchedBtnRotation },
            { ui : this._btnCustomCounter,                           callback : this._onTouchedBtnCustomCounter },

            { ui : this._btnSetDraw,                                 callback : this._onTouchedBtnSetDraw },
            { ui : this._btnSurrender,                               callback : this._onTouchedBtnSurrender },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Callbacks for notify.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _onNotifyUnitAndTileTextureVersionChanged(): void {
        this._updateView();
    }

    private _onNotifyUserSettingsOpacitySettingsChanged(): void {
        this._updateBtnUnitOpacity();
    }

    private _onNotifyMsgSpmDeleteWarSaveSlot(): void {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0141));
    }

    private _onNotifyMsgUserSetMapRating(): void {
        this._updateBtnMapRating();
    }

    private _onNotifyMsgMeSubmitNormalMap(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgMeSubmitNormalMap"]>): void {
        const slotIndex = ((Helpers_Misc.getExisted(e.data)).msg).getSlotIndex() ?? 0;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0872),
            callback   : async () => {
                const mapEditorData             = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
                const srcNormalMapIdForAddEvent = mapEditorData?.srcNormalMapIdForAddEvent ?? null;
                if (srcNormalMapIdForAddEvent == null) {
                    Helpers_GameFlow.gotoMapEditorWar({
                        mapRawData                : mapEditorData?.mapRawData,
                        slotIndex                 : slotIndex,
                        isReview                  : false,
                        srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                        gridMarkData              : mapEditorData?.gridMarkData,
                    });
                } else {
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                        getContent : () => Lang_Utils.getText(Lang_TextType.TextType.R0015),
                        callback   : () => Helpers_GameFlow.gotoMapEditorWar({
                            mapRawData                : mapEditorData?.mapRawData,
                            slotIndex                 : slotIndex,
                            isReview                  : false,
                            srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                            gridMarkData              : mapEditorData?.gridMarkData,
                        }),
                    });
                }
            },
        });
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Callbacks for ui.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _onTouchedBtnDeleteUnit(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        if (!this._checkCanDoAction()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        const gridIndex = war.getCursor()?.getGridIndex();
        if (gridIndex == null) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const unitMap       = war.getUnitMap();
        const unit          = unitMap.getVisibleUnitOnMap(gridIndex);
        const playerIndex   = war.getPlayerIndexInTurn();
        if (!unit) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0027));
        } else if ((unit.getPlayerIndex() !== playerIndex) || (unit.getActionState() !== Units_Constants.ActionStateId.Idle)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0028));
        } else if (unitMap.countUnitsOnMapForPlayer(playerIndex) <= 1) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0076));
        } else {
            const actionPlanner = war.getActionPlanner();
            if (actionPlanner == null) {
                FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                return;
            }

            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0081),
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0029),
                callback   : () => ActionPlanners_States_RequestingPlayerDeleteUnit.RequestingPlayerDeleteUnit.getInstance().doApplyOnChooseAction(actionPlanner),
            });
        }
    }

    private async _onTouchedBtnFreeMode(): Promise<void> {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        if (!this._checkCanDoAction()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        if (war.getPlayerManager().getAliveOrDyingTeamsCount(false) < 2) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0199));
            return;
        }

        const warData   = war.serializeForCreateMfr();
        const errorCode = TestWar_Model_TwWar.TwWar.getErrorCodeForInitForMfw(warData, war.getGcData());
        if (errorCode) {
            FloatText.show(Lang_Utils.getErrorText(errorCode));
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => `${Lang_Utils.getText(Lang_TextType.TextType.R0007)}\n\n\n${Lang_Utils.getText(Lang_TextType.TextType.A0201)}`,
            callback   : () => {
                Helpers_GameFlow.gotoMfrCreateSettingsPanel(warData);
            },
        });
    }

    private _onTouchedBtnDeleteGame(): void {
        if (!this._checkCanDoAction()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        const saveSlotIndex = this.getOpenData()?.war.getSaveSlotIndex();
        if (saveSlotIndex == null) {
            FloatText.showLang(Lang_TextType.TextType.A0929);
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0140),
            callback   : () => {
                SinglePlayerMode_Model_SpmProxy.reqSpmDeleteWarSaveSlot(saveSlotIndex);
            },
        });
    }

    private _onTouchedBtnUnitOpacity(): void {
        Users_Model.reqTickSelfSettingsUnitOpacity();
    }

    private _onTouchedBtnMapRating(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const normalMapId   = Helpers_Misc.getExisted(war.getNormalMapId());
        const minValue      = Maps_Constants.Common.MinRating;
        const maxValue      = Maps_Constants.Common.MaxRating;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0363),
            currentValue : Users_Model.getMapRating(normalMapId) || 0,
            minValue     : minValue,
            maxValue     : maxValue,
            callback     : value => {
                Users_Proxy.reqUserSetMapRating(normalMapId, value);
            },
        });
    }

    private _onTouchedBtnMarkGrid(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwMarkGridPanel, { war : war });
        this.closePanel();
    }

    private _onTouchedBtnEditMap(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleMapEditorSlotPanel, {
            currentSlotIndex     : 0,
            needConfirmOverwrite : true,
            needNonEmptySlot     : false,
            getHelpText          : null,
            callback             : async slotIndex => MapEditor_Models_MeProxy.reqMeSubmitNormalMap({
                slotIndex                 : slotIndex,
                mapRawData                : await war.serializeForMap(),
                needReview                : false,
                srcNormalMapIdForAddEvent : null,
                gridMarkData              : null,
            }),
        });
    }

    private _onTouchedBtnOverrideSkin(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseOverridingSkinIdPanel, { war : war });
    }

    private _onTouchedBtnRotation(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwBoardTransformPanel, { war : war });
        this.closePanel();
    }

    private _onTouchedBtnCustomCounter(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwCustomCounterListPanel, { war : war });
    }

    private _onTouchedBtnSetDraw(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        if (!this._checkCanDoAction()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        const playerIndex       = war.getPlayerInTurn().getPlayerIndex();
        const drawVoteManager   = war.getDrawVoteManager();
        if ((!drawVoteManager.checkCanVote(playerIndex, true))  &&
            (!drawVoteManager.checkCanVote(playerIndex, false))
        ) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0240));
            return;
        }

        const actionPlanner = war.getActionPlanner();
        if (actionPlanner == null) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const state = ActionPlanners_States_RequestingPlayerVoteForDraw.RequestingPlayerVoteForDraw.getInstance();
        if (!drawVoteManager.checkHasOngoingVote()) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0031),
                callback   : () => state.doApplyOnChooseAction(actionPlanner, playerIndex, true),
            });
        } else {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getContent        : () => Lang_Utils.getText(Lang_TextType.TextType.A0241),
                getTextForConfirm : () => Lang_Utils.getText(Lang_TextType.TextType.B0214),
                getTextForCancel  : () => Lang_Utils.getText(Lang_TextType.TextType.B0215),
                showButtonClose   : true,
                callback          : () => {
                    state.doApplyOnChooseAction(actionPlanner, playerIndex, true);
                    this.closePanel();
                },
                callbackOnCancel : () => {
                    state.doApplyOnChooseAction(actionPlanner, playerIndex, false);
                    this.closePanel();
                },
            });
        }
    }

    private _onTouchedBtnSurrender(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        if (!this._checkCanDoAction()) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        const actionPlanner = war.getActionPlanner();
        if (actionPlanner == null) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0055),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0026),
            callback   : () => {
                ActionPlanners_States_RequestingPlayerSurrender.RequestingPlayerSurrender.getInstance().doApplyOnChooseAction(actionPlanner, war.getPlayerIndexInTurn());
                this.closePanel();
            },
        });
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Functions for view.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _updateView(): void {
        this._updateComponentsForLanguage();

        this._updateGroupButtons();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B0155);
        this._btnDeleteUnit.setLangText(Lang_TextType.TextType.B0081);
        this._btnFreeMode.setLangText(Lang_TextType.TextType.B1285);
        this._btnDeleteGame.setLangText(Lang_TextType.TextType.B0420);
        this._btnMarkGrid.setLangText(Lang_TextType.TextType.B1108);
        this._btnSurrender.setLangText(Lang_TextType.TextType.B0055);
        this._btnEditMap.setLangText(Lang_TextType.TextType.B0458);
        this._btnOverrideSkin.setLangText(Lang_TextType.TextType.B0609);
        this._btnRotation.setLangText(Lang_TextType.TextType.B1482);
        this._btnCustomCounter.setLangText(Lang_TextType.TextType.B1143);
        this._updateBtnUnitOpacity();
        this._updateBtnMapRating();
        this._updateBtnSetDraw();
    }

    private _updateBtnUnitOpacity(): void {
        this._btnUnitOpacity.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B0747)}: ${Users_Model.getSelfSettingsOpacitySettings()?.getUnitOpacity() ?? 100}%`);
    }

    private _updateBtnMapRating(): void {
        const btn           = this._btnMapRating;
        const normalMapId   = this.getOpenData()?.war.getNormalMapId();
        if (normalMapId == null) {
            btn.setIsVisible(false);
        } else {
            btn.setIsVisible(true);
            btn.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B0804)}: ${Users_Model.getMapRating(normalMapId) ?? `--`}`);
        }
    }

    private _updateBtnSetDraw(): void {
        this._btnSetDraw.setLangText(!this.getOpenData()?.war.getDrawVoteManager().checkHasOngoingVote()
            ? Lang_TextType.TextType.B0690
            : Lang_TextType.TextType.B0841,
        );
    }

    private _updateGroupButtons(): void {
        const group = this._groupButtons;
        group.removeAllItems(false);

        const war = this.getOpenData()?.war;
        group.addItem(this._btnFreeMode, false);
        group.addItem(this._btnOverrideSkin, false);
        group.addItem(this._btnRotation, false);
        group.addItem(this._btnDeleteUnit, false);
        if (!(war instanceof RogueLike_Wars_War.War)) {
            group.addItem(this._btnDeleteGame, false);
        }
        group.addItem(this._btnUnitOpacity, false);
        group.addItem(this._btnMarkGrid, false);
        group.addItem(this._btnEditMap, false);
        if (war?.getNormalMapId() != null) {
            group.addItem(this._btnMapRating, false);
        }
        if (war?.getWarEventManager().checkIsCustomCounterRelevant()) {
            group.addItem(this._btnCustomCounter, false);
        }
        group.arrangeItems();

        this._group.setUnscaledManualHeight(group.getScaledHeight() + 130);
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Other functions.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _checkCanDoAction(): boolean {
        const war = this.getOpenData()?.war;
        return (war != null)
            && (war.checkIsHumanInTurn())
            && (war.getTurnManager().getPhaseCode() === Turns_Constants.PhaseCode.Main)
            && ((war.getActionPlanner()?.getStateId() ?? ActionPlanners_Constants.StateId.Idle) === ActionPlanners_Constants.StateId.Idle);
    }
}
