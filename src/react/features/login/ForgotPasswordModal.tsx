import { useEffect, useState } from "react";
import { KeyRound, Send } from "lucide-react";
import {
    AppSessions_AuthController,
    Emails_Constants,
    Lang_TextType,
    UiBridges_AppUiBridge,
    Users_Constants,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Input } from "../../primitives/Input.tsx";

export interface ForgotPasswordModalProps {
    readonly open: boolean;
    readonly initialAccount: string;
    readonly onClose: () => void;
}

export function ForgotPasswordModal({
    open,
    initialAccount,
    onClose,
}: ForgotPasswordModalProps) {
    const { t } = useLang();

    const [account, setAccount] = useState(initialAccount);
    const [verificationCode, setVerificationCode] = useState("");
    const [password0, setPassword0] = useState("");
    const [password1, setPassword1] = useState("");
    const [isRequesting, setIsRequesting] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<Partial<Record<AppSessions_AuthController.AuthActionField, string>>>({});

    useEffect(() => {
        if (open) {
            setAccount(initialAccount);
            setVerificationCode("");
            setPassword0("");
            setPassword1("");
            setFieldErrors({});
        }
    }, [open, initialAccount]);

    const handleRequestCode = async (): Promise<void> => {
        if (isRequesting || isResetting) {
            return;
        }
        const trimmedAccount = account.trim();
        setAccount(trimmedAccount);
        setFieldErrors({});
        setIsRequesting(true);
        try {
            const res = await AppSessions_AuthController.requestPasswordResetCode(trimmedAccount);
            if (res.ok) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0863);
                return;
            }
            if (((res.reason === "validation") || (res.reason === "cooldown")) && (res.field != null) && (res.validationText != null)) {
                setFieldErrors({ [res.field]: res.validationText });
            }
        } finally {
            setIsRequesting(false);
        }
    };

    const handleResetPassword = async (): Promise<void> => {
        if (isRequesting || isResetting) {
            return;
        }
        const trimmedCode = verificationCode.trim();
        const trimmedAccount = account.trim();
        const trimmedPassword0 = password0.trim();
        const trimmedPassword1 = password1.trim();
        setVerificationCode(trimmedCode);
        setAccount(trimmedAccount);
        setPassword0(trimmedPassword0);
        setPassword1(trimmedPassword1);
        setFieldErrors({});
        setIsResetting(true);
        try {
            const res = await AppSessions_AuthController.resetPasswordWithEmail(
                trimmedCode,
                trimmedAccount,
                trimmedPassword0,
                trimmedPassword1,
            );
            if (res.ok) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                onClose();
                return;
            }
            if ((res.reason === "validation") && (res.field != null) && (res.validationText != null)) {
                setFieldErrors({ [res.field]: res.validationText });
            }
        } finally {
            setIsResetting(false);
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserSetPasswordWithEmailPanel"
            scope="route"
            size="md"
            title={t(Lang_TextType.TextType.B1336)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button
                        variant="secondary"
                        sfx="cancel"
                        disabled={isRequesting || isResetting}
                        onClick={onClose}
                    >
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        variant="primary"
                        sfx="confirm"
                        loading={isResetting}
                        disabled={isRequesting}
                        leftIcon={<KeyRound className="size-4" aria-hidden="true" />}
                        onClick={() => {
                            void handleResetPassword();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0567)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-4">
                <section className="flex flex-col gap-2.5 rounded-panel border border-border-subtle bg-surface-2/60 p-3">
                    <p className="text-xs leading-snug text-text-secondary">
                        {t(Lang_TextType.TextType.A0868)}
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                        <Input
                            label={t(Lang_TextType.TextType.B0170)}
                            name="reset-account"
                            value={account}
                            maxLength={Users_Constants.Common.AccountMaxLength}
                            autoComplete="username"
                            disabled={isRequesting || isResetting}
                            error={fieldErrors.account}
                            onChange={event => {
                                setAccount(event.target.value);
                                if (fieldErrors.account != null) {
                                    setFieldErrors(prev => ({ ...prev, account: undefined }));
                                }
                            }}
                            onBlur={() => setAccount(prev => prev.trim())}
                            containerClassName="flex-1"
                        />
                        <Button
                            variant="secondary"
                            loading={isRequesting}
                            disabled={isResetting}
                            leftIcon={<Send className="size-3.5" aria-hidden="true" />}
                            onClick={() => {
                                void handleRequestCode();
                            }}
                            className="shrink-0"
                        >
                            {t(Lang_TextType.TextType.B0382)}
                        </Button>
                    </div>
                </section>

                <section className="flex flex-col gap-2.5 rounded-panel border border-border-subtle bg-surface-2/60 p-3">
                    <p className="text-xs leading-snug text-text-secondary">
                        {t(Lang_TextType.TextType.A0869)}
                    </p>
                    <Input
                        label={t(Lang_TextType.TextType.B1334)}
                        name="reset-verification-code"
                        value={verificationCode}
                        maxLength={Emails_Constants.Common.VerificationCodeLength}
                        autoComplete="one-time-code"
                        disabled={isResetting}
                        error={fieldErrors.verificationCode}
                        className="tw-tabular font-mono tracking-wider"
                        onChange={event => {
                            setVerificationCode(event.target.value);
                            if (fieldErrors.verificationCode != null) {
                                setFieldErrors(prev => ({ ...prev, verificationCode: undefined }));
                            }
                        }}
                        onBlur={() => setVerificationCode(prev => prev.trim())}
                    />
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <Input
                            label={t(Lang_TextType.TextType.B0171)}
                            name="reset-new-password"
                            type="password"
                            value={password0}
                            maxLength={Users_Constants.Common.RawPasswordMaxLength}
                            autoComplete="new-password"
                            disabled={isResetting}
                            error={fieldErrors.newPassword}
                            onChange={event => {
                                setPassword0(event.target.value);
                                if (fieldErrors.newPassword != null) {
                                    setFieldErrors(prev => ({ ...prev, newPassword: undefined }));
                                }
                            }}
                            onBlur={() => setPassword0(prev => prev.trim())}
                        />
                        <Input
                            label={t(Lang_TextType.TextType.B0429)}
                            name="reset-confirm-password"
                            type="password"
                            value={password1}
                            maxLength={Users_Constants.Common.RawPasswordMaxLength}
                            autoComplete="new-password"
                            disabled={isResetting}
                            error={fieldErrors.confirmPassword}
                            onChange={event => {
                                setPassword1(event.target.value);
                                if (fieldErrors.confirmPassword != null) {
                                    setFieldErrors(prev => ({ ...prev, confirmPassword: undefined }));
                                }
                            }}
                            onBlur={() => setPassword1(prev => prev.trim())}
                        />
                    </div>
                </section>
            </div>
        </AdaptiveOverlay>
    );
}
