import { Award, CheckCircle2, ChevronRight, Clock, KeyRound, Mail, MessageSquare, Pencil, ShieldAlert, UserRound } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    Helpers_ImageSource,
    Lang_TextType,
    Timer_TimerModel,
} from "../../../internal.ts";
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import {
    openAvatarPickerModal,
    openChangeNicknameModal,
    openChangePasswordModal,
    openDiscordSettingsModal,
    openEmailSettingsModal,
    openMedalPickerModal,
} from "./settingsSliceStore.ts";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export function ProfileSettingsTab() {
    const auth = useExternalStoreSelector(_authStoreAdapter, s => s.auth);
    const profile = useExternalStoreSelector(_authStoreAdapter, s => s.profile);
    const { t } = useLang();

    const nickname = (profile.nickname ?? "").trim();

    const verifiedEmail = profile.emailAddress ?? "";
    const pendingEndTs = profile.emailVerificationEndTimestamp;
    const hasActivePendingEmail = (profile.unverifiedEmailAddress != null)
        && (profile.unverifiedEmailAddress.length > 0)
        && (pendingEndTs != null)
        && (pendingEndTs > Timer_TimerModel.getServerTimestamp());
    const emailState: "verified" | "pending" | "unverified" = hasActivePendingEmail
        ? "pending"
        : (verifiedEmail.length > 0 ? "verified" : "unverified");
    const displayEmail = hasActivePendingEmail ? (profile.unverifiedEmailAddress ?? "") : verifiedEmail;

    const discordId = (profile.discordInfo?.discordId ?? "").trim();
    const showMedalId = profile.showMedalIdArray[0] ?? null;

    return (
        <div className="flex flex-col gap-4">
            {/* Identity & Security */}
            <section className="flex flex-col gap-3 rounded-panel border border-border-default bg-surface-1 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                    {t(Lang_TextType.TextType.B0169)}
                </h3>

                <div className="flex flex-wrap items-stretch gap-3">
                    <div
                        data-profile-avatar-entry="true"
                        className="flex items-center gap-2.5 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2"
                    >
                        <SpriteIcon
                            spriteKey={Helpers_ImageSource.getUserAvatar(profile.avatarId ?? 1)}
                            width={40}
                            height={40}
                            className="rounded-full border border-border-default"
                        />
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<UserRound className="size-3.5" aria-hidden="true" />}
                            onClick={() => openAvatarPickerModal()}
                        >
                            {t(Lang_TextType.TextType.B0707)}
                        </Button>
                    </div>

                    <div
                        data-profile-medal-entry="true"
                        className="flex items-center gap-2.5 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2"
                    >
                        {showMedalId != null ? (
                            <span className="inline-flex size-10 shrink-0 items-center justify-center">
                                <SpriteIcon
                                    spriteKey={Helpers_ImageSource.getMedal(showMedalId)}
                                    width={28}
                                    height={28}
                                />
                            </span>
                        ) : (
                            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-control border border-border-subtle bg-surface-1 text-text-muted">
                                <Award className="size-4" aria-hidden="true" />
                            </span>
                        )}
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<Award className="size-3.5" aria-hidden="true" />}
                            onClick={() => openMedalPickerModal()}
                        >
                            {t(Lang_TextType.TextType.B1018)}
                        </Button>
                    </div>
                </div>

                <div
                    data-profile-nickname-entry="true"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2.5"
                >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-secondary">
                            <Pencil className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                            <span>{t(Lang_TextType.TextType.B0175)}</span>
                        </span>
                        <span
                            data-profile-nickname-value="true"
                            className={nickname.length > 0
                                ? "truncate text-xs text-text-primary"
                                : "truncate text-xs text-text-muted"}
                        >
                            {nickname.length > 0 ? nickname : t(Lang_TextType.TextType.B0001)}
                        </span>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => openChangeNicknameModal()}
                        className="shrink-0"
                    >
                        {t(Lang_TextType.TextType.B0149)}
                    </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2.5">
                    {auth.isSilentAccount ? (
                        <>
                            <span className="inline-flex items-center gap-1.5 text-xs text-status-warning">
                                <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
                                <span>{t(Lang_TextType.TextType.GuestAccountUpgradeHint)}</span>
                            </span>
                            <Button
                                type="button"
                                variant="gold"
                                size="sm"
                                leftIcon={<UserRound className="size-3.5" aria-hidden="true" />}
                                onClick={() => {
                                    void openPanelOrLegacy("UserCompleteAccountPanel");
                                }}
                                className="relative"
                            >
                                <span>{t(Lang_TextType.TextType.B1486)}</span>
                                <span
                                    aria-hidden="true"
                                    className="absolute -right-1 -top-1 size-2 rounded-full bg-status-error"
                                />
                            </Button>
                        </>
                    ) : (
                        <>
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-secondary">
                                <KeyRound className="size-4 text-text-muted" aria-hidden="true" />
                                <span>{t(Lang_TextType.TextType.B0171)}</span>
                            </span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => openChangePasswordModal()}
                            >
                                {t(Lang_TextType.TextType.B0426)}
                            </Button>
                        </>
                    )}
                </div>
            </section>

            {/* Email Settings Entry */}
            <section
                data-profile-email-entry="true"
                className="flex items-center justify-between gap-3 rounded-panel border border-border-default bg-surface-1 p-3"
            >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-2">
                        <Mail className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
                        <h3 className="text-[13px] font-semibold text-text-primary">
                            {t(Lang_TextType.TextType.B1332)}
                        </h3>
                    </div>
                    {emailState === "verified" ? (
                        <div
                            data-email-status="verified"
                            title={t(Lang_TextType.TextType.A0864)}
                            className="flex min-w-0 items-center gap-1.5 text-xs text-text-secondary"
                        >
                            <CheckCircle2 className="size-3.5 shrink-0 text-status-success" aria-hidden="true" />
                            <span className="truncate font-mono">{displayEmail}</span>
                        </div>
                    ) : emailState === "pending" ? (
                        <div
                            data-email-status="pending"
                            title={t(Lang_TextType.TextType.A0866)}
                            className="flex min-w-0 items-center gap-1.5 text-xs text-status-warning"
                        >
                            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate font-mono">{displayEmail}</span>
                        </div>
                    ) : (
                        <span
                            data-email-status="unverified"
                            title={t(Lang_TextType.TextType.A0865)}
                            className="truncate text-xs text-text-muted"
                        >
                            {t(Lang_TextType.TextType.B1300)}
                        </span>
                    )}
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    rightIcon={<ChevronRight className="size-3.5" aria-hidden="true" />}
                    onClick={() => openEmailSettingsModal()}
                    className="shrink-0"
                >
                    {t(Lang_TextType.TextType.B0560)}
                </Button>
            </section>

            {/* Discord Settings Entry */}
            <section
                data-profile-discord-entry="true"
                className="flex items-center justify-between gap-3 rounded-panel border border-border-default bg-surface-1 p-3"
            >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-2">
                        <MessageSquare className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
                        <h3 className="text-[13px] font-semibold text-text-primary">
                            {t(Lang_TextType.TextType.B0150)}
                        </h3>
                    </div>
                    <span
                        className={discordId.length > 0
                            ? "tw-tabular truncate font-mono text-xs text-text-secondary"
                            : "truncate text-xs text-text-muted"}
                    >
                        {discordId.length > 0 ? discordId : t(Lang_TextType.TextType.B0001)}
                    </span>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    rightIcon={<ChevronRight className="size-3.5" aria-hidden="true" />}
                    onClick={() => openDiscordSettingsModal()}
                    className="shrink-0"
                >
                    {t(Lang_TextType.TextType.B0560)}
                </Button>
            </section>
        </div>
    );
}
