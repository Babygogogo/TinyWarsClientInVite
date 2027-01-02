import { useEffect, useState } from "react";
import {
    Bell,
    Compass,
    Layers,
    MessageSquare,
    Palette,
    ShieldAlert,
    SlidersHorizontal,
    Sparkles,
    Swords,
    Trash2,
} from "lucide-react";
import {
    AppSessions_NavigationStore,
    ForceSkins_Constants,
    Helpers_InputGate,
    Keyboard_KbManager,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Tiles_Constants_Common,
    type AppSessions_NavigationTypes,
} from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useLang } from "../hooks/useLang.ts";
import { useNavigationEscapeListener } from "../hooks/useOverlayRegistration.ts";
import { useViewportMode } from "../hooks/useViewportMode.ts";
import {
    AdaptiveOverlay,
    Badge,
    BottomSheet,
    Button,
    CardListSkeleton,
    DetailBlockSkeleton,
    Drawer,
    EmptyState,
    FactionChip,
    Input,
    Modal,
    NumberInput,
    OnlineIndicator,
    Panel,
    Popover,
    Select,
    Slider,
    Spinner,
    SpriteIcon,
    Switch,
    TableRowSkeleton,
    Tabs,
    Textarea,
    Tooltip,
    showToast,
} from "../primitives/index.ts";
import { CoEyeFrame, TileLayersSprite, UnitSprite } from "../features/profile/GameSprites.tsx";
import { cn } from "../utils/cn.ts";

export const TW_DEV_GALLERY_MARKER = "TW_DEV_GALLERY_MARKER";

type ThemePreset = "default" | "high-contrast";
type SimFrame = "full" | "desktop" | "mobilePortrait" | "mobileLandscapeShort";

const _navStoreAdapter = {
    getSnapshot: () => AppSessions_NavigationStore.getSnapshot(),
    subscribe: (listener: (snapshot: AppSessions_NavigationTypes.NavigationSnapshot) => void) => (
        AppSessions_NavigationStore.subscribe(listener)
    ),
};

const _CO_FORCE_IDS = [1, 2, 3, 4, 5, 6] as const;

const _UNIT_SPRITE_SAMPLES = [
    { unitTypeId: 0, label: "Infantry P1" },
    { unitTypeId: 2, label: "Mech P1" },
] as const;

const _TILE_SPRITE_SAMPLES = [
    {
        id: "plain",
        baseTypeId: Tiles_Constants_Common.BaseTypeId.Plain,
        objectTypeId: -1,
        skinId: ForceSkins_Constants.SkinId.Neutral,
        label: "Plain",
    },
    {
        id: "hq-p1",
        baseTypeId: Tiles_Constants_Common.BaseTypeId.Plain,
        objectTypeId: Tiles_Constants_Common.ObjectTypeId.Headquarters,
        skinId: ForceSkins_Constants.SkinId.First,
        label: "HQ P1",
    },
] as const;

const _SMOOTH_SPRITE_SAMPLES = [
    { key: "coHead0001", label: "CO Head 1", size: 56 },
    { key: "coHead0002", label: "CO Head 2", size: 56 },
    { key: "userAvatar0001", label: "Avatar", size: 56 },
    { key: "medal000001", label: "Medal", size: 48 },
    { key: "coBust0001", label: "CO Bust", size: 96 },
] as const;

function _useBlockerDiagnostics(): { readonly pointerBlocked: boolean; readonly keyboardBlocked: boolean } {
    const [pointerBlocked, setPointerBlocked] = useState(() => Helpers_InputGate.isPointerBlocked());
    const [keyboardBlocked, setKeyboardBlocked] = useState(() => Keyboard_KbManager.isBlocked());

    useEffect(() => {
        const unsubPointer = Helpers_InputGate.subscribePointerBlocked(isBlocked => {
            setPointerBlocked(isBlocked);
        });
        const intervalId = window.setInterval(() => {
            setPointerBlocked(Helpers_InputGate.isPointerBlocked());
            setKeyboardBlocked(Keyboard_KbManager.isBlocked());
        }, 120);

        return () => {
            unsubPointer();
            window.clearInterval(intervalId);
        };
    }, []);

    return { pointerBlocked, keyboardBlocked };
}

