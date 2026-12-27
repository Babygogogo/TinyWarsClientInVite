import {
    type ActionPlanners_IActionPlanner,
} from "../internal.ts";

export interface IActionPlannerView {
    init(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner): void;
    fastInit(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner): void;

    startRunningView(): void;
    stopRunningView(): void;

    updateView(): void;
}
