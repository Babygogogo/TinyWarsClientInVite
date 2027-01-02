import { CheckCircle2, Circle } from "lucide-react";
import {
    BaseWar_Model_BwHudHelpers,
    Lang_TextType,
    Lang_Utils,
    type UiBridges_PanelOpenDataMap,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { cn } from "../../utils/cn.ts";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";

export interface TaskObjectiveModalProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwTaskObjectivePanel">;
    readonly onClose: () => void;
}

export function TaskObjectiveModal({ openData, onClose }: TaskObjectiveModalProps) {
    const { t, languageType } = useLang();
    const war = openData.war;

    const mainList = BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives(war, true);
    const subList = BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives(war, false);

    const renderSection = (title: string, items: typeof mainList, testId: string) => (
        <section data-objective-section={testId} className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                {title}
            </h3>
            {items.length === 0 ? (
                <div className="rounded-control border border-border-subtle bg-surface-2 px-3 py-2 text-sm text-text-muted">
                    ----
                </div>
            ) : (
                <div className="flex flex-col gap-1.5">
                    {items.map(item => {
                        const progressText = item.maxProgress == null
                            ? `(${item.currentProgress})`
                            : `(${item.currentProgress} / ${item.maxProgress})`;
                        const desc = Lang_Utils.getLanguageText({
                            textArray: item.taskObjective.getDesc(),
                            languageType,
                        }) ?? "";
                        return (
                            <div
                                key={item.objectiveId}
                                data-objective-id={item.objectiveId}
                                data-completed={item.isCompleted ? "true" : "false"}
                                className={cn(
                                    "flex items-start gap-2 rounded-control border px-3 py-2 text-sm",
                                    item.isCompleted
                                        ? "border-status-success-border bg-surface-2 text-text-secondary"
                                        : "border-border-subtle bg-surface-2 text-text-primary",
                                )}
                            >
                                {item.maxProgress != null && (
                                    item.isCompleted ? (
                                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-success" aria-hidden="true" />
                                    ) : (
                                        <Circle className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden="true" />
                                    )
                                )}
                                <div className="min-w-0 flex-1 whitespace-normal break-words leading-snug">
                                    <span className="tw-tabular mr-1.5 font-mono text-xs font-semibold text-accent-gold">
                                        {progressText}
                                    </span>
                                    <span>{desc}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwTaskObjectivePanel"
            zClassName={WAR_DIALOG_Z_BASE}
            size="md"
            title={t(Lang_TextType.TextType.B1214)}
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="flex flex-col gap-4">
                {renderSection(t(Lang_TextType.TextType.B1217), mainList, "main")}
                {renderSection(t(Lang_TextType.TextType.B1220), subList, "sub")}
            </div>
        </WarDialogOverlay>
    );
}