function SectionCard({
    title,
    icon,
    subtitle,
    children,
}: {
    readonly title: string;
    readonly icon: React.ReactNode;
    readonly subtitle?: string;
    readonly children: React.ReactNode;
}) {
    return (
        <Panel
            variant="surface"
            padding="md"
            header={(
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="inline-flex shrink-0 items-center text-accent-gold">{icon}</span>
                    <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
                    {subtitle != null && (
                        <span className="text-xs text-text-muted">{subtitle}</span>
                    )}
                </div>
            )}
        >
            {children}
        </Panel>
    );
}

export function GalleryApp() {
    useNavigationEscapeListener(true);

    const { languageType, t, switchLanguage } = useLang();
    const viewport = useViewportMode();
    const overlayCount = useExternalStoreSelector(_navStoreAdapter, s => s.overlayStack.length);
    const { pointerBlocked, keyboardBlocked } = _useBlockerDiagnostics();

    const [theme, setTheme] = useState<ThemePreset>("default");
    const [simFrame, setSimFrame] = useState<SimFrame>("full");

    const [activeSkinId, setActiveSkinId] = useState<number>(1);
    const [activeCoForceId, setActiveCoForceId] = useState<number>(1);
    const [gameName, setGameName] = useState("Tactical Command");
    const [gamePassword, setGamePassword] = useState("");
    const [turnsLimit, setTurnsLimit] = useState(40);
    const [hasFog, setHasFog] = useState(true);
    const [timerMode, setTimerMode] = useState<"regular" | "incremental">("regular");
    const [volume, setVolume] = useState(72);
    const [notes, setNotes] = useState("Line 1\nLine 2");

    const [modalOpen, setModalOpen] = useState(false);
    const [blockingDrawerOpen, setBlockingDrawerOpen] = useState(false);
    const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
    const [sheetOpen, setSheetOpen] = useState(false);
    const [adaptiveOpen, setAdaptiveOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<"ranked" | "custom" | "warRoom" | "editor">("ranked");

    useEffect(() => {
        if (typeof document === "undefined") {
            return;
        }
        if (theme === "high-contrast") {
            document.documentElement.dataset.theme = "high-contrast";
        } else {
            delete document.documentElement.dataset.theme;
        }
        return () => {
            delete document.documentElement.dataset.theme;
        };
    }, [theme]);

    const isShortLandscape = viewport.mode === "mobileLandscapeShort";
    const frameWidthClass = simFrame === "mobilePortrait"
        ? "max-w-[375px] mx-auto border-x border-border-strong"
        : simFrame === "mobileLandscapeShort"
            ? "max-w-[844px] mx-auto border-x border-border-strong"
            : simFrame === "desktop"
                ? "max-w-[1440px] mx-auto"
                : "w-full";

    const skinIds = ForceSkins_Constants.AllSkinIdArrayIncludeNeutral;
    const getSkinLabel = (skinId: number): string => {
        if (skinId === 0) {
            return "Neutral";
        }
        try {
            return Lang_Utils.getUnitAndTileSkinName(skinId) || `Skin ${skinId}`;
        } catch {
            return `Skin ${skinId}`;
        }
    };

    const tabItems = [
        {
            value: "ranked" as const,
            label: t(Lang_TextType.TextType.B0415) || "Ranked Std",
            badge: <Badge variant="gold" size="sm" numeric>12</Badge>,
            content: (
                <p className="text-[13px] leading-relaxed text-text-secondary">
                    {t(Lang_TextType.TextType.B0415)} — Horizontally scrollable tab strip prevents clipping for long Spanish labels.
                </p>
            ),
        },
        {
            value: "custom" as const,
            label: t(Lang_TextType.TextType.B0417) || "Custom Std",
            content: (
                <p className="text-[13px] leading-relaxed text-text-secondary">
                    {t(Lang_TextType.TextType.B0417)} — Zero horizontal font squashing; natural flex wrapping and scroll overflow.
                </p>
            ),
        },
        {
            value: "warRoom" as const,
            label: t(Lang_TextType.TextType.B0257) || "War Room Std",
            content: (
                <p className="text-[13px] leading-relaxed text-text-secondary">
                    {t(Lang_TextType.TextType.B0257)} — Press ArrowLeft / ArrowRight when focused to navigate tabs.
                </p>
            ),
        },
        {
            value: "editor" as const,
            label: t(Lang_TextType.TextType.B0271) || "Map Editor",
            content: (
                <p className="text-[13px] leading-relaxed text-text-secondary">
                    {t(Lang_TextType.TextType.B0271)} — Switch languages above to inspect Español label expansion.
                </p>
            ),
        },
    ];

    return (
        <div
            data-gallery-marker={TW_DEV_GALLERY_MARKER}
            data-theme={theme === "high-contrast" ? "high-contrast" : undefined}
            className="tw-react-root pointer-events-auto fixed inset-0 overflow-y-auto bg-surface-0 text-text-primary"
        >
            {/* Sticky Dev Toolbar */}
            <header
                className={cn(
                    "sticky top-0 z-20 border-b border-border-default bg-surface-1",
                    "pt-[var(--tw-safe-top)] pl-[var(--tw-safe-left)] pr-[var(--tw-safe-right)]",
                )}
            >
                <div className={cn("mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3", isShortLandscape ? "py-1.5" : "py-2")}>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-primary">
                            <Palette className="size-4 text-accent-gold" aria-hidden="true" />
                            <span>Slice 0 UI Kitchen Sink</span>
                        </span>
                        <Badge variant="gold" size="sm">DEV</Badge>
                        <Badge variant="info" size="sm" numeric>
                            {viewport.mode} ({viewport.width}×{viewport.height})
                        </Badge>
                        <Badge variant={overlayCount > 0 ? "warning" : "neutral"} size="sm" numeric>
                            Overlays: {overlayCount}
                        </Badge>
                        <Badge variant={pointerBlocked ? "error" : "success"} size="sm">
                            Ptr: {pointerBlocked ? "LOCKED" : "FREE"}
                        </Badge>
                        <Badge variant={keyboardBlocked ? "warning" : "success"} size="sm">
                            Kbd: {keyboardBlocked ? "LOCKED" : "FREE"}
                        </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <div className="flex items-center gap-1 rounded-control border border-border-subtle bg-surface-0 p-0.5">
                            <Button
                                size="sm"
                                variant={languageType === Lang_Constants.LanguageType.Chinese ? "primary" : "ghost"}
                                onClick={() => {
                                    void switchLanguage(Lang_Constants.LanguageType.Chinese);
                                }}
                            >
                                {t(Lang_TextType.TextType.B0624) || "中文"}
                            </Button>
                            <Button
                                size="sm"
                                variant={languageType === Lang_Constants.LanguageType.English ? "primary" : "ghost"}
                                onClick={() => {
                                    void switchLanguage(Lang_Constants.LanguageType.English);
                                }}
                            >
                                {t(Lang_TextType.TextType.B0625) || "English"}
                            </Button>
                            <Button
                                size="sm"
                                variant={languageType === Lang_Constants.LanguageType.Spanish ? "primary" : "ghost"}
                                onClick={() => {
                                    void switchLanguage(Lang_Constants.LanguageType.Spanish);
                                }}
                            >
                                {t(Lang_TextType.TextType.B1435) || "Español"}
                            </Button>
                        </div>

                        <Button
                            size="sm"
                            variant={theme === "high-contrast" ? "gold" : "secondary"}
                            onClick={() => setTheme(prev => (prev === "default" ? "high-contrast" : "default"))}
                        >
                            {theme === "high-contrast" ? "High Contrast" : "Default Theme"}
                        </Button>

                        <div className="hidden items-center gap-1 rounded-control border border-border-subtle bg-surface-0 p-0.5 lg:flex">
                            {(["full", "desktop", "mobilePortrait", "mobileLandscapeShort"] as const).map(frame => (
                                <Button
                                    key={frame}
                                    size="sm"
                                    variant={simFrame === frame ? "primary" : "ghost"}
                                    onClick={() => setSimFrame(frame)}
                                >
                                    {frame === "full" ? "Full" : frame === "desktop" ? "1440" : frame === "mobilePortrait" ? "375" : "844×390"}
                                </Button>
                            ))}
                        </div>
                    </div>
                </div>
            </header>

            {/* Gallery Content */}
            <main
                className={cn(
                    "mx-auto flex flex-col gap-4 px-3 py-4 pb-[calc(var(--tw-safe-bottom)+2rem)]",
                    "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                    frameWidthClass,
                    simFrame === "full" && "max-w-7xl",
                )}
            >
                {/* 1. Surfaces & Tactical Typography */}
                <SectionCard
                    title="1. Surfaces, Borders & Tactical Numbers"
                    subtitle="Opaque dark surfaces, no frosted blur"
                    icon={<Layers className="size-4" aria-hidden="true" />}
                >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="rounded-panel border border-border-subtle bg-surface-0 p-3">
                            <div className="text-xs text-text-muted">surface-0</div>
                            <div className="mt-1 text-sm font-medium text-text-primary">App Base</div>
                        </div>
                        <div className="rounded-panel border border-border-subtle bg-surface-1 p-3">
                            <div className="text-xs text-text-muted">surface-1</div>
                            <div className="mt-1 text-sm font-medium text-text-primary">Primary Panel</div>
                        </div>
                        <div className="rounded-panel border border-border-default bg-surface-2 p-3">
                            <div className="text-xs text-text-muted">surface-2</div>
                            <div className="mt-1 text-sm font-medium text-text-secondary">Input / Card</div>
                        </div>
                        <div className="rounded-panel border border-border-strong bg-surface-3 p-3">
                            <div className="text-xs text-text-muted">surface-3</div>
                            <div className="mt-1 text-sm font-medium text-text-primary">Overlay / Popup</div>
                        </div>
                        <div className="tw-hud-surface rounded-panel p-3">
                            <div className="text-xs text-text-muted">surface-hud</div>
                            <div className="tw-tabular mt-1 font-mono text-base font-semibold text-accent-gold">
                                12,500 G
                            </div>
                        </div>
                    </div>
                </SectionCard>

                {/* 2. Buttons, Badges & Online States */}
                <SectionCard
                    title="2. Buttons, Badges & Calibrated Online States"
                    subtitle="WCAG AA · Offline = Slate"
                    icon={<Swords className="size-4" aria-hidden="true" />}
                >
                    <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <Button variant="primary" shortcutHint="Enter">
                                {t(Lang_TextType.TextType.B0026) || "Confirm"}
                            </Button>
                            <Button variant="secondary" shortcutHint="Esc">
                                {t(Lang_TextType.TextType.B0154) || "Cancel"}
                            </Button>
                            <Button variant="gold" leftIcon={<Sparkles className="size-4" aria-hidden="true" />}>
                                {t(Lang_TextType.TextType.B0144) || "S-Power"}
                            </Button>
                            <Button variant="danger" leftIcon={<Trash2 className="size-4" aria-hidden="true" />}>
                                {t(Lang_TextType.TextType.B0039) || "Attack"}
                            </Button>
                            <Button variant="ghost">
                                {t(Lang_TextType.TextType.B0050) || "Wait"}
                            </Button>
                            <Button variant="primary" loading>
                                {t(Lang_TextType.TextType.B0049) || "Produce"}
                            </Button>
                            <Button
                                variant="secondary"
                                aria-disabled="true"
                                onDisabledClick={() => showToast("Action forbidden", { variant: "warning" })}
                            >
                                {t(Lang_TextType.TextType.B0040) || "Capture"}
                            </Button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="neutral">Neutral</Badge>
                            <Badge variant="primary">Primary</Badge>
                            <Badge variant="gold" numeric>4,200</Badge>
                            <Badge variant="success">Success</Badge>
                            <Badge variant="warning">Warning</Badge>
                            <Badge variant="error">Error</Badge>
                            <Badge variant="info">Info</Badge>
                            <Badge variant="danger">Danger</Badge>
                            <span className="mx-1 h-4 w-px bg-border-default" aria-hidden="true" />
                            <OnlineIndicator stateId="online" showLabel label="Online" />
                            <OnlineIndicator stateId="away" showLabel label="Away" />
                            <OnlineIndicator stateId="offline" showLabel label="Offline" />
                        </div>
                    </div>
                </SectionCard>

                {/* 3. Force Skins & CO Forces */}
                <SectionCard
                    title="3. 9 Force Skins (0–8) & 6 CO Forces (1–6)"
                    subtitle="Click a row or CO badge to toggle active tint"
                    icon={<ShieldAlert className="size-4" aria-hidden="true" />}
                >
                    <div className="flex flex-col gap-3">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {skinIds.map(skinId => {
                                const isActive = activeSkinId === skinId;
                                return (
                                    <button
                                        key={skinId}
                                        type="button"
                                        onClick={() => setActiveSkinId(skinId)}
                                        className="cursor-pointer rounded-panel text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                    >
                                        <FactionChip
                                            variant="row"
                                            skinId={skinId}
                                            active={isActive}
                                            label={`P${skinId} · ${getSkinLabel(skinId)}`}
                                            meta={isActive ? "ACTIVE" : `${(skinId + 1) * 1000} G`}
                                        />
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            {_CO_FORCE_IDS.map(forceId => (
                                <button
                                    key={forceId}
                                    type="button"
                                    onClick={() => setActiveCoForceId(forceId)}
                                    className="cursor-pointer rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                >
                                    <FactionChip
                                        variant="badge"
                                        coForceId={forceId}
                                        active={activeCoForceId === forceId}
                                        label={`CO Force ${forceId}`}
                                    />
                                </button>
                            ))}
                        </div>
                    </div>
                </SectionCard>

                {/* 4. Forms & Spanish Overflow Stress Test */}
                <SectionCard
                    title="4. Inline Forms & Spanish Long-Label Stress Test"
                    subtitle="Focus any input to verify InputGate Kbd lock"
                    icon={<SlidersHorizontal className="size-4" aria-hidden="true" />}
                >
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <Input
                            label={t(Lang_TextType.TextType.B0185) || "Game Name"}
                            value={gameName}
                            onChange={e => setGameName(e.target.value)}
                            placeholder={t(Lang_TextType.TextType.B0225) || "Map Name"}
                        />
                        <Input
                            label={t(Lang_TextType.TextType.B0186) || "Game Password"}
                            type="password"
                            value={gamePassword}
                            onChange={e => setGamePassword(e.target.value)}
                            hint={t(Lang_TextType.TextType.B0469) || "War Event"}
                        />
                        <NumberInput
                            label={t(Lang_TextType.TextType.B0987) || "Max. Turns & Actions"}
                            value={turnsLimit}
                            min={1}
                            max={999}
                            step={5}
                            onValueChange={setTurnsLimit}
                            hint={t(Lang_TextType.TextType.B0021) || "Time Limit"}
                        />
                        <Select
                            label={t(Lang_TextType.TextType.B0574) || "Timer Mode"}
                            value={timerMode}
                            onValueChange={setTimerMode}
                            options={[
                                { value: "regular", label: t(Lang_TextType.TextType.B0021) || "Time Limit" },
                                { value: "incremental", label: t(Lang_TextType.TextType.B0990) || "Timer Params" },
                            ]}
                        />
                        <div className="flex flex-col gap-3">
                            <Switch
                                checked={hasFog}
                                onCheckedChange={setHasFog}
                                label={t(Lang_TextType.TextType.B0020) || "Fog of War"}
                                description={t(Lang_TextType.TextType.B0469) || "War Event"}
                            />
                            <Slider
                                label={t(Lang_TextType.TextType.B0990) || "Timer Params"}
                                value={volume}
                                min={0}
                                max={100}
                                onValueChange={setVolume}
                                formatValue={v => `${v}%`}
                            />
                        </div>
                        <Textarea
                            label={t(Lang_TextType.TextType.B0225) || "Map Name"}
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                            rows={3}
                        />
                    </div>
                </SectionCard>

                {/* 5. Tabs, Tooltips & Popover */}
                <SectionCard
                    title="5. Scrollable Tabs, Tooltip & Popover"
                    subtitle="Hover Tooltip for desktop shortcut hint"
                    icon={<Compass className="size-4" aria-hidden="true" />}
                >
                    <div className="flex flex-col gap-3">
                        <Tabs items={tabItems} value={activeTab} onValueChange={setActiveTab} />
                        <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
                            <Tooltip
                                content={t(Lang_TextType.TextType.B0142) || "Power"}
                                shortcutHint="P"
                            >
                                <Button variant="secondary" size="sm">Tooltip Target</Button>
                            </Tooltip>
                            <Popover
                                title={t(Lang_TextType.TextType.B0469) || "War Event"}
                                trigger={<Button variant="secondary" size="sm">Open Popover</Button>}
                            >
                                Non-blur surface-3 popover portaled into #tw-modal-root.
                            </Popover>
                        </div>
                    </div>
                </SectionCard>

                {/* 6. Overlays & Toasts */}
                <SectionCard
                    title="6. Overlays (Modal / Drawer / Sheet) & Toasts"
                    subtitle="Escape closes topmost dismissible overlay"
                    icon={<MessageSquare className="size-4" aria-hidden="true" />}
                >
                    <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <Button variant="primary" onClick={() => setModalOpen(true)}>
                                Open Modal
                            </Button>
                            <Button variant="secondary" onClick={() => setBlockingDrawerOpen(true)}>
                                Blocking Drawer
                            </Button>
                            <Button variant="secondary" onClick={() => setChatDrawerOpen(true)}>
                                Non-Blocking Chat Drawer
                            </Button>
                            <Button variant="secondary" onClick={() => setSheetOpen(true)}>
                                Bottom Sheet
                            </Button>
                            <Button variant="gold" onClick={() => setAdaptiveOpen(true)}>
                                Adaptive Overlay
                            </Button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
                            <Button size="sm" variant="ghost" leftIcon={<Bell className="size-3.5" aria-hidden="true" />} onClick={() => showToast("Info notification", { variant: "info" })}>
                                Info Toast
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => showToast("Turn committed successfully", { variant: "success" })}>
                                Success Toast
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => showToast("Low fuel warning", { variant: "warning" })}>
                                Warning Toast
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => showToast("Connection interrupted", { variant: "error" })}>
                                Error Toast
                            </Button>
                        </div>
                    </div>
                </SectionCard>

                {/* 7. Game Sprites */}
                <SectionCard
                    title="7. Game Sprites (SpriteIcon)"
                    subtitle="Pixelated board sprites (UnitSprite / TileLayersSprite) vs smooth illustrations"
                    icon={<Sparkles className="size-4" aria-hidden="true" />}
                >
                    <div className="flex flex-col gap-4">
                        <div className="flex flex-wrap items-end gap-4">
                            {_UNIT_SPRITE_SAMPLES.map(sample => (
                                <div key={`unit-${sample.unitTypeId}`} className="flex flex-col items-center gap-1.5 rounded-panel border border-border-subtle bg-surface-2 p-2.5">
                                    <UnitSprite unitTypeId={sample.unitTypeId} size={48} alt={sample.label} />
                                    <span className="text-xs text-text-secondary">{sample.label}</span>
                                </div>
                            ))}
                            {_TILE_SPRITE_SAMPLES.map(sample => (
                                <div key={`tile-${sample.id}`} className="flex flex-col items-center gap-1.5 rounded-panel border border-border-subtle bg-surface-2 p-2.5">
                                    <TileLayersSprite
                                        baseTypeId={sample.baseTypeId}
                                        objectTypeId={sample.objectTypeId}
                                        skinId={sample.skinId}
                                        size={48}
                                        alt={sample.label}
                                    />
                                    <span className="text-xs text-text-secondary">{sample.label}</span>
                                </div>
                            ))}
                        </div>
                        <div className="flex flex-wrap items-end gap-4">
                            {_SMOOTH_SPRITE_SAMPLES.map(sample => (
                                <div key={sample.key} className="flex flex-col items-center gap-1.5 rounded-panel border border-border-subtle bg-surface-2 p-2.5">
                                    <SpriteIcon spriteKey={sample.key} width={sample.size} height={sample.size} pixelated={false} alt={sample.label} />
                                    <span className="text-xs text-text-secondary">{sample.label}</span>
                                </div>
                            ))}
                            <div className="flex flex-col items-center gap-1.5 rounded-panel border border-border-subtle bg-surface-2 p-2.5">
                                <CoEyeFrame spriteKey="coEyeNormal0001" eyeHeight={30} alt="CO Eye" />
                                <span className="text-xs text-text-secondary">CO Eye</span>
                            </div>
                        </div>
                    </div>
                </SectionCard>

                {/* 8. Skeletons, Spinner & EmptyState */}
                <SectionCard
                    title="8. Skeletons, Spinner & EmptyState"
                    icon={<Layers className="size-4" aria-hidden="true" />}
                >
                    <div className="flex flex-col gap-4">
                        <CardListSkeleton count={3} />
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            <TableRowSkeleton rows={4} />
                            <DetailBlockSkeleton />
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Panel variant="inset" className="flex items-center justify-center gap-4 py-8">
                                <Spinner size="sm" />
                                <Spinner size="md" />
                                <Spinner size="lg" />
                            </Panel>
                            <EmptyState
                                title={t(Lang_TextType.TextType.B0225) || "No Items"}
                                description="No matching entries found under the current filter criteria."
                                action={<Button size="sm" variant="primary">{t(Lang_TextType.TextType.B0026) || "Confirm"}</Button>}
                            />
                        </div>
                    </div>
                </SectionCard>
            </main>

            {/* Interactive Overlay Demos */}
            <Modal
                open={modalOpen}
                onClose={() => setModalOpen(false)}
                title={t(Lang_TextType.TextType.B0987) || "Modal Dialog"}
                description="Centered dialog on desktop & compact sticky-header/footer dialog on short landscape."
                footer={(
                    <>
                        <Button variant="secondary" onClick={() => setModalOpen(false)}>
                            {t(Lang_TextType.TextType.B0154) || "Cancel"}
                        </Button>
                        <Button variant="primary" onClick={() => setModalOpen(false)}>
                            {t(Lang_TextType.TextType.B0026) || "Confirm"}
                        </Button>
                    </>
                )}
            >
                <div className="flex flex-col gap-3">
                    <p className="text-sm text-text-secondary">
                        Pointer and keyboard blockers are active while this modal is open. Press Escape to close.
                    </p>
                    <Input label={t(Lang_TextType.TextType.B0185) || "Game Name"} defaultValue="Operation Dawn" />
                    <NumberInput
                        label={t(Lang_TextType.TextType.B0021) || "Time Limit"}
                        value={turnsLimit}
                        min={1}
                        max={999}
                        onValueChange={setTurnsLimit}
                    />
                    <p className="text-xs text-text-muted">
                        Scrollable body content keeps the header and confirm button pinned in 844×390 short landscape mode.
                    </p>
                </div>
            </Modal>

            <Drawer
                open={blockingDrawerOpen}
                onClose={() => setBlockingDrawerOpen(false)}
                title="Blocking Drawer"
                blocking
                footer={(
                    <Button variant="primary" onClick={() => setBlockingDrawerOpen(false)}>
                        {t(Lang_TextType.TextType.B0026) || "Confirm"}
                    </Button>
                )}
            >
                <p className="text-sm text-text-secondary">
                    Blocks pointer and keyboard events behind the drawer. Respects four-side safe-area insets.
                </p>
            </Drawer>

            <Drawer
                open={chatDrawerOpen}
                onClose={() => setChatDrawerOpen(false)}
                title="Non-Blocking Chat Drawer"
                blocking={false}
                footer={<Input placeholder="Type message..." />}
            >
                <p className="text-sm text-text-secondary">
                    Notice the Ptr badge stays FREE — no fullscreen dark scrim blocks the board behind it. Focusing the input below locks keyboard hotkeys only.
                </p>
            </Drawer>

            <BottomSheet
                open={sheetOpen}
                onClose={() => setSheetOpen(false)}
                title="Bottom Sheet / Short Landscape Sheet"
                footer={(
                    <Button variant="primary" onClick={() => setSheetOpen(false)}>
                        {t(Lang_TextType.TextType.B0026) || "Confirm"}
                    </Button>
                )}
            >
                <div className="flex flex-col gap-3">
                    <p className="text-sm text-text-secondary">
                        Anchors to bottom (max-h-85dvh) in portrait and expands to wide centered sheet (max-h-94dvh) in short landscape.
                    </p>
                    <Switch checked={hasFog} onCheckedChange={setHasFog} label={t(Lang_TextType.TextType.B0020) || "Fog of War"} />
                </div>
            </BottomSheet>

            <AdaptiveOverlay
                open={adaptiveOpen}
                onClose={() => setAdaptiveOpen(false)}
                title="Adaptive Overlay"
                description="Modal on desktop/tablet, BottomSheet on mobile portrait, wide sheet on short landscape."
                footer={(
                    <Button variant="primary" onClick={() => setAdaptiveOpen(false)}>
                        {t(Lang_TextType.TextType.B0026) || "Confirm"}
                    </Button>
                )}
            >
                <p className="text-sm text-text-secondary">
                    Active viewport classification: <strong className="text-accent-gold">{viewport.mode}</strong>.
                </p>
            </AdaptiveOverlay>
        </div>
    );
}
