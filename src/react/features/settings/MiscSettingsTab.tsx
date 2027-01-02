import { Globe, HelpCircle } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    AppSessions_UserSettingsController,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { Switch } from "../../primitives/Switch.tsx";
import { cn } from "../../utils/cn.ts";

const LANGUAGE_OPTIONS: readonly Lang_Constants.LanguageType[] = [
    Lang_Constants.LanguageType.Chinese,
    Lang_Constants.LanguageType.English,
    Lang_Constants.LanguageType.Spanish,
];

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

const _userSettingsControllerAdapter = {
    getSnapshot: () => AppSessions_UserSettingsController.getSnapshot(),
    subscribe: (listener: AppSessions_UserSettingsController.UserSettingsControllerListener) => (
        AppSessions_UserSettingsController.subscribe(listener)
    ),
};

interface SettingToggleRowProps {
    readonly id: string;
    readonly label: string;
    readonly checked: boolean;
    readonly onCheckedChange: () => void;
    readonly helpTextType: Lang_TextType.TextType;
    readonly helpLabel: string;
}

function SettingToggleRow({
    id,
    label,
    checked,
    onCheckedChange,
    helpTextType,
    helpLabel,
}: SettingToggleRowProps) {
    return (
        <div
            data-setting-toggle={id}
            className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2"
        >
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className="whitespace-normal break-words text-[13px] font-medium leading-snug text-text-primary">
                    {label}
                </span>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    sfx="neutral"
                    aria-label={`${helpLabel}: ${label}`}
                    title={helpLabel}
                    onClick={() => {
                        UiBridges_AppUiBridge.showHelp({
                            getContent: () => Lang_Utils.getText(helpTextType),
                        });
                    }}
                    className="size-7 min-h-0 min-w-0 shrink-0 text-text-muted hover:text-text-primary"
                >
                    <HelpCircle className="size-3.5" aria-hidden="true" />
                </Button>
            </div>
            <Switch
                checked={checked}
                aria-label={label}
                onCheckedChange={() => {
                    onCheckedChange();
                }}
                className="min-h-0 shrink-0"
            />
        </div>
    );
}

export function MiscSettingsTab() {
    const isLoggedIn = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isLoggedIn);
    useExternalStoreSelector(_authStoreAdapter, s => s.settings);
    useExternalStoreSelector(_userSettingsControllerAdapter, s => s.revision);
    const effective = AppSessions_UserSettingsController.getEffectiveSettings();

    const { languageType, t, switchLanguage } = useLang();
    const helpLabel = t(Lang_TextType.TextType.B0143);

    return (
        <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                    <Globe className="size-3.5" aria-hidden="true" />
                    <span>{t(Lang_TextType.TextType.B0627)}</span>
                </div>
                <div
                    role="group"
                    aria-label={t(Lang_TextType.TextType.B0627)}
                    className="grid grid-cols-3 gap-1.5 rounded-control border border-border-subtle bg-surface-1 p-1"
                >
                    {LANGUAGE_OPTIONS.map(option => {
                        const isActive = languageType === option;
                        const label = Lang_Utils.getLanguageTypeName(option) ?? "";
                        return (
                            <button
                                key={option}
                                type="button"
                                aria-pressed={isActive}
                                data-lang-option={option}
                                onClick={() => {
                                    void switchLanguage(option);
                                }}
                                className={cn(
                                    "flex min-h-[var(--tw-control-height-sm)] cursor-pointer items-center justify-center rounded-control px-2 py-1.5 text-[13px] font-medium leading-snug",
                                    "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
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
            </section>

            {isLoggedIn && (
                <section className="flex flex-col gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                        {t(Lang_TextType.TextType.B1279)}
                    </h3>
                    <div className="flex flex-col gap-2">
                        <SettingToggleRow
                            id="autoScrollMap"
                            label={t(Lang_TextType.TextType.B0793)}
                            checked={effective.isAutoScrollMap}
                            onCheckedChange={() => {
                                AppSessions_UserSettingsController.toggleAutoScrollMap();
                            }}
                            helpTextType={Lang_TextType.TextType.A0823}
                            helpLabel={helpLabel}
                        />
                        <SettingToggleRow
                            id="replayResultVisible"
                            label={t(Lang_TextType.TextType.B1241)}
                            checked={effective.isReplayResultVisible}
                            onCheckedChange={() => {
                                AppSessions_UserSettingsController.toggleReplayResultVisible();
                            }}
                            helpTextType={Lang_TextType.TextType.A0824}
                            helpLabel={helpLabel}
                        />
                        <SettingToggleRow
                            id="setPathMode"
                            label={t(Lang_TextType.TextType.B0430)}
                            checked={effective.isSetPathMode}
                            onCheckedChange={() => {
                                AppSessions_UserSettingsController.toggleSetPathMode();
                            }}
                            helpTextType={Lang_TextType.TextType.A0822}
                            helpLabel={helpLabel}
                        />
                        <SettingToggleRow
                            id="canAcceptNotFollowingMessages"
                            label={t(Lang_TextType.TextType.B1353)}
                            checked={effective.canAcceptNotFollowingMessages}
                            onCheckedChange={() => {
                                AppSessions_UserSettingsController.toggleCanAcceptNotFollowingMessages();
                            }}
                            helpTextType={Lang_TextType.TextType.A0888}
                            helpLabel={helpLabel}
                        />
                    </div>
                </section>
            )}
        </div>
    );
}
