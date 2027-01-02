import { useState } from "react";
import { Layers, Smartphone } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    AppSessions_LocalSettingsController,
    AppSessions_LocalSettingsStore,
    AppSessions_UserSettingsController,
    Graphics_Constants,
    Helpers_AppEnv,
    Helpers_Compatibility,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { Switch } from "../../primitives/Switch.tsx";
import { ApkScreenOrientationModal } from "../login/ApkScreenOrientationModal.tsx";
import { openOpacitySettingsModal } from "./settingsSliceStore.ts";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

const _localSettingsAdapter = {
    getSnapshot: () => AppSessions_LocalSettingsStore.getSnapshot(),
    subscribe: (listener: AppSessions_LocalSettingsStore.LocalSettingsListener) => (
        AppSessions_LocalSettingsStore.subscribe(listener)
    ),
};

const _userSettingsControllerAdapter = {
    getSnapshot: () => AppSessions_UserSettingsController.getSnapshot(),
    subscribe: (listener: AppSessions_UserSettingsController.UserSettingsControllerListener) => (
        AppSessions_UserSettingsController.subscribe(listener)
    ),
};

export function GraphicsSettingsTab() {
    const isLoggedIn = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isLoggedIn);
    useExternalStoreSelector(_authStoreAdapter, s => s.settings);
    const graphics = useExternalStoreSelector(_localSettingsAdapter, s => s.graphics);
    useExternalStoreSelector(_userSettingsControllerAdapter, s => s.revision);
    const effective = AppSessions_UserSettingsController.getEffectiveSettings();

    const { t } = useLang();
    const [orientationOpen, setOrientationOpen] = useState(false);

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
        setOrientationOpen(true);
    };

    const toggleItems: Array<{
        readonly id: string;
        readonly label: string;
        readonly checked: boolean;
        readonly onToggle: () => void;
    }> = [
        ...(isLoggedIn ? [
            {
                id: "newTexture",
                label: t(Lang_TextType.TextType.B1280),
                checked: effective.textureVersion === Graphics_Constants.TextureVersionId.V1,
                onToggle: () => {
                    AppSessions_UserSettingsController.toggleTextureVersion();
                },
            },
            {
                id: "showGridBorder",
                label: t(Lang_TextType.TextType.B0584),
                checked: effective.isShowGridBorder,
                onToggle: () => {
                    AppSessions_UserSettingsController.toggleShowGridBorder();
                },
            },
            {
                id: "unitFlickering",
                label: t(Lang_TextType.TextType.B1165),
                checked: effective.isUnitFlickeringOnFullEnergy,
                onToggle: () => {
                    AppSessions_UserSettingsController.toggleUnitFlickeringOnFullEnergy();
                },
            },
            {
                id: "unitMoveFaster",
                label: t(Lang_TextType.TextType.B1368),
                checked: effective.unitMoveAniSpeedMultiplierPct !== 100,
                onToggle: () => {
                    AppSessions_UserSettingsController.toggleUnitMoveFaster();
                },
            },
            {
                id: "screenVibration",
                label: t(Lang_TextType.TextType.B1397),
                checked: effective.isScreenVibrationEnabled,
                onToggle: () => {
                    AppSessions_UserSettingsController.toggleScreenVibrationEnabled();
                },
            },
        ] : []),
        {
            id: "unitAnimation",
            label: t(Lang_TextType.TextType.B0629),
            checked: graphics.showUnitAnimation,
            onToggle: () => {
                AppSessions_LocalSettingsController.setShowUnitAnimation(!graphics.showUnitAnimation);
            },
        },
        {
            id: "tileAnimation",
            label: t(Lang_TextType.TextType.B0630),
            checked: graphics.showTileAnimation,
            onToggle: () => {
                AppSessions_LocalSettingsController.setShowTileAnimation(!graphics.showTileAnimation);
            },
        },
        {
            id: "weatherAnimation",
            label: t(Lang_TextType.TextType.B0985),
            checked: graphics.showWeatherAnimation,
            onToggle: () => {
                AppSessions_LocalSettingsController.setShowWeatherAnimation(!graphics.showWeatherAnimation);
            },
        },
    ];

    return (
        <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                    {t(Lang_TextType.TextType.SettingsTabGraphics)}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {toggleItems.map(item => (
                        <div
                            key={item.id}
                            data-graphic-toggle={item.id}
                            className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2"
                        >
                            <span className="whitespace-normal break-words text-[13px] font-medium leading-snug text-text-primary">
                                {item.label}
                            </span>
                            <Switch
                                checked={item.checked}
                                aria-label={item.label}
                                onCheckedChange={item.onToggle}
                                className="min-h-0 shrink-0"
                            />
                        </div>
                    ))}
                </div>
            </section>

            <section className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {isLoggedIn && (
                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<Layers className="size-4 text-text-secondary" aria-hidden="true" />}
                        data-opacity-entry="true"
                        onClick={() => {
                            openOpacitySettingsModal();
                        }}
                        className="justify-start"
                    >
                        {t(Lang_TextType.TextType.B0827)}
                    </Button>
                )}
                <Button
                    type="button"
                    variant="secondary"
                    leftIcon={<Smartphone className="size-4 text-text-secondary" aria-hidden="true" />}
                    onClick={handleScreenOrientation}
                    className="justify-start"
                >
                    {t(Lang_TextType.TextType.B0159)}
                </Button>
            </section>

            <ApkScreenOrientationModal
                open={orientationOpen}
                onClose={() => setOrientationOpen(false)}
            />
        </div>
    );
}
