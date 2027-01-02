import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    Avatars_Utils,
    Helpers_ImageSource,
    Lang_TextType,
    UiBridges_AppUiBridge,
    Users_Proxy,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export interface AvatarPickerModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function AvatarPickerModal({ open, onClose }: AvatarPickerModalProps) {
    const currentAvatarId = useExternalStoreSelector(_authStoreAdapter, s => s.profile.avatarId ?? 1);
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const [selectedAvatarId, setSelectedAvatarId] = useState(currentAvatarId);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (open) {
            setSelectedAvatarId(currentAvatarId);
        }
    }, [open, currentAvatarId]);

    const avatarIds = Avatars_Utils.getAvailableUserAvatarIdArray();

    const handleConfirm = async (): Promise<void> => {
        if (isSaving) {
            return;
        }
        if (selectedAvatarId === currentAvatarId) {
            onClose();
            return;
        }
        setIsSaving(true);
        try {
            const res = await Users_Proxy.reqSetAvatarId(selectedAvatarId);
            if (res.ok) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                onClose();
            }
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserSetAvatarPanel"
            scope="route"
            layer={10}
            size="lg"
            title={t(Lang_TextType.TextType.B0707)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            bodyClassName={cn(
                "flex min-h-0 flex-1 flex-col overflow-hidden",
                !isShortLandscape && "gap-3",
            )}
            footer={(
                <>
                    {isShortLandscape && (
                        <div
                            data-avatar-preview="footer"
                            aria-label={`${t(Lang_TextType.TextType.B0707)} #${selectedAvatarId}`}
                            className="mr-auto flex min-w-0 items-center gap-2"
                        >
                            <SpriteIcon
                                spriteKey={Helpers_ImageSource.getUserAvatar(selectedAvatarId)}
                                width={32}
                                height={32}
                                className="shrink-0 rounded-full border-2 border-accent-gold-border bg-surface-0"
                            />
                            <span className="tw-tabular truncate font-mono text-xs font-semibold text-text-primary">
                                {`#${selectedAvatarId}`}
                            </span>
                        </div>
                    )}
                    <Button variant="secondary" sfx="cancel" disabled={isSaving} onClick={onClose}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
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
            {!isShortLandscape && (
                <div
                    data-avatar-preview="body"
                    className="flex shrink-0 items-center gap-3 rounded-control border border-border-subtle bg-surface-2 px-3 py-2"
                >
                    <SpriteIcon
                        spriteKey={Helpers_ImageSource.getUserAvatar(selectedAvatarId)}
                        width={52}
                        height={52}
                        className="rounded-full border-2 border-accent-gold-border bg-surface-0"
                    />
                    <div className="min-w-0">
                        <div className="text-xs text-text-muted">{t(Lang_TextType.TextType.B0707)}</div>
                        <div className="tw-tabular font-mono text-sm font-semibold text-text-primary">
                            {`#${selectedAvatarId}`}
                        </div>
                    </div>
                </div>
            )}

            <div
                className={cn(
                    "min-h-0 flex-1 overflow-y-auto rounded-control border border-border-subtle bg-surface-1",
                    isShortLandscape ? "p-1.5" : "p-2",
                )}
            >
                <div
                    data-avatar-grid="true"
                    className={cn(
                        "grid",
                        isShortLandscape
                            ? "grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1.5"
                            : "grid-cols-4 gap-2 sm:grid-cols-6",
                    )}
                >
                    {avatarIds.map(avatarId => {
                        const isSelected = selectedAvatarId === avatarId;
                        return (
                            <button
                                key={avatarId}
                                type="button"
                                aria-pressed={isSelected}
                                data-avatar-id={avatarId}
                                onClick={() => setSelectedAvatarId(avatarId)}
                                className={cn(
                                    "relative flex cursor-pointer items-center justify-center rounded-control border p-1.5",
                                    "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                    isSelected
                                        ? "border-accent-gold-border bg-accent-gold-subtle"
                                        : "border-border-subtle bg-surface-2 hover:border-border-strong",
                                )}
                            >
                                <SpriteIcon
                                    spriteKey={Helpers_ImageSource.getUserAvatar(avatarId)}
                                    width={48}
                                    height={48}
                                    className="rounded-full"
                                />
                                {isSelected && (
                                    <span className="absolute right-1 top-1 inline-flex size-4 items-center justify-center rounded-full bg-accent-gold text-surface-0">
                                        <Check className="size-3" aria-hidden="true" />
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        </AdaptiveOverlay>
    );
}
