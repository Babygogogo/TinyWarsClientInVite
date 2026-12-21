import {
    UiBridges_AppUiBridge,
    type Lang_TextType,
} from "./internalLegacy.ts";

export function show(text: string): void {
    UiBridges_AppUiBridge.showToast(text);
}

export function showLang(langTextType: Lang_TextType.TextType): void {
    UiBridges_AppUiBridge.showToastLang(langTextType);
}
