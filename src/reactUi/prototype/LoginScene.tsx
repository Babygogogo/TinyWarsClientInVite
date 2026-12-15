import { useState, type FormEvent, type ReactNode } from "react";
import { BookOpen, Globe, KeyRound, LogIn, ShieldCheck, User, UserPlus, Volume2, VolumeX } from "lucide-react";
import bg001 from "../../assets/resource/assets/texture/background/bg_001.png";
import { SpriteImage } from "../components/SpriteImage.tsx";
import { TwBadge, TwButton, TwInput, TwPanel } from "../components/primitives.tsx";
import { useTheme } from "../theme/ThemeContext.tsx";
import type { SceneProps } from "./types.tsx";

export function LoginScene({ onToast, onConfirm, onGoScene }: SceneProps): ReactNode {
    const { lang, setLang, t, themeId } = useTheme();
    const [account, setAccount]         = useState("Commander_R");
    const [password, setPassword]       = useState("••••••••");
    const [rememberPwd, setRememberPwd] = useState(true);
    const [soundOn, setSoundOn]         = useState(true);

    const isLight = themeId === "warroom-light";

    const handleLogin = (e: FormEvent): void => {
        e.preventDefault();
        if (account.trim().length < 2) {
            onToast(t("请输入有效的指挥官账号", "Please enter a valid commander account"), "warning");
            return;
        }
        onToast(t(`欢迎归队，${account.trim()}！正在进入指挥大厅…`, `Welcome back, ${account.trim()}! Entering Lobby…`), "success");
        onGoScene("lobby");
    };

    return (
        <div
            className="relative flex h-full w-full flex-col justify-between overflow-y-auto tw-scrollbar tw-touch-scroll"
            style={{ backgroundColor : "var(--tw-bg-canvas)" }}
        >
            {/* Atmospheric Background using real game texture */}
            <div
                className="pointer-events-none absolute inset-0 bg-cover bg-center transition-opacity duration-300"
                style={{
                    backgroundImage : `url(${bg001})`,
                    opacity         : isLight ? 0.14 : 0.34,
                }}
            />
            <div
                className="pointer-events-none absolute inset-0 tw-tactical-grid"
                style={{
                    background : isLight
                        ? "linear-gradient(135deg, rgba(238,242,247,0.92) 0%, rgba(226,234,246,0.78) 55%, rgba(238,242,247,0.95) 100%)"
                        : "radial-gradient(circle at 22% 50%, rgba(11,16,25,0.45) 0%, rgba(7,11,18,0.9) 75%)",
                }}
            />

            {/* Top utility bar */}
            <header className="relative z-10 flex items-center justify-between px-4 py-3 sm:px-6">
                <div className="flex items-center gap-2">
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<BookOpen className="h-3.5 w-3.5" />}
                        onClick={() => onToast(t("已打开新兵战术教程预览", "Opened Commander Tutorial preview"), "info")}
                    >
                        {t("新手教程", "Tutorial")}
                    </TwButton>
                    <TwBadge tone="accent">Legacy v2026</TwBadge>
                </div>

                <div className="flex items-center gap-2">
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Globe className="h-3.5 w-3.5" />}
                        onClick={() => setLang(lang === "zh" ? "en" : "zh")}
                    >
                        {lang === "zh" ? "中文 / EN" : "EN / 中文"}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                        onClick={() => {
                            setSoundOn(v => !v);
                            onToast(soundOn ? t("音效已静音", "Audio muted") : t("音效已开启", "Audio enabled"), "info");
                        }}
                    >
                        {soundOn ? t("音效开", "SFX On") : t("静音", "Muted")}
                    </TwButton>
                </div>
            </header>

            {/* Center Content: Hero CO Portrait + Login Card */}
            <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-2 sm:px-6">
                <div className="grid w-full items-center gap-6 md:grid-cols-[1.05fr_420px]">
                    {/* Left Brand & CO Bust Showcase (hidden on narrow mobile height if cramped, shown md+) */}
                    <div className="hidden flex-col justify-center md:flex">
                        <div className="relative flex items-end gap-4">
                            <div
                                className="relative overflow-hidden rounded-lg border p-2"
                                style={{
                                    borderColor     : "var(--tw-border-subtle)",
                                    backgroundColor : "var(--tw-bg-surface)",
                                    boxShadow       : "var(--tw-panel-shadow)",
                                }}
                            >
                                <SpriteImage
                                    atlas="coBust0001"
                                    frameKey="coBust0001"
                                    width={175}
                                    height={262}
                                    alt="CO Bust"
                                />
                                <div
                                    className="mt-1 flex items-center justify-between border-t pt-1.5 text-[11px]"
                                    style={{ borderColor : "var(--tw-border-subtle)", color : "var(--tw-text-muted)" }}
                                >
                                    <span>CO #0001</span>
                                    <span style={{ color : "var(--tw-accent-primary)" }}>RUBINELLE</span>
                                </div>
                            </div>

                            <div className="space-y-3 pb-2">
                                <TwBadge tone="info">ADVANCE WARS · WEB</TwBadge>
                                <h1
                                    className="text-3xl font-extrabold tracking-tight lg:text-4xl"
                                    style={{ color : "var(--tw-text-primary)" }}
                                >
                                    TINY WARS
                                </h1>
                                <p
                                    className="max-w-xs text-sm leading-relaxed"
                                    style={{ color : "var(--tw-text-secondary)" }}
                                >
                                    {t(
                                        "回合制战棋网页版 · 支持异步多人排位、战役关卡、Roguelike 与实时观战回放。",
                                        "Web turn-based tactical strategy · Async multiplayer, ranked ladder, campaigns & replays.",
                                    )}
                                </p>
                                <div className="flex flex-wrap gap-2 pt-1">
                                    <TwBadge tone="success">WebGL Ready</TwBadge>
                                    <TwBadge tone="neutral">{t("React + Tailwind 新UI原型", "React + Tailwind UI Prototype")}</TwBadge>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Right Login Card */}
                    <TwPanel
                        title={t("指挥官登录", "Commander Sign In")}
                        subtitle={t("连接 TinyWars 战区服务器", "Connect to TinyWars Command Server")}
                        headerRight={<TwBadge tone="accent">{t("在线", "Online")}</TwBadge>}
                        bodyClassName="p-5"
                    >
                        <form onSubmit={handleLogin} className="space-y-4">
                            <TwInput
                                label={t("账号 / 邮箱", "Account")}
                                icon={<User className="h-4 w-4" />}
                                value={account}
                                onChange={e => setAccount(e.target.value)}
                                placeholder={t("输入账号", "Enter account")}
                            />

                            <TwInput
                                label={t("密码", "Password")}
                                icon={<KeyRound className="h-4 w-4" />}
                                isPassword
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                placeholder={t("输入密码", "Enter password")}
                            />

                            <div className="flex items-center justify-between text-xs">
                                <label
                                    className="flex cursor-pointer items-center gap-2 select-none"
                                    style={{ color : "var(--tw-text-secondary)" }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={rememberPwd}
                                        onChange={e => setRememberPwd(e.target.checked)}
                                        className="h-3.5 w-3.5 accent-amber-400"
                                    />
                                    <span>{t("记住密码", "Remember password")}</span>
                                </label>

                                <button
                                    type="button"
                                    onClick={() => onConfirm({
                                        title       : t("找回密码", "Reset Password"),
                                        content     : t("真实客户端中此处将打开邮箱验证重置密码面板（UserSetPasswordWithEmailPanel）。", "In the live client this opens the email password recovery panel."),
                                        confirmText : t("知道了", "Got it"),
                                        cancelText  : t("关闭", "Close"),
                                        onConfirm   : () => onToast(t("已触发找回密码流程", "Password recovery triggered"), "info"),
                                    })}
                                    className="cursor-pointer font-medium hover:underline"
                                    style={{ color : "var(--tw-accent-secondary)" }}
                                >
                                    {t("忘记密码？", "Forgot password?")}
                                </button>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5 pt-1">
                                <TwButton
                                    variant="secondary"
                                    icon={<ShieldCheck className="h-4 w-4" />}
                                    onClick={() => {
                                        onToast(t("以游客身份快速登录演示大厅", "Signed in as Guest"), "info");
                                        onGoScene("lobby");
                                    }}
                                >
                                    {t("游客体验", "Guest")}
                                </TwButton>
                                <TwButton
                                    variant="secondary"
                                    icon={<UserPlus className="h-4 w-4" />}
                                    onClick={() => onToast(t("注册新指挥官账号弹窗（演示）", "Open Register Modal (Demo)"), "info")}
                                >
                                    {t("注册*", "Register*")}
                                </TwButton>
                            </div>

                            <TwButton
                                type="submit"
                                variant="primary"
                                size="lg"
                                className="w-full"
                                icon={<LogIn className="h-4 w-4" />}
                            >
                                {t("登录并进入大厅", "Sign In to Lobby")}
                            </TwButton>
                        </form>
                    </TwPanel>
                </div>
            </main>

            {/* Footer */}
            <footer
                className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-[11px] sm:px-6"
                style={{
                    borderColor     : "var(--tw-border-subtle)",
                    color           : "var(--tw-text-muted)",
                    backgroundColor : "var(--tw-bg-surface)",
                }}
            >
                <span>Advance Wars: Days of Ruin Web Fan Project · TinyWars</span>
                <span>{t("注：本界面使用原生 HTML Input，移动端与中文输入法可直接输入", "Native DOM inputs: direct IME & mobile keyboard support")}</span>
            </footer>
        </div>
    );
}
