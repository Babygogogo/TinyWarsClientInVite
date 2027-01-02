import { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";
import {
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    UiBridges_AppUiBridge,
    Users_Model,
    Users_Proxy,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Switch } from "../../primitives/Switch.tsx";

export interface UserSetRelationModalProps {
    readonly open: boolean;
    readonly userId: number;
    readonly onClose: () => void;
}

export function UserSetRelationModal({ open, userId, onClose }: UserSetRelationModalProps) {
    const { t } = useLang();
    const [isFollow, setIsFollow] = useState(false);
    const [isBlock, setIsBlock] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (!open) {
            return;
        }
        setIsFollow(Users_Model.checkIsFollowingUser(userId));
        setIsBlock(Users_Model.checkIsBlockingUser(userId));

        const removeListeners = Notifications_Dispatcher.addEventListeners([
            {
                type: "MsgUserSetRelation",
                callback: payload => {
                    if (payload.msg.getTargetUserId() === userId) {
                        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0377);
                        onClose();
                    }
                },
            },
        ], null);

        return () => {
            removeListeners();
        };
    }, [open, userId, onClose]);

    const handleConfirm = async (): Promise<void> => {
        const unchanged = (isFollow === Users_Model.checkIsFollowingUser(userId))
            && (isBlock === Users_Model.checkIsBlockingUser(userId));
        if (unchanged) {
            onClose();
            return;
        }
        setIsSubmitting(true);
        try {
            const res = await Users_Proxy.reqUserSetRelation(userId, isFollow, isBlock);
            if (!res.ok) {
                return;
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserSetRelationPanel"
            scope="route"
            layer={25}
            containerClassName="z-[34]"
            size="sm"
            title={t(Lang_TextType.TextType.B1001)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button type="button" variant="secondary" sfx="cancel" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        loading={isSubmitting}
                        onClick={() => {
                            void handleConfirm();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                    <Switch
                        checked={isFollow}
                        onCheckedChange={setIsFollow}
                        label={t(Lang_TextType.TextType.B0999)}
                        className="flex-1"
                    />
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t(Lang_TextType.TextType.B0143)} ${t(Lang_TextType.TextType.B0999)}`}
                        onClick={() => {
                            UiBridges_AppUiBridge.showHelp({
                                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0999),
                                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0375),
                            });
                        }}
                    >
                        <HelpCircle className="size-4" aria-hidden="true" />
                    </Button>
                </div>

                <div className="flex items-center gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                    <Switch
                        checked={isBlock}
                        onCheckedChange={setIsBlock}
                        label={t(Lang_TextType.TextType.B1000)}
                        className="flex-1"
                    />
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t(Lang_TextType.TextType.B0143)} ${t(Lang_TextType.TextType.B1000)}`}
                        onClick={() => {
                            UiBridges_AppUiBridge.showHelp({
                                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B1000),
                                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0376),
                            });
                        }}
                    >
                        <HelpCircle className="size-4" aria-hidden="true" />
                    </Button>
                </div>
            </div>
        </AdaptiveOverlay>
    );
}
