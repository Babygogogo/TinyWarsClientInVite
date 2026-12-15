import {
    HalfwayReplayWar_Model_HrwWar,
    Helpers_Misc,
    MapEditor_Models_MeHelpers,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwWar,
    Players_Constants,
    Players_Player,
    ReplayWar_Model_RwWar,
    SinglePlayerWars_War,
    TestWar_Model_TwWar,
    Users_Model,
    Utils_ClientErrorCode,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
} from "../internal.ts";

import type { SerialPlayer } from "../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import { SerialPlayerManager } from "../proto/schema/CommonProto/WarSerialization/SerialPlayerManager.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export class PlayerManager {
    private readonly _players                    = new Map<number, Players_Player.Player>();
    private _war?                       : BaseWar_Model_War.War;
    private _watcherTeamIndexesForHrw?  : Set<number>;

    public init(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayerManager>, gameConfig: GameConfigs_GameConfig.GameConfig): void {
        if (data == null) {
            throw Helpers_Misc.newError(`Empty data.`, Utils_ClientErrorCode.ClientErrorCode.BwPlayerManager_Init_00);
        }

        const playerArray = data.getPlayers();
        if ((!playerArray)                                              ||
            (playerArray.length < 3)                                    ||
            (playerArray.length > Players_Constants.PlayerIndex.Max + 1)
        ) {
            throw Helpers_Misc.newError(`Invalid playerArray.`, Utils_ClientErrorCode.ClientErrorCode.BwPlayerManager_Init_01);
        }

        const newPlayerMap  = new Map<number, Players_Player.Player>();
        const skinIdSet     = new Set<number>();
        for (const playerData of playerArray) {
            const playerIndex = playerData.getPlayerIndex();
            if (newPlayerMap.has(playerIndex)) {
                throw Helpers_Misc.newError(`Invalid playerIndex: ${playerIndex}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayerManager_Init_02);
            }

            const skinId = playerData.getUnitAndTileSkinId();
            if (skinIdSet.has(skinId)) {
                throw Helpers_Misc.newError(`Invalid skinId: ${skinId}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayerManager_Init_03);
            }
            skinIdSet.add(skinId);

            const player = new Players_Player.Player();
            player.init(playerData, gameConfig, false);

            newPlayerMap.set(playerIndex, player);
        }

        if (!newPlayerMap.has(Players_Constants.PlayerIndex.Neutral)) {
            throw Helpers_Misc.newError(`No WarNeutralPlayerIndex.`, Utils_ClientErrorCode.ClientErrorCode.BwPlayerManager_Init_04);
        }

        for (const [playerIndex] of newPlayerMap) {
            if ((playerIndex > Players_Constants.PlayerIndex.Neutral) && (!newPlayerMap.has(playerIndex - 1))) {
                throw Helpers_Misc.newError(`Non-continuous`, Utils_ClientErrorCode.ClientErrorCode.BwPlayerManager_Init_05);
            }
        }

        if ((newPlayerMap.size < 3) || (newPlayerMap.size > Players_Constants.PlayerIndex.Max + 1)) {
            throw Helpers_Misc.newError(`Invalid playersCount: ${newPlayerMap.size}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayerManager_Init_06);
        }

        const playerMap = this.getAllPlayersDict();
        playerMap.clear();
        for (const [playerIndex, player] of newPlayerMap) {
            playerMap.set(playerIndex, player);
        }
    }
    public fastInit(data: SerialPlayerManager, gameConfig: GameConfigs_GameConfig.GameConfig): void {
        for (const playerData of data ? data.getPlayers() : []) {
            const playerIndex   = playerData.getPlayerIndex();
            const player        = this.getPlayer(playerIndex);
            player.init(playerData, gameConfig, false);
        }
    }
    public initWatcherTeamIndexesForHrw(warData: SerialWar): void {
        const teamIndexes = new Set<number>();
        for (const data of warData.getExecutedOperationManager()?.getHalfwayReplayOperationArray() ?? []) {
            teamIndexes.add(data.getTeamIndex());
        }
        this._watcherTeamIndexesForHrw = teamIndexes;
    }

    public startRunning(war: BaseWar_Model_War.War): void {
        this._setWar(war);
        for (const [, player] of this._players) {
            player.startRunning(war);
        }
    }

    public serialize(): SerialPlayerManager {
        const players: SerialPlayer[] = [];
        for (const [, player] of this.getAllPlayersDict()) {
            players.push(player.serialize());
        }

        return SerialPlayerManager.fromJson({
            players : players.map(v => v.toJson()),
        });
    }
    public serializeForTeamIndexes(teamIndexes: Set<number>): SerialPlayerManager {
        const players: SerialPlayer[] = [];
        for (const [, player] of this.getAllPlayersDict()) {
            players.push(player.serializeForTeamIndexes(teamIndexes));
        }

        return SerialPlayerManager.fromJson({
            players : players.map(v => v.toJson()),
        });
    }
    public serializeForCreateSfw(): SerialPlayerManager {
        const war = this._getWar();
        if (war instanceof MapEditor_Models_MeWar.MeWar) {
            const maxPlayerIndex    = war.getField().getMaxPlayerIndex();
            const players           : SerialPlayer[] = [];
            for (let playerIndex = Players_Constants.PlayerIndex.Neutral; playerIndex <= maxPlayerIndex; ++playerIndex) {
                players.push(MapEditor_Models_MeHelpers.createDefaultISerialPlayer(playerIndex));
            }

            return SerialPlayerManager.fromJson({
                players : players.map(v => v.toJson()),
            });

        } else {
            const players: SerialPlayer[] = [];
            for (const [, player] of this.getAllPlayersDict()) {
                players.push(player.serializeForCreateSfw());
            }

            return SerialPlayerManager.fromJson({
                players : players.map(v => v.toJson()),
            });
        }
    }
    public serializeForCreateMfr(): SerialPlayerManager {
        const war = this._getWar();
        if (war instanceof MapEditor_Models_MeWar.MeWar) {
            const maxPlayerIndex    = war.getField().getMaxPlayerIndex();
            const players           : SerialPlayer[] = [];
            for (let playerIndex = Players_Constants.PlayerIndex.Neutral; playerIndex <= maxPlayerIndex; ++playerIndex) {
                players.push(this.getPlayer(playerIndex).serializeForCreateMfr());
            }

            return SerialPlayerManager.fromJson({
                players : players.map(v => v.toJson()),
            });

        } else {
            const players: SerialPlayer[] = [];
            for (const [, player] of this.getAllPlayersDict()) {
                players.push(player.serializeForCreateMfr());
            }

            return SerialPlayerManager.fromJson({
                players : players.map(v => v.toJson()),
            });
        }
    }

    private _setWar(war: BaseWar_Model_War.War): void {
        this._war = war;
    }
    protected _getWar(): BaseWar_Model_War.War {
        return Helpers_Misc.getExisted(this._war);
    }

    ////////////////////////////////////////////////////////////////////////////////
    // The other public functions.
    ////////////////////////////////////////////////////////////////////////////////
    public checkHasPlayer(playerIndex: number): boolean {
        return this._players.has(playerIndex);
    }
    public getPlayer(playerIndex: number): Players_Player.Player {
        return Helpers_Misc.getExisted(this._players.get(playerIndex));
    }
    public getAllPlayersDict(): Map<number, Players_Player.Player> {
        return this._players;
    }
    /** 返回结果已按playerIndex排序 */
    public getAllPlayers(includeNeutral = true): Players_Player.Player[] {
        const players: Players_Player.Player[] = [];
        for (const [playerIndex, player] of this.getAllPlayersDict()) {
            if ((includeNeutral) || (playerIndex !== Players_Constants.PlayerIndex.Neutral)) {
                players.push(player);
            }
        }
        return players.sort((v1, v2) => v1.getPlayerIndex() - v2.getPlayerIndex());
    }

    public getPlayerByUserId(userId: number): Players_Player.Player | null {
        for (const [, player] of this._players) {
            if (player.getUserId() === userId) {
                return player;
            }
        }
        return null;
    }

    public getPlayerLoggedIn(): Players_Player.Player | null {
        const userId = Helpers_Misc.getExisted(Users_Model.getSelfUserId());
        for (const [, player] of this.getAllPlayersDict()) {
            if (player.getUserId() === userId) {
                return player;
            }
        }

        return null;
    }
    public getPlayerIndexLoggedIn(): number | null {
        return this.getPlayerLoggedIn()?.getPlayerIndex() ?? null;
    }

    public getPlayerInTurn(): Players_Player.Player {
        return this.getPlayer(this._getWar().getPlayerIndexInTurn());
    }

    public getHumanPlayers(): Players_Player.Player[] {
        const players: Players_Player.Player[] = [];
        for (const [, player] of this.getAllPlayersDict()) {
            if (player.getUserId() != null) {
                players.push(player);
            }
        }
        return players;
    }

    public getTeamIndex(playerIndex: number): number {
        return this.getPlayer(playerIndex).getTeamIndex();
    }
    public getTeamIndexSet(playerIndexArray: number[]): Set<number> {
        return new Set(playerIndexArray.map(v => this.getTeamIndex(v)));
    }
    public getAllTeamIndexes(includeNeutral: boolean): Set<number> {
        return new Set([...this._players.values()].filter(v => (includeNeutral) || (!v.checkIsNeutral())).map(v => v.getTeamIndex()));
    }

    public getPlayerIndexesInTeam(teamIndex: number): number[] {
        const playerIndexes: number[] = [];
        for (const [playerIndex, player] of this._players) {
            if (player.getTeamIndex() === teamIndex) {
                playerIndexes.push(playerIndex);
            }
        }
        return playerIndexes;
    }
    public getPlayerIndexesInTeams(teamIndexes: Set<number>): Set<number> {
        const playerIndexes = new Set<number>();
        for (const [playerIndex, player] of this._players) {
            if (teamIndexes.has(player.getTeamIndex())) {
                playerIndexes.add(playerIndex);
            }
        }
        return playerIndexes;
    }

    public getTotalPlayersCount(includeNeutral: boolean): number {
        return includeNeutral ? this._players.size : this._players.size - 1;
    }
    public getPlayerIndexArray(startingPlayerIndex: number, includeNeutral: boolean): number[] {
        const playersCountUnneutral = this.getTotalPlayersCount(false);
        const playerIndexList       : number[] = [];
        for (let playerIndex = Math.max(startingPlayerIndex, includeNeutral ? Players_Constants.PlayerIndex.Neutral : Players_Constants.PlayerIndex.First); playerIndex <= playersCountUnneutral; ++playerIndex) {
            playerIndexList.push(playerIndex);
        }
        for (let playerIndex = includeNeutral ? Players_Constants.PlayerIndex.Neutral : Players_Constants.PlayerIndex.First; playerIndex < startingPlayerIndex; ++playerIndex) {
            playerIndexList.push(playerIndex);
        }

        return playerIndexList;
    }

    public getAlivePlayersCount(includeNeutral: boolean): number {
        let count = 0;
        for (const [playerIndex, player] of this._players) {
            if ((player.getAliveState() !== Players_Constants.AliveStateId.Dead)                          &&
                ((includeNeutral) || (playerIndex !== Players_Constants.PlayerIndex.Neutral))
            ) {
                ++count;
            }
        }
        return count;
    }

    public getAliveOrDyingTeamsCount(includeNeutral: boolean): number {
        const teamIndexes = new Set<number>();
        for (const [playerIndex, player] of this._players) {
            const aliveState = player.getAliveState();
            if (((aliveState === Players_Constants.AliveStateId.Alive) || (aliveState === Players_Constants.AliveStateId.Dying))   &&
                ((includeNeutral) || (playerIndex !== Players_Constants.PlayerIndex.Neutral))
            ) {
                teamIndexes.add(player.getTeamIndex());
            }
        }
        return teamIndexes.size;
    }

    public getAliveTeamIndexes(includeNeutral: boolean, ignoredPlayerIndex?: number): Set<number> {
        const indexes = new Set<number>();
        for (const [playerIndex, player] of this._players) {
            if ((player.getAliveState() !== Players_Constants.AliveStateId.Dead)  &&
                (playerIndex !== ignoredPlayerIndex)                &&
                ((includeNeutral) || (playerIndex !== 0))
            ) {
                const teamIndex = player.getTeamIndex();
                if (teamIndex == null) {
                    throw Helpers_Misc.newError(`BwPlayerManager.getAliveTeamIndexes() empty teamIndex.`);
                } else {
                    indexes.add(teamIndex);
                }
            }
        }
        return indexes;
    }

    public checkIsSameTeam(playerIndex1: number, playerIndex2: number): boolean {
        const p1 = this._players.get(playerIndex1);
        const p2 = this._players.get(playerIndex2);
        return (p1 != null) && (p2 != null) && (p1.getTeamIndex() === p2.getTeamIndex());
    }

    public forEachPlayer(includeNeutral: boolean, func: (p: Players_Player.Player) => void): void {
        for (const [playerIndex, player] of this._players) {
            if ((includeNeutral) || (playerIndex !== 0)) {
                func(player);
            }
        }
    }

    public checkHasAliveWatcherTeam(watcherUserId: number): boolean {
        for (const [playerIndex, player] of this._players) {
            if ((playerIndex !== Players_Constants.PlayerIndex.Neutral) &&
                (player.getAliveState() !== Players_Constants.AliveStateId.Dead)
            ) {
                if ((player.getUserId() === watcherUserId) || (player.getWatchOngoingSrcUserIds().has(watcherUserId))) {
                    return true;
                }
            }
        }
        return false;
    }

    public getWatcherTeamIndexesForSelf(): Set<number> {
        const war = this._getWar();
        if (war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar) {
            return Helpers_Misc.getExisted(this._watcherTeamIndexesForHrw, Utils_ClientErrorCode.ClientErrorCode.HrwPlayerManager_GetAliveWatcherTeamIndexesForSelf_00);

        } else if (war instanceof MapEditor_Models_MeWar.MeWar) {
            return this.getAliveTeamIndexes(false);

        } else if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
            const watcherUserId = Helpers_Misc.getExisted(Users_Model.getSelfUserId());
            const indexes       = new Set<number>();
            this.forEachPlayer(false, player => {
                if ((player.getUserId() === watcherUserId)                  ||
                    (player.getWatchOngoingSrcUserIds().has(watcherUserId))
                ) {
                    indexes.add(player.getTeamIndex());
                }
            });

            return indexes;

        } else if (war instanceof ReplayWar_Model_RwWar.RwWar) {
            return this.getAliveTeamIndexes(false);

        } else if (war instanceof SinglePlayerWars_War.War) {
            const humanPlayers = this.getHumanPlayers();
            if (!humanPlayers.length) {
                return this.getAliveTeamIndexes(false);
            } else {
                // return this.getAliveWatcherTeamIndexes(UserModel.getSelfUserId());
                const player = this.getPlayerInTurn();
                if (player.getUserId() != null) {
                    return new Set<number>([player.getTeamIndex()]);
                } else {
                    const teamIndexes = new Set<number>();
                    for (const p of humanPlayers) {
                        const teamIndex = p.getTeamIndex();
                        teamIndexes.add(teamIndex);
                    }
                    if (teamIndexes.size <= 1) {
                        return teamIndexes;
                    } else {
                        return new Set<number>();
                    }
                }
            }

        } else if (war instanceof TestWar_Model_TwWar.TwWar) {
            return new Set();

        } else {
            throw Helpers_Misc.newError(`Invalid war.`);
        }
    }

    public getWatchDstTeamIndexes(watchSrcUserId: number): Set<number> {
        const dstTeamIndexes = new Set<number>();
        for (const [, player] of this.getAllPlayersDict()) {
            if (player.checkIsNeutral()) {
                continue;
            }

            if ((player.getUserId() == watchSrcUserId)                  ||
                (player.getWatchOngoingSrcUserIds().has(watchSrcUserId))
            ) {
                dstTeamIndexes.add(player.getTeamIndex());
            }
        }

        return dstTeamIndexes;
    }
    public getWatchDstTeamIndexesForEachUser(): Map<number, Set<number>> {
        const result = new Map<number, Set<number>>();
        for (const [, player] of this.getAllPlayersDict()) {
            if (player.checkIsNeutral()) {
                continue;
            }

            {
                const userId = player.getUserId();
                if ((userId != null) && (!result.has(userId))) {
                    result.set(userId, this.getWatchDstTeamIndexes(userId));
                }
            }

            for (const userId of player.getWatchOngoingSrcUserIds()) {
                if (!result.has(userId)) {
                    result.set(userId, this.getWatchDstTeamIndexes(userId));
                }
            }
        }

        return result;
    }
}
