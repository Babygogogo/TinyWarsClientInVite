import { useEffect, useState, type ReactNode } from "react";
import { HelpCircle, Search, Users, X } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    type Common_View_CommonSearchMultiUserPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwEmptyState, TwInput, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../../hooks/useNotify.tsx";

export function ReactCommonSearchMultiUserPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonSearchMultiUserPanel.OpenData>;
    openData : Common_View_CommonSearchMultiUserPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [nicknameInput, setNicknameInput] = useState("");
    const [candidateUserIds, setCandidateUserIds] = useState<number[]>(() =>
        Users_Model.getFollowingUserIdArray()?.concat() ?? [],
    );
    const [selectedUserIdSet, setSelectedUserIdSet] = useState<Set<number>>(() => new Set());
    const [nicknameMap, setNicknameMap] = useState<Record<number, string>>({});

    useEffect(() => {
        if (openData) {
            setNicknameInput("");
            setCandidateUserIds(Users_Model.getFollowingUserIdArray()?.concat() ?? []);
            setSelectedUserIdSet(new Set());
        }
    }, [openData]);

    useNotify("MsgUserGetUsersByNickname", e => {
        if (!openData) {
            return;
        }
        const ids = e.data?.msg.getUserIdArray() ?? [];
        setCandidateUserIds(ids);
        setSelectedUserIdSet(new Set());
    });

    useEffect(() => {
        let cancelled = false;
        if (candidateUserIds.length === 0) {
            setNicknameMap({});
            return;
        }
        const loadNicknames = async (): Promise<void> => {
            const entries = await Promise.all(
                candidateUserIds.map(async userId => [
                    userId,
                    (await Users_Model.getUserNickname(userId)) ?? Lang_Constants.UndefinedError,
                ] as const),
            );
            if (!cancelled) {
                setNicknameMap(Object.fromEntries(entries));
            }
        };
        void loadNicknames();
        return () => {
            cancelled = true;
        };
    }, [candidateUserIds]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const handleSearchFollowing = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const trimmed = nicknameInput.trim();
        setNicknameInput(trimmed);
        if (trimmed.length <= 0) {
            setCandidateUserIds(Users_Model.getFollowingUserIdArray()?.concat() ?? []);
            setSelectedUserIdSet(new Set());
        } else {
            Users_Proxy.reqUserGetUsersByNickname(trimmed, true);
        }
    };

    const handleSearchNotFollowing = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const trimmed = nicknameInput.trim();
        setNicknameInput(trimmed);
        if (trimmed.length <= 0) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0146, Lang_Utils.getText(Lang_TextType.TextType.B0175)));
        } else {
            Users_Proxy.reqUserGetUsersByNickname(trimmed, false);
        }
    };

    const handleSearchAll = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const trimmed = nicknameInput.trim();
        setNicknameInput(trimmed);
        if (trimmed.length <= 0) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0146, Lang_Utils.getText(Lang_TextType.TextType.B0175)));
        } else {
            Users_Proxy.reqUserGetUsersByNickname(trimmed, null);
        }
    };

    const handleToggleUser = (userId: number): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setSelectedUserIdSet(prev => {
            const next = new Set(prev);
            if (next.has(userId)) {
                next.delete(userId);
                return next;
            }
            const maxChooseCount = openData.maxChooseCount;
            if ((maxChooseCount == null) || (next.size < maxChooseCount)) {
                next.add(userId);
                return next;
            }
            if (maxChooseCount === 1) {
                return new Set([userId]);
            }
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0147, maxChooseCount));
            return prev;
        });
    };

    const handleConfirm = (): void => {
        const selectedArray = [...selectedUserIdSet];
        const count = selectedArray.length;
        const maxChooseCount = openData.maxChooseCount;
        if ((maxChooseCount != null) && (count > maxChooseCount)) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0147, maxChooseCount));
            return;
        }
        const minChooseCount = openData.minChooseCount;
        if ((minChooseCount != null) && (count < minChooseCount)) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0155, minChooseCount));
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callbackOnConfirm(selectedArray);
        GamePanels_Manager.closePanel(config);
    };

    const title = openData.getTitleText
        ? openData.getTitleText()
        : Lang_Utils.getText(Lang_TextType.TextType.Players);

    return (
        <TwModalFrame
            isOpen={true}
            title={title}
            icon={<Users className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-2xl"
            onClose={handleClose}
            footer={(
                <div className="flex w-full items-center justify-end gap-2">
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                    {openData.callbackOnConfirm != null && (
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    )}
                </div>
            )}
        >
            <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                    <div className="flex-1">
                        <TwInput
                            value={nicknameInput}
                            onChange={e => setNicknameInput(e.target.value)}
                            onBlur={() => setNicknameInput(prev => prev.trim())}
                            placeholder={Lang_Utils.getText(Lang_TextType.TextType.B0175)}
                        />
                    </div>
                    {nicknameInput && (
                        <TwButton variant="ghost" size="sm" onClick={() => setNicknameInput("")}>
                            <X className="h-3.5 w-3.5" />
                        </TwButton>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium" style={{ color : "var(--tw-text-secondary)" }}>
                        {Lang_Utils.getText(Lang_TextType.TextType.A0834)}
                    </span>
                    <TwButton variant="secondary" size="sm" onClick={handleSearchFollowing}>
                        <Search className="mr-1 inline h-3.5 w-3.5" />
                        {Lang_Utils.getText(Lang_TextType.TextType.B0997)}
                    </TwButton>
                    <TwButton variant="secondary" size="sm" onClick={handleSearchNotFollowing}>
                        <Search className="mr-1 inline h-3.5 w-3.5" />
                        {Lang_Utils.getText(Lang_TextType.TextType.B0998)}
                    </TwButton>
                    <TwButton variant="secondary" size="sm" onClick={handleSearchAll}>
                        <Search className="mr-1 inline h-3.5 w-3.5" />
                        {Lang_Utils.getText(Lang_TextType.TextType.B0776)}
                    </TwButton>
                </div>

                <div className="grid max-h-[44vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    {candidateUserIds.length === 0 ? (
                        <div className="col-span-full">
                            <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                        </div>
                    ) : (
                        candidateUserIds.map(userId => {
                            const isSelected = selectedUserIdSet.has(userId);
                            return (
                                <div
                                    key={userId}
                                    className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors"
                                    style={{
                                        backgroundColor : isSelected ? "rgba(56, 189, 248, 0.16)" : "rgba(15, 23, 42, 0.55)",
                                        borderColor     : isSelected ? "rgba(56, 189, 248, 0.75)" : "rgba(148, 163, 184, 0.2)",
                                    }}
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleToggleUser(userId)}
                                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                    >
                                        <span className="shrink-0 font-mono text-xs" style={{ color : "var(--tw-text-secondary)" }}>
                                            {`#${userId}`}
                                        </span>
                                        <span className="truncate text-sm font-medium" style={{ color : "var(--tw-text-primary)" }}>
                                            {nicknameMap[userId] ?? "..."}
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, { userId });
                                        }}
                                        className="rounded p-1 hover:bg-slate-700/60"
                                        style={{ color : "var(--tw-text-secondary)" }}
                                        title="User info"
                                    >
                                        <HelpCircle className="h-4 w-4" />
                                    </button>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </TwModalFrame>
    );
}
