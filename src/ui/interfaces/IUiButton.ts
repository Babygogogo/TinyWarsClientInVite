import {
    type Lang_Constants,
    type Lang_TextType,
    type Sounds_Constants,
    type Ui_Interfaces_IUiContainer,
} from "../../internalLegacy.ts";

export interface IUiButton extends Ui_Interfaces_IUiContainer.IUiContainer {
    getIconSource(): string | undefined;
    setIconSource(source: string): void;

    getRedVisible(): boolean;
    setRedVisible(visible: boolean): void;

    getImgExtraVisible(): boolean;
    setImgExtraVisible(visible: boolean): void;
    setImgExtraSource(source: string): Promise<void> | void;

    setTextColor(color: number): void;

    setTextBold(isBold: boolean): void;

    setText(text: string): void;
    setLangText(langTextType: Lang_TextType.TextType, languageType?: Lang_Constants.LanguageType): void;

    setExtraText(text: string): void;
    setExtraLangText(langTextType: Lang_TextType.TextType, languageType?: Lang_Constants.LanguageType): void;

    setShortSfxCode(code: Sounds_Constants.ShortSfxCode): void;
    getShortSfxCode(): Sounds_Constants.ShortSfxCode;
}
