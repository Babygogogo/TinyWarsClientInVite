import {
    ActionPlanners_Constants,
    GamePanels_Dict,
    GamePanels_Manager,
    HalfwayReplayWar_Model_HrwWar,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    ReplayWar_Model_RwWar,
    SinglePlayerWars_War,
    type BaseWar_Model_War,
    type Notifications_Mapping,
    type Notifications_Types,
} from "../../internalLegacy.ts";

let _isInitialized = false;

const _NOTIFY_LISTENERS: Notifications_Types.Listener[] = [
    { type : "ActionPlannerStateSet", callback : _onNotifyActionPlannerStateSet },
];

export function init(): void {
    if (_isInitialized) {
        return;
    }
    _isInitialized = true;

    Notifications_Dispatcher.addEventListeners(_NOTIFY_LISTENERS);
}

function checkShouldManageWarHud(war: BaseWar_Model_War.War): boolean {
    return (war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar)
        || (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar)
        || (war instanceof ReplayWar_Model_RwWar.RwWar)
        || (war instanceof SinglePlayerWars_War.War);
}

function _onNotifyActionPlannerStateSet(data: Notifications_Mapping.Mapping["ActionPlannerStateSet"]): void {
    const war = data.war;
    if (!checkShouldManageWarHud(war)) {
        return;
    }

    const actionPlanner = war.getActionPlanner();
    const stateId       = data.stateId;
    const panelDict     = GamePanels_Dict.getDict();

    if ((stateId === ActionPlanners_Constants.StateId.ChoosingUnitAction) && (actionPlanner != null)) {
        GamePanels_Manager.openPanel(panelDict.BwUnitActionsPanel, actionPlanner.getDataForUnitActionsPanel());
    } else {
        GamePanels_Manager.closePanel(panelDict.BwUnitActionsPanel);
    }

    if ((stateId === ActionPlanners_Constants.StateId.ChoosingUnitMovePath) || (stateId === ActionPlanners_Constants.StateId.ChoosingUnitAttackTarget)) {
        GamePanels_Manager.openPanel(panelDict.BwDamagePreviewPanel, { war : war });
    } else {
        GamePanels_Manager.closePanel(panelDict.BwDamagePreviewPanel);
    }

    if (stateId === ActionPlanners_Constants.StateId.ChoosingTileProductionTarget) {
        const gridIndex = actionPlanner?.getTileProductionGridIndex();
        if (gridIndex != null) {
            GamePanels_Manager.openPanel(panelDict.BwProduceUnitPanel, {
                gridIndex : gridIndex,
                war       : war,
            });
        } else {
            GamePanels_Manager.closePanel(panelDict.BwProduceUnitPanel);
        }
    } else {
        GamePanels_Manager.closePanel(panelDict.BwProduceUnitPanel);
    }
}
