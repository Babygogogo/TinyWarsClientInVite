import {
    Campaigns_Wars_War,
    GameConfigs_Provider,
    type Geometries_Constants,
    Helpers_Misc,
    RogueLike_Wars_War,
    SinglePlayerWars_War,
    SingleRankedWars_War,
    Utils_ClientErrorCode,
} from "../internal.ts";
import type { SpmWarSaveSlotExtraData } from "../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

let _outerWar: SinglePlayerWars_War.War | undefined;
let _innerWar: SinglePlayerWars_War.War | undefined;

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
    unloadWar();

    const innerData  = warData.clone();
    const innerWar   = createWarByWarData(innerData, false);
    const gameConfig = await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(innerData.getSettingsForCommon()?.getConfigVersion()));
    let outerWar     : SinglePlayerWars_War.War | undefined;
    let isLoaded     = false;

    try {
        innerWar.setSaveSlotIndex(slotIndex);
        innerWar.setSaveSlotExtraData(slotExtraData?.clone());
        innerWar.init(innerData, gameConfig);
        innerWar.startRunning();

        const teamIndexes = innerWar.getPlayerManager().getWatcherTeamIndexesForSelf();
        if (teamIndexes.size !== 1) {
            throw Helpers_Misc.newError(`Invalid human teamIndexes: ${teamIndexes.size}`);
        }

        const outerData = innerWar.serializeForTeamIndexes(teamIndexes);
        outerWar        = createWarByWarData(outerData, true);
        outerWar.setSaveSlotIndex(slotIndex);
        outerWar.setSaveSlotExtraData(slotExtraData?.clone());
        if (initialBoardViewTransformId != null) {
            outerWar.getView()?.setInitialBoardViewTransformId(initialBoardViewTransformId);
        }
        outerWar.init(outerData, gameConfig);
        outerWar.startRunning().startRunningView();

        setWars(outerWar, innerWar);
        isLoaded = true;
        return outerWar;

    } finally {
        if (!isLoaded) {
            outerWar?.dispose();
            innerWar.dispose();
        }
    }
}

export function unloadWar(): void {
    getOuterWar()?.dispose();
    getInnerWar()?.dispose();
    setWars(undefined, undefined);
}

export function getOuterWar(): SinglePlayerWars_War.War | undefined {
    return _outerWar;
}
export function getInnerWar(): SinglePlayerWars_War.War | undefined {
    return _innerWar;
}
export function getInnerWarForOuterWar(war: SinglePlayerWars_War.War): SinglePlayerWars_War.War | undefined {
    return war === _outerWar ? _innerWar : undefined;
}
function setWars(outerWar: SinglePlayerWars_War.War | undefined, innerWar: SinglePlayerWars_War.War | undefined): void {
    _outerWar = outerWar;
    _innerWar = innerWar;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Util functions.
////////////////////////////////////////////////////////////////////////////////////////////////////
function createWarByWarData(warData: SerialWar, isNeedView: boolean): SinglePlayerWars_War.War {
    if (warData.getSettingsForSrw()) {
        return new SingleRankedWars_War.War(isNeedView);
    } else if (warData.getSettingsForCaw()) {
        return new Campaigns_Wars_War.War(isNeedView);
    } else if (warData.getSettingsForRlw()) {
        return new RogueLike_Wars_War.War(isNeedView);
    } else {
        throw Helpers_Misc.newError(`Invalid warData.`, Utils_ClientErrorCode.ClientErrorCode.SpwModel_CreateWarByWarData_00);
    }
}
