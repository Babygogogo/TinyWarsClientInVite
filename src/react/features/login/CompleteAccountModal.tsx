import { useEffect, useState } from "react";
import { HelpCircle, ShieldCheck } from "lucide-react";
import {
    AppSessions_AuthController,
    AppSessions_AuthUserStore,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
    Users_Constants,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Input } from "../../primitives/Input.tsx";

export interface CompleteAccountModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function CompleteAccountModal({
    open,
    onClose,
}: CompleteAccountModalProps) {
    const { t } = useLang();

    const [account, setAccount] = useState("");
    const [password0, setPassword0] = useState("");
    const [password1, setPassword1] = useState("");
    const [nickname, setNickname] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<Partial<Record<AppSessions_AuthController.AuthActionField, string>>>({});

    useEffect(() => {
        if (open) {
            setAccount("");
            setPassword0("");
            setPassword1("");
            setNickname(AppSessions_AuthUserStore.getSnapshot().profile.nickname ?? "");
            setFieldErrors({});
        }
    }, [open]);

    const handleOpenHelp = (): void => {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A1001),
        });
    };

    const handleConfirm = async (): Promise<void> => {
        if (isSubmitting) {
            return;
        }
        setFieldErrors({});
        setIsSubmitting(true);
        try {
            const res = await AppSessions_AuthController.completeAccount(
                account.trim(),
                password0.trim(),
                password1.trim(),
                nickname.trim(),
            );
            if (res.ok) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A1000);
                onClose();
                return;
            }
            if ((res.reason === "validation") && (res.field != null) && (res.validationText != null)) {
                setFieldErrors({ [res.field]: res.validationText });
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserCompleteAccountPanel"
            scope="global"
            size="md"
            title={t(Lang_TextType.TextType.B1486)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button
                        variant="secondary"
                        sfx="cancel"
                        disabled={isSubmitting}
                        onClick={onClose}
                    >
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        variant="primary"
                        sfx="confirm"
                        loading={isSubmitting}
                        leftIcon={<ShieldCheck className="size-4" aria-hidden="true" />}
                        onClick={() => {
                            void handleConfirm();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2 rounded-control border border-accent-gold-border bg-accent-gold-subtle px-3 py-2">
                    <p className="text-xs leading-snug text-text-primary">
                        {t(Lang_TextType.TextType.GuestAccountUpgradeHint)}
                    </p>
                    <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t(Lang_TextType.TextType.B0143)}
                        leftIcon={<HelpCircle className="size-3.5" aria-hidden="true" />}
                        onClick={handleOpenHelp}
                        className="shrink-0"
                    >
                        {t(Lang_TextType.TextType.B0143)}
                    </Button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                        label={t(Lang_TextType.TextType.B0170)}
                        name="complete-account"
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
                        label={t(Lang_TextType.TextType.B0175)}
                        name="complete-nickname"
                        value={nickname}
                        maxLength={Users_Constants.Common.NicknameMaxLength}
                        autoComplete="nickname"
                        disabled={isSubmitting}
                        error={fieldErrors.nickname}
                        onChange={event => {
                            setNickname(event.target.value);
                            if (fieldErrors.nickname != null) {
                                setFieldErrors(prev => ({ ...prev, nickname: undefined }));
                            }
                        }}
                    />
                    <Input
                        label={t(Lang_TextType.TextType.B0171)}
                        name="complete-password"
                        type="password"
                        value={password0}
                        maxLength={Users_Constants.Common.RawPasswordMaxLength}
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        error={fieldErrors.password}
                        onChange={event => {
                            setPassword0(event.target.value);
                            if (fieldErrors.password != null) {
                                setFieldErrors(prev => ({ ...prev, password: undefined }));
                            }
                        }}
                    />
                    <Input
                        label={t(Lang_TextType.TextType.B0429)}
                        name="complete-confirm-password"
                        type="password"
                        value={password1}
                        maxLength={Users_Constants.Common.RawPasswordMaxLength}
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        error={fieldErrors.confirmPassword}
                        onChange={event => {
                            setPassword1(event.target.value);
                            if (fieldErrors.confirmPassword != null) {
                                setFieldErrors(prev => ({ ...prev, confirmPassword: undefined }));
                            }
                        }}
                    />
                </div>
            </div>
        </AdaptiveOverlay>
    );
}
