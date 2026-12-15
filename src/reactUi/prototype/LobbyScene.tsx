import { useState, type ReactNode } from "react";
import {
    Award,
    BarChart3,
    ChevronRight,
    Compass,
    ExternalLink,
    Gamepad2,
    Hammer,
    Mail,
    MessageSquare,
    Play,
    Settings,
    Swords,
    Trophy,
    User,
    X,
} from "lucide-react";
import bg002 from "../../assets/resource/assets/texture/background/bg_002.png";
import { SpriteImage } from "../components/SpriteImage.tsx";
import { TwBadge, TwButton, TwPanel } from "../components/primitives.tsx";
import { useTheme } from "../theme/ThemeContext.tsx";
import type { SceneProps } from "./types.tsx";

interface StartMenuItem {
    id          : string;
    labelZh     : string;
    labelEn     : string;
    hasRedDot?  : boolean;
    children?   : StartMenuItem[];
    action?     : "battle" | "toast";
}

const START_MENU_TREE: readonly StartMenuItem[] = [
    {
        id        : "sp",
        labelZh   : "单人模式",
        labelEn   : "Single Player",
        children  : [
            { id : "sp-camp",     labelZh : "战役关卡 Campaign",    labelEn : "Campaign",       action : "battle" },
            { id : "sp-warroom",  labelZh : "战室挑战 War Room",    labelEn : "War Room",       action : "battle" },
            { id : "sp-sandbox",  labelZh : "自由沙盘 Sandbox",     labelEn : "Sandbox",        action : "battle" },
            { id : "sp-continue", labelZh : "继续存档 Continue",    labelEn : "Continue Save",  action : "battle" },
        ],
    },
    {
        id        : "mp",
        labelZh   : "多人对战",
        labelEn   : "Multi Player",
        hasRedDot : true,
        children  : [
            {
                id       : "mp-rank",
                labelZh  : "排位赛",
                labelEn  : "Ranked Mode",
                children : [
                    { id : "mp-rank-count", labelZh : "并发对局上限", labelEn : "Max Concurrent", action : "toast" },
                    { id : "mp-rank-timer", labelZh : "回合时限设置", labelEn : "Turn Timer",     action : "toast" },
                    { id : "mp-rank-ban",   labelZh : "禁用地图设置", labelEn : "Ban Maps",       action : "toast" },
                    { id : "mp-rank-pool",  labelZh : "预览排位图池", labelEn : "Preview Pool",   action : "toast" },
                ],
            },
            {
                id       : "mp-match",
                labelZh  : "休闲匹配",
                labelEn  : "Match Mode",
                children : [
                    { id : "mp-match-join", labelZh : "匹配池设置",   labelEn : "Match Settings", action : "toast" },
                    { id : "mp-match-pool", labelZh : "预览图池",     labelEn : "Preview Maps",   action : "toast" },
                ],
            },
            { id : "mp-create",  labelZh : "创建房间",  labelEn : "Create Room",  action : "toast" },
            { id : "mp-join",    labelZh : "加入房间",  labelEn : "Join Room",    action : "toast" },
            { id : "mp-mygames", labelZh : "我的对局",  labelEn : "My Games",     hasRedDot : true, action : "battle" },
            { id : "mp-replay",  labelZh : "录像回放",  labelEn : "Replays",      action : "battle" },
        ],
    },
    { id : "me",       labelZh : "地图编辑器", labelEn : "Map Editor",    action : "toast" },
    { id : "chat",     labelZh : "世界聊天",   labelEn : "Chat",          hasRedDot : true, action : "toast" },
    { id : "profile",  labelZh : "个人名片",   labelEn : "My Profile",    action : "toast" },
    { id : "chart",    labelZh : "兵种图鉴",   labelEn : "Game Chart",    action : "toast" },
    { id : "settings", labelZh : "系统设置",   labelEn : "Settings",      action : "toast" },
];

