import {
    Bots_Bot,
    Campaigns_Mains_Gateway,
    Campaigns_Wars_War,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_Misc,
    Lang_Constants, Lang_TextType,
    Lang_Utils,
    MultiPlayerWar_Model_MpwModel,
    Players_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_Wars_War,
    SingleFreeWars_War,
    SinglePlayerMode_Model_SpmProxy,
    SinglePlayerWars_Constants,
    SinglePlayerWars_ProviderForDualWars,
    SinglePlayerWars_War,
    SingleRankedWars_War,
    Turns_Constants,
    Users_Model,
    Users_Utils,
    Utils_ClientErrorCode,
    WarOperations_Executors_Executor,
    WarOperations_Revisers_Reviser,
    WarOperations_Types,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internal";
import { WoContainer } from "../proto/schema/CommonProto/WarOperation/WoContainer";

const _warsWithOperationsRunning = new Set<SinglePlayerWars_War.War>();

export async function handlePlayerOpAndAutoOps(war: SinglePlayerWars_War.War, action: WoContainer): Promise<void> {
    if (war.getIsEnded()) {
        throw Helpers_Misc.newError(`war.getIsEnded() is true.`, Utils_ClientErrorCode.ClientErrorCode.SpwModel_HandlePlayerOrRobotAction_00);
    }
    if ((war.getIsExecutingAction()) || (_warsWithOperationsRunning.has(war))) {
        throw Helpers_Misc.newError(`war.getIsExecutingAction() is true.`, Utils_ClientErrorCode.ClientErrorCode.SpwModel_HandlePlayerOrRobotAction_01);
    }
    if (!war.getIsRunning()) {
        throw Helpers_Misc.newError(`war.getIsRunning() is false.`, Utils_ClientErrorCode.ClientErrorCode.SpwModel_HandlePlayerOrRobotAction_02);
    }

    _warsWithOperationsRunning.add(war);
    try {
        await reviseAndExecute(war, action, Users_Model.getSelfUserId());
    } finally {
        _warsWithOperationsRunning.delete(war);
    }

    await generateAndRunAutoOps(war);
}

export async function generateAndRunAutoOps(war: SinglePlayerWars_War.War): Promise<void> {
    if ((_warsWithOperationsRunning.has(war)) ||
        (war.getIsExecutingAction())
    ) {
        return;
    }
    _warsWithOperationsRunning.add(war);

    try {
        while (true) {
            if ((!war.getIsRunning())           ||
                (war.getIsExecutingAction())    ||
                (checkAndEndWar(war))           ||
                (war.getIsAiPaused())           ||
                (war.getIsViewingWarInfo())
            ) {
                return;
            }

            const innerWar  = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war);
            const data      = await generateNextAutoOp(innerWar ?? war);
            if ((!war.getIsRunning())           ||
                (war.getIsExecutingAction())    ||
                (checkAndEndWar(war))           ||
                (war.getIsAiPaused())           ||
                (war.getIsViewingWarInfo())
            ) {
                return;
            }
            if (!data) {
                break;
            }

            await reviseAndExecute(war, data.warOperation, data.userId);
        }

        if (war.checkIsHumanInTurn()) {
            const retractManager = war.getRetractManager();
            if (retractManager.getCanRetract()) {
                retractManager.addRetractState(war.serialize().encode());
            }
        }

    } finally {
        _warsWithOperationsRunning.delete(war);
    }
}

async function reviseAndExecute(war: SinglePlayerWars_War.War, action: WoContainer, userId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): Promise<void> {
    const innerWar      = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war);
    const revisedResult = WarOperations_Revisers_Reviser.revise(innerWar ?? war, action, userId);

    if (innerWar) {
        const outerWarOp = await WarOperations_Executors_Executor.checkAndExecuteAsInnerWar(innerWar, revisedResult);
        if ((!war.getIsRunning())                                                           ||
            (SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war) !== innerWar)
        ) {
            return;
        }
        await WarOperations_Executors_Executor.checkAndExecuteAsOuterWar(war, outerWarOp, false);

    } else {
        await WarOperations_Executors_Executor.checkAndExecuteAsUnifiedWar(
            war,
            Helpers_Misc.getExisted(revisedResult.operation),
            false,
        );
    }
}

