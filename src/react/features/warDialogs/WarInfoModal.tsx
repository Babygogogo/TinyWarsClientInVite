import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { BarChart3, HelpCircle, Info, Pencil, Users } from "lucide-react";
import {
    AutoTourneys_Wars_War,
    BootTimers_Constants,
    Cos_Constants,
    ForceSkins_Utils,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MultiMatchWar_Model_MmwWar,
    MultiRankWar_Model_MrwWar,
    Notifications_Dispatcher,
    PlayerRules_Constants,
    Players_Constants,
    ReplayWar_Model_RwWar,
    ReplayWar_Model_RwWarBase,
    SingleCustomWars_War,
    SingleFreeWars_War,
    SinglePlayerWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    UiBridges_AppUiBridge,
    Users_Model,
    VisualAssets_ColorTokens,
    WarOperations_AutoWarOpManager,
    WarRules_Utils_CommonData,
    WarTypes_Constants,
    type BaseWar_Model_War,
    type UiBridges_PanelOpenDataMap,
} from "../../../internal.ts";
import type { PlayerRule } from "../../../proto/schema/CommonProto/WarRule/PlayerRule.ts";
import { closePanelOrLegacy, openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import { getOverlayHeaderActionButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { cn } from "../../utils/cn.ts";
import { CoEyeThumbnail } from "../profile/GameSprites.tsx";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";

const enum InfoRowType {
    Player,
    TeamIndex,
    Co,
    BannedCo,
    Energy,
    CurrentFund,
    BuildingsAndIncome,
    UnitsAndValue,
    TimeLimit,
    BannedUnitTypeArray,
    InitialFund,
    IncomeMultiplier,
    MaxUnitsCount,
    EnergyAddPctOnCoBoard,
    EnergyLossPctOnCoDie,
    EnergyGrowthMultiplier,
    CanActivateCoSkill,
    CanCoBoard,
    CanUnitJoin,
    MoveRangeModifier,
    UnitVisionRangeModifier,
    TileVisionRangeModifier,
    AttackPowerModifier,
    DefenseModifier,
    LuckLowerLimit,
    LuckUpperLimit,
}

const COMMON_RULE_INFO_TYPES: readonly InfoRowType[] = [
    InfoRowType.BannedUnitTypeArray,
    InfoRowType.InitialFund,
    InfoRowType.IncomeMultiplier,
    InfoRowType.MaxUnitsCount,
    InfoRowType.EnergyAddPctOnCoBoard,
    InfoRowType.EnergyLossPctOnCoDie,
    InfoRowType.EnergyGrowthMultiplier,
    InfoRowType.CanActivateCoSkill,
    InfoRowType.CanCoBoard,
    InfoRowType.CanUnitJoin,
    InfoRowType.MoveRangeModifier,
    InfoRowType.UnitVisionRangeModifier,
    InfoRowType.TileVisionRangeModifier,
    InfoRowType.AttackPowerModifier,
    InfoRowType.DefenseModifier,
    InfoRowType.LuckLowerLimit,
    InfoRowType.LuckUpperLimit,
];

function _checkCanModifyPlayerInfo(war: BaseWar_Model_War.War): boolean {
    const warType = war.getWarType();
    return (warType === WarTypes_Constants.WarTypeId.ScwFog)
        || (warType === WarTypes_Constants.WarTypeId.ScwStd)
        || (warType === WarTypes_Constants.WarTypeId.SfwFog)
        || (warType === WarTypes_Constants.WarTypeId.SfwStd);
}

function _getBannedCoIdArray(war: BaseWar_Model_War.War, playerIndex: number): number[] | null {
    if (war instanceof AutoTourneys_Wars_War.War) {
        return war.getSettingsForAtw().getDataArrayForBanCo().find(v => v.getSrcPlayerIndex() === playerIndex)?.getBannedCoIdArray() ?? [];
    }
    if (war instanceof MultiRankWar_Model_MrwWar.MrwWar) {
        return war.getSettingsForMrw().getDataArrayForBanCo().find(v => v.getSrcPlayerIndex() === playerIndex)?.getBannedCoIdArray() ?? [];
    }
    if (war instanceof MultiMatchWar_Model_MmwWar.MmwWar) {
        return war.getSettingsForMmw().getDataArrayForBanCo().find(v => v.getSrcPlayerIndex() === playerIndex)?.getBannedCoIdArray() ?? [];
    }
    if (war instanceof ReplayWar_Model_RwWarBase.RwWarBase) {
        const atw = war.getSettingsForAtw();
        if (atw) {
            return atw.getDataArrayForBanCo().find(v => v.getSrcPlayerIndex() === playerIndex)?.getBannedCoIdArray() ?? [];
        }
        const mrw = war.getSettingsForMrw();
        if (mrw) {
            return mrw.getDataArrayForBanCo().find(v => v.getSrcPlayerIndex() === playerIndex)?.getBannedCoIdArray() ?? [];
        }
        const mmw = war.getSettingsForMmw();
        if (mmw) {
            return mmw.getDataArrayForBanCo().find(v => v.getSrcPlayerIndex() === playerIndex)?.getBannedCoIdArray() ?? [];
        }
    }
    return null;
}

function _getBannedCoCategoryIdArray(war: BaseWar_Model_War.War, playerIndex: number): number[] | null {
    const bannedCoIds = _getBannedCoIdArray(war, playerIndex);
    if (bannedCoIds == null) {
        return null;
    }
    const gc = war.getGcData();
    return bannedCoIds.map(id => gc.getCoBasicCfg(id)?.getCoCategoryId() ?? 0);
}

function _getRowLabel(infoType: InfoRowType): string {
    switch (infoType) {
        case InfoRowType.Player: return Lang_Utils.getText(Lang_TextType.TextType.B0031);
        case InfoRowType.TeamIndex: return Lang_Utils.getText(Lang_TextType.TextType.B0019);
        case InfoRowType.Co: return Lang_Utils.getText(Lang_TextType.TextType.B0425);
        case InfoRowType.BannedCo: return Lang_Utils.getText(Lang_TextType.TextType.B0403);
        case InfoRowType.Energy: return Lang_Utils.getText(Lang_TextType.TextType.B0033);
        case InfoRowType.CurrentFund: return Lang_Utils.getText(Lang_TextType.TextType.Fund);
        case InfoRowType.BuildingsAndIncome: return Lang_Utils.getText(Lang_TextType.TextType.B0689);
        case InfoRowType.UnitsAndValue: return Lang_Utils.getText(Lang_TextType.TextType.B0688);
        case InfoRowType.TimeLimit: return Lang_Utils.getText(Lang_TextType.TextType.B0021);
        case InfoRowType.BannedUnitTypeArray: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.BannedUnitTypeArray) ?? Lang_Constants.UndefinedError;
        case InfoRowType.InitialFund: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.InitialFund) ?? Lang_Constants.UndefinedError;
        case InfoRowType.IncomeMultiplier: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.IncomeMultiplier) ?? Lang_Constants.UndefinedError;
        case InfoRowType.MaxUnitsCount: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.MaxUnitsCount) ?? Lang_Constants.UndefinedError;
        case InfoRowType.EnergyAddPctOnCoBoard: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.EnergyAddPctOnCoBoard) ?? Lang_Constants.UndefinedError;
        case InfoRowType.EnergyLossPctOnCoDie: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.EnergyLossPctOnCoDie) ?? Lang_Constants.UndefinedError;
        case InfoRowType.EnergyGrowthMultiplier: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.EnergyGrowthMultiplier) ?? Lang_Constants.UndefinedError;
        case InfoRowType.CanActivateCoSkill: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.CanActivateCoSkill) ?? Lang_Constants.UndefinedError;
        case InfoRowType.CanCoBoard: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.CanCoBoard) ?? Lang_Constants.UndefinedError;
        case InfoRowType.CanUnitJoin: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.CanUnitJoin) ?? Lang_Constants.UndefinedError;
        case InfoRowType.MoveRangeModifier: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.MoveRangeModifier) ?? Lang_Constants.UndefinedError;
        case InfoRowType.UnitVisionRangeModifier: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.UnitVisionRangeModifier) ?? Lang_Constants.UndefinedError;
        case InfoRowType.TileVisionRangeModifier: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.TileVisionRangeModifier) ?? Lang_Constants.UndefinedError;
        case InfoRowType.AttackPowerModifier: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.AttackPowerModifier) ?? Lang_Constants.UndefinedError;
        case InfoRowType.DefenseModifier: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.DefenseModifier) ?? Lang_Constants.UndefinedError;
        case InfoRowType.LuckLowerLimit: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.LuckLowerLimit) ?? Lang_Constants.UndefinedError;
        case InfoRowType.LuckUpperLimit: return Lang_Utils.getPlayerRuleName(PlayerRules_Constants.RuleTypeId.LuckUpperLimit) ?? Lang_Constants.UndefinedError;
    }
}

