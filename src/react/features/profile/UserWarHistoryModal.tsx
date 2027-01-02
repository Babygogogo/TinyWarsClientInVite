import { useCallback, useEffect, useState } from "react";
import { Play } from "lucide-react";
import {
    AuxiliaryTypes_AuxiliaryTypes,
    Helpers_GameFlow,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    NormalMap_Model_NormalMapModel,
    Notifications_Dispatcher,
    ReplayWar_Model_RwModel,
    UiBridges_AppUiBridge,
    Users_Model,
    type WarTypes_Constants,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState, Spinner } from "../../primitives/EmptyState.tsx";
import { cn } from "../../utils/cn.ts";

export interface UserWarHistoryModalProps {
    readonly open: boolean;
    readonly userId: number;
    readonly initialHistoryType: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType;
    readonly onClose: () => void;
}

interface HistoryRow {
    readonly key: string;
    readonly normalMapId: number | null;
    readonly mapName: string;
    readonly timestamp: number;
    readonly replayId: number | null;
    readonly newScore?: number;
    readonly deltaScore?: number;
    readonly warType?: WarTypes_Constants.WarTypeId;
}

function _formatTimestamp(timestamp: number): string {
    try {
        const d = Lang_Utils.getTimestampShortText(timestamp, { hour: false, minute: false, second: false });
        const tm = Lang_Utils.getTimestampShortText(timestamp, { year: false, month: false, date: false });
        return `${d} ${tm}`;
    } catch {
        return "--";
    }
}

