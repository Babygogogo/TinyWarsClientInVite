import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Eye, Mail, Map as MapIcon, Play, Trash2, User, UserPlus, Users } from "lucide-react";
import {
    Campaigns_Mains_Provider,
    CoopCustomRoom_Model_CcrProxy,
    Cos_Constants,
    FloatText,
    ForceSkins_Utils,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_Misc,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Mail_Model_MailModel,
    Mail_Model_MailProxy,
    MultiCustomRoom_Model_McrProxy,
    MultiFreeRoom_Model_MfrProxy,
    NormalMap_Model_NormalMapModel,
    ReplayWar_Model_RwModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    WatchWar_Model_WwModel,
    type AuxiliaryTypes_AuxiliaryTypes,
    type GamePanels_Types,
    type Mail_Model_MailData,
    type Mail_View_MailPanel,
} from "../../../internal.ts";
import type { PlayerInfo } from "../../../proto/schema/CommonProto/Mail/MailEndWarNotification/PlayerInfo.ts";
import { TwButton, TwEmptyState, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

interface MailDetailState {
    mailId           : number;
    content          : string;
    normalMapId      : number | null;
    mapName          : string | null;
    replayId         : number | null;
    hasPlayers       : boolean;
    hasJoinRoom      : boolean;
    inviterUserId    : number | null;
    spectateWarId    : number | null;
}

function getMailTitleText(mailData: Mail_Model_MailData.MailData): string {
    const mailContainer = mailData.getMailContainer();
    if (mailContainer == null) {
        return Lang_Constants.UndefinedError;
    } else if (mailContainer.getMailEndWarNotification()) {
        return Lang_Utils.getText(Lang_TextType.TextType.B0087) ?? Lang_Constants.UndefinedError;
    } else if (mailContainer.getMailCcrInvite() || mailContainer.getMailMcrInvite() || mailContainer.getMailMfrInvite()) {
        return Lang_Utils.getText(Lang_TextType.TextType.B1003) ?? Lang_Constants.UndefinedError;
    } else if (mailContainer.getMailAcceptMap()) {
        return Lang_Utils.getText(Lang_TextType.TextType.B1004) ?? Lang_Constants.UndefinedError;
    } else if (mailContainer.getMailAutoTourneyWinners()) {
        return Lang_Utils.getText(Lang_TextType.TextType.B1022) ?? Lang_Constants.UndefinedError;
    } else if (mailContainer.getMailSrwValidationResult()) {
        return Lang_Utils.getText(Lang_TextType.TextType.B1141) ?? Lang_Constants.UndefinedError;
    } else if (mailContainer.getMailCawValidationResult()) {
        return Lang_Utils.getText(Lang_TextType.TextType.B0119) ?? Lang_Constants.UndefinedError;
    } else if (mailContainer.getMailAcceptSpectate()) {
        return Lang_Utils.getText(Lang_TextType.TextType.B1354) ?? Lang_Constants.UndefinedError;
    } else if (mailContainer.getMailMrwBoot()) {
        return Lang_Utils.getText(Lang_TextType.TextType.B1364) ?? Lang_Constants.UndefinedError;
    }
    return Lang_Constants.UndefinedError;
}

function formatMailTimestamp(timestamp: number): string {
    const t1 = Lang_Utils.getTimestampShortText(timestamp, { hour : false, minute : false, second : false });
    const t2 = Lang_Utils.getTimestampShortText(timestamp, { year : false, month : false, date : false });
    return `${t1} ${t2}`;
}

async function generatePlayerInfoText(playerInfoArray: PlayerInfo[], isDraw: boolean, configVersion: string): Promise<string> {
    if (playerInfoArray.length <= 0) {
        return "----";
    }
    const textArray: string[] = [];
    const gameConfig          = await GameConfigs_Provider.getGameConfig(configVersion);
    let playerIndex           = 1;
    for (const playerInfo of playerInfoArray) {
        const userId            = playerInfo.getUserId();
        const nickname          = (userId == null ? Lang_Utils.getText(Lang_TextType.TextType.B0607) : await Users_Model.getUserNickname(userId)) ?? Lang_Constants.UndefinedError;
        const coName            = gameConfig.getCoBasicCfg(playerInfo.getCoId() ?? 0)?.getName() ?? Lang_Constants.UndefinedError;
        const textForAliveState = playerInfo.getIsAlive()
            ? Lang_Utils.getText(isDraw ? Lang_TextType.TextType.B0552 : Lang_TextType.TextType.B0550)
            : Lang_Utils.getText(Lang_TextType.TextType.B0551);
        textArray.push(`P${playerIndex++}. ${nickname} (${coName}, ${textForAliveState})`);
    }
    return textArray.join("\n");
}

async function buildMailDetail(mailId: number): Promise<MailDetailState | null> {
    const mailData = Mail_Model_MailModel.getMail(mailId);
    if (!mailData) {
        return null;
    }
    const mailContainer = mailData.getMailContainer();
    const state: MailDetailState = {
        mailId        : mailId,
        content       : "",
        normalMapId   : null,
        mapName       : null,
        replayId      : null,
        hasPlayers    : false,
        hasJoinRoom   : false,
        inviterUserId : null,
        spectateWarId : null,
    };

    {
        const data = mailContainer.getMailEndWarNotification();
        if (data) {
            const normalMapId   = data.getNormalMapId() ?? null;
            const replayId      = data.getReplayId() ?? null;
            const mapName       = normalMapId != null
                ? (await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(normalMapId) ?? Lang_Constants.UndefinedError)
                : null;
            state.normalMapId = normalMapId;
            state.mapName     = mapName;
            state.replayId    = replayId;
            state.hasPlayers  = true;
            state.content     = Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0151,
                Lang_Utils.getWarTypeName(data.getWarType() ?? 0),
                mapName ?? "----",
                replayId ?? "----",
                await generatePlayerInfoText(data.getPlayerInfoArray(), !!data.getIsDraw(), Helpers_Misc.getExisted(data.getConfigVersion())),
            );
        }
    }
    {
        const data = mailContainer.getMailMcrInvite();
        if (data) {
            state.hasJoinRoom   = true;
            state.inviterUserId = data.getInviterUserId() ?? null;
            state.content       = Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0152,
                data.getRoomId() ?? 0,
                await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(data.getNormalMapId() ?? 0) ?? Lang_Constants.UndefinedError,
                Lang_Utils.getText(data.getHasFog() ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No),
                await Users_Model.getUserNickname(data.getInviterUserId() ?? 0) ?? Lang_Constants.UndefinedError,
            );
        }
    }
    {
        const data = mailContainer.getMailCcrInvite();
        if (data) {
            state.hasJoinRoom   = true;
            state.inviterUserId = data.getInviterUserId() ?? null;
            state.content       = Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0153,
                data.getRoomId() ?? 0,
                await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(data.getNormalMapId() ?? 0) ?? Lang_Constants.UndefinedError,
                Lang_Utils.getText(data.getHasFog() ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No),
                await Users_Model.getUserNickname(data.getInviterUserId() ?? 0) ?? Lang_Constants.UndefinedError,
            );
        }
    }
    {
        const data = mailContainer.getMailMfrInvite();
        if (data) {
            state.hasJoinRoom   = true;
            state.inviterUserId = data.getInviterUserId() ?? null;
            state.content       = Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0154,
                data.getRoomId() ?? 0,
                Lang_Utils.getText(data.getHasFog() ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No),
                await Users_Model.getUserNickname(data.getInviterUserId() ?? 0) ?? Lang_Constants.UndefinedError,
            );
        }
    }
    {
        const data = mailContainer.getMailAcceptMap();
        if (data) {
            const normalMapId = data.getNormalMapId() ?? 0;
            state.content     = Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0156,
                normalMapId,
                (await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(normalMapId)) ?? Lang_Constants.UndefinedError,
                (await Users_Model.getUserNickname(data.getReviewerUserId() ?? 0)) ?? Lang_Constants.UndefinedError,
            );
        }
    }
    {
        const data = mailContainer.getMailAutoTourneyWinners();
        if (data) {
            state.content = Lang_Utils.getFormattedText(Lang_TextType.TextType.F0163, data.getTourneyId() ?? 0);
        }
    }
    {
        const data = mailContainer.getMailSrwValidationResult();
        if (data) {
            const normalMapId       = data.getNormalMapId() ?? 0;
            const templateWarRuleId = data.getTemplateWarRuleId();
            const mapRawData        = await NormalMap_Model_NormalMapModel.getRawData(normalMapId);
            const mapNameArray      = mapRawData?.getMapNameArray();
            const ruleNameArray     = mapRawData?.getTemplateWarRuleArray().find(v => v.getRuleId() == templateWarRuleId)?.getRuleNameArray();
            state.content           = data.getIsValid()
                ? Lang_Utils.getFormattedText(
                    Lang_TextType.TextType.F0194,
                    `#${normalMapId} ${Lang_Utils.getLanguageText({ textArray : mapNameArray })}`,
                    `#${templateWarRuleId} ${Lang_Utils.getLanguageText({ textArray : ruleNameArray })}`,
                    `${data.getScore() ?? 0}`,
                )
                : Lang_Utils.getFormattedText(
                    Lang_TextType.TextType.F0195,
                    `#${normalMapId} ${Lang_Utils.getLanguageText({ textArray : mapNameArray })}`,
                    `#${templateWarRuleId} ${Lang_Utils.getLanguageText({ textArray : ruleNameArray })}`,
                    `${data.getErrorCode() ?? 0}`,
                );
        }
    }
    {
        const data = mailContainer.getMailCawValidationResult();
        if (data) {
            const campaignId        = data.getCampaignId() ?? 0;
            const campaignMapId     = data.getCampaignMapId() ?? 0;
            const campaignNameArray = (await Campaigns_Mains_Provider.getCampaignInfo(campaignId))?.getNameArray();
            const mapNameArray      = (await Campaigns_Mains_Provider.getCampaignMapRawData(campaignId, campaignMapId))?.getMapNameArray();
            state.content           = data.getIsValid()
                ? Lang_Utils.getFormattedText(
                    Lang_TextType.TextType.F0196,
                    `#${campaignId} ${Lang_Utils.getLanguageText({ textArray : campaignNameArray })}`,
                    `#${campaignMapId} ${Lang_Utils.getLanguageText({ textArray : mapNameArray })}`,
                    `${data.getScore() ?? 0}`,
                )
                : Lang_Utils.getFormattedText(
                    Lang_TextType.TextType.F0197,
                    `#${campaignId} ${Lang_Utils.getLanguageText({ textArray : campaignNameArray })}`,
                    `#${campaignMapId} ${Lang_Utils.getLanguageText({ textArray : mapNameArray })}`,
                    `${data.getErrorCode() ?? 0}`,
                );
        }
    }
    {
        const data = mailContainer.getMailAcceptSpectate();
        if (data) {
            const warId        = data.getWarId() ?? 0;
            const targetUserId = data.getSpectateTargetUserId() ?? 0;
            const warData      = await WatchWar_Model_WwModel.getWatchWarData(warId);
            const mapId        = warData == null ? null : Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(warData);
            if (warData != null) {
                state.spectateWarId = warId;
            }
            state.content = Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0210,
                warId,
                warData == null ? "----" : (Lang_Utils.getWarTypeName(Helpers_ProtoSchema_WarSerialization_SerialWar.getWarTypeId(warData)) ?? Lang_Constants.UndefinedError),
                mapId ?? "----",
                mapId == null ? "----" : ((await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(mapId)) ?? Lang_Constants.UndefinedError),
                targetUserId,
                (await Users_Model.getUserNickname(targetUserId)) ?? Lang_Constants.UndefinedError,
            );
        }
    }
    {
        const data = mailContainer.getMailMrwBoot();
        if (data) {
            state.content = Lang_Utils.getFormattedText(Lang_TextType.TextType.F0214, data.getWarId() ?? 0);
        }
    }

    return state;
}

