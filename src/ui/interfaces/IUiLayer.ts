import {
    type Ui_Interfaces_IUiContainer,
} from "../../internalBoard.ts";

export interface IUiLayer extends Ui_Interfaces_IUiContainer.IUiContainer {
    resize(width: number, height: number): void;
}
