import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Lang_TextType } from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Select, type SelectOption } from "../../primitives/Select.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";

interface TutorialItem {
    readonly tutorialId: number;
    readonly titleTextType: Lang_TextType.TextType;
    readonly contentTextType: Lang_TextType.TextType;
    readonly img: string;
}

const TUTORIAL_ITEMS: readonly TutorialItem[] = [
    { tutorialId: 1, titleTextType: Lang_TextType.TextType.B0932, contentTextType: Lang_TextType.TextType.A0321, img: "tutorialContent0001" },
    { tutorialId: 2, titleTextType: Lang_TextType.TextType.B0933, contentTextType: Lang_TextType.TextType.A0322, img: "tutorialContent0002" },
    { tutorialId: 3, titleTextType: Lang_TextType.TextType.B0934, contentTextType: Lang_TextType.TextType.A0323, img: "tutorialContent0003" },
    { tutorialId: 4, titleTextType: Lang_TextType.TextType.B0935, contentTextType: Lang_TextType.TextType.A0324, img: "tutorialContent0004" },
    { tutorialId: 5, titleTextType: Lang_TextType.TextType.B0936, contentTextType: Lang_TextType.TextType.A0325, img: "tutorialContent0005" },
    { tutorialId: 6, titleTextType: Lang_TextType.TextType.B0937, contentTextType: Lang_TextType.TextType.A0326, img: "tutorialContent0006" },
    { tutorialId: 7, titleTextType: Lang_TextType.TextType.B0938, contentTextType: Lang_TextType.TextType.A0327, img: "tutorialContent0007" },
    { tutorialId: 8, titleTextType: Lang_TextType.TextType.B0939, contentTextType: Lang_TextType.TextType.A0328, img: "tutorialContent0008" },
    { tutorialId: 9, titleTextType: Lang_TextType.TextType.B0940, contentTextType: Lang_TextType.TextType.A0329, img: "tutorialContent0009" },
    { tutorialId: 10, titleTextType: Lang_TextType.TextType.Fuel, contentTextType: Lang_TextType.TextType.A0330, img: "tutorialContent0010" },
    { tutorialId: 11, titleTextType: Lang_TextType.TextType.B0942, contentTextType: Lang_TextType.TextType.A0331, img: "tutorialContent0011" },
    { tutorialId: 12, titleTextType: Lang_TextType.TextType.B0943, contentTextType: Lang_TextType.TextType.A0332, img: "tutorialContent0012" },
    { tutorialId: 13, titleTextType: Lang_TextType.TextType.B0944, contentTextType: Lang_TextType.TextType.A0333, img: "tutorialContent0013" },
    { tutorialId: 14, titleTextType: Lang_TextType.TextType.B0945, contentTextType: Lang_TextType.TextType.A0334, img: "tutorialContent0014" },
    { tutorialId: 16, titleTextType: Lang_TextType.TextType.B0947, contentTextType: Lang_TextType.TextType.A0336, img: "tutorialContent0016" },
    { tutorialId: 17, titleTextType: Lang_TextType.TextType.B0438, contentTextType: Lang_TextType.TextType.A0337, img: "tutorialContent0017" },
    { tutorialId: 18, titleTextType: Lang_TextType.TextType.B0949, contentTextType: Lang_TextType.TextType.A0338, img: "tutorialContent0018" },
    { tutorialId: 19, titleTextType: Lang_TextType.TextType.B0950, contentTextType: Lang_TextType.TextType.A0339, img: "tutorialContent0019" },
    { tutorialId: 20, titleTextType: Lang_TextType.TextType.B0951, contentTextType: Lang_TextType.TextType.A0340, img: "tutorialContent0020" },
    { tutorialId: 21, titleTextType: Lang_TextType.TextType.B0952, contentTextType: Lang_TextType.TextType.A0341, img: "tutorialContent0021" },
    { tutorialId: 22, titleTextType: Lang_TextType.TextType.B0953, contentTextType: Lang_TextType.TextType.A0342, img: "tutorialContent0022" },
    { tutorialId: 23, titleTextType: Lang_TextType.TextType.B0954, contentTextType: Lang_TextType.TextType.A0343, img: "tutorialContent0023" },
    { tutorialId: 24, titleTextType: Lang_TextType.TextType.B0955, contentTextType: Lang_TextType.TextType.A0344, img: "tutorialContent0024" },
    { tutorialId: 25, titleTextType: Lang_TextType.TextType.B0956, contentTextType: Lang_TextType.TextType.A0345, img: "tutorialContent0025" },
    { tutorialId: 26, titleTextType: Lang_TextType.TextType.B0957, contentTextType: Lang_TextType.TextType.A0346, img: "tutorialContent0026" },
    { tutorialId: 27, titleTextType: Lang_TextType.TextType.B0958, contentTextType: Lang_TextType.TextType.A0347, img: "tutorialContent0027" },
    { tutorialId: 28, titleTextType: Lang_TextType.TextType.B0959, contentTextType: Lang_TextType.TextType.A0348, img: "tutorialContent0028" },
    { tutorialId: 29, titleTextType: Lang_TextType.TextType.B0960, contentTextType: Lang_TextType.TextType.A0349, img: "tutorialContent0029" },
    { tutorialId: 30, titleTextType: Lang_TextType.TextType.B0961, contentTextType: Lang_TextType.TextType.A0350, img: "tutorialContent0030" },
    { tutorialId: 31, titleTextType: Lang_TextType.TextType.B0962, contentTextType: Lang_TextType.TextType.A0351, img: "tutorialContent0031" },
    { tutorialId: 32, titleTextType: Lang_TextType.TextType.B0963, contentTextType: Lang_TextType.TextType.A0352, img: "tutorialContent0032" },
    { tutorialId: 33, titleTextType: Lang_TextType.TextType.B0964, contentTextType: Lang_TextType.TextType.A0353, img: "tutorialContent0033" },
    { tutorialId: 34, titleTextType: Lang_TextType.TextType.B0965, contentTextType: Lang_TextType.TextType.A0354, img: "tutorialContent0034" },
    { tutorialId: 35, titleTextType: Lang_TextType.TextType.B0966, contentTextType: Lang_TextType.TextType.A0355, img: "tutorialContent0035" },
    { tutorialId: 36, titleTextType: Lang_TextType.TextType.B0967, contentTextType: Lang_TextType.TextType.A0356, img: "tutorialContent0036" },
    { tutorialId: 37, titleTextType: Lang_TextType.TextType.B0968, contentTextType: Lang_TextType.TextType.A0357, img: "tutorialContent0037" },
    { tutorialId: 38, titleTextType: Lang_TextType.TextType.B0969, contentTextType: Lang_TextType.TextType.A0358, img: "tutorialContent0038" },
    { tutorialId: 39, titleTextType: Lang_TextType.TextType.B0970, contentTextType: Lang_TextType.TextType.A0359, img: "tutorialContent0039" },
    { tutorialId: 40, titleTextType: Lang_TextType.TextType.B0971, contentTextType: Lang_TextType.TextType.A0360, img: "tutorialContent0040" },
    { tutorialId: 41, titleTextType: Lang_TextType.TextType.B0972, contentTextType: Lang_TextType.TextType.A0361, img: "tutorialContent0041" },
    { tutorialId: 42, titleTextType: Lang_TextType.TextType.B0973, contentTextType: Lang_TextType.TextType.A0362, img: "tutorialContent0042" },
    { tutorialId: 43, titleTextType: Lang_TextType.TextType.B0974, contentTextType: Lang_TextType.TextType.A0363, img: "tutorialContent0043" },
    { tutorialId: 44, titleTextType: Lang_TextType.TextType.B0975, contentTextType: Lang_TextType.TextType.A0364, img: "tutorialContent0044" },
    { tutorialId: 45, titleTextType: Lang_TextType.TextType.B0976, contentTextType: Lang_TextType.TextType.A0365, img: "tutorialContent0045" },
];

