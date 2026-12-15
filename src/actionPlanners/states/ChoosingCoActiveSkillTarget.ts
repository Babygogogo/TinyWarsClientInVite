import {
    ActionPlanners_Constants,
    ActionPlanners_States_Idle,
    HalfwayReplayWar_Model_HrwWar,
    type CoSkills_Constants,
    Helpers_Misc,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwWar,
    ReplayWar_Model_RwWar,
    SinglePlayerWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    TestWar_Model_TwWar,
    type ActionPlanners_IActionPlanner,
    type ActionPlanners_States_IState,
    type AuxiliaryTypes_GridIndex,
} from "../../internal.ts";

export class ChoosingCoActiveSkillTarget implements ActionPlanners_States_IState.IState {
    private static readonly _instance = new ChoosingCoActiveSkillTarget();

    public static getInstance(): ChoosingCoActiveSkillTarget {
        return ChoosingCoActiveSkillTarget._instance;
    }

    public getStateId(): ActionPlanners_Constants.StateId {
        return ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget;
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public getNextStateIdOnTap(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner, gridIndex: AuxiliaryTypes_GridIndex.GridIndex): ActionPlanners_Constants.StateId {
        const war = actionPlanner.getWar();
        if ((war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar) ||
            (war instanceof ReplayWar_Model_RwWar.RwWar)
        ) {
            return ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget;

        } else if (
            (war instanceof MapEditor_Models_MeWar.MeWar)  ||
            (war instanceof TestWar_Model_TwWar.TwWar)
        ) {
            return ActionPlanners_Constants.StateId.Idle;

        } else if (
            (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) ||
            (war instanceof SinglePlayerWars_War.War)
        ) {
            if (actionPlanner.getCoActiveSkillTypeId() == null) {
                return ActionPlanners_Constants.StateId.Idle;
            } else {
                const targetGridIndexArray      = actionPlanner.getCoActiveSkillTargetGridIndexArray() ?? [];
                const selectableTargetsCount    = actionPlanner.getMaxCoActiveSkillTargetsCount() ?? 0;
                if (targetGridIndexArray.length < selectableTargetsCount) {
                    return ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget;
                } else {
                    const previousGridIndex = actionPlanner.getWar().getCursor()?.getPreviousGridIndex();
                    if ((previousGridIndex != null)                                         &&
                        (previousGridIndex.checkIsEqual(gridIndex))                         &&
                        (targetGridIndexArray.some(v => v.checkIsEqual(previousGridIndex)))
                    ) {
                        return actionPlanner.getFocusUnitOnMap() ? ActionPlanners_Constants.StateId.RequestingUnitUseCoActiveSkill : ActionPlanners_Constants.StateId.RequestingPlayerUseCoActiveSkill;
                    } else {
                        return ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget;
                    }
                }
            }

        } else {
            throw Helpers_Misc.newError(`Invalid actionPlanner: ${actionPlanner}`);
        }
    }

    public getNextStateIdOnDrag(): ActionPlanners_Constants.StateId {
        return this.getStateId();
    }

    public getNextStateIdOnDragEnded(): ActionPlanners_Constants.StateId {
        return this.getStateId();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public cancel(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner): void {
        const arr = actionPlanner.getCoActiveSkillTargetGridIndexArray();
        if (arr?.length) {
            actionPlanner.popCoActiveSkillTargetGridIndex();
            updateCursorTargetAreaRadius(actionPlanner);
            actionPlanner.updateView();
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        } else {
            if (actionPlanner.getFocusUnitOnMap()) {
                actionPlanner.getWar().getCursor()?.setGridIndex(actionPlanner.getFocusUnitDestination());
                actionPlanner.clearCoActiveSkillSkillType();
                actionPlanner.clearCoActiveSkillTargetGridIndexArray();

                actionPlanner.setStateId(ActionPlanners_Constants.StateId.ChoosingUnitAction);
                actionPlanner.updateView();
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            } else {
                ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner, Sounds_Constants.ShortSfxCode.ButtonCancel01);
            }
        }
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public doApplyOnTap(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner, gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void {
        const currState = actionPlanner.getStateId();
        if (currState === ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget) {
            const targetGridIndexArray  = actionPlanner.getCoActiveSkillTargetGridIndexArray() ?? [];
            const maxTargetsCount       = Helpers_Misc.getExisted(actionPlanner.getMaxCoActiveSkillTargetsCount());
            if (targetGridIndexArray.length < maxTargetsCount) {
                const startIndex                    = actionPlanner.getCurrentCoActiveSkillTargetRange()?.startIndex ?? 0;
                const isDuplicateInCurrentSkill     = targetGridIndexArray.slice(startIndex).some(v => v.checkIsEqual(gridIndex));
                if (isDuplicateInCurrentSkill) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorMove01);
                } else {
                    actionPlanner.addCoActiveSkillTargetGridIndex(gridIndex);
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorConfirm01);
                }
            } else {
                if ((actionPlanner.checkHasCoActiveSkillTargetGridIndex(gridIndex)) || (maxTargetsCount !== 1)) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorMove01);
                } else {
                    actionPlanner.clearCoActiveSkillTargetGridIndexArray();
                    actionPlanner.addCoActiveSkillTargetGridIndex(gridIndex);
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorConfirm01);
                }
            }

        } else {
            throw Helpers_Misc.newError(`Invalid currState: ${currState}`);
        }

        updateCursorTargetAreaRadius(actionPlanner);

        actionPlanner.setStateId(ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget);
        actionPlanner.updateView();
    }

    public doApplyOnDrag(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner): void {
        const currState = actionPlanner.getStateId();
        if (currState === ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget) {
            // nothing to do

        } else {
            throw Helpers_Misc.newError(`Invalid currState: ${currState}`);
        }

        updateCursorTargetAreaRadius(actionPlanner);

        actionPlanner.setStateId(ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget);
        actionPlanner.updateView();
    }

    public doApplyOnDragEnded(): void {
        throw Helpers_Misc.newError(`ChoosingCoActiveSkillTargetState: Not expected to apply on drag ended!`);
    }

    public doApplyOnChooseAction(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner, coSkillTypeId: CoSkills_Constants.SkillTypeId): void {
        const currState = actionPlanner.getStateId();
        if (currState !== ActionPlanners_Constants.StateId.ChoosingUnitAction) {
            throw Helpers_Misc.newError(`Invalid currState: ${currState}`);
        } else {
            actionPlanner.clearCoActiveSkillTargetGridIndexArray();
            actionPlanner.setCoActiveSkillSkillType(coSkillTypeId);
        }

        updateCursorTargetAreaRadius(actionPlanner);

        actionPlanner.setStateId(ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget);
        actionPlanner.updateView();
    }

    public doApplyOnTouchButton(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner, coSkillTypeId: CoSkills_Constants.SkillTypeId): void {
        actionPlanner.clearCoActiveSkillTargetGridIndexArray();
        actionPlanner.setCoActiveSkillSkillType(coSkillTypeId);
        updateCursorTargetAreaRadius(actionPlanner);

        actionPlanner.setStateId(ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget);

        actionPlanner.updateView();
    }
}

function updateCursorTargetAreaRadius(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner): void {
    const war           = actionPlanner.getWar();
    const skillType     = Helpers_Misc.getExisted(actionPlanner.getCoActiveSkillTypeId());
    const player        = actionPlanner.getFocusUnitOnMap()?.getPlayer() ?? war.getPlayerInTurn();
    const selectedCount = actionPlanner.getCoActiveSkillTargetGridIndexArray()?.length ?? 0;
    war.getCursor()?.getView().setTargetAreaRadius(player.getPowerSkillTargetRadius(skillType, selectedCount));
}
