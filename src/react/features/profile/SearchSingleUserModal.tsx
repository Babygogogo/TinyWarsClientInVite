import { useCallback, useEffect, useState } from "react";
import { Check, Info, Search, X } from "lucide-react";
import {
    Lang_Constants,
    Lang_TextType,
    Notifications_Dispatcher,
    UiBridges_AppUiBridge,
    Users_Model,
    Users_Proxy,
} from "../../../internal.ts";
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState, Spinner } from "../../primitives/EmptyState.tsx";
import { Input } from "../../primitives/Input.tsx";
import { cn } from "../../utils/cn.ts";
import type { SearchSingleUserOpenData } from "./profileSliceStore.ts";

export interface SearchSingleUserModalProps {
    readonly open: boolean;
    readonly request: SearchSingleUserOpenData;
    readonly onClose: () => void;
}

interface CandidateUser {
    readonly userId: number;
    readonly nickname: string;
}

export function SearchSingleUserModal({ open, request, onClose }: SearchSingleUserModalProps) {
    const { t, tf } = useLang();
    const [nicknameQuery, setNicknameQuery] = useState("");
    const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
    const [candidateIds, setCandidateIds] = useState<readonly number[]>([]);
    const [candidates, setCandidates] = useState<readonly CandidateUser[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    const resolveCandidates = useCallback(async (userIds: readonly number[]): Promise<void> => {
        const list = await Promise.all(
            userIds.map(async userId => ({
                userId,
                nickname: (await Users_Model.getUserNickname(userId).catch(() => null)) ?? Lang_Constants.UndefinedError,
            })),
        );
        setCandidates(list);
    }, []);

    useEffect(() => {
        if (!open) {
            return;
        }
        setNicknameQuery("");
        setSelectedUserId(null);
        const following = Users_Model.getFollowingUserIdArray()?.concat() ?? [];
        setCandidateIds(following);

        const removeListeners = Notifications_Dispatcher.addEventListeners([
            {
                type: "MsgUserGetUsersByNickname",
                callback: payload => {
                    const ids = payload.msg.getUserIdArray();
                    setCandidateIds(ids);
                    setSelectedUserId(null);
                    setIsLoading(false);
                },
            },
        ], null);

        return () => {
            removeListeners();
        };
    }, [open]);

    useEffect(() => {
        if (!open) {
            return;
        }
        void resolveCandidates(candidateIds);
    }, [open, candidateIds, resolveCandidates]);

    const handleSearchRange = (isFollowing: boolean | null): void => {
        const trimmed = nicknameQuery.trim();
        if (isFollowing === true && trimmed.length === 0) {
            const following = Users_Model.getFollowingUserIdArray()?.concat() ?? [];
            setCandidateIds(following);
            setSelectedUserId(null);
            return;
        }
        if (trimmed.length === 0) {
            UiBridges_AppUiBridge.showToast(
                tf(Lang_TextType.TextType.F0146, t(Lang_TextType.TextType.B0175)),
            );
            return;
        }
        setIsLoading(true);
        void Users_Proxy.reqUserGetUsersByNickname(trimmed, isFollowing).then(res => {
            if (!res.ok) {
                setIsLoading(false);
            }
        });
    };

    const handleRowClick = (userId: number): void => {
        if (selectedUserId === userId) {
            request.callbackOnConfirm(userId);
            onClose();
            return;
        }
        setSelectedUserId(userId);
    };

    const handleConfirm = (): void => {
        if (selectedUserId != null) {
            request.callbackOnConfirm(selectedUserId);
            onClose();
        }
    };

    const titleText = request.getTitleText?.() || t(Lang_TextType.TextType.B0031);

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CommonSearchSingleUserPanel"
            scope="route"
            layer={22}
            containerClassName="z-[33]"
            size="md"
            title={titleText}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            bodyClassName="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
            footer={(
                <>
                    <Button type="button" variant="secondary" sfx="cancel" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        disabled={selectedUserId == null}
                        onClick={handleConfirm}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <Input
                value={nicknameQuery}
                placeholder={t(Lang_TextType.TextType.B0175)}
                leftSlot={<Search className="size-4" aria-hidden="true" />}
                rightSlot={nicknameQuery.length > 0 ? (
                    <button
                        type="button"
                        aria-label={t(Lang_TextType.TextType.B0391)}
                        onClick={() => setNicknameQuery("")}
                        className="inline-flex cursor-pointer items-center justify-center rounded-control p-0.5 text-text-muted hover:text-text-primary"
                    >
                        <X className="size-3.5" aria-hidden="true" />
                    </button>
                ) : undefined}
                onChange={event => setNicknameQuery(event.target.value)}
                onBlur={() => setNicknameQuery(prev => prev.trim())}
            />

            <div className="flex flex-col gap-1.5">
                <span className="text-xs text-text-secondary">{t(Lang_TextType.TextType.A0834)}</span>
                <div className="grid grid-cols-3 gap-1.5">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-search-range="following"
                        onClick={() => handleSearchRange(true)}
                    >
                        {t(Lang_TextType.TextType.B0997)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-search-range="not-following"
                        onClick={() => handleSearchRange(false)}
                    >
                        {t(Lang_TextType.TextType.B0998)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-search-range="all"
                        onClick={() => handleSearchRange(null)}
                    >
                        {t(Lang_TextType.TextType.B0776)}
                    </Button>
                </div>
            </div>

            <p className="text-[11px] leading-snug text-text-muted">{t(Lang_TextType.TextType.B1249)}</p>

            <div className="min-h-0 flex-1 overflow-y-auto rounded-control border border-border-subtle bg-surface-1 p-1.5">
                {isLoading ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-8">
                        <Spinner size="sm" label={t(Lang_TextType.TextType.A0040)} />
                    </div>
                ) : candidates.length === 0 ? (
                    <EmptyState title={t(Lang_TextType.TextType.B0278)} className="py-6" />
                ) : (
                    <div className="flex flex-col gap-1">
                        {candidates.map(user => {
                            const isSelected = selectedUserId === user.userId;
                            return (
                                <div
                                    key={user.userId}
                                    data-search-user-row={user.userId}
                                    className={cn(
                                        "flex items-center gap-1.5 rounded-control border px-2 py-1",
                                        isSelected
                                            ? "border-accent-gold-border bg-accent-gold-subtle"
                                            : "border-border-subtle bg-surface-2 hover:border-border-strong",
                                    )}
                                >
                                    <button
                                        type="button"
                                        aria-pressed={isSelected}
                                        onClick={() => handleRowClick(user.userId)}
                                        className="flex min-h-[var(--tw-control-height-sm)] min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                    >
                                        <span className="flex min-w-0 items-center gap-2">
                                            <span className="tw-tabular shrink-0 font-mono text-xs text-text-muted">
                                                {`#${user.userId}`}
                                            </span>
                                            <span className="truncate text-sm font-medium text-text-primary">
                                                {user.nickname}
                                            </span>
                                        </span>
                                        {isSelected && <Check className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                                    </button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label={t(Lang_TextType.TextType.B0224)}
                                        onClick={() => {
                                            void openPanelOrLegacy("UserPanel", { userId: user.userId });
                                        }}
                                        className="shrink-0"
                                    >
                                        <Info className="size-4" aria-hidden="true" />
                                    </Button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </AdaptiveOverlay>
    );
}
