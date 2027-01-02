import { useEffect, useState } from "react";
import { HelpCircle, Mail, Send } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    Emails_Constants,
    Lang_TextType,
    Lang_Utils,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    Users_Proxy,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Input } from "../../primitives/Input.tsx";
import { getOverlayHeaderIconButtonClassName } from "../../primitives/OverlayChrome.tsx";

let _lastEmailRequestTimestamp = 0;

export function resetEmailCooldownForTest(): void {
    _lastEmailRequestTimestamp = 0;
}

const _EMAIL_REGEX = /[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?/;

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

function _resolveInitialEmailDraft(profile: AppSessions_AuthUserStore.AuthUserProfileSlice): string {
    const verified = profile.emailAddress ?? "";
    const endTs = profile.emailVerificationEndTimestamp;
    if ((endTs != null) && (endTs > Timer_TimerModel.getServerTimestamp())) {
        return profile.unverifiedEmailAddress ?? verified;
    }
    return verified;
}

export interface EmailSettingsModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function EmailSettingsModal({ open, onClose }: EmailSettingsModalProps) {
    const profile = useExternalStoreSelector(_authStoreAdapter, s => s.profile);
    const { t, tf } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";

    const [emailDraft, setEmailDraft] = useState(() => _resolveInitialEmailDraft(profile));
    const [verificationCode, setVerificationCode] = useState("");
    const [isRequestingCode, setIsRequestingCode] = useState(false);
    const [isVerifyingCode, setIsVerifyingCode] = useState(false);

    useEffect(() => {
        if (open) {
            setEmailDraft(_resolveInitialEmailDraft(profile));
        } else {
            setVerificationCode("");
            setIsRequestingCode(false);
            setIsVerifyingCode(false);
        }
    }, [open, profile.emailAddress, profile.unverifiedEmailAddress, profile.emailVerificationEndTimestamp]);

    const trimmedEmail = emailDraft.trim();
    const emailState: "verified" | "pending" | "unverified" =
        trimmedEmail.length > 0 && trimmedEmail === profile.emailAddress
            ? "verified"
            : trimmedEmail.length > 0 && trimmedEmail === profile.unverifiedEmailAddress
                ? "pending"
                : "unverified";

    const handleRequestEmailCode = async (): Promise<void> => {
        if (isRequestingCode) {
            return;
        }
        if (!trimmedEmail.toLocaleLowerCase().match(_EMAIL_REGEX)) {
            UiBridges_AppUiBridge.showToast(
                tf(Lang_TextType.TextType.F0091, t(Lang_TextType.TextType.B1333)),
            );
            return;
        }
        const cd = Emails_Constants.Common.VerificationCodeRefreshInterval
            - (Timer_TimerModel.getServerTimestamp() - _lastEmailRequestTimestamp);
        if (cd >= 0) {
            UiBridges_AppUiBridge.showToast(tf(Lang_TextType.TextType.F0204, cd));
            return;
        }
        setIsRequestingCode(true);
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0867);
        try {
            const res = await Users_Proxy.reqUserRequestEmailVerificationCode(trimmedEmail);
            if (res.ok) {
                _lastEmailRequestTimestamp = (res.data.getEndTimestamp() ?? 0)
                    - Emails_Constants.Common.VerificationCodeExpiration;
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0863);
            }
        } finally {
            setIsRequestingCode(false);
        }
    };

    const handleVerifyEmailCode = async (): Promise<void> => {
        if (isVerifyingCode) {
            return;
        }
        const code = verificationCode.trim();
        if (code.length !== Emails_Constants.Common.VerificationCodeLength) {
            UiBridges_AppUiBridge.showToast(
                tf(Lang_TextType.TextType.F0091, t(Lang_TextType.TextType.B1334)),
            );
            return;
        }
        setIsVerifyingCode(true);
        try {
            const res = await Users_Proxy.reqUserVerifyEmail(code);
            if (res.ok) {
                setVerificationCode("");
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
            }
        } finally {
            setIsVerifyingCode(false);
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserSetEmailPanel"
            scope="route"
            layer={10}
            size="md"
            title={t(Lang_TextType.TextType.B1332)}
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
                            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0862),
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
                        variant="secondary"
                        sfx="cancel"
                        disabled={isVerifyingCode}
                        onClick={onClose}
                    >
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        sfx="confirm"
                        loading={isVerifyingCode}
                        disabled={isRequestingCode}
                        onClick={() => {
                            void handleVerifyEmailCode();
                        }}
                    >
                        {t(Lang_TextType.TextType.B1335)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                    <Mail className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
                    <Badge
                        variant={emailState === "verified" ? "success" : (emailState === "pending" ? "warning" : "neutral")}
                        size="md"
                        data-email-status={emailState}
                        className="max-w-full whitespace-normal break-words leading-snug"
                    >
                        {t(
                            emailState === "verified"
                                ? Lang_TextType.TextType.A0864
                                : (emailState === "pending" ? Lang_TextType.TextType.A0866 : Lang_TextType.TextType.A0865),
                        )}
                    </Badge>
                </div>

                <section className="flex flex-col gap-2.5 rounded-panel border border-border-subtle bg-surface-2/60 p-3">
                    <p className="whitespace-pre-line text-xs leading-relaxed text-text-secondary">
                        {t(Lang_TextType.TextType.A0860)}
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                        <Input
                            id="tw-profile-email"
                            type="email"
                            label={t(Lang_TextType.TextType.B1333)}
                            value={emailDraft}
                            maxLength={Emails_Constants.Common.MaxAddressLength}
                            disabled={isRequestingCode || isVerifyingCode}
                            containerClassName="min-w-0 flex-1"
                            onChange={event => setEmailDraft(event.target.value)}
                        />
                        <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            loading={isRequestingCode}
                            disabled={isVerifyingCode}
                            leftIcon={<Send className="size-3.5" aria-hidden="true" />}
                            onClick={() => {
                                void handleRequestEmailCode();
                            }}
                            className="shrink-0"
                        >
                            {t(Lang_TextType.TextType.B0382)}
                        </Button>
                    </div>
                </section>

                <section className="flex flex-col gap-2.5 rounded-panel border border-border-subtle bg-surface-2/60 p-3">
                    <p className="whitespace-pre-line text-xs leading-relaxed text-text-secondary">
                        {t(Lang_TextType.TextType.A0861)}
                    </p>
                    <Input
                        id="tw-profile-email-code"
                        label={t(Lang_TextType.TextType.B1334)}
                        value={verificationCode}
                        maxLength={Emails_Constants.Common.VerificationCodeLength}
                        autoComplete="one-time-code"
                        disabled={isVerifyingCode}
                        className="tw-tabular font-mono tracking-wider"
                        onChange={event => setVerificationCode(event.target.value)}
                    />
                </section>
            </div>
        </AdaptiveOverlay>
    );
}