function checkAndEndWar(war: SinglePlayerWars_War.War): boolean {
    war = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war) ?? war;
    if (!war.getIsEnded()) {
        return false;
    }

    const mpwWarId = war instanceof SingleFreeWars_War.War
        ? war.getSaveSlotExtraData()?.getMpwWarId()
        : null;
    if (mpwWarId != null) {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle          : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
            getContent        : () => Lang_Utils.getText(Lang_TextType.TextType.A0964),
            getTextForConfirm : () => Lang_Utils.getText(Lang_TextType.TextType.B0711),
            getTextForCancel  : () => Lang_Utils.getText(Lang_TextType.TextType.B1446),
            callback          : async () => {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonBlockPanel, {
                    title   : Lang_Utils.getText(Lang_TextType.TextType.B0088),
                    content : Lang_Utils.getText(Lang_TextType.TextType.A0040),
                });

                const warData = await MultiPlayerWar_Model_MpwModel.getOngoingWarData(mpwWarId);
                if (warData) {
                    Helpers_GameFlow.gotoMultiPlayerWar(warData);
                } else {
                    FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                }

                GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel);
            },
            callbackOnCancel : () => {
                war.setIsEnded(false);
                war.getDrawVoteManager().clearAllVotes();
                for (const [, player] of war.getPlayerManager().getAllPlayersDict()) {
                    player.setHasVotedForDraw(false);
                    player.setAliveState(Players_Constants.AliveStateId.Alive);
                }
            },
        });
    } else if ((RogueLike_Wars_War?.War != null) && (war instanceof RogueLike_Wars_War.War)) {
        const isDraw           = war.getDrawVoteManager().checkIsDraw();
        const humanPlayerArray = war.getPlayerManager().getHumanPlayers();
        const isVictory        = (!isDraw)
            && (humanPlayerArray.length > 0)
            && (!humanPlayerArray.every(v => v.getAliveState() === Players_Constants.AliveStateId.Dead));
        if (isVictory) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1043),
                callback   : () => {
                    RogueLike_Mains_Gateway.reqRlwSubmitLevelClear(war);
                    Helpers_GameFlow.gotoRlwCampPanel();
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonBlockPanel, {
                        title   : Lang_Utils.getText(Lang_TextType.TextType.RlwValidating),
                        content : Lang_Utils.getText(Lang_TextType.TextType.A1032),
                    });
                },
            });
        } else {
            const worldSave   = RogueLike_Mains_Provider.getCachedWorldSave();
            const warSave     = RogueLike_Mains_Provider.getCachedWarSave();
            const endMessage  = isDraw
                ? Lang_Utils.getText(Lang_TextType.TextType.A0030)
                : (humanPlayerArray.length <= 0
                    ? Lang_Utils.getText(Lang_TextType.TextType.A0035)
                    : Lang_Utils.getText(Lang_TextType.TextType.A0023));
            if (RogueLike_Mains_Provider.checkHasValidWarSave(worldSave, warSave) && (warSave != null)) {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                    getTitle          : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                    getContent        : () => endMessage,
                    getTextForConfirm : () => Lang_Utils.getText(Lang_TextType.TextType.RlwLoadWarSave),
                    getTextForCancel  : () => Lang_Utils.getText(Lang_TextType.TextType.RlwCamp),
                    callback          : () => {
                        Helpers_GameFlow.gotoSinglePlayerWar({
                            slotIndex         : null,
                            warData           : RogueLike_Mains_Provider.decodeWarSaveData(warSave),
                            slotExtraData     : warSave.getExtraData() ?? null,
                            overridingBgmCode : war.getOverridingBgmCode(),
                        });
                    },
                    callbackOnCancel : () => Helpers_GameFlow.gotoRlwCampPanel(),
                });
            } else {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                    getTitle          : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                    getContent        : () => endMessage,
                    getTextForConfirm : () => Lang_Utils.getText(Lang_TextType.TextType.RlwRestartLevel),
                    getTextForCancel  : () => Lang_Utils.getText(Lang_TextType.TextType.RlwAbandonRun),
                    callback          : () => Helpers_GameFlow.gotoRlwCampPanel(),
                    callbackOnCancel  : () => {
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwAbandonRun),
                            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1031),
                            callback   : () => {
                                RogueLike_Mains_Gateway.reqRlwAbandonRun();
                                Helpers_GameFlow.gotoRlwCampaignListPanel();
                            },
                            callbackOnCancel : () => Helpers_GameFlow.gotoRlwCampPanel(),
                        });
                    },
                });
            }
        }
    } else {
        if (war.getDrawVoteManager().checkIsDraw()) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0030),
                callback   : () => Helpers_GameFlow.gotoLobby(),
            });
        } else {
            const humanPlayerArray = war.getPlayerManager().getHumanPlayers();
            if (humanPlayerArray.length <= 0) {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                    getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0035),
                    callback   : () => Helpers_GameFlow.gotoLobby(),
                });
            } else {
                if (humanPlayerArray.every(v => v.getAliveState() === Players_Constants.AliveStateId.Dead)) {
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                        getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0023),
                        callback   : () => Helpers_GameFlow.gotoLobby(),
                    });
                } else {
                    if (war instanceof SingleRankedWars_War.War) {
                        const turnIndex     = war.getTurnManager().getTurnIndex();
                        const actionsCount  = war.getExecutedOperationManager().getExecutedOperationsCount();
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                            getContent : () => Lang_Utils.getFormattedText(
                                Lang_TextType.TextType.F0127,
                                SinglePlayerWars_Constants.PlayerScore.BaseScore,
                                `${(turnIndex - 1) * -1000} (${turnIndex})`,
                                `${-actionsCount} (${actionsCount})`,
                                war.getTaskObjectiveManager().getScore(),
                                war.calculateTotalScore(),
                            ),
                            callback : () => {
                                Helpers_GameFlow.gotoLobby();

                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0277),
                                    callback   : () => {
                                        SinglePlayerMode_Model_SpmProxy.reqSpmValidateSrw(war);
                                    },
                                });
                            },
                        });

                    } else if (war instanceof Campaigns_Wars_War.War) {
                        const turnIndex     = war.getTurnManager().getTurnIndex();
                        const actionsCount  = war.getExecutedOperationManager().getExecutedOperationsCount();
                        const newScore      = war.calculateTotalScore();
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                            getContent : () => Lang_Utils.getFormattedText(
                                Lang_TextType.TextType.F0127,
                                SinglePlayerWars_Constants.PlayerScore.BaseScore,
                                `${(turnIndex - 1) * -1000} (${turnIndex})`,
                                `${-actionsCount} (${actionsCount})`,
                                war.getTaskObjectiveManager().getScore(),
                                newScore,
                            ),
                            callback : () => {
                                const settingsForCaw    = war.getSettingsForCaw();
                                const campaignId        = settingsForCaw.getCampaignId();
                                const existingInfo      = Users_Model.getSelfCawHighScoreInfo(campaignId, settingsForCaw.getCampaignMapId());
                                if ((existingInfo == null)                                                                  ||
                                    ((settingsForCaw.getCampaignMapRevision()) > (existingInfo.getCampaignMapRevision()))   ||
                                    (newScore > (existingInfo.getHighScore() ?? 0))                                         ||
                                    (war.getGcData().getVersion() !== existingInfo.getConfigVersion())
                                ) {
                                    Campaigns_Mains_Gateway.reqCampaignValidateWar(war);
                                }

                                Helpers_GameFlow.gotoCampaignCreateMapsPanel(campaignId);
                            },
                        });

                    } else {
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0022),
                            callback   : () => Helpers_GameFlow.gotoLobby(),
                        });
                    }
                }
            }
        }
    }

    return true;
}

