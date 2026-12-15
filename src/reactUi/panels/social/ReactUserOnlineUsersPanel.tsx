import { useEffect, useState, type ReactNode } from "react";
import { Users } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ImageSource,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserOnlineUsersPanel,
} from "../../../internal.ts";
import { S as UserGetOnlineUserIdArrayResponse } from "../../../proto/schema/CommonProto/NetMessage/MsgUserGetOnlineUserIdArray/S.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwBadge, TwButton, TwEmptyState, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

interface OnlineUserItem {
    userId   : number;
    nickname : string;
    avatarId : number;
    medalId  : number | null;
}

export function ReactUserOnlineUsersPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserOnlineUsersPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [totalCount, setTotalCount] = useState<number | null>(null);
    const [users, setUsers]           = useState<OnlineUserItem[] | null>(null);

    useEffect(() => {
        Users_Proxy.reqUserGetOnlineUserIdArray();
    }, []);

    useNotify("MsgUserGetOnlineUserIdArray", e => {
        const data = e.data;
        if (typeof data !== "object" || data == null || !("msg" in data) || !(data.msg instanceof UserGetOnlineUserIdArrayResponse)) {
            throw Helpers_Misc.newError("Invalid online user list notification.");
        }
        const msg = data.msg;
        setTotalCount(msg.getTotalCount() ?? 0);

        const ids = msg.getUserIdArray() ?? [];
        void Promise.all(ids.map(async userId => {
            const brief = await Users_Model.getUserBriefInfo(userId);
            return {
                userId   : userId,
                nickname : brief?.getNickname() || "???",
                avatarId : brief?.getAvatarId() ?? 1,
                medalId  : brief?.getShowMedalIdArray()?.[0] ?? null,
            };
        })).then(setUsers);
    });

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    return (
        <TwModalFrame
            isOpen={true}
            title={(
                <span className="inline-flex items-center gap-2">
                    <span>{Lang_Utils.getText(Lang_TextType.TextType.B0236)}</span>
                    {totalCount != null && <TwBadge tone="accent">{`(${totalCount})`}</TwBadge>}
                </span>
            )}
            icon={<Users className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-2xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            {users == null ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.A0040)} />
            ) : users.length === 0 ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278) ?? Lang_Constants.UndefinedError} />
            ) : (
                <div className="tw-scrollbar tw-touch-scroll grid max-h-[52vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    {users.map(u => (
                        <button
                            key={u.userId}
                            type="button"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, { userId : u.userId });
                            }}
                            className="tw-elevated-surface flex cursor-pointer items-center gap-2.5 px-3 py-2 text-left transition hover:brightness-110"
                        >
                            <div
                                className="shrink-0 overflow-hidden border"
                                style={{ borderColor : "var(--tw-border-strong)", backgroundColor : "var(--tw-bg-input)" }}
                            >
                                <SpriteImage
                                    atlas="userAvatar"
                                    frameKey={Helpers_ImageSource.getUserAvatar(u.avatarId)}
                                    size={34}
                                    alt={u.nickname}
                                />
                            </div>
                            <span className="min-w-0 flex-1 truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                {u.nickname}
                            </span>
                            {u.medalId != null && (
                                <SpriteImage
                                    atlas="medal"
                                    frameKey={Helpers_ImageSource.getMedal(u.medalId)}
                                    size={18}
                                />
                            )}
                        </button>
                    ))}
                </div>
            )}
        </TwModalFrame>
    );
}
