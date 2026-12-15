import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { WeaAddPlayerTalentDrawExpr as $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr, type WeaAddPlayerTalentDrawExprJson as $Json$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr } from "./WeaAddPlayerTalentDrawExpr.js";
import { WeaAddPlayerTalentDrawSimple as $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple, type WeaAddPlayerTalentDrawSimpleJson as $Json$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple } from "./WeaAddPlayerTalentDrawSimple.js";
import { WeaAddTileBuffExpr as $Message$CommonProto$WarEvent$WeaAddTileBuffExpr, type WeaAddTileBuffExprJson as $Json$CommonProto$WarEvent$WeaAddTileBuffExpr } from "./WeaAddTileBuffExpr.js";
import { WeaAddTileBuffSimple as $Message$CommonProto$WarEvent$WeaAddTileBuffSimple, type WeaAddTileBuffSimpleJson as $Json$CommonProto$WarEvent$WeaAddTileBuffSimple } from "./WeaAddTileBuffSimple.js";
import { WeaAddUnitBuffSimple as $Message$CommonProto$WarEvent$WeaAddUnitBuffSimple, type WeaAddUnitBuffSimpleJson as $Json$CommonProto$WarEvent$WeaAddUnitBuffSimple } from "./WeaAddUnitBuffSimple.js";
import { WeaAddUnitOnMapSimple as $Message$CommonProto$WarEvent$WeaAddUnitOnMapSimple, type WeaAddUnitOnMapSimpleJson as $Json$CommonProto$WarEvent$WeaAddUnitOnMapSimple } from "./WeaAddUnitOnMapSimple.js";
import { WeaBigDialogueSimple as $Message$CommonProto$WarEvent$WeaBigDialogueSimple, type WeaBigDialogueSimpleJson as $Json$CommonProto$WarEvent$WeaBigDialogueSimple } from "./WeaBigDialogueSimple.js";
import { WeaCommonData as $Message$CommonProto$WarEvent$WeaCommonData, type WeaCommonDataJson as $Json$CommonProto$WarEvent$WeaCommonData } from "./WeaCommonData.js";
import { WeaDeleteTileBuffExpr as $Message$CommonProto$WarEvent$WeaDeleteTileBuffExpr, type WeaDeleteTileBuffExprJson as $Json$CommonProto$WarEvent$WeaDeleteTileBuffExpr } from "./WeaDeleteTileBuffExpr.js";
import { WeaDeleteTileBuffSimple as $Message$CommonProto$WarEvent$WeaDeleteTileBuffSimple, type WeaDeleteTileBuffSimpleJson as $Json$CommonProto$WarEvent$WeaDeleteTileBuffSimple } from "./WeaDeleteTileBuffSimple.js";
import { WeaDeleteUnitBuffSimple as $Message$CommonProto$WarEvent$WeaDeleteUnitBuffSimple, type WeaDeleteUnitBuffSimpleJson as $Json$CommonProto$WarEvent$WeaDeleteUnitBuffSimple } from "./WeaDeleteUnitBuffSimple.js";
import { WeaDestroyUnitExpr as $Message$CommonProto$WarEvent$WeaDestroyUnitExpr, type WeaDestroyUnitExprJson as $Json$CommonProto$WarEvent$WeaDestroyUnitExpr } from "./WeaDestroyUnitExpr.js";
import { WeaDestroyUnitSimple as $Message$CommonProto$WarEvent$WeaDestroyUnitSimple, type WeaDestroyUnitSimpleJson as $Json$CommonProto$WarEvent$WeaDestroyUnitSimple } from "./WeaDestroyUnitSimple.js";
import { WeaFillUnitLoadedExpr as $Message$CommonProto$WarEvent$WeaFillUnitLoadedExpr, type WeaFillUnitLoadedExprJson as $Json$CommonProto$WarEvent$WeaFillUnitLoadedExpr } from "./WeaFillUnitLoadedExpr.js";
import { WeaFillUnitLoadedSimple as $Message$CommonProto$WarEvent$WeaFillUnitLoadedSimple, type WeaFillUnitLoadedSimpleJson as $Json$CommonProto$WarEvent$WeaFillUnitLoadedSimple } from "./WeaFillUnitLoadedSimple.js";
import { WeaFillUnitOnMapExpr as $Message$CommonProto$WarEvent$WeaFillUnitOnMapExpr, type WeaFillUnitOnMapExprJson as $Json$CommonProto$WarEvent$WeaFillUnitOnMapExpr } from "./WeaFillUnitOnMapExpr.js";
import { WeaFillUnitOnMapSimple as $Message$CommonProto$WarEvent$WeaFillUnitOnMapSimple, type WeaFillUnitOnMapSimpleJson as $Json$CommonProto$WarEvent$WeaFillUnitOnMapSimple } from "./WeaFillUnitOnMapSimple.js";
import { WeaModifyTileBuffExpr as $Message$CommonProto$WarEvent$WeaModifyTileBuffExpr, type WeaModifyTileBuffExprJson as $Json$CommonProto$WarEvent$WeaModifyTileBuffExpr } from "./WeaModifyTileBuffExpr.js";
import { WeaModifyTileBuffSimple as $Message$CommonProto$WarEvent$WeaModifyTileBuffSimple, type WeaModifyTileBuffSimpleJson as $Json$CommonProto$WarEvent$WeaModifyTileBuffSimple } from "./WeaModifyTileBuffSimple.js";
import { WeaModifyUnitBuffSimple as $Message$CommonProto$WarEvent$WeaModifyUnitBuffSimple, type WeaModifyUnitBuffSimpleJson as $Json$CommonProto$WarEvent$WeaModifyUnitBuffSimple } from "./WeaModifyUnitBuffSimple.js";
import { WeaPersistentModifyPlayerAttribute as $Message$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute, type WeaPersistentModifyPlayerAttributeJson as $Json$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute } from "./WeaPersistentModifyPlayerAttribute.js";
import { WeaPersistentModifyUnitAttribute as $Message$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute, type WeaPersistentModifyUnitAttributeJson as $Json$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute } from "./WeaPersistentModifyUnitAttribute.js";
import { WeaPersistentPlayBgm as $Message$CommonProto$WarEvent$WeaPersistentPlayBgm, type WeaPersistentPlayBgmJson as $Json$CommonProto$WarEvent$WeaPersistentPlayBgm } from "./WeaPersistentPlayBgm.js";
import { WeaPersistentShowText as $Message$CommonProto$WarEvent$WeaPersistentShowText, type WeaPersistentShowTextJson as $Json$CommonProto$WarEvent$WeaPersistentShowText } from "./WeaPersistentShowText.js";
import { WeaPlayBgm as $Message$CommonProto$WarEvent$WeaPlayBgm, type WeaPlayBgmJson as $Json$CommonProto$WarEvent$WeaPlayBgm } from "./WeaPlayBgm.js";
import { WeaPlaySfx as $Message$CommonProto$WarEvent$WeaPlaySfx, type WeaPlaySfxJson as $Json$CommonProto$WarEvent$WeaPlaySfx } from "./WeaPlaySfx.js";
import { WeaSetCustomBuildingStateExpr as $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr, type WeaSetCustomBuildingStateExprJson as $Json$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr } from "./WeaSetCustomBuildingStateExpr.js";
import { WeaSetCustomBuildingStateSimple as $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple, type WeaSetCustomBuildingStateSimpleJson as $Json$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple } from "./WeaSetCustomBuildingStateSimple.js";
import { WeaSetCustomCannonStateExpr as $Message$CommonProto$WarEvent$WeaSetCustomCannonStateExpr, type WeaSetCustomCannonStateExprJson as $Json$CommonProto$WarEvent$WeaSetCustomCannonStateExpr } from "./WeaSetCustomCannonStateExpr.js";
import { WeaSetCustomCannonStateSimple as $Message$CommonProto$WarEvent$WeaSetCustomCannonStateSimple, type WeaSetCustomCannonStateSimpleJson as $Json$CommonProto$WarEvent$WeaSetCustomCannonStateSimple } from "./WeaSetCustomCannonStateSimple.js";
import { WeaSetCustomCounters as $Message$CommonProto$WarEvent$WeaSetCustomCounters, type WeaSetCustomCountersJson as $Json$CommonProto$WarEvent$WeaSetCustomCounters } from "./WeaSetCustomCounters.js";
import { WeaSetCustomCrystalStateExpr as $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr, type WeaSetCustomCrystalStateExprJson as $Json$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr } from "./WeaSetCustomCrystalStateExpr.js";
import { WeaSetCustomCrystalStateSimple as $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple, type WeaSetCustomCrystalStateSimpleJson as $Json$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple } from "./WeaSetCustomCrystalStateSimple.js";
import { WeaSetCustomLaserTurretStateExpr as $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr, type WeaSetCustomLaserTurretStateExprJson as $Json$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr } from "./WeaSetCustomLaserTurretStateExpr.js";
import { WeaSetCustomLaserTurretStateSimple as $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple, type WeaSetCustomLaserTurretStateSimpleJson as $Json$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple } from "./WeaSetCustomLaserTurretStateSimple.js";
import { WeaSetForceFogCodeExpr as $Message$CommonProto$WarEvent$WeaSetForceFogCodeExpr, type WeaSetForceFogCodeExprJson as $Json$CommonProto$WarEvent$WeaSetForceFogCodeExpr } from "./WeaSetForceFogCodeExpr.js";
import { WeaSetForceFogCodeSimple as $Message$CommonProto$WarEvent$WeaSetForceFogCodeSimple, type WeaSetForceFogCodeSimpleJson as $Json$CommonProto$WarEvent$WeaSetForceFogCodeSimple } from "./WeaSetForceFogCodeSimple.js";
import { WeaSetPlayerStateExpr as $Message$CommonProto$WarEvent$WeaSetPlayerStateExpr, type WeaSetPlayerStateExprJson as $Json$CommonProto$WarEvent$WeaSetPlayerStateExpr } from "./WeaSetPlayerStateExpr.js";
import { WeaSetPlayerStateSimple as $Message$CommonProto$WarEvent$WeaSetPlayerStateSimple, type WeaSetPlayerStateSimpleJson as $Json$CommonProto$WarEvent$WeaSetPlayerStateSimple } from "./WeaSetPlayerStateSimple.js";
import { WeaSetTaskObjectiveState as $Message$CommonProto$WarEvent$WeaSetTaskObjectiveState, type WeaSetTaskObjectiveStateJson as $Json$CommonProto$WarEvent$WeaSetTaskObjectiveState } from "./WeaSetTaskObjectiveState.js";
import { WeaSetTileStateExpr as $Message$CommonProto$WarEvent$WeaSetTileStateExpr, type WeaSetTileStateExprJson as $Json$CommonProto$WarEvent$WeaSetTileStateExpr } from "./WeaSetTileStateExpr.js";
import { WeaSetTileStateSimple as $Message$CommonProto$WarEvent$WeaSetTileStateSimple, type WeaSetTileStateSimpleJson as $Json$CommonProto$WarEvent$WeaSetTileStateSimple } from "./WeaSetTileStateSimple.js";
import { WeaSetTileTypeExpr as $Message$CommonProto$WarEvent$WeaSetTileTypeExpr, type WeaSetTileTypeExprJson as $Json$CommonProto$WarEvent$WeaSetTileTypeExpr } from "./WeaSetTileTypeExpr.js";
import { WeaSetTileTypeSimple as $Message$CommonProto$WarEvent$WeaSetTileTypeSimple, type WeaSetTileTypeSimpleJson as $Json$CommonProto$WarEvent$WeaSetTileTypeSimple } from "./WeaSetTileTypeSimple.js";
import { WeaSetUnitMovePathVisibility as $Message$CommonProto$WarEvent$WeaSetUnitMovePathVisibility, type WeaSetUnitMovePathVisibilityJson as $Json$CommonProto$WarEvent$WeaSetUnitMovePathVisibility } from "./WeaSetUnitMovePathVisibility.js";
import { WeaSetUnitOwnershipExpr as $Message$CommonProto$WarEvent$WeaSetUnitOwnershipExpr, type WeaSetUnitOwnershipExprJson as $Json$CommonProto$WarEvent$WeaSetUnitOwnershipExpr } from "./WeaSetUnitOwnershipExpr.js";
import { WeaSetUnitOwnershipSimple as $Message$CommonProto$WarEvent$WeaSetUnitOwnershipSimple, type WeaSetUnitOwnershipSimpleJson as $Json$CommonProto$WarEvent$WeaSetUnitOwnershipSimple } from "./WeaSetUnitOwnershipSimple.js";
import { WeaSetUnitPositionExpr as $Message$CommonProto$WarEvent$WeaSetUnitPositionExpr, type WeaSetUnitPositionExprJson as $Json$CommonProto$WarEvent$WeaSetUnitPositionExpr } from "./WeaSetUnitPositionExpr.js";
import { WeaSetUnitPositionSimple as $Message$CommonProto$WarEvent$WeaSetUnitPositionSimple, type WeaSetUnitPositionSimpleJson as $Json$CommonProto$WarEvent$WeaSetUnitPositionSimple } from "./WeaSetUnitPositionSimple.js";
import { WeaSetUnitStateExpr as $Message$CommonProto$WarEvent$WeaSetUnitStateExpr, type WeaSetUnitStateExprJson as $Json$CommonProto$WarEvent$WeaSetUnitStateExpr } from "./WeaSetUnitStateExpr.js";
import { WeaSetUnitStateSimple as $Message$CommonProto$WarEvent$WeaSetUnitStateSimple, type WeaSetUnitStateSimpleJson as $Json$CommonProto$WarEvent$WeaSetUnitStateSimple } from "./WeaSetUnitStateSimple.js";
import { WeaSetUnitTypeExpr as $Message$CommonProto$WarEvent$WeaSetUnitTypeExpr, type WeaSetUnitTypeExprJson as $Json$CommonProto$WarEvent$WeaSetUnitTypeExpr } from "./WeaSetUnitTypeExpr.js";
import { WeaSetUnitTypeSimple as $Message$CommonProto$WarEvent$WeaSetUnitTypeSimple, type WeaSetUnitTypeSimpleJson as $Json$CommonProto$WarEvent$WeaSetUnitTypeSimple } from "./WeaSetUnitTypeSimple.js";
import { WeaSetViewpointExpr as $Message$CommonProto$WarEvent$WeaSetViewpointExpr, type WeaSetViewpointExprJson as $Json$CommonProto$WarEvent$WeaSetViewpointExpr } from "./WeaSetViewpointExpr.js";
import { WeaSetViewpointSimple as $Message$CommonProto$WarEvent$WeaSetViewpointSimple, type WeaSetViewpointSimpleJson as $Json$CommonProto$WarEvent$WeaSetViewpointSimple } from "./WeaSetViewpointSimple.js";
import { WeaSetWeatherExpr as $Message$CommonProto$WarEvent$WeaSetWeatherExpr, type WeaSetWeatherExprJson as $Json$CommonProto$WarEvent$WeaSetWeatherExpr } from "./WeaSetWeatherExpr.js";
import { WeaSetWeatherSimple as $Message$CommonProto$WarEvent$WeaSetWeatherSimple, type WeaSetWeatherSimpleJson as $Json$CommonProto$WarEvent$WeaSetWeatherSimple } from "./WeaSetWeatherSimple.js";
import { WeaSmallDialogueSimple as $Message$CommonProto$WarEvent$WeaSmallDialogueSimple, type WeaSmallDialogueSimpleJson as $Json$CommonProto$WarEvent$WeaSmallDialogueSimple } from "./WeaSmallDialogueSimple.js";
import { WeaStopPersistentAction as $Message$CommonProto$WarEvent$WeaStopPersistentAction, type WeaStopPersistentActionJson as $Json$CommonProto$WarEvent$WeaStopPersistentAction } from "./WeaStopPersistentAction.js";