export function LobbyScene({ onToast, onConfirm, onGoScene }: SceneProps): ReactNode {
    const { t, themeId } = useTheme();
    const [startOpen, setStartOpen]     = useState(false);
    const [col1Id, setCol1Id]           = useState<string | null>("mp");
    const [col2Id, setCol2Id]           = useState<string | null>("mp-rank");
    const [gameVersion, setGameVersion] = useState<"Legacy" | "Test">("Legacy");

    const isLight   = themeId === "warroom-light";
    const col0Item  = START_MENU_TREE.find(i => i.id === col1Id);
    const col1Items = col0Item?.children ?? [];
    const col1Item  = col1Items.find(i => i.id === col2Id);
    const col2Items = col1Item?.children ?? [];

    const handleLeafClick = (item: StartMenuItem): void => {
        setStartOpen(false);
        if (item.action === "battle") {
            onToast(t(`进入「${item.labelZh}」战局示例`, `Entering "${item.labelEn}" battle HUD`), "success");
            onGoScene("battle");
        } else {
            onToast(t(`已点击：${item.labelZh}`, `Opened: ${item.labelEn}`), "info");
        }
    };

    return (
        <div
            className="relative flex h-full w-full flex-col justify-between overflow-hidden"
            style={{ backgroundColor : "var(--tw-bg-canvas)" }}
        >
            {/* Lobby Background */}
            <div
                className="pointer-events-none absolute inset-0 bg-cover bg-center"
                style={{
                    backgroundImage : `url(${bg002})`,
                    opacity         : isLight ? 0.12 : 0.28,
                }}
            />
            <div
                className="pointer-events-none absolute inset-0 tw-tactical-grid"
                style={{
                    background : isLight
                        ? "linear-gradient(180deg, rgba(238,242,247,0.86) 0%, rgba(238,242,247,0.75) 55%, rgba(238,242,247,0.92) 100%)"
                        : "linear-gradient(180deg, rgba(8,13,22,0.82) 0%, rgba(11,16,25,0.68) 55%, rgba(7,11,18,0.94) 100%)",
                }}
            />

            {/* Top Header: LobbyTopPanel + Broadcast + LobbyTopRightPanel */}
            <header className="relative z-10 flex items-center justify-between gap-3 px-4 pt-3 pb-2 sm:px-6">
                {/* Commander Card */}
                <button
                    type="button"
                    onClick={() => onToast(t("打开指挥官资料卡 (UserPanel)", "Open Commander Profile (UserPanel)"), "info")}
                    className="tw-panel-surface flex cursor-pointer items-center gap-3 px-3 py-1.5 text-left transition hover:brightness-110"
                >
                    <div
                        className="relative overflow-hidden rounded border"
                        style={{ borderColor : "var(--tw-border-accent)", backgroundColor : "var(--tw-bg-elevated)" }}
                    >
                        <SpriteImage atlas="userAvatar" frameKey="userAvatar0001" size={40} alt="Commander Avatar" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                Commander_R
                            </span>
                            <Award className="h-3.5 w-3.5 shrink-0" style={{ color : "var(--tw-accent-primary)" }} />
                        </div>
                        <div className="flex items-center gap-2 text-[11px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                            <span>ID: 100042</span>
                            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor : "var(--tw-success)" }} />
                            <span>{t("战区在线", "Online")}</span>
                        </div>
                    </div>
                </button>

                {/* Center Broadcast Ticker */}
                <div
                    className="tw-elevated-surface hidden max-w-md flex-1 items-center gap-2 px-3 py-1.5 text-xs lg:flex"
                    style={{ color : "var(--tw-text-secondary)" }}
                >
                    <TwBadge tone="accent">{t("战区公告", "NOTICE")}</TwBadge>
                    <span className="truncate">
                        {t(
                            "S12 排位赛季正在进行中 · 新 CO 技能平衡补丁已实装",
                            "Season 12 Ranked Ladder is live · New CO skill balance update deployed",
                        )}
                    </span>
                </div>

                {/* Top Right Actions */}
                <div className="flex items-center gap-2">
                    <TwButton
                        size="sm"
                        variant="secondary"
                        badgeDot
                        icon={<Mail className="h-4 w-4" />}
                        onClick={() => onToast(t("你有 2 封未读战报邮件", "You have 2 unread mail items"), "info")}
                    >
                        <span className="hidden sm:inline">{t("邮件", "Mail")}</span>
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Settings className="h-4 w-4" />}
                        onClick={() => onToast(t("打开系统设置面板", "Open UserSettingsPanel"), "info")}
                    >
                        <span className="hidden sm:inline">{t("设置", "Settings")}</span>
                    </TwButton>
                </div>
            </header>

            {/* Main Workspace: Left Community/Briefing + Right 3 Mode Entry Cards */}
            <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-4 overflow-y-auto px-4 py-2 tw-scrollbar tw-touch-scroll sm:px-6 md:grid-cols-[1fr_1.15fr]">
                {/* Left Briefing & Links */}
                <TwPanel
                    title={t("欢迎来到 TinyWars 指挥部", "Welcome to TinyWars HQ")}
                    subtitle={t("Web 端跨平台战棋 · 随时随地继续你的回合", "Cross-platform tactical war · Play anytime")}
                    headerRight={(
                        <TwButton
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                                const next = gameVersion === "Legacy" ? "Test" : "Legacy";
                                setGameVersion(next);
                                onToast(t(`切换服务器分支至：${next}`, `Switched version to: ${next}`), "info");
                            }}
                        >
                            {t("版本", "Ver")}: {gameVersion}
                        </TwButton>
                    )}
                    bodyClassName="p-4 space-y-3"
                >
                    <p className="text-xs leading-relaxed sm:text-sm" style={{ color : "var(--tw-text-secondary)" }}>
                        {t(
                            "支持 2~4 人异步对战、实时对局、全自动积分锦标赛、战役与 Roguelike 远征。点击右侧战区入口可快速开局或直接进入战中 HUD 原型。",
                            "Supports 2–4 player async & live matches, automated tournaments, campaigns, and Roguelike expeditions.",
                        )}
                    </p>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <button
                            type="button"
                            onClick={() => onToast(t("QQ 交流群：368142455（已复制提示）", "QQ Group: 368142455"), "info")}
                            className="tw-elevated-surface flex cursor-pointer items-center justify-between px-3 py-2 text-left transition hover:brightness-110"
                        >
                            <div>
                                <div className="text-[11px]" style={{ color : "var(--tw-text-muted)" }}>QQ {t("群", "Group")}</div>
                                <div className="text-xs font-semibold tabular-nums" style={{ color : "var(--tw-text-primary)" }}>368142455</div>
                            </div>
                            <ExternalLink className="h-3.5 w-3.5" style={{ color : "var(--tw-text-muted)" }} />
                        </button>

                        <button
                            type="button"
                            onClick={() => onConfirm({
                                title       : t("前往 Discord", "Open Discord"),
                                content     : t("是否确认打开 TinyWars 官方 Discord 社区？", "Open the official TinyWars Discord server?"),
                                confirmText : t("前往", "Open"),
                                cancelText  : t("取消", "Cancel"),
                                onConfirm   : () => onToast("Discord link confirmed (demo)", "info"),
                            })}
                            className="tw-elevated-surface flex cursor-pointer items-center justify-between px-3 py-2 text-left transition hover:brightness-110"
                        >
                            <div>
                                <div className="text-[11px]" style={{ color : "var(--tw-text-muted)" }}>Discord</div>
                                <div className="text-xs font-semibold" style={{ color : "var(--tw-accent-secondary)" }}>{t("加入社区", "Join Server")}</div>
                            </div>
                            <ExternalLink className="h-3.5 w-3.5" style={{ color : "var(--tw-text-muted)" }} />
                        </button>

                        <button
                            type="button"
                            onClick={() => onToast("GitHub: TinyWarsClientInVite", "info")}
                            className="tw-elevated-surface flex cursor-pointer items-center justify-between px-3 py-2 text-left transition hover:brightness-110"
                        >
                            <div>
                                <div className="text-[11px]" style={{ color : "var(--tw-text-muted)" }}>GitHub</div>
                                <div className="text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>{t("开源仓库", "Repository")}</div>
                            </div>
                            <ExternalLink className="h-3.5 w-3.5" style={{ color : "var(--tw-text-muted)" }} />
                        </button>
                    </div>
                </TwPanel>

                {/* Right 3 Primary Entry Cards (replacing LobbyPanel's 3 big buttons) */}
                <div className="flex flex-col gap-3">
                    <ModeEntryCard
                        title={t("多人对战", "MULTI-PLAYER")}
                        subtitle={t("自定义房间 · 匹配 · 锦标赛 · 1 局轮到你行动", "Custom Rooms · Match · Tourney · 1 turn awaiting you")}
                        badgeText={t("轮到你行动", "YOUR TURN")}
                        badgeTone="danger"
                        coHead="coHead0001"
                        icon={<Swords className="h-5 w-5" />}
                        onClick={() => onGoScene("battle")}
                    />
                    <ModeEntryCard
                        title={t("排位赛", "RANKED LADDER")}
                        subtitle={t("标准 / 迷雾天梯对局 · 禁选地图 · 赛季积分排行", "Std & Fog Ranked · Map Bans · Seasonal Leaderboard")}
                        badgeText="ELO 1640"
                        badgeTone="accent"
                        coHead="coHead0002"
                        icon={<Trophy className="h-5 w-5" />}
                        onClick={() => onToast(t("打开排位模式主菜单 (MrrMainMenuPanel)", "Open Ranked Menu (MrrMainMenuPanel)"), "info")}
                    />
                    <ModeEntryCard
                        title={t("单人模式", "SINGLE-PLAYER")}
                        subtitle={t("剧情战役 · 战室挑战 · Roguelike 远征 · 沙盘测试", "Campaigns · War Room · Roguelike · Sandbox")}
                        badgeText={t("演示战局 →", "Play HUD →")}
                        badgeTone="info"
                        coHead="coHead0004"
                        icon={<Compass className="h-5 w-5" />}
                        onClick={() => onGoScene("battle")}
                    />
                </div>
            </main>

            {/* Bottom Command Dock (replacing LobbyBottomPanel) */}
            <footer
                className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 sm:px-6"
                style={{
                    borderColor     : "var(--tw-border-subtle)",
                    backgroundColor : "var(--tw-bg-surface)",
                    backdropFilter  : "var(--tw-panel-blur)",
                }}
            >
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <TwButton
                        size="sm"
                        variant="ghost"
                        icon={<User className="h-4 w-4" />}
                        onClick={() => onToast(t("打开个人档案", "Open Profile"), "info")}
                    >
                        {t("资料", "Profile")}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="ghost"
                        badgeDot
                        icon={<MessageSquare className="h-4 w-4" />}
                        onClick={() => onToast(t("聊天频道：2 条未读消息", "Chat: 2 unread messages"), "info")}
                    >
                        {t("聊天", "Chat")}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="ghost"
                        icon={<Hammer className="h-4 w-4" />}
                        onClick={() => onToast(t("打开地图编辑器槽位列表", "Open Map Editor Slots"), "info")}
                    >
                        {t("地图编辑器", "Map Editor")}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="ghost"
                        icon={<BarChart3 className="h-4 w-4" />}
                        onClick={() => onToast(t("打开单位/地形/CO图鉴", "Open Game Chart"), "info")}
                    >
                        {t("图鉴", "Chart")}
                    </TwButton>
                </div>

                <TwButton
                    size="md"
                    variant="primary"
                    badgeDot
                    icon={startOpen ? <X className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                    onClick={() => setStartOpen(v => !v)}
                >
                    {startOpen ? t("收起菜单", "CLOSE") : t("开始 START", "START")}
                </TwButton>
            </footer>

            {/* Cascading 3-Column Start Menu Overlay (matching LobbyStartPanel) */}
            {startOpen && (
                <div
                    className="absolute inset-0 z-30 flex items-end justify-end p-4 pb-16 sm:p-6 sm:pb-18"
                    style={{ backgroundColor : "var(--tw-bg-overlay)" }}
                    onClick={() => setStartOpen(false)}
                >
                    <div
                        className="tw-animate-modal-in flex max-h-[82%] max-w-full flex-row-reverse gap-2 overflow-x-auto"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Column 0 (Root) */}
                        <StartMenuColumn
                            title={t("主菜单", "MENU")}
                            items={START_MENU_TREE}
                            activeId={col1Id}
                            onSelect={item => {
                                if (item.children) {
                                    setCol1Id(item.id);
                                    setCol2Id(item.children[0]?.id ?? null);
                                } else {
                                    handleLeafClick(item);
                                }
                            }}
                        />

                        {/* Column 1 */}
                        {col1Items.length > 0 && (
                            <StartMenuColumn
                                title={col0Item ? t(col0Item.labelZh, col0Item.labelEn) : ""}
                                items={col1Items}
                                activeId={col2Id}
                                onSelect={item => {
                                    if (item.children) {
                                        setCol2Id(item.id);
                                    } else {
                                        handleLeafClick(item);
                                    }
                                }}
                            />
                        )}

                        {/* Column 2 */}
                        {col2Items.length > 0 && (
                            <StartMenuColumn
                                title={col1Item ? t(col1Item.labelZh, col1Item.labelEn) : ""}
                                items={col2Items}
                                activeId={null}
                                onSelect={handleLeafClick}
                            />
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

function ModeEntryCard({
    title,
    subtitle,
    badgeText,
    badgeTone,
    coHead,
    icon,
    onClick,
}: {
    title       : string;
    subtitle    : string;
    badgeText   : string;
    badgeTone   : "accent" | "danger" | "info";
    coHead      : string;
    icon        : ReactNode;
    onClick     : () => void;
}): ReactNode {
    return (
        <button
            type="button"
            onClick={onClick}
            className="tw-panel-surface group flex w-full cursor-pointer items-center justify-between gap-3 p-3.5 text-left transition-all duration-150 hover:-translate-x-1 hover:brightness-110"
        >
            <div className="flex min-w-0 items-center gap-3.5">
                <div
                    className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded border"
                    style={{
                        borderColor     : "var(--tw-border-strong)",
                        backgroundColor : "var(--tw-bg-elevated)",
                    }}
                >
                    <SpriteImage atlas="coHead" frameKey={coHead} size={48} />
                </div>

                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <span style={{ color : "var(--tw-accent-primary)" }}>{icon}</span>
                        <span className="text-base font-bold tracking-wide" style={{ color : "var(--tw-text-primary)" }}>
                            {title}
                        </span>
                        <TwBadge tone={badgeTone}>{badgeText}</TwBadge>
                    </div>
                    <p className="mt-0.5 truncate text-xs" style={{ color : "var(--tw-text-secondary)" }}>
                        {subtitle}
                    </p>
                </div>
            </div>

            <ChevronRight
                className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-0.5"
                style={{ color : "var(--tw-text-muted)" }}
            />
        </button>
    );
}

function StartMenuColumn({
    title,
    items,
    activeId,
    onSelect,
}: {
    title       : string;
    items       : readonly StartMenuItem[];
    activeId    : string | null;
    onSelect    : (item: StartMenuItem) => void;
}): ReactNode {
    const { t } = useTheme();

    return (
        <div className="tw-panel-surface flex w-44 shrink-0 flex-col overflow-hidden sm:w-48">
            <div
                className="flex items-center gap-1.5 border-b px-3 py-2 text-[11px] font-bold tracking-wider uppercase"
                style={{
                    borderColor     : "var(--tw-border-subtle)",
                    color           : "var(--tw-text-muted)",
                    backgroundColor : "var(--tw-bg-elevated)",
                }}
            >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span className="truncate">{title}</span>
            </div>
            <div className="tw-scrollbar tw-touch-scroll flex flex-col gap-1 overflow-y-auto p-1.5">
                {items.map(item => {
                    const isActive = activeId === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => onSelect(item)}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded px-2.5 py-2 text-left text-xs font-medium transition hover:brightness-110"
                            style={{
                                backgroundColor : isActive ? "var(--tw-accent-primary)" : "transparent",
                                color           : isActive ? "var(--tw-text-on-accent)" : "var(--tw-text-primary)",
                            }}
                        >
                            <span className="flex items-center gap-2 truncate">
                                <span className="truncate">{t(item.labelZh, item.labelEn)}</span>
                                {item.hasRedDot && (
                                    <span
                                        className="h-2 w-2 shrink-0 rounded-full"
                                        style={{ backgroundColor : isActive ? "#ffffff" : "var(--tw-danger)" }}
                                    />
                                )}
                            </span>
                            {item.children && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-75" />}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
