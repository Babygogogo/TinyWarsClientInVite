import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Check, Film, Search, X } from "lucide-react";
import {
    Cos_Constants,
    Helpers_ImageSource,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    VisualAssets_ColorTokens,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { Input } from "../../primitives/Input.tsx";
import { getOverlayHeaderActionButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { Select, type SelectOption } from "../../primitives/Select.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";
import { CoBustPreviewModal, CoBustThumbnailButton } from "./CoBustPreviewModal.tsx";
import { CoInfoView, confirmAndOpenCoReplays } from "./CoInfoView.tsx";
import { ModalItemStepper, useModalStepperShortcuts } from "./ModalItemStepper.tsx";
import type { ChooseCoCategoryOpenData, ShowCoIdOpenData } from "./profileSliceStore.ts";

interface CoBrowserEntry {
    readonly key: number;
    readonly coId: number;
    readonly coCategoryId: number | null;
    readonly name: string;
    readonly displayCategoryId: number;
    readonly force: number;
}

export type CoBrowserModalProps =
    | {
        readonly open: boolean;
        readonly mode: "browse";
        readonly data: ShowCoIdOpenData;
        readonly onClose: () => void;
    }
    | {
        readonly open: boolean;
        readonly mode: "chooseCategory";
        readonly data: ChooseCoCategoryOpenData;
        readonly onClose: () => void;
    };

export function CoBrowserModal(props: CoBrowserModalProps) {
    const { open, mode, onClose } = props;
    const { t } = useLang();
    const { mode: viewportMode } = useViewportMode();
    const isPortraitMobile = viewportMode === "mobilePortrait";
    const isShortLandscape = viewportMode === "mobileLandscapeShort";

    const gameConfig = props.data.gameConfig;
    const isBan = props.data.isBan;
    const showCoId = mode === "browse" ? Boolean(props.data.showCoId) : false;

    const [searchText, setSearchText] = useState("");

    const allGroups = useMemo(() => {
        const rawEntries: CoBrowserEntry[] = mode === "browse"
            ? props.data.availableCoIdArray.map(coId => {
                const cfg = gameConfig.getCoBasicCfg(coId);
                return {
                    key: coId,
                    coId,
                    coCategoryId: cfg?.getCoCategoryId() ?? null,
                    name: cfg?.getName() ?? `#${coId}`,
                    displayCategoryId: cfg?.getDisplayCategoryId() ?? 0,
                    force: cfg?.getForce() ?? 0,
                };
            })
            : props.data.availableCoCategoryIdArray.map(coCategoryId => {
                const coId = gameConfig.getEnabledCoIdByCategoryId(coCategoryId)
                    ?? gameConfig.getCoIdByCategoryId(coCategoryId);
                const basicCfg = gameConfig.getCoBasicCfg(coId);
                const catCfg = gameConfig.getCoCategoryCfg(coCategoryId);
                return {
                    key: coCategoryId,
                    coId,
                    coCategoryId,
                    name: catCfg?.getName() ?? basicCfg?.getName() ?? `#${coCategoryId}`,
                    displayCategoryId: basicCfg?.getDisplayCategoryId() ?? 0,
                    force: basicCfg?.getForce() ?? 0,
                };
            });

        const sorted = rawEntries.sort((a, b) => a.name.localeCompare(b.name));

        const grouped: Array<{
            readonly groupKey: string;
            readonly items: CoBrowserEntry[];
        }> = [];
        for (const displayCategory of Cos_Constants.DisplayCategoryArray) {
            const byCat = sorted.filter(e => e.displayCategoryId === displayCategory);
            if (byCat.length === 0) {
                continue;
            }
            for (const force of Cos_Constants.ForceArray) {
                const byForce = byCat.filter(e => e.force === force);
                if (byForce.length > 0) {
                    grouped.push({
                        groupKey: `${displayCategory}-${force}`,
                        items: byForce,
                    });
                }
            }
        }
        return grouped;
    }, [mode, props.data, gameConfig]);

    const allEntries = useMemo(() => allGroups.flatMap(group => group.items), [allGroups]);

    const filteredGroups = useMemo(() => {
        const normalized = searchText.trim().toLocaleLowerCase();
        if (normalized.length === 0) {
            return allGroups;
        }
        return allGroups
            .map(group => ({
                groupKey: group.groupKey,
                items: group.items.filter(entry => entry.name.toLocaleLowerCase().includes(normalized)),
            }))
            .filter(group => group.items.length > 0);
    }, [allGroups, searchText]);

    const initialSelectedKey = useMemo(() => {
        if (mode === "chooseCategory") {
            const current = props.data.currentCoCategoryId;
            if ((current != null) && allEntries.some(entry => entry.key === current)) {
                return current;
            }
            if (allEntries.some(entry => entry.key === Cos_Constants.CategoryId.Empty)) {
                return Cos_Constants.CategoryId.Empty;
            }
            return allEntries[0]?.key ?? Cos_Constants.CategoryId.Empty;
        }
        const matched = props.data.currentCoIdArray.find(coId => allEntries.some(entry => entry.key === coId));
        return matched ?? allEntries[0]?.key ?? Cos_Constants.CoId.Empty;
    }, [mode, props.data, allEntries]);

    const [selectedKey, setSelectedKey] = useState<number>(initialSelectedKey);
    const [bustPreviewOpen, setBustPreviewOpen] = useState(false);

    useEffect(() => {
        if (!open) {
            setBustPreviewOpen(false);
            return;
        }
        setSearchText("");
        setSelectedKey(initialSelectedKey);
    }, [open, initialSelectedKey]);

    const resolvedEntry = allEntries.find(entry => entry.key === selectedKey) ?? allEntries[0] ?? null;
    const resolvedSelectedKey = resolvedEntry?.key ?? initialSelectedKey;
    const resolvedCoId = resolvedEntry?.coId ?? Cos_Constants.CoId.Empty;

    useEffect(() => {
        setBustPreviewOpen(false);
    }, [resolvedCoId]);

    const panelId = mode === "browse" ? "CommonShowCoIdPanel" : "CommonChooseSingleCoCategoryIdPanel";
    const selectedIndex = allEntries.findIndex(entry => entry.key === resolvedSelectedKey);
    const hasPrev = selectedIndex > 0;
    const hasNext = (selectedIndex >= 0) && (selectedIndex < allEntries.length - 1);
    const coListRef = useRef<HTMLDivElement | null>(null);

    const handlePrevCo = (): void => {
        if (hasPrev) {
            setSelectedKey(allEntries[selectedIndex - 1]!.key);
        }
    };

    const handleNextCo = (): void => {
        if (hasNext) {
            setSelectedKey(allEntries[selectedIndex + 1]!.key);
        }
    };

    useModalStepperShortcuts({
        enabled: open,
        panelId,
        canPrev: hasPrev,
        canNext: hasNext,
        onPrev: handlePrevCo,
        onNext: handleNextCo,
    });

    useEffect(() => {
        if ((!open) || isPortraitMobile) {
            return;
        }
        const activeEl = coListRef.current?.querySelector<HTMLElement>(`[data-co-browser-item="${resolvedSelectedKey}"]`);
        activeEl?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }, [open, isPortraitMobile, resolvedSelectedKey]);

    const previewCoBasicCfg = gameConfig.getCoBasicCfg(resolvedCoId);
    const previewCoEnergyType = gameConfig.getCoEnergyType(resolvedCoId);
    const previewCoForceId = previewCoBasicCfg?.getForce() ?? 0;
    const previewBustKey = Helpers_ImageSource.getCoBust(gameConfig, resolvedCoId);
    const previewCoName = previewCoBasicCfg?.getName() ?? resolvedEntry?.name ?? Lang_Constants.UndefinedError;
    const previewCoCategoryId = previewCoBasicCfg?.getCoCategoryId() ?? null;
    const previewEnergyTypeText = previewCoEnergyType == null
        ? Lang_Constants.UndefinedError
        : (Lang_Utils.getCoEnergyTypeName(previewCoEnergyType) ?? Lang_Constants.UndefinedError);
    const previewForceVars = previewCoForceId > 0
        ? VisualAssets_ColorTokens.getCoForceCssVars(previewCoForceId)
        : null;
    const previewForceBadgeStyle: CSSProperties | undefined = previewForceVars != null
        ? {
            ...(previewForceVars as CSSProperties),
            backgroundColor: "var(--tw-co-force-surface)",
            borderColor: "var(--tw-co-force-border)",
        }
        : undefined;

    const coOptions = useMemo<readonly SelectOption<number>[]>(() => {
        if (!isPortraitMobile) {
            return [];
        }
        return allEntries.map(entry => {
            const eyeKey = Helpers_ImageSource.getCoEye(gameConfig, entry.coId, true);
            const forceVars = VisualAssets_ColorTokens.getCoForceCssVars(entry.force);
            const indicatorStyle: CSSProperties | undefined = forceVars != null
                ? {
                    ...(forceVars as CSSProperties),
                    backgroundColor: "var(--tw-co-force-primary)",
                }
                : undefined;

            return {
                value: entry.key,
                textValue: showCoId ? `${entry.name} ID ${entry.coId}` : entry.name,
                label: (
                    <span
                        data-co-browser-option={entry.key}
                        className="flex min-w-0 items-center gap-2"
                    >
                        <span
                            aria-hidden="true"
                            style={indicatorStyle}
                            className={cn(
                                "h-5 w-1 shrink-0 rounded-full",
                                forceVars == null && "bg-border-default",
                            )}
                        />
                        {eyeKey != null && (
                            <SpriteIcon
                                spriteKey={eyeKey}
                                width={36}
                                height={22}
                                pixelated={false}
                                className="shrink-0 rounded-control border border-border-subtle bg-surface-0"
                            />
                        )}
                        <span className="min-w-0 flex-1 whitespace-normal break-words font-medium text-text-primary">
                            {entry.name}
                        </span>
                        {showCoId && (
                            <span className="tw-tabular shrink-0 font-mono text-[11px] text-text-muted group-data-[selected]/select-item:text-accent-gold">
                                {`ID ${entry.coId}`}
                            </span>
                        )}
                    </span>
                ),
            };
        });
    }, [isPortraitMobile, allEntries, gameConfig, showCoId]);

    const handleSelectEntry = (entry: CoBrowserEntry): void => {
        if (mode === "chooseCategory") {
            if (resolvedSelectedKey === entry.key) {
                props.data.callbackOnConfirm(entry.key);
                onClose();
                return;
            }
            setSelectedKey(entry.key);
            return;
        }
        setSelectedKey(entry.key);
    };

    const handleConfirmCategory = (): void => {
        if (mode !== "chooseCategory") {
            return;
        }
        if (props.data.availableCoCategoryIdArray.includes(resolvedSelectedKey)) {
            props.data.callbackOnConfirm(resolvedSelectedKey);
            onClose();
        }
    };

    const titleText = mode === "browse"
        ? (props.data.getTitleText?.() || t(Lang_TextType.TextType.B0140))
        : t(Lang_TextType.TextType.B0145);

    const listPane = (
        <div
            ref={coListRef}
            data-co-browser-list="true"
            className="flex min-h-0 w-64 shrink-0 flex-col gap-2 overflow-hidden border-r border-border-subtle pr-2.5 lg:w-72"
        >
            <Input
                value={searchText}
                placeholder={t(Lang_TextType.TextType.B0132)}
                leftSlot={<Search className="size-4" aria-hidden="true" />}
                rightSlot={searchText.length > 0 ? (
                    <button
                        type="button"
                        aria-label={t(Lang_TextType.TextType.B0391)}
                        onClick={() => setSearchText("")}
                        className="inline-flex cursor-pointer items-center justify-center rounded-control p-0.5 text-text-muted hover:text-text-primary"
                    >
                        <X className="size-3.5" aria-hidden="true" />
                    </button>
                ) : undefined}
                onChange={event => setSearchText(event.target.value)}
            />

            {mode === "chooseCategory" && (
                <p className="text-[11px] leading-snug text-text-muted">
                    {t(Lang_TextType.TextType.B1249)}
                </p>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
                {filteredGroups.length === 0 ? (
                    <EmptyState title={t(Lang_TextType.TextType.B0278)} className="py-8" />
                ) : (
                    <div className="flex flex-col gap-2.5">
                        {filteredGroups.map(group => (
                            <div key={group.groupKey} className="grid grid-cols-2 gap-1.5">
                                {group.items.map(entry => {
                                    const isSelected = resolvedSelectedKey === entry.key;
                                    const eyeKey = Helpers_ImageSource.getCoEye(gameConfig, entry.coId, true);
                                    const forceVars = VisualAssets_ColorTokens.getCoForceCssVars(entry.force);
                                    const borderStyle: CSSProperties | undefined = forceVars != null
                                        ? {
                                            ...(forceVars as CSSProperties),
                                            borderLeftColor: "var(--tw-co-force-primary)",
                                        }
                                        : undefined;

                                    return (
                                        <button
                                            key={entry.key}
                                            type="button"
                                            aria-pressed={isSelected}
                                            data-co-browser-item={entry.key}
                                            style={borderStyle}
                                            onClick={() => handleSelectEntry(entry)}
                                            className={cn(
                                                "flex min-h-[var(--tw-control-height-md)] cursor-pointer flex-col justify-between gap-1 rounded-control border border-l-[3px] px-2 py-1.5 text-left",
                                                "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                                isSelected
                                                    ? (isBan
                                                        ? "border-danger-border bg-danger-subtle text-text-primary"
                                                        : "border-accent-gold-border bg-accent-gold-subtle text-text-primary")
                                                    : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-strong hover:text-text-primary",
                                            )}
                                        >
                                            <div className="flex w-full items-center justify-between gap-1">
                                                {eyeKey != null && (
                                                    <SpriteIcon
                                                        spriteKey={eyeKey}
                                                        width={36}
                                                        height={22}
                                                        pixelated={false}
                                                        className="shrink-0 rounded-control border border-border-subtle bg-surface-0"
                                                    />
                                                )}
                                                {isSelected && (
                                                    <Check
                                                        className={cn(
                                                            "size-3.5 shrink-0",
                                                            isBan ? "text-status-error" : "text-accent-gold",
                                                        )}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="truncate text-xs font-medium leading-tight text-text-primary">
                                                    {entry.name}
                                                </div>
                                                {showCoId && (
                                                    <div className="tw-tabular font-mono text-[11px] text-text-muted">
                                                        {`ID ${entry.coId}`}
                                                    </div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );

    const detailPane = (
        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
            <CoInfoView
                gameConfig={gameConfig}
                coId={resolvedCoId}
                compact={isShortLandscape}
                hideHeader={isPortraitMobile}
                onBustClick={() => setBustPreviewOpen(true)}
            />
        </div>
    );

    return (
        <>
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId={panelId}
            scope="route"
            layer={mode === "browse" ? 15 : 22}
            containerClassName={mode === "browse" ? "z-[32]" : "z-[33]"}
            size="xl"
            mobileVariant="fullscreen"
            title={titleText}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            headerActions={previewCoCategoryId != null ? (
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-co-replay-btn="true"
                    leftIcon={<Film className="size-3.5" aria-hidden="true" />}
                    onClick={() => confirmAndOpenCoReplays(previewCoCategoryId, onClose)}
                    className={getOverlayHeaderActionButtonClassName(isShortLandscape)}
                >
                    {t(Lang_TextType.TextType.B0710)}
                </Button>
            ) : undefined}
            className={!isPortraitMobile && !isShortLandscape ? "h-[min(42rem,86dvh)]" : undefined}
            bodyClassName={cn(
                "flex min-h-0 flex-1 overflow-hidden",
                isPortraitMobile ? "flex-col gap-2.5" : "flex-row gap-3",
            )}
            footer={(
                <>
                    <ModalItemStepper
                        currentIndex={selectedIndex}
                        totalCount={allEntries.length}
                        onPrev={handlePrevCo}
                        onNext={handleNextCo}
                    />
                    {mode === "chooseCategory" ? (
                        <>
                            <Button type="button" variant="secondary" sfx="cancel" onClick={onClose}>
                                {t(Lang_TextType.TextType.B0154)}
                            </Button>
                            <Button
                                type="button"
                                variant="primary"
                                disabled={!props.data.availableCoCategoryIdArray.includes(resolvedSelectedKey)}
                                onClick={handleConfirmCategory}
                            >
                                {t(Lang_TextType.TextType.B0026)}
                            </Button>
                        </>
                    ) : (
                        <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                            {t(Lang_TextType.TextType.B0204)}
                        </Button>
                    )}
                </>
            )}
        >
            {isPortraitMobile ? (
                <div
                    data-co-browser-select="true"
                    className="flex shrink-0 items-center gap-2 rounded-panel border border-border-default bg-surface-1 p-2"
                >
                    {previewBustKey != null && (
                        <CoBustThumbnailButton
                            bustKey={previewBustKey}
                            coName={previewCoName}
                            size={64}
                            onClick={() => setBustPreviewOpen(true)}
                        />
                    )}
                    <Select<number>
                        value={resolvedSelectedKey}
                        onValueChange={nextKey => setSelectedKey(nextKey)}
                        options={coOptions}
                        disabled={allEntries.length === 0}
                        aria-label={t(Lang_TextType.TextType.B0145)}
                        panelId={mode === "browse" ? "CommonShowCoIdSelect" : "CommonChooseCoCategorySelect"}
                        backdropVariant="scrim"
                        containerClassName="min-w-0 flex-1"
                        className="min-h-16 border-transparent bg-transparent px-2 py-1 hover:border-border-strong hover:bg-surface-2/60 data-[popup-open]:border-accent-gold-border data-[popup-open]:bg-surface-2/60"
                        popupClassName="w-[var(--anchor-width)]"
                        listClassName="max-h-[min(60dvh,var(--available-height,60dvh))]"
                        renderValue={() => (
                            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                                <span className="flex flex-wrap items-center gap-2">
                                    <span className="truncate text-base font-semibold leading-snug text-text-primary">
                                        {previewCoName}
                                    </span>
                                    <span className="tw-tabular font-mono text-xs text-text-muted">
                                        {`#${resolvedCoId}`}
                                    </span>
                                </span>
                                {previewCoForceId > 0 && (
                                    <span
                                        data-co-force-id={previewCoForceId}
                                        style={previewForceBadgeStyle}
                                        className={cn(
                                            "inline-flex w-fit items-center gap-1.5 rounded-control border px-2 py-0.5 text-xs font-semibold leading-snug text-text-primary",
                                            previewForceVars == null && "border-border-default bg-surface-2",
                                        )}
                                    >
                                        <span
                                            aria-hidden="true"
                                            style={previewForceVars != null ? { backgroundColor: "var(--tw-co-force-primary)" } : undefined}
                                            className={cn(
                                                "inline-block size-2 shrink-0 rounded-full ring-1 ring-border-strong/50",
                                                previewForceVars == null && "bg-border-strong",
                                            )}
                                        />
                                        <span>{previewEnergyTypeText}</span>
                                    </span>
                                )}
                            </span>
                        )}
                    />
                </div>
            ) : listPane}
            {detailPane}
        </AdaptiveOverlay>
        <CoBustPreviewModal
            open={open && bustPreviewOpen}
            bustKey={previewBustKey}
            coId={resolvedCoId}
            coName={previewCoName}
            onClose={() => setBustPreviewOpen(false)}
        />
        </>
    );
}
