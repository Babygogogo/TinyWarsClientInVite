import {
    BaseWar_Model_BwHudHelpers,
    Common_Model_CommonModel,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    ReplayWar_Model_RwWarBase,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Tiles_Constants_Common,
    Ui_Components_UiPanel,
    UiBridges_BoardCameraBridge,
    Users_Model,
    type BaseWar_Model_War,
    type Notifications_Mapping,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
} from "../../internalLegacy.ts";

export interface OpenData {
    war: BaseWar_Model_War.War;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _group!                : Ui_Interfaces_IUiContainer.IUiContainer;

    private readonly _layoutAttack!         : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelAttackTitle!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelAttackValue!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _layoutCounter!        : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelCounterTitle!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelCounterValue!    : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupCalculator!      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _groupSettingsSwitch!  : Ui_Interfaces_IUiContainer.IUiContainer;

    private readonly _groupSettings!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _groupCoz!             : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgCoz!               : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _groupCommandTower!    : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnSubCommandTower!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelCommandTower!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _imgCommandTower!      : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _btnAddCommandTower!   : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                     callback : this._onNotifyLanguageChanged },
            { type : "ZoomableContentsMoved",               callback : this._onNotifyZoomableContentsMoved },
            { type : "TileAnimationTick",                   callback : this._onNotifyTileAnimationTick },
            { type : "UnitAndTileTextureVersionChanged",    callback : this._onNotifyUnitAndTileTextureVersionChanged },
            { type : "BwCursorGridIndexChanged",            callback : this._onNotifyBwCursorGridIndexChanged },
            { type : "ActionPlannerMovePathChanged",        callback : this._onNotifyActionPlannerMovePathChanged },
            { type : "BwDamagePreviewSettingsChanged",      callback : this._onNotifyBwDamagePreviewSettingsChanged },
            { type : "BwBoardViewTransformChanged",         callback : this._onNotifyBwBoardViewTransformChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._groupCalculator,            callback : this._onTouchedGroupCalculator },
            { ui : this._groupSettingsSwitch,        callback : this._onTouchedGroupSettingsSwitch },
            { ui : this._groupCoz,                   callback : this._onTouchedGroupCoz },
            { ui : this._btnSubCommandTower,         callback : this._onTouchedBtnSubCommandTower },
            { ui : this._btnAddCommandTower,         callback : this._onTouchedBtnAddCommandTower },
        ]);
        this._btnAddCommandTower.setText(`+`);
        this._btnSubCommandTower.setText(`-`);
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
    private _onNotifyZoomableContentsMoved(): void {
        this._updatePosition();
    }
    private _onNotifyTileAnimationTick(): void {
        this._updateImgCommandTower();
    }
    private _onNotifyUnitAndTileTextureVersionChanged(): void {
        this._updateImgCommandTower();
    }
    private _onNotifyBwCursorGridIndexChanged(data: Notifications_Mapping.Mapping["BwCursorGridIndexChanged"]): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning()) || (data.cursor !== war.getCursor())) {
            return;
        }
        this._updateView();
    }
    private _onNotifyActionPlannerMovePathChanged(data: Notifications_Mapping.Mapping["ActionPlannerMovePathChanged"]): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning()) || (data.war !== war)) {
            return;
        }
        this._updateView();
    }
    private _onNotifyBwDamagePreviewSettingsChanged(data: Notifications_Mapping.Mapping["BwDamagePreviewSettingsChanged"]): void {
        if (data.war === this.getOpenData()?.war) {
            this._updateComponentsForDamage();
            this._updateGroupSettings();
            this._updatePosition();
        }
    }
    private _onNotifyBwBoardViewTransformChanged(data: Notifications_Mapping.Mapping["BwBoardViewTransformChanged"]): void {
        if (data.war === this.getOpenData()?.war) {
            this._updatePosition();
        }
    }

    private _onTouchedGroupCalculator(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const defenderGridIndex = war.getCursor()?.getGridIndex();
        if (defenderGridIndex == null) {
            return;
        }

        const data = BaseWar_Model_BwHudHelpers.buildDamageCalculatorData(war, defenderGridIndex);
        if (data == null) {
            if (war.getActionPlanner() != null) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            }
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonDamageCalculatorPanel, {
            war                  : war,
            needReviseWeaponType : false,
            data                 : data,
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedGroupSettingsSwitch(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);

        const nextIsEnabled = !war.getDamagePreviewSettings().isEnabled;
        if (nextIsEnabled) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0021),
            });
        }
        war.setDamagePreviewEnabled(nextIsEnabled);
    }

    private _onTouchedGroupCoz(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);

        const gridIndex         = war.getCursor()?.getGridIndex();
        const targetPlayerIndex = gridIndex ? war.getUnitMap().getUnitOnMap(gridIndex)?.getPlayerIndex() : undefined;
        if (targetPlayerIndex != null) {
            war.toggleDamagePreviewForcedInCoZone(targetPlayerIndex);
        }
    }

    private _onTouchedBtnSubCommandTower(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            return;
        }

        const gridIndex         = war.getCursor()?.getGridIndex();
        const targetPlayerIndex = gridIndex ? war.getUnitMap().getUnitOnMap(gridIndex)?.getPlayerIndex() : undefined;
        if (targetPlayerIndex != null) {
            war.adjustDamagePreviewExtraCommandTowerCount(targetPlayerIndex, -1);
        }
    }

    private _onTouchedBtnAddCommandTower(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            return;
        }

        const gridIndex         = war.getCursor()?.getGridIndex();
        const targetPlayerIndex = gridIndex ? war.getUnitMap().getUnitOnMap(gridIndex)?.getPlayerIndex() : undefined;
        if (targetPlayerIndex != null) {
            war.adjustDamagePreviewExtraCommandTowerCount(targetPlayerIndex, 1);
        }
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Functions for view.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _updateView(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            return;
        }

        this._updateComponentsForLanguage();
        this._updateComponentsForDamage();
        this._updateGroupSettingsSwitch();
        this._updateGroupSettings();
        this._updatePosition();
    }
    private _updateComponentsForDamage(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            return;
        }

        const gridIndex = war.getCursor()?.getGridIndex();
        if (gridIndex == null) {
            return;
        }

        const group   = this._group;
        const preview = BaseWar_Model_BwHudHelpers.calculateDamagePreview(war, gridIndex);
        if (preview == null) {
            group.setIsVisible(false);
            return;
        }

        group.setIsVisible(true);
        this._labelAttackValue.setText(`${preview.attackDamage == null ? `---` : preview.attackDamage} / ${preview.targetHp}`);
        this._labelCounterValue.setText(`${preview.counterDamage == null ? `---` : preview.counterDamage} / ${preview.attackerHp}`);
        this._layoutAttack.arrangeItems();
        this._layoutCounter.arrangeItems();
    }
    private _updateGroupSettingsSwitch(): void {
        this._groupSettingsSwitch.setIsVisible(!(this.getOpenData()?.war instanceof ReplayWar_Model_RwWarBase.RwWarBase));
    }
    private _updateGroupSettings(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            return;
        }

        const group         = this._group;
        const groupSettings = this._groupSettings;
        const settings      = war.getDamagePreviewSettings();
        if (!settings.isEnabled) {
            if (groupSettings.getIsVisible()) {
                groupSettings.setIsVisible(false);
                group.setUnscaledManualHeight(group.getUnscaledHeight() - groupSettings.getScaledHeight());
            }
            return;
        }

        {
            if (!groupSettings.getIsVisible()) {
                groupSettings.setIsVisible(true);
                group.setUnscaledManualHeight(group.getUnscaledHeight() + groupSettings.getScaledHeight());
            }
        }

        const gridIndex         = war.getCursor()?.getGridIndex();
        const targetPlayerIndex = gridIndex ? war.getUnitMap().getUnitOnMap(gridIndex)?.getPlayerIndex() : undefined;
        const settingsForEnemy  = settings.settings.find(v => v.playerIndex === targetPlayerIndex);
        this._imgCoz.setIsVisible(!!settingsForEnemy?.isForcedInCoZone);
        this._labelCommandTower.setText(`+${settingsForEnemy?.extraCommandTowerCount ?? 0}`);

        this._updateImgCommandTower();
        this._groupCommandTower.arrangeItems();
    }
    private _updateImgCommandTower(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            return;
        }

        const gridIndex = war.getCursor()?.getGridIndex();
        if (gridIndex == null) {
            return;
        }

        const targetPlayer = war.getUnitMap().getUnitOnMap(gridIndex)?.getPlayer();
        this._imgCommandTower.loadSource(Common_Model_CommonModel.getCachedTileObjectImageSource({
            version    : Users_Model.getSelfSettingsTextureVersion(),
            themeType  : Tiles_Constants_Common.ThemeTypeId.Normal,
            skinId     : targetPlayer?.getUnitAndTileSkinId() ?? 0,
            shapeId    : 0,
            objectType : Tiles_Constants_Common.ObjectTypeId.CommandTower,
            isDark     : false,
            tickCount  : Common_Model_CommonModel.getTileAnimationTickCount(),
        }));
    }

    private _updatePosition(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const gridIndex = war.getCursor()?.getGridIndex();
        if (gridIndex == null) {
            return;
        }

        const gridRect = UiBridges_BoardCameraBridge.gridToStageRect(gridIndex);
        if (gridRect == null) {
            return;
        }

        const { stageWidth, stageHeight } = UiBridges_BoardCameraBridge.getCameraSnapshot();
        const group       = this._group;
        const groupWidth  = group.getUnscaledWidth();
        const groupHeight = group.getUnscaledHeight();
        const anchorX     = gridRect.x + gridRect.width / 2;
        const anchorY     = gridRect.y;

        group.setX(Math.max(0, Math.min(anchorX - groupWidth / 2, stageWidth - groupWidth)));
        // 原本设计为预览框永远位于画面内，但有玩家反馈会导致操作阻挡，因此改成可以超出屏幕上沿
        // group.setY(Math.max(40, Math.min(anchorY - groupHeight, stageHeight - groupHeight)));
        group.setY(Math.max(-(groupHeight - 40), Math.min(anchorY - groupHeight, stageHeight - groupHeight)));
    }

    private _updateComponentsForLanguage(): void {
        this._labelAttackTitle.setLangText(Lang_TextType.TextType.B0077);
        this._labelCounterTitle.setLangText(Lang_TextType.TextType.B0078);

        this._layoutAttack.arrangeItems();
        this._layoutCounter.arrangeItems();
    }
}
