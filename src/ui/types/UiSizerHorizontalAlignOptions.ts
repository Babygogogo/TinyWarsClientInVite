import {
    type Ui_Types_UiHorizontalAlign,
} from "../../internalBoard.ts";

export interface UiSizerHorizontalAlignOptions {
    align?  : Ui_Types_UiHorizontalAlign.UiHorizontalAlign;    // default: Left
    offset? : number;               // default: 0
}
