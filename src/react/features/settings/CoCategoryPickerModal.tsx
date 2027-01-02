import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import {
    Cos_Constants,
    type GameConfigs_GameConfig,
    Helpers_ImageSource,
    Lang_TextType,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { Input } from "../../primitives/Input.tsx";
import { CoEyeFrame } from "../profile/GameSprites.tsx";
import { cn } from "../../utils/cn.ts";

export interface CoCategoryPickerModalProps {
    readonly open: boolean;
    readonly gameConfig: GameConfigs_GameConfig.GameConfig | null;
    readonly currentCoCategoryId: number | null;
    readonly onSelect: (coCategoryId: number) => void;
    readonly onClose: () => void;
}

export function CoCategoryPickerModal({
    open,
    gameConfig,
    currentCoCategoryId,
    onSelect,
    onClose,
}: CoCategoryPickerModalProps) {
    const { t } = useLang();
    const [searchText, setSearchText] = useState("");

    const groups = useMemo(() => {
        if (gameConfig == null) {
            return [];
        }
        const normalized = searchText.trim().toLocaleLowerCase();
        const availableIds = gameConfig.getAllEnabledCoCategoryIdArray();
        const coEntries = availableIds.map(coCategoryId => {
            const coId = gameConfig.getCoIdByCategoryId(coCategoryId);
            const basicCfg = coId != null ? gameConfig.getCoBasicCfg(coId) : null;
            const categoryCfg = gameConfig.getCoCategoryCfg(coCategoryId);
            const name = categoryCfg?.getName() ?? basicCfg?.getName() ?? `#${coCategoryId}`;
            return {
                coCategoryId,
                coId,
                name,
                displayCategoryId: basicCfg?.getDisplayCategoryId() ?? 0,
                force: basicCfg?.getForce() ?? 0,
            };
        }).filter(entry => (
            normalized.length === 0 || entry.name.toLocaleLowerCase().includes(normalized)
        )).sort((a, b) => a.name.localeCompare(b.name));

        const grouped: Array<{
            readonly key: string;
            readonly items: typeof coEntries;
        }> = [];

        for (const displayCategory of Cos_Constants.DisplayCategoryArray) {
            for (const force of Cos_Constants.ForceArray) {
                const items = coEntries.filter(
                    e => e.displayCategoryId === displayCategory && e.force === force,
                );
                if (items.length > 0) {
                    grouped.push({
                        key: `${displayCategory}-${force}`,
                        items,
                    });
                }
            }
        }
        return grouped;
    }, [gameConfig, searchText]);

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CoCategoryPickerModal"
            scope="route"
            layer={20}
            containerClassName="z-[32]"
            size="lg"
            title={t(Lang_TextType.TextType.B0145)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            bodyClassName="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
            footer={(
                <Button variant="secondary" sfx="cancel" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0154)}
                </Button>
            )}
        >
            <Input
                value={searchText}
                placeholder={t(Lang_TextType.TextType.B0132)}
                leftSlot={<Search className="size-4" aria-hidden="true" />}
                rightSlot={searchText.length > 0 ? (
                    <button
                        type="button"
                        aria-label={t(Lang_TextType.TextType.B0154)}
                        onClick={() => setSearchText("")}
                        className="inline-flex cursor-pointer items-center justify-center rounded-control p-0.5 text-text-muted hover:text-text-primary"
                    >
                        <X className="size-3.5" aria-hidden="true" />
                    </button>
                ) : undefined}
                onChange={event => setSearchText(event.target.value)}
            />

            <div className="min-h-0 flex-1 overflow-y-auto rounded-control border border-border-subtle bg-surface-1 p-2">
                {groups.length === 0 ? (
                    <EmptyState title={t(Lang_TextType.TextType.B0278)} />
                ) : (
                    <div className="flex flex-col gap-3">
                        {groups.map(group => (
                            <div key={group.key} className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                                {group.items.map(item => {
                                    const isSelected = currentCoCategoryId === item.coCategoryId;
                                    const eyeKey = (gameConfig != null && item.coId != null)
                                        ? Helpers_ImageSource.getCoEye(gameConfig, item.coId, true)
                                        : null;
                                    return (
                                        <button
                                            key={item.coCategoryId}
                                            type="button"
                                            aria-pressed={isSelected}
                                            data-co-category-id={item.coCategoryId}
                                            onClick={() => {
                                                onSelect(item.coCategoryId);
                                                onClose();
                                            }}
                                            className={cn(
                                                "flex min-h-[var(--tw-control-height-md)] cursor-pointer rounded-control border px-2 py-1.5 text-left",
                                                eyeKey != null
                                                    ? "flex-col justify-between gap-1"
                                                    : "items-center justify-between gap-2",
                                                "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                                isSelected
                                                    ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                                    : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-strong hover:text-text-primary",
                                            )}
                                        >
                                            {eyeKey != null ? (
                                                <>
                                                    <span className="flex w-full items-center justify-between gap-1">
                                                        <CoEyeFrame spriteKey={eyeKey} eyeHeight={30} />
                                                        {isSelected && <Check className="size-3.5 shrink-0 text-accent-gold" aria-hidden="true" />}
                                                    </span>
                                                    <span className="w-full truncate text-xs font-medium">{item.name}</span>
                                                </>
                                            ) : (
                                                <span className="flex w-full items-center justify-between gap-2">
                                                    <span className="truncate text-xs font-medium">{item.name}</span>
                                                    {isSelected && <Check className="size-3.5 shrink-0 text-accent-gold" aria-hidden="true" />}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </AdaptiveOverlay>
    );
}