function _mapInfoToRuleType(infoType: InfoRowType): PlayerRules_Constants.RuleTypeId | null {
    switch (infoType) {
        case InfoRowType.BannedUnitTypeArray: return PlayerRules_Constants.RuleTypeId.BannedUnitTypeArray;
        case InfoRowType.InitialFund: return PlayerRules_Constants.RuleTypeId.InitialFund;
        case InfoRowType.IncomeMultiplier: return PlayerRules_Constants.RuleTypeId.IncomeMultiplier;
        case InfoRowType.MaxUnitsCount: return PlayerRules_Constants.RuleTypeId.MaxUnitsCount;
        case InfoRowType.EnergyAddPctOnCoBoard: return PlayerRules_Constants.RuleTypeId.EnergyAddPctOnCoBoard;
        case InfoRowType.EnergyLossPctOnCoDie: return PlayerRules_Constants.RuleTypeId.EnergyLossPctOnCoDie;
        case InfoRowType.EnergyGrowthMultiplier: return PlayerRules_Constants.RuleTypeId.EnergyGrowthMultiplier;
        case InfoRowType.CanActivateCoSkill: return PlayerRules_Constants.RuleTypeId.CanActivateCoSkill;
        case InfoRowType.CanCoBoard: return PlayerRules_Constants.RuleTypeId.CanCoBoard;
        case InfoRowType.CanUnitJoin: return PlayerRules_Constants.RuleTypeId.CanUnitJoin;
        case InfoRowType.MoveRangeModifier: return PlayerRules_Constants.RuleTypeId.MoveRangeModifier;
        case InfoRowType.UnitVisionRangeModifier: return PlayerRules_Constants.RuleTypeId.UnitVisionRangeModifier;
        case InfoRowType.TileVisionRangeModifier: return PlayerRules_Constants.RuleTypeId.TileVisionRangeModifier;
        case InfoRowType.AttackPowerModifier: return PlayerRules_Constants.RuleTypeId.AttackPowerModifier;
        case InfoRowType.DefenseModifier: return PlayerRules_Constants.RuleTypeId.DefenseModifier;
        case InfoRowType.LuckLowerLimit: return PlayerRules_Constants.RuleTypeId.LuckLowerLimit;
        case InfoRowType.LuckUpperLimit: return PlayerRules_Constants.RuleTypeId.LuckUpperLimit;
        default: return null;
    }
}

