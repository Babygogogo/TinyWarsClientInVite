import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
    Helpers_ImageSource,
    Lang_Constants,
    Lang_TextType,
    Notifications_Dispatcher,
    Users_Model,
    Users_Proxy,
} from "../../../internal.ts";
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState, Spinner } from "../../primitives/EmptyState.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";

export interface UserOnlineUsersModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

interface OnlineUserEntry {
    readonly userId: number;
    readonly nickname: string;
    readonly avatarId: number;
    readonly medalId: number | null;
}

export function UserOnlineUsersModal({ open, onClose }: UserOnlineUsersModalProps) {
    const { t } = useLang();
    const [totalCount, setTotalCount] = useState<number | null>(null);
    const [users, setUsers] = useState<readonly OnlineUserEntry[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    const hydrateUserIds = useCallback(async (userIds: readonly number[], nextTotal: number): Promise<void> => {
        setTotalCount(nextTotal);
        const entries = await Promise.all(
            userIds.map(async uid => {
                const brief = await Users_Model.getUserBriefInfo(uid).catch(() => null);
                const medalId = brief?.getShowMedalIdArray()[0] ?? null;
                return {
                    userId: uid,
                    nickname: brief?.getNickname() ?? Lang_Constants.UndefinedError,
                    avatarId: brief?.getAvatarId() ?? 1,
                    medalId: medalId ?? null,
                } satisfies OnlineUserEntry;
            }),
        );
        setUsers(entries);
        setIsLoading(false);
    }, []);

    const fetchOnlineUsers = useCallback((): void => {
        setIsLoading(true);
        void Users_Proxy.reqUserGetOnlineUserIdArray().then(res => {
            if (!res.ok) {
                setIsLoading(false);
            }
        });
    }, []);

    useEffect(() => {
        if (!open) {
            return;
        }
        setTotalCount(null);
        setUsers([]);
        const removeListeners = Notifications_Dispatcher.addEventListeners([
            {
                type: "MsgUserGetOnlineUserIdArray",
                callback: payload => {
                    const msg = payload.msg;
                    void hydrateUserIds(msg.getUserIdArray(), msg.getTotalCount() ?? 0);
                },
            },
        ], null);

        fetchOnlineUsers();
        return () => {
            removeListeners();
        };
    }, [open, fetchOnlineUsers, hydrateUserIds]);

    const titleText = totalCount == null
        ? t(Lang_TextType.TextType.B0236)
        : `${t(Lang_TextType.TextType.B0236)} (${totalCount})`;

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserOnlineUsersPanel"
            scope="route"
            layer={15}
            containerClassName="z-[32]"
            size="lg"
            title={titleText}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        loading={isLoading}
                        leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
                        onClick={fetchOnlineUsers}
                    >
                        {t(Lang_TextType.TextType.B0602)}
                    </Button>
                    <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </>
            )}
        >
            {isLoading && totalCount == null ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12">
                    <Spinner size="md" label={t(Lang_TextType.TextType.A0040)} />
                    <span className="text-sm text-text-secondary">{t(Lang_TextType.TextType.A0040)}</span>
                </div>
            ) : users.length === 0 ? (
                <EmptyState title={t(Lang_TextType.TextType.B0278)} className="py-10" />
            ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {users.map(user => (
                        <button
                            key={user.userId}
                            type="button"
                            data-online-user-id={user.userId}
                            onClick={() => {
                                void openPanelOrLegacy("UserPanel", { userId: user.userId });
                            }}
                            className="flex min-h-[var(--tw-control-height-md)] cursor-pointer items-center gap-2.5 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2 text-left transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                        >
                            <SpriteIcon
                                spriteKey={Helpers_ImageSource.getUserAvatar(user.avatarId)}
                                width={32}
                                height={32}
                                className="shrink-0 rounded-full border border-border-default bg-surface-0"
                            />
                            <span className="flex min-w-0 flex-1 items-center gap-1.5">
                                {user.medalId != null && (
                                    <SpriteIcon
                                        spriteKey={Helpers_ImageSource.getMedal(user.medalId)}
                                        width={18}
                                        height={18}
                                        className="shrink-0"
                                    />
                                )}
                                <span className="truncate text-sm font-medium text-text-primary">
                                    {user.nickname}
                                </span>
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </AdaptiveOverlay>
    );
}
