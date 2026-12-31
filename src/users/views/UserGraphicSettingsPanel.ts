import {
    AppSessions_LocalSettingsController,
    AppSessions_UserSettingsController,
    GamePanels_Dict,
    LocalData_Storage,
    Lang_Utils,
    Helpers_AppEnv,
    Helpers_Compatibility,
    GamePanels_Manager,
    FloatText,
    Lang_Constants, Lang_TextType,
    Graphics_Constants,
    Ui_Components_UiPanel,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiSwitch,
} from "../../internalLegacy.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                  : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelTitle!               : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!                 : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _group!                    : Ui_Interfaces_IUiContainer.IUiContainer;

    private readonly _labelNewTexture!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchNewTexture!       : Ui_Interfaces_IUiSwitch.IUiSwitch;

    private readonly _labelShowGridBorder!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchShowGridBorder!   : Ui_Interfaces_IUiSwitch.IUiSwitch;

    private readonly _labelUnitFlickering!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchUnitFlickering!   : Ui_Interfaces_IUiSwitch.IUiSwitch;

    private readonly _labelUnitMoveFaster!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchUnitMoveFaster!   : Ui_Interfaces_IUiSwitch.IUiSwitch;

    private readonly _labelUnitAnimation!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchUnitAnimation!    : Ui_Interfaces_IUiSwitch.IUiSwitch;

    private readonly _labelTileAnimation!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchTileAnimation!    : Ui_Interfaces_IUiSwitch.IUiSwitch;

    private readonly _labelWeatherAnimation!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchWeatherAnimation! : Ui_Interfaces_IUiSwitch.IUiSwitch;

    private readonly _labelScreenVibration!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchScreenVibration!  : Ui_Interfaces_IUiSwitch.IUiSwitch;

    private readonly _groupButtons!             : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnSetOpacity!            : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSetOrientation!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSetStageScaler!        : Ui_Interfaces_IUiButton.IUiButton;

    private _unsubscribeUserSettingsController  : (() => void) | null = null;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                                     callback : this._onNotifyLanguageChanged },
            { type : "UnitAndTileTextureVersionChanged",                    callback : this._onNotifyUnitAndTileTextureVersionChanged },
            { type : "UserSettingsIsShowGridBorderChanged",                 callback : this._onNotifyUserSettingsIsShowGridBorderChanged },
            { type : "UserSettingsIsUnitFlickeringOnFullEnergyChanged",     callback : this._onNotifyUserSettingsIsUnitFlickeringOnFullEnergyChanged },
            { type : "UserSettingsUnitMoveAniSpeedMultiplierPctChanged",    callback : this._onNotifyUserSettingsUnitMoveAniSpeedMultiplierPctChanged },
            { type : "UserSettingsIsScreenVibrationEnabledChanged",         callback : this._onNotifyUserSettingIsScreenVibrationEnabled },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,               callback : this.closePanel },
            { ui : this._btnSetOpacity,          callback : this._onTouchedBtnSetOpacity },
            { ui : this._btnSetOrientation,      callback : this._onTouchedBtnSetOrientation },
            { ui : this._btnSetStageScaler,      callback : this._onTouchedBtnSetStageScaler },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._uiSwitchNewTexture.setCallbackOnTouch(() => {
            AppSessions_UserSettingsController.toggleTextureVersion();
        });
        this._uiSwitchUnitAnimation.setCallbackOnTouch(() => {
            AppSessions_LocalSettingsController.setShowUnitAnimation(!LocalData_Storage.getShowUnitAnimation());
            this._updateUiSwitchUnitAnimation(true);
        });
        this._uiSwitchTileAnimation.setCallbackOnTouch(() => {
            AppSessions_LocalSettingsController.setShowTileAnimation(!LocalData_Storage.getShowTileAnimation());
            this._updateUiSwitchTileAnimation(true);
        });
        this._uiSwitchWeatherAnimation.setCallbackOnTouch(() => {
            AppSessions_LocalSettingsController.setShowWeatherAnimation(!LocalData_Storage.getShowWeatherAnimation());
            this._updateUiSwitchWeatherAnimation(true);
        });
        this._uiSwitchShowGridBorder.setCallbackOnTouch(() => {
            AppSessions_UserSettingsController.toggleShowGridBorder();
        });
        this._uiSwitchUnitFlickering.setCallbackOnTouch(() => {
            AppSessions_UserSettingsController.toggleUnitFlickeringOnFullEnergy();
        });
        this._uiSwitchUnitMoveFaster.setCallbackOnTouch(() => {
            AppSessions_UserSettingsController.toggleUnitMoveFaster();
        });
        this._uiSwitchScreenVibration.setCallbackOnTouch(() => {
            AppSessions_UserSettingsController.toggleScreenVibrationEnabled();
        });

        this._updateView();
    }
    protected override _doApplyOpenData(): void {
        this._subscribeUserSettingsController();
        this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        this._unsubscribeFromUserSettingsController();
        await super._onClosed();
    }

    private _subscribeUserSettingsController(): void {
        if (this._unsubscribeUserSettingsController == null) {
            this._unsubscribeUserSettingsController = AppSessions_UserSettingsController.subscribe(() => {
                this._onUserSettingsControllerChanged();
            });
        }
    }
    private _unsubscribeFromUserSettingsController(): void {
        const unsubscribe = this._unsubscribeUserSettingsController;
        if (unsubscribe != null) {
            this._unsubscribeUserSettingsController = null;
            unsubscribe();
        }
    }
    private _onUserSettingsControllerChanged(): void {
        this._updateUiSwitchNewTexture(true);
        this._updateUiSwitchShowGridBorder(true);
        this._updateUiSwitchUnitFlickering(true);
        this._updateUiSwitchUnitMoveFaster(true);
        this._updateUiSwitchScreenVibration(true);
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }
    private _onNotifyUnitAndTileTextureVersionChanged(): void {
        this._updateUiSwitchNewTexture(true);
    }
    private _onNotifyUserSettingsIsShowGridBorderChanged(): void {
        this._updateUiSwitchShowGridBorder(true);
    }
    private _onNotifyUserSettingsIsUnitFlickeringOnFullEnergyChanged(): void {
        this._updateUiSwitchUnitFlickering(true);
    }
    private _onNotifyUserSettingsUnitMoveAniSpeedMultiplierPctChanged(): void {
        this._updateUiSwitchUnitMoveFaster(true);
    }
    private _onNotifyUserSettingIsScreenVibrationEnabled(): void {
        this._updateUiSwitchScreenVibration(true);
    }
    private _onTouchedBtnSetOpacity(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetOpacityPanel, void 0);
    }
    private _onTouchedBtnSetOrientation(): void {
        const inject = Helpers_AppEnv.getApkBridge();
        if (inject == null) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                getContent : () => Lang_Utils.getText(Helpers_Compatibility.isPc ? Lang_TextType.TextType.A0416 : Lang_TextType.TextType.A0417),
            });
        } else {
            let currentRotation: number;
            try {
                currentRotation = inject.getScreenOrientation();
            } catch {
                FloatText.showLang(Lang_TextType.TextType.A0840);
                return;
            }

            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
                getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B0159),
                currentNumber        : currentRotation,
                availableNumberArray : [0, 1, 2, 3],
                getNumberMainText    : num => {
                    switch (num) {
                        case 0  : return Lang_Utils.getText(Lang_TextType.TextType.B0377);
                        case 1  : return Lang_Utils.getText(Lang_TextType.TextType.B0419);
                        case 2  : return Lang_Utils.getText(Lang_TextType.TextType.B0591);
                        case 3  : return Lang_Utils.getText(Lang_TextType.TextType.B0597);
                        default : return Lang_Constants.UndefinedError;
                    }
                },
                callbackOnConfirm : num => {
                    if (!AppSessions_LocalSettingsController.setScreenOrientation(num)) {
                        FloatText.showLang(Lang_TextType.TextType.A0841);
                    }
                },
            });
        }
    }
    private _onTouchedBtnSetStageScaler(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetStageScalePanel, void 0);
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();

        this._updateUiSwitchNewTexture(false);
        this._updateUiSwitchShowGridBorder(false);
        this._updateUiSwitchUnitFlickering(false);
        this._updateUiSwitchUnitMoveFaster(false);
        this._updateUiSwitchUnitAnimation(false);
        this._updateUiSwitchTileAnimation(false);
        this._updateUiSwitchWeatherAnimation(false);
        this._updateUiSwitchScreenVibration(false);
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B0984);
        this._labelNewTexture.setLangText(Lang_TextType.TextType.B1280);
        this._labelShowGridBorder.setLangText(Lang_TextType.TextType.B0584);
        this._labelUnitFlickering.setLangText(Lang_TextType.TextType.B1165);
        this._labelUnitMoveFaster.setLangText(Lang_TextType.TextType.B1368);
        this._labelUnitAnimation.setLangText(Lang_TextType.TextType.B0629);
        this._labelTileAnimation.setLangText(Lang_TextType.TextType.B0630);
        this._labelWeatherAnimation.setLangText(Lang_TextType.TextType.B0985);
        this._labelScreenVibration.setLangText(Lang_TextType.TextType.B1397);
        this._btnSetOpacity.setLangText(Lang_TextType.TextType.B0827);
        this._btnSetOrientation.setLangText(Lang_TextType.TextType.B0159);
        this._btnSetStageScaler.setLangText(Lang_TextType.TextType.B0558);
    }
    private _updateUiSwitchNewTexture(isTween: boolean): void {
        const isOn = AppSessions_UserSettingsController.getEffectiveSettings().textureVersion === Graphics_Constants.TextureVersionId.V1;
        if ((!isTween) || (this._uiSwitchNewTexture.getIsSwitchOn() !== isOn)) {
            this._uiSwitchNewTexture.setIsSwitchOn(isOn, isTween);
        }
    }
    private _updateUiSwitchShowGridBorder(isTween: boolean): void {
        const isOn = AppSessions_UserSettingsController.getEffectiveSettings().isShowGridBorder;
        if ((!isTween) || (this._uiSwitchShowGridBorder.getIsSwitchOn() !== isOn)) {
            this._uiSwitchShowGridBorder.setIsSwitchOn(isOn, isTween);
        }
    }
    private _updateUiSwitchUnitFlickering(isTween: boolean): void {
        const isOn = AppSessions_UserSettingsController.getEffectiveSettings().isUnitFlickeringOnFullEnergy;
        if ((!isTween) || (this._uiSwitchUnitFlickering.getIsSwitchOn() !== isOn)) {
            this._uiSwitchUnitFlickering.setIsSwitchOn(isOn, isTween);
        }
    }
    private _updateUiSwitchUnitMoveFaster(isTween: boolean): void {
        const isOn = AppSessions_UserSettingsController.getEffectiveSettings().unitMoveAniSpeedMultiplierPct !== 100;
        if ((!isTween) || (this._uiSwitchUnitMoveFaster.getIsSwitchOn() !== isOn)) {
            this._uiSwitchUnitMoveFaster.setIsSwitchOn(isOn, isTween);
        }
    }
    private _updateUiSwitchUnitAnimation(isTween: boolean): void {
        this._uiSwitchUnitAnimation.setIsSwitchOn(LocalData_Storage.getShowUnitAnimation(), isTween);
    }
    private _updateUiSwitchTileAnimation(isTween: boolean): void {
        this._uiSwitchTileAnimation.setIsSwitchOn(LocalData_Storage.getShowTileAnimation(), isTween);
    }
    private _updateUiSwitchWeatherAnimation(isTween: boolean): void {
        this._uiSwitchWeatherAnimation.setIsSwitchOn(LocalData_Storage.getShowWeatherAnimation(), isTween);
    }
    private _updateUiSwitchScreenVibration(isTween: boolean): void {
        const isOn = AppSessions_UserSettingsController.getEffectiveSettings().isScreenVibrationEnabled;
        if ((!isTween) || (this._uiSwitchScreenVibration.getIsSwitchOn() !== isOn)) {
            this._uiSwitchScreenVibration.setIsSwitchOn(isOn, isTween);
        }
    }
}
