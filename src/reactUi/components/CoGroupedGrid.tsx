import type { ReactNode } from "react";
import { Cos_Constants, Lang_Constants, type GameConfigs_GameConfig } from "../../internal.ts";
import { CoEyeImage } from "./GameSprites.tsx";

export interface CoGroupedItem {
    id              : number;
    coId            : number;
    name            : string;
    secondaryText?  : string;
}

export function groupCoItemsByDisplayCategoryAndForce(
    items: readonly CoGroupedItem[],
    gameConfig: GameConfigs_GameConfig.GameConfig,
): Array<{ displayCategoryId : number; items : CoGroupedItem[] }> {
    const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name));
    const groups: Array<{ displayCategoryId : number; items : CoGroupedItem[] }> = [];

    for (const displayCategoryId of Cos_Constants.DisplayCategoryArray) {
        const categoryItems: CoGroupedItem[] = [];
        for (const forceId of Cos_Constants.ForceArray) {
            for (const item of sorted) {
                const cfg = gameConfig.getCoBasicCfg(item.coId);
                if (cfg && cfg.getDisplayCategoryId() === displayCategoryId && cfg.getForce() === forceId) {
                    categoryItems.push(item);
                }
            }
        }
        if (categoryItems.length > 0) {
            groups.push({
                displayCategoryId : displayCategoryId,
                items             : categoryItems,
            });
        }
    }

    // Fallback for any item whose force/category isn't in standard arrays
    const groupedIds = new Set(groups.flatMap(g => g.items.map(i => i.id)));
    const leftovers  = sorted.filter(i => !groupedIds.has(i.id));
    if (leftovers.length > 0) {
        groups.push({ displayCategoryId : -1, items : leftovers });
    }

    return groups;
}

export function CoGroupedGrid({
    gameConfig,
    items,
    isBan = false,
    showCoId = false,
    isSelected,
    isPreviewing,
    onItemClick,
}: {
    gameConfig   : GameConfigs_GameConfig.GameConfig;
    items        : readonly CoGroupedItem[];
    isBan?       : boolean;
    showCoId?    : boolean;
    isSelected   : (item: CoGroupedItem) => boolean;
    isPreviewing?: (item: CoGroupedItem) => boolean;
    onItemClick  : (item: CoGroupedItem) => void;
}): ReactNode {
    const groups = groupCoItemsByDisplayCategoryAndForce(items, gameConfig);

    return (
        <div className="space-y-3">
            {groups.map((group, gIdx) => (
                <div key={group.displayCategoryId} className="space-y-2">
                    {gIdx > 0 && (
                        <div className="h-px w-full opacity-35" style={{ backgroundColor : "var(--tw-border-strong)" }} />
                    )}
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {group.items.map(item => {
                            const selected   = isSelected(item);
                            const previewing = isPreviewing?.(item) ?? false;
                            const borderBg   = selected
                                ? (isBan ? "var(--tw-metallic-border-danger)" : "var(--tw-metallic-border-accent)")
                                : "var(--tw-metallic-border)";
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => onItemClick(item)}
                                    className={`tw-chamfer-control cursor-pointer text-left transition hover:brightness-110 ${previewing ? "ring-1 ring-[var(--tw-accent-secondary)]" : ""}`}
                                    style={{ background : borderBg }}
                                >
                                    <div
                                        className="tw-chamfer-control-inner flex items-center gap-2 px-2 py-1.5"
                                        style={{
                                            backgroundColor : selected
                                                ? (isBan ? "rgba(239, 68, 68, 0.22)" : "var(--tw-bg-subtle)")
                                                : "var(--tw-bg-elevated)",
                                        }}
                                    >
                                        <CoEyeImage
                                            gameConfig={gameConfig}
                                            coId={item.coId}
                                            width={42}
                                            height={20}
                                            className="shrink-0"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div
                                                className="truncate text-xs font-semibold"
                                                style={{ color : "var(--tw-text-primary)" }}
                                            >
                                                {item.name || Lang_Constants.UndefinedError}
                                            </div>
                                            {(showCoId || item.secondaryText) && (
                                                <div className="truncate text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                                    {item.secondaryText ?? `ID ${item.coId}`}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            ))}
        </div>
    );
}
