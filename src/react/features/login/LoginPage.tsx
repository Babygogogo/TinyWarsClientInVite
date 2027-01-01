import { useEffect, useRef, useState, type FormEvent } from "react";
import {
    AlertTriangle,
    BookOpen,
    Download,
    Eye,
    EyeOff,
    Globe,
    Info,
    KeyRound,
    LogIn,
    MoreHorizontal,
    Smartphone,
    UserRound,
    Volume2,
    Wrench,
    X,
} from "lucide-react";
import {
    AppSessions_AuthController,
    AppSessions_NetworkStore,
    Helpers_AppEnv,
    Helpers_Compatibility,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
    Users_Constants,
    type VisualAssets_ColorTokens,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { OnlineIndicator } from "../../primitives/Badge.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Input } from "../../primitives/Input.tsx";
import { Popover } from "../../primitives/Popover.tsx";
import { Switch } from "../../primitives/Switch.tsx";
import { Tabs, type TabItem } from "../../primitives/Tabs.tsx";
import { TacticalBackdrop } from "../../shell/TacticalBackdrop.tsx";
import { cn } from "../../utils/cn.ts";
import { checkWebGlSupport } from "./checkWebGlSupport.ts";
import {
    getLoginSliceSnapshot,
    openApkOrientationModal,
    openForgotPasswordModal,
    setLoginTab,
    subscribeLoginSlice,
    type LoginTabId,
} from "./loginSliceStore.ts";
import { exportDeprecatedMapCache, maybePromptExportMapCacheOnLoginOpen } from "./mapCacheExport.ts";
import { RegisterForm } from "./RegisterForm.tsx";

const LANGUAGE_OPTIONS: readonly Lang_Constants.LanguageType[] = [
    Lang_Constants.LanguageType.Chinese,
    Lang_Constants.LanguageType.English,
    Lang_Constants.LanguageType.Spanish,
];

const _authControllerAdapter = {
    getSnapshot: () => AppSessions_AuthController.getSnapshot(),
    subscribe: (listener: (snapshot: AppSessions_AuthController.AuthControllerSnapshot) => void) => (
        AppSessions_AuthController.subscribe(listener)
    ),
};

const _networkStoreAdapter = {
    getSnapshot: () => AppSessions_NetworkStore.getSnapshot(),
    subscribe: (listener: AppSessions_NetworkStore.NetworkListener) => (
        AppSessions_NetworkStore.subscribe(listener)
    ),
};

const _loginSliceAdapter = {
    getSnapshot: getLoginSliceSnapshot,
    subscribe: subscribeLoginSlice,
};

function _resolveInitialAccount(authSnap: AppSessions_AuthController.AuthControllerSnapshot): string {
    return authSnap.hasSavedSession
        ? (authSnap.savedAccount ?? LocalData_Storage.getAccount())
        : LocalData_Storage.getAccount();
}

function _mapNetworkState(
    status: AppSessions_NetworkStore.NetworkStatus,
    isConnected: boolean,
): { readonly stateId: VisualAssets_ColorTokens.OnlineStateId; readonly labelKey: Lang_TextType.TextType } {
    if (isConnected || (status === "connected")) {
        return { stateId: "online", labelKey: Lang_TextType.TextType.B0676 };
    }
    if (status === "connecting") {
        return { stateId: "away", labelKey: Lang_TextType.TextType.NetworkConnecting };
    }
    if (status === "reconnecting") {
        return { stateId: "away", labelKey: Lang_TextType.TextType.NetworkReconnecting };
    }
    return { stateId: "offline", labelKey: Lang_TextType.TextType.B0025 };
}

export function LoginPage() {
    const authSnap = useExternalStoreSelector(_authControllerAdapter, s => s);
    const networkStatus = useExternalStoreSelector(_networkStoreAdapter, s => s.status);
    const isConnected = useExternalStoreSelector(_networkStoreAdapter, s => s.isConnected);
    const activeTab = useExternalStoreSelector(_loginSliceAdapter, s => s.activeTab);

    const { languageType, t, switchLanguage } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isPortraitMobile = mode === "mobilePortrait";
    const isMobile = isPortraitMobile || isShortLandscape;

    const [account, setAccount] = useState(() => _resolveInitialAccount(AppSessions_AuthController.getSnapshot()));
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [moreToolsOpen, setMoreToolsOpen] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<Partial<Record<AppSessions_AuthController.AuthActionField, string>>>({});

    const didRunCacheCheckRef = useRef(false);
    useEffect(() => {
        if (didRunCacheCheckRef.current) {
            return;
        }
        didRunCacheCheckRef.current = true;
        void maybePromptExportMapCacheOnLoginOpen();
    }, []);

    const isSubmitting = (authSnap.phase === "submitting") || (authSnap.phase === "reconnecting");
    const hasSavedSessionForCurrentAccount = authSnap.hasSavedSession
        && (authSnap.savedAccount != null)
        && (authSnap.savedAccount === account);

    const gameVersionName = Lang_Utils.getGameVersionName(Helpers_AppEnv.getGameVersion()) ?? "";
    const clientVersion = Helpers_AppEnv.getClientVersion();
    const netState = _mapNetworkState(networkStatus, isConnected);
    const netLabel = t(netState.labelKey);
    const isWebGlSupported = checkWebGlSupport();

    const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        if (isSubmitting) {
            return;
        }
        setFieldErrors({});
        const res = (hasSavedSessionForCurrentAccount && (password.length === 0))
            ? await AppSessions_AuthController.loginWithSavedSession()
            : await AppSessions_AuthController.loginWithPassword(account, password);
        if (res.ok) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0000);
            return;
        }
        if ((res.reason === "validation") && (res.field != null) && (res.validationText != null)) {
            setFieldErrors({ [res.field]: res.validationText });
        }
    };

    const handleGuestLogin = async (): Promise<void> => {
        if (isSubmitting) {
            return;
        }
        setFieldErrors({});
        const res = await AppSessions_AuthController.loginAsGuest();
        if (res.ok) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0000);
        }
    };

    const handleScreenOrientation = (): void => {
        const inject = Helpers_AppEnv.getApkBridge();
        if (inject == null) {
            UiBridges_AppUiBridge.showHelp({
                getContent: () => Lang_Utils.getText(
                    Helpers_Compatibility.isPc ? Lang_TextType.TextType.A0416 : Lang_TextType.TextType.A0417,
                ),
            });
            return;
        }
        openApkOrientationModal();
    };

    const handleOpenVersionSelector = (): void => {
        void UiBridges_LegacyRuntime.openLegacyPanel("CommonChangeVersionPanel", undefined);
    };

    const handleOpenSoundSettings = (): void => {
        void UiBridges_LegacyRuntime.openLegacyPanel("SoundsSettingsPanel", undefined);
    };

    const handleOpenTutorial = (): void => {
        void UiBridges_LegacyRuntime.openLegacyPanel("CommonTutorialPanel", undefined);
    };

    const handleOpenPrivacyAndCopyright = (): void => {
        UiBridges_AppUiBridge.showHelp({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.PrivacyAndCopyright),
            getContent: () => [
                Lang_Utils.getText(Lang_TextType.TextType.A0733),
                Lang_Utils.getText(Lang_TextType.TextType.A0734),
                Lang_Utils.getText(Lang_TextType.TextType.A0735),
            ].join("\n\n"),
        });
    };

    const tabItems: TabItem<LoginTabId>[] = [
        {
            value: "login",
            label: t(Lang_TextType.TextType.B0173),
            content: (
                <form
                    onSubmit={event => {
                        void handleLoginSubmit(event);
                    }}
                    className={isShortLandscape ? "flex flex-col gap-2" : (isPortraitMobile ? "flex flex-col gap-2.5" : "flex flex-col gap-3")}
                    noValidate
                >
                    <Input
                        label={t(Lang_TextType.TextType.B0170)}
                        name="login-account"
                        value={account}
                        maxLength={Users_Constants.Common.AccountMaxLength}
                        autoComplete="username"
                        disabled={isSubmitting}
                        error={fieldErrors.account}
                        onChange={event => {
                            setAccount(event.target.value);
                            if (fieldErrors.account != null) {
                                setFieldErrors(prev => ({ ...prev, account: undefined }));
                            }
                        }}
                    />

                    <Input
                        label={t(Lang_TextType.TextType.B0171)}
                        name="login-password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        maxLength={Users_Constants.Common.RawPasswordMaxLength}
                        placeholder={hasSavedSessionForCurrentAccount ? t(Lang_TextType.TextType.LoginSavedPasswordPrompt) : undefined}
                        autoComplete="current-password"
                        disabled={isSubmitting}
                        error={fieldErrors.password}
                        rightSlot={(
                            <div className="inline-flex items-center gap-0.5">
                                {hasSavedSessionForCurrentAccount && (
                                    <button
                                        type="button"
                                        disabled={isSubmitting}
                                        aria-label={t(Lang_TextType.TextType.ClearSavedPassword)}
                                        title={t(Lang_TextType.TextType.ClearSavedPassword)}
                                        onClick={() => AppSessions_AuthController.clearSavedSession()}
                                        className="inline-flex cursor-pointer items-center justify-center rounded-control p-1 text-text-muted hover:text-status-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <X className="size-4" aria-hidden="true" />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    tabIndex={-1}
                                    aria-label={t(showPassword ? Lang_TextType.TextType.HidePassword : Lang_TextType.TextType.ShowPassword)}
                                    title={t(showPassword ? Lang_TextType.TextType.HidePassword : Lang_TextType.TextType.ShowPassword)}
                                    onClick={() => setShowPassword(prev => !prev)}
                                    className="inline-flex cursor-pointer items-center justify-center rounded-control p-1 text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                >
                                    {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                                </button>
                            </div>
                        )}
                        onChange={event => {
                            setPassword(event.target.value);
                            if (fieldErrors.password != null) {
                                setFieldErrors(prev => ({ ...prev, password: undefined }));
                            }
                        }}
                    />

                    <div
                        className={cn(
                            "flex flex-wrap items-center justify-between",
                            isPortraitMobile ? "gap-x-2 gap-y-1" : "gap-2",
                        )}
                    >
                        <Switch
                            checked={authSnap.rememberSession}
                            disabled={isSubmitting}
                            sfx={authSnap.rememberSession ? "cancel" : "confirm"}
                            label={t(Lang_TextType.TextType.B0172)}
                            onCheckedChange={checked => {
                                AppSessions_AuthController.setRememberSession(checked);
                            }}
                            className="min-h-8 gap-2"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isSubmitting}
                            leftIcon={<KeyRound className="size-3.5" aria-hidden="true" />}
                            onClick={() => openForgotPasswordModal(account)}
                        >
                            {t(Lang_TextType.TextType.B0626)}
                        </Button>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2">
                        <Button
                            type="submit"
                            variant="primary"
                            size={isShortLandscape ? "md" : "lg"}
                            sfx="confirm"
                            loading={isSubmitting}
                            leftIcon={<LogIn className="size-4" aria-hidden="true" />}
                            className="min-w-[8rem] flex-1"
                        >
                            {t(Lang_TextType.TextType.B0173)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size={isShortLandscape ? "md" : "lg"}
                            disabled={isSubmitting}
                            leftIcon={<UserRound className="size-4" aria-hidden="true" />}
                            onClick={() => {
                                void handleGuestLogin();
                            }}
                            className="shrink-0"
                        >
                            {t(Lang_TextType.TextType.B1487)}
                        </Button>
                    </div>
                </form>
            ),
        },
        {
            value: "register",
            label: t(Lang_TextType.TextType.B0174),
            content: (
                <RegisterForm
                    compact={isShortLandscape}
                />
            ),
        },
    ];

    const moreToolsPopover = (
        <Popover
            open={moreToolsOpen}
            onOpenChange={setMoreToolsOpen}
            side={isShortLandscape ? "bottom" : "top"}
            align={isShortLandscape ? "start" : "center"}
            title={t(Lang_TextType.TextType.MoreTools)}
            trigger={(
                <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<MoreHorizontal className="size-3.5" aria-hidden="true" />}
                    className={isMobile ? "px-2" : undefined}
                >
                    {t(Lang_TextType.TextType.MoreTools)}
                </Button>
            )}
        >
            <div className="flex flex-col gap-1.5">
                <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<BookOpen className="size-3.5" aria-hidden="true" />}
                    onClick={() => {
                        setMoreToolsOpen(false);
                        handleOpenTutorial();
                    }}
                    className="justify-start"
                >
                    {t(Lang_TextType.TextType.B0978)}
                </Button>
                <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Smartphone className="size-3.5" aria-hidden="true" />}
                    onClick={() => {
                        setMoreToolsOpen(false);
                        handleScreenOrientation();
                    }}
                    className="justify-start"
                >
                    {t(Lang_TextType.TextType.B0159)}
                </Button>
                <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Download className="size-3.5" aria-hidden="true" />}
                    onClick={() => {
                        setMoreToolsOpen(false);
                        void exportDeprecatedMapCache();
                    }}
                    className="justify-start"
                >
                    {t(Lang_TextType.TextType.B1470)}
                </Button>
            </div>
        </Popover>
    );

    const mobileUtilitiesRow = (
        <div
            className={cn(
                "flex flex-wrap items-center gap-1.5",
                isShortLandscape ? "mt-1 justify-start" : "justify-center",
            )}
        >
            {moreToolsPopover}
            <Button
                variant="ghost"
                size="sm"
                leftIcon={<Info className="size-3.5" aria-hidden="true" />}
                onClick={handleOpenPrivacyAndCopyright}
                className="px-2"
            >
                {t(Lang_TextType.TextType.PrivacyAndCopyright)}
            </Button>
        </div>
    );

    const desktopUtilitiesRow = (
        <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
                variant="ghost"
                size="sm"
                leftIcon={<Volume2 className="size-3.5" aria-hidden="true" />}
                onClick={handleOpenSoundSettings}
            >
                {t(Lang_TextType.TextType.B0540)}
            </Button>
            {moreToolsPopover}
        </div>
    );

    const soundIconButton = (
        <Button
            variant="ghost"
            size="icon"
            aria-label={t(Lang_TextType.TextType.B0540)}
            title={t(Lang_TextType.TextType.B0540)}
            onClick={handleOpenSoundSettings}
            className="shrink-0"
        >
            <Volume2 className="size-4" aria-hidden="true" />
        </Button>
    );

    const versionPill = (
        <button
            type="button"
            data-login-version-pill="true"
            aria-label={`${t(Lang_TextType.TextType.B0620)} · ${t(Lang_TextType.TextType.ServiceStatus)}: ${netLabel}`}
            onClick={handleOpenVersionSelector}
            className="tw-tabular inline-flex cursor-pointer flex-wrap items-center gap-2 rounded-control border border-border-default bg-surface-1/90 px-2.5 py-1 text-xs text-text-secondary transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
            <OnlineIndicator stateId={netState.stateId} size="sm" showLabel={!isShortLandscape} label={netLabel} />
            {!isShortLandscape && <span aria-hidden="true" className="h-3 w-px bg-border-subtle" />}
            <span className="font-medium text-text-primary">{gameVersionName}</span>
            <span className="font-mono text-text-muted">v.{clientVersion}</span>
            <Wrench className="size-3 text-text-muted" aria-hidden="true" />
        </button>
    );

    const brandHeader = (
        <div
            className={cn(
                "flex flex-col",
                isShortLandscape ? "items-start gap-1.5 text-left" : (isPortraitMobile ? "items-center gap-1 text-center" : "items-center gap-1.5 text-center"),
            )}
        >
            <div className={cn("inline-flex items-center gap-2.5", isShortLandscape ? "justify-start" : "justify-center")}>
                <span aria-hidden="true" className="h-7 w-1 rounded-full bg-accent-gold" />
                <h1 className="text-2xl font-bold tracking-wide text-text-primary sm:text-3xl">
                    TinyWars
                </h1>
            </div>
            <p className="text-xs text-text-secondary sm:text-[13px]">
                {t(Lang_TextType.TextType.A0195)}
            </p>
            {isShortLandscape && mobileUtilitiesRow}
        </div>
    );

    return (
        <TacticalBackdrop
            variant="login"
            contentClassName={cn(
                "flex min-h-full w-full flex-col justify-between",
                isShortLandscape
                    ? "gap-1 pt-[calc(var(--tw-safe-top)+0.25rem)] pb-[calc(var(--tw-safe-bottom)+0.25rem)]"
                    : isPortraitMobile
                        ? "gap-2 pt-[calc(var(--tw-safe-top)+0.375rem)] pb-[calc(var(--tw-safe-bottom)+0.375rem)]"
                        : "pt-[calc(var(--tw-safe-top)+0.5rem)] pb-[calc(var(--tw-safe-bottom)+0.5rem)]",
                "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                "sm:pl-[calc(var(--tw-safe-left)+1.25rem)] sm:pr-[calc(var(--tw-safe-right)+1.25rem)]",
            )}
        >
            <header
                data-login-topbar="true"
                data-tw-modal-compact={isMobile ? "true" : undefined}
                className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2"
            >
                <div className={cn("flex items-center justify-between gap-2", isPortraitMobile && "w-full")}>
                    <div
                        role="group"
                        aria-label="Language"
                        className="inline-flex flex-wrap items-center gap-1 rounded-control border border-border-default bg-surface-1/90 p-0.5"
                    >
                        <Globe className="ml-1.5 size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                        {LANGUAGE_OPTIONS.map(option => {
                            const isActive = languageType === option;
                            const label = Lang_Utils.getLanguageTypeName(option) ?? "";
                            return (
                                <button
                                    key={option}
                                    type="button"
                                    aria-pressed={isActive}
                                    onClick={() => {
                                        void switchLanguage(option);
                                    }}
                                    className={cn(
                                        "cursor-pointer whitespace-nowrap rounded-control px-2.5 py-1 text-xs font-medium transition-colors duration-[var(--tw-duration-fast)]",
                                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                        isActive
                                            ? "bg-accent-primary text-accent-primary-text"
                                            : "text-text-secondary hover:bg-surface-2 hover:text-text-primary",
                                    )}
                                >
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                    {isPortraitMobile && soundIconButton}
                </div>

                {isMobile ? (
                    isShortLandscape ? (
                        <div className="flex items-center gap-1.5">
                            {versionPill}
                            {soundIconButton}
                        </div>
                    ) : (
                        versionPill
                    )
                ) : (
                    versionPill
                )}
            </header>

            <section
                data-login-layout={isShortLandscape ? "split" : "centered"}
                data-tw-modal-compact={isShortLandscape ? "true" : undefined}
                className={cn(
                    "mx-auto flex w-full flex-1 items-center justify-center",
                    isShortLandscape
                        ? "grid max-w-4xl grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] items-center gap-4 py-1"
                        : isPortraitMobile
                            ? "max-w-md flex-col gap-2.5 py-1.5"
                            : "max-w-md flex-col gap-5 py-2 sm:py-6",
                )}
            >
                {brandHeader}

                <div
                    className={cn(
                        "tw-surface-card-alpha w-full rounded-panel border border-border-default shadow-2xl",
                        isShortLandscape ? "p-2.5" : (isPortraitMobile ? "p-3.5" : "p-4 sm:p-5"),
                    )}
                >
                    <Tabs
                        items={tabItems}
                        value={activeTab}
                        onValueChange={nextTab => setLoginTab(nextTab)}
                        className={isShortLandscape ? "gap-1.5" : (isPortraitMobile ? "gap-2" : undefined)}
                    />
                </div>
            </section>

            {(!isShortLandscape || !isWebGlSupported) && (
                <footer
                    data-tw-modal-compact={isPortraitMobile ? "true" : undefined}
                    className="flex flex-col items-center gap-1.5 text-center"
                >
                    {isPortraitMobile && mobileUtilitiesRow}
                    {!isMobile && desktopUtilitiesRow}
                    {!isWebGlSupported && (
                        <p
                            role="alert"
                            className="inline-flex items-center gap-1.5 rounded-control border border-status-warning/40 bg-status-warning-subtle px-2.5 py-0.5 text-xs text-status-warning"
                        >
                            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{t(Lang_TextType.TextType.A0736)}</span>
                        </p>
                    )}
                    {!isMobile && (
                        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-xs text-text-muted">
                            <span>{t(Lang_TextType.TextType.A0733)}</span>
                            <span>{t(Lang_TextType.TextType.A0734)}</span>
                            <span>{t(Lang_TextType.TextType.A0735)}</span>
                        </div>
                    )}
                </footer>
            )}
        </TacticalBackdrop>
    );
}