export function UserWarHistoryModal({
    open,
    userId,
    initialHistoryType,
    onClose,
}: UserWarHistoryModalProps) {
    const { t } = useLang();
    const [historyType, setHistoryType] = useState<AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType>(initialHistoryType);
    const [rows, setRows] = useState<readonly HistoryRow[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    useEffect(() => {
        if (open) {
            setHistoryType(initialHistoryType);
        }
    }, [open, initialHistoryType]);

    const loadHistory = useCallback(async (type: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType): Promise<void> => {
        setIsLoading(true);
        try {
            const info = await Users_Model.getUserPublicInfo(userId).catch(() => null);
            const history = info?.getUserWarHistory();
            const rawList: Array<{
                readonly key: string;
                readonly normalMapId: number | null;
                readonly timestamp: number;
                readonly replayId: number | null;
                readonly newScore?: number;
                readonly deltaScore?: number;
                readonly warType?: WarTypes_Constants.WarTypeId;
            }> = [];

            if (type === AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankStd) {
                const list = (history?.getMpwRankedStdHistoryArray() ?? []).concat().reverse();
                list.forEach((item, idx) => {
                    rawList.push({
                        key: `std-${idx}-${item.getEndTimestamp() ?? 0}`,
                        normalMapId: item.getNormalMapId() ?? null,
                        timestamp: item.getEndTimestamp() ?? 0,
                        newScore: item.getNewScore() ?? 0,
                        deltaScore: item.getDeltaScore() ?? 0,
                        replayId: item.getReplayId() ?? null,
                    });
                });
            } else if (type === AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankFow) {
                const list = (history?.getMpwRankedFowHistoryArray() ?? []).concat().reverse();
                list.forEach((item, idx) => {
                    rawList.push({
                        key: `fog-${idx}-${item.getEndTimestamp() ?? 0}`,
                        normalMapId: item.getNormalMapId() ?? null,
                        timestamp: item.getEndTimestamp() ?? 0,
                        newScore: item.getNewScore() ?? 0,
                        deltaScore: item.getDeltaScore() ?? 0,
                        replayId: item.getReplayId() ?? null,
                    });
                });
            } else {
                const list = (history?.getMpwUnrankedHistoryArray() ?? []).concat().reverse();
                list.forEach((item, idx) => {
                    rawList.push({
                        key: `unr-${idx}-${item.getEndTimestamp() ?? 0}`,
                        normalMapId: item.getNormalMapId() ?? null,
                        timestamp: item.getEndTimestamp() ?? 0,
                        warType: (item.getWarType() ?? undefined) as WarTypes_Constants.WarTypeId | undefined,
                        replayId: item.getReplayId() ?? null,
                    });
                });
            }

            const resolvedRows: HistoryRow[] = await Promise.all(
                rawList.map(async item => ({
                    ...item,
                    mapName: item.normalMapId == null
                        ? "--"
                        : ((await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(item.normalMapId).catch(() => null)) ?? Lang_Constants.UndefinedError),
                })),
            );
            setRows(resolvedRows);
        } finally {
            setIsLoading(false);
        }
    }, [userId]);

    useEffect(() => {
        if (!open) {
            return;
        }
        void loadHistory(historyType);

        const removeListeners = Notifications_Dispatcher.addEventListeners([
            {
                type: "MsgUserGetPublicInfo",
                callback: () => {
                    void loadHistory(historyType);
                },
            },
        ], null);

        return () => {
            removeListeners();
        };
    }, [open, historyType, loadHistory]);

    const handleWatchReplay = async (replayId: number): Promise<void> => {
        await UiBridges_AppUiBridge.withBlock(
            {
                title: Lang_Utils.getText(Lang_TextType.TextType.B0088),
                content: Lang_Utils.getText(Lang_TextType.TextType.A0040),
            },
            async () => {
                const data = await ReplayWar_Model_RwModel.getReplayData(replayId);
                if (data) {
                    onClose();
                    await Helpers_GameFlow.gotoReplayWar(data, replayId);
                }
            },
        );
    };

    const isRanked = historyType !== AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.Unranked;

    const tabs: ReadonlyArray<{
        readonly id: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType;
        readonly label: string;
    }> = [
        { id: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankStd, label: t(Lang_TextType.TextType.B0415) },
        { id: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankFow, label: t(Lang_TextType.TextType.B0416) },
        { id: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.Unranked, label: t(Lang_TextType.TextType.B0912) },
    ];

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserWarHistoryPanel"
            scope="route"
            layer={25}
            containerClassName="z-[34]"
            size="lg"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.B0201)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            bodyClassName="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
            footer={(
                <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div role="tablist" className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border-subtle pb-1.5">
                {tabs.map(tab => {
                    const active = tab.id === historyType;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            data-history-tab={tab.id}
                            onClick={() => setHistoryType(tab.id)}
                            className={cn(
                                "inline-flex min-h-[var(--tw-control-height-sm)] shrink-0 cursor-pointer items-center whitespace-nowrap rounded-control border px-3 py-1 text-xs font-medium",
                                "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                active
                                    ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                    : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-default hover:text-text-primary",
                            )}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto rounded-panel border border-border-subtle bg-surface-1">
                {isLoading ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-12">
                        <Spinner size="md" label={t(Lang_TextType.TextType.A0040)} />
                        <span className="text-sm text-text-secondary">{t(Lang_TextType.TextType.A0040)}</span>
                    </div>
                ) : rows.length === 0 ? (
                    <EmptyState title={t(Lang_TextType.TextType.B0278)} className="py-10" />
                ) : (
                    <table className="w-full border-collapse text-xs">
                        <thead className="sticky top-0 bg-surface-2 text-text-secondary">
                            <tr className="border-b border-border-subtle">
                                <th className="px-2.5 py-2 text-left font-medium">{t(Lang_TextType.TextType.B0225)}</th>
                                <th className="hidden px-2.5 py-2 text-left font-medium sm:table-cell">{t(Lang_TextType.TextType.EndTime)}</th>
                                <th className="px-2.5 py-2 text-right font-medium">
                                    {isRanked ? t(Lang_TextType.TextType.B0060) : t(Lang_TextType.TextType.B0599)}
                                </th>
                                <th className="px-2.5 py-2 text-right font-medium">{t(Lang_TextType.TextType.B0710)}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                            {rows.map((row, idx) => {
                                const delta = row.deltaScore ?? 0;
                                return (
                                    <tr key={row.key} className={idx % 2 === 0 ? "bg-surface-1" : "bg-surface-2/40"}>
                                        <td className="px-2.5 py-2">
                                            <div className="font-medium text-text-primary">{row.mapName}</div>
                                            <div className="tw-tabular font-mono text-[11px] text-text-muted sm:hidden">
                                                {_formatTimestamp(row.timestamp)}
                                            </div>
                                        </td>
                                        <td className="tw-tabular hidden whitespace-nowrap px-2.5 py-2 font-mono text-text-secondary sm:table-cell">
                                            {_formatTimestamp(row.timestamp)}
                                        </td>
                                        <td className="tw-tabular whitespace-nowrap px-2.5 py-2 text-right font-mono">
                                            {isRanked ? (
                                                <span>
                                                    <span className="font-semibold text-text-primary">{row.newScore ?? 0}</span>
                                                    <span
                                                        className={cn(
                                                            "ml-1",
                                                            delta > 0
                                                                ? "text-status-success"
                                                                : delta < 0
                                                                    ? "text-status-error"
                                                                    : "text-text-muted",
                                                        )}
                                                    >
                                                        {`(${delta >= 0 ? "+" : ""}${delta})`}
                                                    </span>
                                                </span>
                                            ) : (
                                                <span className="text-text-secondary">
                                                    {row.warType != null
                                                        ? (Lang_Utils.getWarTypeName(row.warType) ?? Lang_Constants.UndefinedError)
                                                        : "--"}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-2.5 py-2 text-right">
                                            {row.replayId != null && (
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    data-replay-btn={row.replayId}
                                                    leftIcon={<Play className="size-3" aria-hidden="true" />}
                                                    onClick={() => {
                                                        void handleWatchReplay(row.replayId!);
                                                    }}
                                                >
                                                    {t(Lang_TextType.TextType.B0710)}
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </AdaptiveOverlay>
    );
}
