import { StrictMode, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tailwind.css";
import {
    GamePanels_Dict,
    GamePanels_ReactBridge,
    type Common_View_CommonConfirmPanel,
    type GamePanels_Types,
} from "../internal.ts";
import { ReactCommonConfirmPanel } from "./panels/ReactCommonConfirmPanel.tsx";
import { ThemeProvider } from "./theme/ThemeContext.tsx";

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
        default:
            return null;
    }
}

function LiveReactOverlay(): ReactNode {
    const entries                   = useSyncExternalStore(GamePanels_ReactBridge.subscribe, GamePanels_ReactBridge.getSnapshot);
    const [bridgeOn, setBridgeOn]   = useState(() => GamePanels_ReactBridge.getIsEnabled());
    const isDev                     = window.CLIENT_VERSION === "DEVELOP";

    const handleToggleBridge = (): void => {
        const next = !bridgeOn;
        GamePanels_ReactBridge.setIsEnabled(next);
        setBridgeOn(next);
    };

    return (
        <ThemeProvider>
            {/* Active bridged React panels rendered at their respective DisplayLayerId z-index */}
            {entries.map(entry => (
                <div
                    key={entry.config.skinName}
                    className="pointer-events-none fixed inset-0"
                    style={{ zIndex : 100 - entry.config.layer }}
                >
                    {renderBridgedPanel(entry)}
                </div>
            ))}

            {/* Unobtrusive dev launcher in DEVELOP builds */}
            {isDev && (
                <div
                    className="pointer-events-auto fixed right-3 bottom-3 z-[300] flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] shadow-lg"
                    style={{
                        backgroundColor : "var(--tw-bg-surface)",
                        borderColor     : "var(--tw-border-strong)",
                        color           : "var(--tw-text-secondary)",
                    }}
                >
                    <a
                        href="/?prototype=1"
                        className="font-semibold no-underline hover:underline"
                        style={{ color : "var(--tw-accent-primary)" }}
                    >
                        React UI 原型
                    </a>
                    <span className="opacity-40">|</span>
                    <button
                        type="button"
                        onClick={handleToggleBridge}
                        className="cursor-pointer font-medium hover:brightness-125"
                        style={{ color : bridgeOn ? "var(--tw-success)" : "var(--tw-text-muted)" }}
                        title="切换是否使用 React 接管已注册弹窗（如 CommonConfirmPanel）"
                    >
                        桥接:{bridgeOn ? "开" : "关"}
                    </button>
                </div>
            )}
        </ThemeProvider>
    );
}

export function mountLiveReactOverlay(rootElement: HTMLElement): void {
    const dict = GamePanels_Dict.getDict();
    GamePanels_ReactBridge.registerPanel(dict.CommonConfirmPanel, "CommonConfirmPanel");

    createRoot(rootElement).render(
        <StrictMode>
            <LiveReactOverlay />
        </StrictMode>,
    );
}
