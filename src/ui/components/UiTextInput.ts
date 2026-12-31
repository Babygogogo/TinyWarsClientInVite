import {
    Stages_DomHost,
    Stages_StageManager,
    Helpers_AppEnv,
    Helpers_Misc,
    Helpers_Compatibility,
    Helpers_PointerInput,
    Lang_TextType,
    Lang_Utils,
    Ui_Types_UiCommonEventType,
    Ui_Components_UiContainerBase,
    Ui_Types_UiHorizontalAlign,
    Ui_Types_UiInputEventType,
    Ui_Components_UiLabel,
    Ui_Types_UiVerticalAlign,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiTextInput,
    type Ui_Types_UiSkinAttrs,
    Ui_Utils_UiSizerHelpers,
    Ui_Utils_UiSkinHelpers,
    Ui_Utils_UiHelpers,
    type Egret_Egret,
} from "../../internalLegacy.ts";

interface CanvasBounds {
    top     : number;
    left    : number;
    width   : number;
    height  : number;
}
export interface MobileViewportBounds {
    top     : number;
    left    : number;
    width   : number;
    height  : number;
}
export interface MobileInputCardLayout {
    cardLeft    : number;
    cardTop     : number;
    cardWidth   : number;
    fieldHeight : number;
}
interface PreviousAttrs {
    canvasBounds?           : CanvasBounds;
    mobileViewportBounds?   : MobileViewportBounds;
    transform?              : Egret_Egret.Matrix; // dom related world transform
    worldAlpha?             : number;
    isDomVisible?           : boolean;
}

const KeyMaxLength                      = "maxlength";
const DefaultWidth                      = 100;
const DefaultHeight                     = 30;
const ApkLandscapeDomHeightMultiplier   = 0.3;
const ApkPortraitDomHeightMultiplier    = 0.55;
const MobileBackdropActiveClassName     = "tw-mobile-input-active";
const MobileCardClassName               = "tw-mobile-input-card";
const MobileFieldClassName              = "tw-mobile-input-field";
const MobileFooterClassName             = "tw-mobile-input-footer";
const MobileCounterClassName            = "tw-mobile-input-counter";
const MobileCounterLimitClassName       = "is-limit";
const MobileConfirmBtnClassName         = "tw-mobile-input-confirm-btn";
const MobileFieldFontSize               = 16;
const MobileCardHorizontalMargin        = 16;
const MobileCardVerticalMargin          = 8;
const MobileCardMinTopMargin            = 4;
const MobileCardMaxWidth                = 560;
const MobileCardMinWidth                = 120;
const MobileCardWidthRatio              = 0.84;
const MobileCardChromeHeight            = 62;
const MobileSingleLineFieldHeight       = 38;
const MobileMinMultilineFieldHeight     = 44;
const MobileMaxMultilineFieldHeight     = 220;
const MobileMultilineHeightRatio        = 0.55;

let _activeFocusedInput: UiTextInput | undefined;

export function calculateMobileInputCardLayout(viewport: MobileViewportBounds, isMultiline: boolean): MobileInputCardLayout {
    const maxCardWidth  = Math.max(MobileCardMinWidth, Math.floor(viewport.width - MobileCardHorizontalMargin * 2));
    const cardWidth     = Math.min(Math.floor(viewport.width * MobileCardWidthRatio), MobileCardMaxWidth, maxCardWidth);
    const cardLeft      = Math.floor(viewport.left + Math.max(0, (viewport.width - cardWidth) / 2));

    let fieldHeight: number;
    if (!isMultiline) {
        fieldHeight = MobileSingleLineFieldHeight;
    } else {
        const maxAvailableFieldHeight   = Math.max(MobileMinMultilineFieldHeight, Math.floor(viewport.height - MobileCardVerticalMargin * 2 - MobileCardChromeHeight));
        const desiredFieldHeight        = Math.floor(viewport.height * MobileMultilineHeightRatio);
        fieldHeight                     = Math.max(MobileMinMultilineFieldHeight, Math.min(desiredFieldHeight, MobileMaxMultilineFieldHeight, maxAvailableFieldHeight));
    }

    const estimatedCardHeight   = fieldHeight + MobileCardChromeHeight;
    const centeredOffset        = Math.floor((viewport.height - estimatedCardHeight) / 2);
    const cardTop               = Math.floor(viewport.top + Math.max(MobileCardMinTopMargin, centeredOffset));

    return {
        cardLeft    : cardLeft,
        cardTop     : cardTop,
        cardWidth   : cardWidth,
        fieldHeight : fieldHeight,
    };
}

function _activateTextInputContainer(input: UiTextInput): void {
    _activeFocusedInput = input;

    const container = Stages_DomHost.getTextInputContainer();
    if (container == null) {
        return;
    }
    container.style.pointerEvents   = "auto";
    if (!Helpers_Compatibility.isPc) {
        container.classList.add(MobileBackdropActiveClassName);
    } else {
        container.classList.remove(MobileBackdropActiveClassName);
    }
}

function _deactivateTextInputContainer(input: UiTextInput): void {
    if ((_activeFocusedInput != null) && (_activeFocusedInput !== input)) {
        return;
    }
    _activeFocusedInput = undefined;

    const container = Stages_DomHost.getTextInputContainer();
    if (container == null) {
        return;
    }
    container.style.pointerEvents   = "none";
    container.classList.remove(MobileBackdropActiveClassName);
}

export function hasActiveFocusedInput(): boolean {
    return _activeFocusedInput != null;
}

export function blurActiveInput(): boolean {
    const active = _activeFocusedInput;
    if (active != null) {
        active.blur();
        if (_activeFocusedInput === active) {
            _deactivateTextInputContainer(active);
        }
        return true;
    }

    const container = Stages_DomHost.getTextInputContainer();
    if (container != null) {
        const hasOrphanPointer  = container.style.pointerEvents === "auto";
        const hasOrphanBackdrop = Boolean(container.classList?.contains(MobileBackdropActiveClassName));
        if (hasOrphanPointer || hasOrphanBackdrop) {
            container.style.pointerEvents = "none";
            container.classList?.remove(MobileBackdropActiveClassName);
        }
    }
    return false;
}