export interface WarEventActionJson extends $ProtoSchemaJsonBase {
    WeaCommonData?: $Json$CommonProto$WarEvent$WeaCommonData | null | undefined;
    WeaAddUnitOnMapSimple?: $Json$CommonProto$WarEvent$WeaAddUnitOnMapSimple | null | undefined;
    WeaFillUnitOnMapSimple?: $Json$CommonProto$WarEvent$WeaFillUnitOnMapSimple | null | undefined;
    WeaFillUnitLoadedSimple?: $Json$CommonProto$WarEvent$WeaFillUnitLoadedSimple | null | undefined;
    WeaDestroyUnitSimple?: $Json$CommonProto$WarEvent$WeaDestroyUnitSimple | null | undefined;
    WeaSetUnitTypeSimple?: $Json$CommonProto$WarEvent$WeaSetUnitTypeSimple | null | undefined;
    WeaSetUnitOwnershipSimple?: $Json$CommonProto$WarEvent$WeaSetUnitOwnershipSimple | null | undefined;
    WeaSetUnitPositionSimple?: $Json$CommonProto$WarEvent$WeaSetUnitPositionSimple | null | undefined;
    WeaSetUnitStateSimple?: $Json$CommonProto$WarEvent$WeaSetUnitStateSimple | null | undefined;
    WeaAddUnitBuffSimple?: $Json$CommonProto$WarEvent$WeaAddUnitBuffSimple | null | undefined;
    WeaModifyUnitBuffSimple?: $Json$CommonProto$WarEvent$WeaModifyUnitBuffSimple | null | undefined;
    WeaDeleteUnitBuffSimple?: $Json$CommonProto$WarEvent$WeaDeleteUnitBuffSimple | null | undefined;
    WeaFillUnitOnMapExpr?: $Json$CommonProto$WarEvent$WeaFillUnitOnMapExpr | null | undefined;
    WeaFillUnitLoadedExpr?: $Json$CommonProto$WarEvent$WeaFillUnitLoadedExpr | null | undefined;
    WeaDestroyUnitExpr?: $Json$CommonProto$WarEvent$WeaDestroyUnitExpr | null | undefined;
    WeaSetUnitTypeExpr?: $Json$CommonProto$WarEvent$WeaSetUnitTypeExpr | null | undefined;
    WeaSetUnitOwnershipExpr?: $Json$CommonProto$WarEvent$WeaSetUnitOwnershipExpr | null | undefined;
    WeaSetUnitPositionExpr?: $Json$CommonProto$WarEvent$WeaSetUnitPositionExpr | null | undefined;
    WeaSetUnitStateExpr?: $Json$CommonProto$WarEvent$WeaSetUnitStateExpr | null | undefined;
    WeaPersistentModifyUnitAttribute?: $Json$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute | null | undefined;
    WeaSetTileTypeSimple?: $Json$CommonProto$WarEvent$WeaSetTileTypeSimple | null | undefined;
    WeaSetTileStateSimple?: $Json$CommonProto$WarEvent$WeaSetTileStateSimple | null | undefined;
    WeaAddTileBuffSimple?: $Json$CommonProto$WarEvent$WeaAddTileBuffSimple | null | undefined;
    WeaModifyTileBuffSimple?: $Json$CommonProto$WarEvent$WeaModifyTileBuffSimple | null | undefined;
    WeaDeleteTileBuffSimple?: $Json$CommonProto$WarEvent$WeaDeleteTileBuffSimple | null | undefined;
    WeaSetCustomBuildingStateSimple?: $Json$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple | null | undefined;
    WeaSetCustomCannonStateSimple?: $Json$CommonProto$WarEvent$WeaSetCustomCannonStateSimple | null | undefined;
    WeaSetCustomCrystalStateSimple?: $Json$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple | null | undefined;
    WeaSetCustomLaserTurretStateSimple?: $Json$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple | null | undefined;
    WeaSetTileTypeExpr?: $Json$CommonProto$WarEvent$WeaSetTileTypeExpr | null | undefined;
    WeaSetTileStateExpr?: $Json$CommonProto$WarEvent$WeaSetTileStateExpr | null | undefined;
    WeaAddTileBuffExpr?: $Json$CommonProto$WarEvent$WeaAddTileBuffExpr | null | undefined;
    WeaModifyTileBuffExpr?: $Json$CommonProto$WarEvent$WeaModifyTileBuffExpr | null | undefined;
    WeaDeleteTileBuffExpr?: $Json$CommonProto$WarEvent$WeaDeleteTileBuffExpr | null | undefined;
    WeaSetCustomBuildingStateExpr?: $Json$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr | null | undefined;
    WeaSetCustomCannonStateExpr?: $Json$CommonProto$WarEvent$WeaSetCustomCannonStateExpr | null | undefined;
    WeaSetCustomCrystalStateExpr?: $Json$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr | null | undefined;
    WeaSetCustomLaserTurretStateExpr?: $Json$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr | null | undefined;
    WeaSetPlayerStateSimple?: $Json$CommonProto$WarEvent$WeaSetPlayerStateSimple | null | undefined;
    WeaAddPlayerTalentDrawSimple?: $Json$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple | null | undefined;
    WeaSetPlayerStateExpr?: $Json$CommonProto$WarEvent$WeaSetPlayerStateExpr | null | undefined;
    WeaPersistentModifyPlayerAttribute?: $Json$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute | null | undefined;
    WeaAddPlayerTalentDrawExpr?: $Json$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr | null | undefined;
    WeaSetWeatherSimple?: $Json$CommonProto$WarEvent$WeaSetWeatherSimple | null | undefined;
    WeaSetForceFogCodeSimple?: $Json$CommonProto$WarEvent$WeaSetForceFogCodeSimple | null | undefined;
    WeaSetWeatherExpr?: $Json$CommonProto$WarEvent$WeaSetWeatherExpr | null | undefined;
    WeaSetForceFogCodeExpr?: $Json$CommonProto$WarEvent$WeaSetForceFogCodeExpr | null | undefined;
    WeaSetUnitMovePathVisibility?: $Json$CommonProto$WarEvent$WeaSetUnitMovePathVisibility | null | undefined;
    WeaSetViewpointSimple?: $Json$CommonProto$WarEvent$WeaSetViewpointSimple | null | undefined;
    WeaBigDialogueSimple?: $Json$CommonProto$WarEvent$WeaBigDialogueSimple | null | undefined;
    WeaSmallDialogueSimple?: $Json$CommonProto$WarEvent$WeaSmallDialogueSimple | null | undefined;
    WeaPlayBgm?: $Json$CommonProto$WarEvent$WeaPlayBgm | null | undefined;
    WeaPlaySfx?: $Json$CommonProto$WarEvent$WeaPlaySfx | null | undefined;
    WeaPersistentShowText?: $Json$CommonProto$WarEvent$WeaPersistentShowText | null | undefined;
    WeaPersistentPlayBgm?: $Json$CommonProto$WarEvent$WeaPersistentPlayBgm | null | undefined;
    WeaSetViewpointExpr?: $Json$CommonProto$WarEvent$WeaSetViewpointExpr | null | undefined;
    WeaStopPersistentAction?: $Json$CommonProto$WarEvent$WeaStopPersistentAction | null | undefined;
    WeaSetTaskObjectiveState?: $Json$CommonProto$WarEvent$WeaSetTaskObjectiveState | null | undefined;
    WeaSetCustomCounters?: $Json$CommonProto$WarEvent$WeaSetCustomCounters | null | undefined;
}

export class WarEventAction extends $ProtoSchemaBase {
    private _WeaCommonData?: $Message$CommonProto$WarEvent$WeaCommonData | null | undefined;
    private _WeaAddUnitOnMapSimple?: $Message$CommonProto$WarEvent$WeaAddUnitOnMapSimple | null | undefined;
    private _WeaFillUnitOnMapSimple?: $Message$CommonProto$WarEvent$WeaFillUnitOnMapSimple | null | undefined;
    private _WeaFillUnitLoadedSimple?: $Message$CommonProto$WarEvent$WeaFillUnitLoadedSimple | null | undefined;
    private _WeaDestroyUnitSimple?: $Message$CommonProto$WarEvent$WeaDestroyUnitSimple | null | undefined;
    private _WeaSetUnitTypeSimple?: $Message$CommonProto$WarEvent$WeaSetUnitTypeSimple | null | undefined;
    private _WeaSetUnitOwnershipSimple?: $Message$CommonProto$WarEvent$WeaSetUnitOwnershipSimple | null | undefined;
    private _WeaSetUnitPositionSimple?: $Message$CommonProto$WarEvent$WeaSetUnitPositionSimple | null | undefined;
    private _WeaSetUnitStateSimple?: $Message$CommonProto$WarEvent$WeaSetUnitStateSimple | null | undefined;
    private _WeaAddUnitBuffSimple?: $Message$CommonProto$WarEvent$WeaAddUnitBuffSimple | null | undefined;
    private _WeaModifyUnitBuffSimple?: $Message$CommonProto$WarEvent$WeaModifyUnitBuffSimple | null | undefined;
    private _WeaDeleteUnitBuffSimple?: $Message$CommonProto$WarEvent$WeaDeleteUnitBuffSimple | null | undefined;
    private _WeaFillUnitOnMapExpr?: $Message$CommonProto$WarEvent$WeaFillUnitOnMapExpr | null | undefined;
    private _WeaFillUnitLoadedExpr?: $Message$CommonProto$WarEvent$WeaFillUnitLoadedExpr | null | undefined;
    private _WeaDestroyUnitExpr?: $Message$CommonProto$WarEvent$WeaDestroyUnitExpr | null | undefined;
    private _WeaSetUnitTypeExpr?: $Message$CommonProto$WarEvent$WeaSetUnitTypeExpr | null | undefined;
    private _WeaSetUnitOwnershipExpr?: $Message$CommonProto$WarEvent$WeaSetUnitOwnershipExpr | null | undefined;
    private _WeaSetUnitPositionExpr?: $Message$CommonProto$WarEvent$WeaSetUnitPositionExpr | null | undefined;
    private _WeaSetUnitStateExpr?: $Message$CommonProto$WarEvent$WeaSetUnitStateExpr | null | undefined;
    private _WeaPersistentModifyUnitAttribute?: $Message$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute | null | undefined;
    private _WeaSetTileTypeSimple?: $Message$CommonProto$WarEvent$WeaSetTileTypeSimple | null | undefined;
    private _WeaSetTileStateSimple?: $Message$CommonProto$WarEvent$WeaSetTileStateSimple | null | undefined;
    private _WeaAddTileBuffSimple?: $Message$CommonProto$WarEvent$WeaAddTileBuffSimple | null | undefined;
    private _WeaModifyTileBuffSimple?: $Message$CommonProto$WarEvent$WeaModifyTileBuffSimple | null | undefined;
    private _WeaDeleteTileBuffSimple?: $Message$CommonProto$WarEvent$WeaDeleteTileBuffSimple | null | undefined;
    private _WeaSetCustomBuildingStateSimple?: $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple | null | undefined;
    private _WeaSetCustomCannonStateSimple?: $Message$CommonProto$WarEvent$WeaSetCustomCannonStateSimple | null | undefined;
    private _WeaSetCustomCrystalStateSimple?: $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple | null | undefined;
    private _WeaSetCustomLaserTurretStateSimple?: $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple | null | undefined;
    private _WeaSetTileTypeExpr?: $Message$CommonProto$WarEvent$WeaSetTileTypeExpr | null | undefined;
    private _WeaSetTileStateExpr?: $Message$CommonProto$WarEvent$WeaSetTileStateExpr | null | undefined;
    private _WeaAddTileBuffExpr?: $Message$CommonProto$WarEvent$WeaAddTileBuffExpr | null | undefined;
    private _WeaModifyTileBuffExpr?: $Message$CommonProto$WarEvent$WeaModifyTileBuffExpr | null | undefined;
    private _WeaDeleteTileBuffExpr?: $Message$CommonProto$WarEvent$WeaDeleteTileBuffExpr | null | undefined;
    private _WeaSetCustomBuildingStateExpr?: $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr | null | undefined;
    private _WeaSetCustomCannonStateExpr?: $Message$CommonProto$WarEvent$WeaSetCustomCannonStateExpr | null | undefined;
    private _WeaSetCustomCrystalStateExpr?: $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr | null | undefined;
    private _WeaSetCustomLaserTurretStateExpr?: $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr | null | undefined;
    private _WeaSetPlayerStateSimple?: $Message$CommonProto$WarEvent$WeaSetPlayerStateSimple | null | undefined;
    private _WeaAddPlayerTalentDrawSimple?: $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple | null | undefined;
    private _WeaSetPlayerStateExpr?: $Message$CommonProto$WarEvent$WeaSetPlayerStateExpr | null | undefined;
    private _WeaPersistentModifyPlayerAttribute?: $Message$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute | null | undefined;
    private _WeaAddPlayerTalentDrawExpr?: $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr | null | undefined;
    private _WeaSetWeatherSimple?: $Message$CommonProto$WarEvent$WeaSetWeatherSimple | null | undefined;
    private _WeaSetForceFogCodeSimple?: $Message$CommonProto$WarEvent$WeaSetForceFogCodeSimple | null | undefined;
    private _WeaSetWeatherExpr?: $Message$CommonProto$WarEvent$WeaSetWeatherExpr | null | undefined;
    private _WeaSetForceFogCodeExpr?: $Message$CommonProto$WarEvent$WeaSetForceFogCodeExpr | null | undefined;
    private _WeaSetUnitMovePathVisibility?: $Message$CommonProto$WarEvent$WeaSetUnitMovePathVisibility | null | undefined;
    private _WeaSetViewpointSimple?: $Message$CommonProto$WarEvent$WeaSetViewpointSimple | null | undefined;
    private _WeaBigDialogueSimple?: $Message$CommonProto$WarEvent$WeaBigDialogueSimple | null | undefined;
    private _WeaSmallDialogueSimple?: $Message$CommonProto$WarEvent$WeaSmallDialogueSimple | null | undefined;
    private _WeaPlayBgm?: $Message$CommonProto$WarEvent$WeaPlayBgm | null | undefined;
    private _WeaPlaySfx?: $Message$CommonProto$WarEvent$WeaPlaySfx | null | undefined;
    private _WeaPersistentShowText?: $Message$CommonProto$WarEvent$WeaPersistentShowText | null | undefined;
    private _WeaPersistentPlayBgm?: $Message$CommonProto$WarEvent$WeaPersistentPlayBgm | null | undefined;
    private _WeaSetViewpointExpr?: $Message$CommonProto$WarEvent$WeaSetViewpointExpr | null | undefined;
    private _WeaStopPersistentAction?: $Message$CommonProto$WarEvent$WeaStopPersistentAction | null | undefined;
    private _WeaSetTaskObjectiveState?: $Message$CommonProto$WarEvent$WeaSetTaskObjectiveState | null | undefined;
    private _WeaSetCustomCounters?: $Message$CommonProto$WarEvent$WeaSetCustomCounters | null | undefined;

