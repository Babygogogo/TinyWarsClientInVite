import {
    Helpers_Misc,
    Ui_Components_UiContainerBase,
    Ui_Utils_UiSizerHelpers,
    type Ui_Interfaces_IUiComponent,
    type Ui_Types_UiSkinAttrs,
} from "../../internalBoard.ts";

export function getRevisedAttrValue<K extends keyof Ui_Types_UiSkinAttrs.UiSkinAttrs>(
    oldSkinAttrs    : Ui_Types_UiSkinAttrs.UiSkinAttrs | undefined,
    newSkinAttrs    : Ui_Types_UiSkinAttrs.UiSkinAttrs,
    key             : K,
): { needChange: boolean, value: Ui_Types_UiSkinAttrs.UiSkinAttrs[K] } {
    const newValue = newSkinAttrs[key];
    return (oldSkinAttrs != null) && (oldSkinAttrs[key] == newValue)
        ? { needChange : false,  value : undefined }
        : { needChange : true,   value : newValue };
}

export function commonLoadSkinAttrs(
    ui              : Ui_Interfaces_IUiComponent.IUiComponent,
    oldSkinAttrs    : Ui_Types_UiSkinAttrs.UiSkinAttrs | undefined,
    newSkinAttrs    : Ui_Types_UiSkinAttrs.UiSkinAttrs,
): void {
    const x             = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "x");
    const y             = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "y");
    const scaleX        = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "scaleX");
    const scaleY        = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "scaleY");
    const pivotX        = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "anchorOffsetX");
    const pivotY        = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "anchorOffsetY");
    const alpha         = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "alpha");
    const visible       = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "visible");
    const rotation      = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "rotation");
    const width         = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "width");
    const height        = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "height");
    const touchEnabled  = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "touchEnabled");
    const touchChildren = getRevisedAttrValue(oldSkinAttrs, newSkinAttrs, "touchChildren");

    if (x.needChange) {
        ui.setX(Helpers_Misc.getExisted(x.value));
    }
    if (y.needChange) {
        ui.setY(Helpers_Misc.getExisted(y.value));
    }
    if (scaleX.needChange) {
        ui.setScaleX(Helpers_Misc.getExisted(scaleX.value));
    }
    if (scaleY.needChange) {
        ui.setScaleY(Helpers_Misc.getExisted(scaleY.value));
    }
    if (pivotX.needChange) {
        ui.setAnchorOffsetX(Helpers_Misc.getExisted(pivotX.value));
    }
    if (pivotY.needChange) {
        ui.setAnchorOffsetY(Helpers_Misc.getExisted(pivotY.value));
    }
    if (alpha.needChange) {
        ui.setAlpha(Helpers_Misc.getExisted(alpha.value));
    }
    if (visible.needChange) {
        ui.setIsVisible(!!visible.value);
    }
    if (rotation.needChange) {
        ui.setRotationInDegree(Helpers_Misc.getExisted(rotation.value));
    }
    if (touchEnabled.needChange) {
        ui.setIsTouchEnabled(!!touchEnabled.value);
    }
    if (touchChildren.needChange && (ui instanceof Ui_Components_UiContainerBase.UiContainerBase)) {
        ui.setIsTouchChildrenEnabled(!!touchChildren.value);
    }

    if (width.needChange) {
        ui.setUnscaledManualWidth(width.value);
    }
    if (height.needChange) {
        ui.setUnscaledManualHeight(height.value);
    }
}

export function commonLoadSkinAttrsForSizer(
    ui              : Ui_Interfaces_IUiComponent.IUiComponent,
    oldSkinAttrs    : Ui_Types_UiSkinAttrs.UiSkinAttrs | undefined,
    newSkinAttrs    : Ui_Types_UiSkinAttrs.UiSkinAttrs,
): void {
    commonLoadSkinAttrs(ui, oldSkinAttrs, newSkinAttrs);
    Ui_Utils_UiSizerHelpers.loadSizerOptions(ui, newSkinAttrs);
}
