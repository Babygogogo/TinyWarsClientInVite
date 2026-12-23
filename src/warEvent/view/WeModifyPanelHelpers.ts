import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Utils_ClientErrorCode,
    type MapEditor_Models_MeWar,
} from "../../internalLegacy.ts";
import type { WarEventAction } from "../../proto/schema/CommonProto/WarEvent/WarEventAction.ts";
import type { WarEventCondition } from "../../proto/schema/CommonProto/WarEvent/WarEventCondition.ts";
import type { WarEventFullData } from "../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts";

export function openActionModifyPanel(war: MapEditor_Models_MeWar.MeWar, fullData: WarEventFullData, action: WarEventAction): void {
    // todo: handle more action types.
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaAddUnitOnMapSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetViewpointExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetViewpointSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaBigDialogueSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSmallDialogueSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaPlayBgmPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaPlaySfxPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetWeatherExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetWeatherSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaFillUnitOnMapExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaFillUnitOnMapSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaFillUnitLoadedSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaFillUnitLoadedExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaDestroyUnitSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaDestroyUnitExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitTypeSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitTypeExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaAddUnitBuffSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaModifyUnitBuffSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaDeleteUnitBuffSimplePanel);

    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitOwnershipSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitOwnershipExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitPositionSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitPositionExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitStateSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitStateExprPanel);

    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetForceFogCodeExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetForceFogCodeSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaStopPersistentActionPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomCountersPanel);

    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetPlayerStateExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetPlayerStateSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaAddPlayerTalentDrawExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaAddPlayerTalentDrawSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetTaskObjectiveStatePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetUnitMovePathVisibilityPanel);

    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetTileTypeExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetTileTypeSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetTileStateExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetTileStateSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomBuildingStateExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomBuildingStateSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomCrystalStateExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomCrystalStateSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomCannonStateExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomCannonStateSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomLaserTurretStateExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaSetCustomLaserTurretStateSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaDeleteTileBuffExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaDeleteTileBuffSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaAddTileBuffExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaAddTileBuffSimplePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaModifyTileBuffExprPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaModifyTileBuffSimplePanel);

    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaPersistentShowTextPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaPersistentPlayBgmPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaPersistentModifyPlayerAttributePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeaPersistentModifyUnitAttributePanel);

    if      (action.getWeaAddUnitOnMapSimple())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaAddUnitOnMapSimplePanel,                             { war, fullData, action });
    } else if (action.getWeaSetViewpointExpr())                           {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetViewpointExprPanel,                               { war, fullData, action });
    } else if (action.getWeaSetViewpointSimple())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetViewpointSimplePanel,                             { war, fullData, action });
    } else if (action.getWeaBigDialogueSimple())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaBigDialogueSimplePanel,                              { war, fullData, action });
    } else if (action.getWeaSmallDialogueSimple())                        {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSmallDialogueSimplePanel,                            { war, fullData, action });
    } else if (action.getWeaPlayBgm())                                    {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaPlayBgmPanel,                                        { war, fullData, action });
    } else if (action.getWeaPlaySfx())                                    {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaPlaySfxPanel,                                        { war, fullData, action });
    } else if (action.getWeaSetWeatherExpr())                             {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetWeatherExprPanel,                                 { war, fullData, action });
    } else if (action.getWeaSetWeatherSimple())                           {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetWeatherSimplePanel,                               { war, fullData, action });
    } else if (action.getWeaFillUnitOnMapExpr())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaFillUnitOnMapExprPanel,                              { war, fullData, action });
    } else if (action.getWeaFillUnitOnMapSimple())                        {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaFillUnitOnMapSimplePanel,                            { war, fullData, action });
    } else if (action.getWeaFillUnitLoadedSimple())                       {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaFillUnitLoadedSimplePanel,                           { war, fullData, action });
    } else if (action.getWeaFillUnitLoadedExpr())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaFillUnitLoadedExprPanel,                             { war, fullData, action });
    } else if (action.getWeaDestroyUnitSimple())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaDestroyUnitSimplePanel,                              { war, fullData, action });
    } else if (action.getWeaDestroyUnitExpr())                            {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaDestroyUnitExprPanel,                                { war, fullData, action });
    } else if (action.getWeaSetUnitTypeSimple())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitTypeSimplePanel,                              { war, fullData, action });
    } else if (action.getWeaSetUnitTypeExpr())                            {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitTypeExprPanel,                                { war, fullData, action });
    } else if (action.getWeaSetUnitOwnershipSimple())                     {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitOwnershipSimplePanel,                         { war, fullData, action });
    } else if (action.getWeaSetUnitOwnershipExpr())                       {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitOwnershipExprPanel,                           { war, fullData, action });
    } else if (action.getWeaSetUnitPositionSimple())                      {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitPositionSimplePanel,                          { war, fullData, action });
    } else if (action.getWeaSetUnitPositionExpr())                        {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitPositionExprPanel,                            { war, fullData, action });
    } else if (action.getWeaSetUnitStateSimple())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitStateSimplePanel,                             { war, fullData, action });
    } else if (action.getWeaSetUnitStateExpr())                           {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitStateExprPanel,                               { war, fullData, action });
    } else if (action.getWeaAddUnitBuffSimple())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaAddUnitBuffSimplePanel,                              { war, fullData, action });
    } else if (action.getWeaModifyUnitBuffSimple())                       {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaModifyUnitBuffSimplePanel,                           { war, fullData, action });
    } else if (action.getWeaDeleteUnitBuffSimple())                       {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaDeleteUnitBuffSimplePanel,                           { war, fullData, action });
    } else if (action.getWeaSetForceFogCodeExpr())                        {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetForceFogCodeExprPanel,                            { war, fullData, action });
    } else if (action.getWeaSetForceFogCodeSimple())                      {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetForceFogCodeSimplePanel,                          { war, fullData, action });
    } else if (action.getWeaStopPersistentAction())                       {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaStopPersistentActionPanel,                           { war, fullData, action });
    } else if (action.getWeaSetCustomCounters())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomCountersPanel,                              { war, fullData, action });
    } else if (action.getWeaSetPlayerStateExpr())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetPlayerStateExprPanel,                             { war, fullData, action });
    } else if (action.getWeaSetPlayerStateSimple())                       {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetPlayerStateSimplePanel,                           { war, fullData, action });
    } else if (action.getWeaAddPlayerTalentDrawExpr())                   {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaAddPlayerTalentDrawExprPanel,                        { war, fullData, action });
    } else if (action.getWeaAddPlayerTalentDrawSimple())                 {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaAddPlayerTalentDrawSimplePanel,                      { war, fullData, action });
    } else if (action.getWeaSetTaskObjectiveState())                      {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetTaskObjectiveStatePanel,                          { war, fullData, action });
    } else if (action.getWeaSetUnitMovePathVisibility())                  {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetUnitMovePathVisibilityPanel,                      { war, fullData, action });
    } else if (action.getWeaSetTileTypeExpr())                            {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetTileTypeExprPanel,                                { war, fullData, action });
    } else if (action.getWeaSetTileTypeSimple())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetTileTypeSimplePanel,                              { war, fullData, action });
    } else if (action.getWeaSetTileStateExpr())                           {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetTileStateExprPanel,                               { war, fullData, action });
    } else if (action.getWeaSetTileStateSimple())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetTileStateSimplePanel,                             { war, fullData, action });
    } else if (action.getWeaSetCustomBuildingStateExpr())                 {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomBuildingStateExprPanel,                     { war, fullData, action });
    } else if (action.getWeaSetCustomBuildingStateSimple())               {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomBuildingStateSimplePanel,                   { war, fullData, action });
    } else if (action.getWeaSetCustomCrystalStateExpr())                  {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomCrystalStateExprPanel,                      { war, fullData, action });
    } else if (action.getWeaSetCustomCrystalStateSimple())                {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomCrystalStateSimplePanel,                    { war, fullData, action });
    } else if (action.getWeaSetCustomCannonStateExpr())                   {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomCannonStateExprPanel,                       { war, fullData, action });
    } else if (action.getWeaSetCustomCannonStateSimple())                 {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomCannonStateSimplePanel,                     { war, fullData, action });
    } else if (action.getWeaSetCustomLaserTurretStateExpr())              {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomLaserTurretStateExprPanel,                  { war, fullData, action });
    } else if (action.getWeaSetCustomLaserTurretStateSimple())            {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaSetCustomLaserTurretStateSimplePanel,                { war, fullData, action });
    } else if (action.getWeaDeleteTileBuffExpr())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaDeleteTileBuffExprPanel,                             { war, fullData, action });
    } else if (action.getWeaDeleteTileBuffSimple())                       {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaDeleteTileBuffSimplePanel,                           { war, fullData, action });
    } else if (action.getWeaAddTileBuffExpr())                            {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaAddTileBuffExprPanel,                                { war, fullData, action });
    } else if (action.getWeaAddTileBuffSimple())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaAddTileBuffSimplePanel,                              { war, fullData, action });
    } else if (action.getWeaModifyTileBuffExpr())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaModifyTileBuffExprPanel,                             { war, fullData, action });
    } else if (action.getWeaModifyTileBuffSimple())                       {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaModifyTileBuffSimplePanel,                           { war, fullData, action });
    } else if (action.getWeaPersistentShowText())                         {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaPersistentShowTextPanel,                             { war, fullData, action });
    } else if (action.getWeaPersistentPlayBgm())                          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaPersistentPlayBgmPanel,                              { war, fullData, action });
    } else if (action.getWeaPersistentModifyPlayerAttribute())            {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaPersistentModifyPlayerAttributePanel,                { war, fullData, action });
    } else if (action.getWeaPersistentModifyUnitAttribute())              {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeaPersistentModifyUnitAttributePanel,                  { war, fullData, action });
    } else                                                                {
        throw Helpers_Misc.newError(`Invalid action.`, Utils_ClientErrorCode.ClientErrorCode.WarEventHelper_OpenActionModifyPanel_00);
    }
}

