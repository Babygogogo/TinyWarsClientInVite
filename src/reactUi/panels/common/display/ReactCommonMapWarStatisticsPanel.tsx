import { useEffect, useState, type ReactNode } from "react";
import { BarChart2 } from "lucide-react";
import {
    FloatText,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    NormalMap_Model_NormalMapModel,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    WarTypes_Constants,
    type Common_View_CommonMapWarStatisticsPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwEmptyState, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

const WarTypeFullArray: WarTypes_Constants.WarTypeId[] = [
    WarTypes_Constants.WarTypeId.MrwStd,
    WarTypes_Constants.WarTypeId.MrwFog,
    WarTypes_Constants.WarTypeId.MmwStd,
    WarTypes_Constants.WarTypeId.MmwFog,
    WarTypes_Constants.WarTypeId.AtwStd,
    WarTypes_Constants.WarTypeId.AtwFog,
    WarTypes_Constants.WarTypeId.McwStd,
    WarTypes_Constants.WarTypeId.McwFog,
    WarTypes_Constants.WarTypeId.CcwStd,
    WarTypes_Constants.WarTypeId.CcwFog,
    WarTypes_Constants.WarTypeId.ScwStd,
    WarTypes_Constants.WarTypeId.ScwFog,
    WarTypes_Constants.WarTypeId.SrwStd,
    WarTypes_Constants.WarTypeId.SrwFog,
];

interface StatisticsRow {
    index           : number;
    isLast          : boolean;
    turnIndex       : number | null;
    totalGames      : number;
    turnGames       : number;
    statisticsArray : number[];
}

function getWarTypeArray(warType: WarTypes_Constants.WarTypeId): WarTypes_Constants.WarTypeId[] {
    const warTypeArray: WarTypes_Constants.WarTypeId[] = [];
    const index = WarTypeFullArray.indexOf(warType);
    for (let i = index + 1; i < WarTypeFullArray.length; ++i) {
        warTypeArray.push(WarTypeFullArray[i]);
    }
    for (let i = 0; i < index; ++i) {
        warTypeArray.push(WarTypeFullArray[i]);
    }
    return warTypeArray;
}

async function getNextWarType(
    warType     : WarTypes_Constants.WarTypeId,
    normalMapId : number,
    ruleId      : number,
): Promise<WarTypes_Constants.WarTypeId | null> {
    const statisticsForRuleArray = (await NormalMap_Model_NormalMapModel.getBriefData(normalMapId))
        ?.getNormalMapExtraData()
        ?.getMapWarStatistics()
        ?.getStatisticsForRuleArray();
    for (const newWarType of getWarTypeArray(warType)) {
        if (statisticsForRuleArray?.find(v => (v.getRuleId() === ruleId) && (v.getWarType() === newWarType))?.getStatisticsForTurnArray()?.length) {
            return newWarType;
        }
    }
    return null;
}

async function getRuleIdArray(normalMapId: number, ruleId: number): Promise<number[]> {
    const ruleIdFullArray = (await NormalMap_Model_NormalMapModel.getRawData(normalMapId))
        ?.getTemplateWarRuleArray()
        ?.map(v => v.getRuleId())
        .sort((v1, v2) => v1 - v2) ?? [];
    const ruleIdArray: number[] = [];
    const index = ruleIdFullArray.indexOf(ruleId);
    for (let i = index + 1; i < ruleIdFullArray.length; ++i) {
        ruleIdArray.push(ruleIdFullArray[i]);
    }
    for (let i = 0; i < index; ++i) {
        ruleIdArray.push(ruleIdFullArray[i]);
    }
    return ruleIdArray;
}

async function getNextRuleId(normalMapId: number, ruleId: number): Promise<number | null> {
    for (const newRuleId of await getRuleIdArray(normalMapId, ruleId)) {
        if ((await getNextWarType(WarTypes_Constants.WarTypeId.Undefined, normalMapId, newRuleId)) != null) {
            return newRuleId;
        }
    }
    return null;
}

export function ReactCommonMapWarStatisticsPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonMapWarStatisticsPanel.OpenData>;
    openData : Common_View_CommonMapWarStatisticsPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [templateWarRuleId, setTemplateWarRuleId] = useState(0);
    const [warType, setWarType] = useState<WarTypes_Constants.WarTypeId>(WarTypes_Constants.WarTypeId.MrwStd);
    const [mapName, setMapName] = useState("");
    const [ruleName, setRuleName] = useState("");
    const [rows, setRows] = useState<StatisticsRow[]>([]);

    useEffect(() => {
        let cancelled = false;
        if (!openData) {
            return;
        }
        const init = async (): Promise<void> => {
            const normalMapId = openData.normalMapId;
            const rawData = await NormalMap_Model_NormalMapModel.getRawData(normalMapId);
            const nextRule = (await getNextRuleId(normalMapId, -1))
                ?? Helpers_Misc.getExisted(rawData?.getTemplateWarRuleArray())[0]?.getRuleId()
                ?? 0;
            const nextWarType = (await getNextWarType(WarTypes_Constants.WarTypeId.Undefined, normalMapId, nextRule))
                ?? WarTypes_Constants.WarTypeId.MrwStd;
            if (!cancelled) {
                setTemplateWarRuleId(nextRule);
                setWarType(nextWarType);
            }
        };
        void init();
        return () => {
            cancelled = true;
        };
    }, [openData]);

    useEffect(() => {
        let cancelled = false;
        if (!openData) {
            return;
        }
        const load = async (): Promise<void> => {
            const normalMapId = openData.normalMapId;
            const [name, rawData, briefData] = await Promise.all([
                NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(normalMapId),
                NormalMap_Model_NormalMapModel.getRawData(normalMapId),
                NormalMap_Model_NormalMapModel.getBriefData(normalMapId),
            ]);
            if (cancelled) {
                return;
            }
            setMapName(name ?? Lang_Constants.UndefinedError);

            const templateWarRule = rawData?.getTemplateWarRuleArray()?.find(v => v.getRuleId() === templateWarRuleId);
            setRuleName(templateWarRule
                ? (Lang_Utils.getLanguageText({ textArray : templateWarRule.getRuleNameArray() }) ?? Lang_Constants.UndefinedError)
                : Lang_Constants.UndefinedError);

            const statisticsForRuleArray = briefData?.getNormalMapExtraData()?.getMapWarStatistics()?.getStatisticsForRuleArray();
            const statisticsForTurnArray = statisticsForRuleArray
                ?.find(v => (v.getRuleId() === templateWarRuleId) && (v.getWarType() === warType))
                ?.getStatisticsForTurnArray();

            if (!statisticsForTurnArray?.length) {
                setRows([]);
                return;
            }

            const dataArray: StatisticsRow[] = [];
            const fullStatisticsArray: number[] = [];
            let totalGames = 0;
            for (const info of statisticsForTurnArray) {
                const turnGames = info.getTotalGames();
                const statisticsArray = info.getGameResultArray();
                dataArray.push({
                    index           : 0,
                    isLast          : false,
                    turnIndex       : info.getTurnIndex(),
                    totalGames      : 0,
                    turnGames,
                    statisticsArray,
                });
                totalGames += turnGames;
                for (let i = 0; i < statisticsArray.length; ++i) {
                    fullStatisticsArray[i] = (fullStatisticsArray[i] ?? 0) + statisticsArray[i];
                }
            }
            dataArray.sort((v1, v2) => Helpers_Misc.getExisted(v1.turnIndex) - Helpers_Misc.getExisted(v2.turnIndex));

            let index = 0;
            for (const row of dataArray) {
                row.totalGames = totalGames;
                row.index = index++;
            }
            dataArray.push({
                index           : index++,
                isLast          : true,
                turnIndex       : null,
                totalGames,
                turnGames       : totalGames,
                statisticsArray : fullStatisticsArray,
            });
            setRows(dataArray);
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [openData, templateWarRuleId, warType]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const handleNextRule = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const nextRuleId = await getNextRuleId(openData.normalMapId, templateWarRuleId);
        if (nextRuleId == null) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0302));
            return;
        }
        const nextWarType = await getNextWarType(WarTypes_Constants.WarTypeId.Undefined, openData.normalMapId, nextRuleId);
        if (nextWarType == null) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0302));
            return;
        }
        setTemplateWarRuleId(nextRuleId);
        setWarType(nextWarType);
    };

    const handleNextWarType = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const nextWarType = await getNextWarType(warType, openData.normalMapId, templateWarRuleId);
        if (nextWarType == null) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0302));
            return;
        }
        setWarType(nextWarType);
    };

    const activePlayerIndexes: number[] = [];
    if (rows.length > 0) {
        const sample = rows[0].statisticsArray;
        for (let p = Players_Constants.PlayerIndex.First; p <= Players_Constants.PlayerIndex.Max; ++p) {
            if (sample[(p - 1) * 2] != null) {
                activePlayerIndexes.push(p);
            }
        }
    }

    return (
        <TwModalFrame
            isOpen={true}
            title={`${Lang_Utils.getText(Lang_TextType.TextType.B0876)} #${openData.normalMapId} ${mapName}`}
            icon={<BarChart2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" size="sm" onClick={() => { void handleNextRule(); }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0318)}
                        </TwButton>
                        <span className="text-xs font-medium" style={{ color : "var(--tw-text-primary)" }}>
                            {`#${templateWarRuleId} ${ruleName}`}
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" size="sm" onClick={() => { void handleNextWarType(); }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0599)}
                        </TwButton>
                        <span className="text-xs font-medium" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getWarTypeName(warType) ?? Lang_Constants.UndefinedError}
                        </span>
                    </div>
                </div>

                {rows.length === 0 ? (
                    <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                ) : (
                    <div className="max-h-[56vh] overflow-auto rounded-lg border" style={{ borderColor : "rgba(148, 163, 184, 0.2)" }}>
                        <table className="w-full border-collapse text-left text-xs">
                            <thead className="sticky top-0" style={{ backgroundColor : "rgba(15, 23, 42, 0.96)" }}>
                                <tr className="border-b" style={{ borderColor : "rgba(148, 163, 184, 0.25)", color : "var(--tw-text-secondary)" }}>
                                    <th className="px-2.5 py-2 font-semibold">
                                        {`${Lang_Utils.getText(Lang_TextType.TextType.Turns)}(${Lang_Utils.getText(Lang_TextType.TextType.B0877)})`}
                                    </th>
                                    {activePlayerIndexes.map(playerIndex => (
                                        <th key={playerIndex} className="px-2.5 py-2 font-semibold">
                                            {`P${playerIndex} (${Lang_Utils.getText(Lang_TextType.TextType.B0550)} / ${Lang_Utils.getText(Lang_TextType.TextType.B0551)} / ${Lang_Utils.getText(Lang_TextType.TextType.B0552)})`}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(row => {
                                    const turnPct = row.totalGames > 0 ? Math.round(row.turnGames * 100 / row.totalGames) : 0;
                                    return (
                                        <tr
                                            key={row.index}
                                            style={{
                                                backgroundColor : row.isLast
                                                    ? "rgba(56, 189, 248, 0.1)"
                                                    : (row.index % 2 === 1 ? "rgba(15, 23, 42, 0.45)" : "transparent"),
                                                color : "var(--tw-text-primary)",
                                            }}
                                        >
                                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono">
                                                {`${row.turnIndex ?? "--"}(${row.turnGames}, ${turnPct}%)`}
                                            </td>
                                            {activePlayerIndexes.map(playerIndex => {
                                                const idx = playerIndex - 1;
                                                const wins = row.statisticsArray[idx * 2] ?? 0;
                                                const loses = row.statisticsArray[idx * 2 + 1] ?? 0;
                                                const draws = row.turnGames - wins - loses;
                                                const denom = row.turnGames || 1;
                                                return (
                                                    <td key={playerIndex} className="whitespace-nowrap px-2.5 py-1.5 font-mono">
                                                        {`${wins}(${Math.round(wins * 100 / denom)}%) / ${loses}(${Math.round(loses * 100 / denom)}%) / ${draws}(${Math.round(draws * 100 / denom)}%)`}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </TwModalFrame>
    );
}