export class UiTextInput extends Ui_Components_UiContainerBase.UiContainerBase implements Ui_Interfaces_IUiTextInput.IUiTextInput {
    private readonly _boundOnDomKeyDown = (e: KeyboardEvent) => {
        const dom = this._getDomInput();
        if (dom) {
            this._selectionRange = [
                dom.selectionStart ?? null,
                dom.selectionEnd ?? null,
            ];
        }

        // this.emit('keydown', e.keyCode);
        this.dispatchEventWith(Ui_Types_UiInputEventType.UiInputEventType.KeyDown, undefined, e);

        if ((!Helpers_Compatibility.isPc) &&
            (!this.getIsMultiline()) &&
            (!e.isComposing) &&
            (e.keyCode !== 229) &&
            (e.key === "Enter")
        ) {
            e.preventDefault();
            this.blur();
        }
    };
    private readonly _boundOnDomInput = () => {
        const maxLength     = this.getMaxLength() ?? Number.MAX_SAFE_INTEGER;
        const rawNewText    = _getDomText(this._getDomInput());
        const subNewText    = rawNewText.substring(0, maxLength);
        const restrict      = this.getRestrict();
        if ((restrict == null) || (restrict.test(subNewText))) {
            this._text = subNewText;
        } else {
            const subOldText    = this.getText().substring(0, maxLength);
            this._text          = restrict.test(subOldText) ? subOldText : ``;
        }

        const text = this.getText();
        if (text !== rawNewText) {
            this._applyDomText(text);
            this._applyDomSelectionRange(this._selectionRange);
        }
        this._updateMobileCounter();
        this.dispatchEventWith(Ui_Types_UiInputEventType.UiInputEventType.KeyInput, undefined, text);
    };
    private readonly _boundOnDomKeyUp = (e: KeyboardEvent) => {
        this.dispatchEventWith(Ui_Types_UiInputEventType.UiInputEventType.KeyUp, undefined, e);
    };
    private readonly _boundOnDomFocus = () => {
        _activateTextInputContainer(this);
        this._attachMobileViewportListeners();
        this._refreshMobileCardUi();
        this._setIsFocused(true);
        this._applyLabelVisible(false);
        this._dispatchFocusInOnce();
    };
    private readonly _boundOnDomBlur = () => {
        if (!Helpers_Compatibility.isPc) {
            return;
        }

        const shouldDispatchFocusOut = (this._getIsFocused()) || (this._hasDispatchedFocusIn);
        _deactivateTextInputContainer(this);
        this._detachMobileViewportListeners();
        this._setIsFocused(false);
        this._hasDispatchedFocusIn = false;
        this._syncDomRenderAttrs();
        this._applyLabelVisible(true);
        this._syncLabelAndDispatchFocusOut(shouldDispatchFocusOut);
    };
    private readonly _boundOnBodyPointerDown = (e: Event) => {
        const target = e.target;
        if ((target != null) && (target !== this._getDomInput()) && (!this._isTargetInsideMobileCard(target))) {
            if (Helpers_Compatibility.isPc) {
                this.blur();
            } else if (this._getIsFocused()) {
                this._getDomInput()?.blur();
            }
        }
    };
    private readonly _boundOnContainerMouseDown = (e: Event) => {
        const target = e.target;
        if ((this._getIsFocused()) && (target != null) && (target !== this._getDomInput())) {
            if ((Helpers_Compatibility.isPc) || (this._isTargetInsideMobileCard(target))) {
                e.preventDefault();
            }
        }
    };
    private readonly _boundOnMobileConfirmClick = () => {
        this.blur();
    };
    private readonly _boundOnVisualViewportChange = () => {
        this._syncDomRenderAttrs();
    };

    private _domInput?                  : HTMLTextAreaElement | HTMLInputElement;
    private _mobileCard?                : HTMLDivElement;
    private _mobileFooter?              : HTMLDivElement;
    private _mobileCounter?             : HTMLSpanElement;
    private _mobileConfirmBtn?          : HTMLButtonElement;
    private _isListeningVisualViewport  = false;
    private readonly _labelInput                 = new Ui_Components_UiLabel.UiLabel();

    private _previousAttrs              : PreviousAttrs = {};
    private _restrictRegex?             : RegExp;
    private _text                       = "";
    private _domPlaceholder             = "";
    private _isFocused                  = false;
    private _hasDispatchedFocusIn       = false;
    private _isMultiline                = false;
    private _isDisplayAsPassword        = false;
    private _selectionRange             : (number | null)[] = [0, 0];
    private _maxLength?                 : number;

    public constructor() {
        super();

        this.addChild(this._getLabelInputAsTextField());

        this.setMouseStyle(Helpers_PointerInput.MouseStyleType.Text);
        this.setIsTouchEnabled(true);

        {
            const agent = this.getEventAgent();
            agent.addAutoEnterFrameListener(this._onEnterFrame, this);
            agent.addUiCommonEventListener(Ui_Types_UiCommonEventType.UiCommonEventType.AddedToStage, this._onAddedToStage, this);
            agent.addUiCommonEventListener(Ui_Types_UiCommonEventType.UiCommonEventType.RemovedFromStage, this._onRemovedFromStage, this);
            agent.addPointerEventListener(Helpers_PointerInput.PointerEventType.Tap, this._onPointerTap, this);
        }

        this.setUnscaledManualWidth(DefaultWidth);
        this.setUnscaledManualHeight(DefaultHeight);
    }

