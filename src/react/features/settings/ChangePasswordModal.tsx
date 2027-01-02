import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
    AppSessions_AuthController,
    Lang_TextType,
    UiBridges_AppUiBridge,
    Users_Constants,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Input } from "../../primitives/Input.tsx";

export interface ChangePasswordModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function ChangePasswordModal({ open, onClose }: ChangePasswordModalProps) {
    const { t } = useLang();
    const [oldPassword, setOldPassword] = useState("");
    const [newPassword0, setNewPassword0] = useState("");
    const [newPassword1, setNewPassword1] = useState("");
    const [showPasswords, setShowPasswords] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<Partial<Record<AppSessions_AuthController.AuthActionField, string>>>({});

    useEffect(() => {
        if (!open) {
            setOldPassword("");
            setNewPassword0("");
            setNewPassword1("");
            setShowPasswords(false);
            setFieldErrors({});
            setIsSubmitting(false);
        }
    }, [open]);

    const handleSubmit = async (event?: FormEvent<HTMLFormElement>): Promise<void> => {
        event?.preventDefault();
        if (isSubmitting) {
            return;
        }
        setFieldErrors({});
        setIsSubmitting(true);
        try {
            const res = await AppSessions_AuthController.changePassword(
                oldPassword.trim(),
                newPassword0.trim(),
                newPassword1.trim(),
            );
            if (res.ok) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0148);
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

    const toggleVisibilityButton = (
        <button
            type="button"
            tabIndex={-1}
            aria-label={t(showPasswords ? Lang_TextType.TextType.HidePassword : Lang_TextType.TextType.ShowPassword)}
            onClick={() => setShowPasswords(prev => !prev)}
            className="inline-flex cursor-pointer items-center justify-center rounded-control p-1 text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
            {showPasswords ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
    );

    const inputType = showPasswords ? "text" : "password";

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserSetPasswordPanel"
            scope="route"
            layer={10}
            size="sm"
            title={t(Lang_TextType.TextType.B0426)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button variant="secondary" sfx="cancel" disabled={isSubmitting} onClick={onClose}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        variant="primary"
                        sfx="confirm"
                        loading={isSubmitting}
                        onClick={() => {
                            void handleSubmit();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <form
                onSubmit={event => {
                    void handleSubmit(event);
                }}
                className="flex flex-col gap-3"
                noValidate
            >
                <Input
                    id="tw-pwd-old"
                    type={inputType}
                    label={t(Lang_TextType.TextType.B0427)}
                    value={oldPassword}
                    maxLength={Users_Constants.Common.RawPasswordMaxLength}
                    autoComplete="current-password"
                    disabled={isSubmitting}
                    error={fieldErrors.oldPassword}
                    rightSlot={toggleVisibilityButton}
                    onChange={event => {
                        setOldPassword(event.target.value);
                        if (fieldErrors.oldPassword != null) {
                            setFieldErrors(prev => ({ ...prev, oldPassword: undefined }));
                        }
                    }}
                />
                <Input
                    id="tw-pwd-new0"
                    type={inputType}
                    label={t(Lang_TextType.TextType.B0428)}
                    value={newPassword0}
                    maxLength={Users_Constants.Common.RawPasswordMaxLength}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                    error={fieldErrors.newPassword}
                    onChange={event => {
                        setNewPassword0(event.target.value);
                        if (fieldErrors.newPassword != null) {
                            setFieldErrors(prev => ({ ...prev, newPassword: undefined }));
                        }
                    }}
                />
                <Input
                    id="tw-pwd-new1"
                    type={inputType}
                    label={t(Lang_TextType.TextType.B0429)}
                    value={newPassword1}
                    maxLength={Users_Constants.Common.RawPasswordMaxLength}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                    error={fieldErrors.confirmPassword}
                    onChange={event => {
                        setNewPassword1(event.target.value);
                        if (fieldErrors.confirmPassword != null) {
                            setFieldErrors(prev => ({ ...prev, confirmPassword: undefined }));
                        }
                    }}
                />
                <button type="submit" className="hidden" aria-hidden="true" />
            </form>
        </AdaptiveOverlay>
    );
}
