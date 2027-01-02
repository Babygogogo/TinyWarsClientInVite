import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import {
    CustomCounters_Constants,
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    SingleCustomWars_War,
    SingleFreeWars_War,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import type { BwCustomCounterListOpenData } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { cn } from "../../utils/cn.ts";
import { WAR_DIALOG_Z_CHILD, WarDialogOverlay } from "./WarDialogOverlay.tsx";

export interface CustomCounterListModalProps {
    readonly openData: BwCustomCounterListOpenData;
    readonly onClose: () => void;
}

export function CustomCounterListModal({ openData, onClose }: CustomCounterListModalProps) {
    const { t } = useLang();
    const war = openData.war;
    const [revision, setRevision] = useState(0);
    void revision;

    useEffect(() => {
        return Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "WarEventFullDataChanged",
                    callback: () => setRevision(prev => prev + 1),
                },
                {
                    type: "BwCustomCountersChanged",
                    callback: () => setRevision(prev => prev + 1),
                },
            ],
            null,
        );
    }, []);

    const canModify = (war instanceof SingleCustomWars_War.War) || (war instanceof SingleFreeWars_War.War);
    const warEventManager = war.getWarEventManager();
    const nameList = warEventManager.getWarEventFullData()?.getCustomCounterNameArray() ?? [];

    const ids: number[] = [];
    for (let id = CustomCounters_Constants.Constants.MinId; id <= CustomCounters_Constants.Constants.MaxId; ++id) {
        ids.push(id);
    }

    const handleEdit = (id: number): void => {
        if (!canModify) {
            return;
        }
        UiBridges_AppUiBridge.inputInteger({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B1143),
            minValue: Number.MIN_SAFE_INTEGER,
            maxValue: Number.MAX_SAFE_INTEGER,
            currentValue: warEventManager.getCustomCounter(id),
            callback: num => {
                warEventManager.setCustomCounter(id, num);
                setRevision(prev => prev + 1);
            },
        });
    };

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwCustomCounterListPanel"
            zClassName={WAR_DIALOG_Z_CHILD}
            size="md"
            title={t(Lang_TextType.TextType.B1143)}
            description={canModify ? t(Lang_TextType.TextType.A0785) : undefined}
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {ids.map(id => {
                    const nameInfo = nameList.find(v => (v.getId() ?? 0) === id);
                    const value = warEventManager.getCustomCounter(id);
                    return (
                        <button
                            key={id}
                            type="button"
                            disabled={!canModify}
                            data-custom-counter-id={id}
                            onClick={() => handleEdit(id)}
                            className={cn(
                                "flex min-h-10 items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-1.5 text-left text-xs",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                canModify && "cursor-pointer hover:border-border-strong",
                            )}
                        >
                            <span className="min-w-0 flex-1 truncate text-text-secondary">
                                {`#${id} ${nameInfo?.getName() ?? ""}`}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1">
                                <span className="tw-tabular font-mono text-sm font-semibold text-accent-gold">
                                    {value}
                                </span>
                                {canModify && <Pencil className="size-3 text-text-muted" aria-hidden="true" />}
                            </span>
                        </button>
                    );
                })}
            </div>
        </WarDialogOverlay>
    );
}
