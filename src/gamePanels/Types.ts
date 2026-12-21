import {
    type Graphics_Constants,
    type Ui_Interfaces_IUiPanel,
} from "../internalLegacy.ts";

export interface PanelConfig<T> {
    panelId?        : string;
    cls             : new () => Ui_Interfaces_IUiPanel.IUiPanel<T>;
    skinName        : string;
    layer           : Graphics_Constants.DisplayLayerId;
    isExclusive?    : boolean;
    needCache?      : boolean;
}
