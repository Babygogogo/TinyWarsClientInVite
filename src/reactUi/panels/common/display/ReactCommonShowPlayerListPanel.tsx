import { useEffect, useState, type ReactNode } from "react";
import { MessageSquare, User, UserPlus, Users } from "lucide-react";
import {
    AuxiliaryTypes_ChatToTarget,
    Chat_Constants,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    type Common_View_CommonShowPlayerListPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoEyeImage } from "../../../components/GameSprites.tsx";
import { TwBadge, TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonShowPlayerListPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonShowPlayerListPanel.OpenData>;
    openData : Common_View_CommonShowPlayerListPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [nicknames, setNicknames] = useState<Map<number, string>>(() => new Map());

    useEffect(() => {
        if (!openData) {
            setNicknames(new Map());
            return;
        }
        let cancelled = false;
        const userIds = openData.playerInfoArray
            .map(p => p.userId)
            .filter((id): id is number => id != null);

        void Promise.all(
            userIds.map(async id => [id, await Users_Model.getUserNickname(id)] as const),
        ).then(entries => {
            if (cancelled) {
                return;
            }
            const next = new Map<number, string>();
            for (const [id, name] of entries) {
                if (name) {
                    next.set(id, name);
                }
            }
            setNicknames(next);
        });
        return () => {
            cancelled = true;
        };
    }, [openData, langTick]);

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

    const selfUserId = Users_Model.getSelfUserId();
    const warId      = openData.warId;

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0229)}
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
            <div className="tw-scrollbar tw-touch-scroll max-h-[56vh] space-y-2 overflow-y-auto pr-1">
                {openData.playerInfoArray.map(player => {
                    const userId    = player.userId ?? null;
                    const teamName  = player.teamIndex != null ? Lang_Utils.getPlayerTeamName(player.teamIndex) : null;
                    const canChat   = userId != null && (warId != null || userId !== selfUserId);
                    const canRel    = userId != null && userId !== selfUserId;
                    const displayName = userId == null
                        ? Lang_Utils.getText(Lang_TextType.TextType.B0607)
                        : (nicknames.get(userId) ?? `#${userId}`);

                    return (
                        <div key={player.playerIndex} className="tw-elevated-surface flex items-center justify-between gap-3 px-3.5 py-2.5">
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonCoInfoPanel, {
                                            gameConfig : openData.gameConfig,
                                            coId       : player.coId,
                                        });
                                    }}
                                    className="shrink-0 cursor-pointer transition hover:brightness-110"
                                >
                                    <CoEyeImage
                                        gameConfig={openData.gameConfig}
                                        coId={player.coId}
                                        isAlive={player.isAlive}
                                        skinId={player.skinId}
                                        width={56}
                                        height={26}
                                    />
                                </button>

                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <TwBadge tone={player.isAlive ? "accent" : "neutral"}>P{player.playerIndex}</TwBadge>
                                        {teamName && <TwBadge tone="info">{teamName}</TwBadge>}
                                        <span className="font-mono text-[11px]" style={{ color : "var(--tw-text-muted)" }}>
                                            #{userId ?? "----"}
                                        </span>
                                    </div>
                                    <div className="mt-0.5 truncate text-xs font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                        {displayName}
                                    </div>
                                </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                                {userId != null && (
                                    <TwButton
                                        size="sm"
                                        variant="secondary"
                                        icon={<User className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, {
                                                userId : userId,
                                            });
                                        }}
                                    />
                                )}
                                {canChat && (
                                    <TwButton
                                        size="sm"
                                        variant="secondary"
                                        icon={<MessageSquare className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                            const toTarget = userId !== selfUserId
                                                ? new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId : userId })
                                                : new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toWarAndSelf : warId! * Chat_Constants.Common.TeamDivider + player.playerIndex });
                                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChatPanel, {
                                                toTarget : toTarget,
                                            });
                                        }}
                                    />
                                )}
                                {canRel && (
                                    <TwButton
                                        size="sm"
                                        variant="secondary"
                                        icon={<UserPlus className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetRelationPanel, {
                                                userId : userId,
                                            });
                                        }}
                                    />
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </TwModalFrame>
    );
}
