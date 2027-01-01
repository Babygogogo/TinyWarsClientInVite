import { useCallback, useEffect, useState, type FormEvent, type RefObject } from "react";
import { Eye, EyeOff, HelpCircle, UserPlus } from "lucide-react";
import {
    AppSessions_AuthController,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
    Users_Constants,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { Input } from "../../primitives/Input.tsx";

const _authControllerAdapter = {
    getSnapshot: () => AppSessions_AuthController.getSnapshot(),
    subscribe: (listener: (snapshot: AppSessions_AuthController.AuthControllerSnapshot) => void) => (
        AppSessions_AuthController.subscribe(listener)
    ),
};

export interface RegisterFormProps {
    readonly onSuccess?: () => void;
    readonly onCancel?: () => void;
    readonly compact?: boolean;
    readonly hideActions?: boolean;
    readonly submitRef?: RefObject<(() => void) | null>;
}

export function RegisterForm({
    onSuccess,
    onCancel,
    compact = false,
    hideActions = false,
    submitRef,
}: RegisterFormProps) {
    const authPhase = useExternalStoreSelector(_authControllerAdapter, s => s.phase);
    const { t } = useLang();

    const [account, setAccount] = useState("");
    const [password0, setPassword0] = useState("");
    const [password1, setPassword1] = useState("");
    const [nickname, setNickname] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<Partial<Record<AppSessions_AuthController.AuthActionField, string>>>({});

    const isSubmitting = (authPhase === "submitting") || (authPhase === "reconnecting");

    const handleOpenHelp = (): void => {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.R0005),
        });
    };

    const submitForm = useCallback(async (): Promise<void> => {
        if (isSubmitting) {
            return;
        }
        setFieldErrors({});
        const trimmedAccount = account.trim();
        const trimmedPassword0 = password0.trim();
        const trimmedPassword1 = password1.trim();
        const trimmedNickname = nickname.trim();

        const res = await AppSessions_AuthController.registerAndLogin(
            trimmedAccount,
            trimmedPassword0,
            trimmedPassword1,
            trimmedNickname,
        );
        if (res.ok) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0000);
            onSuccess?.();
            return;
        }
        if ((res.reason === "validation") && (res.field != null) && (res.validationText != null)) {
            setFieldErrors({ [res.field]: res.validationText });
        }
    }, [account, isSubmitting, nickname, onSuccess, password0, password1]);

    useEffect(() => {
        if (submitRef == null) {
            return;
        }
        submitRef.current = () => {
            void submitForm();
        };
        return () => {
            submitRef.current = null;
        };
    }, [submitForm, submitRef]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        void submitForm();
    };

    const passwordToggle = (
        <button
            type="button"
            tabIndex={-1}
            aria-label={t(showPassword ? Lang_TextType.TextType.HidePassword : Lang_TextType.TextType.ShowPassword)}
            onClick={() => setShowPassword(prev => !prev)}
            className="inline-flex cursor-pointer items-center justify-center rounded-control p-1 text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
            {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
    );

    const submitSize = onCancel != null ? "md" : (compact ? "md" : "lg");

    return (
        <form onSubmit={handleSubmit} className={compact ? "flex flex-col gap-2" : "flex flex-col gap-2.5"} noValidate>
            <div className={compact ? "grid grid-cols-1 gap-2 sm:grid-cols-2" : "flex flex-col gap-2.5"}>
                <Input
                    label={t(Lang_TextType.TextType.B0170)}
                    name="register-account"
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
                    name="register-nickname"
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
                    name="register-password"
                    type={showPassword ? "text" : "password"}
                    value={password0}
                    maxLength={Users_Constants.Common.RawPasswordMaxLength}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                    error={fieldErrors.password}
                    rightSlot={passwordToggle}
                    onChange={event => {
                        setPassword0(event.target.value);
                        if (fieldErrors.password != null) {
                            setFieldErrors(prev => ({ ...prev, password: undefined }));
                        }
                    }}
                />
                <Input
                    label={t(Lang_TextType.TextType.B0429)}
                    name="register-confirm-password"
                    type={showPassword ? "text" : "password"}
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

            {hideActions ? (
                <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
            ) : (
                <div className="mt-1 flex items-center justify-end gap-2">
                    {onCancel != null && (
                        <Button
                            type="button"
                            variant="secondary"
                            sfx="cancel"
                            disabled={isSubmitting}
                            onClick={onCancel}
                        >
                            {t(Lang_TextType.TextType.B0154)}
                        </Button>
                    )}
                    <Button
                        type="submit"
                        variant="primary"
                        size={submitSize}
                        sfx="confirm"
                        loading={isSubmitting}
                        leftIcon={<UserPlus className="size-4" aria-hidden="true" />}
                        className={onCancel != null ? undefined : "flex-1"}
                    >
                        {t(Lang_TextType.TextType.B0174)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size={submitSize}
                        aria-label={t(Lang_TextType.TextType.B0143)}
                        title={t(Lang_TextType.TextType.B0143)}
                        disabled={isSubmitting}
                        onClick={handleOpenHelp}
                        className="shrink-0"
                    >
                        <HelpCircle className="size-4" aria-hidden="true" />
                    </Button>
                </div>
            )}
        </form>
    );
}
