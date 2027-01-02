import { useEffect } from "react";
import { Pencil, Plus, ScrollText } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    ChangeLogs_Constants,
    ChangeLogs_Gateway,
    ChangeLogs_Store,
    Helpers_Text,
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { LanguageText } from "../../../proto/schema/CommonProto/Structure/LanguageText.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState, Spinner } from "../../primitives/EmptyState.tsx";

const _changeLogStoreAdapter = {
    getSnapshot: () => ChangeLogs_Store.getSnapshot(),
    subscribe: (listener: ChangeLogs_Store.ChangeLogStoreListener) => (
        ChangeLogs_Store.subscribe(listener)
    ),
};

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export interface ChangeLogModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function ChangeLogModal({ open, onClose }: ChangeLogModalProps) {
    const isLoaded = useExternalStoreSelector(_changeLogStoreAdapter, s => s.isLoaded);
    const messageList = useExternalStoreSelector(_changeLogStoreAdapter, s => s.messageList);
    const canEdit = useExternalStoreSelector(
        _authStoreAdapter,
        s => s.privileges.isAdmin || s.privileges.isChangeLogEditor,
    );
    const { t } = useLang();

    useEffect(() => {
        if (!open) {
            return;
        }
        if (!ChangeLogs_Store.getSnapshot().isLoaded) {
            void ChangeLogs_Gateway.reqChangeLogGetMessageList();
        }
        return Notifications_Dispatcher.addEventListeners([
            {
                type: "MsgChangeLogAddMessage",
                callback: () => {
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0154);
                    void ChangeLogs_Gateway.reqChangeLogGetMessageList();
                },
            },
            {
                type: "MsgChangeLogModifyMessage",
                callback: () => {
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0154);
                    void ChangeLogs_Gateway.reqChangeLogGetMessageList();
                },
            },
        ], null);
    }, [open]);

    const handleAddMessage = (): void => {
        UiBridges_AppUiBridge.inputLanguageText({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0457),
            currentTextArray: null,
            isMultiline: true,
            maxLength: ChangeLogs_Constants.Constants.TextMaxLength,
            callback: textArray => {
                void ChangeLogs_Gateway.reqChangeLogAddMessage(textArray);
            },
        });
    };

    const handleModifyMessage = (
        messageId: number,
        textList: readonly ChangeLogs_Store.ChangeLogLanguageTextSnapshot[],
    ): void => {
        UiBridges_AppUiBridge.inputLanguageText({
            getTitle: () => `${Lang_Utils.getText(Lang_TextType.TextType.B0317)} #${messageId}`,
            currentTextArray: textList.map(item => LanguageText.fromJson({
                languageType: item.languageType,
                text: item.text,
            })),
            isMultiline: true,
            maxLength: ChangeLogs_Constants.Constants.TextMaxLength,
            callback: textArray => {
                void ChangeLogs_Gateway.reqChangeLogModifyMessage(messageId, textArray);
            },
        });
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="ChangeLogPanel"
            scope="route"
            layer={15}
            containerClassName="z-[32]"
            size="lg"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.B0457)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    {canEdit && (
                        <Button
                            type="button"
                            variant="secondary"
                            leftIcon={<Plus className="size-4" aria-hidden="true" />}
                            onClick={handleAddMessage}
                            className="mr-auto"
                        >
                            {t(Lang_TextType.TextType.B0454)}
                        </Button>
                    )}
                    <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </>
            )}
        >
            {!isLoaded ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12">
                    <Spinner size="md" label={t(Lang_TextType.TextType.A0040)} />
                    <span className="text-sm text-text-secondary">{t(Lang_TextType.TextType.A0040)}</span>
                </div>
            ) : messageList.length === 0 ? (
                <EmptyState
                    icon={<ScrollText className="size-5" aria-hidden="true" />}
                    title={t(Lang_TextType.TextType.B0278)}
                />
            ) : (
                <div className="flex flex-col gap-2.5">
                    {messageList.map(msg => {
                        const textArray = msg.textList.map(item => LanguageText.fromJson({
                            languageType: item.languageType,
                            text: item.text,
                        }));
                        const content = Lang_Utils.getLanguageText({ textArray }) || "--";
                        return (
                            <article
                                key={msg.messageId}
                                data-changelog-id={msg.messageId}
                                className="rounded-control border border-border-subtle bg-surface-2 p-3"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-1.5">
                                    <span className="tw-tabular font-mono text-xs font-medium text-accent-gold">
                                        {`#${Helpers_Text.getNumText(msg.messageId, 3)} (${Lang_Utils.getTimestampShortText(msg.createTimestamp)})`}
                                    </span>
                                    {canEdit && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            leftIcon={<Pencil className="size-3.5" aria-hidden="true" />}
                                            onClick={() => handleModifyMessage(msg.messageId, msg.textList)}
                                        >
                                            {t(Lang_TextType.TextType.B0317)}
                                        </Button>
                                    )}
                                </div>
                                <p className="mt-2 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-text-primary">
                                    {content}
                                </p>
                            </article>
                        );
                    })}
                </div>
            )}
        </AdaptiveOverlay>
    );
}