async function generateNextAutoOp(war: SinglePlayerWars_War.War): Promise<WarOperations_Types.WarOperationAndUserId | undefined> {
    if ((war == null) || (war.getIsEnded())) {
        return undefined;
    }

    // Handle turns limit.
    const playerManager     = war.getPlayerManager();
    const turnPhaseCode     = war.getTurnPhaseCode();
    const drawVoteManager   = war.getDrawVoteManager();
    const resultOperation   = WoContainer.fromJson({
        operationId : war.getExecutedOperationManager().getExecutedOperationsCount(),
    });

    if (war.checkIsExceedTurnsOrWarOperationsLimit()) {
        if (war.checkCanEnd()) {
            resultOperation.createIfNotExistsWoSystemEndWar();
            return {
                warOperation : resultOperation,
                userId       : undefined,
            };
        }

        if (turnPhaseCode === Turns_Constants.PhaseCode.WaitBeginTurn) {
            resultOperation.createIfNotExistsWoSystemBeginTurn();
            return {
                warOperation : resultOperation,
                userId       : undefined,
            };
        }

        for (const player of playerManager.getAllPlayers(true)) {
            const playerIndex = player.getPlayerIndex();
            if (drawVoteManager.checkCanVote(playerIndex, true)) {
                const resultData = resultOperation.createIfNotExistsWoSystemVoteForDraw();
                resultData.setPlayerIndex(playerIndex);
                resultData.setIsAgree(true);
                return {
                    warOperation : resultOperation,
                    userId       : undefined,
                };
            }
        }

        resultOperation.createIfNotExistsWoSystemEndTurn();
        return {
            warOperation : resultOperation,
            userId       : undefined,
        };
    }

    // Handle war events.
    {
        const warEventIdAndDataIndex = war.getWarEventManager().getCallableWarEventIdAndDataIndex();
        if (warEventIdAndDataIndex != null) {
            const resultData = resultOperation.createIfNotExistsWoSystemCallWarEvent();
            resultData.setWarEventId(warEventIdAndDataIndex.warEventId);
            resultData.setNodeAndActionsIndex(warEventIdAndDataIndex.dataIndex);
            return {
                warOperation : resultOperation,
                userId       : undefined,
            };
        }
    }

    // Handle the ending war.
    if (war.checkCanEnd()) {
        resultOperation.createIfNotExistsWoSystemEndWar();
        return {
            warOperation : resultOperation,
            userId       : undefined,
        };
    }

    // Handle the WaitBeginTurn phase.
    if (turnPhaseCode === Turns_Constants.PhaseCode.WaitBeginTurn) {
        resultOperation.createIfNotExistsWoSystemBeginTurn();
        return {
            warOperation : resultOperation,
            userId       : undefined,
        };
    } else if (turnPhaseCode != Turns_Constants.PhaseCode.Main) {
        throw Helpers_Misc.newError(`Invalid turn phase code: ${turnPhaseCode}.`);
    }

    // Handle the dying players (destroy force).
    const playerInTurn      = playerManager.getPlayerInTurn();
    const playerIndexInTurn = playerInTurn.getPlayerIndex();
    for (const playerIndex of playerManager.getPlayerIndexArray(playerIndexInTurn + 1, false)) {
        if (playerManager.getPlayer(playerIndex).getAliveState() === Players_Constants.AliveStateId.Dying) {
            const resultData = resultOperation.createIfNotExistsWoSystemDestroyPlayerForce();
            resultData.setTargetPlayerIndex(playerIndex);
            return {
                warOperation : resultOperation,
                userId       : undefined,
            };
        }
    }

    // Handle the booted players (make them dying or end turn).
    if (war.checkIsBoot()) {
        if (!war.getWarStatisticsManager().getManualActionsCount(war.getTurnManager().getTurnIndex(), playerIndexInTurn)) {
            resultOperation.createIfNotExistsWoSystemHandleBootPlayer();
            return {
                warOperation : resultOperation,
                userId       : undefined,
            };
        } else {
            if (drawVoteManager.checkNeedVoteBeforeEndTurn(playerIndexInTurn)) {
                const resultData = resultOperation.createIfNotExistsWoSystemVoteForDraw();
                resultData.setPlayerIndex(playerIndexInTurn);
                resultData.setIsAgree(false);
                return {
                    warOperation : resultOperation,
                    userId       : undefined,
                };
            } else {
                resultOperation.createIfNotExistsWoSystemEndTurn();
                return {
                    warOperation : resultOperation,
                    userId       : undefined,
                };
            }
        }
    }

    // Handle system vote for draw.
    if (drawVoteManager.checkHasOngoingVote()) {
        // 以前是只让中立AI、以及挂掉的真人玩家（AI代持），轮到自己的回合时才投赞成票
        // 现在是让上述两类玩家，以及参战AI玩家都直接投票，不用等到它们自己的回合
        // 严格来说参战AI玩家只能由robot在自己的回合时通过playerVoteForDraw投票
        // 但是这里忽略这个限制，直接通过systemVoteForDraw投票以避免玩家无谓等待
        for (const player of playerManager.getAllPlayers(true)) {
            const playerIndex = player.getPlayerIndex();
            if (drawVoteManager.checkCanVote(playerIndex, true)) {
                const userId = player.getUserId();
                if ((player.checkIsNeutral())                               ||
                    (player.getAliveState() === Players_Constants.AliveStateId.Dead)    ||
                    (userId == null)
                ) {
                    const resultData = resultOperation.createIfNotExistsWoSystemVoteForDraw();
                    resultData.setPlayerIndex(playerIndex);
                    resultData.setIsAgree(true);
                    return {
                        warOperation : resultOperation,
                        userId       : undefined,
                    };

                } else if (Users_Utils.checkIsDummy(userId)) {
                    const resultData = resultOperation.createIfNotExistsWoPlayerVoteForDraw();
                    resultData.setPlayerIndex(playerIndex);
                    resultData.setIsAgree(true);
                    return {
                        warOperation : resultOperation,
                        userId       : userId,
                    };
                }
            }
        }
    }

    // Handle system end turn.
    if ((playerInTurn.checkIsNeutral())                             ||
        (playerInTurn.getAliveState() === Players_Constants.AliveStateId.Dead)  ||
        (playerInTurn.getIsSkipTurn())
    ) {
        if (drawVoteManager.checkNeedVoteBeforeEndTurn(playerIndexInTurn)) {
            const resultData = resultOperation.createIfNotExistsWoSystemVoteForDraw();
            resultData.setPlayerIndex(playerIndexInTurn);
            resultData.setIsAgree((playerInTurn.getUserId() == null) || (playerInTurn.getAliveState() === Players_Constants.AliveStateId.Dead));
            return {
                warOperation : resultOperation,
                userId       : undefined,
            };

        } else {
            resultOperation.createIfNotExistsWoSystemEndTurn();
            return {
                warOperation : resultOperation,
                userId       : undefined,
            };
        }
    }

    // Handle the robot action.
    {
        const userId = playerInTurn.getUserId();
        if (userId == null) {
            return {
                warOperation : await Bots_Bot.getNextOperation(war),
                userId       : undefined,
            };
        } else if (Users_Utils.checkIsDummy(userId)) {
            return {
                warOperation : await Bots_Bot.getNextOperation(war),
                userId       : userId,
            };
        }
    }

    // No system action available.
    return undefined;
}