    private _onAddedToStage(): void {
        this._previousAttrs = {};

        const container = Stages_DomHost.getTextInputContainer();
        if (container == null) {
            return;
        }
        container.addEventListener("pointerdown", this._boundOnBodyPointerDown);
        container.addEventListener("mousedown", this._boundOnContainerMouseDown);

        const root = this._getMountedDomRoot();
        if ((root != null) && (root.parentNode !== container)) {
            container.appendChild(root);
        }
    }
    private _onRemovedFromStage(): void {
        this.blur();
        this._detachMobileViewportListeners();

        const container = Stages_DomHost.getTextInputContainer();
        if (container == null) {
            return;
        }
        container.removeEventListener("pointerdown", this._boundOnBodyPointerDown);
        container.removeEventListener("mousedown", this._boundOnContainerMouseDown);

        const root = this._getMountedDomRoot();
        if ((root != null) && (root.parentNode === container)) {
            container.removeChild(root);
        }
    }
    private _onEnterFrame(): void {
        this._syncDomRenderAttrs();
    }
    private _syncDomRenderAttrs(): void {
        const previousAttrs = this._previousAttrs;
        const isDomVisible  = this._calculateDomVisible();
        if (isDomVisible !== previousAttrs.isDomVisible) {
            previousAttrs.isDomVisible = isDomVisible;
            this._applyDomVisible(isDomVisible);
        }
        if (!isDomVisible) {
            if (this._getIsFocused()) {
                this.blur();
            }
            return;
        }

        if (Helpers_Compatibility.isPc) {
            const canvasBounds  = _calculateCanvasBounds();
            const transform     = this._calculateDomRelativeWorldTransform();
            if ((!_compareClientRects(canvasBounds, previousAttrs.canvasBounds))    ||
                (!_compareMatrices(transform, previousAttrs.transform))
            ) {
                previousAttrs.canvasBounds  = canvasBounds;
                previousAttrs.transform     = transform;
                this._applyDomTransform(canvasBounds, transform);
            }
        } else {
            const canvasBounds          = _calculateCanvasBounds();
            const mobileViewportBounds  = _calculateMobileViewportBounds(canvasBounds);
            if (!_compareClientRects(mobileViewportBounds, previousAttrs.mobileViewportBounds)) {
                previousAttrs.canvasBounds          = canvasBounds;
                previousAttrs.mobileViewportBounds  = mobileViewportBounds;
                this._applyMobileCardLayout(mobileViewportBounds);
            }
        }

        {
            const worldAlpha = Ui_Utils_UiHelpers.getWorldAlpha(this);
            if (worldAlpha !== previousAttrs.worldAlpha) {
                previousAttrs.worldAlpha = worldAlpha;
                this._applyDomAlpha(worldAlpha);
            }
        }
    }
    private _onPointerTap(): void {
        this.focus();
    }

