import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
    Common_Model_CommonProxy,
    Lang_TextType,
    Lang_Utils,
} from "../../../internal.ts";
import type { S as ServerStatusResponse } from "../../../proto/schema/CommonProto/NetMessage/MsgCommonGetServerStatus/S.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Spinner } from "../../primitives/EmptyState.tsx";

export interface ServerStatusModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function ServerStatusModal({ open, onClose }: ServerStatusModalProps) {
    const { t } = useLang();
    const [statusData, setStatusData] = useState<ServerStatusResponse | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const fetchStatus = useCallback(async (): Promise<void> => {
        setIsLoading(true);
        try {
            const res = await Common_Model_CommonProxy.reqCommonGetServerStatus();
            if (res.ok) {
                setStatusData(res.data);
            }
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!open) {
            return;
        }
        void fetchStatus();
    }, [open, fetchStatus]);

    const totalOnlineTime = statusData?.getTotalOnlineTime();
    const newAccounts = statusData?.getNewAccounts();
    const activeAccounts = statusData?.getActiveAccounts();
    const ongoingMpwInfo = statusData?.getOngoingMpwInfo();

    const rows = statusData != null ? [
        {
            id: "accounts",
            label: t(Lang_TextType.TextType.B0328),
            value: String(statusData.getTotalAccounts()),
        },
        {
            id: "onlineTime",
            label: t(Lang_TextType.TextType.B0329),
            value: (() => {
                if (totalOnlineTime == null) {
                    return "--";
                }
                try {
                    return Lang_Utils.getTimeDurationText(totalOnlineTime, " ");
                } catch {
                    return "--";
                }
            })(),
        },
        {
            id: "newAccounts",
            label: t(Lang_TextType.TextType.B0330),
            value: newAccounts == null ? "--" : newAccounts.join(" / "),
        },
        {
            id: "activeAccounts",
            label: t(Lang_TextType.TextType.B0331),
            value: activeAccounts == null ? "--" : activeAccounts.join(" / "),
        },
        {
            id: "ongoingMpw",
            label: t(Lang_TextType.TextType.B1101),
            value: ongoingMpwInfo == null
                ? "--"
                : `${ongoingMpwInfo[0]} (${t(Lang_TextType.TextType.Players)}: ${ongoingMpwInfo[1]})`,
        },
    ] : [];

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CommonServerStatusPanel"
            scope="route"
            layer={15}
            containerClassName="z-[32]"
            size="md"
            title={t(Lang_TextType.TextType.B0327)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        loading={isLoading}
                        leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
                        onClick={() => {
                            void fetchStatus();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0327)}
                    </Button>
                    <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </>
            )}
        >
            {isLoading && statusData == null ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10">
                    <Spinner size="md" label={t(Lang_TextType.TextType.A0040)} />
                    <span className="text-sm text-text-secondary">{t(Lang_TextType.TextType.A0040)}</span>
                </div>
            ) : (
                <div className="flex flex-col gap-2">
                    {rows.map(row => (
                        <div
                            key={row.id}
                            data-server-stat={row.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2.5"
                        >
                            <span className="text-[13px] font-medium text-text-secondary">{row.label}</span>
                            <span className="tw-tabular font-mono text-sm font-semibold text-text-primary">
                                {row.value}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </AdaptiveOverlay>
    );
}
