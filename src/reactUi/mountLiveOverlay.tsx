import { StrictMode, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tailwind.css";
import {
    GamePanels_Dict,
    GamePanels_ReactBridge,
    type ChangeLogs_ChangeLogPanel,
    type Chat_View_ChatCommandPanel,
    type Chat_View_ChatPanel,
    type Common_View_CommonAlertPanel,
    type Common_View_CommonBlockPanel,
    type Common_View_CommonChangeVersionPanel,
    type Common_View_CommonConfirmPanel,
    type Common_View_CommonDeletePlayerPanel,
    type Common_View_CommonErrorPanel,
    type Common_View_CommonHelpPanel,
    type Common_View_CommonServerStatusPanel,
    type Common_View_CommonTutorialPanel,
    type GamePanels_Types,
    type Lobby_View_LobbyBottomPanel,
    type Lobby_View_LobbyPanel,
    type Lobby_View_LobbyStartPanel,
    type Lobby_View_LobbyTopPanel,
    type Lobby_View_LobbyTopRightPanel,
    type Mail_View_MailPanel,
    type Sounds_Panels_ChooseSingleBgmPanel,
    type Sounds_Panels_SettingsPanel,
    type Users_Views_UserCompleteAccountPanel,
    type Users_Views_UserGraphicSettingsPanel,
    type Users_Views_UserMedalPanel,
    type Users_Views_UserMiscSettingsPanel,
    type Users_Views_UserMpwStatisticsPanel,
    type Users_Views_UserOnlineUsersPanel,
    type Users_Views_UserPanel,
    type Users_Views_UserProfileSettingsPanel,
    type Users_Views_UserRegisterPanel,
    type Users_Views_UserSceneBgmSettingsPanel,
    type Users_Views_UserSetAvatarPanel,
    type Users_Views_UserSetCoBgmSettingsPanel,
    type Users_Views_UserSetDiscordInfoPanel,
    type Users_Views_UserSetEmailPanel,
    type Users_Views_UserSetOpacityPanel,
    type Users_Views_UserSetPasswordPanel,
    type Users_Views_UserSetPasswordWithEmailPanel,
    type Users_Views_UserSetRelationPanel,
    type Users_Views_UserSetStageScalePanel,
    type Users_Views_UserSettingsPanel,
    type Users_Views_UserWarHistoryPanel,
} from "../internal.ts";
import { ReactBroadcastPanel } from "./panels/ReactBroadcastPanel.tsx";
import { ReactCommonAlertPanel } from "./panels/ReactCommonAlertPanel.tsx";
import { ReactCommonBlockPanel } from "./panels/ReactCommonBlockPanel.tsx";
import { ReactCommonConfirmPanel } from "./panels/ReactCommonConfirmPanel.tsx";
import { ReactCommonDeletePlayerPanel } from "./panels/ReactCommonDeletePlayerPanel.tsx";
import { ReactCommonErrorPanel } from "./panels/ReactCommonErrorPanel.tsx";
import { ReactCommonHelpPanel } from "./panels/ReactCommonHelpPanel.tsx";
import { ReactFloatTextHost } from "./panels/ReactFloatTextHost.tsx";
import { ReactChangeLogPanel } from "./panels/lobby/ReactChangeLogPanel.tsx";
import { ReactLobbyBackgroundPanel } from "./panels/lobby/ReactLobbyBackgroundPanel.tsx";
import { ReactLobbyBottomPanel } from "./panels/lobby/ReactLobbyBottomPanel.tsx";
import { ReactLobbyPanel } from "./panels/lobby/ReactLobbyPanel.tsx";
import { ReactLobbyStartPanel } from "./panels/lobby/ReactLobbyStartPanel.tsx";
import { ReactLobbyTopPanel } from "./panels/lobby/ReactLobbyTopPanel.tsx";
import { ReactLobbyTopRightPanel } from "./panels/lobby/ReactLobbyTopRightPanel.tsx";
import { ReactCommonChangeVersionPanel } from "./panels/login/ReactCommonChangeVersionPanel.tsx";
import { ReactCommonTutorialPanel } from "./panels/login/ReactCommonTutorialPanel.tsx";
import { ReactUserCompleteAccountPanel } from "./panels/login/ReactUserCompleteAccountPanel.tsx";
import { ReactUserLoginBackgroundPanel } from "./panels/login/ReactUserLoginBackgroundPanel.tsx";
import { ReactUserLoginPanel } from "./panels/login/ReactUserLoginPanel.tsx";
import { ReactUserRegisterPanel } from "./panels/login/ReactUserRegisterPanel.tsx";
import { ReactUserSetPasswordWithEmailPanel } from "./panels/login/ReactUserSetPasswordWithEmailPanel.tsx";
import { ReactSoundsChooseSingleBgmPanel } from "./panels/settings/ReactSoundsChooseSingleBgmPanel.tsx";
import { ReactSoundsSettingsPanel } from "./panels/settings/ReactSoundsSettingsPanel.tsx";
import { ReactUserGraphicSettingsPanel } from "./panels/settings/ReactUserGraphicSettingsPanel.tsx";
import { ReactUserMiscSettingsPanel } from "./panels/settings/ReactUserMiscSettingsPanel.tsx";
import { ReactUserSceneBgmSettingsPanel } from "./panels/settings/ReactUserSceneBgmSettingsPanel.tsx";
import { ReactUserSetCoBgmSettingsPanel } from "./panels/settings/ReactUserSetCoBgmSettingsPanel.tsx";
import { ReactUserSetOpacityPanel } from "./panels/settings/ReactUserSetOpacityPanel.tsx";
import { ReactUserSetStageScalePanel } from "./panels/settings/ReactUserSetStageScalePanel.tsx";
import { ReactUserSettingsPanel } from "./panels/settings/ReactUserSettingsPanel.tsx";
import { ReactChatCommandPanel } from "./panels/social/ReactChatCommandPanel.tsx";
import { ReactChatPanel } from "./panels/social/ReactChatPanel.tsx";
import { ReactCommonServerStatusPanel } from "./panels/social/ReactCommonServerStatusPanel.tsx";
import { ReactMailPanel } from "./panels/social/ReactMailPanel.tsx";
import { ReactUserOnlineUsersPanel } from "./panels/social/ReactUserOnlineUsersPanel.tsx";
import { ReactUserMedalPanel } from "./panels/user/ReactUserMedalPanel.tsx";
import { ReactUserMpwStatisticsPanel } from "./panels/user/ReactUserMpwStatisticsPanel.tsx";
import { ReactUserPanel } from "./panels/user/ReactUserPanel.tsx";
import { ReactUserProfileSettingsPanel } from "./panels/user/ReactUserProfileSettingsPanel.tsx";
import { ReactUserSetAvatarPanel } from "./panels/user/ReactUserSetAvatarPanel.tsx";
import { ReactUserSetDiscordInfoPanel } from "./panels/user/ReactUserSetDiscordInfoPanel.tsx";
import { ReactUserSetEmailPanel } from "./panels/user/ReactUserSetEmailPanel.tsx";
import { ReactUserSetPasswordPanel } from "./panels/user/ReactUserSetPasswordPanel.tsx";
import { ReactUserSetRelationPanel } from "./panels/user/ReactUserSetRelationPanel.tsx";
import { ReactUserWarHistoryPanel } from "./panels/user/ReactUserWarHistoryPanel.tsx";
import { registerPhase3Panels, renderPhase3Panel } from "./panels/common/phase3Registry.tsx";
import { THEME_OPTIONS, ThemeProvider, useTheme } from "./theme/ThemeContext.tsx";

function renderBridgedPanel(entry: GamePanels_ReactBridge.ReactPanelEntry<unknown>): ReactNode {
    switch (entry.componentKey) {
        // Phase 1
        case "CommonConfirmPanel":
            return (
                <ReactCommonConfirmPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Common_View_CommonConfirmPanel.OpenData>}
                    openData={entry.openData as Common_View_CommonConfirmPanel.OpenData | undefined}
                />
            );
        case "CommonAlertPanel":
            return (
                <ReactCommonAlertPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Common_View_CommonAlertPanel.OpenData>}
                    openData={entry.openData as Common_View_CommonAlertPanel.OpenData | undefined}
                />
            );
        case "CommonBlockPanel":
            return (
                <ReactCommonBlockPanel
                    key={entry.config.skinName}
                    openData={entry.openData as Common_View_CommonBlockPanel.OpenData | undefined}
                />
            );
        case "CommonHelpPanel":
            return (
                <ReactCommonHelpPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Common_View_CommonHelpPanel.OpenData>}
                    openData={entry.openData as Common_View_CommonHelpPanel.OpenData | undefined}
                />
            );
        case "CommonErrorPanel":
            return (
                <ReactCommonErrorPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Common_View_CommonErrorPanel.OpenData>}
                    openData={entry.openData as Common_View_CommonErrorPanel.OpenData | undefined}
                />
            );
        case "CommonDeletePlayerPanel":
            return (
                <ReactCommonDeletePlayerPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Common_View_CommonDeletePlayerPanel.OpenData>}
                    openData={entry.openData as Common_View_CommonDeletePlayerPanel.OpenData | undefined}
                />
            );
        case "BroadcastPanel":
            return <ReactBroadcastPanel key={entry.config.skinName} />;

        // Phase 2A — Login & Onboarding
        case "UserLoginBackgroundPanel":
            return <ReactUserLoginBackgroundPanel key={entry.config.skinName} />;
        case "UserLoginPanel":
            return <ReactUserLoginPanel key={entry.config.skinName} />;
        case "UserRegisterPanel":
            return (
                <ReactUserRegisterPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserRegisterPanel.OpenData>}
                />
            );
        case "UserSetPasswordWithEmailPanel":
            return (
                <ReactUserSetPasswordWithEmailPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetPasswordWithEmailPanel.OpenData>}
                    openData={entry.openData as Users_Views_UserSetPasswordWithEmailPanel.OpenData | undefined}
                />
            );
        case "UserCompleteAccountPanel":
            return (
                <ReactUserCompleteAccountPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserCompleteAccountPanel.OpenData>}
                />
            );
        case "CommonTutorialPanel":
            return (
                <ReactCommonTutorialPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Common_View_CommonTutorialPanel.OpenData>}
                />
            );
        case "CommonChangeVersionPanel":
            return (
                <ReactCommonChangeVersionPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Common_View_CommonChangeVersionPanel.OpenData>}
                />
            );

        // Phase 2B — Lobby Shell & ChangeLog
        case "LobbyBackgroundPanel":
            return <ReactLobbyBackgroundPanel key={entry.config.skinName} />;
        case "LobbyTopPanel":
            return (
                <ReactLobbyTopPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Lobby_View_LobbyTopPanel.OpenData>}
                />
            );
        case "LobbyTopRightPanel":
            return (
                <ReactLobbyTopRightPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Lobby_View_LobbyTopRightPanel.OpenData>}
                />
            );
        case "LobbyBottomPanel":
            return (
                <ReactLobbyBottomPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Lobby_View_LobbyBottomPanel.OpenData>}
                />
            );
        case "LobbyPanel":
            return (
                <ReactLobbyPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Lobby_View_LobbyPanel.OpenData>}
                />
            );
        case "LobbyStartPanel":
            return (
                <ReactLobbyStartPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Lobby_View_LobbyStartPanel.OpenData>}
                />
            );
        case "ChangeLogPanel":
            return (
                <ReactChangeLogPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<ChangeLogs_ChangeLogPanel.OpenData>}
                />
            );

        // Phase 2C — Settings & Audio
        case "UserSettingsPanel":
            return (
                <ReactUserSettingsPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSettingsPanel.OpenData>}
                />
            );
        case "UserGraphicSettingsPanel":
            return (
                <ReactUserGraphicSettingsPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserGraphicSettingsPanel.OpenData>}
                />
            );
        case "UserMiscSettingsPanel":
            return (
                <ReactUserMiscSettingsPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserMiscSettingsPanel.OpenData>}
                />
            );
        case "UserSetOpacityPanel":
            return (
                <ReactUserSetOpacityPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetOpacityPanel.OpenData>}
                />
            );
        case "UserSetStageScalePanel":
            return (
                <ReactUserSetStageScalePanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetStageScalePanel.OpenData>}
                />
            );
        case "SoundsSettingsPanel":
            return (
                <ReactSoundsSettingsPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Sounds_Panels_SettingsPanel.OpenData>}
                />
            );
        case "SoundsChooseSingleBgmPanel":
            return (
                <ReactSoundsChooseSingleBgmPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Sounds_Panels_ChooseSingleBgmPanel.OpenData>}
                    openData={entry.openData as Sounds_Panels_ChooseSingleBgmPanel.OpenData | undefined}
                />
            );
        case "UserSceneBgmSettingsPanel":
            return (
                <ReactUserSceneBgmSettingsPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSceneBgmSettingsPanel.OpenData>}
                    openData={entry.openData as Users_Views_UserSceneBgmSettingsPanel.OpenData | undefined}
                />
            );
        case "UserSetCoBgmSettingsPanel":
            return (
                <ReactUserSetCoBgmSettingsPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetCoBgmSettingsPanel.OpenData>}
                    openData={entry.openData as Users_Views_UserSetCoBgmSettingsPanel.OpenData | undefined}
                />
            );

        // Phase 2C — Profile & Security
        case "UserPanel":
            return (
                <ReactUserPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserPanel.OpenData>}
                    openData={entry.openData as Users_Views_UserPanel.OpenData | undefined}
                />
            );
        case "UserProfileSettingsPanel":
            return (
                <ReactUserProfileSettingsPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserProfileSettingsPanel.OpenData>}
                />
            );
        case "UserSetAvatarPanel":
            return (
                <ReactUserSetAvatarPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetAvatarPanel.OpenData>}
                />
            );
        case "UserMedalPanel":
            return (
                <ReactUserMedalPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserMedalPanel.OpenData>}
                />
            );
        case "UserMpwStatisticsPanel":
            return (
                <ReactUserMpwStatisticsPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserMpwStatisticsPanel.OpenData>}
                    openData={entry.openData as Users_Views_UserMpwStatisticsPanel.OpenData | undefined}
                />
            );
        case "UserWarHistoryPanel":
            return (
                <ReactUserWarHistoryPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserWarHistoryPanel.OpenData>}
                    openData={entry.openData as Users_Views_UserWarHistoryPanel.OpenData | undefined}
                />
            );
        case "UserSetRelationPanel":
            return (
                <ReactUserSetRelationPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetRelationPanel.OpenData>}
                    openData={entry.openData as Users_Views_UserSetRelationPanel.OpenData | undefined}
                />
            );
        case "UserSetDiscordInfoPanel":
            return (
                <ReactUserSetDiscordInfoPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetDiscordInfoPanel.OpenData>}
                />
            );
        case "UserSetEmailPanel":
            return (
                <ReactUserSetEmailPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetEmailPanel.OpenData>}
                />
            );
        case "UserSetPasswordPanel":
            return (
                <ReactUserSetPasswordPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserSetPasswordPanel.OpenData>}
                />
            );

        // Phase 2C — Social & Server Status
        case "UserOnlineUsersPanel":
            return (
                <ReactUserOnlineUsersPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Users_Views_UserOnlineUsersPanel.OpenData>}
                />
            );
        case "MailPanel":
            return (
                <ReactMailPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Mail_View_MailPanel.OpenData>}
                />
            );
        case "ChatPanel":
            return (
                <ReactChatPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Chat_View_ChatPanel.OpenData>}
                    openData={entry.openData as Chat_View_ChatPanel.OpenData | undefined}
                />
            );
        case "ChatCommandPanel":
            return (
                <ReactChatCommandPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Chat_View_ChatCommandPanel.OpenData>}
                    openData={entry.openData as Chat_View_ChatCommandPanel.OpenData | undefined}
                />
            );
        case "CommonServerStatusPanel":
            return (
                <ReactCommonServerStatusPanel
                    key={entry.config.skinName}
                    config={entry.config as GamePanels_Types.PanelConfig<Common_View_CommonServerStatusPanel.OpenData>}
                />
            );

        default:
            return renderPhase3Panel(entry);
    }
}

