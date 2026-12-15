import {
    BootTimers_Constants,
    Helpers_Misc,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Numbers_Utils,
    RogueLike_Utils,
    SinglePlayerWars_War,
    Utils_ClientErrorCode,
    Visibilities_Utils,
    type GameConfigs_GameConfig,
} from "../internal.ts";
import { SerialDrawVoteManager } from "../proto/schema/CommonProto/WarSerialization/SerialDrawVoteManager.ts";
import { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";
import type { SettingsForRlw } from "../proto/schema/CommonProto/WarSettings/SettingsForRlw.ts";

export class War extends SinglePlayerWars_War.War {
    private _settingsForRlw?    : SettingsForRlw;

    public constructor(isNeedView: boolean) {
        super(isNeedView);
    }

    public init(data: SerialWar, gameConfig: GameConfigs_GameConfig.GameConfig): void {
        this._baseInit(data, gameConfig, Helpers_ProtoSchema_WarSerialization_SerialWar.getWarTypeId(data));
        this._setSettingsForRlw(Helpers_Misc.getExisted(data.getSettingsForRlw(), Utils_ClientErrorCode.ClientErrorCode.RlwWar_Init_00));
        this.getRetractManager().setCanRetract(false);

        this._initView();
    }

    public serialize(): SerialWar {
        const randomNumberManager = this.getRandomNumberManager();
        return SerialWar.fromJson({
            settingsForCommon : this.getCommonSettingManager().getSettingsForCommon().toJson(),
            settingsForRlw    : this.getSettingsForRlw().toJson(),

            warId                    : this.getWarId(),
            isEnded                  : this.getIsEnded(),
            seedRandomInitialState   : Helpers_Misc.getExisted(randomNumberManager.getSeedRandomInitialState()).toJson(),
            seedRandomCurrentState   : randomNumberManager.getSeedRandomCurrentStateJson(),
            remainingVotesForDraw    : this.getDrawVoteManager().getRemainingVotes(),
            drawVoteManager          : this.getDrawVoteManager().getDrawVoteData()?.toJson(),
            weatherManager           : this.getWeatherManager().serialize().toJson(),
            warEventManager          : this.getWarEventManager().serialize().toJson(),
            playerManager            : this.getPlayerManager().serialize().toJson(),
            turnManager              : this.getTurnManager().serialize().toJson(),
            field                    : this.getField().serialize().toJson(),
            executedOperationManager : this.getExecutedOperationManager().serialize().toJson(),
            warStatisticsManager     : this.getWarStatisticsManager().serialize().toJson(),
            taskObjectiveManager     : this.getTaskObjectiveManager().serialize().toJson(),
        });
    }
    public serializeForTeamIndexes(teamIndexes: Set<number>): SerialWar {
        return SerialWar.fromJson({
            settingsForCommon : this.getCommonSettingManager().getSettingsForCommon().toJson(),
            settingsForRlw    : this.getSettingsForRlw().toJson(),

            warId                    : this.getWarId(),
            isEnded                  : this.getIsEnded(),
            modifiedTime             : undefined,
            seedRandomInitialState   : undefined,
            seedRandomCurrentState   : undefined,
            remainingVotesForDraw    : this.getDrawVoteManager().getRemainingVotes(),
            drawVoteManager          : this.getDrawVoteManager().getDrawVoteData()?.toJson(),
            weatherManager           : this.getWeatherManager().serializeForTeamIndexes(teamIndexes).toJson(),
            warEventManager          : this.getWarEventManager().serializeForTeamIndexes(teamIndexes).toJson(),
            playerManager            : this.getPlayerManager().serializeForTeamIndexes(teamIndexes).toJson(),
            turnManager              : this.getTurnManager().serializeForTeamIndexes(teamIndexes).toJson(),
            field                    : this.getField().serializeForTeamIndexes(teamIndexes).toJson(),
            executedOperationManager : this.getExecutedOperationManager().serializeForTeamIndexes(teamIndexes).toJson(),
            warStatisticsManager     : this.getWarStatisticsManager().serializeForTeamIndexes(teamIndexes).toJson(),
            taskObjectiveManager     : this.getTaskObjectiveManager().serializeForTeamIndexes(teamIndexes).toJson(),
        });
    }
    public serializeForValidation(): SerialWar {
        const settingsForRlw = this.getSettingsForRlw().clone();
        settingsForRlw.setTotalScore(this.calculateTotalScore());
        return SerialWar.fromJson({
            settingsForCommon : this.getCommonSettingManager().getSettingsForCommon().toJson(),
            settingsForRlw    : settingsForRlw.toJson(),

            warId                    : null,
            isEnded                  : null,
            seedRandomInitialState   : Helpers_Misc.getExisted(this.getRandomNumberManager().getSeedRandomInitialState()).toJson(),
            seedRandomCurrentState   : null,
            remainingVotesForDraw    : null,
            drawVoteManager          : new SerialDrawVoteManager().toJson(),
            weatherManager           : null,
            warEventManager          : null,
            playerManager            : this.getPlayerManager().serialize().toJson(),
            turnManager              : null,
            field                    : null,
            executedOperationManager : this.getExecutedOperationManager().serializeForRlwValidation().toJson(),
            warStatisticsManager     : null,
            taskObjectiveManager     : null,
        });
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // The other functions.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public getNormalMapId(): null {
        return null;
    }

    public getCanCheat(): boolean {
        return false;
    }
    public getShouldSerializeFullInfoForFreeModeGames(): boolean {
        return false;
    }

    public getSettingsBootTimerParams(): number[] {
        return [BootTimers_Constants.TimerTypeId.NoBoot];
    }

    private _setSettingsForRlw(settings: SettingsForRlw): void {
        this._settingsForRlw = settings;
    }
    public getSettingsForRlw(): SettingsForRlw {
        return Helpers_Misc.getExisted(this._settingsForRlw, Utils_ClientErrorCode.ClientErrorCode.RlwWar_GetSettingsForRlw_00);
    }

    public override calculateTotalScore(): number {
        const settings = this.getSettingsForRlw();
        return RogueLike_Utils.calculateLevelScore({
            standardTurns           : settings.getStandardTurns(),
            standardOperationsCount : settings.getStandardOperationsCount(),
            turns                   : this.getTurnManager().getTurnIndex(),
            executedOperationsCount : this.getExecutedOperationManager().getExecutedOperationsCount(),
            taskObjectiveScore      : Numbers_Utils.getValueInInt32(this.getTaskObjectiveManager().getScore()),
            unusedTalentDrawScore   : RogueLike_Utils.getUnusedTalentDrawScoreForWar(this),
            scoreMultiplierPct      : settings.getScoreMultiplierPct(),
            guaranteedScore         : settings.getGuaranteedScore(),
        });
    }

    public override updateTilesAndUnitsOnVisibilityChanged(isFastExecute: boolean): void {
        Visibilities_Utils.updateTilesAndUnitsAsOuterWar(this, isFastExecute);
    }
}