    public static fromJson(obj: WarEventActionJson): WarEventAction {
        return new WarEventAction().loadJson(obj);
    }
    public override loadJson(obj: WarEventActionJson): this {
        this.setWeaCommonData(obj.WeaCommonData != null ? $Message$CommonProto$WarEvent$WeaCommonData.fromJson(obj.WeaCommonData) : null);
        this.setWeaAddUnitOnMapSimple(obj.WeaAddUnitOnMapSimple != null ? $Message$CommonProto$WarEvent$WeaAddUnitOnMapSimple.fromJson(obj.WeaAddUnitOnMapSimple) : null);
        this.setWeaFillUnitOnMapSimple(obj.WeaFillUnitOnMapSimple != null ? $Message$CommonProto$WarEvent$WeaFillUnitOnMapSimple.fromJson(obj.WeaFillUnitOnMapSimple) : null);
        this.setWeaFillUnitLoadedSimple(obj.WeaFillUnitLoadedSimple != null ? $Message$CommonProto$WarEvent$WeaFillUnitLoadedSimple.fromJson(obj.WeaFillUnitLoadedSimple) : null);
        this.setWeaDestroyUnitSimple(obj.WeaDestroyUnitSimple != null ? $Message$CommonProto$WarEvent$WeaDestroyUnitSimple.fromJson(obj.WeaDestroyUnitSimple) : null);
        this.setWeaSetUnitTypeSimple(obj.WeaSetUnitTypeSimple != null ? $Message$CommonProto$WarEvent$WeaSetUnitTypeSimple.fromJson(obj.WeaSetUnitTypeSimple) : null);
        this.setWeaSetUnitOwnershipSimple(obj.WeaSetUnitOwnershipSimple != null ? $Message$CommonProto$WarEvent$WeaSetUnitOwnershipSimple.fromJson(obj.WeaSetUnitOwnershipSimple) : null);
        this.setWeaSetUnitPositionSimple(obj.WeaSetUnitPositionSimple != null ? $Message$CommonProto$WarEvent$WeaSetUnitPositionSimple.fromJson(obj.WeaSetUnitPositionSimple) : null);
        this.setWeaSetUnitStateSimple(obj.WeaSetUnitStateSimple != null ? $Message$CommonProto$WarEvent$WeaSetUnitStateSimple.fromJson(obj.WeaSetUnitStateSimple) : null);
        this.setWeaAddUnitBuffSimple(obj.WeaAddUnitBuffSimple != null ? $Message$CommonProto$WarEvent$WeaAddUnitBuffSimple.fromJson(obj.WeaAddUnitBuffSimple) : null);
        this.setWeaModifyUnitBuffSimple(obj.WeaModifyUnitBuffSimple != null ? $Message$CommonProto$WarEvent$WeaModifyUnitBuffSimple.fromJson(obj.WeaModifyUnitBuffSimple) : null);
        this.setWeaDeleteUnitBuffSimple(obj.WeaDeleteUnitBuffSimple != null ? $Message$CommonProto$WarEvent$WeaDeleteUnitBuffSimple.fromJson(obj.WeaDeleteUnitBuffSimple) : null);
        this.setWeaFillUnitOnMapExpr(obj.WeaFillUnitOnMapExpr != null ? $Message$CommonProto$WarEvent$WeaFillUnitOnMapExpr.fromJson(obj.WeaFillUnitOnMapExpr) : null);
        this.setWeaFillUnitLoadedExpr(obj.WeaFillUnitLoadedExpr != null ? $Message$CommonProto$WarEvent$WeaFillUnitLoadedExpr.fromJson(obj.WeaFillUnitLoadedExpr) : null);
        this.setWeaDestroyUnitExpr(obj.WeaDestroyUnitExpr != null ? $Message$CommonProto$WarEvent$WeaDestroyUnitExpr.fromJson(obj.WeaDestroyUnitExpr) : null);
        this.setWeaSetUnitTypeExpr(obj.WeaSetUnitTypeExpr != null ? $Message$CommonProto$WarEvent$WeaSetUnitTypeExpr.fromJson(obj.WeaSetUnitTypeExpr) : null);
        this.setWeaSetUnitOwnershipExpr(obj.WeaSetUnitOwnershipExpr != null ? $Message$CommonProto$WarEvent$WeaSetUnitOwnershipExpr.fromJson(obj.WeaSetUnitOwnershipExpr) : null);
        this.setWeaSetUnitPositionExpr(obj.WeaSetUnitPositionExpr != null ? $Message$CommonProto$WarEvent$WeaSetUnitPositionExpr.fromJson(obj.WeaSetUnitPositionExpr) : null);
        this.setWeaSetUnitStateExpr(obj.WeaSetUnitStateExpr != null ? $Message$CommonProto$WarEvent$WeaSetUnitStateExpr.fromJson(obj.WeaSetUnitStateExpr) : null);
        this.setWeaPersistentModifyUnitAttribute(obj.WeaPersistentModifyUnitAttribute != null ? $Message$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute.fromJson(obj.WeaPersistentModifyUnitAttribute) : null);
        this.setWeaSetTileTypeSimple(obj.WeaSetTileTypeSimple != null ? $Message$CommonProto$WarEvent$WeaSetTileTypeSimple.fromJson(obj.WeaSetTileTypeSimple) : null);
        this.setWeaSetTileStateSimple(obj.WeaSetTileStateSimple != null ? $Message$CommonProto$WarEvent$WeaSetTileStateSimple.fromJson(obj.WeaSetTileStateSimple) : null);
        this.setWeaAddTileBuffSimple(obj.WeaAddTileBuffSimple != null ? $Message$CommonProto$WarEvent$WeaAddTileBuffSimple.fromJson(obj.WeaAddTileBuffSimple) : null);
        this.setWeaModifyTileBuffSimple(obj.WeaModifyTileBuffSimple != null ? $Message$CommonProto$WarEvent$WeaModifyTileBuffSimple.fromJson(obj.WeaModifyTileBuffSimple) : null);
        this.setWeaDeleteTileBuffSimple(obj.WeaDeleteTileBuffSimple != null ? $Message$CommonProto$WarEvent$WeaDeleteTileBuffSimple.fromJson(obj.WeaDeleteTileBuffSimple) : null);
        this.setWeaSetCustomBuildingStateSimple(obj.WeaSetCustomBuildingStateSimple != null ? $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple.fromJson(obj.WeaSetCustomBuildingStateSimple) : null);
        this.setWeaSetCustomCannonStateSimple(obj.WeaSetCustomCannonStateSimple != null ? $Message$CommonProto$WarEvent$WeaSetCustomCannonStateSimple.fromJson(obj.WeaSetCustomCannonStateSimple) : null);
        this.setWeaSetCustomCrystalStateSimple(obj.WeaSetCustomCrystalStateSimple != null ? $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple.fromJson(obj.WeaSetCustomCrystalStateSimple) : null);
        this.setWeaSetCustomLaserTurretStateSimple(obj.WeaSetCustomLaserTurretStateSimple != null ? $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple.fromJson(obj.WeaSetCustomLaserTurretStateSimple) : null);
        this.setWeaSetTileTypeExpr(obj.WeaSetTileTypeExpr != null ? $Message$CommonProto$WarEvent$WeaSetTileTypeExpr.fromJson(obj.WeaSetTileTypeExpr) : null);
        this.setWeaSetTileStateExpr(obj.WeaSetTileStateExpr != null ? $Message$CommonProto$WarEvent$WeaSetTileStateExpr.fromJson(obj.WeaSetTileStateExpr) : null);
        this.setWeaAddTileBuffExpr(obj.WeaAddTileBuffExpr != null ? $Message$CommonProto$WarEvent$WeaAddTileBuffExpr.fromJson(obj.WeaAddTileBuffExpr) : null);
        this.setWeaModifyTileBuffExpr(obj.WeaModifyTileBuffExpr != null ? $Message$CommonProto$WarEvent$WeaModifyTileBuffExpr.fromJson(obj.WeaModifyTileBuffExpr) : null);
        this.setWeaDeleteTileBuffExpr(obj.WeaDeleteTileBuffExpr != null ? $Message$CommonProto$WarEvent$WeaDeleteTileBuffExpr.fromJson(obj.WeaDeleteTileBuffExpr) : null);
        this.setWeaSetCustomBuildingStateExpr(obj.WeaSetCustomBuildingStateExpr != null ? $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr.fromJson(obj.WeaSetCustomBuildingStateExpr) : null);
        this.setWeaSetCustomCannonStateExpr(obj.WeaSetCustomCannonStateExpr != null ? $Message$CommonProto$WarEvent$WeaSetCustomCannonStateExpr.fromJson(obj.WeaSetCustomCannonStateExpr) : null);
        this.setWeaSetCustomCrystalStateExpr(obj.WeaSetCustomCrystalStateExpr != null ? $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr.fromJson(obj.WeaSetCustomCrystalStateExpr) : null);
        this.setWeaSetCustomLaserTurretStateExpr(obj.WeaSetCustomLaserTurretStateExpr != null ? $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr.fromJson(obj.WeaSetCustomLaserTurretStateExpr) : null);
        this.setWeaSetPlayerStateSimple(obj.WeaSetPlayerStateSimple != null ? $Message$CommonProto$WarEvent$WeaSetPlayerStateSimple.fromJson(obj.WeaSetPlayerStateSimple) : null);
        this.setWeaAddPlayerTalentDrawSimple(obj.WeaAddPlayerTalentDrawSimple != null ? $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple.fromJson(obj.WeaAddPlayerTalentDrawSimple) : null);
        this.setWeaSetPlayerStateExpr(obj.WeaSetPlayerStateExpr != null ? $Message$CommonProto$WarEvent$WeaSetPlayerStateExpr.fromJson(obj.WeaSetPlayerStateExpr) : null);
        this.setWeaPersistentModifyPlayerAttribute(obj.WeaPersistentModifyPlayerAttribute != null ? $Message$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute.fromJson(obj.WeaPersistentModifyPlayerAttribute) : null);
        this.setWeaAddPlayerTalentDrawExpr(obj.WeaAddPlayerTalentDrawExpr != null ? $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr.fromJson(obj.WeaAddPlayerTalentDrawExpr) : null);
        this.setWeaSetWeatherSimple(obj.WeaSetWeatherSimple != null ? $Message$CommonProto$WarEvent$WeaSetWeatherSimple.fromJson(obj.WeaSetWeatherSimple) : null);
        this.setWeaSetForceFogCodeSimple(obj.WeaSetForceFogCodeSimple != null ? $Message$CommonProto$WarEvent$WeaSetForceFogCodeSimple.fromJson(obj.WeaSetForceFogCodeSimple) : null);
        this.setWeaSetWeatherExpr(obj.WeaSetWeatherExpr != null ? $Message$CommonProto$WarEvent$WeaSetWeatherExpr.fromJson(obj.WeaSetWeatherExpr) : null);
        this.setWeaSetForceFogCodeExpr(obj.WeaSetForceFogCodeExpr != null ? $Message$CommonProto$WarEvent$WeaSetForceFogCodeExpr.fromJson(obj.WeaSetForceFogCodeExpr) : null);
        this.setWeaSetUnitMovePathVisibility(obj.WeaSetUnitMovePathVisibility != null ? $Message$CommonProto$WarEvent$WeaSetUnitMovePathVisibility.fromJson(obj.WeaSetUnitMovePathVisibility) : null);
        this.setWeaSetViewpointSimple(obj.WeaSetViewpointSimple != null ? $Message$CommonProto$WarEvent$WeaSetViewpointSimple.fromJson(obj.WeaSetViewpointSimple) : null);
        this.setWeaBigDialogueSimple(obj.WeaBigDialogueSimple != null ? $Message$CommonProto$WarEvent$WeaBigDialogueSimple.fromJson(obj.WeaBigDialogueSimple) : null);
        this.setWeaSmallDialogueSimple(obj.WeaSmallDialogueSimple != null ? $Message$CommonProto$WarEvent$WeaSmallDialogueSimple.fromJson(obj.WeaSmallDialogueSimple) : null);
        this.setWeaPlayBgm(obj.WeaPlayBgm != null ? $Message$CommonProto$WarEvent$WeaPlayBgm.fromJson(obj.WeaPlayBgm) : null);
        this.setWeaPlaySfx(obj.WeaPlaySfx != null ? $Message$CommonProto$WarEvent$WeaPlaySfx.fromJson(obj.WeaPlaySfx) : null);
        this.setWeaPersistentShowText(obj.WeaPersistentShowText != null ? $Message$CommonProto$WarEvent$WeaPersistentShowText.fromJson(obj.WeaPersistentShowText) : null);
        this.setWeaPersistentPlayBgm(obj.WeaPersistentPlayBgm != null ? $Message$CommonProto$WarEvent$WeaPersistentPlayBgm.fromJson(obj.WeaPersistentPlayBgm) : null);
        this.setWeaSetViewpointExpr(obj.WeaSetViewpointExpr != null ? $Message$CommonProto$WarEvent$WeaSetViewpointExpr.fromJson(obj.WeaSetViewpointExpr) : null);
        this.setWeaStopPersistentAction(obj.WeaStopPersistentAction != null ? $Message$CommonProto$WarEvent$WeaStopPersistentAction.fromJson(obj.WeaStopPersistentAction) : null);
        this.setWeaSetTaskObjectiveState(obj.WeaSetTaskObjectiveState != null ? $Message$CommonProto$WarEvent$WeaSetTaskObjectiveState.fromJson(obj.WeaSetTaskObjectiveState) : null);
        this.setWeaSetCustomCounters(obj.WeaSetCustomCounters != null ? $Message$CommonProto$WarEvent$WeaSetCustomCounters.fromJson(obj.WeaSetCustomCounters) : null);
        return this;
    }
    public override toJson(obj?: WarEventActionJson): WarEventActionJson {
        obj ??= ({} as WarEventActionJson);

        {
            const value = this.getWeaCommonData();
            (value != null) && (obj.WeaCommonData = value.toJson());
        }

        {
            const value = this.getWeaAddUnitOnMapSimple();
            (value != null) && (obj.WeaAddUnitOnMapSimple = value.toJson());
        }

        {
            const value = this.getWeaFillUnitOnMapSimple();
            (value != null) && (obj.WeaFillUnitOnMapSimple = value.toJson());
        }

        {
            const value = this.getWeaFillUnitLoadedSimple();
            (value != null) && (obj.WeaFillUnitLoadedSimple = value.toJson());
        }

        {
            const value = this.getWeaDestroyUnitSimple();
            (value != null) && (obj.WeaDestroyUnitSimple = value.toJson());
        }

        {
            const value = this.getWeaSetUnitTypeSimple();
            (value != null) && (obj.WeaSetUnitTypeSimple = value.toJson());
        }

        {
            const value = this.getWeaSetUnitOwnershipSimple();
            (value != null) && (obj.WeaSetUnitOwnershipSimple = value.toJson());
        }

        {
            const value = this.getWeaSetUnitPositionSimple();
            (value != null) && (obj.WeaSetUnitPositionSimple = value.toJson());
        }

        {
            const value = this.getWeaSetUnitStateSimple();
            (value != null) && (obj.WeaSetUnitStateSimple = value.toJson());
        }

        {
            const value = this.getWeaAddUnitBuffSimple();
            (value != null) && (obj.WeaAddUnitBuffSimple = value.toJson());
        }

        {
            const value = this.getWeaModifyUnitBuffSimple();
            (value != null) && (obj.WeaModifyUnitBuffSimple = value.toJson());
        }

        {
            const value = this.getWeaDeleteUnitBuffSimple();
            (value != null) && (obj.WeaDeleteUnitBuffSimple = value.toJson());
        }

        {
            const value = this.getWeaFillUnitOnMapExpr();
            (value != null) && (obj.WeaFillUnitOnMapExpr = value.toJson());
        }

        {
            const value = this.getWeaFillUnitLoadedExpr();
            (value != null) && (obj.WeaFillUnitLoadedExpr = value.toJson());
        }

        {
            const value = this.getWeaDestroyUnitExpr();
            (value != null) && (obj.WeaDestroyUnitExpr = value.toJson());
        }

        {
            const value = this.getWeaSetUnitTypeExpr();
            (value != null) && (obj.WeaSetUnitTypeExpr = value.toJson());
        }

        {
            const value = this.getWeaSetUnitOwnershipExpr();
            (value != null) && (obj.WeaSetUnitOwnershipExpr = value.toJson());
        }

        {
            const value = this.getWeaSetUnitPositionExpr();
            (value != null) && (obj.WeaSetUnitPositionExpr = value.toJson());
        }

        {
            const value = this.getWeaSetUnitStateExpr();
            (value != null) && (obj.WeaSetUnitStateExpr = value.toJson());
        }

        {
            const value = this.getWeaPersistentModifyUnitAttribute();
            (value != null) && (obj.WeaPersistentModifyUnitAttribute = value.toJson());
        }

        {
            const value = this.getWeaSetTileTypeSimple();
            (value != null) && (obj.WeaSetTileTypeSimple = value.toJson());
        }

        {
            const value = this.getWeaSetTileStateSimple();
            (value != null) && (obj.WeaSetTileStateSimple = value.toJson());
        }

        {
            const value = this.getWeaAddTileBuffSimple();
            (value != null) && (obj.WeaAddTileBuffSimple = value.toJson());
        }

        {
            const value = this.getWeaModifyTileBuffSimple();
            (value != null) && (obj.WeaModifyTileBuffSimple = value.toJson());
        }

        {
            const value = this.getWeaDeleteTileBuffSimple();
            (value != null) && (obj.WeaDeleteTileBuffSimple = value.toJson());
        }

        {
            const value = this.getWeaSetCustomBuildingStateSimple();
            (value != null) && (obj.WeaSetCustomBuildingStateSimple = value.toJson());
        }

        {
            const value = this.getWeaSetCustomCannonStateSimple();
            (value != null) && (obj.WeaSetCustomCannonStateSimple = value.toJson());
        }

        {
            const value = this.getWeaSetCustomCrystalStateSimple();
            (value != null) && (obj.WeaSetCustomCrystalStateSimple = value.toJson());
        }

        {
            const value = this.getWeaSetCustomLaserTurretStateSimple();
            (value != null) && (obj.WeaSetCustomLaserTurretStateSimple = value.toJson());
        }

        {
            const value = this.getWeaSetTileTypeExpr();
            (value != null) && (obj.WeaSetTileTypeExpr = value.toJson());
        }

        {
            const value = this.getWeaSetTileStateExpr();
            (value != null) && (obj.WeaSetTileStateExpr = value.toJson());
        }

        {
            const value = this.getWeaAddTileBuffExpr();
            (value != null) && (obj.WeaAddTileBuffExpr = value.toJson());
        }

        {
            const value = this.getWeaModifyTileBuffExpr();
            (value != null) && (obj.WeaModifyTileBuffExpr = value.toJson());
        }

        {
            const value = this.getWeaDeleteTileBuffExpr();
            (value != null) && (obj.WeaDeleteTileBuffExpr = value.toJson());
        }

        {
            const value = this.getWeaSetCustomBuildingStateExpr();
            (value != null) && (obj.WeaSetCustomBuildingStateExpr = value.toJson());
        }

        {
            const value = this.getWeaSetCustomCannonStateExpr();
            (value != null) && (obj.WeaSetCustomCannonStateExpr = value.toJson());
        }

        {
            const value = this.getWeaSetCustomCrystalStateExpr();
            (value != null) && (obj.WeaSetCustomCrystalStateExpr = value.toJson());
        }

        {
            const value = this.getWeaSetCustomLaserTurretStateExpr();
            (value != null) && (obj.WeaSetCustomLaserTurretStateExpr = value.toJson());
        }

        {
            const value = this.getWeaSetPlayerStateSimple();
            (value != null) && (obj.WeaSetPlayerStateSimple = value.toJson());
        }

        {
            const value = this.getWeaAddPlayerTalentDrawSimple();
            (value != null) && (obj.WeaAddPlayerTalentDrawSimple = value.toJson());
        }

        {
            const value = this.getWeaSetPlayerStateExpr();
            (value != null) && (obj.WeaSetPlayerStateExpr = value.toJson());
        }

        {
            const value = this.getWeaPersistentModifyPlayerAttribute();
            (value != null) && (obj.WeaPersistentModifyPlayerAttribute = value.toJson());
        }

        {
            const value = this.getWeaAddPlayerTalentDrawExpr();
            (value != null) && (obj.WeaAddPlayerTalentDrawExpr = value.toJson());
        }

        {
            const value = this.getWeaSetWeatherSimple();
            (value != null) && (obj.WeaSetWeatherSimple = value.toJson());
        }

        {
            const value = this.getWeaSetForceFogCodeSimple();
            (value != null) && (obj.WeaSetForceFogCodeSimple = value.toJson());
        }

        {
            const value = this.getWeaSetWeatherExpr();
            (value != null) && (obj.WeaSetWeatherExpr = value.toJson());
        }

        {
            const value = this.getWeaSetForceFogCodeExpr();
            (value != null) && (obj.WeaSetForceFogCodeExpr = value.toJson());
        }

        {
            const value = this.getWeaSetUnitMovePathVisibility();
            (value != null) && (obj.WeaSetUnitMovePathVisibility = value.toJson());
        }

        {
            const value = this.getWeaSetViewpointSimple();
            (value != null) && (obj.WeaSetViewpointSimple = value.toJson());
        }

        {
            const value = this.getWeaBigDialogueSimple();
            (value != null) && (obj.WeaBigDialogueSimple = value.toJson());
        }

        {
            const value = this.getWeaSmallDialogueSimple();
            (value != null) && (obj.WeaSmallDialogueSimple = value.toJson());
        }

        {
            const value = this.getWeaPlayBgm();
            (value != null) && (obj.WeaPlayBgm = value.toJson());
        }

        {
            const value = this.getWeaPlaySfx();
            (value != null) && (obj.WeaPlaySfx = value.toJson());
        }

        {
            const value = this.getWeaPersistentShowText();
            (value != null) && (obj.WeaPersistentShowText = value.toJson());
        }

        {
            const value = this.getWeaPersistentPlayBgm();
            (value != null) && (obj.WeaPersistentPlayBgm = value.toJson());
        }

        {
            const value = this.getWeaSetViewpointExpr();
            (value != null) && (obj.WeaSetViewpointExpr = value.toJson());
        }

        {
            const value = this.getWeaStopPersistentAction();
            (value != null) && (obj.WeaStopPersistentAction = value.toJson());
        }

        {
            const value = this.getWeaSetTaskObjectiveState();
            (value != null) && (obj.WeaSetTaskObjectiveState = value.toJson());
        }

        {
            const value = this.getWeaSetCustomCounters();
            (value != null) && (obj.WeaSetCustomCounters = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getWeaCommonData();
            if (value != null) {
                value.toWriter(writer.uint32(10).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaAddUnitOnMapSimple();
            if (value != null) {
                value.toWriter(writer.uint32(82).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaFillUnitOnMapSimple();
            if (value != null) {
                value.toWriter(writer.uint32(90).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaFillUnitLoadedSimple();
            if (value != null) {
                value.toWriter(writer.uint32(98).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaDestroyUnitSimple();
            if (value != null) {
                value.toWriter(writer.uint32(106).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitTypeSimple();
            if (value != null) {
                value.toWriter(writer.uint32(114).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitOwnershipSimple();
            if (value != null) {
                value.toWriter(writer.uint32(122).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitPositionSimple();
            if (value != null) {
                value.toWriter(writer.uint32(130).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitStateSimple();
            if (value != null) {
                value.toWriter(writer.uint32(138).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaAddUnitBuffSimple();
            if (value != null) {
                value.toWriter(writer.uint32(146).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaModifyUnitBuffSimple();
            if (value != null) {
                value.toWriter(writer.uint32(154).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaDeleteUnitBuffSimple();
            if (value != null) {
                value.toWriter(writer.uint32(162).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaFillUnitOnMapExpr();
            if (value != null) {
                value.toWriter(writer.uint32(242).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaFillUnitLoadedExpr();
            if (value != null) {
                value.toWriter(writer.uint32(250).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaDestroyUnitExpr();
            if (value != null) {
                value.toWriter(writer.uint32(258).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitTypeExpr();
            if (value != null) {
                value.toWriter(writer.uint32(266).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitOwnershipExpr();
            if (value != null) {
                value.toWriter(writer.uint32(274).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitPositionExpr();
            if (value != null) {
                value.toWriter(writer.uint32(282).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitStateExpr();
            if (value != null) {
                value.toWriter(writer.uint32(290).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaPersistentModifyUnitAttribute();
            if (value != null) {
                value.toWriter(writer.uint32(298).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetTileTypeSimple();
            if (value != null) {
                value.toWriter(writer.uint32(322).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetTileStateSimple();
            if (value != null) {
                value.toWriter(writer.uint32(330).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaAddTileBuffSimple();
            if (value != null) {
                value.toWriter(writer.uint32(338).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaModifyTileBuffSimple();
            if (value != null) {
                value.toWriter(writer.uint32(346).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaDeleteTileBuffSimple();
            if (value != null) {
                value.toWriter(writer.uint32(354).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomBuildingStateSimple();
            if (value != null) {
                value.toWriter(writer.uint32(362).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomCannonStateSimple();
            if (value != null) {
                value.toWriter(writer.uint32(370).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomCrystalStateSimple();
            if (value != null) {
                value.toWriter(writer.uint32(378).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomLaserTurretStateSimple();
            if (value != null) {
                value.toWriter(writer.uint32(386).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetTileTypeExpr();
            if (value != null) {
                value.toWriter(writer.uint32(402).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetTileStateExpr();
            if (value != null) {
                value.toWriter(writer.uint32(410).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaAddTileBuffExpr();
            if (value != null) {
                value.toWriter(writer.uint32(418).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaModifyTileBuffExpr();
            if (value != null) {
                value.toWriter(writer.uint32(426).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaDeleteTileBuffExpr();
            if (value != null) {
                value.toWriter(writer.uint32(434).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomBuildingStateExpr();
            if (value != null) {
                value.toWriter(writer.uint32(442).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomCannonStateExpr();
            if (value != null) {
                value.toWriter(writer.uint32(450).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomCrystalStateExpr();
            if (value != null) {
                value.toWriter(writer.uint32(458).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomLaserTurretStateExpr();
            if (value != null) {
                value.toWriter(writer.uint32(466).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetPlayerStateSimple();
            if (value != null) {
                value.toWriter(writer.uint32(482).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaAddPlayerTalentDrawSimple();
            if (value != null) {
                value.toWriter(writer.uint32(490).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetPlayerStateExpr();
            if (value != null) {
                value.toWriter(writer.uint32(562).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaPersistentModifyPlayerAttribute();
            if (value != null) {
                value.toWriter(writer.uint32(570).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaAddPlayerTalentDrawExpr();
            if (value != null) {
                value.toWriter(writer.uint32(578).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetWeatherSimple();
            if (value != null) {
                value.toWriter(writer.uint32(642).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetForceFogCodeSimple();
            if (value != null) {
                value.toWriter(writer.uint32(650).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetWeatherExpr();
            if (value != null) {
                value.toWriter(writer.uint32(722).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetForceFogCodeExpr();
            if (value != null) {
                value.toWriter(writer.uint32(730).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetUnitMovePathVisibility();
            if (value != null) {
                value.toWriter(writer.uint32(738).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetViewpointSimple();
            if (value != null) {
                value.toWriter(writer.uint32(802).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaBigDialogueSimple();
            if (value != null) {
                value.toWriter(writer.uint32(810).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSmallDialogueSimple();
            if (value != null) {
                value.toWriter(writer.uint32(818).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaPlayBgm();
            if (value != null) {
                value.toWriter(writer.uint32(826).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaPlaySfx();
            if (value != null) {
                value.toWriter(writer.uint32(834).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaPersistentShowText();
            if (value != null) {
                value.toWriter(writer.uint32(842).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaPersistentPlayBgm();
            if (value != null) {
                value.toWriter(writer.uint32(850).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetViewpointExpr();
            if (value != null) {
                value.toWriter(writer.uint32(882).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaStopPersistentAction();
            if (value != null) {
                value.toWriter(writer.uint32(962).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetTaskObjectiveState();
            if (value != null) {
                value.toWriter(writer.uint32(1042).fork()).ldelim();
            }
        }

        {
            const value = this.getWeaSetCustomCounters();
            if (value != null) {
                value.toWriter(writer.uint32(1050).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): WarEventAction {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new WarEventAction();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setWeaCommonData($Message$CommonProto$WarEvent$WeaCommonData.decode(reader, reader.uint32()));
                    break;

                case 10:
                    msg.setWeaAddUnitOnMapSimple($Message$CommonProto$WarEvent$WeaAddUnitOnMapSimple.decode(reader, reader.uint32()));
                    break;

                case 11:
                    msg.setWeaFillUnitOnMapSimple($Message$CommonProto$WarEvent$WeaFillUnitOnMapSimple.decode(reader, reader.uint32()));
                    break;

                case 12:
                    msg.setWeaFillUnitLoadedSimple($Message$CommonProto$WarEvent$WeaFillUnitLoadedSimple.decode(reader, reader.uint32()));
                    break;

                case 13:
                    msg.setWeaDestroyUnitSimple($Message$CommonProto$WarEvent$WeaDestroyUnitSimple.decode(reader, reader.uint32()));
                    break;

                case 14:
                    msg.setWeaSetUnitTypeSimple($Message$CommonProto$WarEvent$WeaSetUnitTypeSimple.decode(reader, reader.uint32()));
                    break;

                case 15:
                    msg.setWeaSetUnitOwnershipSimple($Message$CommonProto$WarEvent$WeaSetUnitOwnershipSimple.decode(reader, reader.uint32()));
                    break;

                case 16:
                    msg.setWeaSetUnitPositionSimple($Message$CommonProto$WarEvent$WeaSetUnitPositionSimple.decode(reader, reader.uint32()));
                    break;

                case 17:
                    msg.setWeaSetUnitStateSimple($Message$CommonProto$WarEvent$WeaSetUnitStateSimple.decode(reader, reader.uint32()));
                    break;

                case 18:
                    msg.setWeaAddUnitBuffSimple($Message$CommonProto$WarEvent$WeaAddUnitBuffSimple.decode(reader, reader.uint32()));
                    break;

                case 19:
                    msg.setWeaModifyUnitBuffSimple($Message$CommonProto$WarEvent$WeaModifyUnitBuffSimple.decode(reader, reader.uint32()));
                    break;

                case 20:
                    msg.setWeaDeleteUnitBuffSimple($Message$CommonProto$WarEvent$WeaDeleteUnitBuffSimple.decode(reader, reader.uint32()));
                    break;

                case 30:
                    msg.setWeaFillUnitOnMapExpr($Message$CommonProto$WarEvent$WeaFillUnitOnMapExpr.decode(reader, reader.uint32()));
                    break;

                case 31:
                    msg.setWeaFillUnitLoadedExpr($Message$CommonProto$WarEvent$WeaFillUnitLoadedExpr.decode(reader, reader.uint32()));
                    break;

                case 32:
                    msg.setWeaDestroyUnitExpr($Message$CommonProto$WarEvent$WeaDestroyUnitExpr.decode(reader, reader.uint32()));
                    break;

                case 33:
                    msg.setWeaSetUnitTypeExpr($Message$CommonProto$WarEvent$WeaSetUnitTypeExpr.decode(reader, reader.uint32()));
                    break;

                case 34:
                    msg.setWeaSetUnitOwnershipExpr($Message$CommonProto$WarEvent$WeaSetUnitOwnershipExpr.decode(reader, reader.uint32()));
                    break;

                case 35:
                    msg.setWeaSetUnitPositionExpr($Message$CommonProto$WarEvent$WeaSetUnitPositionExpr.decode(reader, reader.uint32()));
                    break;

                case 36:
                    msg.setWeaSetUnitStateExpr($Message$CommonProto$WarEvent$WeaSetUnitStateExpr.decode(reader, reader.uint32()));
                    break;

                case 37:
                    msg.setWeaPersistentModifyUnitAttribute($Message$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute.decode(reader, reader.uint32()));
                    break;

                case 40:
                    msg.setWeaSetTileTypeSimple($Message$CommonProto$WarEvent$WeaSetTileTypeSimple.decode(reader, reader.uint32()));
                    break;

                case 41:
                    msg.setWeaSetTileStateSimple($Message$CommonProto$WarEvent$WeaSetTileStateSimple.decode(reader, reader.uint32()));
                    break;

                case 42:
                    msg.setWeaAddTileBuffSimple($Message$CommonProto$WarEvent$WeaAddTileBuffSimple.decode(reader, reader.uint32()));
                    break;

                case 43:
                    msg.setWeaModifyTileBuffSimple($Message$CommonProto$WarEvent$WeaModifyTileBuffSimple.decode(reader, reader.uint32()));
                    break;

                case 44:
                    msg.setWeaDeleteTileBuffSimple($Message$CommonProto$WarEvent$WeaDeleteTileBuffSimple.decode(reader, reader.uint32()));
                    break;

                case 45:
                    msg.setWeaSetCustomBuildingStateSimple($Message$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple.decode(reader, reader.uint32()));
                    break;

                case 46:
                    msg.setWeaSetCustomCannonStateSimple($Message$CommonProto$WarEvent$WeaSetCustomCannonStateSimple.decode(reader, reader.uint32()));
                    break;

                case 47:
                    msg.setWeaSetCustomCrystalStateSimple($Message$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple.decode(reader, reader.uint32()));
                    break;

                case 48:
                    msg.setWeaSetCustomLaserTurretStateSimple($Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple.decode(reader, reader.uint32()));
                    break;

                case 50:
                    msg.setWeaSetTileTypeExpr($Message$CommonProto$WarEvent$WeaSetTileTypeExpr.decode(reader, reader.uint32()));
                    break;

                case 51:
                    msg.setWeaSetTileStateExpr($Message$CommonProto$WarEvent$WeaSetTileStateExpr.decode(reader, reader.uint32()));
                    break;

                case 52:
                    msg.setWeaAddTileBuffExpr($Message$CommonProto$WarEvent$WeaAddTileBuffExpr.decode(reader, reader.uint32()));
                    break;

                case 53:
                    msg.setWeaModifyTileBuffExpr($Message$CommonProto$WarEvent$WeaModifyTileBuffExpr.decode(reader, reader.uint32()));
                    break;

                case 54:
                    msg.setWeaDeleteTileBuffExpr($Message$CommonProto$WarEvent$WeaDeleteTileBuffExpr.decode(reader, reader.uint32()));
                    break;

                case 55:
                    msg.setWeaSetCustomBuildingStateExpr($Message$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr.decode(reader, reader.uint32()));
                    break;

                case 56:
                    msg.setWeaSetCustomCannonStateExpr($Message$CommonProto$WarEvent$WeaSetCustomCannonStateExpr.decode(reader, reader.uint32()));
                    break;

                case 57:
                    msg.setWeaSetCustomCrystalStateExpr($Message$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr.decode(reader, reader.uint32()));
                    break;

                case 58:
                    msg.setWeaSetCustomLaserTurretStateExpr($Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr.decode(reader, reader.uint32()));
                    break;

                case 60:
                    msg.setWeaSetPlayerStateSimple($Message$CommonProto$WarEvent$WeaSetPlayerStateSimple.decode(reader, reader.uint32()));
                    break;

                case 61:
                    msg.setWeaAddPlayerTalentDrawSimple($Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple.decode(reader, reader.uint32()));
                    break;

                case 70:
                    msg.setWeaSetPlayerStateExpr($Message$CommonProto$WarEvent$WeaSetPlayerStateExpr.decode(reader, reader.uint32()));
                    break;

                case 71:
                    msg.setWeaPersistentModifyPlayerAttribute($Message$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute.decode(reader, reader.uint32()));
                    break;

                case 72:
                    msg.setWeaAddPlayerTalentDrawExpr($Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr.decode(reader, reader.uint32()));
                    break;

                case 80:
                    msg.setWeaSetWeatherSimple($Message$CommonProto$WarEvent$WeaSetWeatherSimple.decode(reader, reader.uint32()));
                    break;

                case 81:
                    msg.setWeaSetForceFogCodeSimple($Message$CommonProto$WarEvent$WeaSetForceFogCodeSimple.decode(reader, reader.uint32()));
                    break;

                case 90:
                    msg.setWeaSetWeatherExpr($Message$CommonProto$WarEvent$WeaSetWeatherExpr.decode(reader, reader.uint32()));
                    break;

                case 91:
                    msg.setWeaSetForceFogCodeExpr($Message$CommonProto$WarEvent$WeaSetForceFogCodeExpr.decode(reader, reader.uint32()));
                    break;

                case 92:
                    msg.setWeaSetUnitMovePathVisibility($Message$CommonProto$WarEvent$WeaSetUnitMovePathVisibility.decode(reader, reader.uint32()));
                    break;

                case 100:
                    msg.setWeaSetViewpointSimple($Message$CommonProto$WarEvent$WeaSetViewpointSimple.decode(reader, reader.uint32()));
                    break;

                case 101:
                    msg.setWeaBigDialogueSimple($Message$CommonProto$WarEvent$WeaBigDialogueSimple.decode(reader, reader.uint32()));
                    break;

                case 102:
                    msg.setWeaSmallDialogueSimple($Message$CommonProto$WarEvent$WeaSmallDialogueSimple.decode(reader, reader.uint32()));
                    break;

                case 103:
                    msg.setWeaPlayBgm($Message$CommonProto$WarEvent$WeaPlayBgm.decode(reader, reader.uint32()));
                    break;

                case 104:
                    msg.setWeaPlaySfx($Message$CommonProto$WarEvent$WeaPlaySfx.decode(reader, reader.uint32()));
                    break;

                case 105:
                    msg.setWeaPersistentShowText($Message$CommonProto$WarEvent$WeaPersistentShowText.decode(reader, reader.uint32()));
                    break;

                case 106:
                    msg.setWeaPersistentPlayBgm($Message$CommonProto$WarEvent$WeaPersistentPlayBgm.decode(reader, reader.uint32()));
                    break;

                case 110:
                    msg.setWeaSetViewpointExpr($Message$CommonProto$WarEvent$WeaSetViewpointExpr.decode(reader, reader.uint32()));
                    break;

                case 120:
                    msg.setWeaStopPersistentAction($Message$CommonProto$WarEvent$WeaStopPersistentAction.decode(reader, reader.uint32()));
                    break;

                case 130:
                    msg.setWeaSetTaskObjectiveState($Message$CommonProto$WarEvent$WeaSetTaskObjectiveState.decode(reader, reader.uint32()));
                    break;

                case 131:
                    msg.setWeaSetCustomCounters($Message$CommonProto$WarEvent$WeaSetCustomCounters.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): WarEventAction {
        return WarEventAction.decode(this.encode());
    }

    public override getSchemaName(): "WarEventAction" {
        return "WarEventAction";
    }

    public clearActionData(): void {
        this._WeaAddUnitOnMapSimple = null;
        this._WeaFillUnitOnMapSimple = null;
        this._WeaFillUnitLoadedSimple = null;
        this._WeaDestroyUnitSimple = null;
        this._WeaSetUnitTypeSimple = null;
        this._WeaSetUnitOwnershipSimple = null;
        this._WeaSetUnitPositionSimple = null;
        this._WeaSetUnitStateSimple = null;
        this._WeaAddUnitBuffSimple = null;
        this._WeaModifyUnitBuffSimple = null;
        this._WeaDeleteUnitBuffSimple = null;
        this._WeaFillUnitOnMapExpr = null;
        this._WeaFillUnitLoadedExpr = null;
        this._WeaDestroyUnitExpr = null;
        this._WeaSetUnitTypeExpr = null;
        this._WeaSetUnitOwnershipExpr = null;
        this._WeaSetUnitPositionExpr = null;
        this._WeaSetUnitStateExpr = null;
        this._WeaPersistentModifyUnitAttribute = null;
        this._WeaSetTileTypeSimple = null;
        this._WeaSetTileStateSimple = null;
        this._WeaAddTileBuffSimple = null;
        this._WeaModifyTileBuffSimple = null;
        this._WeaDeleteTileBuffSimple = null;
        this._WeaSetCustomBuildingStateSimple = null;
        this._WeaSetCustomCannonStateSimple = null;
        this._WeaSetCustomCrystalStateSimple = null;
        this._WeaSetCustomLaserTurretStateSimple = null;
        this._WeaSetTileTypeExpr = null;
        this._WeaSetTileStateExpr = null;
        this._WeaAddTileBuffExpr = null;
        this._WeaModifyTileBuffExpr = null;
        this._WeaDeleteTileBuffExpr = null;
        this._WeaSetCustomBuildingStateExpr = null;
        this._WeaSetCustomCannonStateExpr = null;
        this._WeaSetCustomCrystalStateExpr = null;
        this._WeaSetCustomLaserTurretStateExpr = null;
        this._WeaSetPlayerStateSimple = null;
        this._WeaAddPlayerTalentDrawSimple = null;
        this._WeaSetPlayerStateExpr = null;
        this._WeaPersistentModifyPlayerAttribute = null;
        this._WeaAddPlayerTalentDrawExpr = null;
        this._WeaSetWeatherSimple = null;
        this._WeaSetForceFogCodeSimple = null;
        this._WeaSetWeatherExpr = null;
        this._WeaSetForceFogCodeExpr = null;
        this._WeaSetUnitMovePathVisibility = null;
        this._WeaSetViewpointSimple = null;
        this._WeaBigDialogueSimple = null;
        this._WeaSmallDialogueSimple = null;
        this._WeaPlayBgm = null;
        this._WeaPlaySfx = null;
        this._WeaPersistentShowText = null;
        this._WeaPersistentPlayBgm = null;
        this._WeaSetViewpointExpr = null;
        this._WeaStopPersistentAction = null;
        this._WeaSetTaskObjectiveState = null;
        this._WeaSetCustomCounters = null;
    }

    public checkHasWeaCommonData(): boolean {
        return this._WeaCommonData != null;
    }
    public getWeaCommonData(): $Message$CommonProto$WarEvent$WeaCommonData | null | undefined {
        return this._WeaCommonData;
    }
    public setWeaCommonData(value: $Message$CommonProto$WarEvent$WeaCommonData | null | undefined): void {
        this._WeaCommonData = value;
    }
    public createIfNotExistsWeaCommonData(): $Message$CommonProto$WarEvent$WeaCommonData {
        return this._WeaCommonData ??= new $Message$CommonProto$WarEvent$WeaCommonData();
    }

    public checkHasWeaAddUnitOnMapSimple(): boolean {
        return this._WeaAddUnitOnMapSimple != null;
    }
    public getWeaAddUnitOnMapSimple(): $Message$CommonProto$WarEvent$WeaAddUnitOnMapSimple | null | undefined {
        return this._WeaAddUnitOnMapSimple;
    }
    public setWeaAddUnitOnMapSimple(value: $Message$CommonProto$WarEvent$WeaAddUnitOnMapSimple | null | undefined): void {
        this._WeaAddUnitOnMapSimple = value;
    }
    public createIfNotExistsWeaAddUnitOnMapSimple(): $Message$CommonProto$WarEvent$WeaAddUnitOnMapSimple {
        return this._WeaAddUnitOnMapSimple ??= new $Message$CommonProto$WarEvent$WeaAddUnitOnMapSimple();
    }

    public checkHasWeaFillUnitOnMapSimple(): boolean {
        return this._WeaFillUnitOnMapSimple != null;
    }
    public getWeaFillUnitOnMapSimple(): $Message$CommonProto$WarEvent$WeaFillUnitOnMapSimple | null | undefined {
        return this._WeaFillUnitOnMapSimple;
    }
    public setWeaFillUnitOnMapSimple(value: $Message$CommonProto$WarEvent$WeaFillUnitOnMapSimple | null | undefined): void {
        this._WeaFillUnitOnMapSimple = value;
    }
    public createIfNotExistsWeaFillUnitOnMapSimple(): $Message$CommonProto$WarEvent$WeaFillUnitOnMapSimple {
        return this._WeaFillUnitOnMapSimple ??= new $Message$CommonProto$WarEvent$WeaFillUnitOnMapSimple();
    }

    public checkHasWeaFillUnitLoadedSimple(): boolean {
        return this._WeaFillUnitLoadedSimple != null;
    }
    public getWeaFillUnitLoadedSimple(): $Message$CommonProto$WarEvent$WeaFillUnitLoadedSimple | null | undefined {
        return this._WeaFillUnitLoadedSimple;
    }
    public setWeaFillUnitLoadedSimple(value: $Message$CommonProto$WarEvent$WeaFillUnitLoadedSimple | null | undefined): void {
        this._WeaFillUnitLoadedSimple = value;
    }
    public createIfNotExistsWeaFillUnitLoadedSimple(): $Message$CommonProto$WarEvent$WeaFillUnitLoadedSimple {
        return this._WeaFillUnitLoadedSimple ??= new $Message$CommonProto$WarEvent$WeaFillUnitLoadedSimple();
    }

    public checkHasWeaDestroyUnitSimple(): boolean {
        return this._WeaDestroyUnitSimple != null;
    }
    public getWeaDestroyUnitSimple(): $Message$CommonProto$WarEvent$WeaDestroyUnitSimple | null | undefined {
        return this._WeaDestroyUnitSimple;
    }
    public setWeaDestroyUnitSimple(value: $Message$CommonProto$WarEvent$WeaDestroyUnitSimple | null | undefined): void {
        this._WeaDestroyUnitSimple = value;
    }
    public createIfNotExistsWeaDestroyUnitSimple(): $Message$CommonProto$WarEvent$WeaDestroyUnitSimple {
        return this._WeaDestroyUnitSimple ??= new $Message$CommonProto$WarEvent$WeaDestroyUnitSimple();
    }

    public checkHasWeaSetUnitTypeSimple(): boolean {
        return this._WeaSetUnitTypeSimple != null;
    }
    public getWeaSetUnitTypeSimple(): $Message$CommonProto$WarEvent$WeaSetUnitTypeSimple | null | undefined {
        return this._WeaSetUnitTypeSimple;
    }
    public setWeaSetUnitTypeSimple(value: $Message$CommonProto$WarEvent$WeaSetUnitTypeSimple | null | undefined): void {
        this._WeaSetUnitTypeSimple = value;
    }
    public createIfNotExistsWeaSetUnitTypeSimple(): $Message$CommonProto$WarEvent$WeaSetUnitTypeSimple {
        return this._WeaSetUnitTypeSimple ??= new $Message$CommonProto$WarEvent$WeaSetUnitTypeSimple();
    }

    public checkHasWeaSetUnitOwnershipSimple(): boolean {
        return this._WeaSetUnitOwnershipSimple != null;
    }
    public getWeaSetUnitOwnershipSimple(): $Message$CommonProto$WarEvent$WeaSetUnitOwnershipSimple | null | undefined {
        return this._WeaSetUnitOwnershipSimple;
    }
    public setWeaSetUnitOwnershipSimple(value: $Message$CommonProto$WarEvent$WeaSetUnitOwnershipSimple | null | undefined): void {
        this._WeaSetUnitOwnershipSimple = value;
    }
    public createIfNotExistsWeaSetUnitOwnershipSimple(): $Message$CommonProto$WarEvent$WeaSetUnitOwnershipSimple {
        return this._WeaSetUnitOwnershipSimple ??= new $Message$CommonProto$WarEvent$WeaSetUnitOwnershipSimple();
    }

    public checkHasWeaSetUnitPositionSimple(): boolean {
        return this._WeaSetUnitPositionSimple != null;
    }
    public getWeaSetUnitPositionSimple(): $Message$CommonProto$WarEvent$WeaSetUnitPositionSimple | null | undefined {
        return this._WeaSetUnitPositionSimple;
    }
    public setWeaSetUnitPositionSimple(value: $Message$CommonProto$WarEvent$WeaSetUnitPositionSimple | null | undefined): void {
        this._WeaSetUnitPositionSimple = value;
    }
    public createIfNotExistsWeaSetUnitPositionSimple(): $Message$CommonProto$WarEvent$WeaSetUnitPositionSimple {
        return this._WeaSetUnitPositionSimple ??= new $Message$CommonProto$WarEvent$WeaSetUnitPositionSimple();
    }

    public checkHasWeaSetUnitStateSimple(): boolean {
        return this._WeaSetUnitStateSimple != null;
    }
    public getWeaSetUnitStateSimple(): $Message$CommonProto$WarEvent$WeaSetUnitStateSimple | null | undefined {
        return this._WeaSetUnitStateSimple;
    }
    public setWeaSetUnitStateSimple(value: $Message$CommonProto$WarEvent$WeaSetUnitStateSimple | null | undefined): void {
        this._WeaSetUnitStateSimple = value;
    }
    public createIfNotExistsWeaSetUnitStateSimple(): $Message$CommonProto$WarEvent$WeaSetUnitStateSimple {
        return this._WeaSetUnitStateSimple ??= new $Message$CommonProto$WarEvent$WeaSetUnitStateSimple();
    }

    public checkHasWeaAddUnitBuffSimple(): boolean {
        return this._WeaAddUnitBuffSimple != null;
    }
    public getWeaAddUnitBuffSimple(): $Message$CommonProto$WarEvent$WeaAddUnitBuffSimple | null | undefined {
        return this._WeaAddUnitBuffSimple;
    }
    public setWeaAddUnitBuffSimple(value: $Message$CommonProto$WarEvent$WeaAddUnitBuffSimple | null | undefined): void {
        this._WeaAddUnitBuffSimple = value;
    }
    public createIfNotExistsWeaAddUnitBuffSimple(): $Message$CommonProto$WarEvent$WeaAddUnitBuffSimple {
        return this._WeaAddUnitBuffSimple ??= new $Message$CommonProto$WarEvent$WeaAddUnitBuffSimple();
    }

    public checkHasWeaModifyUnitBuffSimple(): boolean {
        return this._WeaModifyUnitBuffSimple != null;
    }
    public getWeaModifyUnitBuffSimple(): $Message$CommonProto$WarEvent$WeaModifyUnitBuffSimple | null | undefined {
        return this._WeaModifyUnitBuffSimple;
    }
    public setWeaModifyUnitBuffSimple(value: $Message$CommonProto$WarEvent$WeaModifyUnitBuffSimple | null | undefined): void {
        this._WeaModifyUnitBuffSimple = value;
    }
    public createIfNotExistsWeaModifyUnitBuffSimple(): $Message$CommonProto$WarEvent$WeaModifyUnitBuffSimple {
        return this._WeaModifyUnitBuffSimple ??= new $Message$CommonProto$WarEvent$WeaModifyUnitBuffSimple();
    }

    public checkHasWeaDeleteUnitBuffSimple(): boolean {
        return this._WeaDeleteUnitBuffSimple != null;
    }
    public getWeaDeleteUnitBuffSimple(): $Message$CommonProto$WarEvent$WeaDeleteUnitBuffSimple | null | undefined {
        return this._WeaDeleteUnitBuffSimple;
    }
    public setWeaDeleteUnitBuffSimple(value: $Message$CommonProto$WarEvent$WeaDeleteUnitBuffSimple | null | undefined): void {
        this._WeaDeleteUnitBuffSimple = value;
    }
    public createIfNotExistsWeaDeleteUnitBuffSimple(): $Message$CommonProto$WarEvent$WeaDeleteUnitBuffSimple {
        return this._WeaDeleteUnitBuffSimple ??= new $Message$CommonProto$WarEvent$WeaDeleteUnitBuffSimple();
    }

    public checkHasWeaFillUnitOnMapExpr(): boolean {
        return this._WeaFillUnitOnMapExpr != null;
    }
    public getWeaFillUnitOnMapExpr(): $Message$CommonProto$WarEvent$WeaFillUnitOnMapExpr | null | undefined {
        return this._WeaFillUnitOnMapExpr;
    }
    public setWeaFillUnitOnMapExpr(value: $Message$CommonProto$WarEvent$WeaFillUnitOnMapExpr | null | undefined): void {
        this._WeaFillUnitOnMapExpr = value;
    }
    public createIfNotExistsWeaFillUnitOnMapExpr(): $Message$CommonProto$WarEvent$WeaFillUnitOnMapExpr {
        return this._WeaFillUnitOnMapExpr ??= new $Message$CommonProto$WarEvent$WeaFillUnitOnMapExpr();
    }

    public checkHasWeaFillUnitLoadedExpr(): boolean {
        return this._WeaFillUnitLoadedExpr != null;
    }
    public getWeaFillUnitLoadedExpr(): $Message$CommonProto$WarEvent$WeaFillUnitLoadedExpr | null | undefined {
        return this._WeaFillUnitLoadedExpr;
    }
    public setWeaFillUnitLoadedExpr(value: $Message$CommonProto$WarEvent$WeaFillUnitLoadedExpr | null | undefined): void {
        this._WeaFillUnitLoadedExpr = value;
    }
    public createIfNotExistsWeaFillUnitLoadedExpr(): $Message$CommonProto$WarEvent$WeaFillUnitLoadedExpr {
        return this._WeaFillUnitLoadedExpr ??= new $Message$CommonProto$WarEvent$WeaFillUnitLoadedExpr();
    }

    public checkHasWeaDestroyUnitExpr(): boolean {
        return this._WeaDestroyUnitExpr != null;
    }
    public getWeaDestroyUnitExpr(): $Message$CommonProto$WarEvent$WeaDestroyUnitExpr | null | undefined {
        return this._WeaDestroyUnitExpr;
    }
    public setWeaDestroyUnitExpr(value: $Message$CommonProto$WarEvent$WeaDestroyUnitExpr | null | undefined): void {
        this._WeaDestroyUnitExpr = value;
    }
    public createIfNotExistsWeaDestroyUnitExpr(): $Message$CommonProto$WarEvent$WeaDestroyUnitExpr {
        return this._WeaDestroyUnitExpr ??= new $Message$CommonProto$WarEvent$WeaDestroyUnitExpr();
    }

    public checkHasWeaSetUnitTypeExpr(): boolean {
        return this._WeaSetUnitTypeExpr != null;
    }
    public getWeaSetUnitTypeExpr(): $Message$CommonProto$WarEvent$WeaSetUnitTypeExpr | null | undefined {
        return this._WeaSetUnitTypeExpr;
    }
    public setWeaSetUnitTypeExpr(value: $Message$CommonProto$WarEvent$WeaSetUnitTypeExpr | null | undefined): void {
        this._WeaSetUnitTypeExpr = value;
    }
    public createIfNotExistsWeaSetUnitTypeExpr(): $Message$CommonProto$WarEvent$WeaSetUnitTypeExpr {
        return this._WeaSetUnitTypeExpr ??= new $Message$CommonProto$WarEvent$WeaSetUnitTypeExpr();
    }

    public checkHasWeaSetUnitOwnershipExpr(): boolean {
        return this._WeaSetUnitOwnershipExpr != null;
    }
    public getWeaSetUnitOwnershipExpr(): $Message$CommonProto$WarEvent$WeaSetUnitOwnershipExpr | null | undefined {
        return this._WeaSetUnitOwnershipExpr;
    }
    public setWeaSetUnitOwnershipExpr(value: $Message$CommonProto$WarEvent$WeaSetUnitOwnershipExpr | null | undefined): void {
        this._WeaSetUnitOwnershipExpr = value;
    }
    public createIfNotExistsWeaSetUnitOwnershipExpr(): $Message$CommonProto$WarEvent$WeaSetUnitOwnershipExpr {
        return this._WeaSetUnitOwnershipExpr ??= new $Message$CommonProto$WarEvent$WeaSetUnitOwnershipExpr();
    }

    public checkHasWeaSetUnitPositionExpr(): boolean {
        return this._WeaSetUnitPositionExpr != null;
    }
    public getWeaSetUnitPositionExpr(): $Message$CommonProto$WarEvent$WeaSetUnitPositionExpr | null | undefined {
        return this._WeaSetUnitPositionExpr;
    }
    public setWeaSetUnitPositionExpr(value: $Message$CommonProto$WarEvent$WeaSetUnitPositionExpr | null | undefined): void {
        this._WeaSetUnitPositionExpr = value;
    }
    public createIfNotExistsWeaSetUnitPositionExpr(): $Message$CommonProto$WarEvent$WeaSetUnitPositionExpr {
        return this._WeaSetUnitPositionExpr ??= new $Message$CommonProto$WarEvent$WeaSetUnitPositionExpr();
    }

    public checkHasWeaSetUnitStateExpr(): boolean {
        return this._WeaSetUnitStateExpr != null;
    }
    public getWeaSetUnitStateExpr(): $Message$CommonProto$WarEvent$WeaSetUnitStateExpr | null | undefined {
        return this._WeaSetUnitStateExpr;
    }
    public setWeaSetUnitStateExpr(value: $Message$CommonProto$WarEvent$WeaSetUnitStateExpr | null | undefined): void {
        this._WeaSetUnitStateExpr = value;
    }
    public createIfNotExistsWeaSetUnitStateExpr(): $Message$CommonProto$WarEvent$WeaSetUnitStateExpr {
        return this._WeaSetUnitStateExpr ??= new $Message$CommonProto$WarEvent$WeaSetUnitStateExpr();
    }

    public checkHasWeaPersistentModifyUnitAttribute(): boolean {
        return this._WeaPersistentModifyUnitAttribute != null;
    }
    public getWeaPersistentModifyUnitAttribute(): $Message$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute | null | undefined {
        return this._WeaPersistentModifyUnitAttribute;
    }
    public setWeaPersistentModifyUnitAttribute(value: $Message$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute | null | undefined): void {
        this._WeaPersistentModifyUnitAttribute = value;
    }
    public createIfNotExistsWeaPersistentModifyUnitAttribute(): $Message$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute {
        return this._WeaPersistentModifyUnitAttribute ??= new $Message$CommonProto$WarEvent$WeaPersistentModifyUnitAttribute();
    }

    public checkHasWeaSetTileTypeSimple(): boolean {
        return this._WeaSetTileTypeSimple != null;
    }
    public getWeaSetTileTypeSimple(): $Message$CommonProto$WarEvent$WeaSetTileTypeSimple | null | undefined {
        return this._WeaSetTileTypeSimple;
    }
    public setWeaSetTileTypeSimple(value: $Message$CommonProto$WarEvent$WeaSetTileTypeSimple | null | undefined): void {
        this._WeaSetTileTypeSimple = value;
    }
    public createIfNotExistsWeaSetTileTypeSimple(): $Message$CommonProto$WarEvent$WeaSetTileTypeSimple {
        return this._WeaSetTileTypeSimple ??= new $Message$CommonProto$WarEvent$WeaSetTileTypeSimple();
    }

    public checkHasWeaSetTileStateSimple(): boolean {
        return this._WeaSetTileStateSimple != null;
    }
    public getWeaSetTileStateSimple(): $Message$CommonProto$WarEvent$WeaSetTileStateSimple | null | undefined {
        return this._WeaSetTileStateSimple;
    }
    public setWeaSetTileStateSimple(value: $Message$CommonProto$WarEvent$WeaSetTileStateSimple | null | undefined): void {
        this._WeaSetTileStateSimple = value;
    }
    public createIfNotExistsWeaSetTileStateSimple(): $Message$CommonProto$WarEvent$WeaSetTileStateSimple {
        return this._WeaSetTileStateSimple ??= new $Message$CommonProto$WarEvent$WeaSetTileStateSimple();
    }

    public checkHasWeaAddTileBuffSimple(): boolean {
        return this._WeaAddTileBuffSimple != null;
    }
    public getWeaAddTileBuffSimple(): $Message$CommonProto$WarEvent$WeaAddTileBuffSimple | null | undefined {
        return this._WeaAddTileBuffSimple;
    }
    public setWeaAddTileBuffSimple(value: $Message$CommonProto$WarEvent$WeaAddTileBuffSimple | null | undefined): void {
        this._WeaAddTileBuffSimple = value;
    }
    public createIfNotExistsWeaAddTileBuffSimple(): $Message$CommonProto$WarEvent$WeaAddTileBuffSimple {
        return this._WeaAddTileBuffSimple ??= new $Message$CommonProto$WarEvent$WeaAddTileBuffSimple();
    }

    public checkHasWeaModifyTileBuffSimple(): boolean {
        return this._WeaModifyTileBuffSimple != null;
    }
    public getWeaModifyTileBuffSimple(): $Message$CommonProto$WarEvent$WeaModifyTileBuffSimple | null | undefined {
        return this._WeaModifyTileBuffSimple;
    }
    public setWeaModifyTileBuffSimple(value: $Message$CommonProto$WarEvent$WeaModifyTileBuffSimple | null | undefined): void {
        this._WeaModifyTileBuffSimple = value;
    }
    public createIfNotExistsWeaModifyTileBuffSimple(): $Message$CommonProto$WarEvent$WeaModifyTileBuffSimple {
        return this._WeaModifyTileBuffSimple ??= new $Message$CommonProto$WarEvent$WeaModifyTileBuffSimple();
    }

    public checkHasWeaDeleteTileBuffSimple(): boolean {
        return this._WeaDeleteTileBuffSimple != null;
    }
    public getWeaDeleteTileBuffSimple(): $Message$CommonProto$WarEvent$WeaDeleteTileBuffSimple | null | undefined {
        return this._WeaDeleteTileBuffSimple;
    }
    public setWeaDeleteTileBuffSimple(value: $Message$CommonProto$WarEvent$WeaDeleteTileBuffSimple | null | undefined): void {
        this._WeaDeleteTileBuffSimple = value;
    }
    public createIfNotExistsWeaDeleteTileBuffSimple(): $Message$CommonProto$WarEvent$WeaDeleteTileBuffSimple {
        return this._WeaDeleteTileBuffSimple ??= new $Message$CommonProto$WarEvent$WeaDeleteTileBuffSimple();
    }

    public checkHasWeaSetCustomBuildingStateSimple(): boolean {
        return this._WeaSetCustomBuildingStateSimple != null;
    }
    public getWeaSetCustomBuildingStateSimple(): $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple | null | undefined {
        return this._WeaSetCustomBuildingStateSimple;
    }
    public setWeaSetCustomBuildingStateSimple(value: $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple | null | undefined): void {
        this._WeaSetCustomBuildingStateSimple = value;
    }
    public createIfNotExistsWeaSetCustomBuildingStateSimple(): $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple {
        return this._WeaSetCustomBuildingStateSimple ??= new $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateSimple();
    }

    public checkHasWeaSetCustomCannonStateSimple(): boolean {
        return this._WeaSetCustomCannonStateSimple != null;
    }
    public getWeaSetCustomCannonStateSimple(): $Message$CommonProto$WarEvent$WeaSetCustomCannonStateSimple | null | undefined {
        return this._WeaSetCustomCannonStateSimple;
    }
    public setWeaSetCustomCannonStateSimple(value: $Message$CommonProto$WarEvent$WeaSetCustomCannonStateSimple | null | undefined): void {
        this._WeaSetCustomCannonStateSimple = value;
    }
    public createIfNotExistsWeaSetCustomCannonStateSimple(): $Message$CommonProto$WarEvent$WeaSetCustomCannonStateSimple {
        return this._WeaSetCustomCannonStateSimple ??= new $Message$CommonProto$WarEvent$WeaSetCustomCannonStateSimple();
    }

    public checkHasWeaSetCustomCrystalStateSimple(): boolean {
        return this._WeaSetCustomCrystalStateSimple != null;
    }
    public getWeaSetCustomCrystalStateSimple(): $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple | null | undefined {
        return this._WeaSetCustomCrystalStateSimple;
    }
    public setWeaSetCustomCrystalStateSimple(value: $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple | null | undefined): void {
        this._WeaSetCustomCrystalStateSimple = value;
    }
    public createIfNotExistsWeaSetCustomCrystalStateSimple(): $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple {
        return this._WeaSetCustomCrystalStateSimple ??= new $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateSimple();
    }

    public checkHasWeaSetCustomLaserTurretStateSimple(): boolean {
        return this._WeaSetCustomLaserTurretStateSimple != null;
    }
    public getWeaSetCustomLaserTurretStateSimple(): $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple | null | undefined {
        return this._WeaSetCustomLaserTurretStateSimple;
    }
    public setWeaSetCustomLaserTurretStateSimple(value: $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple | null | undefined): void {
        this._WeaSetCustomLaserTurretStateSimple = value;
    }
    public createIfNotExistsWeaSetCustomLaserTurretStateSimple(): $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple {
        return this._WeaSetCustomLaserTurretStateSimple ??= new $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateSimple();
    }

    public checkHasWeaSetTileTypeExpr(): boolean {
        return this._WeaSetTileTypeExpr != null;
    }
    public getWeaSetTileTypeExpr(): $Message$CommonProto$WarEvent$WeaSetTileTypeExpr | null | undefined {
        return this._WeaSetTileTypeExpr;
    }
    public setWeaSetTileTypeExpr(value: $Message$CommonProto$WarEvent$WeaSetTileTypeExpr | null | undefined): void {
        this._WeaSetTileTypeExpr = value;
    }
    public createIfNotExistsWeaSetTileTypeExpr(): $Message$CommonProto$WarEvent$WeaSetTileTypeExpr {
        return this._WeaSetTileTypeExpr ??= new $Message$CommonProto$WarEvent$WeaSetTileTypeExpr();
    }

    public checkHasWeaSetTileStateExpr(): boolean {
        return this._WeaSetTileStateExpr != null;
    }
    public getWeaSetTileStateExpr(): $Message$CommonProto$WarEvent$WeaSetTileStateExpr | null | undefined {
        return this._WeaSetTileStateExpr;
    }
    public setWeaSetTileStateExpr(value: $Message$CommonProto$WarEvent$WeaSetTileStateExpr | null | undefined): void {
        this._WeaSetTileStateExpr = value;
    }
    public createIfNotExistsWeaSetTileStateExpr(): $Message$CommonProto$WarEvent$WeaSetTileStateExpr {
        return this._WeaSetTileStateExpr ??= new $Message$CommonProto$WarEvent$WeaSetTileStateExpr();
    }

    public checkHasWeaAddTileBuffExpr(): boolean {
        return this._WeaAddTileBuffExpr != null;
    }
    public getWeaAddTileBuffExpr(): $Message$CommonProto$WarEvent$WeaAddTileBuffExpr | null | undefined {
        return this._WeaAddTileBuffExpr;
    }
    public setWeaAddTileBuffExpr(value: $Message$CommonProto$WarEvent$WeaAddTileBuffExpr | null | undefined): void {
        this._WeaAddTileBuffExpr = value;
    }
    public createIfNotExistsWeaAddTileBuffExpr(): $Message$CommonProto$WarEvent$WeaAddTileBuffExpr {
        return this._WeaAddTileBuffExpr ??= new $Message$CommonProto$WarEvent$WeaAddTileBuffExpr();
    }

    public checkHasWeaModifyTileBuffExpr(): boolean {
        return this._WeaModifyTileBuffExpr != null;
    }
    public getWeaModifyTileBuffExpr(): $Message$CommonProto$WarEvent$WeaModifyTileBuffExpr | null | undefined {
        return this._WeaModifyTileBuffExpr;
    }
    public setWeaModifyTileBuffExpr(value: $Message$CommonProto$WarEvent$WeaModifyTileBuffExpr | null | undefined): void {
        this._WeaModifyTileBuffExpr = value;
    }
    public createIfNotExistsWeaModifyTileBuffExpr(): $Message$CommonProto$WarEvent$WeaModifyTileBuffExpr {
        return this._WeaModifyTileBuffExpr ??= new $Message$CommonProto$WarEvent$WeaModifyTileBuffExpr();
    }

    public checkHasWeaDeleteTileBuffExpr(): boolean {
        return this._WeaDeleteTileBuffExpr != null;
    }
    public getWeaDeleteTileBuffExpr(): $Message$CommonProto$WarEvent$WeaDeleteTileBuffExpr | null | undefined {
        return this._WeaDeleteTileBuffExpr;
    }
    public setWeaDeleteTileBuffExpr(value: $Message$CommonProto$WarEvent$WeaDeleteTileBuffExpr | null | undefined): void {
        this._WeaDeleteTileBuffExpr = value;
    }
    public createIfNotExistsWeaDeleteTileBuffExpr(): $Message$CommonProto$WarEvent$WeaDeleteTileBuffExpr {
        return this._WeaDeleteTileBuffExpr ??= new $Message$CommonProto$WarEvent$WeaDeleteTileBuffExpr();
    }

    public checkHasWeaSetCustomBuildingStateExpr(): boolean {
        return this._WeaSetCustomBuildingStateExpr != null;
    }
    public getWeaSetCustomBuildingStateExpr(): $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr | null | undefined {
        return this._WeaSetCustomBuildingStateExpr;
    }
    public setWeaSetCustomBuildingStateExpr(value: $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr | null | undefined): void {
        this._WeaSetCustomBuildingStateExpr = value;
    }
    public createIfNotExistsWeaSetCustomBuildingStateExpr(): $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr {
        return this._WeaSetCustomBuildingStateExpr ??= new $Message$CommonProto$WarEvent$WeaSetCustomBuildingStateExpr();
    }

    public checkHasWeaSetCustomCannonStateExpr(): boolean {
        return this._WeaSetCustomCannonStateExpr != null;
    }
    public getWeaSetCustomCannonStateExpr(): $Message$CommonProto$WarEvent$WeaSetCustomCannonStateExpr | null | undefined {
        return this._WeaSetCustomCannonStateExpr;
    }
    public setWeaSetCustomCannonStateExpr(value: $Message$CommonProto$WarEvent$WeaSetCustomCannonStateExpr | null | undefined): void {
        this._WeaSetCustomCannonStateExpr = value;
    }
    public createIfNotExistsWeaSetCustomCannonStateExpr(): $Message$CommonProto$WarEvent$WeaSetCustomCannonStateExpr {
        return this._WeaSetCustomCannonStateExpr ??= new $Message$CommonProto$WarEvent$WeaSetCustomCannonStateExpr();
    }

    public checkHasWeaSetCustomCrystalStateExpr(): boolean {
        return this._WeaSetCustomCrystalStateExpr != null;
    }
    public getWeaSetCustomCrystalStateExpr(): $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr | null | undefined {
        return this._WeaSetCustomCrystalStateExpr;
    }
    public setWeaSetCustomCrystalStateExpr(value: $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr | null | undefined): void {
        this._WeaSetCustomCrystalStateExpr = value;
    }
    public createIfNotExistsWeaSetCustomCrystalStateExpr(): $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr {
        return this._WeaSetCustomCrystalStateExpr ??= new $Message$CommonProto$WarEvent$WeaSetCustomCrystalStateExpr();
    }

    public checkHasWeaSetCustomLaserTurretStateExpr(): boolean {
        return this._WeaSetCustomLaserTurretStateExpr != null;
    }
    public getWeaSetCustomLaserTurretStateExpr(): $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr | null | undefined {
        return this._WeaSetCustomLaserTurretStateExpr;
    }
    public setWeaSetCustomLaserTurretStateExpr(value: $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr | null | undefined): void {
        this._WeaSetCustomLaserTurretStateExpr = value;
    }
    public createIfNotExistsWeaSetCustomLaserTurretStateExpr(): $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr {
        return this._WeaSetCustomLaserTurretStateExpr ??= new $Message$CommonProto$WarEvent$WeaSetCustomLaserTurretStateExpr();
    }

    public checkHasWeaSetPlayerStateSimple(): boolean {
        return this._WeaSetPlayerStateSimple != null;
    }
    public getWeaSetPlayerStateSimple(): $Message$CommonProto$WarEvent$WeaSetPlayerStateSimple | null | undefined {
        return this._WeaSetPlayerStateSimple;
    }
    public setWeaSetPlayerStateSimple(value: $Message$CommonProto$WarEvent$WeaSetPlayerStateSimple | null | undefined): void {
        this._WeaSetPlayerStateSimple = value;
    }
    public createIfNotExistsWeaSetPlayerStateSimple(): $Message$CommonProto$WarEvent$WeaSetPlayerStateSimple {
        return this._WeaSetPlayerStateSimple ??= new $Message$CommonProto$WarEvent$WeaSetPlayerStateSimple();
    }

    public checkHasWeaAddPlayerTalentDrawSimple(): boolean {
        return this._WeaAddPlayerTalentDrawSimple != null;
    }
    public getWeaAddPlayerTalentDrawSimple(): $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple | null | undefined {
        return this._WeaAddPlayerTalentDrawSimple;
    }
    public setWeaAddPlayerTalentDrawSimple(value: $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple | null | undefined): void {
        this._WeaAddPlayerTalentDrawSimple = value;
    }
    public createIfNotExistsWeaAddPlayerTalentDrawSimple(): $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple {
        return this._WeaAddPlayerTalentDrawSimple ??= new $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawSimple();
    }

    public checkHasWeaSetPlayerStateExpr(): boolean {
        return this._WeaSetPlayerStateExpr != null;
    }
    public getWeaSetPlayerStateExpr(): $Message$CommonProto$WarEvent$WeaSetPlayerStateExpr | null | undefined {
        return this._WeaSetPlayerStateExpr;
    }
    public setWeaSetPlayerStateExpr(value: $Message$CommonProto$WarEvent$WeaSetPlayerStateExpr | null | undefined): void {
        this._WeaSetPlayerStateExpr = value;
    }
    public createIfNotExistsWeaSetPlayerStateExpr(): $Message$CommonProto$WarEvent$WeaSetPlayerStateExpr {
        return this._WeaSetPlayerStateExpr ??= new $Message$CommonProto$WarEvent$WeaSetPlayerStateExpr();
    }

    public checkHasWeaPersistentModifyPlayerAttribute(): boolean {
        return this._WeaPersistentModifyPlayerAttribute != null;
    }
    public getWeaPersistentModifyPlayerAttribute(): $Message$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute | null | undefined {
        return this._WeaPersistentModifyPlayerAttribute;
    }
    public setWeaPersistentModifyPlayerAttribute(value: $Message$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute | null | undefined): void {
        this._WeaPersistentModifyPlayerAttribute = value;
    }
    public createIfNotExistsWeaPersistentModifyPlayerAttribute(): $Message$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute {
        return this._WeaPersistentModifyPlayerAttribute ??= new $Message$CommonProto$WarEvent$WeaPersistentModifyPlayerAttribute();
    }

    public checkHasWeaAddPlayerTalentDrawExpr(): boolean {
        return this._WeaAddPlayerTalentDrawExpr != null;
    }
    public getWeaAddPlayerTalentDrawExpr(): $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr | null | undefined {
        return this._WeaAddPlayerTalentDrawExpr;
    }
    public setWeaAddPlayerTalentDrawExpr(value: $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr | null | undefined): void {
        this._WeaAddPlayerTalentDrawExpr = value;
    }
    public createIfNotExistsWeaAddPlayerTalentDrawExpr(): $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr {
        return this._WeaAddPlayerTalentDrawExpr ??= new $Message$CommonProto$WarEvent$WeaAddPlayerTalentDrawExpr();
    }

    public checkHasWeaSetWeatherSimple(): boolean {
        return this._WeaSetWeatherSimple != null;
    }
    public getWeaSetWeatherSimple(): $Message$CommonProto$WarEvent$WeaSetWeatherSimple | null | undefined {
        return this._WeaSetWeatherSimple;
    }
    public setWeaSetWeatherSimple(value: $Message$CommonProto$WarEvent$WeaSetWeatherSimple | null | undefined): void {
        this._WeaSetWeatherSimple = value;
    }
    public createIfNotExistsWeaSetWeatherSimple(): $Message$CommonProto$WarEvent$WeaSetWeatherSimple {
        return this._WeaSetWeatherSimple ??= new $Message$CommonProto$WarEvent$WeaSetWeatherSimple();
    }

    public checkHasWeaSetForceFogCodeSimple(): boolean {
        return this._WeaSetForceFogCodeSimple != null;
    }
    public getWeaSetForceFogCodeSimple(): $Message$CommonProto$WarEvent$WeaSetForceFogCodeSimple | null | undefined {
        return this._WeaSetForceFogCodeSimple;
    }
    public setWeaSetForceFogCodeSimple(value: $Message$CommonProto$WarEvent$WeaSetForceFogCodeSimple | null | undefined): void {
        this._WeaSetForceFogCodeSimple = value;
    }
    public createIfNotExistsWeaSetForceFogCodeSimple(): $Message$CommonProto$WarEvent$WeaSetForceFogCodeSimple {
        return this._WeaSetForceFogCodeSimple ??= new $Message$CommonProto$WarEvent$WeaSetForceFogCodeSimple();
    }

    public checkHasWeaSetWeatherExpr(): boolean {
        return this._WeaSetWeatherExpr != null;
    }
    public getWeaSetWeatherExpr(): $Message$CommonProto$WarEvent$WeaSetWeatherExpr | null | undefined {
        return this._WeaSetWeatherExpr;
    }
    public setWeaSetWeatherExpr(value: $Message$CommonProto$WarEvent$WeaSetWeatherExpr | null | undefined): void {
        this._WeaSetWeatherExpr = value;
    }
    public createIfNotExistsWeaSetWeatherExpr(): $Message$CommonProto$WarEvent$WeaSetWeatherExpr {
        return this._WeaSetWeatherExpr ??= new $Message$CommonProto$WarEvent$WeaSetWeatherExpr();
    }

    public checkHasWeaSetForceFogCodeExpr(): boolean {
        return this._WeaSetForceFogCodeExpr != null;
    }
    public getWeaSetForceFogCodeExpr(): $Message$CommonProto$WarEvent$WeaSetForceFogCodeExpr | null | undefined {
        return this._WeaSetForceFogCodeExpr;
    }
    public setWeaSetForceFogCodeExpr(value: $Message$CommonProto$WarEvent$WeaSetForceFogCodeExpr | null | undefined): void {
        this._WeaSetForceFogCodeExpr = value;
    }
    public createIfNotExistsWeaSetForceFogCodeExpr(): $Message$CommonProto$WarEvent$WeaSetForceFogCodeExpr {
        return this._WeaSetForceFogCodeExpr ??= new $Message$CommonProto$WarEvent$WeaSetForceFogCodeExpr();
    }

    public checkHasWeaSetUnitMovePathVisibility(): boolean {
        return this._WeaSetUnitMovePathVisibility != null;
    }
    public getWeaSetUnitMovePathVisibility(): $Message$CommonProto$WarEvent$WeaSetUnitMovePathVisibility | null | undefined {
        return this._WeaSetUnitMovePathVisibility;
    }
    public setWeaSetUnitMovePathVisibility(value: $Message$CommonProto$WarEvent$WeaSetUnitMovePathVisibility | null | undefined): void {
        this._WeaSetUnitMovePathVisibility = value;
    }
    public createIfNotExistsWeaSetUnitMovePathVisibility(): $Message$CommonProto$WarEvent$WeaSetUnitMovePathVisibility {
        return this._WeaSetUnitMovePathVisibility ??= new $Message$CommonProto$WarEvent$WeaSetUnitMovePathVisibility();
    }

    public checkHasWeaSetViewpointSimple(): boolean {
        return this._WeaSetViewpointSimple != null;
    }
    public getWeaSetViewpointSimple(): $Message$CommonProto$WarEvent$WeaSetViewpointSimple | null | undefined {
        return this._WeaSetViewpointSimple;
    }
    public setWeaSetViewpointSimple(value: $Message$CommonProto$WarEvent$WeaSetViewpointSimple | null | undefined): void {
        this._WeaSetViewpointSimple = value;
    }
    public createIfNotExistsWeaSetViewpointSimple(): $Message$CommonProto$WarEvent$WeaSetViewpointSimple {
        return this._WeaSetViewpointSimple ??= new $Message$CommonProto$WarEvent$WeaSetViewpointSimple();
    }

    public checkHasWeaBigDialogueSimple(): boolean {
        return this._WeaBigDialogueSimple != null;
    }
    public getWeaBigDialogueSimple(): $Message$CommonProto$WarEvent$WeaBigDialogueSimple | null | undefined {
        return this._WeaBigDialogueSimple;
    }
    public setWeaBigDialogueSimple(value: $Message$CommonProto$WarEvent$WeaBigDialogueSimple | null | undefined): void {
        this._WeaBigDialogueSimple = value;
    }
    public createIfNotExistsWeaBigDialogueSimple(): $Message$CommonProto$WarEvent$WeaBigDialogueSimple {
        return this._WeaBigDialogueSimple ??= new $Message$CommonProto$WarEvent$WeaBigDialogueSimple();
    }

    public checkHasWeaSmallDialogueSimple(): boolean {
        return this._WeaSmallDialogueSimple != null;
    }
    public getWeaSmallDialogueSimple(): $Message$CommonProto$WarEvent$WeaSmallDialogueSimple | null | undefined {
        return this._WeaSmallDialogueSimple;
    }
    public setWeaSmallDialogueSimple(value: $Message$CommonProto$WarEvent$WeaSmallDialogueSimple | null | undefined): void {
        this._WeaSmallDialogueSimple = value;
    }
    public createIfNotExistsWeaSmallDialogueSimple(): $Message$CommonProto$WarEvent$WeaSmallDialogueSimple {
        return this._WeaSmallDialogueSimple ??= new $Message$CommonProto$WarEvent$WeaSmallDialogueSimple();
    }

    public checkHasWeaPlayBgm(): boolean {
        return this._WeaPlayBgm != null;
    }
    public getWeaPlayBgm(): $Message$CommonProto$WarEvent$WeaPlayBgm | null | undefined {
        return this._WeaPlayBgm;
    }
    public setWeaPlayBgm(value: $Message$CommonProto$WarEvent$WeaPlayBgm | null | undefined): void {
        this._WeaPlayBgm = value;
    }
    public createIfNotExistsWeaPlayBgm(): $Message$CommonProto$WarEvent$WeaPlayBgm {
        return this._WeaPlayBgm ??= new $Message$CommonProto$WarEvent$WeaPlayBgm();
    }

    public checkHasWeaPlaySfx(): boolean {
        return this._WeaPlaySfx != null;
    }
    public getWeaPlaySfx(): $Message$CommonProto$WarEvent$WeaPlaySfx | null | undefined {
        return this._WeaPlaySfx;
    }
    public setWeaPlaySfx(value: $Message$CommonProto$WarEvent$WeaPlaySfx | null | undefined): void {
        this._WeaPlaySfx = value;
    }
    public createIfNotExistsWeaPlaySfx(): $Message$CommonProto$WarEvent$WeaPlaySfx {
        return this._WeaPlaySfx ??= new $Message$CommonProto$WarEvent$WeaPlaySfx();
    }

    public checkHasWeaPersistentShowText(): boolean {
        return this._WeaPersistentShowText != null;
    }
    public getWeaPersistentShowText(): $Message$CommonProto$WarEvent$WeaPersistentShowText | null | undefined {
        return this._WeaPersistentShowText;
    }
    public setWeaPersistentShowText(value: $Message$CommonProto$WarEvent$WeaPersistentShowText | null | undefined): void {
        this._WeaPersistentShowText = value;
    }
    public createIfNotExistsWeaPersistentShowText(): $Message$CommonProto$WarEvent$WeaPersistentShowText {
        return this._WeaPersistentShowText ??= new $Message$CommonProto$WarEvent$WeaPersistentShowText();
    }

    public checkHasWeaPersistentPlayBgm(): boolean {
        return this._WeaPersistentPlayBgm != null;
    }
    public getWeaPersistentPlayBgm(): $Message$CommonProto$WarEvent$WeaPersistentPlayBgm | null | undefined {
        return this._WeaPersistentPlayBgm;
    }
    public setWeaPersistentPlayBgm(value: $Message$CommonProto$WarEvent$WeaPersistentPlayBgm | null | undefined): void {
        this._WeaPersistentPlayBgm = value;
    }
    public createIfNotExistsWeaPersistentPlayBgm(): $Message$CommonProto$WarEvent$WeaPersistentPlayBgm {
        return this._WeaPersistentPlayBgm ??= new $Message$CommonProto$WarEvent$WeaPersistentPlayBgm();
    }

    public checkHasWeaSetViewpointExpr(): boolean {
        return this._WeaSetViewpointExpr != null;
    }
    public getWeaSetViewpointExpr(): $Message$CommonProto$WarEvent$WeaSetViewpointExpr | null | undefined {
        return this._WeaSetViewpointExpr;
    }
    public setWeaSetViewpointExpr(value: $Message$CommonProto$WarEvent$WeaSetViewpointExpr | null | undefined): void {
        this._WeaSetViewpointExpr = value;
    }
    public createIfNotExistsWeaSetViewpointExpr(): $Message$CommonProto$WarEvent$WeaSetViewpointExpr {
        return this._WeaSetViewpointExpr ??= new $Message$CommonProto$WarEvent$WeaSetViewpointExpr();
    }

    public checkHasWeaStopPersistentAction(): boolean {
        return this._WeaStopPersistentAction != null;
    }
    public getWeaStopPersistentAction(): $Message$CommonProto$WarEvent$WeaStopPersistentAction | null | undefined {
        return this._WeaStopPersistentAction;
    }
    public setWeaStopPersistentAction(value: $Message$CommonProto$WarEvent$WeaStopPersistentAction | null | undefined): void {
        this._WeaStopPersistentAction = value;
    }
    public createIfNotExistsWeaStopPersistentAction(): $Message$CommonProto$WarEvent$WeaStopPersistentAction {
        return this._WeaStopPersistentAction ??= new $Message$CommonProto$WarEvent$WeaStopPersistentAction();
    }

    public checkHasWeaSetTaskObjectiveState(): boolean {
        return this._WeaSetTaskObjectiveState != null;
    }
    public getWeaSetTaskObjectiveState(): $Message$CommonProto$WarEvent$WeaSetTaskObjectiveState | null | undefined {
        return this._WeaSetTaskObjectiveState;
    }
    public setWeaSetTaskObjectiveState(value: $Message$CommonProto$WarEvent$WeaSetTaskObjectiveState | null | undefined): void {
        this._WeaSetTaskObjectiveState = value;
    }
    public createIfNotExistsWeaSetTaskObjectiveState(): $Message$CommonProto$WarEvent$WeaSetTaskObjectiveState {
        return this._WeaSetTaskObjectiveState ??= new $Message$CommonProto$WarEvent$WeaSetTaskObjectiveState();
    }

    public checkHasWeaSetCustomCounters(): boolean {
        return this._WeaSetCustomCounters != null;
    }
    public getWeaSetCustomCounters(): $Message$CommonProto$WarEvent$WeaSetCustomCounters | null | undefined {
        return this._WeaSetCustomCounters;
    }
    public setWeaSetCustomCounters(value: $Message$CommonProto$WarEvent$WeaSetCustomCounters | null | undefined): void {
        this._WeaSetCustomCounters = value;
    }
    public createIfNotExistsWeaSetCustomCounters(): $Message$CommonProto$WarEvent$WeaSetCustomCounters {
        return this._WeaSetCustomCounters ??= new $Message$CommonProto$WarEvent$WeaSetCustomCounters();
    }
}