function _getNumericDeltaClass(value: number, defaultValue: number, invert = false): string {
    if (value === defaultValue) {
        return "text-text-primary";
    }
    const isPositive = value > defaultValue;
    return (invert ? !isPositive : isPositive) ? "text-status-success" : "text-status-error";
}

function _getUnitsCountAndValue(war: BaseWar_Model_War.War, playerIndex: number): { count: number; value: number } {
    const unitMap = war.getUnitMap();
    let count = 0;
    let value = 0;
    for (const unit of unitMap.getAllUnitsOnMap()) {
        if (unit.getPlayerIndex() === playerIndex) {
            ++count;
            value += Math.floor(unit.getProductionFinalCost() * unit.getNormalizedCurrentHp() / unit.getNormalizedMaxHp());
            for (const loaded of unitMap.getUnitsLoadedByLoader(unit, true)) {
                ++count;
                value += Math.floor(loaded.getProductionFinalCost() * loaded.getNormalizedCurrentHp() / loaded.getNormalizedMaxHp());
            }
        }
    }
    return { count, value };
}

export interface WarInfoModalProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwWarInfoPanel">;
    readonly onClose: () => void;
}

export function WarInfoModal({ openData, onClose }: WarInfoModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isCompactHeader = isShortLandscape || (mode === "mobilePortrait");
    const war = openData.war;

    const [revision, setRevision] = useState(0);
    const [timerTick, setTimerTick] = useState(0);
    const [nicknames, setNicknames] = useState<ReadonlyMap<number, string>>(() => new Map());
    void languageType;
    void revision;
    void timerTick;

    // Lifecycle parity with legacy BwWarInfoPanel._doApplyOpenData / _onClosed.
    useEffect(() => {
        war.setIsViewingWarInfo(true);
        return () => {
            war.setIsViewingWarInfo(false);
            if (war instanceof SinglePlayerWars_War.War) {
                void WarOperations_AutoWarOpManager.generateAndRunAutoOps(war);
            }
        };
    }, [war]);

    useEffect(() => {
        return Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "BwCoIdChanged",
                    callback: () => setRevision(prev => prev + 1),
                },
                {
                    type: "BwOverridingSkinIdChanged",
                    callback: () => setRevision(prev => prev + 1),
                },
                {
                    type: "RuleEditor_PlayerRuleChanged",
                    callback: () => setRevision(prev => prev + 1),
                },
                {
                    type: "TimeTick",
                    callback: () => setTimerTick(prev => prev + 1),
                },
            ],
            null,
        );
    }, []);

    const playersCount = war.getPlayersCountUnneutral();

    useEffect(() => {
        let cancelled = false;
        const userIds = new Set<number>();
        for (let idx = 1; idx <= playersCount; ++idx) {
            const uid = war.getPlayer(idx)?.getUserId();
            if (uid != null) {
                userIds.add(uid);
            }
        }
        if (userIds.size === 0) {
            return;
        }
        void Promise.all(
            Array.from(userIds).map(async uid => {
                const name = await Users_Model.getUserNickname(uid).catch(() => null);
                return [uid, name ?? String(uid)] as const;
            }),
        ).then(pairs => {
            if (cancelled) {
                return;
            }
            setNicknames(prev => {
                const next = new Map(prev);
                for (const [uid, name] of pairs) {
                    next.set(uid, name);
                }
                return next;
            });
        });
        return () => {
            cancelled = true;
        };
    }, [war, playersCount, revision]);

    const playerIndexes = useMemo(() => {
        const result: number[] = [];
        for (let idx = Players_Constants.PlayerIndex.First; idx <= playersCount; ++idx) {
            result.push(idx);
        }
        return result;
    }, [playersCount]);

    const hasBannedCo = _getBannedCoCategoryIdArray(war, Players_Constants.PlayerIndex.First) != null;
    const rowTypes = useMemo<readonly InfoRowType[]>(() => {
        const liveRows: InfoRowType[] = hasBannedCo
            ? [
                InfoRowType.Player,
                InfoRowType.TeamIndex,
                InfoRowType.Co,
                InfoRowType.BannedCo,
                InfoRowType.Energy,
                InfoRowType.CurrentFund,
                InfoRowType.BuildingsAndIncome,
                InfoRowType.UnitsAndValue,
                InfoRowType.TimeLimit,
            ]
            : [
                InfoRowType.Player,
                InfoRowType.TeamIndex,
                InfoRowType.Co,
                InfoRowType.Energy,
                InfoRowType.CurrentFund,
                InfoRowType.BuildingsAndIncome,
                InfoRowType.UnitsAndValue,
                InfoRowType.TimeLimit,
            ];
        return [...liveRows, ...COMMON_RULE_INFO_TYPES];
    }, [hasBannedCo]);

    const titleText = (() => {
        if (war instanceof ReplayWar_Model_RwWar.RwWar) {
            if (war.getSettingsForSrw()) {
                return t(Lang_TextType.TextType.B1115);
            }
            return `${t(Lang_TextType.TextType.B0710)} #${war.getReplayId()}`;
        }
        const warId = war.getWarId();
        return warId == null
            ? t(Lang_TextType.TextType.B0223)
            : `${t(Lang_TextType.TextType.B0719)} #${warId}`;
    })();

    const tipsText = ((war instanceof SingleCustomWars_War.War) || (war instanceof SingleFreeWars_War.War))
        ? t(Lang_TextType.TextType.A0998)
        : "";

    const canModifyLive = _checkCanModifyPlayerInfo(war);
    const canModifyRule = war.getCanCheat();
    const gcData = war.getGcData();
    const hasFog = war.getFogMap().checkHasFogCurrently();
    const watcherTeams = war.getPlayerManager().getWatcherTeamIndexesForSelf();
    const warRuleCommonData = war.getCommonSettingManager().getInstanceWarRule().getWarRuleCommonData();

    const handleOpenUnits = (): void => {
        void openPanelOrLegacy("BwUnitListPanel", {
            war,
            callbackForMoveCursor: unit => {
                if (war.getIsExecutingAction() || war.getActionPlanner()?.checkIsStateRequesting()) {
                    return;
                }
                const gridIndex = unit.getGridIndex();
                const cursor = war.getCursor();
                cursor?.setGridIndex(gridIndex);
                cursor?.updateView();
                war.getView()?.tweenGridToCentralArea(gridIndex);
                war.getGridVisualEffect()?.showEffectAiming(gridIndex, 800);
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            },
            callbackForSelectUnit: unit => {
                if (war.getIsExecutingAction() || war.getActionPlanner()?.checkIsStateRequesting()) {
                    return;
                }
                const gridIndex = unit.getGridIndex();
                war.getCursor()?.setGridIndex(gridIndex);
                Notifications_Dispatcher.dispatch("BwCursorTapped", {
                    current: gridIndex,
                    tappedOn: gridIndex,
                });
                void closePanelOrLegacy("BwUnitListPanel");
            },
        });
        onClose();
    };

    const handleOpenTiles = (): void => {
        void openPanelOrLegacyUnsafe("BwTileStatisticsPanel", { war });
        onClose();
    };

    const handleOpenExtraInfo = (): void => {
        void openPanelOrLegacy("BwWarExtraInfoPanel", { war });
    };

    const handleShowAllBannedCos = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const dict = new Map<number, number[]>();
        for (const [playerIndex] of war.getPlayerManager().getAllPlayersDict()) {
            if (playerIndex === Players_Constants.PlayerIndex.Neutral) {
                continue;
            }
            dict.set(playerIndex, _getBannedCoCategoryIdArray(war, playerIndex) ?? []);
        }
        void openPanelOrLegacyUnsafe("CommonShowSelectedCoCategoryIdPanel", {
            selectedCoCategoryIdDict: dict,
            availableCoCategoryIdArray: gcData.getEnabledCoCategoryIdArray(war.getWarType()),
            isBan: true,
            gameConfig: gcData,
        });
    };

    const handleModifyLiveCell = (infoType: InfoRowType, playerIndex: number): void => {
        const player = war.getPlayer(playerIndex);
        if (infoType === InfoRowType.Player) {
            const isHuman = player.getUserId() != null;
            UiBridges_AppUiBridge.showConfirm({
                getContent: () => isHuman
                    ? Lang_Utils.getText(Lang_TextType.TextType.A0110)
                    : Lang_Utils.getText(Lang_TextType.TextType.A0111),
                callback: () => {
                    player.setUserId(isHuman ? null : Users_Model.getSelfUserId());
                    setRevision(prev => prev + 1);
                },
            });
            return;
        }
        if (infoType === InfoRowType.TeamIndex) {
            UiBridges_AppUiBridge.showConfirm({
                getContent: () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0072, playerIndex),
                callback: () => {
                    const commonData = Helpers_Misc.getExisted(war.getInstanceWarRule().getWarRuleCommonData());
                    const rule = WarRules_Utils_CommonData.getPlayerRule(commonData, playerIndex);
                    rule.setTeamIndex((rule.getTeamIndex() % war.getPlayerManager().getTotalPlayersCount(false)) + 1);
                    setRevision(prev => prev + 1);
                },
            });
            return;
        }
        if (infoType === InfoRowType.Co) {
            const currentCoId = player.getCoId();
            void openPanelOrLegacy("CommonChooseSingleCoIdPanel", {
                gameConfig: gcData,
                currentCoId,
                availableCoIdArray: gcData.getEnabledCoArray(war.getWarType()).map(v => v.getCoId()),
                isBan: false,
                callbackOnConfirm: newCoId => {
                    if (newCoId !== currentCoId) {
                        player.setCoId(newCoId, true);
                        war.getTileMap().getView()?.updateCoZone();
                        setRevision(prev => prev + 1);
                    }
                },
            });
            return;
        }
        if (infoType === InfoRowType.BannedCo) {
            void openPanelOrLegacyUnsafe("CommonShowCoCategoryIdPanel", {
                gameConfig: gcData,
                availableCoCategoryIdArray: gcData.getAllEnabledCoCategoryIdArray(),
                currentCoCategoryIdArray: _getBannedCoCategoryIdArray(war, playerIndex),
                isBan: true,
                getTitleText: () => `${Lang_Utils.getText(Lang_TextType.TextType.B0403)} (P${playerIndex})`,
            });
            return;
        }
        if (infoType === InfoRowType.Energy) {
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => `P${playerIndex} ${Lang_Utils.getText(Lang_TextType.TextType.B0033)}`,
                currentValue: player.getCoCurrentEnergy(),
                minValue: Cos_Constants.EnergyHardLimit.Min,
                maxValue: Cos_Constants.EnergyHardLimit.Max,
                callback: value => {
                    player.setAndValidateCoCurrentEnergy(value, true);
                    setRevision(prev => prev + 1);
                },
            });
            return;
        }
        if (infoType === InfoRowType.CurrentFund) {
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => `P${player.getPlayerIndex()} ${Lang_Utils.getText(Lang_TextType.TextType.Fund)}`,
                currentValue: player.getFund(),
                minValue: PlayerRules_Constants.InitialFund.MinLimit,
                maxValue: PlayerRules_Constants.InitialFund.MaxLimit,
                callback: value => {
                    player.setAndValidateFund(value, true);
                    setRevision(prev => prev + 1);
                },
            });
        }
    };

    const handleModifyRuleCell = (rule: PlayerRule, ruleType: PlayerRules_Constants.RuleTypeId): void => {
        const playerIndex = rule.getPlayerIndex();
        const notify = (): void => {
            Notifications_Dispatcher.dispatch("RuleEditor_PlayerRuleChanged", { playerIndex, ruleType });
        };

        if (ruleType === PlayerRules_Constants.RuleTypeId.BannedUnitTypeArray) {
            const available = gcData.getAllUnitTypeArray();
            const current = rule.getBannedUnitTypeArray();
            if (!canModifyRule) {
                void openPanelOrLegacyUnsafe("CommonShowUnitTypePanel", {
                    gameConfig: gcData,
                    availableUnitTypeArray: available,
                    currentUnitTypeArray: current,
                });
                return;
            }
            void openPanelOrLegacy("CommonChooseMultiUnitTypePanel", {
                gameConfig: gcData,
                availableUnitTypeArray: available,
                currentUnitTypeArray: current,
                callbackOnConfirm: next => {
                    rule.setBannedUnitTypeArray(next);
                    notify();
                },
            });
            return;
        }

        if (!canModifyRule) {
            return;
        }

        if (ruleType === PlayerRules_Constants.RuleTypeId.CanActivateCoSkill) {
            rule.setCanActivateCoSkill(!rule.getCanActivateCoSkill());
            notify();
            return;
        }
        if (ruleType === PlayerRules_Constants.RuleTypeId.CanCoBoard) {
            rule.setCanCoBoard(!rule.getCanCoBoard());
            notify();
            return;
        }
        if (ruleType === PlayerRules_Constants.RuleTypeId.CanUnitJoin) {
            rule.setCanUnitJoin(!rule.getCanUnitJoin());
            notify();
            return;
        }
        if (ruleType === PlayerRules_Constants.RuleTypeId.MaxUnitsCount) {
            UiBridges_AppUiBridge.inputNullableInteger({
                getTitle: () => Lang_Utils.getPlayerRuleName(ruleType) ?? Lang_Constants.UndefinedError,
                minValue: PlayerRules_Constants.MaxUnitsCount.MinLimit,
                maxValue: PlayerRules_Constants.MaxUnitsCount.MaxLimit,
                currentValue: rule.getMaxUnitsCount(),
                callback: value => {
                    rule.setMaxUnitsCount(value);
                    notify();
                },
            });
            return;
        }

        const openInt = (
            currentValue: number,
            minValue: number,
            maxValue: number,
            apply: (v: number) => void,
        ): void => {
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getPlayerRuleName(ruleType) ?? Lang_Constants.UndefinedError,
                currentValue,
                minValue,
                maxValue,
                callback: value => {
                    apply(value);
                    notify();
                },
            });
        };

        switch (ruleType) {
            case PlayerRules_Constants.RuleTypeId.InitialFund:
                openInt(rule.getInitialFund(), PlayerRules_Constants.InitialFund.MinLimit, PlayerRules_Constants.InitialFund.MaxLimit, v => rule.setInitialFund(v));
                return;
            case PlayerRules_Constants.RuleTypeId.IncomeMultiplier:
                openInt(rule.getIncomeMultiplier(), PlayerRules_Constants.IncomeMultiplier.MinLimit, PlayerRules_Constants.IncomeMultiplier.MaxLimit, v => rule.setIncomeMultiplier(v));
                return;
            case PlayerRules_Constants.RuleTypeId.EnergyAddPctOnCoBoard:
                openInt(rule.getEnergyAddPctOnCoBoard(), PlayerRules_Constants.EnergyAddPctOnCoBoard.MinLimit, PlayerRules_Constants.EnergyAddPctOnCoBoard.MaxLimit, v => rule.setEnergyAddPctOnCoBoard(v));
                return;
            case PlayerRules_Constants.RuleTypeId.EnergyLossPctOnCoDie:
                openInt(rule.getEnergyLossPctOnCoDie(), PlayerRules_Constants.EnergyLossPctOnCoDie.MinLimit, PlayerRules_Constants.EnergyLossPctOnCoDie.MaxLimit, v => rule.setEnergyLossPctOnCoDie(v));
                return;
            case PlayerRules_Constants.RuleTypeId.EnergyGrowthMultiplier:
                openInt(rule.getEnergyGrowthMultiplier(), PlayerRules_Constants.EnergyGrowthMultiplier.MinLimit, PlayerRules_Constants.EnergyGrowthMultiplier.MaxLimit, v => rule.setEnergyGrowthMultiplier(v));
                return;
            case PlayerRules_Constants.RuleTypeId.MoveRangeModifier:
                openInt(rule.getMoveRangeModifier(), PlayerRules_Constants.MoveRangeModifier.MinLimit, PlayerRules_Constants.MoveRangeModifier.MaxLimit, v => rule.setMoveRangeModifier(v));
                return;
            case PlayerRules_Constants.RuleTypeId.UnitVisionRangeModifier:
                openInt(rule.getUnitVisionRangeModifier(), PlayerRules_Constants.UnitVisionRangeModifier.MinLimit, PlayerRules_Constants.UnitVisionRangeModifier.MaxLimit, v => rule.setUnitVisionRangeModifier(v));
                return;
            case PlayerRules_Constants.RuleTypeId.TileVisionRangeModifier:
                openInt(rule.getTileVisionRangeModifier(), PlayerRules_Constants.TileVisionRangeModifier.MinLimit, PlayerRules_Constants.TileVisionRangeModifier.MaxLimit, v => rule.setTileVisionRangeModifier(v));
                return;
            case PlayerRules_Constants.RuleTypeId.AttackPowerModifier:
                openInt(rule.getAttackPowerModifier(), PlayerRules_Constants.AttackPowerModifier.MinLimit, PlayerRules_Constants.AttackPowerModifier.MaxLimit, v => rule.setAttackPowerModifier(v));
                return;
            case PlayerRules_Constants.RuleTypeId.DefenseModifier:
                openInt(rule.getDefenseModifier(), PlayerRules_Constants.DefenseModifier.MinLimit, PlayerRules_Constants.DefenseModifier.MaxLimit, v => rule.setDefenseModifier(v));
                return;
            case PlayerRules_Constants.RuleTypeId.LuckLowerLimit:
                openInt(rule.getLuckLowerLimit(), PlayerRules_Constants.Luck.MinLimit, Math.min(PlayerRules_Constants.Luck.MaxLimit, rule.getLuckUpperLimit()), v => rule.setLuckLowerLimit(v));
                return;
            case PlayerRules_Constants.RuleTypeId.LuckUpperLimit:
                openInt(rule.getLuckUpperLimit(), Math.max(PlayerRules_Constants.Luck.MinLimit, rule.getLuckLowerLimit()), PlayerRules_Constants.Luck.MaxLimit, v => rule.setLuckUpperLimit(v));
                return;
        }
    };

    const renderCell = (infoType: InfoRowType, playerIndex: number) => {
        const player = war.getPlayer(playerIndex);
        const isHiddenByFog = hasFog && !watcherTeams.has(player.getTeamIndex());
        const ruleType = _mapInfoToRuleType(infoType);

        if (ruleType != null) {
            const rule = warRuleCommonData?.getPlayerRuleList().find(v => v.getPlayerIndex() === playerIndex);
            if (rule == null) {
                return <span className="text-text-muted">--</span>;
            }
            let text = "--";
            let colorClass = "text-text-primary";
            switch (ruleType) {
                case PlayerRules_Constants.RuleTypeId.BannedUnitTypeArray: {
                    const count = rule.getBannedUnitTypeArray().length;
                    text = String(count);
                    colorClass = count > 0 ? "text-status-error" : "text-text-primary";
                    break;
                }
                case PlayerRules_Constants.RuleTypeId.InitialFund:
                    text = String(rule.getInitialFund());
                    colorClass = _getNumericDeltaClass(rule.getInitialFund(), PlayerRules_Constants.InitialFund.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.IncomeMultiplier:
                    text = String(rule.getIncomeMultiplier());
                    colorClass = _getNumericDeltaClass(rule.getIncomeMultiplier(), PlayerRules_Constants.IncomeMultiplier.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.MaxUnitsCount: {
                    const count = rule.getMaxUnitsCount();
                    text = count == null ? "--" : String(count);
                    colorClass = count != null ? "text-status-error" : "text-text-primary";
                    break;
                }
                case PlayerRules_Constants.RuleTypeId.EnergyAddPctOnCoBoard:
                    text = String(rule.getEnergyAddPctOnCoBoard());
                    colorClass = _getNumericDeltaClass(rule.getEnergyAddPctOnCoBoard(), PlayerRules_Constants.EnergyAddPctOnCoBoard.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.EnergyLossPctOnCoDie:
                    text = String(rule.getEnergyLossPctOnCoDie());
                    colorClass = _getNumericDeltaClass(rule.getEnergyLossPctOnCoDie(), PlayerRules_Constants.EnergyLossPctOnCoDie.Default, true);
                    break;
                case PlayerRules_Constants.RuleTypeId.EnergyGrowthMultiplier:
                    text = String(rule.getEnergyGrowthMultiplier());
                    colorClass = _getNumericDeltaClass(rule.getEnergyGrowthMultiplier(), PlayerRules_Constants.EnergyGrowthMultiplier.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.CanActivateCoSkill:
                    text = rule.getCanActivateCoSkill() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No);
                    colorClass = rule.getCanActivateCoSkill() ? "text-text-primary" : "text-status-error";
                    break;
                case PlayerRules_Constants.RuleTypeId.CanCoBoard:
                    text = rule.getCanCoBoard() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No);
                    colorClass = rule.getCanCoBoard() ? "text-text-primary" : "text-status-error";
                    break;
                case PlayerRules_Constants.RuleTypeId.CanUnitJoin:
                    text = rule.getCanUnitJoin() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No);
                    colorClass = rule.getCanUnitJoin() ? "text-text-primary" : "text-status-error";
                    break;
                case PlayerRules_Constants.RuleTypeId.MoveRangeModifier:
                    text = String(rule.getMoveRangeModifier());
                    colorClass = _getNumericDeltaClass(rule.getMoveRangeModifier(), PlayerRules_Constants.MoveRangeModifier.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.UnitVisionRangeModifier:
                    text = String(rule.getUnitVisionRangeModifier());
                    colorClass = _getNumericDeltaClass(rule.getUnitVisionRangeModifier(), PlayerRules_Constants.UnitVisionRangeModifier.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.TileVisionRangeModifier:
                    text = String(rule.getTileVisionRangeModifier());
                    colorClass = _getNumericDeltaClass(rule.getTileVisionRangeModifier(), PlayerRules_Constants.TileVisionRangeModifier.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.AttackPowerModifier:
                    text = String(rule.getAttackPowerModifier());
                    colorClass = _getNumericDeltaClass(rule.getAttackPowerModifier(), PlayerRules_Constants.AttackPowerModifier.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.DefenseModifier:
                    text = String(rule.getDefenseModifier());
                    colorClass = _getNumericDeltaClass(rule.getDefenseModifier(), PlayerRules_Constants.DefenseModifier.Default);
                    break;
                case PlayerRules_Constants.RuleTypeId.LuckLowerLimit:
                    text = String(rule.getLuckLowerLimit());
                    colorClass = _getNumericDeltaClass(rule.getLuckLowerLimit(), PlayerRules_Constants.Luck.DefaultLowerLimit);
                    break;
                case PlayerRules_Constants.RuleTypeId.LuckUpperLimit:
                    text = String(rule.getLuckUpperLimit());
                    colorClass = _getNumericDeltaClass(rule.getLuckUpperLimit(), gcData.getSystemCfg().getDefaultLuckUpperLimit());
                    break;
            }
            const clickable = canModifyRule || (ruleType === PlayerRules_Constants.RuleTypeId.BannedUnitTypeArray);
            return clickable ? (
                <button
                    type="button"
                    onClick={() => handleModifyRuleCell(rule, ruleType)}
                    className={cn(
                        "tw-tabular inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 font-mono text-xs hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                        colorClass,
                    )}
                >
                    <span>{text}</span>
                    {canModifyRule && <Pencil className="size-3 shrink-0 text-text-muted" aria-hidden="true" />}
                </button>
            ) : (
                <span className={cn("tw-tabular font-mono text-xs", colorClass)}>{text}</span>
            );
        }

        let displayText = "--";
        let colorClass = "text-text-primary";
        let showEdit = false;

        switch (infoType) {
            case InfoRowType.Player: {
                const uid = player.getUserId();
                displayText = uid == null
                    ? t(Lang_TextType.TextType.B0607)
                    : (nicknames.get(uid) ?? String(uid));
                showEdit = canModifyLive;
                break;
            }
            case InfoRowType.TeamIndex:
                displayText = Lang_Utils.getPlayerTeamName(player.getTeamIndex()) ?? Lang_Constants.UndefinedError;
                showEdit = canModifyLive;
                break;
            case InfoRowType.Co:
                displayText = gcData.getCoNameAndTierText(player.getCoId()) ?? Lang_Constants.UndefinedError;
                showEdit = canModifyLive;
                break;
            case InfoRowType.BannedCo: {
                const list = _getBannedCoCategoryIdArray(war, playerIndex);
                displayText = list == null ? "--" : String(list.length);
                showEdit = Boolean(list?.length);
                break;
            }
            case InfoRowType.Energy:
                displayText = String(player.getCoCurrentEnergy());
                showEdit = canModifyLive;
                break;
            case InfoRowType.CurrentFund:
                displayText = isHiddenByFog ? "????" : String(player.getFund());
                showEdit = canModifyLive;
                break;
            case InfoRowType.BuildingsAndIncome: {
                if (isHiddenByFog) {
                    displayText = "????";
                } else {
                    const tileMap = war.getTileMap();
                    displayText = `${tileMap.getTilesCountForPlayer(playerIndex)}, +${tileMap.getTotalIncomeForPlayer(playerIndex)}`;
                }
                break;
            }
            case InfoRowType.UnitsAndValue: {
                if (isHiddenByFog) {
                    displayText = "????";
                } else {
                    const stats = _getUnitsCountAndValue(war, playerIndex);
                    displayText = `${stats.count}, ${stats.value}`;
                }
                break;
            }
            case InfoRowType.TimeLimit: {
                const restTime = war.getBootRestTime(playerIndex);
                if (restTime != null) {
                    const params = war.getSettingsBootTimerParams();
                    const extra = params[0] === BootTimers_Constants.TimerTypeId.Incremental
                        ? `(+${params[2] * war.getUnitMap().getAllUnits().filter(v => v.getPlayerIndex() === playerIndex).length + (params[3] ?? 0)}s)`
                        : "";
                    displayText = `${Lang_Utils.getTimeDurationText2(restTime)}${extra}`;
                    colorClass = restTime >= 30 * 60
                        ? "text-text-primary"
                        : (restTime >= 5 * 60 ? "text-status-warning" : "text-status-error");
                }
                break;
            }
        }

        return showEdit ? (
            <button
                type="button"
                data-war-info-edit={`${infoType}-${playerIndex}`}
                onClick={() => handleModifyLiveCell(infoType, playerIndex)}
                className={cn(
                    "tw-tabular inline-flex max-w-full cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left font-mono text-xs hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    colorClass,
                )}
            >
                <span className="truncate">{displayText}</span>
                <Pencil className="size-3 shrink-0 text-text-muted" aria-hidden="true" />
            </button>
        ) : (
            <span className={cn("tw-tabular block truncate font-mono text-xs", colorClass)} title={displayText}>
                {displayText}
            </span>
        );
    };

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwWarInfoPanel"
            zClassName={WAR_DIALOG_Z_BASE}
            size="xl"
            className={playersCount > 4 && !isCompactHeader ? "max-w-6xl" : undefined}
            mobileVariant="fullscreen"
            title={titleText}
            bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
            headerActions={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-war-info-units="true"
                        aria-label={t(Lang_TextType.TextType.B0152)}
                        title={t(Lang_TextType.TextType.B0152)}
                        leftIcon={<Users className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={handleOpenUnits}
                        className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                    >
                        {isCompactHeader ? null : t(Lang_TextType.TextType.B0152)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-war-info-tiles="true"
                        aria-label={t(Lang_TextType.TextType.B1296)}
                        title={t(Lang_TextType.TextType.B1296)}
                        leftIcon={<BarChart3 className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={handleOpenTiles}
                        className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                    >
                        {isCompactHeader ? null : t(Lang_TextType.TextType.B1296)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-war-info-extra="true"
                        aria-label={t(Lang_TextType.TextType.B0223)}
                        title={t(Lang_TextType.TextType.B0223)}
                        leftIcon={<Info className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={handleOpenExtraInfo}
                        className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                    >
                        {isCompactHeader ? null : t(Lang_TextType.TextType.B0223)}
                    </Button>
                </>
            )}
            footer={tipsText.length > 0 ? (
                <div className="flex w-full items-center justify-between gap-3">
                    <p
                        data-war-info-tips="true"
                        className="flex min-w-0 flex-1 items-start gap-1.5 text-xs leading-snug text-text-secondary"
                    >
                        <Pencil className="mt-px size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                        <span>{tipsText}</span>
                    </p>
                    <Button type="button" variant="primary" className="shrink-0" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </div>
            ) : (
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="min-h-0 flex-1 overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-surface-2">
                        <tr className="border-b border-border-default">
                            <th className="sticky left-0 z-20 min-w-[9.5rem] bg-surface-2 px-3 py-2 font-semibold text-text-secondary">
                                {t(Lang_TextType.TextType.B0223)}
                            </th>
                            {playerIndexes.map(playerIndex => {
                                const player = war.getPlayer(playerIndex);
                                const skinId = ForceSkins_Utils.getFinalSkinId(war, playerIndex);
                                const skinVars = VisualAssets_ColorTokens.getForceSkinCssVars(skinId);
                                return (
                                    <th
                                        key={playerIndex}
                                        style={skinVars as CSSProperties}
                                        className={cn(
                                            "border-l border-border-subtle px-2 py-1.5",
                                            isCompactHeader ? "min-w-[8rem]" : "min-w-[9.5rem]",
                                        )}
                                    >
                                        <button
                                            type="button"
                                            data-war-info-player={playerIndex}
                                            onClick={() => {
                                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                                void openPanelOrLegacy("CommonCoListPanel", { war, playerIndex });
                                            }}
                                            className="flex w-full min-w-fit cursor-pointer items-center gap-2 rounded-control border-l-[3px] px-1.5 py-1 text-left hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                            style={{ borderLeftColor: "var(--tw-skin-border)" }}
                                        >
                                            <CoEyeThumbnail
                                                gameConfig={gcData}
                                                coId={player.getCoId()}
                                                skinId={skinId}
                                                isAlive={player.getAliveState() !== Players_Constants.AliveStateId.Dead}
                                                eyeHeight={isCompactHeader ? 22 : 30}
                                            />
                                            <span className="font-mono text-xs font-semibold text-text-primary">
                                                {`P${playerIndex}`}
                                            </span>
                                        </button>
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody>
                        {rowTypes.map((infoType, rowIdx) => (
                            <tr
                                key={infoType}
                                className={cn(
                                    "border-b border-border-subtle",
                                    rowIdx % 2 === 0 ? "bg-surface-1/40" : "bg-transparent",
                                )}
                            >
                                <td
                                    className={cn(
                                        "sticky left-0 z-[5] px-3 py-1.5 font-medium text-text-secondary",
                                        rowIdx % 2 === 0 ? "bg-surface-1" : "bg-surface-3",
                                    )}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="whitespace-normal break-words">{_getRowLabel(infoType)}</span>
                                        {infoType === InfoRowType.BannedCo && (
                                            <button
                                                type="button"
                                                aria-label={t(Lang_TextType.TextType.B0403)}
                                                onClick={handleShowAllBannedCos}
                                                className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                            >
                                                <HelpCircle className="size-3.5" aria-hidden="true" />
                                            </button>
                                        )}
                                    </div>
                                </td>
                                {playerIndexes.map(playerIndex => (
                                    <td
                                        key={playerIndex}
                                        className="border-l border-border-subtle px-2 py-1.5 align-middle"
                                    >
                                        {renderCell(infoType, playerIndex)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </WarDialogOverlay>
    );
}
