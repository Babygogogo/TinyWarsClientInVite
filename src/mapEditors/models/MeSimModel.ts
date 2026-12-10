import {
    WarRules_Utils_Instance,
    Helpers_Misc,
    PlayerRules_Utils,
    GameConfigs_Provider,
    Helpers_Collection,
    WarRules_Utils_CommonData,
    Cos_Utils,
    Players_Constants,
    RogueLike_Utils,
} from "../../internal.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { InstanceWarRule } from "../../proto/schema/CommonProto/WarRule/InstanceWarRule.ts";
import type { TemplateWarRule } from "../../proto/schema/CommonProto/WarRule/TemplateWarRule.ts";
import type { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

let _mapRawData : MapRawData;
let _warData    : SerialWar;

export function getMapRawData(): MapRawData {
    return _mapRawData;
}
function setMapRawData(data: MapRawData): void {
    _mapRawData = data;
}

export function getWarData(): SerialWar {
    return _warData;
}
function setWarData(warData: SerialWar): void {
    _warData = warData;
}

export async function resetData(mapRawData: MapRawData, warData: SerialWar): Promise<void> {
    setMapRawData(mapRawData);
    setWarData(warData.clone());
}

export function checkIsValidWarData(): boolean {
    const teamIndexSet = new Set<number>();
    for (const player of Helpers_Misc.getExisted(getInstanceWarRule().getWarRuleCommonData()?.getPlayerRuleList())) {
        teamIndexSet.add(player.getTeamIndex());
    }
    return teamIndexSet.size > 1;
}

export function getInstanceWarRule(): InstanceWarRule {
    return Helpers_Misc.getExisted(getWarData().getSettingsForCommon()?.getInstanceWarRule());
}

export async function resetDataByTemplateWarRuleId(templateWarRuleId: number | null): Promise<void> {
    const settingsForCommon = Helpers_Misc.getExisted(getWarData().getSettingsForCommon());
    const mapRawData        = getMapRawData();
    const playersCount      = mapRawData.getPlayersCountUnneutral();
    const gameConfig        = await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion()));
    let   templateWarRule   : TemplateWarRule | null = null;

    if (templateWarRuleId == null) {
        settingsForCommon.setInstanceWarRule(WarRules_Utils_Instance.createDefault(playersCount, gameConfig));
    } else {
        templateWarRule = Helpers_Misc.getExisted(mapRawData.getTemplateWarRuleArray().find(v => v.getRuleId() === templateWarRuleId));
        settingsForCommon.setInstanceWarRule(WarRules_Utils_Instance.create({
            templateWarRule           : templateWarRule,
            warEventFullData          : mapRawData.getWarEventFullData(),
            allMapSimpleDialogueArray : mapRawData.getMapSimpleDialogueArray(),
            taskObjectiveFullData     : mapRawData.getTaskObjectiveFullData(),
        }));
    }

    const warRuleCommonData = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule()?.getWarRuleCommonData());
    const players           = Helpers_Misc.getExisted(getWarData().getPlayerManager()?.getPlayers());
    const hasFogByDefault   = warRuleCommonData.getHasFogByDefault();
    for (let playerIndex = Players_Constants.PlayerIndex.First; playerIndex <= playersCount; ++playerIndex) {
        const player     = Helpers_Misc.getExisted(players.find(v => v.getPlayerIndex() === playerIndex));
        const playerRule = WarRules_Utils_CommonData.getPlayerRule(warRuleCommonData, playerIndex);
        const aiCoId     = playerRule.getCampaignAiCoId() ?? playerRule.getRlwAiCoId();
        if (aiCoId != null) {
            player.setCoId(aiCoId);
        } else {
            const campaignHumanCoIdArray = playerRule.getCampaignHumanCoIdArray();
            if (campaignHumanCoIdArray?.length) {
                player.setCoId(Helpers_Collection.pickRandomElement(campaignHumanCoIdArray));
            } else {
                player.setCoId(
                    Cos_Utils.pickRandomCo([...PlayerRules_Utils.getFinalSfwHumanCoIdSet({
                        playerRule      : playerRule,
                        gameConfig      : gameConfig,
                        hasFogByDefault : hasFogByDefault,
                        includeRandom   : false,
                    })]),
                );
            }
        }
    }

    RogueLike_Utils.applyRlwDifficultyPlayerTalentsToSerialPlayers({
        players          : players,
        rogueLikeMapData : mapRawData.getRogueLikeMapData(),
        templateWarRule  : templateWarRule,
        gameConfig       : gameConfig,
    });
}
export function setCustomWarRuleId(): void {
    (getInstanceWarRule()).setTemplateWarRuleId(null);
}
export function getTemplateWarRuleId(): number | null {
    return getInstanceWarRule().getTemplateWarRuleId() ?? null;
}
export async function tickTemplateWarRuleId(): Promise<void> {
    const currTemplateWarRuleId = getTemplateWarRuleId();
    const templateWarRuleArray  = getMapRawData().getTemplateWarRuleArray();
    if (currTemplateWarRuleId == null) {
        await resetDataByTemplateWarRuleId(templateWarRuleArray[0].getRuleId());
    } else {
        const newTemplateWarRuleId = Helpers_Collection.getNonNullElements(templateWarRuleArray.map(v => v.getRuleId())).sort((v1, v2) => {
            if (v1 > currTemplateWarRuleId) {
                return (v2 <= currTemplateWarRuleId) ? -1 : v1 - v2;
            } else {
                return (v2 > currTemplateWarRuleId) ? 1 : v1 - v2;
            }
        })[0];
        await resetDataByTemplateWarRuleId(newTemplateWarRuleId);
    }
}
