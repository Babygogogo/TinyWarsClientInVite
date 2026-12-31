import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    AuxiliaryTypes_GridIndex,
    AuxiliaryTypes_MapSize,
    AuxiliaryTypes_VisibleThings,
    BaseWar_Model_BwCommonSettingManager,
    BaseWar_Model_BwDrawVoteManager,
    BaseWar_Model_BwWarStatisticsManager,
    BootTimers_Constants,
    Campaigns_Wars_War,
    Fields_Field,
    FogMaps_FogMap,
    HalfwayReplayWar_Model_HrwWar,
    Helpers_Misc,
    Lang_Constants, Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwWar,
    NormalMap_Model_NormalMapModel,
    Notifications_Dispatcher,
    Players_Constants,
    Players_Player,
    Players_PlayerManager,
    Players_Utils_Common,
    RandomNumbers_Manager,
    ReplayWar_Model_RwWar,
    RogueLike_War,
    SingleCustomWars_War,
    SingleFreeWars_War,
    SinglePlayerWars_War,
    SingleRankedWars_War,
    Sounds_SoundPlayer,
    TaskObjectives_Manager,
    TestWar_Model_TwWar,
    Timer_TimerModel,
    Turns_Manager,
    UiBridges_BoardViewFactory,
    Units_Constants,
    Units_Unit,
    Units_Utils_Common,
    Users_Model,
    Users_Utils,
    Utils_ClientErrorCode,
    Visibilities_Constants,
    Visibilities_Utils,
    WarOperations_ExecutedWarOpManager,
    WarTypes_Constants,
    Weathers_Manager,
    type ActionPlanners_IActionPlanner,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_BwCursor,
    type BaseWar_Model_BwGridVisualEffect,
    type GameConfigs_GameConfig,
    type Tiles_TileMap,
    type Turns_Constants,
    type Units_UnitMap,
    type WarEvents_Manager,
} from "../../internal.ts";

import { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { MovingUnitAndPath } from "../../proto/schema/CommonProto/Structure/MovingUnitAndPath.ts";
import type { InstanceWarRule } from "../../proto/schema/CommonProto/WarRule/InstanceWarRule.ts";
import { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export type DamagePreviewSettings = {
    isEnabled   : boolean;
    settings    : {
        playerIndex             : number;
        isForcedInCoZone        : boolean;
        extraCommandTowerCount  : number;
    }[];
};

export abstract class War {
    private readonly _weatherManager        : Weathers_Manager.Manager;
    private readonly _field                 : Fields_Field.Field;
    private readonly _turnManager           = new Turns_Manager.Manager();
    private readonly _executedActionManager = new WarOperations_ExecutedWarOpManager.ExecutedWarOpManager();
    private readonly _randomNumberManager   = new RandomNumbers_Manager.Manager();
    private readonly _drawVoteManager       = new BaseWar_Model_BwDrawVoteManager.BwDrawVoteManager();
    private readonly _taskObjectiveManager  = new TaskObjectives_Manager.Manager();
    private readonly _warStatisticsManager  = new BaseWar_Model_BwWarStatisticsManager.BwWarStatisticsManager();
    private readonly _commonSettingManager  = new BaseWar_Model_BwCommonSettingManager.BwCommonSettingManager();
    private readonly _playerManager         = new Players_PlayerManager.PlayerManager();

    private _view                   : UiBridges_BoardViewFactory.IBoardWarView | undefined;

    private _gameConfig             : GameConfigs_GameConfig.GameConfig | null = null;
    private _warId                  : number | null = null;
    private _warType                = WarTypes_Constants.WarTypeId.Undefined;
    private _isRunning              = false;
    private _isExecutingAction      = false;
    private _isEnded                = false;
    private _isViewingWarInfo       = false;
    private _overridingBgmCode      : number | null = null;

    protected constructor(isNeedView: boolean) {
        this._weatherManager    = new Weathers_Manager.Manager(isNeedView);
        this._field             = new Fields_Field.Field(isNeedView);

        if (isNeedView) {
            this._setView(UiBridges_BoardViewFactory.requireFactory().createWarView());
        }
    }

    private readonly _damagePreviewSettings  : DamagePreviewSettings = {
        isEnabled : false,
        settings  : [],
    };

    public abstract init(data: SerialWar, gameConfig: GameConfigs_GameConfig.GameConfig): void;
    public abstract getNormalMapId(): number | null;
    public abstract getCanCheat(): boolean;
    public abstract getShouldSerializeFullInfoForFreeModeGames(): boolean;
    public abstract getWarEventManager(): WarEvents_Manager.Manager;
    public abstract getBootRestTime(playerIndex: number): number | null;
    public abstract getSettingsBootTimerParams(): number[];
    public abstract updateTilesAndUnitsOnVisibilityChanged(isFastExecute: boolean): void;

    protected _baseInit(data: SerialWar, gameConfig: GameConfigs_GameConfig.GameConfig, warType: WarTypes_Constants.WarTypeId): void {
        const settingsForCommon = Helpers_Misc.getExisted(data.getSettingsForCommon(), Utils_ClientErrorCode.ClientErrorCode.BwWar_BaseInit_00);
        const configVersion     = Helpers_Misc.getExisted(settingsForCommon.getConfigVersion(), Utils_ClientErrorCode.ClientErrorCode.BwWar_BaseInit_01);
        if (configVersion !== gameConfig.getVersion()) {
            throw Helpers_Misc.newError(`Invalid configVersion: ${configVersion}`, Utils_ClientErrorCode.ClientErrorCode.BwWar_BaseInit_02);
        }

        this._setGameConfig(gameConfig);
        this.getWeatherManager().init(data.getWeatherManager());
        this.getDrawVoteManager().init(data.getPlayerManager(), data.getRemainingVotesForDraw(), data.getDrawVoteManager());

        const mapSize = AuxiliaryTypes_MapSize.MapSize.createWithSerialTileMap(data.getField()?.getTileMap());
        if (!mapSize.checkIsValid()) {
            throw Helpers_Misc.newError(`Invalid mapSize: ${JSON.stringify(mapSize)}`, Utils_ClientErrorCode.ClientErrorCode.BwWar_BaseInit_03);
        }

        if (warType === WarTypes_Constants.WarTypeId.Undefined) {
            throw Helpers_Misc.newError(`Invalid warType: ${warType}`, Utils_ClientErrorCode.ClientErrorCode.BwWar_BaseInit_04);
        }

        this._setWarType(warType);
        this.getCommonSettingManager().init({
            settings              : settingsForCommon,
            warType               : warType,
            mapSize               : mapSize,
            playersCountUnneutral : Players_Utils_Common.getPlayersCountUnneutral(data.getPlayerManager()),
            gameConfig            : gameConfig,
        });

        const instanceWarRule = settingsForCommon.getInstanceWarRule();
        this.getWarEventManager().init(data.getWarEventManager(), instanceWarRule?.getWarEventFullData());
        this.getRandomNumberManager().init({
            initialState : data.getSeedRandomInitialState(),
            currentState : data.getSeedRandomCurrentState(),
        });
        this.getExecutedOperationManager().init(data.getExecutedOperationManager());

        const playerManager = this.getPlayerManager();
        playerManager.init(data.getPlayerManager(), gameConfig);

        const playersCountUnneutral = playerManager.getTotalPlayersCount(false);
        const turnManagerData       = Helpers_Misc.getExisted(data.getTurnManager(), Utils_ClientErrorCode.ClientErrorCode.BwWar_BaseInit_05);
        this.getTurnManager().init(turnManagerData, playersCountUnneutral);
        this.getField().init({
            data                  : Helpers_Misc.getExisted(data.getField()),
            gameConfig            : gameConfig,
            playersCountUnneutral : playersCountUnneutral,
        });
        this.getWarStatisticsManager().init({
            data                  : data.getWarStatisticsManager(),
            playersCountUnneutral : playersCountUnneutral,
            currentTurnIndex      : turnManagerData.getTurnIndex(),
            gameConfiguration     : gameConfig,
        });
        this.getTaskObjectiveManager().init(data.getTaskObjectiveManager(), instanceWarRule?.getTaskObjectiveFullData());

        this._setWarId(data.getWarId() ?? null);
        this.setIsEnded(!!data.getIsEnded());
    }

    public fastLoadState(warData: SerialWar): void {
        this.stopRunning();

        const gameConfig            = this.getGcData();
        const playerManager         = this.getPlayerManager();
        const playersCountUnneutral = playerManager.getTotalPlayersCount(false);
        this.getWeatherManager().fastInit(warData.getWeatherManager());
        playerManager.fastInit(Helpers_Misc.getExisted(warData.getPlayerManager()), gameConfig);
        this.getTurnManager().fastInit(Helpers_Misc.getExisted(warData.getTurnManager()), playersCountUnneutral);
        this.getWarEventManager().fastInit(Helpers_Misc.getExisted(warData.getWarEventManager()));
        this.getField().fastInit({
            data                  : Helpers_Misc.getExisted(warData.getField()),
            gameConfig            : gameConfig,
            playersCountUnneutral : playersCountUnneutral,
        });
        this.getDrawVoteManager().fastInit(
            warData.getRemainingVotesForDraw(),
            warData.getDrawVoteManager(),
        );
        this.getRandomNumberManager().init({
            initialState : warData.getSeedRandomInitialState(),
            currentState : warData.getSeedRandomCurrentState(),
        });
        this.getWarStatisticsManager().fastInit(warData.getWarStatisticsManager());
        this.getTaskObjectiveManager().fastInit(warData.getTaskObjectiveManager());
        this.getExecutedOperationManager().fastInit(warData.getExecutedOperationManager());
        this.setIsEnded(!!warData.getIsEnded());

        const warView = this.getView();
        warView?.fastInit(this);
        this.startRunning().startRunningView();
        this.updateTilesAndUnitsOnVisibilityChanged(false);
        warView?.updatePersistentText();
        Notifications_Dispatcher.dispatch("BwPersistentTextChanged", { war : this });

        Sounds_SoundPlayer.playCoBgmWithWar({
            war                            : this,
            force                          : false,
            coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(this.getPlayerInTurn().getCoCategoryId()),
        });
    }

    protected _initView(): void {
        this.getView()?.init(this);
    }
    protected _fastInitView(): void {
        this.getView()?.fastInit(this);
    }

    public getView(): UiBridges_BoardViewFactory.IBoardWarView | undefined {
        return this._view;
    }
    private _setView(view: UiBridges_BoardViewFactory.IBoardWarView | undefined): void {
        this._view = view;
    }

    public serializeForCreateSfw(): SerialWar {
        return SerialWar.fromJson({
            settingsForCommon : this.getCommonSettingManager().serializeForCreateSfw().toJson(),
            settingsForMcw    : null,
            settingsForMrw    : null,
            settingsForMmw    : null,
            settingsForAtw    : null,
            settingsForMfw    : null,
            settingsForCcw    : null,
            settingsForScw    : null,
            settingsForSfw    : null,

            warId                    : this.getWarId(),
            isEnded                  : false,
            seedRandomInitialState   : null,
            seedRandomCurrentState   : null,
            executedOperationManager : null,
            remainingVotesForDraw    : this.getDrawVoteManager().getRemainingVotes(),
            drawVoteManager          : this.getDrawVoteManager().getDrawVoteData()?.toJson(),
            weatherManager           : this.getWeatherManager().serializeForCreateSfw().toJson(),
            warEventManager          : this.getWarEventManager().serializeForCreateSfw().toJson(),
            playerManager            : this.getPlayerManager().serializeForCreateSfw().toJson(),
            turnManager              : this.getTurnManager().serializeForCreateSfw().toJson(),
            field                    : this.getField().serializeForCreateSfw().toJson(),
            warStatisticsManager     : this.getWarStatisticsManager().serializeForCreateSfw().toJson(),
            taskObjectiveManager     : this.getTaskObjectiveManager().serializeForCreateSfw().toJson(),
        });
    }
    public serializeForCreateMfr(): SerialWar {
        return SerialWar.fromJson({
            settingsForCommon : this.getCommonSettingManager().serializeForCreateMfr().toJson(),
            settingsForMcw    : null,
            settingsForMrw    : null,
            settingsForMmw    : null,
            settingsForAtw    : null,
            settingsForMfw    : null,
            settingsForCcw    : null,
            settingsForScw    : null,
            settingsForSfw    : null,

            warId                    : this.getWarId(),
            isEnded                  : false,
            seedRandomInitialState   : null,
            seedRandomCurrentState   : null,
            executedOperationManager : null,
            remainingVotesForDraw    : this.getDrawVoteManager().getRemainingVotes(),
            drawVoteManager          : this.getDrawVoteManager().getDrawVoteData()?.toJson(),
            weatherManager           : this.getWeatherManager().serializeForCreateMfr().toJson(),
            warEventManager          : this.getWarEventManager().serializeForCreateMfr().toJson(),
            playerManager            : this.getPlayerManager().serializeForCreateMfr().toJson(),
            turnManager              : this.getTurnManager().serializeForCreateMfr().toJson(),
            field                    : this.getField().serializeForCreateMfr().toJson(),
            warStatisticsManager     : this.getWarStatisticsManager().serializeForCreateMfr().toJson(),
            taskObjectiveManager     : this.getTaskObjectiveManager().serializeForCreateMfr().toJson(),
        });
    }
    public async serializeForMap(): Promise<MapRawData> {
        const normalMapId               = this.getNormalMapId();
        const mapRawData                = normalMapId == null ? null : await NormalMap_Model_NormalMapModel.getRawData(normalMapId);
        const tileMap                   = this.getTileMap();
        const mapSize                   = tileMap.getMapSize();
        const serialTileMap             = tileMap.serialize();
        const serialUnitMap             = this.getUnitMap().serialize();
        const instanceWarRule           = this.getInstanceWarRule();
        const warEventFullData          = instanceWarRule.getWarEventFullData();
        const mapSimpleDialogueArray    = instanceWarRule.getMapSimpleDialogueArray();
        const timestamp                 = Timer_TimerModel.getServerTimestamp();

        return MapRawData.fromJson({
            normalMapId           : null,
            designerName          : mapRawData?.getDesignerName(),
            designerUserId        : mapRawData?.getDesignerUserId(),
            mapNameArray          : mapRawData?.getMapNameArray().map(v => v.toJson()) ?? [],
            mapWidth              : mapSize.getWidth(),
            mapHeight             : mapSize.getHeight(),
            playersCountUnneutral : this.getPlayerManager().getTotalPlayersCount(false),
            modifiedTime          : timestamp,
            campaignMapData       : null,
            rogueLikeMapData      : null,
            tileDataArray         : serialTileMap.getTiles().map(v => v.toJson()),
            unitDataArray         : serialUnitMap.getUnits().map(v => v.toJson()),
            templateWarRuleArray  : [{
                warEventIdArray          : warEventFullData?.getEventArray()?.map(v => v.getEventId()) ?? [],
                ruleAvailability         : null,
                ruleId                   : 0,
                warRuleCommonData        : instanceWarRule.getWarRuleCommonData()?.toJson(),
                ruleNameArray            : instanceWarRule.getRuleNameArray().map(v => v.toJson()),
                lastModifiedTimestamp    : timestamp,
                mapSimpleDialogueIdArray : mapSimpleDialogueArray?.map(v => v.getDialogueId()),
                taskObjectiveIdArray     : [],
            }],
            warEventFullData       : warEventFullData?.toJson(),
            taskObjectiveFullData  : instanceWarRule.getTaskObjectiveFullData()?.toJson(),
            mapExtraText           : mapRawData?.getMapExtraText()?.toJson(),
            mapTagIdFlags          : mapRawData?.getMapTagIdFlags(),
            mapSimpleDialogueArray : mapSimpleDialogueArray.map(v => v.toJson()),
            tileCustomNameArray    : serialTileMap.getTileCustomNameArray().map(v => v.toJson()),
            unitCustomNameArray    : serialUnitMap.getUnitCustomNameArray().map(v => v.toJson()),
        });
    }

    public startRunning(): War {
        this.getCommonSettingManager().startRunning(this);
        this.getWeatherManager().startRunning(this);
        this.getWarEventManager().startRunning(this);
        this.getDrawVoteManager().startRunning(this);
        this.getTurnManager().startRunning(this);
        this.getPlayerManager().startRunning(this);
        this.getField().startRunning(this);
        this.getWarStatisticsManager().startRunning(this);
        this.getTaskObjectiveManager().startRunning(this);

        this._setIsRunning(true);

        return this;
    }
    public startRunningView(): War {
        this.getView()?.startRunningView();
        this.getField().startRunningView();
        this.getWeatherManager().startRunningView();

        if (this.getView()) {
            if (this instanceof HalfwayReplayWar_Model_HrwWar.HrwWar) {
                const visibleTiles = Visibilities_Utils.getAllTilesVisibleToTeam(this, this.getPlayerInTurn().getTeamIndex());
                for (const tile of this.getTileMap().getAllTiles()) {
                    tile.setHasFog(!visibleTiles.has(tile));
                    tile.flushDataToView();
                }

            } else if (this instanceof MapEditor_Models_MeWar.MeWar) {
                for (const tile of this.getTileMap().getAllTiles()) {
                    tile.setHasFog(false);
                    tile.flushDataToView();
                }

            } else if (this instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
                const visibleTiles = Visibilities_Utils.getAllTilesVisibleToTeams(this, this.getPlayerManager().getWatcherTeamIndexesForSelf());
                for (const tile of this.getTileMap().getAllTiles()) {
                    if (visibleTiles.has(tile)) {
                        tile.setHasFog(false);
                    } else {
                        if (!tile.getHasFog()) {
                            tile.resetTileDataAsHasFog();
                        }
                    }
                    tile.flushDataToView();
                }

            } else if (this instanceof ReplayWar_Model_RwWar.RwWar) {
                const visibleTiles = Visibilities_Utils.getAllTilesVisibleToTeam(this, this.getPlayerInTurn().getTeamIndex());
                for (const tile of this.getTileMap().getAllTiles()) {
                    tile.setHasFog(!visibleTiles.has(tile));
                    tile.flushDataToView();
                }

            } else if (this instanceof Campaigns_Wars_War.War) {
                this.updateTilesAndUnitsOnVisibilityChanged(false);

            } else if (this instanceof SingleRankedWars_War.War) {
                this.updateTilesAndUnitsOnVisibilityChanged(false);

            } else if (this instanceof RogueLike_War.War) {
                this.updateTilesAndUnitsOnVisibilityChanged(false);

            } else if (this instanceof SinglePlayerWars_War.War) {
                if (this.getView() != null) {
                    const teamIndexes   = this.getPlayerManager().getWatcherTeamIndexesForSelf();
                    const visibleUnits  = Visibilities_Utils.getAllUnitsOnMapVisibleToTeams(this, teamIndexes);
                    for (const unit of this.getUnitMap().getAllUnitsOnMap()) {
                        unit.setViewVisible(visibleUnits.has(unit));
                    }

                    const visibleTiles = Visibilities_Utils.getAllTilesVisibleToTeams(this, teamIndexes);
                    for (const tile of this.getTileMap().getAllTiles()) {
                        tile.setHasFog(!visibleTiles.has(tile));
                        tile.flushDataToView();
                    }
                }

            } else if (this instanceof TestWar_Model_TwWar.TwWar) {
                // nothing to do

            } else {
                throw Helpers_Misc.newError(`Invalid war.`);
            }
        }

        return this;
    }
    public stopRunning(): War {
        this.getField().stopRunning();
        this.getView()?.stopRunning();
        this.getWeatherManager().stopRunning();

        this._setIsRunning(false);

        return this;
    }
    public dispose(): void {
        this.stopRunning();

        this.getField().dispose();

        const view = this.getView();
        if (view) {
            view.dispose();
            this._setView(undefined);
        }
    }

    private _setIsRunning(isRunning: boolean): void {
        this._isRunning = isRunning;
    }
    public getIsRunning(): boolean {
        return this._isRunning;
    }
    public getIsExecutingAction(): boolean {
        return this._isExecutingAction;
    }
    public setIsExecutingAction(isExecuting: boolean): void {
        this._isExecutingAction = isExecuting;
    }

    public checkCanEnd(): boolean {
        if (this.getWarEventManager().getCallableWarEventIdAndDataIndex() != null) {
            return false;
        }

        const aliveTeamIndexSet = new Set<number>();
        let hasAliveHumanPlayer = false;
        for (const [, player] of this.getPlayerManager().getAllPlayersDict()) {
            if ((player.checkIsNeutral()) || (player.getAliveState() === Players_Constants.AliveStateId.Dead)) {
                continue;
            }

            aliveTeamIndexSet.add(player.getTeamIndex());
            if (player.getUserId() != null) {
                hasAliveHumanPlayer = true;
            }
        }

        return ((!hasAliveHumanPlayer) && (!(this instanceof SingleCustomWars_War.War)) && (!(this instanceof SingleFreeWars_War.War)))
            || (aliveTeamIndexSet.size <= 1)
            || (this.getDrawVoteManager().checkIsDraw());
    }
    public setIsEnded(ended: boolean): void {
        this._isEnded = ended;
    }
    public getIsEnded(): boolean {
        return this._isEnded;
    }

    public checkIsBoot(): boolean {
        if (this.getIsEnded()) {
            return false;
        }

        const player            = this.getPlayerInTurn();
        const restTimeToBoot    = player.getRestTimeToBoot();
        const enterTurnTime     = this.getEnterTurnTime();
        const bootTimeParams    = this.getSettingsBootTimerParams();
        return (bootTimeParams[0] !== BootTimers_Constants.TimerTypeId.NoBoot)
            && (player.getUserId() != null)
            && (player.getAliveState() === Players_Constants.AliveStateId.Alive)
            && (!player.checkIsNeutral())
            && (Timer_TimerModel.getServerTimestamp() > enterTurnTime + restTimeToBoot);
    }

    public getIsViewingWarInfo(): boolean {
        return this._isViewingWarInfo;
    }
    public setIsViewingWarInfo(isViewing: boolean): void {
        this._isViewingWarInfo = isViewing;
    }

    public getOverridingBgmCode(): number | null {
        return this._overridingBgmCode;
    }
    public setOverridingBgmCode(code: number | null): void {
        this._overridingBgmCode = code;
    }

    public checkIsExceedTurnsOrWarOperationsLimit(): boolean {
        const commonSettingManager = this.getCommonSettingManager();
        return (this.getTurnManager().getTurnIndex() > commonSettingManager.getTurnsLimit())
            || (this.getExecutedOperationManager().getExecutedOperationsCount() > commonSettingManager.getWarOperationsLimit());
    }

    private _setWarId(warId: number | null): void {
        this._warId = warId;
    }
    public getWarId(): number | null{
        return this._warId;
    }

    private _setWarType(warType: WarTypes_Constants.WarTypeId): void {
        this._warType = warType;
    }
    public getWarType(): WarTypes_Constants.WarTypeId {
        return this._warType;
    }

    public getGcData(): GameConfigs_GameConfig.GameConfig {
        return Helpers_Misc.getExisted(this._gameConfig);
    }
    private _setGameConfig(gameConfig: GameConfigs_GameConfig.GameConfig): void {
        this._gameConfig = gameConfig;
    }

    public getDamagePreviewSettings(): DamagePreviewSettings {
        return this._damagePreviewSettings;
    }
    public setDamagePreviewEnabled(isEnabled: boolean): void {
        if (this._damagePreviewSettings.isEnabled !== isEnabled) {
            this._damagePreviewSettings.isEnabled = isEnabled;
            Notifications_Dispatcher.dispatch("BwDamagePreviewSettingsChanged", { war : this });
        }
    }
    public toggleDamagePreviewForcedInCoZone(playerIndex: number): void {
        const settings  = this._damagePreviewSettings.settings;
        const existing  = settings.find(v => v.playerIndex === playerIndex);
        if (existing != null) {
            existing.isForcedInCoZone = !existing.isForcedInCoZone;
        } else {
            settings.push({
                playerIndex            : playerIndex,
                isForcedInCoZone       : true,
                extraCommandTowerCount : 0,
            });
        }
        Notifications_Dispatcher.dispatch("BwDamagePreviewSettingsChanged", { war : this });
    }
    public adjustDamagePreviewExtraCommandTowerCount(playerIndex: number, delta: number): void {
        if (delta === 0) {
            return;
        }

        const settings  = this._damagePreviewSettings.settings;
        const existing  = settings.find(v => v.playerIndex === playerIndex);
        if (existing != null) {
            const nextCount = Math.max(0, existing.extraCommandTowerCount + delta);
            if (nextCount !== existing.extraCommandTowerCount) {
                existing.extraCommandTowerCount = nextCount;
                Notifications_Dispatcher.dispatch("BwDamagePreviewSettingsChanged", { war : this });
            }
        } else if (delta > 0) {
            settings.push({
                playerIndex            : playerIndex,
                isForcedInCoZone       : false,
                extraCommandTowerCount : delta,
            });
            Notifications_Dispatcher.dispatch("BwDamagePreviewSettingsChanged", { war : this });
        }
    }
    public resetDamagePreviewSettings(): void {
        if ((this._damagePreviewSettings.isEnabled) || (this._damagePreviewSettings.settings.length > 0)) {
            this._damagePreviewSettings.isEnabled = false;
            this._damagePreviewSettings.settings.length = 0;
            Notifications_Dispatcher.dispatch("BwDamagePreviewSettingsChanged", { war : this });
        }
    }

    public getInstanceWarRule(): InstanceWarRule {
        return this.getCommonSettingManager().getInstanceWarRule();
    }

    public getPlayersCountUnneutral(): number {
        return this.getPlayerManager().getTotalPlayersCount(false);
    }
    public getPlayer(playerIndex: number): Players_Player.Player {
        return this.getPlayerManager().getPlayer(playerIndex);
    }
    public getPlayerInTurn(): Players_Player.Player {
        return this.getPlayerManager().getPlayerInTurn();
    }
    public getPlayerIndexInTurn(): number {
        return this.getTurnManager().getPlayerIndexInTurn();
    }
    public checkIsHumanInTurn(): boolean {
        const userId = this.getPlayerInTurn().getUserId();
        return (userId != null) && (!Users_Utils.checkIsDummy(userId));
    }

    public getTurnManager(): Turns_Manager.Manager {
        return this._turnManager;
    }
    public getFogMap(): FogMaps_FogMap.FogMap {
        return this.getField().getFogMap();
    }
    public getUnitMap(): Units_UnitMap.UnitMap {
        return this.getField().getUnitMap();
    }
    public getTileMap(): Tiles_TileMap.TileMap {
        return this.getField().getTileMap();
    }
    public getActionPlanner(): ActionPlanners_IActionPlanner.IActionPlanner | undefined {
        return this.getField().getActionPlanner();
    }
    public getGridVisualEffect(): BaseWar_Model_BwGridVisualEffect.BwGridVisualEffect | undefined {
        return this.getField().getGridVisualEffect();
    }
    public getCursor(): BaseWar_Model_BwCursor.BwCursor | undefined {
        return this.getField().getCursor();
    }

    public getEnterTurnTime(): number {
        return this.getTurnManager().getEnterTurnTime();
    }
    public getTurnPhaseCode(): Turns_Constants.PhaseCode {
        return this.getTurnManager().getPhaseCode();
    }

    public getWeatherManager(): Weathers_Manager.Manager {
        return this._weatherManager;
    }
    public getDrawVoteManager(): BaseWar_Model_BwDrawVoteManager.BwDrawVoteManager {
        return this._drawVoteManager;
    }
    public getRandomNumberManager(): RandomNumbers_Manager.Manager {
        return this._randomNumberManager;
    }
    public getExecutedOperationManager(): WarOperations_ExecutedWarOpManager.ExecutedWarOpManager {
        return this._executedActionManager;
    }
    public getTaskObjectiveManager(): TaskObjectives_Manager.Manager {
        return this._taskObjectiveManager;
    }
    public getField(): Fields_Field.Field {
        return this._field;
    }
    public getWarStatisticsManager(): BaseWar_Model_BwWarStatisticsManager.BwWarStatisticsManager {
        return this._warStatisticsManager;
    }
    public getCommonSettingManager(): BaseWar_Model_BwCommonSettingManager.BwCommonSettingManager {
        return this._commonSettingManager;
    }
    public getPlayerManager(): Players_PlayerManager.PlayerManager {
        return this._playerManager;
    }

    /**
     * The unit is dangling after moving!
     * You must call unitMap.addUnitOnMap() or unitMap.addUnitLoaded() after calling this function.
     */
    public moveUnit({ pathNodes, launchUnitId, fuelConsumption }: {
        pathNodes       : AuxiliaryTypes_GridIndex.GridIndex[];
        launchUnitId    : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
        fuelConsumption : number;
    }): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
        const unitMap               = this.getUnitMap();
        const beginningGridIndex    = pathNodes[0];
        const focusUnit             = Helpers_Misc.getExisted(unitMap.getUnit(beginningGridIndex, launchUnitId));
        const changedThings         = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation({ units : [focusUnit] });

        if (this.getGcData().getSystemCfg().getIsPathVisionEnabled()) {
            this.getFogMap().updateMapFromPathsByUnitAndPath({
                unit           : focusUnit,
                unitVisionInfo : focusUnit.getVisionInfo(),
                path           : pathNodes,
            });
        }

        focusUnit.setCurrentFuel(focusUnit.getCurrentFuel() - fuelConsumption);
        if (launchUnitId == null) {
            unitMap.deleteUnitOnMap(beginningGridIndex, false);
        } else {
            unitMap.deleteUnitLoaded(launchUnitId);
        }

        if (pathNodes.length > 1) {
            const endingGridIndex = pathNodes[pathNodes.length - 1];
            focusUnit.setLoaderUnitId(null);
            focusUnit.setGridIndex(endingGridIndex);
            for (const unit of unitMap.getUnitsLoadedByLoader(focusUnit, true)) {
                unit.setGridIndex(endingGridIndex);
                changedThings.addUnit(unit);
            }

            if (launchUnitId == null) {
                const tile = this.getTileMap().getTile(beginningGridIndex);
                tile.updateOnUnitLeave();
                changedThings.addTile(tile);
            }
        }

        return changedThings;
    }
    public async showTempUnitMoveAnimation({ movingUnitAndPath, aiming, callback }: {
        movingUnitAndPath : AuxiliaryTypes_AuxiliaryTypes.Undefinable<MovingUnitAndPath>;
        aiming            : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_GridIndex.GridIndex[]>;
        callback          : ((tempUnitView: UiBridges_BoardViewFactory.IBoardUnitView | undefined) => void | Promise<void>) | undefined;
    }): Promise<void> {
        if ((this.getView() == null) || (movingUnitAndPath == null)) {
            await callback?.(undefined);
            return;
        }

        const movingUnitData = movingUnitAndPath.getUnit();
        if (movingUnitData == null) {
            await callback?.(undefined);
            return;
        }

        const movingPath = movingUnitAndPath.getPath();
        if (movingPath == null) {
            throw Helpers_Misc.newError(`Empty movingPath.`, Utils_ClientErrorCode.ClientErrorCode.WarCommonHelpers_MoveExtraUnit_00);
        }

        const unitMap       = this.getUnitMap();
        const unitMapView   = unitMap.getView();
        {
            const existingUnitView = unitMap.getUnitById(movingUnitData.getUnitId())?.getView();
            if (existingUnitView) {
                unitMapView?.deleteUnitView(existingUnitView);
            }
        }

        const tempUnit = new Units_Unit.Unit(true);
        tempUnit.init(movingUnitData, this.getGcData());
        tempUnit.startRunning(this);
        tempUnit.flushDataToView();

        const tempUnitView = tempUnit.getView();
        if (!tempUnitView) {
            await callback?.(undefined);
        } else {
            unitMapView?.addUnitView(tempUnitView, true);

            await tempUnitView.moveAlongExtraPath({
                war    : this,
                path   : movingPath,
                aiming : aiming,
            });
            await callback?.(tempUnitView);

            unitMapView?.deleteUnitView(tempUnitView);
        }

        tempUnit.dispose();
    }

    public checkCanProduceUnitByOpaAndRule(playerIndex: number, unitType: number): boolean {
        const canProduce = this.getWarEventManager().checkOpaCanProduceUnit(playerIndex, unitType);
        if (canProduce === false) {
            return false;
        } else if (canProduce == null) {
            if (this.getCommonSettingManager().getPlayerRule(playerIndex).getBannedUnitTypeArray().includes(unitType)) {
                return false;
            }
        }

        return true;
    }

    public getIdleBuildingGridIndex(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_GridIndex.GridIndex> {
        const field             = this.getField();
        const cursorGridIndex   = field.getCursor()?.getGridIndex();
        if (cursorGridIndex == null) {
            return undefined;
        }

        const playerIndex               = this.getPlayerIndexInTurn();
        const tileMap                   = field.getTileMap();
        const unitMap                   = field.getUnitMap();
        const { x: currX, y: currY }    = cursorGridIndex.getXY();
        const { width, height }         = tileMap.getMapSize().getWH();
        const checkIsIdle               = (gridIndex: AuxiliaryTypes_GridIndex.GridIndex): boolean => {
            const unit = unitMap.getUnitOnMap(gridIndex);
            if ((unit)                                                                                      &&
                ((unit.getActionState() !== Units_Constants.ActionStateId.Idle) || (unit.getPlayerIndex() !== playerIndex))
            ) {
                return false;
            }
            return tileMap.getTile(gridIndex).checkIsUnitProducerForPlayer(playerIndex);
        };

        for (let y = currY; y < height; ++y) {
            for (let x = 0; x < width; ++x) {
                if ((y > currY) || (x > currX)) {
                    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(x, y);
                    if (checkIsIdle(gridIndex)) {
                        return gridIndex;
                    }
                }
            }
        }

        for (let y = 0; y <= currY; ++y) {
            for (let x = 0; x < width; ++x) {
                if ((y < currY) || (x <= currX)) {
                    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(x, y);
                    if (checkIsIdle(gridIndex)) {
                        return gridIndex;
                    }
                }
            }
        }

        return null;
    }
    public getIdleUnitGridIndex(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_GridIndex.GridIndex> {
        const field             = this.getField();
        const cursorGridIndex   = field.getCursor()?.getGridIndex();
        if (cursorGridIndex == null) {
            return undefined;
        }

        const playerIndex               = this.getPlayerIndexInTurn();
        const unitMap                   = field.getUnitMap();
        const { x: currX, y: currY }    = cursorGridIndex.getXY();
        const { width, height }         = unitMap.getMapSize().getWH();
        const checkIsIdle               = (gridIndex: AuxiliaryTypes_GridIndex.GridIndex): boolean => {
            const unit = unitMap.getUnitOnMap(gridIndex);
            return (unit?.getPlayerIndex() === playerIndex) && (unit.getActionState() === Units_Constants.ActionStateId.Idle);
        };

        for (let y = currY; y < height; ++y) {
            for (let x = 0; x < width; ++x) {
                if ((y > currY) || (x > currX)) {
                    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(x, y);
                    if (checkIsIdle(gridIndex)) {
                        return gridIndex;
                    }
                }
            }
        }

        for (let y = 0; y <= currY; ++y) {
            for (let x = 0; x < width; ++x) {
                if ((y < currY) || (x <= currX)) {
                    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(x, y);
                    if (checkIsIdle(gridIndex)) {
                        return gridIndex;
                    }
                }
            }
        }

        return null;
    }

    public getHintForEndTurn(): string {
        const playerIndex   = this.getPlayerIndexInTurn();
        const unitMap       = this.getUnitMap();
        const hints         = new Array<string>();
        {
            let idleUnitsCount = 0;
            for (const unit of unitMap.getAllUnitsOnMap()) {
                if ((unit.getPlayerIndex() === playerIndex) && (unit.getActionState() === Units_Constants.ActionStateId.Idle)) {
                    ++idleUnitsCount;
                }
            }
            if (idleUnitsCount) {
                hints.push(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0006, idleUnitsCount));
            }
        }

        {
            const player            = this.getPlayer(playerIndex);
            const idleBuildingsDict = new Map<number, AuxiliaryTypes_GridIndex.GridIndex[]>();
            const gameConfig        = this.getGcData();
            const currentFund       = player.getFund();
            for (const tile of this.getTileMap().getAllTiles()) {
                const gridIndex = tile.getGridIndex();
                if (unitMap.getUnitOnMap(gridIndex)) {
                    continue;
                }

                const unitTypeArray = tile.getProducibleUnitTypeArrayForPlayer(playerIndex);
                if (!unitTypeArray?.length) {
                    continue;
                }

                const effectiveCoSkill  = tile.getEffectiveSelfUnitProductionSkillCfg(playerIndex);
                const minNormalizedHp   = effectiveCoSkill ? Units_Utils_Common.getNormalizedHp(effectiveCoSkill.getHpUpperLimit()) : Units_Utils_Common.getNormalizedHp(Units_Constants.Hp.MaxHp);
                for (const unitType of unitTypeArray) {
                    const costModifier  = player.getUnitCostModifier(unitType);
                    const cfgCost       = Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(unitType)?.getProductionCost());
                    const baseCost      = Math.max(0, cfgCost + player.getUnitCostOffset(unitType));
                    const minCost       = effectiveCoSkill
                        ? Math.floor(baseCost * costModifier * minNormalizedHp * (effectiveCoSkill.getCostMultiplierPct()) / Units_Constants.Hp.Normalizer / 100)
                        : Math.floor(baseCost * costModifier);
                    if (minCost <= currentFund) {
                        const tileType = tile.getTileTypeId();
                        if (!idleBuildingsDict.has(tileType)) {
                            idleBuildingsDict.set(tileType, [gridIndex]);
                        } else {
                            Helpers_Misc.getExisted(idleBuildingsDict.get(tileType)).push(gridIndex);
                        }
                        break;
                    }
                }
            }

            const textArrayForBuildings: string[] = [];
            for (const [tileType, gridIndexArray] of idleBuildingsDict) {
                textArrayForBuildings.push(Lang_Utils.getFormattedText(
                    Lang_TextType.TextType.F0007, gridIndexArray.length,
                    Lang_Utils.getTileName(tileType, gameConfig),
                    gridIndexArray.map(v => `(${v.getX()}, ${v.getY()})`).join(`, `)),
                );
            }
            if (textArrayForBuildings.length) {
                hints.push(textArrayForBuildings.join(`\n`));
            }
        }

        hints.push(Lang_Utils.getText(Lang_TextType.TextType.A0024));
        return hints.join(`\n\n`);
    }

    public getVisibleThingsForEachTeam(): Map<number, AuxiliaryTypes_VisibleThings.VisibleThings> {
        const allTeamIndexes  = this.getPlayerManager().getAllTeamIndexes(false);
        const visibilityDict  = new Map<number, number[][]>();
        const result          = new Map<number, AuxiliaryTypes_VisibleThings.VisibleThings>();
        const fogMap          = this.getFogMap();
        for (const teamIndex of allTeamIndexes) {
            const visibilityMap = fogMap.getMergedVisibilityMapForTeams(new Set([teamIndex]));
            visibilityDict.set(teamIndex, visibilityMap);
            result.set(teamIndex, new AuxiliaryTypes_VisibleThings.VisibleThings(new Set(), new Set(), visibilityMap));
        }

        const unitMap   = this.getUnitMap();
        const tileMap   = this.getTileMap();
        const hasFog    = fogMap.checkHasFogCurrently();
        for (const column of tileMap.getMap()) {
            for (const tile of column) {
                const gridIndex = tile.getGridIndex();
                for (const teamIndex of allTeamIndexes) {
                    const teamIndexes   = new Set([teamIndex]);
                    let isVisible       = false;
                    if ((!hasFog)                                                                   ||
                        (teamIndexes.has(tile.getTeamIndex()))                                      ||
                        (unitMap.checkHasUnitWithTeamIndexesOnGrid(gridIndex, teamIndexes))         ||
                        (unitMap.checkHasUnitWithTeamIndexesOnAdjacentGrids(gridIndex, teamIndexes))
                    ) {
                        isVisible = true;
                    } else {
                        const visibility = visibilityDict.get(teamIndex)![gridIndex.getX()][gridIndex.getY()];
                        if ((visibility == Visibilities_Constants.VisibilityTypeId.Penetrating)                             ||
                            ((visibility == Visibilities_Constants.VisibilityTypeId.Inside) && (!tile.checkIsUnitHider()))
                        ) {
                            isVisible = true;
                        }
                    }

                    if (isVisible) {
                        result.get(teamIndex)!.getTiles().add(tile);
                    }
                }
            }
        }

        const isLoadedUnitVisibleInFog = true;
        for (const unit of unitMap.getAllUnitsOnMap()) {
            const unitTeamIndex = unit.getTeamIndex();
            const gridIndex     = unit.getGridIndex();
            const tile          = tileMap.getTile(gridIndex);
            for (const teamIndex of allTeamIndexes) {
                let isVisible = false;
                if ((teamIndex == unitTeamIndex)                                                            ||
                    (teamIndex == tile.getTeamIndex())                                                      ||
                    (unitMap.checkHasUnitWithTeamIndexesOnAdjacentGrids(gridIndex, new Set([teamIndex])))
                ) {
                    isVisible = true;
                } else {
                    if ((unit.getIsDiving()) || (unit.checkIsInvisible(gridIndex))) {
                        // Do nothing.
                    } else {
                        const visibility = visibilityDict.get(teamIndex)![gridIndex.getX()][gridIndex.getY()];
                        if ((visibility == Visibilities_Constants.VisibilityTypeId.Penetrating)                                                     ||
                            ((visibility == Visibilities_Constants.VisibilityTypeId.Inside) && (!tile.checkCanHideUnitType(unit.getUnitTypeId())))
                        ) {
                            isVisible = true;
                        }
                    }
                }

                if (isVisible) {
                    const units = result.get(teamIndex)!.getUnits();
                    units.add(unit);
                    if ((!hasFog)                   ||
                        (isLoadedUnitVisibleInFog)  ||
                        (teamIndex == unitTeamIndex)
                    ) {
                        for (const loadedUnit of unitMap.getUnitsLoadedByLoader(unit, true)) {
                            units.add(loadedUnit);
                        }
                    }
                }
            }
        }

        return result;
    }
}
