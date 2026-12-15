import { useState, type ReactNode } from "react";
import { Bell, Check, Palette, ShieldAlert, Sparkles } from "lucide-react";
import { SpriteImage } from "../components/SpriteImage.tsx";
import { TwBadge, TwButton, TwInput, TwPanel } from "../components/primitives.tsx";
import { THEME_OPTIONS, useTheme } from "../theme/ThemeContext.tsx";
import type { SceneProps } from "./types.tsx";

const CO_HEAD_SAMPLES = [
    "coHead0001",
    "coHead0002",
    "coHead0003",
    "coHead0004",
    "coHead0005",
    "coHead0006",
    "coHead0007",
    "coHead0008",
];

const USER_AVATAR_SAMPLES = [
    "userAvatar0001",
    "userAvatar0002",
    "userAvatar0003",
    "userAvatar0004",
    "userAvatar0005",
    "userAvatar0006",
    "userAvatar0007",
    "userAvatar0008",
];

export function DesignSystemScene({ onToast, onConfirm }: SceneProps): ReactNode {
    const { themeId, setThemeId, t } = useTheme();
    const [sampleText, setSampleText] = useState("TinyWars Tactical UI");

    return (
        <div
            className="h-full w-full overflow-y-auto tw-scrollbar tw-touch-scroll p-4 sm:p-6"
            style={{ backgroundColor : "var(--tw-bg-canvas)" }}
        >
            <div className="mx-auto max-w-6xl space-y-5">
                {/* Theme Selector Cards */}
                <TwPanel
                    title={t("1. 视觉风格候选方案（可实时切换对比）", "1. Visual Theme Candidates (Switch Live)")}
                    subtitle={t("通过 CSS Design Tokens 实现一套组件多主题皮肤", "Powered by semantic CSS tokens + Tailwind CSS")}
                    headerRight={<Palette className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
                    bodyClassName="p-4 grid gap-3 md:grid-cols-3"
                >
                    {THEME_OPTIONS.map(opt => {
                        const selected = opt.id === themeId;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => setThemeId(opt.id)}
                                className="tw-elevated-surface flex cursor-pointer flex-col justify-between gap-3 p-3.5 text-left transition hover:brightness-110"
                                style={{
                                    borderColor : selected ? "var(--tw-accent-primary)" : "var(--tw-border-subtle)",
                                    boxShadow   : selected ? "0 0 0 1px var(--tw-accent-primary)" : undefined,
                                }}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                        {t(opt.nameZh, opt.nameEn)}
                                    </span>
                                    {selected && (
                                        <TwBadge tone="accent">
                                            <Check className="h-3 w-3" />
                                            {t("当前", "Active")}
                                        </TwBadge>
                                    )}
                                </div>
                                <p className="text-xs leading-relaxed" style={{ color : "var(--tw-text-secondary)" }}>
                                    {t(opt.descZh, opt.descEn)}
                                </p>
                                <div className="flex items-center gap-2 pt-1">
                                    {opt.swatches.map(hex => (
                                        <span
                                            key={hex}
                                            className="h-4 w-8 rounded border border-white/20"
                                            style={{ backgroundColor : hex }}
                                        />
                                    ))}
                                </div>
                            </button>
                        );
                    })}
                </TwPanel>

                {/* Controls & Modal Proof */}
                <div className="grid gap-4 lg:grid-cols-2">
                    <TwPanel
                        title={t("2. 按钮矩阵与状态反馈", "2. Button Matrix & Interactive Feedback")}
                        bodyClassName="p-4 space-y-4"
                    >
                        <div className="flex flex-wrap gap-2">
                            <TwButton variant="primary" onClick={() => onToast(t("主要操作按钮触发", "Primary button triggered"), "success")}>
                                Primary CTA
                            </TwButton>
                            <TwButton variant="secondary" badgeDot onClick={() => onToast(t("带有红点提醒的次级按钮", "Secondary button with red dot"), "info")}>
                                Secondary + Dot
                            </TwButton>
                            <TwButton
                                variant="danger"
                                icon={<ShieldAlert className="h-4 w-4" />}
                                onClick={() => onConfirm({
                                    title         : t("危险操作确认", "Danger Action"),
                                    content       : t("此演示弹窗直接对应 TinyWars 的 CommonConfirmPanel（含确认/取消/ESC 快捷键）。", "Mirrors TinyWars CommonConfirmPanel with danger styling & Escape support."),
                                    confirmText   : t("确认执行", "Confirm"),
                                    cancelText    : t("取消", "Cancel"),
                                    dangerConfirm : true,
                                    onConfirm     : () => onToast(t("已确认危险操作", "Danger action confirmed"), "warning"),
                                })}
                            >
                                {t("危险确认弹窗", "Danger Modal")}
                            </TwButton>
                            <TwButton variant="ghost" icon={<Bell className="h-4 w-4" />} onClick={() => onToast(t("轻量提示 FloatText 替代方案", "Toast replacing FloatText"), "info")}>
                                Ghost + Toast
                            </TwButton>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <TwBadge tone="neutral">Neutral</TwBadge>
                            <TwBadge tone="accent">Accent</TwBadge>
                            <TwBadge tone="info">Info</TwBadge>
                            <TwBadge tone="success">Success</TwBadge>
                            <TwBadge tone="danger">Danger</TwBadge>
                            <TwBadge tone="accent">12,500G · tabular-nums</TwBadge>
                        </div>

                        <TwInput
                            label={t("原生 DOM 输入框（自动屏蔽游戏全局快捷键）", "Native DOM Input (Protected from game hotkeys)")}
                            value={sampleText}
                            onChange={e => setSampleText(e.target.value)}
                        />
                    </TwPanel>

                    {/* Real Asset Verification */}
                    <TwPanel
                        title={t("3. 现有游戏图集资源直接复用验证", "3. Real Spritesheet Reuse Proof")}
                        subtitle={t("直接裁剪解析 src/assets/.../*.webp + *.json，无需重新导出美术资源", "Direct CSS sprite slicing from existing .webp + .json atlases")}
                        headerRight={<Sparkles className="h-4 w-4" style={{ color : "var(--tw-accent-secondary)" }} />}
                        bodyClassName="p-4 space-y-4"
                    >
                        <div>
                            <div className="mb-2 text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                                coHead.webp (coHead0001 ~ coHead0008)
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {CO_HEAD_SAMPLES.map(frameKey => (
                                    <div
                                        key={frameKey}
                                        className="overflow-hidden rounded border p-0.5"
                                        style={{
                                            borderColor     : "var(--tw-border-strong)",
                                            backgroundColor : "var(--tw-bg-elevated)",
                                        }}
                                    >
                                        <SpriteImage atlas="coHead" frameKey={frameKey} size={44} alt={frameKey} />
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div>
                            <div className="mb-2 text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                                userAvatar.webp (userAvatar0001 ~ userAvatar0008)
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {USER_AVATAR_SAMPLES.map(frameKey => (
                                    <div
                                        key={frameKey}
                                        className="overflow-hidden rounded border p-0.5"
                                        style={{
                                            borderColor     : "var(--tw-border-strong)",
                                            backgroundColor : "var(--tw-bg-elevated)",
                                        }}
                                    >
                                        <SpriteImage atlas="userAvatar" frameKey={frameKey} size={44} alt={frameKey} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </TwPanel>
                </div>
            </div>
        </div>
    );
}
