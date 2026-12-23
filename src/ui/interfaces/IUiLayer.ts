import {
    type Ui_Interfaces_IUiContainer,
} from "../../internal.ts";

export interface IUiLayer extends Ui_Interfaces_IUiContainer.IUiContainer {
    resize(width: number, height: number): void;
}
