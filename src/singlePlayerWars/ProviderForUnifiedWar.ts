import {
    GameConfigs_Provider,
    type Geometries_Constants,
    Helpers_Misc,
    Logger,
    SingleCustomWars_War,
    SingleFreeWars_War,
    SinglePlayerWars_War,
    Utils_ClientErrorCode,
} from "../internal.ts";

import type { SpmWarSaveSlotExtraData } from "../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

let _war: SinglePlayerWars_War.War | null = null;

export function init(): void {
    // nothing to do.
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for managing war.
////////////////////////////////////////////////////////////////////////////////////////////////////
export async function loadWar({ warData, slotIndex, slotExtraData, initialBoardViewTransformId }: {
    warData                         : SerialWar;
    slotIndex                       : number | null;
    slotExtraData                   : SpmWarSaveSlotExtraData | null;
    initialBoardViewTransformId?    : Geometries_Constants.BoardViewTransformId | null;
}): Promise<SinglePlayerWars_War.War> {
    if (getWar()) {
        Logger.warn(`SpwModel.loadWar() another war has been loaded already!`);
        unloadWar();
    }

    const data  = warData.clone();
    const war   = createWarByWarData(data);
    war.setSaveSlotIndex(slotIndex);
    war.setSaveSlotExtraData(slotExtraData?.clone());
    if (initialBoardViewTransformId != null) {
        war.getView()?.setInitialBoardViewTransformId(initialBoardViewTransformId);
    }
    war.init(data, await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(data.getSettingsForCommon()?.getConfigVersion())));
    war.startRunning().startRunningView();
    setWar(war);

    return war;
}

export function unloadWar(): void {
    const war = getWar();
    if (war) {
        war.dispose();
        setWar(null);
    }
}

export function getWar(): SinglePlayerWars_War.War | null {
    return _war;
}
function setWar(war: SinglePlayerWars_War.War | null): void {
    _war = war;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Util functions.
////////////////////////////////////////////////////////////////////////////////////////////////////
function createWarByWarData(warData: SerialWar): SinglePlayerWars_War.War {
    if (warData.getSettingsForScw()) {
        return new SingleCustomWars_War.War(true);
    } else if (warData.getSettingsForSfw()) {
        return new SingleFreeWars_War.War(true);
    } else {
        throw Helpers_Misc.newError(`Invalid warData.`, Utils_ClientErrorCode.ClientErrorCode.SpwModel_CreateWarByWarData_00);
    }
}