export interface TutorialModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function TutorialModal({ open, onClose }: TutorialModalProps) {
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isPortraitMobile = mode === "mobilePortrait";
    const isShortLandscape = mode === "mobileLandscapeShort";

    const [selectedIndex, setSelectedIndex] = useState(0);
    const activeItem = TUTORIAL_ITEMS[selectedIndex] ?? TUTORIAL_ITEMS[0];
    const hasPrev = selectedIndex > 0;
    const hasNext = selectedIndex < TUTORIAL_ITEMS.length - 1;
    const tutorialOptions = useMemo<readonly SelectOption<number>[]>(
        () => TUTORIAL_ITEMS.map((item, idx) => {
            const title = t(item.titleTextType);
            return {
                value: idx,
                textValue: `${idx + 1}. ${title}`,
                label: (
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="tw-tabular w-5 shrink-0 font-mono text-xs text-text-muted group-data-[selected]/select-item:text-accent-gold">
                            {idx + 1}
                        </span>
                        <span className="min-w-0 flex-1 whitespace-normal break-words">
                            {title}
                        </span>
                    </span>
                ),
            };
        }),
        [t],
    );

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CommonTutorialPanel"
            scope="route"
            layer={10}
            size="xl"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.B0978)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            bodyClassName={cn(
                "flex min-h-0 flex-1 overflow-hidden p-0",
                isPortraitMobile ? "flex-col" : "flex-row",
            )}
            className={!isPortraitMobile && !isShortLandscape ? "h-[min(42rem,86dvh)]" : undefined}
            footer={(
                <>
                    <div className="mr-auto flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            aria-label="<"
                            disabled={!hasPrev}
                            onClick={() => setSelectedIndex(prev => Math.max(0, prev - 1))}
                        >
                            <ChevronLeft className="size-4" aria-hidden="true" />
                        </Button>
                        <span className="tw-tabular px-1 font-mono text-xs text-text-secondary">
                            {`${selectedIndex + 1} / ${TUTORIAL_ITEMS.length}`}
                        </span>
                        <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            aria-label=">"
                            disabled={!hasNext}
                            onClick={() => setSelectedIndex(prev => Math.min(TUTORIAL_ITEMS.length - 1, prev + 1))}
                        >
                            <ChevronRight className="size-4" aria-hidden="true" />
                        </Button>
                    </div>
                    <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0146)}
                    </Button>
                </>
            )}
        >
            {isPortraitMobile ? (
                <div
                    data-tutorial-select="true"
                    className="shrink-0 border-b border-border-subtle bg-surface-2/70 px-3 py-2"
                >
                    <Select
                        value={selectedIndex}
                        onValueChange={idx => {
                            setSelectedIndex(Math.max(0, Math.min(TUTORIAL_ITEMS.length - 1, idx)));
                        }}
                        options={tutorialOptions}
                        aria-label={t(Lang_TextType.TextType.B0978)}
                        panelId="CommonTutorialChapterSelect"
                        backdropVariant="scrim"
                        renderValue={selectedOption => {
                            const chapterIdx = selectedOption?.value ?? selectedIndex;
                            const chapterItem = TUTORIAL_ITEMS[chapterIdx] ?? activeItem;
                            return (
                                <span className="flex min-w-0 items-center gap-2">
                                    <span className="tw-tabular inline-flex min-w-6 shrink-0 items-center justify-center rounded-control border border-accent-gold-border bg-accent-gold-subtle px-1.5 py-0.5 font-mono text-xs font-semibold leading-none text-accent-gold">
                                        {chapterIdx + 1}
                                    </span>
                                    <span className="min-w-0 flex-1 truncate font-medium text-text-primary">
                                        {t(chapterItem.titleTextType)}
                                    </span>
                                </span>
                            );
                        }}
                        className="bg-surface-1 hover:bg-surface-1/90 data-[popup-open]:border-accent-gold-border"
                        popupClassName="w-[var(--anchor-width)]"
                        listClassName="max-h-[min(60dvh,var(--available-height,60dvh))]"
                    />
                </div>
            ) : (
                <nav
                    aria-label={t(Lang_TextType.TextType.B0978)}
                    className={cn(
                        "shrink-0 overflow-y-auto border-r border-border-subtle bg-surface-2/70 p-2",
                        isShortLandscape ? "w-52" : "w-64",
                    )}
                >
                    <div className="flex flex-col gap-1">
                        {TUTORIAL_ITEMS.map((item, idx) => {
                            const isActive = idx === selectedIndex;
                            return (
                                <button
                                    key={item.tutorialId}
                                    type="button"
                                    aria-current={isActive ? "true" : undefined}
                                    data-tutorial-item={item.tutorialId}
                                    onClick={() => setSelectedIndex(idx)}
                                    className={cn(
                                        "flex w-full cursor-pointer items-center gap-2 rounded-control border px-2.5 py-1.5 text-left text-[13px] leading-snug",
                                        "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                        isActive
                                            ? "border-accent-gold-border bg-surface-3 font-medium text-text-primary"
                                            : "border-transparent text-text-secondary hover:bg-surface-3/60 hover:text-text-primary",
                                    )}
                                >
                                    <span className="tw-tabular w-5 shrink-0 font-mono text-xs text-text-muted">
                                        {idx + 1}
                                    </span>
                                    <span className="min-w-0 flex-1 whitespace-normal break-words">
                                        {t(item.titleTextType)}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </nav>
            )}

            <article
                data-tutorial-active-id={activeItem.tutorialId}
                className={cn(
                    "min-h-0 flex-1 overflow-y-auto",
                    isShortLandscape ? "px-3.5 py-2.5" : "px-4 py-3",
                )}
            >
                <div className="flex flex-col gap-3">
                    <h3 className="text-base font-semibold leading-snug text-text-primary">
                        {t(activeItem.titleTextType)}
                    </h3>
                    <div className="flex items-center justify-center overflow-x-auto rounded-panel border border-border-default bg-surface-0 p-3">
                        <SpriteIcon
                            spriteKey={activeItem.img}
                            pixelated
                            scale={isShortLandscape ? 1 : 1.5}
                            alt={t(activeItem.titleTextType)}
                        />
                    </div>
                    <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-text-secondary">
                        {t(activeItem.contentTextType)}
                    </p>
                </div>
            </article>
        </AdaptiveOverlay>
    );
}
