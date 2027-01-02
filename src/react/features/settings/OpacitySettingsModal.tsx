import { useEffect, useRef, useState } from "react";
import {
    AppSessions_AuthUserStore,
    type AppSessions_NavigationTypes,
    AppSessions_UserSettingsController,
    Lang_TextType,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Slider } from "../../primitives/Slider.tsx";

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

function _readOpacityFromAuth(
    opacity: AppSessions_AuthUserStore.AuthUserOpacitySettingsSnapshot | null,
): AppSessions_UserSettingsController.OpacityValues {
    return {
        unitOpacity: opacity?.unitOpacity ?? 100,
        tileBaseOpacity: opacity?.tileBaseOpacity ?? 100,
        tileObjectOpacity: opacity?.tileObjectOpacity ?? 100,
        tileDecorationOpacity: opacity?.tileDecorationOpacity ?? 100,
    };
}

export interface OpacitySettingsModalProps {
    readonly open: boolean;
    readonly onClose: (
        reason?: AppSessions_NavigationTypes.OverlayCloseReason,
        options?: { readonly committed?: boolean },
    ) => void;
}

export function OpacitySettingsModal({ open, onClose }: OpacitySettingsModalProps) {
    const authOpacity = useExternalStoreSelector(_authStoreAdapter, s => s.settings.opacitySettings);
    const isOpacityPreviewActive = useExternalStoreSelector(
        _userSettingsControllerAdapter,
        s => s.isOpacityPreviewActive,
    );
    const { t } = useLang();

    const [opacityDraft, setOpacityDraft] = useState<AppSessions_UserSettingsController.OpacityValues>(
        () => _readOpacityFromAuth(AppSessions_AuthUserStore.getSnapshot().settings.opacitySettings),
    );
    const [isSaving, setIsSaving] = useState(false);
    const committedRef = useRef(false);

    useEffect(() => {
        if (open) {
            committedRef.current = false;
            setOpacityDraft(_readOpacityFromAuth(AppSessions_AuthUserStore.getSnapshot().settings.opacitySettings));
        }
    }, [open]);

    useEffect(() => {
        if (open && !isOpacityPreviewActive) {
            setOpacityDraft(_readOpacityFromAuth(authOpacity));
        }
    }, [open, authOpacity, isOpacityPreviewActive]);

    useEffect(() => {
        return () => {
            if (!committedRef.current && AppSessions_UserSettingsController.getSnapshot().isOpacityPreviewActive) {
                AppSessions_UserSettingsController.revertOpacityPreview();
            }
        };
    }, []);

    const handleOpacityChange = (
        partial: Partial<AppSessions_UserSettingsController.OpacityValues>,
    ): void => {
        const next = AppSessions_UserSettingsController.previewOpacity(partial);
        setOpacityDraft(next);
    };

    const handleDefault = (): void => {
        const next = AppSessions_UserSettingsController.resetOpacityPreviewToDefault();
        setOpacityDraft(next);
    };

    const handleOverlayClose = (reason?: AppSessions_NavigationTypes.OverlayCloseReason): void => {
        if (isSaving && reason !== "routeChanged" && reason !== "loginReset") {
            return;
        }
        onClose(reason);
    };

    const handleCancel = (): void => {
        if (isSaving) {
            return;
        }
        onClose("close");
    };

    const handleConfirm = async (): Promise<void> => {
        if (isSaving) {
            return;
        }
        if (!AppSessions_UserSettingsController.getSnapshot().isOpacityPreviewActive) {
            committedRef.current = true;
            onClose("close", { committed: true });
            return;
        }
        setIsSaving(true);
        try {
            const ok = await AppSessions_UserSettingsController.commitOpacityPreview();
            if (ok) {
                committedRef.current = true;
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                onClose("close", { committed: true });
            }
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={handleOverlayClose}
            panelId="UserSetOpacityPanel"
            scope="route"
            layer={10}
            size="md"
            title={t(Lang_TextType.TextType.B0827)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isSaving}
                        onClick={handleDefault}
                        className="mr-auto"
                    >
                        {t(Lang_TextType.TextType.B0543)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        sfx="cancel"
                        disabled={isSaving}
                        onClick={handleCancel}
                    >
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        sfx="confirm"
                        loading={isSaving}
                        onClick={() => {
                            void handleConfirm();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div data-opacity-sliders="true" className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Slider
                    id="tw-opacity-unit"
                    label={t(Lang_TextType.TextType.Units)}
                    min={0}
                    max={100}
                    step={1}
                    disabled={isSaving}
                    value={opacityDraft.unitOpacity}
                    formatValue={v => `${v}%`}
                    onValueChange={v => handleOpacityChange({ unitOpacity: v })}
                />
                <Slider
                    id="tw-opacity-tile-base"
                    label={t(Lang_TextType.TextType.TileBase)}
                    min={0}
                    max={100}
                    step={1}
                    disabled={isSaving}
                    value={opacityDraft.tileBaseOpacity}
                    formatValue={v => `${v}%`}
                    onValueChange={v => handleOpacityChange({ tileBaseOpacity: v })}
                />
                <Slider
                    id="tw-opacity-tile-object"
                    label={t(Lang_TextType.TextType.TileObject)}
                    min={0}
                    max={100}
                    step={1}
                    disabled={isSaving}
                    value={opacityDraft.tileObjectOpacity}
                    formatValue={v => `${v}%`}
                    onValueChange={v => handleOpacityChange({ tileObjectOpacity: v })}
                />
                <Slider
                    id="tw-opacity-tile-decoration"
                    label={t(Lang_TextType.TextType.TileDecoration)}
                    min={0}
                    max={100}
                    step={1}
                    disabled={isSaving}
                    value={opacityDraft.tileDecorationOpacity}
                    formatValue={v => `${v}%`}
                    onValueChange={v => handleOpacityChange({ tileDecorationOpacity: v })}
                />
            </div>
        </AdaptiveOverlay>
    );
}
