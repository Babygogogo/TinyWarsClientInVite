import {
    Stages_Constants,
    Numbers_Utils,
    Sounds_SoundPlayer,
    Sounds_Constants,
    Lang_Constants, Lang_TextType,
    Ui_Components_UiPanel,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScroller,
} from "../../internalLegacy.ts";

export interface OpenData {
    getTitle          : () => string;
    getContent        : () => string;
    callback?         : () => unknown;
    callbackOnClose?  : () => unknown;
}

export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!      : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _scrContent!   : Ui_Interfaces_IUiScroller.IUiScroller<Ui_Interfaces_IUiContainer.IUiContainer>;
    private readonly _labelContent! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnConfirm!   : Ui_Interfaces_IUiButton.IUiButton;

    private _activeOpenData : OpenData | null = null;
    private _isHandled      = false;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnConfirm, callback : this._onTouchedBtnClose },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._enableKeyEscapeToClosePanel(() => {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            this._onTouchedBtnClose();
        });
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        const prevOpenData   = this._activeOpenData;
        const prevHandled    = this._isHandled;
        const openData       = this.getOpenData() ?? null;
        this._activeOpenData = openData;
        this._isHandled      = false;

        if ((prevOpenData != null) && (!prevHandled)) {
            prevOpenData.callbackOnClose?.();
        }

        this._updateComponentsForLanguage();

        if (openData == null) {
            return;
        }

        this._labelTitle.setText(openData.getTitle());
        this._scrContent.scrollTop();

        const labelContent = this._labelContent;
        labelContent.setText(openData.getContent());

        this._group.setUnscaledManualHeight(Numbers_Utils.getValueInRange({
            rawValue : labelContent.getScaledHeight() + 140,
            minValue : 200,
            maxValue : Stages_Constants.Dimension.DesignMinHeight,
        }));
    }

    protected override async _onClosed(): Promise<void> {
        const prevOpenData   = this._activeOpenData;
        const prevHandled    = this._isHandled;
        this._activeOpenData = null;
        this._isHandled      = true;

        await super._onClosed();

        if ((prevOpenData != null) && (!prevHandled)) {
            prevOpenData.callbackOnClose?.();
        }
    }

    private _onTouchedBtnClose(): void {
        const openData = this._activeOpenData;
        if ((openData == null) || (this._isHandled)) {
            return;
        }

        this._isHandled = true;
        this.closePanel();
        openData.callback?.();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _updateComponentsForLanguage(): void {
        this._btnConfirm.setLangText(Lang_TextType.TextType.B0026);
    }
}
