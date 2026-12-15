import { useState, type ReactNode } from "react";
import { AlertOctagon, Bell, BookOpen, Check, Info, Loader2, Palette, Radio, ShieldAlert, Sparkles, UserX } from "lucide-react";
import { SpriteImage } from "../components/SpriteImage.tsx";
import { TwBadge, TwButton, TwInput, TwModalFrame, TwPanel } from "../components/primitives.tsx";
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

type DemoModalType = "alert" | "help" | "error" | "block" | "deletePlayer" | null;

export function DesignSystemScene({ onToast, onConfirm }: SceneProps): ReactNode {
    const { themeId, setThemeId, t } = useTheme();
    const [sampleText, setSampleText]           = useState("TinyWars Chamfered UI");
    const [demoModal, setDemoModal]             = useState<DemoModalType>(null);
    const [forbidReenter, setForbidReenter]     = useState(false);
    const [showBroadcast, setShowBroadcast]     = useState(false);

    return (
        <div
            className="relative h-full w-full overflow-y-auto tw-scrollbar tw-touch-scroll p-4 sm:p-6"
            style={{ backgroundColor : "var(--tw-bg-canvas)" }}
        >
            {/* Optional Broadcast Ticker Preview */}
            {showBroadcast && (
                <div className="mx-auto mb-4 max-w-6xl">
                    <div className="tw-chamfer-shell">
                        <div className="tw-chamfer-control" style={{ background : "var(--tw-metallic-border)" }}>
                            <div
                                className="tw-chamfer-control-inner flex h-8 items-center gap-2.5 overflow-hidden px-3 text-xs"
                                style={{ background : "var(--tw-bg-surface)" }}
                            >
                                <Radio className="h-3.5 w-3.5 shrink-0" style={{ color : "var(--tw-accent-primary)" }} />
                                <div className="relative flex-1 overflow-hidden whitespace-nowrap">
                                    <div className="tw-animate-marquee inline-block min-w-full font-medium">
                                        {t(
                                            "BroadcastPanel 跑马灯实测：Phase 1 全局弹窗与通知系统已完成切角金属边框升级！",
                                            "BroadcastPanel Marquee Preview: Phase 1 global panels & toasts upgraded with chamfered metallic hairlines!",
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="mx-auto max-w-6xl space-y-5">
                {/* Theme Selector Cards */}
                <TwPanel
                    title={t("1. 多主题切换体系（玩家可在设置中随时切换）", "1. Multi-Theme System (Switchable in Settings)")}
                    subtitle={t("直切角 + 金属细线 + 现代卡片感 · 统一 Design Tokens 驱动", "45° Chamfered Cut-Corners + Metallic Hairline + Modern Cards")}
                    headerRight={<Palette className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
                    bodyClassName="p-5 grid gap-3.5 md:grid-cols-3"
                >
                    {THEME_OPTIONS.map(opt => {
                        const selected = opt.id === themeId;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => setThemeId(opt.id)}
                                className="tw-elevated-surface flex cursor-pointer flex-col justify-between gap-3 p-4 text-left transition hover:brightness-110"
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
                                            className="tw-chamfer-badge h-4 w-8 border border-white/25"
                                            style={{ backgroundColor : hex }}
                                        />
                                    ))}
                                </div>
                            </button>
                        );
                    })}
                </TwPanel>

                {/* Phase 1 Global Panels Interactive Test */}
                <TwPanel
                    title={t("2. Phase 1 全局弹窗与通知组件实测", "2. Phase 1 Global Dialogs & Notifications Showcase")}
                    subtitle={t("对应真实客户端已接入 ReactBridge 的 8 个全局基础设施组件", "8 global infrastructure components already bridged in live client")}
                    bodyClassName="p-5 space-y-4"
                >
                    <div className="flex flex-wrap gap-2.5">
                        <TwButton
                            variant="primary"
                            icon={<Info className="h-3.5 w-3.5" />}
                            onClick={() => setDemoModal("alert")}
                        >
                            CommonAlertPanel
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            icon={<ShieldAlert className="h-3.5 w-3.5" />}
                            onClick={() => onConfirm({
                                title         : t("CommonConfirmPanel（危险确认）", "CommonConfirmPanel (Danger)"),
                                content       : t("真实客户端中支持 J 确认 / K 取消 / ESC 关闭及防连点音效。", "Supports J=Confirm, K=Cancel, Escape close, and native SFX in live client."),
                                confirmText   : t("确认执行", "Confirm"),
                                cancelText    : t("取消", "Cancel"),
                                dangerConfirm : true,
                                onConfirm     : () => onToast(t("已确认危险操作", "Confirmed"), "warning"),
                            })}
                        >
                            CommonConfirmPanel
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            icon={<BookOpen className="h-3.5 w-3.5" />}
                            onClick={() => setDemoModal("help")}
                        >
                            CommonHelpPanel
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            icon={<UserX className="h-3.5 w-3.5" />}
                            onClick={() => {
                                setForbidReenter(false);
                                setDemoModal("deletePlayer");
                            }}
                        >
                            CommonDeletePlayerPanel
                        </TwButton>
                        <TwButton
                            variant="danger"
                            icon={<AlertOctagon className="h-3.5 w-3.5" />}
                            onClick={() => setDemoModal("error")}
                        >
                            CommonErrorPanel
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            icon={<Loader2 className="h-3.5 w-3.5" />}
                            onClick={() => {
                                setDemoModal("block");
                                window.setTimeout(() => setDemoModal(prev => (prev === "block" ? null : prev)), 2000);
                            }}
                        >
                            {t("CommonBlockPanel (2秒)", "CommonBlockPanel (2s)")}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            icon={<Bell className="h-3.5 w-3.5" />}
                            onClick={() => onToast(t("FloatText 切角金属提示已接入 ReactFloatTextHost", "FloatText routed to ReactFloatTextHost"), "success")}
                        >
                            FloatText
                        </TwButton>
                        <TwButton
                            variant={showBroadcast ? "primary" : "secondary"}
                            icon={<Radio className="h-3.5 w-3.5" />}
                            onClick={() => setShowBroadcast(v => !v)}
                        >
                            BroadcastPanel
                        </TwButton>
                    </div>
                </TwPanel>

                {/* Controls & Real Assets */}
                <div className="grid gap-4 lg:grid-cols-2">
                    <TwPanel
                        title={t("3. 切角按钮与输入框规范", "3. Chamfered Controls & Input Spec")}
                        bodyClassName="p-5 space-y-4"
                    >
                        <div className="flex flex-wrap gap-2.5">
                            <TwButton variant="primary" onClick={() => onToast(t("主操作按钮触发", "Primary CTA triggered"), "success")}>
                                Primary CTA
                            </TwButton>
                            <TwButton variant="secondary" badgeDot onClick={() => onToast(t("次级按钮 + 通知红点", "Secondary + Red Dot"), "info")}>
                                Secondary + Dot
                            </TwButton>
                            <TwButton variant="danger">Danger</TwButton>
                            <TwButton variant="ghost">Ghost</TwButton>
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
                            label={t("切角金属细线输入框（自动屏蔽游戏热键）", "Chamfered Metallic Input (Hotkey-safe)")}
                            value={sampleText}
                            onChange={e => setSampleText(e.target.value)}
                        />
                    </TwPanel>

                    <TwPanel
                        title={t("4. 现有游戏图集资源直接复用验证", "4. Real Spritesheet Reuse Proof")}
                        subtitle={t("直接裁剪解析 src/assets/.../*.webp + *.json", "Direct CSS sprite slicing from existing .webp + .json atlases")}
                        headerRight={<Sparkles className="h-4 w-4" style={{ color : "var(--tw-accent-secondary)" }} />}
                        bodyClassName="p-5 space-y-4"
                    >
                        <div>
                            <div className="mb-2 text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                                coHead.webp (coHead0001 ~ coHead0008)
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {CO_HEAD_SAMPLES.map(frameKey => (
                                    <div
                                        key={frameKey}
                                        className="tw-elevated-surface overflow-hidden p-0.5"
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
                                        className="tw-elevated-surface overflow-hidden p-0.5"
                                    >
                                        <SpriteImage atlas="userAvatar" frameKey={frameKey} size={44} alt={frameKey} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </TwPanel>
                </div>
            </div>

            {/* Phase 1 Demo Modals */}
            <TwModalFrame
                isOpen={demoModal === "alert"}
                title={t("提示信息 (CommonAlertPanel)", "Notice (CommonAlertPanel)")}
                accentTone="accent"
                icon={<Info className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
                footer={(
                    <TwButton variant="primary" onClick={() => setDemoModal(null)}>
                        {t("确定", "Confirm")}
                    </TwButton>
                )}
            >
                {t("服务器连接状态提示或操作反馈将统一使用该现代切角卡片呈现。", "Server notices and status alerts now use this chamfered metallic card.")}
            </TwModalFrame>

            <TwModalFrame
                isOpen={demoModal === "help"}
                title={t("帮助说明 (CommonHelpPanel)", "Help (CommonHelpPanel)")}
                accentTone="info"
                showCloseButton
                closeOnBackdrop
                onClose={() => setDemoModal(null)}
                icon={<BookOpen className="h-4 w-4" style={{ color : "var(--tw-accent-secondary)" }} />}
                footer={(
                    <TwButton variant="secondary" onClick={() => setDemoModal(null)}>
                        {t("关闭", "Close")}
                    </TwButton>
                )}
            >
                {t("支持长文本自然滚动、点击遮罩或按 ESC 快速关闭，并在移动端自动适配间距。", "Supports smooth native scrolling, backdrop/ESC dismissal, and responsive spacing.")}
            </TwModalFrame>

            <TwModalFrame
                isOpen={demoModal === "block"}
                title={t("正在同步战局数据 (CommonBlockPanel)", "Syncing War Data (CommonBlockPanel)")}
                accentTone="info"
                maxWidthClass="max-w-md"
                icon={<Loader2 className="h-4 w-4 animate-spin" style={{ color : "var(--tw-accent-secondary)" }} />}
            >
                {t("阻塞式等待弹窗不可手动关闭（2 秒后自动结束演示）。", "Non-dismissable blocking modal (auto-closes in 2s for demo).")}
            </TwModalFrame>

            <TwModalFrame
                isOpen={demoModal === "error"}
                title={t("客户端异常报告 (CommonErrorPanel)", "Runtime Error (CommonErrorPanel)")}
                accentTone="danger"
                maxWidthClass="max-w-2xl"
                showCloseButton
                closeOnBackdrop
                onClose={() => setDemoModal(null)}
                icon={<AlertOctagon className="h-4 w-4" style={{ color : "var(--tw-danger)" }} />}
                footer={(
                    <TwButton variant="danger" onClick={() => setDemoModal(null)}>
                        {t("关闭", "Close")}
                    </TwButton>
                )}
            >
                <div
                    className="select-text rounded border p-3 font-mono text-xs whitespace-pre-wrap"
                    style={{
                        backgroundColor : "var(--tw-bg-input)",
                        borderColor     : "var(--tw-border-subtle)",
                        color           : "var(--tw-text-primary)",
                    }}
                >
                    {"ErrorCode: DEMO_0001\nSample stack trace for visual preview.\n\n支持一键复制错误堆栈以便排查问题。"}
                </div>
            </TwModalFrame>

            <TwModalFrame
                isOpen={demoModal === "deletePlayer"}
                title={t("确认移除玩家 (CommonDeletePlayerPanel)", "Remove Player (CommonDeletePlayerPanel)")}
                accentTone="danger"
                showCloseButton
                onClose={() => setDemoModal(null)}
                icon={<UserX className="h-4 w-4" style={{ color : "var(--tw-danger)" }} />}
                footer={(
                    <>
                        <TwButton variant="secondary" onClick={() => setDemoModal(null)}>
                            {t("取消", "Cancel")}
                        </TwButton>
                        <TwButton
                            variant="danger"
                            onClick={() => {
                                setDemoModal(null);
                                onToast(
                                    t(`已确认移除玩家（禁止重新加入: ${forbidReenter ? "是" : "否"}）`, `Removed player (forbid re-entrance: ${forbidReenter})`),
                                    "warning",
                                );
                            }}
                        >
                            {t("确认移除", "Confirm")}
                        </TwButton>
                    </>
                )}
            >
                <div className="space-y-4">
                    <p>{t("确定要将该玩家移出当前房间吗？", "Are you sure you want to remove this player from the room?")}</p>
                    <label
                        className="tw-elevated-surface flex cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium select-none"
                        style={{ color : "var(--tw-text-primary)" }}
                    >
                        <input
                            type="checkbox"
                            checked={forbidReenter}
                            onChange={e => setForbidReenter(e.target.checked)}
                            className="h-4 w-4 accent-red-500"
                        />
                        <span>{t("禁止该玩家重新加入本房间", "Forbid this player from re-entering")}</span>
                    </label>
                </div>
            </TwModalFrame>
        </div>
    );
}
