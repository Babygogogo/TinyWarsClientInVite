import {
    Ui_Components_UiContainer,
    type Ui_Interfaces_IUiLayer,
} from "../../internalBoard.ts";

export class UiLayer extends Ui_Components_UiContainer.UiContainer implements Ui_Interfaces_IUiLayer.IUiLayer {
    public resize(width: number, height: number): void {
        this.setUnscaledManualWidth(width);
        this.setUnscaledManualHeight(height);

        for (const child of this.getUiChildren()) {
            child.resize?.(width, height);
        }
    }
}
