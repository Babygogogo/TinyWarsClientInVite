import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BarChart2 } from "lucide-react";
import {
    GamePanels_Manager,
    Helpers_Text,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    WarTypes_Constants,
    type GamePanels_Types,
    type Users_Views_UserMpwStatisticsPanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

interface StatRow {
    key   : string;
    label : string;
    wins  : number;
    loses : number;
    draws : number;
    ratio : string;
}

async function buildStatsRows(userId: number, hasFog: boolean): Promise<StatRow[]> {
    const rankType    = hasFog ? WarTypes_Constants.WarTypeId.MrwFog : WarTypes_Constants.WarTypeId.MrwStd;
    const customType  = hasFog ? WarTypes_Constants.WarTypeId.McwFog : WarTypes_Constants.WarTypeId.McwStd;
    const matchType   = hasFog ? WarTypes_Constants.WarTypeId.MmwFog : WarTypes_Constants.WarTypeId.MmwStd;
    const tourneyType = hasFog ? WarTypes_Constants.WarTypeId.AtwFog : WarTypes_Constants.WarTypeId.AtwStd;

    const rows: StatRow[] = [];

    const rankInfo = await Users_Model.getUserMpwStatisticsData(userId, rankType, 2);
    const rw = rankInfo?.getWins() ?? 0;
    const rl = rankInfo?.getLoses() ?? 0;
    const rd = rankInfo?.getDraws() ?? 0;
    const rt = rw + rl + rd;
    rows.push({
        key   : `mrw-${hasFog}`,
        label : Lang_Utils.getText(Lang_TextType.TextType.B1075) ?? "Ranked",
        wins  : rw,
        loses : rl,
        draws : rd,
        ratio : rt ? Helpers_Text.format("%.2f", (rw / rt) * 100) : "--",
    });

    for (let playersCount = 2; playersCount <= Players_Constants.PlayerIndex.Max; ++playersCount) {
        const [i1, i2, i3] = await Promise.all([
            Users_Model.getUserMpwStatisticsData(userId, customType, playersCount),
            Users_Model.getUserMpwStatisticsData(userId, matchType, playersCount),
            Users_Model.getUserMpwStatisticsData(userId, tourneyType, playersCount),
        ]);
        const wins  = (i1?.getWins() ?? 0) + (i2?.getWins() ?? 0) + (i3?.getWins() ?? 0);
        const loses = (i1?.getLoses() ?? 0) + (i2?.getLoses() ?? 0) + (i3?.getLoses() ?? 0);
        const draws = (i1?.getDraws() ?? 0) + (i2?.getDraws() ?? 0) + (i3?.getDraws() ?? 0);
        const total = wins + loses + draws;
        rows.push({
            key   : `mcw-${hasFog}-${playersCount}`,
            label : `${playersCount}P`,
            wins  : wins,
            loses : loses,
            draws : draws,
            ratio : total ? Helpers_Text.format("%.2f", (wins / total) * 100) : "--",
        });
    }

    return rows;
}

export function ReactUserMpwStatisticsPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Users_Views_UserMpwStatisticsPanel.OpenData>;
    openData : Users_Views_UserMpwStatisticsPanel.OpenData | undefined;
}): ReactNode {
    const langTick              = useGameLanguage();
    const userId                = openData?.userId;
    const [nickname, setNick]   = useState("");
    const [stdRows, setStdRows] = useState<StatRow[]>([]);
    const [fogRows, setFogRows] = useState<StatRow[]>([]);
    const [rev, setRev]         = useState(0);

    const loadStats = useCallback(async () => {
        if (userId == null) {
            return;
        }
        const [nick, std, fog] = await Promise.all([
            Users_Model.getUserNickname(userId),
            buildStatsRows(userId, false),
            buildStatsRows(userId, true),
        ]);
        setNick(nick ?? "");
        setStdRows(std);
        setFogRows(fog);
    }, [userId]);

    useEffect(() => {
        if (userId != null) {
            Users_Proxy.reqUserGetPublicInfo(userId);
        }
    }, [userId]);

    useEffect(() => {
        void loadStats();
    }, [loadStats, langTick, rev]);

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

    if (userId == null) {
        return null;
    }

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getFormattedText(Lang_TextType.TextType.F0009, nickname)}
            icon={<BarChart2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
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
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <StatTable title={Lang_Utils.getText(Lang_TextType.TextType.B0553)} rows={stdRows} />
                <StatTable title={Lang_Utils.getText(Lang_TextType.TextType.B0549)} rows={fogRows} />
            </div>
        </TwModalFrame>
    );
}

function StatTable({ title, rows }: { title: string | null; rows: readonly StatRow[] }): ReactNode {
    return (
        <div className="tw-elevated-surface overflow-hidden">
            <div
                className="border-b px-3.5 py-2 text-xs font-bold tracking-wide"
                style={{ borderColor : "var(--tw-border-subtle)", color : "var(--tw-accent-primary)" }}
            >
                {title ?? "--"}
            </div>
            <table className="w-full text-xs tabular-nums">
                <thead>
                    <tr className="border-b text-left" style={{ borderColor : "var(--tw-border-subtle)", color : "var(--tw-text-muted)" }}>
                        <th className="px-3 py-1.5 font-semibold">{Lang_Utils.getText(Lang_TextType.TextType.B0548)}</th>
                        <th className="px-2 py-1.5 text-right font-semibold">{Lang_Utils.getText(Lang_TextType.TextType.B0550)}</th>
                        <th className="px-2 py-1.5 text-right font-semibold">{Lang_Utils.getText(Lang_TextType.TextType.B0551)}</th>
                        <th className="px-2 py-1.5 text-right font-semibold">{Lang_Utils.getText(Lang_TextType.TextType.B0552)}</th>
                        <th className="px-3 py-1.5 text-right font-semibold">%</th>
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
                            <td className="px-3 py-1.5 font-semibold">{row.label}</td>
                            <td className="px-2 py-1.5 text-right">{row.wins}</td>
                            <td className="px-2 py-1.5 text-right">{row.loses}</td>
                            <td className="px-2 py-1.5 text-right">{row.draws}</td>
                            <td className="px-3 py-1.5 text-right font-semibold" style={{ color : "var(--tw-accent-secondary)" }}>
                                {row.ratio}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
