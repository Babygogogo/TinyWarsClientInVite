import { useCallback, useState, type ReactNode } from "react";
import { ArrowLeft, Globe, Layers, Monitor, Palette, Smartphone, Swords, User } from "lucide-react";
import { TwConfirmModal, TwToastStack, type ToastMessage } from "../components/primitives.tsx";
import { THEME_OPTIONS, useTheme } from "../theme/ThemeContext.tsx";
import { BattleHudScene } from "./BattleHudScene.tsx";
import { DesignSystemScene } from "./DesignSystemScene.tsx";
import { LobbyScene } from "./LobbyScene.tsx";
import { LoginScene } from "./LoginScene.tsx";
import type { ConfirmRequest, PrototypeSceneId } from "./types.tsx";

let _toastCounter = 1;

export function PrototypeShowcase(): ReactNode {
    const { themeId, setThemeId, lang, setLang, t } = useTheme();
    const [scene, setScene]                     = useState<PrototypeSceneId>("lobby");
    const [viewportMode, setViewportMode]       = useState<"responsive" | "mobile960">("responsive");
    const [toasts, setToasts]                   = useState<ToastMessage[]>([]);
    const [confirmReq, setConfirmReq]           = useState<ConfirmRequest | null>(null);

    const handleToast = useCallback((text: string, tone: "info" | "success" | "warning" = "info") => {
        const id = _toastCounter++;
        setToasts(prev => [...prev.slice(-3), { id : id, text : text, tone : tone }]);
        window.setTimeout(() => {
            setToasts(prev => prev.filter(item => item.id !== id));
        }, 3200);
    }, []);

    const handleDismissToast = useCallback((id: number) => {
        setToasts(prev => prev.filter(item => item.id !== id));
    }, []);

    const scenes: { id: PrototypeSceneId; labelZh: string; labelEn: string; icon: ReactNode }[] = [
        { id : "login",  labelZh : "1. 登录",      labelEn : "1. Login",  icon : <User className="h-3.5 w-3.5" /> },
        { id : "lobby",  labelZh : "2. 主大厅",    labelEn : "2. Lobby",  icon : <Layers className="h-3.5 w-3.5" /> },
        { id : "battle", labelZh : "3. 战中 HUD",  labelEn : "3. Battle", icon : <Swords className="h-3.5 w-3.5" /> },
        { id : "spec",   labelZh : "4. 规范与图集", labelEn : "4. Spec",   icon : <Palette className="h-3.5 w-3.5" /> },
    ];

    const sceneProps = {
        onToast   : handleToast,
        onConfirm : setConfirmReq,
        onGoScene : setScene,
    };

    const activeSceneElement = scene === "login"
        ? <LoginScene {...sceneProps} />
        : scene === "lobby"
            ? <LobbyScene {...sceneProps} />
            : scene === "battle"
                ? <BattleHudScene {...sceneProps} />
                : <DesignSystemScene {...sceneProps} />;

    return (
        <div
            className="pointer-events-auto flex h-screen w-screen flex-col overflow-hidden"
            style={{ backgroundColor : "#05070b", color : "var(--tw-text-primary)" }}
        >
            {/* Prototype Control Bar */}
            <div
                className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs"
                style={{
                    backgroundColor : "var(--tw-bg-surface)",
                    borderColor     : "var(--tw-border-subtle)",
                }}
            >
                <div className="flex flex-wrap items-center gap-1.5">
                    <span
                        className="mr-1 rounded px-2 py-0.5 text-[11px] font-bold tracking-wider uppercase"
                        style={{
                            backgroundColor : "var(--tw-accent-glow)",
                            color           : "var(--tw-accent-primary)",
                        }}
                    >
                        TinyWars UI Prototype
                    </span>

                    {scenes.map(item => {
                        const active = scene === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setScene(item.id)}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 font-medium transition hover:brightness-110"
                                style={{
                                    backgroundColor : active ? "var(--tw-accent-primary)" : "var(--tw-bg-elevated)",
                                    color           : active ? "var(--tw-text-on-accent)" : "var(--tw-text-secondary)",
                                }}
                            >
                                {item.icon}
                                <span>{t(item.labelZh, item.labelEn)}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Theme Switcher + Viewport + Lang + Return */}
                <div className="flex flex-wrap items-center gap-1.5">
                    <div
                        className="flex items-center rounded border p-0.5"
                        style={{
                            borderColor     : "var(--tw-border-subtle)",
                            backgroundColor : "var(--tw-bg-elevated)",
                        }}
                    >
                        {THEME_OPTIONS.map(opt => {
                            const active = opt.id === themeId;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setThemeId(opt.id)}
                                    className="cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium transition"
                                    style={{
                                        backgroundColor : active ? "var(--tw-accent-primary)" : "transparent",
                                        color           : active ? "var(--tw-text-on-accent)" : "var(--tw-text-secondary)",
                                    }}
                                >
                                    {t(opt.nameZh, opt.nameEn)}
                                </button>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        onClick={() => setViewportMode(v => (v === "responsive" ? "mobile960" : "responsive"))}
                        className="inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px]"
                        style={{
                            borderColor     : "var(--tw-border-subtle)",
                            backgroundColor : "var(--tw-bg-elevated)",
                            color           : "var(--tw-text-secondary)",
                        }}
                        title={t("切换桌面全屏 / 960×540 移动横屏预览", "Toggle Desktop / 960x540 Mobile Landscape")}
                    >
                        {viewportMode === "responsive" ? <Monitor className="h-3.5 w-3.5" /> : <Smartphone className="h-3.5 w-3.5" />}
                        <span>{viewportMode === "responsive" ? t("全屏", "Full") : "960×540"}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setLang(lang === "zh" ? "en" : "zh")}
                        className="inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px]"
                        style={{
                            borderColor     : "var(--tw-border-subtle)",
                            backgroundColor : "var(--tw-bg-elevated)",
                            color           : "var(--tw-text-secondary)",
                        }}
                    >
                        <Globe className="h-3.5 w-3.5" />
                        <span>{lang === "zh" ? "中" : "EN"}</span>
                    </button>

                    <a
                        href="/"
                        className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] no-underline hover:brightness-110"
                        style={{
                            borderColor     : "var(--tw-border-subtle)",
                            backgroundColor : "var(--tw-bg-elevated)",
                            color           : "var(--tw-text-secondary)",
                        }}
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>{t("原版客户端", "Live Client")}</span>
                    </a>
                </div>
            </div>

            {/* Stage Area */}
            <div className="relative flex flex-1 items-center justify-center overflow-auto">
                {viewportMode === "responsive" ? (
                    <div className="relative h-full w-full overflow-hidden">
                        {activeSceneElement}
                    </div>
                ) : (
                    <div
                        className="relative h-[540px] w-[960px] max-w-full shrink-0 overflow-hidden rounded-xl border-2 shadow-2xl"
                        style={{ borderColor : "var(--tw-border-strong)" }}
                    >
                        {activeSceneElement}
                    </div>
                )}
            </div>

            <TwToastStack toasts={toasts} onDismiss={handleDismissToast} />
            <TwConfirmModal
                isOpen={confirmReq != null}
                title={confirmReq?.title ?? ""}
                content={confirmReq?.content ?? ""}
                confirmText={confirmReq?.confirmText}
                cancelText={confirmReq?.cancelText}
                dangerConfirm={confirmReq?.dangerConfirm}
                showCloseButton
                onConfirm={() => {
                    const cb = confirmReq?.onConfirm;
                    setConfirmReq(null);
                    cb?.();
                }}
                onCancel={() => setConfirmReq(null)}
            />
        </div>
    );
}
