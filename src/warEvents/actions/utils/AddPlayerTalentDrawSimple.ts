import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Players_Utils_Filter,
    Tiles_Utils_Filter,
    Units_Utils_Filter,
    ValueAndComparators_Utils,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_MapSize,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
} from "../../../internal.ts";
import { WeaAddPlayerTalentDrawSimple } from "../../../proto/schema/CommonProto/WarEvent/WeaAddPlayerTalentDrawSimple.ts";

export function createDefault(): WeaAddPlayerTalentDrawSimple {
    return WeaAddPlayerTalentDrawSimple.fromJson({
        actChoiceCount             : Players_Constants.TalentDraw.DefaultChoiceCount,
        actDrawCount               : Players_Constants.TalentDraw.DefaultDrawCount,
        actRarityWeightMultipliers : [80, 70, 50, 25, 10],
        actUnusedDrawScore         : Players_Constants.TalentDraw.DefaultUnusedDrawScore,
    });
}

export function checkIsValid(
    data                  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawSimple>,
    gameConfig            : GameConfigs_GameConfig.GameConfig,
    mapSize               : AuxiliaryTypes_MapSize.MapSize,
    playersCountUnneutral : number,
): boolean {
    return (data != null) && (getErrorTip(data, mapSize, playersCountUnneutral, gameConfig) == null);
}

export function getErrorTip(
    data                  : WeaAddPlayerTalentDrawSimple,
    mapSize               : AuxiliaryTypes_MapSize.MapSize,
    playersCountUnneutral : number,
    gameConfig            : GameConfigs_GameConfig.GameConfig,
): string | null {
    const conPlayerFilter = data.getConPlayerFilter();
    if (conPlayerFilter != null) {
        const tip = Players_Utils_Filter.getErrorTip(conPlayerFilter, playersCountUnneutral, gameConfig);
        if (tip != null) {
            return tip;
        }
    }

    {
        const comparator = data.getConTileComparator();
        if ((comparator != null) && (!ValueAndComparators_Utils.checkIsValid(comparator))) {
            return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.Comparator));
        }

        const filter = data.getConTileFilter();
        if (filter != null) {
            const tip = Tiles_Utils_Filter.getErrorTip(filter, playersCountUnneutral, mapSize, gameConfig);
            if (tip != null) {
                return tip;
            }
            if (comparator == null) {
                return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.Comparator));
            }
        }
    }

    {
        const comparator = data.getConUnitComparator();
        if ((comparator != null) && (!ValueAndComparators_Utils.checkIsValid(comparator))) {
            return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.Comparator));
        }

        const filter = data.getConUnitFilter();
        if (filter != null) {
            const tip = Units_Utils_Filter.getErrorTip(filter, playersCountUnneutral, mapSize, gameConfig);
            if (tip != null) {
                return tip;
            }
            if (comparator == null) {
                return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.Comparator));
            }
        }
    }

    const choiceCount = data.getActChoiceCount();
    if ((!Number.isInteger(choiceCount)) ||
        (choiceCount < Players_Constants.TalentDraw.MinChoiceCount) ||
        (choiceCount > Players_Constants.TalentDraw.MaxChoiceCount)
    ) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidChoiceCountTip);
    }

    const drawCount = data.getActDrawCount();
    if ((!Number.isInteger(drawCount)) ||
        (drawCount < Players_Constants.TalentDraw.MinDrawCount) ||
        (drawCount > Players_Constants.TalentDraw.MaxDrawCount)
    ) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidDrawCountTip);
    }

    const weights = data.getActRarityWeightMultipliers();
    if (weights.length !== Players_Constants.TalentDraw.RarityCount) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidRarityWeightsTip);
    }

    let sum = 0;
    for (const w of weights) {
        if ((!Number.isInteger(w)) || (w < 0)) {
            return Lang_Utils.getText(Lang_TextType.TextType.InvalidRarityWeightsTip);
        }
        sum += w;
    }
    if (sum <= 0) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidRarityWeightsTip);
    }

    const unusedDrawScore = data.getActUnusedDrawScore();
    if ((!Number.isInteger(unusedDrawScore)) ||
        (unusedDrawScore < Players_Constants.TalentDraw.MinUnusedDrawScore) ||
        (unusedDrawScore > Players_Constants.TalentDraw.MaxUnusedDrawScore)
    ) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidUnusedDrawScoreTip);
    }

    return null;
}

