import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
    BarChart3,
    Calculator,
    LogOut,
    Mail,
    MessageSquareWarning,
    Monitor,
    Palette,
    RefreshCw,
    Settings,
    Shield,
    Sliders,
    Volume2,
} from "lucide-react";
import {
    AuxiliaryTypes_ChatToTarget,
    Campaigns_Managements_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Mail_Model_MailModel,
    NormalMap_Model_NormalMapModel,
    RogueLike_Managements_Provider,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Constants,
    Users_Model,
    Users_Proxy,
    Utils_ClientErrorCode,
    type GamePanels_Types,
    type Users_Views_UserSettingsPanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";
import { THEME_OPTIONS, useTheme } from "../../theme/ThemeContext.tsx";

export function ReactUserSettingsPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserSettingsPanel.OpenData>;
}): ReactNode {
    useGameLanguage();
    const { themeId, setThemeId } = useTheme();
    const isZh = Lang_Utils.getCurrentLanguageType() === Lang_Constants.LanguageType.Chinese;

    const [isMailRed, setIsMailRed]         = useState(false);
    const [isMgmtRed, setIsMgmtRed]         = useState(false);
    const [showMgmt, setShowMgmt]           = useState(false);

    const refreshStatus = useCallback(() => {
        setIsMailRed(Mail_Model_MailModel.checkIsRed());
        void NormalMap_Model_NormalMapModel.checkIsRedForMapManagement().then(setIsMgmtRed);
        void (async () => {
            const canManage = Users_Model.getIsSelfAdmin()
                || Users_Model.getIsSelfMapCommittee()
                || Users_Model.getIsSelfAutoTourneyCommittee()
                || Users_Model.getIsSelfCampaignManager()
                || Users_Model.getIsSelfRogueLikeManager()
                || !!(await Campaigns_Managements_Provider.getDesigningCampaignIdArray())?.length
                || !!(await RogueLike_Managements_Provider.getDesigningCampaignIdArray())?.length;
            setShowMgmt(canManage);
        })();
    }, []);

    useEffect(() => {
        const userId = Helpers_Misc.getExisted(
            Users_Model.getSelfUserId(),
            Utils_ClientErrorCode.ClientErrorCode.UserSettingsPanel_OnOpened_00,
        );
        Users_Proxy.reqUserGetPublicInfo(userId);
        refreshStatus();
    }, [refreshStatus]);

    useNotify("MsgUserGetPublicInfo", refreshStatus);
    useNotify("MsgUserSetNickname", () => {
        Users_Proxy.reqUserGetPublicInfo(
            Helpers_Misc.getExisted(Users_Model.getSelfUserId(), Utils_ClientErrorCode.ClientErrorCode.UserSettingsPanel_OnMsgUserSetNickname_00),
        );
    });
    useNotify("MsgUserSetDiscordInfo", () => {
        Users_Proxy.reqUserGetPublicInfo(
            Helpers_Misc.getExisted(Users_Model.getSelfUserId(), Utils_ClientErrorCode.ClientErrorCode.UserSettingsPanel_OnMsgUserSetDiscordId_00),
        );
    });
    useNotify("MsgMailSetIsNew", refreshStatus);
    useNotify("MsgMailGetAllMailArray", refreshStatus);
    useNotify("MsgMmGetReviewingMaps", refreshStatus);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const openSubPanel = (fn: () => void): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        fn();
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0560)}
            icon={<Settings className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <TwButton
                        variant="danger"
                        icon={<LogOut className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                                getContent     : () => Lang_Utils.getText(Lang_TextType.TextType.A1002),
                                showRedConfirm : true,
                                callback       : () => {
                                    Users_Proxy.reqLogout();
                                },
                            });
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1488)}
                    </TwButton>

                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            <div className="space-y-4">
                {/* Official Quick UI Theme Switcher */}
                <div className="tw-elevated-surface space-y-2.5 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold" style={{ color : "var(--tw-text-primary)" }}>
                            <Palette className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />
                            <span>{isZh ? "界面主题" : "UI Theme"}</span>
                        </div>
                        <span className="text-[11px]" style={{ color : "var(--tw-text-muted)" }}>
                            {isZh ? "即时生效并自动保存" : "Instant preview & saved"}
                        </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {THEME_OPTIONS.map(opt => {
                            const active = opt.id === themeId;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        setThemeId(opt.id);
                                    }}
                                    className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
                                    style={{
                                        background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                                    }}
                                >
                                    <div
                                        className="tw-chamfer-control-inner flex items-center justify-between gap-2 px-3 py-2"
                                        style={{
                                            backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-surface)",
                                        }}
                                    >
                                        <span
                                            className="truncate text-xs font-semibold"
                                            style={{ color : active ? "var(--tw-accent-primary)" : "var(--tw-text-primary)" }}
                                        >
                                            {isZh ? opt.nameZh : opt.nameEn}
                                        </span>
                                        <span className="flex shrink-0 items-center gap-1">
                                            {opt.swatches.map((hex, i) => (
                                                <span
                                                    key={i}
                                                    className="h-2.5 w-2.5 rounded-full border border-white/25"
                                                    style={{ backgroundColor : hex }}
                                                />
                                            ))}
                                        </span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Settings Action Grid */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<Monitor className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserGraphicSettingsPanel, void 0);
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0984)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<Volume2 className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SoundsSettingsPanel, void 0);
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0540)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<Sliders className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserMiscSettingsPanel, void 0);
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1278)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        badgeDot={isMailRed}
                        className="w-full justify-start"
                        icon={<Mail className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MailPanel, void 0);
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0607)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<Calculator className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonDamageCalculatorPanel, {
                                data                 : null,
                                war                  : null,
                                needReviseWeaponType : true,
                            });
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0598)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<BarChart3 className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonGameChartPanel, void 0);
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0900)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<MessageSquareWarning className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChatPanel, {
                                toTarget : new AuxiliaryTypes_ChatToTarget.ChatToTarget({
                                    toUserId : Users_Constants.Common.AdminUserId,
                                }),
                            });
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0453)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<RefreshCw className="h-4 w-4" />}
                        onClick={() => openSubPanel(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChangeVersionPanel, void 0);
                        })}
                    >
                        {`${Lang_Utils.getText(Lang_TextType.TextType.B1277)}: ${Lang_Utils.getGameVersionName(window.GAME_VERSION)}`}
                    </TwButton>

                    {showMgmt && (
                        <TwButton
                            variant="secondary"
                            badgeDot={isMgmtRed}
                            className="w-full justify-start sm:col-span-2"
                            icon={<Shield className="h-4 w-4" />}
                            onClick={() => openSubPanel(() => {
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserGameManagementPanel, void 0);
                            })}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0878)}
                        </TwButton>
                    )}
                </div>
            </div>
        </TwModalFrame>
    );
}
