import {
    Stages_BoardRuntime,
    Tween_Executor,
    Ui_Components_UiPanel,
    Timer_TimerModel,
    type BaseWar_Model_War,
    type Ui_Interfaces_IUiContainer,
} from "../../internalLegacy.ts";

export interface OpenData {
    war: BaseWar_Model_War.War;
}
// Deprecated: WarView mounting is now owned by Stages_BoardHost (retained temporarily to avoid skin/dict churn).
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _groupAll! : Ui_Interfaces_IUiContainer.IUiContainer;

    protected override async _doApplyOpenData(): Promise<void> {
        const rawWarView = this.getOpenData()?.war.getView();
        if (rawWarView == null) {
            return;
        }
        const warView = Stages_BoardRuntime.asConcreteWarView(rawWarView);

        const groupAll = this._groupAll;
        groupAll.removeUiChildren();
        groupAll.addUiChild(warView);
    }
    protected override async _onClosed(): Promise<void> {
        this._groupAll.removeUiChildren();

        await super._onClosed();
    }

    protected async _showOpenAnimation(): Promise<void> {
        Tween_Executor.Executor.reset({
            obj        : this._groupAll,
            beginProps : { customAlpha : 0 },
            endProps   : { customAlpha : 1 },
            tweenTime  : 1000,
        });

        await Timer_TimerModel.wait(1000);
    }
    protected async _showCloseAnimation(): Promise<void> {
        Tween_Executor.Executor.reset({
            obj        : this._groupAll,
            beginProps : { customAlpha : 1 },
            endProps   : { customAlpha : 0 },
        });

        await Timer_TimerModel.wait();
    }
}