export function getBriefDesc(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawSimple>): string | null {
    if (!data) {
        return null;
    }

    return Lang_Utils.getFormattedText(
        Lang_TextType.TextType.FormatPlayerTalentDrawGrant,
        data.getActDrawCount(),
        data.getActChoiceCount(),
        data.getActRarityWeightMultipliers().join(`,`),
        data.getActUnusedDrawScore(),
    );
}

export function getDetailDesc(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawSimple>): string | null {
    if (!data) {
        return null;
    }

    const conTextArray: string[] = [];
    {
        const filter = data.getConPlayerFilter();
        if (filter != null) {
            conTextArray.push(`- ${Players_Utils_Filter.getDescForEmbed(filter)}`);
        }
    }
    {
        const comparator = data.getConTileComparator();
        if (comparator != null) {
            conTextArray.push(`- ${ValueAndComparators_Utils.getDesc(
                comparator,
                Lang_Utils.getText(data.getConTileFilter() == null ? Lang_TextType.TextType.B1406 : Lang_TextType.TextType.B1407),
            )}`);
        }
    }
    {
        const comparator = data.getConUnitComparator();
        if (comparator != null) {
            conTextArray.push(`- ${ValueAndComparators_Utils.getDesc(
                comparator,
                Lang_Utils.getText(data.getConUnitFilter() == null ? Lang_TextType.TextType.B1404 : Lang_TextType.TextType.B1405),
            )}`);
        }
    }

    if (!conTextArray.length) {
        conTextArray.push(`- ${Lang_Utils.getText(Lang_TextType.TextType.A0944)}`);
    }

    const textArray: string[] = [
        ...conTextArray,
        `- ${Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatChoiceCountDesc, data.getActChoiceCount())}`,
        `- ${Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatDrawCountDesc, data.getActDrawCount())}`,
        `- ${Lang_Utils.getText(Lang_TextType.TextType.RarityWeightMultipliers)}: [${data.getActRarityWeightMultipliers().join(`, `)}]`,
        `- ${Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatUnusedDrawScoreDesc, data.getActUnusedDrawScore())}`,
    ];
    return textArray.join(`\n`);
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function executeAsOuterWar(_action: WeaAddPlayerTalentDrawSimple): Promise<void> {
    // Player ticket changes are synced via CommonExtraData.playerArrayAfterAction
}

export async function executeAsLocalWar(
    action        : WeaAddPlayerTalentDrawSimple,
    war           : BaseWar_Model_War.War,
    isFastExecute : boolean,
): Promise<AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation> {
    const changedThings     = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    const getAllTiles       = Helpers_Misc.createLazyFunc(() => war.getTileMap().getAllTiles());
    const getAllUnits       = Helpers_Misc.createLazyFunc(() => war.getUnitMap().getAllUnits());
    const conPlayerFilter   = action.getConPlayerFilter();
    const conTileFilter     = action.getConTileFilter();
    const conTileComparator = action.getConTileComparator();
    const conUnitFilter     = action.getConUnitFilter();
    const conUnitComparator = action.getConUnitComparator();
    const choiceCount       = action.getActChoiceCount();
    const drawCount         = action.getActDrawCount();
    const weights           = action.getActRarityWeightMultipliers();
    const unusedDrawScore   = action.getActUnusedDrawScore();

    for (const player of war.getPlayerManager().getAllPlayers()) {
        if ((conPlayerFilter != null) && (!Players_Utils_Filter.checkIsMeet(conPlayerFilter, player))) {
            continue;
        }

        if (conTileComparator != null) {
            const playerIndex = player.getPlayerIndex();
            let count         = 0;
            for (const tile of getAllTiles()) {
                if (
                    (tile.getPlayerIndex() === playerIndex) &&
                    ((conTileFilter == null) || (Tiles_Utils_Filter.checkIsMeet(conTileFilter, tile)))
                ) {
                    ++count;
                }
            }
            if (!ValueAndComparators_Utils.checkIsMeet(conTileComparator, count)) {
                continue;
            }
        }

        if (conUnitComparator != null) {
            const playerIndex = player.getPlayerIndex();
            let count         = 0;
            for (const unit of getAllUnits()) {
                if (
                    (unit.getPlayerIndex() === playerIndex) &&
                    ((conUnitFilter == null) || (Units_Utils_Filter.checkIsMeet(conUnitFilter, unit)))
                ) {
                    ++count;
                }
            }
            if (!ValueAndComparators_Utils.checkIsMeet(conUnitComparator, count)) {
                continue;
            }
        }

        player.enqueueTalentDrawTickets(choiceCount, weights, drawCount, unusedDrawScore, !isFastExecute);
        changedThings.addPlayer(player);
    }

    return changedThings;
}