    public override loadSkinAttrs(oldSkinAttrs: Ui_Types_UiSkinAttrs.UiSkinAttrs | undefined, newSkinAttrs: Ui_Types_UiSkinAttrs.UiSkinAttrs): void {
        const width             = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "width");
        const height            = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "height");
        const x                 = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "x");
        const y                 = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "y");
        const alpha             = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "alpha");
        const visible           = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "visible");
        const rotation          = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "rotation");
        const size              = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "size");
        const bold              = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "bold");
        const italic            = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "italic");
        const horizontalAlign   = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "horizontalAlign");
        const verticalAlign     = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "verticalAlign");
        const stroke            = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "stroke");
        const strokeColor       = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "strokeColor");
        const text              = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "text");
        const textColor         = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "textColor");
        const scaleX            = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "scaleX");
        const scaleY            = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "scaleY");
        const pivotX            = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "anchorOffsetX");
        const pivotY            = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "anchorOffsetY");
        const lineSpacing       = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "lineSpacing");
        const restrict          = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "restrict");
        const maxChars          = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "maxChars");
        const displayAsPassword = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "displayAsPassword");
        const multiline         = Ui_Utils_UiSkinHelpers.getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "multiline");
        // const wordWrap          : number | undefined = attrs?.wordWrap;

        (x.needChange)                  && (this.setX(Helpers_Misc.getExisted(x.value)));
        (y.needChange)                  && (this.setY(Helpers_Misc.getExisted(y.value)));
        (scaleX.needChange)             && (this.setScaleX(Helpers_Misc.getExisted(scaleX.value)));
        (scaleY.needChange)             && (this.setScaleY(Helpers_Misc.getExisted(scaleY.value)));
        (pivotX.needChange)             && (this.setAnchorOffsetX(Helpers_Misc.getExisted(pivotX.value)));
        (pivotY.needChange)             && (this.setAnchorOffsetY(Helpers_Misc.getExisted(pivotY.value)));
        (alpha.needChange)              && (this.setAlpha(Helpers_Misc.getExisted(alpha.value)));
        (visible.needChange)            && (this.setIsVisible(!!visible.value));
        (rotation.needChange)           && (this.setRotationInDegree(Helpers_Misc.getExisted(rotation.value)));
        (horizontalAlign.needChange)    && (this.setHorizontalAlign(horizontalAlign.value ?? Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Left));
        (verticalAlign.needChange)      && (this.setVerticalAlign(verticalAlign.value ?? Ui_Types_UiVerticalAlign.UiVerticalAlign.Top));
        (width.needChange)              && (this.setUnscaledManualWidth(width.value));
        (height.needChange)             && (this.setUnscaledManualHeight(height.value));
        (text.needChange)               && (this.setText(text.value ?? ``));
        (italic.needChange)             && (this.setIsItalic(!!italic.value));
        (bold.needChange)               && (this.setIsBold(!!bold.value));
        (textColor.needChange)          && (this.setTextColor(parseInt(Helpers_Misc.getExisted(textColor.value).replaceAll("#", "0x"))));
        (size.needChange)               && (this.setFontSize(Helpers_Misc.getExisted(size.value)));
        (lineSpacing.needChange)        && (this.setLineSpacing(Helpers_Misc.getExisted(lineSpacing.value)));
        (stroke.needChange)             && (this.setStrokeWidth(Helpers_Misc.getExisted(stroke.value)));
        (strokeColor.needChange)        && (this.setStrokeColor(parseInt(Helpers_Misc.getExisted(strokeColor.value).replaceAll("#", "0x"))));
        (restrict.needChange)           && (this.setRestrict(restrict.value));
        (maxChars.needChange)           && (this.setMaxLength(maxChars.value));
        (displayAsPassword.needChange)  && (this.setIsDisplayAsPassword(!!displayAsPassword.value));
        (multiline.needChange)          && (this.setIsMultiline(!!multiline.value));

        // this.arrange();

        Ui_Utils_UiSizerHelpers.loadSizerOptions(this, newSkinAttrs);
    }

    public override applySizeFromSizerInfo(width: number | undefined, height: number | undefined): boolean {
        if (!super.applySizeFromSizerInfo(width, height)) {
            return false;
        }

        this._updateInnerWidth();
        this._updateInnerHeight();

        return true;
    }

    public focus(): void {
        if (!Ui_Utils_UiHelpers.getWorldVisible(this)) {
            return;
        }
        if (this._getIsFocused()) {
            if (!Helpers_Compatibility.isPc) {
                this._getDomInput()?.focus();
            }
            return;
        }
        if ((_activeFocusedInput != null) && (_activeFocusedInput !== this)) {
            _activeFocusedInput.blur();
        }

        this._setIsFocused(true);

        this._resetDomInput();
        this._syncDomRenderAttrs();
        this._applyLabelVisible(false);
        if (!Helpers_Compatibility.isPc) {
            _activateTextInputContainer(this);
            this._attachMobileViewportListeners();
            this._refreshMobileCardUi();
            this._dispatchFocusInOnce();
        }
        this._getDomInput()?.focus();
    }
    public blur(): void {
        if (!this._getIsFocused()) {
            return;
        }
        const hadDispatchedFocusIn  = this._hasDispatchedFocusIn;
        this._setIsFocused(false);
        this._hasDispatchedFocusIn  = false;

        const domInput = this._getDomInput();
        if (domInput != null) {
            const activeElement = (typeof document !== "undefined") ? (document.activeElement ?? null) : null;
            if ((activeElement == null) || (activeElement === domInput)) {
                domInput.blur();
            }
        }
        _deactivateTextInputContainer(this);    // 用于兜底，防止异常情况下界面完全卡死
        this._detachMobileViewportListeners();
        this._syncDomRenderAttrs();
        this._applyLabelVisible(true);
        this._syncLabelAndDispatchFocusOut(hadDispatchedFocusIn);
    }
    public select(): void {
        this.focus();

        this._getDomInput()?.select();
    }

    public override setUnscaledManualWidth(width: number | undefined): boolean {
        width ??= DefaultWidth;
        if (!super.setUnscaledManualWidth(width)) {
            return false;
        }

        this._updateInnerWidth();
        this._checkAndAddAutoSizerInfo();

        return true;
    }
    public override setUnscaledManualHeight(height: number | undefined): boolean {
        height ??= DefaultHeight;
        if (!super.setUnscaledManualHeight(height)) {
            return false;
        }

        this._updateInnerHeight();
        this._checkAndAddAutoSizerInfo();

        return true;
    }
    public getIsMultiline(): boolean {
        return this._isMultiline;
    }
    public setIsMultiline(isMultiline: boolean): void {
        // if (this._checkHasFocus()) {
        //     return;
        // }

        if (this.getIsMultiline() === isMultiline) {
            return;
        }
        this._isMultiline = isMultiline;

        // this._updateLabelWordWrapWidth(true);
    }
    public getMaxLength(): number | undefined {
        return this._maxLength;
    }
    public setMaxLength(maxLength: number | undefined): void {
        if (this.getMaxLength() == maxLength) {
            return;
        }
        this._maxLength = maxLength;

        this._applyDomMaxLength(maxLength);
        this._updateMobileCounter();
    }
    public getRestrict(): RegExp | undefined {
        return this._restrictRegex;
    }
    public setRestrict(regex: string | RegExp | undefined): void {
        if (regex instanceof RegExp) {
            regex = regex.toString().slice(1,-1);

            if (regex.charAt(0) !== '^') {
                regex = '^'+regex;
            }

            if (regex.charAt(regex.length-1) !== '$') {
                regex = regex+'$';
            }

            this._restrictRegex = new RegExp(regex);

        } else {
            if (regex?.length) {
                this._restrictRegex = new RegExp('^['+regex+']*$');
            } else {
                this._restrictRegex = undefined;
            }
        }
    }
    public getIsDisplayAsPassword(): boolean {
        return this._isDisplayAsPassword;
    }
    /** 仅在 isMultiline == false 时有效，其余时候实际效果为false */
    public setIsDisplayAsPassword(asPassword: boolean): void {
        if (this.getIsDisplayAsPassword() === asPassword) {
            return;
        }
        this._isDisplayAsPassword = asPassword;

        this._applyDomDisplayAsPassword(asPassword);
        if (this._applyLabelText(this.getText(), asPassword)) {
            this._updateInnerWidth();
            this._updateInnerHeight();
            Ui_Utils_UiSizerHelpers.checkAndAddAutoSizerInfo(this, true);
        }
    }
    public getText(): string {
        return this._text;
    }
    public setText(text: string): void {
        if (this.getText() === text) {
            return;
        }
        this._text = text;

        {
            const length            = text.length;
            this._selectionRange    = [length, length];
        }

        this._applyDomText(text);
        this._updateMobileCounter();
        if (this._applyLabelText(text, this.getIsDisplayAsPassword())) {
            this._updateInnerWidth();
            this._updateInnerHeight();
            Ui_Utils_UiSizerHelpers.checkAndAddAutoSizerInfo(this, true);
        }
    }
    public getDomPlaceholder(): string {
        return this._domPlaceholder;
    }
    public setDomPlaceholder(text: string): void {
        if (this.getDomPlaceholder() === text) {
            return;
        }
        this._domPlaceholder = text;

        this._applyDomPlaceholder(this._calculateDomPlaceholder());
    }
    public getFontFamily(): string {
        return this._getLabelInput().getFontFamily();
    }
    public setFontFamily(fontFamily: string): void {
        if (this.getFontFamily() === fontFamily) {
            return;
        }

        this._applyDomFontFamily(fontFamily);
        this._applyLabelFontFamily(fontFamily);
        this._updateInnerWidth();
        this._updateInnerHeight();
        Ui_Utils_UiSizerHelpers.checkAndAddAutoSizerInfo(this, true);
    }
    public getFontSize(): number {
        return this._getLabelInput().getFontSize();
    }
    public setFontSize(size: number): void {
        if (this.getFontSize() === size) {
            return;
        }

        this._applyLabelFontSize(size);
        this._applyDomFontSize(this._calculateDomFontSize());
        this._updateInnerWidth();
        this._updateInnerHeight();
        Ui_Utils_UiSizerHelpers.checkAndAddAutoSizerInfo(this, true);
    }
    public getTextColor(): number {
        return this._getLabelInput().getTextColor();
    }
    public setTextColor(color: number): void {
        if (this.getTextColor() === color) {
            return;
        }

        this._applyLabelTextColor(color);
        this._applyDomTextColor(this._calculateDomTextColor());
    }
    public getIsItalic(): boolean {
        return this._getLabelInput().getIsItalic();
    }
    public setIsItalic(isItalic: boolean): void {
        if (this.getIsItalic() === isItalic) {
            return;
        }

        this._applyDomIsItalic(isItalic);
        this._applyLabelIsItalic(isItalic);
        this._updateInnerWidth();
        this._updateInnerHeight();
        Ui_Utils_UiSizerHelpers.checkAndAddAutoSizerInfo(this, true);
    }
    public getIsBold(): boolean {
        return this._getLabelInput().getIsBold();
    }
    public setIsBold(isBold: boolean): void {
        if (this.getIsBold() === isBold) {
            return;
        }

        this._applyDomIsBold(isBold);
        this._applyLabelIsBold(isBold);
        this._updateInnerWidth();
        this._updateInnerHeight();
        Ui_Utils_UiSizerHelpers.checkAndAddAutoSizerInfo(this, true);
    }
    public getLineSpacing(): number {
        return this._getLabelInput().getLineSpacing();
    }
    public setLineSpacing(spacing: number): void {
        if (this.getLineSpacing() === spacing) {
            return;
        }

        this._applyDomLineSpacing(spacing);
        this._applyLabelLineSpacing(spacing);
        this._updateInnerHeight();
        Ui_Utils_UiSizerHelpers.checkAndAddAutoSizerInfo(this, true);
    }
    public getStrokeWidth(): number {
        return this._getLabelInput().getStrokeWidth();
    }
    public setStrokeWidth(width: number): void {
        if (this.getStrokeWidth() === width) {
            return;
        }

        this._applyDomStrokeWidth(width);
        this._applyLabelStrokeWidth(width);
    }
    public getStrokeColor(): number {
        return this._getLabelInput().getStrokeColor();
    }
    public setStrokeColor(color: number): void {
        if (this.getStrokeColor() === color) {
            return;
        }

        this._applyDomStrokeColor(color);
        this._applyLabelStrokeColor(color);
    }
    public getHorizontalAlign(): Ui_Types_UiHorizontalAlign.UiHorizontalAlign {
        return this._getLabelInput().getHorizontalAlign();
    }
    public setHorizontalAlign(align: Ui_Types_UiHorizontalAlign.UiHorizontalAlign): void {
        if (this.getHorizontalAlign() === align) {
            return;
        }

        this._applyDomHorizontalAlign(align);
        this._applyLabelHorizontalAlign(align);
    }
    public getVerticalAlign(): Ui_Types_UiVerticalAlign.UiVerticalAlign {
        return this._getLabelInput().getVerticalAlign();
    }
    /** 只对非输入状态下显示的文字有效
     *
     *  在输入状态下，单行模式的文字永远居中，多行模式的文字永远置顶
     */
    public setVerticalAlign(align: Ui_Types_UiVerticalAlign.UiVerticalAlign): void {
        if (this.getVerticalAlign() === align) {
            return;
        }

        this._applyDomVerticalAlign(align);
        this._applyLabelVerticalAlign(align);
    }

    private _updateInnerWidth(): void {
        const width         = this.getUnscaledManualWidth() ?? DefaultWidth;
        const labelInput    = this._getLabelInput();
        labelInput.setUnscaledManualWidth(width);
        // labelInput.setAutoShrinkWidth(this.getIsMultiline() ? undefined : width);
        labelInput.setAutoShrinkWidth(width);

        this._applyDomWidth(this._calculateDomWidth());
    }
    private _updateInnerHeight(): void {
        const height        = this.getUnscaledManualHeight() ?? DefaultHeight;
        const labelInput    = this._getLabelInput();
        labelInput.setUnscaledManualHeight(height);
        // labelInput.setAutoShrinkHeight(this.getIsMultiline() ? undefined : height);
        labelInput.setAutoShrinkHeight(height);

        this._applyDomHeight(this._calculateDomHeight());
    }

    private _getDomInput(): HTMLTextAreaElement | HTMLInputElement | undefined {
        return this._domInput;
    }
    private _getMountedDomRoot(): HTMLElement | undefined {
        return Helpers_Compatibility.isPc ? this._domInput : this._mobileCard;
    }
    private _isTargetInsideMobileCard(target: EventTarget): boolean {
        const card = this._mobileCard;
        if (card == null) {
            return false;
        }
        if (target === card) {
            return true;
        }
        return (typeof card.contains === "function") && (card.contains(target as Node));
    }
    private _ensureMobileCard(): HTMLDivElement {
        if (this._mobileCard != null) {
            return this._mobileCard;
        }

        const card      = document.createElement("div");
        card.className  = MobileCardClassName;
        card.style.display = "none";

        const footer    = document.createElement("div");
        footer.className = MobileFooterClassName;

        const counter   = document.createElement("span");
        counter.className = MobileCounterClassName;

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className = MobileConfirmBtnClassName;
        confirmBtn.addEventListener("click", this._boundOnMobileConfirmClick);

        footer.appendChild(counter);
        footer.appendChild(confirmBtn);
        card.appendChild(footer);

        this._mobileCard        = card;
        this._mobileFooter      = footer;
        this._mobileCounter     = counter;
        this._mobileConfirmBtn  = confirmBtn;
        return card;
    }
    private _attachMobileViewportListeners(): void {
        if ((Helpers_Compatibility.isPc) || (Helpers_AppEnv.getApkBridge() != null) || (this._isListeningVisualViewport)) {
            return;
        }
        const vv = window.visualViewport;
        if (vv) {
            this._isListeningVisualViewport = true;
            vv.addEventListener("resize", this._boundOnVisualViewportChange);
            vv.addEventListener("scroll", this._boundOnVisualViewportChange);
        }
    }
    private _detachMobileViewportListeners(): void {
        if (!this._isListeningVisualViewport) {
            return;
        }
        this._isListeningVisualViewport = false;
        const vv = window.visualViewport;
        if (vv) {
            vv.removeEventListener("resize", this._boundOnVisualViewportChange);
            vv.removeEventListener("scroll", this._boundOnVisualViewportChange);
        }
    }
    private _refreshMobileCardUi(): void {
        if (Helpers_Compatibility.isPc) {
            return;
        }
        if (this._mobileConfirmBtn) {
            this._mobileConfirmBtn.textContent = Lang_Utils.getText(Lang_TextType.TextType.B0026);
        }
        this._updateMobileCounter();
    }
    private _updateMobileCounter(): void {
        const counter = this._mobileCounter;
        if (!counter) {
            return;
        }

        const maxLength = this.getMaxLength();
        if ((maxLength != null) && (maxLength > 0)) {
            const length        = this.getText().length;
            counter.textContent = `${length} / ${maxLength}`;
            counter.style.display = "";
            counter.classList.toggle(MobileCounterLimitClassName, length >= maxLength);
        } else {
            counter.textContent = "";
            counter.style.display = "none";
            counter.classList.remove(MobileCounterLimitClassName);
        }
    }
    private _getLabelInput(): Ui_Interfaces_IUiLabel.IUiLabel {
        return this._labelInput;
    }
    private _getLabelInputAsTextField(): Egret_Egret.TextField {
        return this._labelInput as unknown as Egret_Egret.TextField;
    }

    // SETUP
    private _getIsFocused(): boolean {
        return this._isFocused;
    }
    private _setIsFocused(focused: boolean): void {
        this._isFocused = focused;
    }
    private _dispatchFocusInOnce(): void {
        if (this._hasDispatchedFocusIn) {
            return;
        }
        this._hasDispatchedFocusIn = true;
        this.dispatchEventWith(Ui_Types_UiInputEventType.UiInputEventType.FocusIn, undefined);
    }
    private _syncLabelAndDispatchFocusOut(shouldDispatchFocusOut: boolean): void {
        if (this._applyLabelText(this.getText(), this.getIsDisplayAsPassword())) {
            this._updateInnerWidth();
            this._updateInnerHeight();
            Ui_Utils_UiSizerHelpers.checkAndAddAutoSizerInfo(this, true);
        }

        if (shouldDispatchFocusOut) {
            this.dispatchEventWith(Ui_Types_UiInputEventType.UiInputEventType.FocusOut, undefined);
        }
    }

    // RENDER & UPDATE
    private _resetDomInput(): void {
        const isMultiline   = this.getIsMultiline();
        const container     = Stages_DomHost.getTextInputContainer();

        {
            const oldDomInput: HTMLElement | undefined = this._getDomInput();
            if (oldDomInput) {
                if ((oldDomInput.nodeName === "TEXTAREA") === isMultiline) {
                    const root = this._getMountedDomRoot();
                    if ((container != null) && (root != null) && (root.parentNode !== container)) {
                        container.appendChild(root);
                    }
                    this._refreshMobileCardUi();
                    return;
                }

                oldDomInput.removeEventListener('keydown',      this._boundOnDomKeyDown);
                oldDomInput.removeEventListener('input',        this._boundOnDomInput);
                oldDomInput.removeEventListener('keyup',        this._boundOnDomKeyUp);
                oldDomInput.removeEventListener('focus',        this._boundOnDomFocus);
                oldDomInput.removeEventListener('blur',         this._boundOnDomBlur);
                oldDomInput.parentNode?.removeChild(oldDomInput);
            }
        }

        {
            const isMobile      = !Helpers_Compatibility.isPc;
            const newDomInput   = _createDomInput(isMultiline, isMobile);
            const eventTarget: HTMLElement = newDomInput;
            this._domInput      = newDomInput;
            this._previousAttrs = {};

            eventTarget.addEventListener('keydown',    this._boundOnDomKeyDown);
            newDomInput.addEventListener('input',       this._boundOnDomInput);
            eventTarget.addEventListener('keyup',      this._boundOnDomKeyUp);
            newDomInput.addEventListener('focus',       this._boundOnDomFocus);
            newDomInput.addEventListener('blur',        this._boundOnDomBlur);

            if (!isMobile) {
                container?.appendChild(newDomInput);
            } else {
                const card = this._ensureMobileCard();
                card.insertBefore(newDomInput, this._mobileFooter ?? null);
                if ((container != null) && (card.parentNode !== container)) {
                    container.appendChild(card);
                }
                this._refreshMobileCardUi();
            }
        }

        {
            this._applyDomMaxLength(this.getMaxLength());
            this._applyDomTextColor(this._calculateDomTextColor());
            this._applyDomFontSize(this._calculateDomFontSize());
            this._applyDomIsBold(this.getIsBold());
            this._applyDomIsItalic(this.getIsItalic());
            this._applyDomLineSpacing(this.getLineSpacing());
            this._applyDomHorizontalAlign(this.getHorizontalAlign());
            this._applyDomVerticalAlign(this.getVerticalAlign());
            this._applyDomDisplayAsPassword(this.getIsDisplayAsPassword());
            this._applyDomWidth(this._calculateDomWidth());
            this._applyDomHeight(this._calculateDomHeight());
            this._applyDomFontFamily(this.getFontFamily());
            this._applyDomText(this.getText());
            this._applyDomPlaceholder(this._calculateDomPlaceholder());
            this._applyDomSelectionRange(this._selectionRange);
        }
    }

    // INPUT SUBSTITUTION
    private _applyDomVisible(visible: boolean): void {
        const targetStyle = Helpers_Compatibility.isPc
            ? this._getDomInput()?.style
            : this._mobileCard?.style;
        if (targetStyle) {
            const targetDisplay = visible
                ? (Helpers_Compatibility.isPc ? 'block' : 'flex')
                : 'none';
            if (targetStyle.display !== targetDisplay) {
                targetStyle.display = targetDisplay;
                window.scrollTo(0, 0);
            }
        }
    }
    private _applyLabelVisible(visible: boolean): void {
        this._getLabelInput().setIsVisible(visible);
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    private _applyDomTransform(canvasBounds: CanvasBounds, _transform: Egret_Egret.Matrix): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            // domStyle.top        = `${canvasBounds.top}px`;
            // domStyle.left       = `${canvasBounds.left}px`;
            // domStyle.transform  = _matrixToCSS(transform);

            // TODO: transform会导致PC上鼠标拖选文字的行为变得很奇怪，因此改为不使用它
            // 缺点是如果输入框存在旋转、skew之类的操作，则会导致dom的位置对不上
            const point         = this.localToGlobal(0, 0);
            const stage         = Stages_StageManager.getStage();
            const outerScaleX   = canvasBounds.width / stage.stageWidth;
            const outerScaleY   = canvasBounds.height / stage.stageHeight;
            domStyle.left       = `${canvasBounds.left + point.x * outerScaleX}px`;
            domStyle.top        = `${canvasBounds.top + point.y * outerScaleY}px`;
            domStyle.scale      = `${outerScaleX} ${outerScaleY}`;

            // console.log(`_applyDomTransform`, canvasBounds, transform);
        }
    }
    private _applyMobileCardLayout(viewport: MobileViewportBounds): void {
        const cardStyle = this._mobileCard?.style;
        const domStyle  = this._getDomInput()?.style;
        if ((!cardStyle) || (!domStyle)) {
            return;
        }

        const layout        = calculateMobileInputCardLayout(viewport, this.getIsMultiline());
        cardStyle.left      = `${layout.cardLeft}px`;
        cardStyle.top       = `${layout.cardTop}px`;
        cardStyle.width     = `${layout.cardWidth}px`;

        domStyle.width      = "100%";
        domStyle.height     = `${layout.fieldHeight}px`;
        domStyle.minHeight  = `${layout.fieldHeight}px`;
        domStyle.maxHeight  = `${layout.fieldHeight}px`;
    }
    private _applyDomAlpha(worldAlpha: number): void {
        const rootStyle = this._getMountedDomRoot()?.style;
        if (rootStyle) {
            rootStyle.opacity = `${worldAlpha}`;
        }
    }
    private _applyDomDisplayAsPassword(asPassword: boolean): void {
        const dom = this._getDomInput();
        if (dom?.nodeName === "INPUT") {
            (dom as HTMLInputElement).type = asPassword ? "password" : "text";
        }
    }
    private _applyDomWidth(width: number): void {
        if (!Helpers_Compatibility.isPc) {
            return;
        }
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.width = `${width}px`;
        }
    }
    private _applyDomHeight(height: number): void {
        if (!Helpers_Compatibility.isPc) {
            return;
        }
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.height = `${height}px`;
        }
    }
    private _applyDomText(text: string): void {
        const dom = this._getDomInput();
        if (dom) {
            dom.value = text;
        }
    }
    private _applyLabelText(text: string, asPassword: boolean): boolean {
        const label = this._getLabelInput();
        text        = asPassword ? '•'.repeat(text.length) : text;
        if (label.getText() == text) {
            return false;
        } else {
            label.setText(text);
            return true;
        }
    }
    private _applyDomPlaceholder(text: string): void {
        const dom = this._getDomInput();
        if (dom) {
            dom.placeholder = text;
        }
    }
    private _applyDomFontFamily(fontFamily: string): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.fontFamily = fontFamily;
        }
    }
    private _applyLabelFontFamily(fontFamily: string): void {
        this._getLabelInput().setFontFamily(fontFamily);
    }
    private _applyDomFontSize(size: number): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.fontSize = `${size}px`;
        }
    }
    private _applyLabelFontSize(size: number): void {
        this._getLabelInput().setFontSize(size);
    }
    private _applyDomTextColor(color: number): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.color = `#${color.toString(16).padStart(6, "0")}`;
        }
    }
    private _applyLabelTextColor(color: number): void {
        this._getLabelInput().setTextColor(color);
    }
    private _applyDomIsItalic(isItalic: boolean): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.fontStyle = isItalic ? " italic" : "normal";
        }
    }
    private _applyLabelIsItalic(isItalic: boolean): void {
        this._getLabelInput().setIsItalic(isItalic);
    }
    private _applyDomIsBold(isBold: boolean): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.fontWeight = isBold ? "bold" : "normal";
        }
    }
    private _applyLabelIsBold(isBold: boolean): void {
        this._getLabelInput().setIsBold(isBold);
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    private _applyDomLineSpacing(_spacing: number): void {
        // TODO
    }
    private _applyLabelLineSpacing(spacing: number): void {
        this._getLabelInput().setLineSpacing(spacing);
    }
    private _applyDomStrokeWidth(width: number): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.webkitTextStrokeWidth = `${width}px`;
        }
    }
    private _applyLabelStrokeWidth(width: number): void {
        this._getLabelInput().setStrokeWidth(width);
    }
    private _applyDomStrokeColor(color: number): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            domStyle.webkitTextStrokeColor = `#${color.toString(16).padStart(6, "0")}`;
        }
    }
    private _applyLabelStrokeColor(color: number): void {
        this._getLabelInput().setStrokeColor(color);
    }
    private _applyDomHorizontalAlign(align: Ui_Types_UiHorizontalAlign.UiHorizontalAlign): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            if (align === Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Left) {
                domStyle.textAlign = "left";
            } else if (align === Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Right) {
                domStyle.textAlign = "right";
            } else {
                domStyle.textAlign = "center";
            }
        }
    }
    private _applyLabelHorizontalAlign(align: Ui_Types_UiHorizontalAlign.UiHorizontalAlign): void {
        const label = this._getLabelInput();
        switch (align) {
            case Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Left      : label.setHorizontalAlign(Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Left);         return;
            case Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Right     : label.setHorizontalAlign(Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Right);        return;
            case Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center    : label.setHorizontalAlign(Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center);       return;
            default                                                     : throw Helpers_Misc.newError(`Invalid align: ${align}`);
        }
    }
    private _applyDomVerticalAlign(align: Ui_Types_UiVerticalAlign.UiVerticalAlign): void {
        const domStyle = this._getDomInput()?.style;
        if (domStyle) {
            if (align === Ui_Types_UiVerticalAlign.UiVerticalAlign.Top) {
                domStyle.verticalAlign = "top";
            } else if (align === Ui_Types_UiVerticalAlign.UiVerticalAlign.Bottom) {
                domStyle.verticalAlign = "bottom";
            } else {
                domStyle.verticalAlign = "middle";
            }
        }
    }
    private _applyLabelVerticalAlign(align: Ui_Types_UiVerticalAlign.UiVerticalAlign): void {
        const label = this._getLabelInput();
        switch (align) {
            case Ui_Types_UiVerticalAlign.UiVerticalAlign.Top       : label.setVerticalAlign(Ui_Types_UiVerticalAlign.UiVerticalAlign.Top);              return;
            case Ui_Types_UiVerticalAlign.UiVerticalAlign.Bottom    : label.setVerticalAlign(Ui_Types_UiVerticalAlign.UiVerticalAlign.Bottom);           return;
            case Ui_Types_UiVerticalAlign.UiVerticalAlign.Middle    : label.setVerticalAlign(Ui_Types_UiVerticalAlign.UiVerticalAlign.Middle);           return;
            default                                                 : throw Helpers_Misc.newError(`Invalid align: ${align}`);
        }
    }
    private _applyDomMaxLength(maxLength: number | undefined): void {
        const input = this._getDomInput();
        if (maxLength) {
            input?.setAttribute(KeyMaxLength, "" + maxLength);
        } else {
            input?.removeAttribute(KeyMaxLength);
        }
    }
    private _applyDomSelectionRange(range: (number | null)[]): void {
        const dom = this._getDomInput();
        if (dom) {
            dom.setSelectionRange(range[0], range[1]);
        }
    }

    private _calculateDomVisible(): boolean {
        return (this._getIsFocused())
            && (Ui_Utils_UiHelpers.getWorldVisible(this));
    }
    private _calculateDomRelativeWorldTransform(): Egret_Egret.Matrix {
        const canvasBounds  = Stages_StageManager.getCanvasBoundingClientRect();
        const matrix        = this._getWorldTransform().clone();
        const stage         = Stages_StageManager.getStage();
        matrix.scale(
            canvasBounds.width / stage.stageWidth,
            canvasBounds.height / stage.stageHeight,
        );

        // 以下原代码会导致缩放出错，故屏蔽
        // const resolution = lastRenderer.resolution;
        // matrix.scale(resolution, resolution);

        return matrix;
    }
    private _calculateDomPlaceholder(): string {
        return Helpers_Compatibility.isPc ? "" : this.getDomPlaceholder();
    }
    private _calculateDomFontSize(): number {
        return Helpers_Compatibility.isPc
            ? this.getFontSize()
            : MobileFieldFontSize;
    }
    private _calculateDomTextColor(): number {
        return Helpers_Compatibility.isPc
            ? this.getTextColor()
            : 0xFFFFFF;
    }
    private _calculateDomWidth(): number {
        // const autoShrinkWidth   = this.getAutoShrinkWidth();
        // const manualWidth       = this.getUnscaledManualWidth();
        // if ((autoShrinkWidth == null) && (manualWidth == null)) {
        //     return Math.max(this.width, this.getFontSize() * 10);
        // } else {
        //     return Math.min(autoShrinkWidth ?? Number.MAX_SAFE_INTEGER, manualWidth ?? Number.MAX_SAFE_INTEGER);
        // }

        // return CompatibilityHelpers.isPc
        //     ? (this.getUnscaledManualWidth() ?? Math.max(this._getLabelInputAsTextField().width, this.getFontSize() * 10))
        //     : Math.floor(StageManager.getCanvasBoundingClientRect().width * 0.7);

        return Helpers_Compatibility.isPc
            ? (this.getUnscaledManualWidth() ?? DefaultWidth)
            : Math.floor(Stages_StageManager.getCanvasBoundingClientRect().width * 0.7);
    }
    private _calculateDomHeight(): number {
        // const autoShrinkHeight  = this.getAutoShrinkHeight();
        // const manualHeight      = this.getUnscaledManualHeight();
        // if ((autoShrinkHeight == null) && (manualHeight == null)) {
        //     return Math.max(this.height, this.getFontSize());
        // } else {
        //     return Math.min(autoShrinkHeight ?? Number.MAX_SAFE_INTEGER, manualHeight ?? Number.MAX_SAFE_INTEGER);
        // }

        // return CompatibilityHelpers.isPc
        //     ? (this.getUnscaledManualHeight() ?? Math.max(this._getLabelInputAsTextField().height, this.getFontSize()))
        //     : (this.getIsMultiline()
        //         ? Math.floor(StageManager.getCanvasBoundingClientRect().height * 0.7)
        //         : 30
        //     );

        if (Helpers_Compatibility.isPc) {
            return this.getUnscaledManualHeight() ?? DefaultHeight;
        } else {
            if (!this.getIsMultiline()) {
                return 30;
            } else {
                const baseHeight = Stages_StageManager.getCanvasBoundingClientRect().height * 0.7;
                if (Helpers_AppEnv.getApkBridge() == null) {
                    return Math.floor(baseHeight);
                } else {
                    const stage = Stages_StageManager.getStage();
                    return (stage.stageWidth > stage.stageHeight)
                        ? Math.floor(baseHeight * ApkLandscapeDomHeightMultiplier)
                        : Math.floor(baseHeight * ApkPortraitDomHeightMultiplier);
                }
            }
        }
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _getWorldTransform(): Egret_Egret.Matrix {
        return this._getLabelInputAsTextField().$getConcatenatedMatrix();
    }
}

