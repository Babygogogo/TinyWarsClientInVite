import {
    FloatText,
    Lang_TextType,
    Ui_Types_UiInputEventType,
    Ui_Components_UiPanel,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiPromptedInput,
} from "../../internalLegacy.ts";

export type OpenData = {
    title               : string;
    currentValue        : string;
    tips                : string | null;
    minLength?          : number;
    maxChars            : number | null;
    charRestrict        : string | null;
    canBeEmpty?         : boolean;
    isMultiLine?        : boolean;
    isAutoClose?        : boolean;          // 留空=true
    callback            : (text: string, closePanel: () => void) => unknown;
    callbackOnCancel?   : () => unknown;
};
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!      : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _input!        : Ui_Interfaces_IUiPromptedInput.IUiPromptedInput;
    private readonly _btnDelete!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnCancel!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnConfirm!   : Ui_Interfaces_IUiButton.IUiButton;

    private _activeOpenData : OpenData | null = null;
    private _isHandled      = false;
    private _openToken      = 0;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",    callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnDelete,  callback : this._onTouchedBtnDelete },
            { ui : this._btnCancel,  callback : this.closePanel },
            { ui : this._btnConfirm, callback : this._onTouchedBtnConfirm },
        ]);
        this._setInputListenerArray([
            { ui : this._input,      callback : this._onFocusOutInput,    eventType : Ui_Types_UiInputEventType.UiInputEventType.FocusOut },
        ]);
        this._setIsTouchMaskEnabled();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        const prevOpenData   = this._activeOpenData;
        const prevHandled    = this._isHandled;
        const openData       = this.getOpenData() ?? null;
        this._activeOpenData = openData;
        this._isHandled      = false;
        ++this._openToken;

        if ((prevOpenData != null) && (!prevHandled)) {
            prevOpenData.callbackOnCancel?.();
        }

        this._updateComponentsForLanguage();

        if (openData == null) {
            return;
        }

        this._labelTitle.setText(openData.title);

        const input = this._input;
        const text  = openData.currentValue;
        input.setInputText(text);
        input.setInputMaxLength(openData.maxChars ?? undefined);
        input.setInputRestrict(openData.charRestrict ?? undefined);
        input.setPromptText(openData.tips ?? ``);
        input.setInputMultiline(!!openData.isMultiLine);

        // egret.setTimeout(() => this._activateInput(), null, GameConfig.Graphic.TweenConst.DefaultDuration + 50);
    }

    protected override async _onClosed(): Promise<void> {
        const prevOpenData   = this._activeOpenData;
        const prevHandled    = this._isHandled;
        this._activeOpenData = null;
        this._isHandled      = true;

        await super._onClosed();

        if ((prevOpenData != null) && (!prevHandled)) {
            prevOpenData.callbackOnCancel?.();
        }
    }

    public getInputText(): string {
        return this._input.trimInputText() ?? ``;
    }

    private _onTouchedBtnDelete(): void {
        this._input.setInputText(``);
    }

    private _onTouchedBtnConfirm(): void {
        const openData = this._activeOpenData;
        if ((openData == null) || (this._isHandled)) {
            return;
        }

        const text          = this.getInputText();
        const textLength    = text.length;
        if ((!openData.canBeEmpty) && (!textLength)) {
            FloatText.showLang(Lang_TextType.TextType.A0787);
            return;
        }

        const minLength = openData.minLength;
        if ((minLength != null) && (textLength < minLength)) {
            FloatText.showLang(Lang_TextType.TextType.A0155);
            return;
        }

        const token = this._openToken;
        const closeThis = (): void => {
            if ((!this._isHandled) && (this._openToken === token)) {
                this._isHandled = true;
                this.closePanel();
            }
        };

        if (openData.isAutoClose !== false) {
            closeThis();
            openData.callback(text, closeThis);
        } else {
            openData.callback(text, closeThis);
        }
    }

    private _onFocusOutInput(): void {
        this._input.trimInputText();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _updateComponentsForLanguage(): void {
        this._btnConfirm.setLangText(Lang_TextType.TextType.B0026);
        this._btnCancel.setLangText(Lang_TextType.TextType.B0154);
    }
}
