import { useEffect, useMemo, useState } from "react";
import {
    AppSessions_WarHudStore,
    ForceSkins_Utils,
    Lobby_BadgeController,
    Lobby_BadgeStore,
    Notifications_Dispatcher,
    Players_Constants,
    Timer_TimerModel,
    Users_Model,
    VisualAssets_ColorTokens,
    type BaseWar_Model_War,
    type CoSkills_Constants,
    type Notifications_Mapping,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import type { SupportedActiveWarEntry } from "./warHudActions.ts";

export interface WarPlayerRowData {
    readonly playerIndex: number;
    readonly teamIndex: number;
    readonly userId: number | null;
    readonly coId: number;
    readonly skinId: number;
    readonly isAlive: boolean;
    readonly isInTurn: boolean;
    readonly nickname: string;
    readonly onlineStateId: VisualAssets_ColorTokens.OnlineStateId | null;
    readonly fund: number | null;
    readonly income: number | null;
    readonly isFundHiddenByFog: boolean;
    readonly coEnergy: number;
    readonly coPowerEnergy: number | null;
    readonly coSuperPowerEnergy: number | null;
    readonly coZoneRadius: number;
    readonly coEnergyType: number;
    readonly coUsingSkillType: CoSkills_Constants.SkillTypeId;
    readonly unitCount: number;
    readonly unitValue: number;
    readonly tileCount: number;
}

const _warHudStoreAdapter = {
    getSnapshot: () => AppSessions_WarHudStore.getSnapshot(),
    subscribe: (listener: AppSessions_WarHudStore.WarHudListener) => AppSessions_WarHudStore.subscribe(listener),
};

const _badgeStoreAdapter = {
    getSnapshot: () => Lobby_BadgeStore.getSnapshot(),
    subscribe: (listener: Lobby_BadgeStore.LobbyBadgeListener) => Lobby_BadgeStore.subscribe(listener),
};

export function useWarChatUnread(): boolean {
    return useExternalStoreSelector(_badgeStoreAdapter, s => s.hasUnreadChat);
}

export function useWarMenuRedDot(entry: SupportedActiveWarEntry | null): boolean {
    const warId = entry?.kind === "MultiPlayerWar" ? (entry.war.getWarId() ?? 0) : 0;
    const badgeSnapshot = useExternalStoreSelector(_badgeStoreAdapter, s => s);

    useEffect(() => {
        if (entry?.kind === "MultiPlayerWar") {
            void Lobby_BadgeController.ensureHydrated();
        }
    }, [entry?.kind, warId]);

    if (entry?.kind !== "MultiPlayerWar") {
        return false;
    }
    return Lobby_BadgeStore.selectIsRedForAllMyWars(badgeSnapshot, [warId])
        || badgeSnapshot.server.watchRequestedWarIdArray.includes(warId);
}

export function useWarSpriteSyncRevision(war: BaseWar_Model_War.War | null): number {
    const hudRevision = useExternalStoreSelector(_warHudStoreAdapter, s => s.revision);
    const [transformRevision, setTransformRevision] = useState(0);

    useEffect(() => {
        if (war == null) {
            return;
        }
        return Notifications_Dispatcher.addEventListener(
            "BwBoardViewTransformChanged",
            (data: Notifications_Mapping.Mapping["BwBoardViewTransformChanged"]) => {
                if (data?.war === war) {
                    setTransformRevision(prev => prev + 1);
                }
            },
        );
    }, [war]);

    return hudRevision + transformRevision;
}

export function useMpwTalentDrawAutoOpen(
    entry: SupportedActiveWarEntry | null,
    waitingRef: { current: boolean },
): void {
    useEffect(() => {
        if (entry?.kind !== "MultiPlayerWar") {
            waitingRef.current = false;
            return;
        }
        const war = entry.war;
        return Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "BwPlayerTalentDrawChanged",
                    callback: () => {
                        if (!war.getIsRunning() || !waitingRef.current) {
                            return;
                        }
                        const playerInTurn = war.getPlayerInTurn();
                        if (
                            (playerInTurn.getPlayerIndex() === war.getPlayerIndexLoggedIn())
                            && (playerInTurn.getUserId() === Users_Model.getSelfUserId())
                            && (playerInTurn.getActiveTalentDraw() != null)
                        ) {
                            waitingRef.current = false;
                            void openPanelOrLegacyUnsafe("BwTalentDrawPanel", { war });
                        }
                    },
                },
                {
                    type: "BwTurnPhaseCodeChanged",
                    callback: () => {
                        waitingRef.current = false;
                    },
                },
                {
                    type: "BwPlayerIndexInTurnChanged",
                    callback: () => {
                        waitingRef.current = false;
                    },
                },
            ],
            null,
        );
    }, [entry, waitingRef]);
}