export function ReactMailPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Mail_View_MailPanel.OpenData>;
}): ReactNode {
    const langTick                        = useGameLanguage();
    const [rev, setRev]                   = useState(0);
    const [selectedMailId, setSelectedId] = useState<number | null>(null);
    const [detail, setDetail]             = useState<MailDetailState | null>(null);

    const refreshList = useCallback(() => {
        setRev(v => v + 1);
    }, []);

    useNotify("MsgMailGetAllMailArray", refreshList);
    useNotify("MsgMailGetMail", refreshList);
    useNotify("MsgMailDeleteMail", refreshList);
    useNotify("MsgMailSetIsNew", refreshList);
    useNotify("MsgCcrJoinRoom", e => {
        const roomId = Helpers_Misc.getExisted(Helpers_Misc.getExisted(e.data).msg.getRoomId());
        Helpers_GameFlow.gotoCcrRoomInfoPanel(roomId);
        FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0069, roomId));
    });
    useNotify("MsgMcrJoinRoom", e => {
        const roomId = Helpers_Misc.getExisted(Helpers_Misc.getExisted(e.data).msg.getRoomId());
        Helpers_GameFlow.gotoMcrRoomInfoPanel(roomId);
        FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0069, roomId));
    });
    useNotify("MsgMfrJoinRoom", e => {
        const roomId = Helpers_Misc.getExisted(Helpers_Misc.getExisted(e.data).msg.getRoomId());
        Helpers_GameFlow.gotoMfrRoomInfoPanel(roomId);
        FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0069, roomId));
    });

    const mailList = Mail_Model_MailModel.getAllMailDataArray();

    useEffect(() => {
        if (mailList.length === 0) {
            setSelectedId(null);
            setDetail(null);
            return;
        }
        const exists = (selectedMailId != null) && mailList.some(m => m.getMailId() === selectedMailId);
        const targetId = exists ? selectedMailId! : mailList[0].getMailId();
        if (targetId !== selectedMailId) {
            setSelectedId(targetId);
        }
        const mailObj = Mail_Model_MailModel.getMail(targetId);
        if (mailObj?.getIsNew()) {
            Mail_Model_MailProxy.reqMailSetIsNew(mailObj.getMailId(), false);
        }
        let cancelled = false;
        void buildMailDetail(targetId).then(d => {
            if (!cancelled) {
                setDetail(d);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [mailList, selectedMailId, langTick, rev]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const handleSelectMail = (mailId: number): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setSelectedId(mailId);
        const mailObj = Mail_Model_MailModel.getMail(mailId);
        if (mailObj?.getIsNew()) {
            Mail_Model_MailProxy.reqMailSetIsNew(mailObj.getMailId(), false);
        }
    };

    const handleReplay = async (): Promise<void> => {
        if (detail?.replayId == null) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonBlockPanel, {
            title   : Lang_Utils.getText(Lang_TextType.TextType.B0088),
            content : Lang_Utils.getText(Lang_TextType.TextType.A0040),
        });
        const data = await ReplayWar_Model_RwModel.getReplayData(detail.replayId);
        if (data) {
            Helpers_GameFlow.gotoReplayWar(data, detail.replayId);
        } else {
            GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel);
        }
    };

    const handleJoinRoom = (): void => {
        if (selectedMailId == null) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const mailContainer = Mail_Model_MailModel.getMail(selectedMailId)?.getMailContainer();
        if (mailContainer?.getMailMcrInvite()) {
            MultiCustomRoom_Model_McrProxy.reqMcrJoinRoom(mailContainer.getMailMcrInvite()?.getRoomId() ?? 0);
        } else if (mailContainer?.getMailCcrInvite()) {
            CoopCustomRoom_Model_CcrProxy.reqCcrJoinRoom(mailContainer.getMailCcrInvite()?.getRoomId() ?? 0);
        } else if (mailContainer?.getMailMfrInvite()) {
            MultiFreeRoom_Model_MfrProxy.reqMfrJoinRoom(mailContainer.getMailMfrInvite()?.getRoomId() ?? 0);
        }
    };

    const handleSpectate = async (): Promise<void> => {
        if (selectedMailId == null) {
            return;
        }
        const warId = Mail_Model_MailModel.getMail(selectedMailId)?.getMailContainer().getMailAcceptSpectate()?.getWarId();
        if (warId == null) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonBlockPanel, {
            title   : Lang_Utils.getText(Lang_TextType.TextType.B0088),
            content : Lang_Utils.getText(Lang_TextType.TextType.A0040),
        });
        const warData = await WatchWar_Model_WwModel.getWatchWarData(warId);
        if (warData) {
            Helpers_GameFlow.gotoMultiPlayerWar(warData);
        } else {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        }
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel);
    };

    const handlePlayers = async (): Promise<void> => {
        if (selectedMailId == null) {
            return;
        }
        const mailData           = Mail_Model_MailModel.getMail(selectedMailId)?.getMailContainer().getMailEndWarNotification();
        const rawPlayerInfoArray = mailData?.getPlayerInfoArray();
        const configVersion      = mailData?.getConfigVersion();
        const gameConfig         = configVersion == null ? null : await GameConfigs_Provider.getGameConfig(configVersion);
        if ((rawPlayerInfoArray == null) || (gameConfig == null)) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const playerInfoArray: AuxiliaryTypes_AuxiliaryTypes.PlayerInfo2[] = rawPlayerInfoArray.map((raw, i) => {
            const playerIndex = i + 1;
            return {
                userId      : raw.getUserId(),
                isAlive     : !!raw.getIsAlive(),
                playerIndex : playerIndex,
                skinId      : raw.getSkinId() ?? ForceSkins_Utils.getDefaultSkinId(playerIndex),
                coId        : raw.getCoId() ?? Cos_Constants.CoId.Empty,
                teamIndex   : raw.getTeamIndex(),
            };
        });
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonShowPlayerListPanel, {
            gameConfig      : gameConfig,
            warId           : null,
            playerInfoArray : playerInfoArray,
        });
    };

    const handleShowMap = async (): Promise<void> => {
        if (detail?.normalMapId == null) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonShowMapPanel, {
            mapInfo : {
                gameConfig        : await GameConfigs_Provider.getLatestGameConfig(),
                mapRawData        : Helpers_Misc.getExisted(await NormalMap_Model_NormalMapModel.getRawData(detail.normalMapId)),
                overridingPlayers : null,
            },
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1276)}
            icon={<Mail className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-4xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            {mailList.length === 0 ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="grid gap-4 md:grid-cols-[260px_1fr]">
                    {/* Left Mail List */}
                    <div className="tw-scrollbar tw-touch-scroll flex max-h-[54vh] flex-col gap-1.5 overflow-y-auto pr-1">
                        {mailList.map(mail => {
                            const id         = mail.getMailId();
                            const isSelected = id === selectedMailId;
                            const isNew      = mail.getIsNew();
                            return (
                                <button
                                    key={id}
                                    type="button"
                                    onClick={() => handleSelectMail(id)}
                                    className="tw-chamfer-control relative cursor-pointer text-left transition hover:brightness-110"
                                    style={{
                                        background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                                    }}
                                >
                                    <div
                                        className="tw-chamfer-control-inner space-y-0.5 px-3 py-2"
                                        style={{
                                            backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                        }}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate text-xs font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                                {getMailTitleText(mail)}
                                            </span>
                                            {isNew && (
                                                <span
                                                    className="h-2 w-2 shrink-0 rounded-full"
                                                    style={{ backgroundColor : "var(--tw-danger)" }}
                                                />
                                            )}
                                        </div>
                                        <div className="font-mono text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                            {formatMailTimestamp(mail.getCreateTimestamp())}
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* Right Detail Pane */}
                    {detail ? (
                        <div className="tw-elevated-surface flex flex-col justify-between gap-4 p-4">
                            <div className="space-y-3">
                                <div className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color : "var(--tw-text-primary)" }}>
                                    {detail.content}
                                </div>

                                {detail.normalMapId != null && (
                                    <div
                                        className="flex items-center justify-between gap-2 border p-2.5"
                                        style={{ borderColor : "var(--tw-border-subtle)", backgroundColor : "var(--tw-bg-input)" }}
                                    >
                                        <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                                            {detail.mapName ?? `#${detail.normalMapId}`}
                                        </span>
                                        <TwButton
                                            size="sm"
                                            variant="secondary"
                                            icon={<MapIcon className="h-3.5 w-3.5" />}
                                            onClick={() => void handleShowMap()}
                                        >
                                            {Lang_Utils.getText(Lang_TextType.TextType.B0225)}
                                        </TwButton>
                                    </div>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor : "var(--tw-border-subtle)" }}>
                                <div className="flex flex-wrap gap-2">
                                    {detail.replayId != null && (
                                        <TwButton size="sm" variant="primary" icon={<Play className="h-3.5 w-3.5" />} onClick={() => void handleReplay()}>
                                            {Lang_Utils.getText(Lang_TextType.TextType.B0710)}
                                        </TwButton>
                                    )}
                                    {detail.hasPlayers && (
                                        <TwButton size="sm" variant="secondary" icon={<Users className="h-3.5 w-3.5" />} onClick={() => void handlePlayers()}>
                                            {Lang_Utils.getText(Lang_TextType.TextType.Players)}
                                        </TwButton>
                                    )}
                                    {detail.hasJoinRoom && (
                                        <TwButton size="sm" variant="primary" icon={<UserPlus className="h-3.5 w-3.5" />} onClick={handleJoinRoom}>
                                            {Lang_Utils.getText(Lang_TextType.TextType.B0583)}
                                        </TwButton>
                                    )}
                                    {detail.inviterUserId != null && (
                                        <TwButton
                                            size="sm"
                                            variant="secondary"
                                            icon={<User className="h-3.5 w-3.5" />}
                                            onClick={() => {
                                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, { userId : detail.inviterUserId! });
                                            }}
                                        >
                                            {Lang_Utils.getText(Lang_TextType.TextType.B1398)}
                                        </TwButton>
                                    )}
                                    {detail.spectateWarId != null && (
                                        <TwButton size="sm" variant="primary" icon={<Eye className="h-3.5 w-3.5" />} onClick={() => void handleSpectate()}>
                                            {Lang_Utils.getText(Lang_TextType.TextType.B0872)}
                                        </TwButton>
                                    )}
                                </div>

                                <TwButton
                                    size="sm"
                                    variant="danger"
                                    icon={<Trash2 className="h-3.5 w-3.5" />}
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                                            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
                                            callback   : () => Mail_Model_MailProxy.reqMailDeleteMail(detail.mailId),
                                        });
                                    }}
                                >
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0220)}
                                </TwButton>
                            </div>
                        </div>
                    ) : (
                        <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                    )}
                </div>
            )}
        </TwModalFrame>
    );
}
