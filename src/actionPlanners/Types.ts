import {
    type AuxiliaryTypes_GridIndex,
    type BaseWar_Model_BwTypes,
    type BaseWar_Model_War,
    type Units_Unit,
} from "../internal.ts";

export interface ChosenUnitForDrop {
    unit        : Units_Unit.Unit;
    destination : AuxiliaryTypes_GridIndex.GridIndex;
}

export interface DataForUnitActionsPanel {
    war         : BaseWar_Model_War.War;
    destination : AuxiliaryTypes_GridIndex.GridIndex;
    actionList  : BaseWar_Model_BwTypes.DataForUnitAction[];
}
