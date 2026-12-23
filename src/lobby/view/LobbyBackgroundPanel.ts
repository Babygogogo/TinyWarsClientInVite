import {
    Ui_Components_UiPanel,
} from "../../internalLegacy.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    public constructor() {
        super();

        this.setIsTouchChildrenEnabled(false);
    }
}