export function openConditionModifyPanel({ fullData, condition, war }: {
    fullData    : WarEventFullData;
    condition   : WarEventCondition;
    war         : MapEditor_Models_MeWar.MeWar;
}): void {
    // todo: handle more condition types.
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecPlayerPresencePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecTurnAndPlayerPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecEventCalledCountPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecTilePresencePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecUnitPresencePanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecWeatherAndFogPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecExpressionPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WeConditionModifyPanel60);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecOngoingPersistentActionPanel);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().WecManualActionStatisticsPanel);

    if      (condition.getWecPlayerPresence())                  {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecPlayerPresencePanel,                 { fullData, condition, war });
    } else if (condition.getWecTurnAndPlayer())                   {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecTurnAndPlayerPanel,                  { fullData, condition, war });
    } else if (condition.getWecEventCalledCount())                {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecEventCalledCountPanel,               { fullData, condition, war });
    } else if (condition.getWecTilePresence())                    {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecTilePresencePanel,                   { fullData, condition, war });
    } else if (condition.getWecUnitPresence())                    {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecUnitPresencePanel,                   { fullData, condition, war });
    } else if (condition.getWecWeatherAndFog())                   {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecWeatherAndFogPanel,                  { fullData, condition, war });
    } else if (condition.getWecExpression())                      {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecExpressionPanel,                     { fullData, condition, war });
    } else if (condition.getWecCustomCounter())                   {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeConditionModifyPanel60,               { fullData, condition, war });
    } else if (condition.getWecOngoingPersistentActionPresence()) {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecOngoingPersistentActionPanel,        { fullData, condition, war });
    } else if (condition.getWecManualActionStatistics())          {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WecManualActionStatisticsPanel,         { fullData, condition, war });
    } else                                                        {
        throw Helpers_Misc.newError(`Invalid condition.`, Utils_ClientErrorCode.ClientErrorCode.WarEventHelper_OpenConditionModifyPanel_00);
    }
}
