import { useEffect, useState, type FormEvent } from "react";
import { ExternalLink, HelpCircle } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
    Urls_Constants,
    Users_Proxy,
    Users_Utils,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Input } from "../../primitives/Input.tsx";
import { getOverlayHeaderIconButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { Switch } from "../../primitives/Switch.tsx";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export interface DiscordSettingsModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function DiscordSettingsModal({ open, onClose }: DiscordSettingsModalProps) {
    const auth = useExternalStoreSelector(_authStoreAdapter, s => s.auth);
    const discordInfo = useExternalStoreSelector(_authStoreAdapter, s => s.profile.discordInfo);
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";

    const [discordIdDraft, setDiscordIdDraft] = useState(() => discordInfo?.discordId ?? "");
    const [notifyTurn, setNotifyTurn] = useState(() => !(discordInfo?.ignoreTurnNotification ?? false));
    const [notifyRankPhase, setNotifyRankPhase] = useState(() => !(discordInfo?.ignoreRankPhaseNotification ?? false));
    const [notifyRoom, setNotifyRoom] = useState(() => !(discordInfo?.ignoreRoomNotification ?? false));
    const [discordError, setDiscordError] = useState<string | undefined>(undefined);
    const [isSavingDiscord, setIsSavingDiscord] = useState(false);

    useEffect(() => {
        if (open) {
            setDiscordIdDraft(discordInfo?.discordId ?? "");
            setNotifyTurn(!(discordInfo?.ignoreTurnNotification ?? false));
            setNotifyRankPhase(!(discordInfo?.ignoreRankPhaseNotification ?? false));
            setNotifyRoom(!(discordInfo?.ignoreRoomNotification ?? false));
            setDiscordError(undefined);
        } else {
            setDiscordError(undefined);
            setIsSavingDiscord(false);
        }
    }, [open, discordInfo]);

    const handleSaveDiscord = async (event?: FormEvent<HTMLFormElement>): Promise<void> => {
        event?.preventDefault();
        if (isSavingDiscord) {
            return;
        }
        setDiscordError(undefined);
        const discordId = discordIdDraft.trim();
        if (!Users_Utils.checkIsDiscordIdValid(discordId)) {
            setDiscordError(t(Lang_TextType.TextType.A0048));
            return;
        }
        setIsSavingDiscord(true);
        try {
            const res = await Users_Proxy.reqSetDiscordInfo({
                discordId,
                ignoreTurnNotification: notifyTurn ? null : true,
                ignoreRankPhaseNotification: notifyRankPhase ? null : true,
                ignoreRoomNotification: notifyRoom ? null : true,
            });
            if (res.ok) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0049);
                if (auth.userId != null) {
                    void Users_Proxy.reqUserGetPublicInfo(auth.userId);
                }
                onClose();
            }
        } finally {
            setIsSavingDiscord(false);
        }
    };

    const handleOpenDiscordUrl = (): void => {
        if ((typeof window !== "undefined") && (typeof window.open === "function")) {
            UiBridges_AppUiBridge.showConfirm({
                getContent: () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0065, "Discord"),
                callback: () => {
                    window.open(Urls_Constants.Constants.DiscordUrl);
                },
            });
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserSetDiscordInfoPanel"
            scope="route"
            layer={10}
            size="md"
            title={t(Lang_TextType.TextType.B0150)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            headerActions={(
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t(Lang_TextType.TextType.B0143)}
                    title={t(Lang_TextType.TextType.B0143)}
                    onClick={() => {
                        UiBridges_AppUiBridge.showHelp({
                            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0067),
                        });
                    }}
                    className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                >
                    <HelpCircle className="size-4" aria-hidden="true" />
                </Button>
            )}
            footer={(
                <>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        rightIcon={<ExternalLink className="size-3.5" aria-hidden="true" />}
                        onClick={handleOpenDiscordUrl}
                        className="mr-auto"
                    >
                        {t(Lang_TextType.TextType.B1330)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        sfx="cancel"
                        disabled={isSavingDiscord}
                        onClick={onClose}
                    >
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        sfx="confirm"
                        loading={isSavingDiscord}
                        onClick={() => {
                            void handleSaveDiscord();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <form
                onSubmit={event => {
                    void handleSaveDiscord(event);
                }}
                className="flex flex-col gap-3"
                noValidate
            >
                <Input
                    id="tw-profile-discord-id"
                    label={t(Lang_TextType.TextType.B0243)}
                    value={discordIdDraft}
                    error={discordError}
                    disabled={isSavingDiscord}
                    className="tw-tabular font-mono"
                    onChange={event => {
                        setDiscordIdDraft(event.target.value);
                        if (discordError != null) {
                            setDiscordError(undefined);
                        }
                    }}
                />

                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-3 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                        <span className="whitespace-normal break-words text-[13px] font-medium leading-snug text-text-primary">
                            {t(Lang_TextType.TextType.B0918)}
                        </span>
                        <Switch
                            checked={notifyTurn}
                            aria-label={t(Lang_TextType.TextType.B0918)}
                            disabled={isSavingDiscord}
                            onCheckedChange={setNotifyTurn}
                            className="min-h-0 shrink-0"
                        />
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                        <span className="whitespace-normal break-words text-[13px] font-medium leading-snug text-text-primary">
                            {t(Lang_TextType.TextType.B0919)}
                        </span>
                        <Switch
                            checked={notifyRankPhase}
                            aria-label={t(Lang_TextType.TextType.B0919)}
                            disabled={isSavingDiscord}
                            onCheckedChange={setNotifyRankPhase}
                            className="min-h-0 shrink-0"
                        />
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                        <span className="whitespace-normal break-words text-[13px] font-medium leading-snug text-text-primary">
                            {t(Lang_TextType.TextType.B0920)}
                        </span>
                        <Switch
                            checked={notifyRoom}
                            aria-label={t(Lang_TextType.TextType.B0920)}
                            disabled={isSavingDiscord}
                            onCheckedChange={setNotifyRoom}
                            className="min-h-0 shrink-0"
                        />
                    </div>
                </div>
                <button type="submit" className="hidden" aria-hidden="true" />
            </form>
        </AdaptiveOverlay>
    );
}