function _computeUnitCountAndValue(war: BaseWar_Model_War.War, playerIndex: number): { count: number; value: number } {
    const unitMap = war.getUnitMap();
    let count = 0;
    let value = 0;
    for (const unit of unitMap.getAllUnitsOnMap()) {
        if (unit.getPlayerIndex() !== playerIndex) {
            continue;
        }
        ++count;
        value += Math.floor(unit.getProductionFinalCost() * unit.getNormalizedCurrentHp() / unit.getNormalizedMaxHp());
        for (const loadedUnit of unitMap.getUnitsLoadedByLoader(unit, true)) {
            ++count;
            value += Math.floor(loadedUnit.getProductionFinalCost() * loadedUnit.getNormalizedCurrentHp() / loadedUnit.getNormalizedMaxHp());
        }
    }
    return { count, value };
}

export function useWarPlayersData(
    entry: SupportedActiveWarEntry | null,
    hudRevision: number,
    isPlayersPopoverOpen: boolean,
): readonly WarPlayerRowData[] {
    const { languageType } = useLang();
    const [nicknames, setNicknames] = useState<ReadonlyMap<number, string>>(() => new Map());
    const [onlineTick, setOnlineTick] = useState(0);

    const war = entry?.war ?? null;

    // Fetch nicknames for all human players in the war.
    useEffect(() => {
        if (war == null) {
            return;
        }
        let cancelled = false;
        const players = war.getPlayerManager().getAllPlayers(false);
        const userIds = Array.from(new Set(
            players
                .map(p => p.getUserId())
                .filter((id): id is number => id != null),
        ));
        if (userIds.length === 0) {
            return;
        }
        void Promise.all(
            userIds.map(async uid => {
                const name = await Users_Model.getUserNickname(uid).catch(() => null);
                return [uid, name ?? `User ${uid}`] as const;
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
    }, [war]);

    // Subscribe to online state updates & refresh periodically in MPW.
    useEffect(() => {
        if (entry?.kind !== "MultiPlayerWar") {
            return;
        }
        const mpwWar = entry.war;
        const unsubOnline = Users_Model.UserOnlineStateResource.subscribeAll(cacheKey => {
            if (typeof cacheKey === "number") {
                const snap = Users_Model.UserOnlineStateResource.getSnapshot(cacheKey);
                if (!snap.isFetching && (snap.status === "ready")) {
                    setOnlineTick(prev => prev + 1);
                }
            }
        });
        const refreshTurnPlayer = (): void => {
            const uid = mpwWar.getPlayerInTurn().getUserId();
            if ((uid != null) && (uid !== Users_Model.getSelfUserId())) {
                void Users_Model.getUserOnlineState(uid);
            }
        };
        refreshTurnPlayer();
        const unsubTick = Notifications_Dispatcher.addEventListener("TimeTick", () => {
            const serverTs = Timer_TimerModel.getServerTimestamp();
            if (serverTs % 10 === 0) {
                refreshTurnPlayer();
            }
            if (isPlayersPopoverOpen && (serverTs % 60 === 0)) {
                for (const p of mpwWar.getPlayerManager().getAllPlayers(false)) {
                    const uid = p.getUserId();
                    if ((uid != null) && (uid !== Users_Model.getSelfUserId())) {
                        void Users_Model.getUserOnlineState(uid);
                    }
                }
            }
        });
        return () => {
            unsubOnline();
            unsubTick();
        };
    }, [entry, isPlayersPopoverOpen]);

    return useMemo<readonly WarPlayerRowData[]>(() => {
        void hudRevision;
        void onlineTick;
        void languageType;
        if (entry == null) {
            return [];
        }
        const activeWar = entry.war;
        const isReplay = (entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar");
        const isFullReplay = entry.kind === "ReplayWar";
        const hasFog = activeWar.getFogMap().checkHasFogCurrently();
        const watcherTeams = activeWar.getPlayerManager().getWatcherTeamIndexesForSelf();
        const playerIndexInTurn = activeWar.getPlayerIndexInTurn();
        const tileMap = activeWar.getTileMap();
        const selfUserId = Users_Model.getSelfUserId();
        const serverTs = Timer_TimerModel.getServerTimestamp();

        const rows: WarPlayerRowData[] = [];
        for (const player of activeWar.getPlayerManager().getAllPlayers(false)) {
            const playerIndex = player.getPlayerIndex();
            const teamIndex = player.getTeamIndex();
            const userId = player.getUserId() ?? null;
            const isFundHiddenByFog = !isFullReplay && hasFog && !watcherTeams.has(teamIndex);
            const unitStats = isReplay
                ? _computeUnitCountAndValue(activeWar, playerIndex)
                : { count: 0, value: 0 };

            let onlineStateId: VisualAssets_ColorTokens.OnlineStateId | null = null;
            if (entry.kind === "MultiPlayerWar") {
                if ((userId == null) || (userId === selfUserId)) {
                    onlineStateId = "online";
                } else {
                    const cached = Users_Model.UserOnlineStateResource.getSnapshot(userId);
                    onlineStateId = VisualAssets_ColorTokens.getOnlineStateId(cached.data ?? null, serverTs);
                }
            }

            rows.push({
                playerIndex,
                teamIndex,
                userId,
                coId: player.getCoId(),
                skinId: ForceSkins_Utils.getFinalSkinId(activeWar, playerIndex),
                isAlive: player.getAliveState() !== Players_Constants.AliveStateId.Dead,
                isInTurn: playerIndex === playerIndexInTurn,
                nickname: userId != null ? (nicknames.get(userId) ?? `User ${userId}`) : "",
                onlineStateId,
                fund: isFundHiddenByFog ? null : player.getFund(),
                income: isFundHiddenByFog ? null : tileMap.getTotalIncomeForPlayer(playerIndex),
                isFundHiddenByFog,
                coEnergy: player.getCoCurrentEnergy(),
                coPowerEnergy: player.getCoPowerEnergy() ?? null,
                coSuperPowerEnergy: player.getCoSuperPowerEnergy() ?? null,
                coZoneRadius: player.getCoZoneRadius(),
                coEnergyType: player.getCoEnergyType(),
                coUsingSkillType: player.getCoUsingSkillType(),
                unitCount: unitStats.count,
                unitValue: unitStats.value,
                tileCount: tileMap.getTilesCountForPlayer(playerIndex),
            });
        }

        // Order active player first, then remaining in turn order (matches legacy Mpw/SpwTopPanel).
        const ordered: WarPlayerRowData[] = [];
        const current = rows.find(r => r.playerIndex === playerIndexInTurn);
        if (current != null) {
            ordered.push(current);
        }
        for (const row of rows) {
            if (row.playerIndex > playerIndexInTurn) {
                ordered.push(row);
            }
        }
        for (const row of rows) {
            if (row.playerIndex < playerIndexInTurn) {
                ordered.push(row);
            }
        }
        return ordered;
    }, [entry, hudRevision, nicknames, onlineTick, languageType]);
}
