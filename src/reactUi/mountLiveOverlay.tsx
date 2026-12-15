import { StrictMode, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tailwind.css";
import {
    GamePanels_Dict,
    GamePanels_ReactBridge,
    type Common_View_CommonAlertPanel,
    type Common_View_CommonBlockPanel,
    type Common_View_CommonConfirmPanel,
    type Common_View_CommonDeletePlayerPanel,
    type Common_View_CommonErrorPanel,
    type Common_View_CommonHelpPanel,
    type GamePanels_Types,
} from "../internal.ts";
import { ReactBroadcastPanel } from "./panels/ReactBroadcastPanel.tsx";
import { ReactCommonAlertPanel } from "./panels/ReactCommonAlertPanel.tsx";
import { ReactCommonBlockPanel } from "./panels/ReactCommonBlockPanel.tsx";
import { ReactCommonConfirmPanel } from "./panels/ReactCommonConfirmPanel.tsx";
import { ReactCommonDeletePlayerPanel } from "./panels/ReactCommonDeletePlayerPanel.tsx";
import { ReactCommonErrorPanel } from "./panels/ReactCommonErrorPanel.tsx";
import { ReactCommonHelpPanel } from "./panels/ReactCommonHelpPanel.tsx";
import { ReactFloatTextHost } from "./panels/ReactFloatTextHost.tsx";
import { THEME_OPTIONS, ThemeProvider, useTheme } from "./theme/ThemeContext.tsx";

function renderBridgedPanel(entry: GamePanels_ReactBridge.ReactPanelEntry<unknown>): ReactNode {
    switch (entry.componentKey) {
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
        default:
            return null;
    }
}

function LiveReactOverlayInner(): ReactNode {
    const entries                   = useSyncExternalStore(GamePanels_ReactBridge.subscribe, GamePanels_ReactBridge.getSnapshot);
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
            {/* Active bridged React panels ordered by DisplayLayerId + open order */}
            {sortedEntries.map((entry, idx) => (
                <div
                    key={entry.config.skinName}
                    className="pointer-events-none fixed inset-0"
                    style={{ zIndex : (100 - entry.config.layer) * 100 + idx }}
                >
                    {renderBridgedPanel(entry)}
                </div>
            ))}

            {/* FloatText toast host sits on DisplayLayerId.FloatText (layer=1 -> z=9900) */}
            {bridgeOn && (
                <div className="pointer-events-none fixed inset-0" style={{ zIndex : 9900 }}>
                    <ReactFloatTextHost />
                </div>
            )}

            {/* Unobtrusive dev launcher & theme switcher in DEVELOP builds */}
            {isDev && (
                <div className="tw-chamfer-shell pointer-events-auto fixed right-3 bottom-3 z-[12000]">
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
                                title="切换是否使用 React 接管 Phase 1 全局组件"
                            >
                                Phase1:{bridgeOn ? "开" : "关"}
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
    GamePanels_ReactBridge.registerPanel(dict.CommonConfirmPanel, "CommonConfirmPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonAlertPanel, "CommonAlertPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonBlockPanel, "CommonBlockPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonHelpPanel, "CommonHelpPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonErrorPanel, "CommonErrorPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonDeletePlayerPanel, "CommonDeletePlayerPanel");
    GamePanels_ReactBridge.registerPanel(dict.BroadcastPanel, "BroadcastPanel");

    createRoot(rootElement).render(
        <StrictMode>
            <ThemeProvider>
                <LiveReactOverlayInner />
            </ThemeProvider>
        </StrictMode>,
    );
}
