import { useEffect, useState, type FormEvent } from "react";
import {
    AppSessions_AuthUserStore,
    Lang_TextType,
    UiBridges_AppUiBridge,
    Users_Constants,
    Users_Proxy,
    Users_Utils,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Input } from "../../primitives/Input.tsx";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export interface ChangeNicknameModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function ChangeNicknameModal({ open, onClose }: ChangeNicknameModalProps) {
    const userId = useExternalStoreSelector(_authStoreAdapter, s => s.auth.userId);
    const currentNickname = useExternalStoreSelector(_authStoreAdapter, s => s.profile.nickname ?? "");
    const { t } = useLang();

    const [nicknameDraft, setNicknameDraft] = useState(currentNickname);
    const [nicknameError, setNicknameError] = useState<string | undefined>(undefined);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (open) {
            setNicknameDraft(currentNickname);
            setNicknameError(undefined);
        } else {
            setNicknameError(undefined);
            setIsSaving(false);
        }
    }, [open, currentNickname]);

    const trimmedNickname = nicknameDraft.trim();
    const isNicknameDirty = trimmedNickname !== currentNickname;

    const handleSubmit = async (event?: FormEvent<HTMLFormElement>): Promise<void> => {
        event?.preventDefault();
        if (!isNicknameDirty || isSaving) {
            return;
        }
        setNicknameError(undefined);
        if (!Users_Utils.checkIsNicknameValid(trimmedNickname)) {
            setNicknameError(t(Lang_TextType.TextType.A0002));
            return;
        }
        setIsSaving(true);
        try {
            const res = await Users_Proxy.reqSetNickname(trimmedNickname);
            if (res.ok) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                if (userId != null) {
                    void Users_Proxy.reqUserGetPublicInfo(userId);
                }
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
            panelId="UserSetNicknamePanel"
            scope="route"
            layer={10}
            size="sm"
            title={t(Lang_TextType.TextType.B0149)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        sfx="cancel"
                        disabled={isSaving}
                        onClick={onClose}
                    >
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        sfx="confirm"
                        loading={isSaving}
                        disabled={!isNicknameDirty}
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
                    id="tw-profile-nickname"
                    label={t(Lang_TextType.TextType.B0175)}
                    hint={t(Lang_TextType.TextType.A0066)}
                    error={nicknameError}
                    value={nicknameDraft}
                    maxLength={Users_Constants.Common.NicknameMaxLength}
                    disabled={isSaving}
                    onChange={event => {
                        setNicknameDraft(event.target.value);
                        if (nicknameError != null) {
                            setNicknameError(undefined);
                        }
                    }}
                />
                <button type="submit" className="hidden" aria-hidden="true" />
            </form>
        </AdaptiveOverlay>
    );
}
