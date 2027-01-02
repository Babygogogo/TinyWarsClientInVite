import { useCallback, useEffect, useState } from "react";
import {
    Helpers_Text,
    Lang_TextType,
    Notifications_Dispatcher,
    Players_Constants,
    Users_Model,
    Users_Proxy,
    WarTypes_Constants,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Spinner } from "../../primitives/EmptyState.tsx";

export interface UserMpwStatisticsModalProps {
    readonly open: boolean;
    readonly userId: number;
    readonly onClose: () => void;
}

interface StatRowData {
    readonly key: string;
    readonly label: string;
    readonly win: number;
    readonly lose: number;
    readonly draw: number;
    readonly ratioText: string;
}

async function _buildRowsForMode(
    userId: number,
    isFog: boolean,
    rankedLabel: string,
): Promise<StatRowData[]> {
    const rows: StatRowData[] = [];
    const entries: Array<{
        readonly warType: WarTypes_Constants.WarTypeId;
        readonly playersCount: number;
        readonly label: string;
    }> = [
        {
            warType: isFog ? WarTypes_Constants.WarTypeId.MrwFog : WarTypes_Constants.WarTypeId.MrwStd,
            playersCount: 2,
            label: rankedLabel,
        },
    ];
    for (let playersCount = 2; playersCount <= Players_Constants.PlayerIndex.Max; ++playersCount) {
        entries.push({
            warType: isFog ? WarTypes_Constants.WarTypeId.McwFog : WarTypes_Constants.WarTypeId.McwStd,
            playersCount,
            label: `${playersCount}P`,
        });
    }

    for (const entry of entries) {
        const info = await Users_Model.getUserMpwStatisticsData(userId, entry.warType, entry.playersCount).catch(() => null);
        let win = info?.getWins() ?? 0;
        let lose = info?.getLoses() ?? 0;
        let draw = info?.getDraws() ?? 0;

        if (entry.warType === WarTypes_Constants.WarTypeId.McwStd) {
            const [info2, info3] = await Promise.all([
                Users_Model.getUserMpwStatisticsData(userId, WarTypes_Constants.WarTypeId.MmwStd, entry.playersCount).catch(() => null),
                Users_Model.getUserMpwStatisticsData(userId, WarTypes_Constants.WarTypeId.AtwStd, entry.playersCount).catch(() => null),
            ]);
            win += (info2?.getWins() ?? 0) + (info3?.getWins() ?? 0);
            lose += (info2?.getLoses() ?? 0) + (info3?.getLoses() ?? 0);
            draw += (info2?.getDraws() ?? 0) + (info3?.getDraws() ?? 0);
        } else if (entry.warType === WarTypes_Constants.WarTypeId.McwFog) {
            const [info2, info3] = await Promise.all([
                Users_Model.getUserMpwStatisticsData(userId, WarTypes_Constants.WarTypeId.MmwFog, entry.playersCount).catch(() => null),
                Users_Model.getUserMpwStatisticsData(userId, WarTypes_Constants.WarTypeId.AtwFog, entry.playersCount).catch(() => null),
            ]);
            win += (info2?.getWins() ?? 0) + (info3?.getWins() ?? 0);
            lose += (info2?.getLoses() ?? 0) + (info3?.getLoses() ?? 0);
            draw += (info2?.getDraws() ?? 0) + (info3?.getDraws() ?? 0);
        }

        const total = win + lose + draw;
        rows.push({
            key: `${isFog ? "fog" : "std"}-${entry.warType}-${entry.playersCount}`,
            label: entry.label,
            win,
            lose,
            draw,
            ratioText: total > 0 ? Helpers_Text.format("%.2f%%", (win / total) * 100) : "--",
        });
    }

    return rows;
}

export function UserMpwStatisticsModal({ open, userId, onClose }: UserMpwStatisticsModalProps) {
    const { t, tf } = useLang();
    const [nickname, setNickname] = useState<string>(`#${userId}`);
    const [stdRows, setStdRows] = useState<readonly StatRowData[]>([]);
    const [fogRows, setFogRows] = useState<readonly StatRowData[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    const rankedLabel = t(Lang_TextType.TextType.B1075);

    const refresh = useCallback(async (showSpinner = false): Promise<void> => {
        if (showSpinner) {
            setIsLoading(true);
        }
        try {
            const [name, std, fog] = await Promise.all([
                Users_Model.getUserNickname(userId).catch(() => null),
                _buildRowsForMode(userId, false, rankedLabel),
                _buildRowsForMode(userId, true, rankedLabel),
            ]);
            setNickname(name ?? `#${userId}`);
            setStdRows(std);
            setFogRows(fog);
        } finally {
            if (showSpinner) {
                setIsLoading(false);
            }
        }
    }, [userId, rankedLabel]);

    useEffect(() => {
        if (!open) {
            return;
        }
        void Users_Proxy.reqUserGetPublicInfo(userId);
        void refresh(true);

        const removeListeners = Notifications_Dispatcher.addEventListeners([
            {
                type: "MsgUserGetPublicInfo",
                callback: () => {
                    void refresh(false);
                },
            },
        ], null);

        return () => {
            removeListeners();
        };
    }, [open, userId, refresh]);

    const renderTable = (title: string, rows: readonly StatRowData[], tableId: string) => (
        <section data-mpw-stats-table={tableId} className="overflow-hidden rounded-panel border border-border-default bg-surface-1">
            <h3 className="border-b border-border-subtle bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-primary">
                {title}
            </h3>
            <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                    <thead>
                        <tr className="border-b border-border-subtle bg-surface-2/60 text-text-secondary">
                            <th className="px-2.5 py-1.5 text-left font-medium">#</th>
                            <th className="px-2.5 py-1.5 text-right font-medium">{t(Lang_TextType.TextType.B0550)}</th>
                            <th className="px-2.5 py-1.5 text-right font-medium">{t(Lang_TextType.TextType.B0551)}</th>
                            <th className="px-2.5 py-1.5 text-right font-medium">{t(Lang_TextType.TextType.B0552)}</th>
                            <th className="px-2.5 py-1.5 text-right font-medium">{t(Lang_TextType.TextType.B0553)}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                        {rows.map((row, idx) => (
                            <tr
                                key={row.key}
                                className={idx % 2 === 0 ? "bg-surface-1" : "bg-surface-2/40"}
                            >
                                <td className="px-2.5 py-1.5 font-medium text-text-primary">{row.label}</td>
                                <td className="tw-tabular px-2.5 py-1.5 text-right font-mono text-status-success">{row.win}</td>
                                <td className="tw-tabular px-2.5 py-1.5 text-right font-mono text-status-error">{row.lose}</td>
                                <td className="tw-tabular px-2.5 py-1.5 text-right font-mono text-text-secondary">{row.draw}</td>
                                <td className="tw-tabular px-2.5 py-1.5 text-right font-mono font-semibold text-text-primary">{row.ratioText}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserMpwStatisticsPanel"
            scope="route"
            layer={25}
            containerClassName="z-[34]"
            size="lg"
            title={tf(Lang_TextType.TextType.F0009, nickname)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            {isLoading && stdRows.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12">
                    <Spinner size="md" label={t(Lang_TextType.TextType.A0040)} />
                    <span className="text-sm text-text-secondary">{t(Lang_TextType.TextType.A0040)}</span>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {renderTable(t(Lang_TextType.TextType.B0548), stdRows, "std")}
                    {renderTable(t(Lang_TextType.TextType.B0549), fogRows, "fog")}
                </div>
            )}
        </AdaptiveOverlay>
    );
}