function _createDomInput(isMultiline: boolean, isMobile: boolean): HTMLTextAreaElement | HTMLInputElement {
    let domInput: HTMLTextAreaElement | HTMLInputElement;
    if (isMultiline) {
        domInput                = document.createElement('textarea');
        domInput.style.resize   = 'none';
    } else {
        domInput = document.createElement('input');
        if (isMobile) {
            domInput.enterKeyHint = "done";
        }
        // domInput.type  = 'text';
    }

    if (isMobile) {
        domInput.className = MobileFieldClassName;
        const style = domInput.style;
        style.pointerEvents = "auto";
        if (isMultiline) {
            style.overflowY = "auto";
        } else {
            style.overflow = "hidden";
        }
    } else {
        const style             = domInput.style;
        style.pointerEvents     = "auto";
        style.display           = "none";
        style.position          = "absolute";
        style.background        = "none";
        style.border            = "none";
        style.outline           = "none";
        style.transformOrigin   = "0 0";
        style.overflow          = "hidden";
        // style.fontFamily        = "Arial";
        // style.color             = '#99272E';
        // style.lineHeight        = "1";
    }

    return domInput;
}
function _getDomText(dom: HTMLTextAreaElement | HTMLInputElement | undefined): string {
    return dom?.value ?? "";
}

