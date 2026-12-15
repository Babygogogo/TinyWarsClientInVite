import { useCallback, useEffect, useState, type ReactNode } from "react";
import { History, Play } from "lucide-react";
import {
    AuxiliaryTypes_AuxiliaryTypes,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    NormalMap_Model_NormalMapModel,
    ReplayWar_Model_RwModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    type GamePanels_Types,
    type Users_Views_UserWarHistoryPanel,
    type WarTypes_Constants,
} from "../../../internal.ts";
import { TwButton, TwEmptyState, TwModalFrame, TwTabs } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

interface HistoryRow {
    key         : string;
    mapName     : string;
    timestamp   : string;
    extraText   : string;
    extraTone?  : "positive" | "negative" | "neutral";
    replayId    : number | null;
}

function formatHistoryTime(timestamp: number): string {
    const t1 = Lang_Utils.getTimestampShortText(timestamp, { hour : false, minute : false, second : false });
    const t2 = Lang_Utils.getTimestampShortText(timestamp, { year : false, month : false, date : false });
    return `${t1} ${t2}`;
}

export function ReactUserWarHistoryPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Users_Views_UserWarHistoryPanel.OpenData>;
    openData : Users_Views_UserWarHistoryPanel.OpenData | undefined;
}): ReactNode {
    const langTick                    = useGameLanguage();
    const [historyType, setHistory]   = useState<AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType>(
        () => openData?.historyType ?? AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankStd,
    );
    const [rows, setRows]             = useState<HistoryRow[]>([]);
    const [rev, setRev]               = useState(0);

    useEffect(() => {
        if (openData?.historyType != null) {
            setHistory(openData.historyType);
        }
    }, [openData?.historyType]);

    const loadRows = useCallback(async () => {
        const userId = openData?.userId;
        if (userId == null) {
            setRows([]);
            return;
        }
        const info = await Users_Model.getUserPublicInfo(userId);
        const hist = info?.getUserWarHistory();
        if (!hist) {
            setRows([]);
            return;
        }

        if (historyType === AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.Unranked) {
            const rawList = (hist.getMpwUnrankedHistoryArray() ?? []).concat().reverse();
            const built = await Promise.all(rawList.map(async (item, idx) => {
                const normalMapId = item.getNormalMapId() ?? null;
                const warType     = Helpers_Misc.getExisted(item.getWarType()) as WarTypes_Constants.WarTypeId;
                const mapName     = normalMapId == null
                    ? "--"
                    : (await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(normalMapId) ?? Lang_Constants.UndefinedError);
                return {
                    key       : `unranked-${idx}`,
                    mapName   : mapName,
                    timestamp : formatHistoryTime(Helpers_Misc.getExisted(item.getEndTimestamp())),
                    extraText : Lang_Utils.getWarTypeName(warType) ?? Lang_Constants.UndefinedError,
                    extraTone : "neutral" as const,
                    replayId  : item.getReplayId() ?? null,
                };
            }));
            setRows(built);
        } else {
            const rawList = (
                historyType === AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankFow
                    ? hist.getMpwRankedFowHistoryArray()
                    : hist.getMpwRankedStdHistoryArray()
            ) ?? [];
            const reversed = rawList.concat().reverse();
            const built = await Promise.all(reversed.map(async (item, idx) => {
                const normalMapId = item.getNormalMapId() ?? null;
                const newScore    = Helpers_Misc.getExisted(item.getNewScore());
                const deltaScore  = Helpers_Misc.getExisted(item.getDeltaScore());
                const mapName     = normalMapId == null
                    ? "--"
                    : (await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(normalMapId) ?? Lang_Constants.UndefinedError);
                return {
                    key       : `ranked-${historyType}-${idx}`,
                    mapName   : mapName,
                    timestamp : formatHistoryTime(Helpers_Misc.getExisted(item.getEndTimestamp())),
                    extraText : `${newScore}(${deltaScore >= 0 ? "+" : ""}${deltaScore})`,
                    extraTone : (deltaScore >= 0 ? "positive" : "negative") as "positive" | "negative",
                    replayId  : item.getReplayId() ?? null,
                };
            }));
            setRows(built);
        }
    }, [historyType, openData?.userId]);

    useEffect(() => {
        void loadRows();
    }, [loadRows, langTick, rev]);

    useNotify("MsgUserGetPublicInfo", () => setRev(v => v + 1));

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

    const handleReplay = async (replayId: number): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonBlockPanel, {
            title   : Lang_Utils.getText(Lang_TextType.TextType.B0088),
            content : Lang_Utils.getText(Lang_TextType.TextType.A0040),
        });

        const data = await ReplayWar_Model_RwModel.getReplayData(replayId);
        if (data) {
            Helpers_GameFlow.gotoReplayWar(data, replayId);
        } else {
            GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel);
        }
    };

    const isUnranked = historyType === AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.Unranked;

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0201)}
            icon={<History className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-3xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="space-y-3">
                <TwTabs
                    activeId={historyType}
                    onSelect={id => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setHistory(id);
                    }}
                    items={[
                        { id : AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankStd,  label : Lang_Utils.getText(Lang_TextType.TextType.B0415) },
                        { id : AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankFow,  label : Lang_Utils.getText(Lang_TextType.TextType.B0416) },
                        { id : AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.Unranked, label : Lang_Utils.getText(Lang_TextType.TextType.B0912) },
                    ]}
                />

                {rows.length === 0 ? (
                    <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                ) : (
                    <div className="tw-elevated-surface tw-scrollbar tw-touch-scroll max-h-[48vh] overflow-auto">
                        <table className="w-full text-xs tabular-nums">
                            <thead>
                                <tr className="border-b text-left" style={{ borderColor : "var(--tw-border-subtle)", color : "var(--tw-text-muted)" }}>
                                    <th className="px-3 py-2 font-semibold">{Lang_Utils.getText(Lang_TextType.TextType.B0225)}</th>
                                    <th className="px-3 py-2 font-semibold">{Lang_Utils.getText(Lang_TextType.TextType.EndTime)}</th>
                                    <th className="px-3 py-2 font-semibold">
                                        {Lang_Utils.getText(isUnranked ? Lang_TextType.TextType.B0599 : Lang_TextType.TextType.B0060)}
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">{Lang_Utils.getText(Lang_TextType.TextType.B0710)}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row, idx) => (
                                    <tr
                                        key={row.key}
                                        style={{
                                            backgroundColor : idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.03)",
                                            color           : "var(--tw-text-primary)",
                                        }}
                                    >
                                        <td className="px-3 py-2 font-medium">{row.mapName}</td>
                                        <td className="px-3 py-2" style={{ color : "var(--tw-text-secondary)" }}>{row.timestamp}</td>
                                        <td
                                            className="px-3 py-2 font-semibold"
                                            style={{
                                                color : row.extraTone === "positive"
                                                    ? "var(--tw-success)"
                                                    : (row.extraTone === "negative" ? "var(--tw-danger)" : "var(--tw-text-secondary)"),
                                            }}
                                        >
                                            {row.extraText}
                                        </td>
                                        <td className="px-3 py-1.5 text-right">
                                            {row.replayId != null && (
                                                <TwButton
                                                    size="sm"
                                                    variant="secondary"
                                                    icon={<Play className="h-3 w-3" />}
                                                    onClick={() => void handleReplay(row.replayId!)}
                                                >
                                                    {Lang_Utils.getText(Lang_TextType.TextType.B0710)}
                                                </TwButton>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </TwModalFrame>
    );
}