function LiveReactOverlayInner(): ReactNode {
    const entries                   = useSyncExternalStore(GamePanels_ReactBridge.subscribe, GamePanels_ReactBridge.getSnapshot);
    const topEgret                  = useSyncExternalStore(GamePanels_ReactBridge.subscribe, GamePanels_ReactBridge.getTopEgretPanel);
    const [bridgeOn, setBridgeOn]   = useState(() => GamePanels_ReactBridge.getIsEnabled());
    const { themeId, setThemeId }   = useTheme();
    const isDev                     = window.CLIENT_VERSION === "DEVELOP";

    const sortedEntries = [...entries].sort((a, b) => {
        const layerDiff = (100 - a.config.layer) - (100 - b.config.layer);
        return layerDiff !== 0 ? layerDiff : a.order - b.order;
    });

    const handleToggleBridge = (): void => {
        const next = !bridgeOn;
        if (!next) {
            GamePanels_ReactBridge.clearFloatTexts();
        }
        GamePanels_ReactBridge.setIsEnabled(next);
        setBridgeOn(next);
    };

    return (
        <>
            {/* Active bridged React panels ordered by DisplayLayerId + open order, yielding to newer/higher Egret panels */}
            {sortedEntries.map((entry, idx) => {
                const isBelowEgret = (topEgret != null) && GamePanels_ReactBridge.isReactPanelBelowTopEgret(entry);
                const zIndex       = isBelowEgret
                    ? (100 + (10 - entry.config.layer) * 50 + idx)
                    : (2000 + (100 - entry.config.layer) * 100 + idx);
                return (
                    <div
                        key={entry.config.skinName}
                        className="pointer-events-none fixed inset-0"
                        style={{ zIndex : zIndex }}
                    >
                        {renderBridgedPanel(entry)}
                    </div>
                );
            })}

            {/* FloatText toast host sits above both Egret and React panels */}
            {bridgeOn && (
                <div className="pointer-events-none fixed inset-0" style={{ zIndex : 12000 }}>
                    <ReactFloatTextHost />
                </div>
            )}

            {/* Unobtrusive dev launcher & theme switcher in DEVELOP builds */}
            {isDev && (
                <div className="tw-chamfer-shell pointer-events-auto fixed right-3 bottom-3" style={{ zIndex : 15000 }}>
                    <div className="tw-chamfer-control" style={{ background : "var(--tw-metallic-border)" }}>
                        <div
                            className="tw-chamfer-control-inner flex items-center gap-2 px-3 py-1 text-[11px]"
                            style={{
                                backgroundColor : "var(--tw-bg-surface)",
                                color           : "var(--tw-text-secondary)",
                            }}
                        >
                            <a
                                href="/?prototype=1"
                                className="font-semibold no-underline hover:underline"
                                style={{ color : "var(--tw-accent-primary)" }}
                            >
                                UI 原型
                            </a>
                            <span className="opacity-35">|</span>
                            <div className="flex items-center gap-1" title="切换 React UI 主题">
                                {THEME_OPTIONS.map(opt => {
                                    const active = opt.id === themeId;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setThemeId(opt.id)}
                                            className="cursor-pointer px-1.5 py-0.5 text-[10px] font-medium transition"
                                            style={{
                                                backgroundColor : active ? "var(--tw-accent-primary)" : "transparent",
                                                color           : active ? "var(--tw-text-on-accent)" : "var(--tw-text-muted)",
                                            }}
                                        >
                                            {opt.id === "tactical-dark" ? "暗钢" : (opt.id === "warroom-light" ? "轻明" : "终端")}
                                        </button>
                                    );
                                })}
                            </div>
                            <span className="opacity-35">|</span>
                            <button
                                type="button"
                                onClick={handleToggleBridge}
                                className="cursor-pointer font-medium hover:brightness-125"
                                style={{ color : bridgeOn ? "var(--tw-success)" : "var(--tw-text-muted)" }}
                                title="切换是否使用 React 接管已迁移的 UI 组件"
                            >
                                ReactUI:{bridgeOn ? "开" : "关"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

export function mountLiveReactOverlay(rootElement: HTMLElement): void {
    const dict = GamePanels_Dict.getDict();

    // Phase 1
    GamePanels_ReactBridge.registerPanel(dict.CommonConfirmPanel, "CommonConfirmPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonAlertPanel, "CommonAlertPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonBlockPanel, "CommonBlockPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonHelpPanel, "CommonHelpPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonErrorPanel, "CommonErrorPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonDeletePlayerPanel, "CommonDeletePlayerPanel");
    GamePanels_ReactBridge.registerPanel(dict.BroadcastPanel, "BroadcastPanel");

    // Phase 2A — Login & Onboarding
    GamePanels_ReactBridge.registerPanel(dict.UserLoginBackgroundPanel, "UserLoginBackgroundPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserLoginPanel, "UserLoginPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserRegisterPanel, "UserRegisterPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetPasswordWithEmailPanel, "UserSetPasswordWithEmailPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserCompleteAccountPanel, "UserCompleteAccountPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonTutorialPanel, "CommonTutorialPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChangeVersionPanel, "CommonChangeVersionPanel");

    // Phase 2B — Lobby Shell & ChangeLog
    GamePanels_ReactBridge.registerPanel(dict.LobbyBackgroundPanel, "LobbyBackgroundPanel");
    GamePanels_ReactBridge.registerPanel(dict.LobbyTopPanel, "LobbyTopPanel");
    GamePanels_ReactBridge.registerPanel(dict.LobbyTopRightPanel, "LobbyTopRightPanel");
    GamePanels_ReactBridge.registerPanel(dict.LobbyBottomPanel, "LobbyBottomPanel");
    GamePanels_ReactBridge.registerPanel(dict.LobbyPanel, "LobbyPanel");
    GamePanels_ReactBridge.registerPanel(dict.LobbyStartPanel, "LobbyStartPanel");
    GamePanels_ReactBridge.registerPanel(dict.ChangeLogPanel, "ChangeLogPanel");

    // Phase 2C — Settings & Audio
    GamePanels_ReactBridge.registerPanel(dict.UserSettingsPanel, "UserSettingsPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserGraphicSettingsPanel, "UserGraphicSettingsPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserMiscSettingsPanel, "UserMiscSettingsPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetOpacityPanel, "UserSetOpacityPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetStageScalePanel, "UserSetStageScalePanel");
    GamePanels_ReactBridge.registerPanel(dict.SoundsSettingsPanel, "SoundsSettingsPanel");
    GamePanels_ReactBridge.registerPanel(dict.SoundsChooseSingleBgmPanel, "SoundsChooseSingleBgmPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSceneBgmSettingsPanel, "UserSceneBgmSettingsPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetCoBgmSettingsPanel, "UserSetCoBgmSettingsPanel");

    // Phase 2C — Profile & Security
    GamePanels_ReactBridge.registerPanel(dict.UserPanel, "UserPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserProfileSettingsPanel, "UserProfileSettingsPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetAvatarPanel, "UserSetAvatarPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserMedalPanel, "UserMedalPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserMpwStatisticsPanel, "UserMpwStatisticsPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserWarHistoryPanel, "UserWarHistoryPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetRelationPanel, "UserSetRelationPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetDiscordInfoPanel, "UserSetDiscordInfoPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetEmailPanel, "UserSetEmailPanel");
    GamePanels_ReactBridge.registerPanel(dict.UserSetPasswordPanel, "UserSetPasswordPanel");

    // Phase 2C — Social & Server Status
    GamePanels_ReactBridge.registerPanel(dict.UserOnlineUsersPanel, "UserOnlineUsersPanel");
    GamePanels_ReactBridge.registerPanel(dict.MailPanel, "MailPanel");
    GamePanels_ReactBridge.registerPanel(dict.ChatPanel, "ChatPanel");
    GamePanels_ReactBridge.registerPanel(dict.ChatCommandPanel, "ChatCommandPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonServerStatusPanel, "CommonServerStatusPanel");

    // Phase 3 — Common Selectors, Inputs, Display & Charts (62)
    registerPhase3Panels();

    createRoot(rootElement).render(
        <StrictMode>
            <ThemeProvider>
                <LiveReactOverlayInner />
            </ThemeProvider>
        </StrictMode>,
    );
}