// function _matrixToCSS(m: Egret_Egret.Matrix): string {
//     return 'matrix('+[m.a,m.b,m.c,m.d,m.tx,m.ty].join(',')+')';
// }
function _calculateCanvasBounds(): CanvasBounds {
    const rect = Stages_StageManager.getCanvasBoundingClientRect();
    return {
        left   : rect.left + window.scrollX,
        top    : rect.top + window.scrollY,
        width  : rect.width,
        height : rect.height,
    };
}
function _calculateMobileViewportBounds(canvasBounds: CanvasBounds): MobileViewportBounds {
    if (Helpers_AppEnv.getApkBridge() != null) {
        const stage         = Stages_StageManager.getStage();
        const multiplier    = (stage.stageWidth > stage.stageHeight)
            ? ApkLandscapeDomHeightMultiplier
            : ApkPortraitDomHeightMultiplier;
        return {
            left   : canvasBounds.left,
            top    : canvasBounds.top,
            width  : canvasBounds.width,
            height : Math.floor(canvasBounds.height * multiplier),
        };
    }

    const vv = window.visualViewport;
    if (vv) {
        return {
            left   : vv.offsetLeft,
            top    : vv.offsetTop,
            width  : vv.width,
            height : vv.height,
        };
    }

    return {
        left   : canvasBounds.left,
        top    : canvasBounds.top,
        width  : canvasBounds.width,
        height : canvasBounds.height,
    };
}
function _compareMatrices(m1: Egret_Egret.Matrix | undefined, m2: Egret_Egret.Matrix | undefined): boolean {
    return (m1 != null)
        && (m2 != null)
        && (m1.equals(m2));
}
function _compareClientRects(r1: CanvasBounds | undefined, r2: CanvasBounds | undefined): boolean {
    return (r1 != null)
        && (r2 != null)
        && (r1.left == r2.left)
        && (r1.top == r2.top)
        && (r1.width == r2.width)
        && (r1.height == r2.height);
}
