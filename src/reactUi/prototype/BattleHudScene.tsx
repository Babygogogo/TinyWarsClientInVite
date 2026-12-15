import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from "react";
import {
    Check,
    Coins,
    Crosshair,
    Flag,
    Grid,
    Menu,
    RotateCcw,
    Shield,
    Sun,
    Swords,
    Zap,
    ZoomIn,
    ZoomOut,
} from "lucide-react";
import { SpriteImage } from "../components/SpriteImage.tsx";
import { TwBadge, TwButton } from "../components/primitives.tsx";
import { useTheme } from "../theme/ThemeContext.tsx";
import type { SceneProps } from "./types.tsx";

type TerrainKind = "plain" | "forest" | "mountain" | "road" | "river" | "city" | "factory" | "hq";
type Faction = 0 | 1 | 2; // 0: Neutral, 1: Red, 2: Blue

interface DemoTile {
    x       : number;
    y       : number;
    kind    : TerrainKind;
    owner   : Faction;
    capture : number;
}

interface DemoUnit {
    id      : string;
    x       : number;
    y       : number;
    owner   : 1 | 2;
    typeZh  : string;
    typeEn  : string;
    code    : string;
    hp      : number;
    fuel    : number;
    maxFuel : number;
    ammo    : number;
    maxAmmo : number;
    acted   : boolean;
}

const COLS      = 16;
const ROWS      = 10;
const TILE_PX   = 44;

const TERRAIN_INFO: Record<TerrainKind, { nameZh: string; nameEn: string; def: number; color: string }> = {
    plain    : { nameZh : "平原", nameEn : "Plain",    def : 1, color : "#7da657" },
    forest   : { nameZh : "森林", nameEn : "Forest",   def : 3, color : "#45743c" },
    mountain : { nameZh : "山地", nameEn : "Mountain", def : 4, color : "#7e7366" },
    road     : { nameZh : "公路", nameEn : "Road",     def : 0, color : "#9ba3ae" },
    river    : { nameZh : "河流", nameEn : "River",    def : 0, color : "#3b82c4" },
    city     : { nameZh : "城市", nameEn : "City",     def : 3, color : "#cbd5e1" },
    factory  : { nameZh : "工厂", nameEn : "Factory",  def : 3, color : "#94a3b8" },
    hq       : { nameZh : "司令部", nameEn : "HQ",     def : 4, color : "#f59e0b" },
};

function createInitialMap(): DemoTile[] {
    const tiles: DemoTile[] = [];
    for (let y = 0; y < ROWS; ++y) {
        for (let x = 0; x < COLS; ++x) {
            let kind: TerrainKind   = "plain";
            let owner: Faction      = 0;

            if (x === 8 && y >= 1 && y <= 8) {
                kind = y === 4 || y === 5 ? "road" : "river";
            } else if (y === 4 || y === 5) {
                if (x >= 2 && x <= 13) {
                    kind = "road";
                }
            } else if ((x === 4 && (y === 2 || y === 7)) || (x === 11 && (y === 2 || y === 7)) || (x === 6 && y === 3) || (x === 9 && y === 6)) {
                kind = "forest";
            } else if ((x === 5 && y === 1) || (x === 10 && y === 8) || (x === 7 && y === 7)) {
                kind = "mountain";
            }

            if (x === 1 && y === 4) {
                kind = "hq";
                owner = 1;
            } else if (x === 14 && y === 5) {
                kind = "hq";
                owner = 2;
            } else if ((x === 2 && y === 3) || (x === 2 && y === 6)) {
                kind = "factory";
                owner = 1;
            } else if ((x === 13 && y === 3) || (x === 13 && y === 6)) {
                kind = "factory";
                owner = 2;
            } else if ((x === 4 && y === 4) || (x === 3 && y === 8)) {
                kind = "city";
                owner = 1;
            } else if ((x === 11 && y === 5) || (x === 12 && y === 1)) {
                kind = "city";
                owner = 2;
            } else if ((x === 7 && y === 2) || (x === 8 && y === 7) || (x === 6 && y === 6) || (x === 9 && y === 3)) {
                kind = "city";
                owner = 0;
            }

            tiles.push({
                x       : x,
                y       : y,
                kind    : kind,
                owner   : owner,
                capture : 20,
            });
        }
    }
    return tiles;
}

function createInitialUnits(): DemoUnit[] {
    return [
        { id : "r1", x : 5,  y : 4, owner : 1, typeZh : "重型坦克", typeEn : "Heavy Tank", code : "HT", hp : 10, fuel : 48, maxFuel : 50, ammo : 8,  maxAmmo : 8,  acted : false },
        { id : "r2", x : 6,  y : 5, owner : 1, typeZh : "步兵",     typeEn : "Infantry",   code : "IN", hp : 9,  fuel : 90, maxFuel : 99, ammo : 9,  maxAmmo : 9,  acted : false },
        { id : "r3", x : 4,  y : 2, owner : 1, typeZh : "防空车",   typeEn : "Anti-Air",   code : "AA", hp : 10, fuel : 55, maxFuel : 60, ammo : 9,  maxAmmo : 9,  acted : false },
        { id : "r4", x : 3,  y : 5, owner : 1, typeZh : "自行火炮", typeEn : "Artillery",  code : "AR", hp : 10, fuel : 45, maxFuel : 50, ammo : 9,  maxAmmo : 9,  acted : true },
        { id : "b1", x : 9,  y : 4, owner : 2, typeZh : "中型坦克", typeEn : "Tank",       code : "TK", hp : 8,  fuel : 60, maxFuel : 70, ammo : 7,  maxAmmo : 9,  acted : false },
        { id : "b2", x : 9,  y : 5, owner : 2, typeZh : "步兵",     typeEn : "Infantry",   code : "IN", hp : 10, fuel : 95, maxFuel : 99, ammo : 9,  maxAmmo : 9,  acted : false },
        { id : "b3", x : 11, y : 6, owner : 2, typeZh : "火箭炮",   typeEn : "Rockets",    code : "RK", hp : 10, fuel : 42, maxFuel : 50, ammo : 6,  maxAmmo : 6,  acted : false },
    ];
}

export function BattleHudScene({ onToast, onConfirm, onGoScene }: SceneProps): ReactNode {
    const { t } = useTheme();
    const canvasRef     = useRef<HTMLCanvasElement | null>(null);
    const containerRef  = useRef<HTMLDivElement | null>(null);

    const [tiles]                       = useState<DemoTile[]>(createInitialMap);
    const [units, setUnits]             = useState<DemoUnit[]>(createInitialUnits);
    const [day, setDay]                 = useState(4);
    const [activePlayer, setActivePlayer] = useState<1 | 2>(1);
    const [funds, setFunds]             = useState<[number, number]>([12500, 11000]);
    const [coEnergy, setCoEnergy]       = useState<[number, number]>([100, 65]);
    const [selectedCoord, setSelectedCoord] = useState<{ x: number; y: number }>({ x : 5, y : 4 });
    const [showGridCoords, setShowGridCoords] = useState(true);
    const [camera, setCamera]           = useState({ zoom : 1.05, panX : 0, panY : 0 });

    const dragRef = useRef<{ active: boolean; moved: boolean; startX: number; startY: number; origPanX: number; origPanY: number }>({
        active   : false,
        moved    : false,
        startX   : 0,
        startY   : 0,
        origPanX : 0,
        origPanY : 0,
    });

    const selectedTile = tiles[selectedCoord.y * COLS + selectedCoord.x] ?? tiles[0];
    const selectedUnit = units.find(u => u.x === selectedCoord.x && u.y === selectedCoord.y) ?? null;

    const resetCamera = useCallback(() => {
        setCamera({ zoom : 1.05, panX : 0, panY : 0 });
    }, []);

    // Render interactive tactical canvas
    useEffect(() => {
        const canvas    = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) {
            return;
        }

        const rect  = container.getBoundingClientRect();
        const dpr   = window.devicePixelRatio || 1;
        const w     = Math.max(1, Math.floor(rect.width));
        const h     = Math.max(1, Math.floor(rect.height));

        if ((canvas.width !== Math.floor(w * dpr)) || (canvas.height !== Math.floor(h * dpr))) {
            canvas.width    = Math.floor(w * dpr);
            canvas.height   = Math.floor(h * dpr);
        }

        const ctx = canvas.getContext("2d");
        if (!ctx) {
            return;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#0a121e";
        ctx.fillRect(0, 0, w, h);

        const mapW      = COLS * TILE_PX * camera.zoom;
        const mapH      = ROWS * TILE_PX * camera.zoom;
        const originX   = (w - mapW) / 2 + camera.panX;
        const originY   = (h - mapH) / 2 + camera.panY;
        const tileSize  = TILE_PX * camera.zoom;

        // Draw subtle backdrop glow under board
        ctx.fillStyle = "rgba(15, 25, 42, 0.9)";
        ctx.fillRect(originX - 6, originY - 6, mapW + 12, mapH + 12);

        for (const tile of tiles) {
            const tx = originX + tile.x * tileSize;
            const ty = originY + tile.y * tileSize;
            const info = TERRAIN_INFO[tile.kind];

            ctx.fillStyle = info.color;
            ctx.fillRect(tx, ty, tileSize, tileSize);

            // Subtle terrain details
            if (tile.kind === "forest") {
                ctx.fillStyle = "rgba(22, 50, 22, 0.55)";
                ctx.beginPath();
                ctx.arc(tx + tileSize * 0.36, ty + tileSize * 0.45, tileSize * 0.19, 0, Math.PI * 2);
                ctx.arc(tx + tileSize * 0.64, ty + tileSize * 0.55, tileSize * 0.17, 0, Math.PI * 2);
                ctx.fill();
            } else if (tile.kind === "mountain") {
                ctx.fillStyle = "#a89f91";
                ctx.beginPath();
                ctx.moveTo(tx + tileSize * 0.5, ty + tileSize * 0.16);
                ctx.lineTo(tx + tileSize * 0.84, ty + tileSize * 0.82);
                ctx.lineTo(tx + tileSize * 0.16, ty + tileSize * 0.82);
                ctx.closePath();
                ctx.fill();
            } else if (tile.kind === "city" || tile.kind === "factory" || tile.kind === "hq") {
                const ownerColor = tile.owner === 1 ? "#dc2626" : (tile.owner === 2 ? "#2563eb" : "#64748b");
                ctx.fillStyle = ownerColor;
                ctx.fillRect(tx + tileSize * 0.18, ty + tileSize * 0.22, tileSize * 0.64, tileSize * 0.58);
                ctx.fillStyle = "rgba(255,255,255,0.85)";
                ctx.fillRect(tx + tileSize * 0.28, ty + tileSize * 0.34, tileSize * 0.16, tileSize * 0.16);
                ctx.fillRect(tx + tileSize * 0.54, ty + tileSize * 0.34, tileSize * 0.16, tileSize * 0.16);
                if (tile.kind === "hq") {
                    ctx.fillStyle = "#fde047";
                    ctx.fillRect(tx + tileSize * 0.44, ty + tileSize * 0.08, tileSize * 0.12, tileSize * 0.2);
                }
            }

            // Movable highlight around active selected friendly unit
            if (selectedUnit && selectedUnit.owner === activePlayer && !selectedUnit.acted) {
                const dist = Math.abs(tile.x - selectedUnit.x) + Math.abs(tile.y - selectedUnit.y);
                if (dist > 0 && dist <= 3 && tile.kind !== "river") {
                    ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
                    ctx.fillRect(tx + 1, ty + 1, tileSize - 2, tileSize - 2);
                }
            }

            // Grid outline
            ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
            ctx.lineWidth = 1;
            ctx.strokeRect(tx, ty, tileSize, tileSize);

            if (showGridCoords && tileSize >= 32) {
                ctx.fillStyle = "rgba(255,255,255,0.22)";
                ctx.font = `${Math.max(8, Math.floor(tileSize * 0.2))}px monospace`;
                ctx.fillText(`${tile.x},${tile.y}`, tx + 3, ty + 11);
            }
        }

        // Draw units
        for (const unit of units) {
            const ux = originX + unit.x * tileSize;
            const uy = originY + unit.y * tileSize;
            const pad = tileSize * 0.14;
            const box = tileSize - pad * 2;

            ctx.save();
            if (unit.acted) {
                ctx.globalAlpha = 0.62;
            }
            ctx.fillStyle = unit.owner === 1 ? "#ef4444" : "#3b82f6";
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(ux + pad, uy + pad, box, box, 6);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#ffffff";
            ctx.font = `bold ${Math.max(10, Math.floor(tileSize * 0.28))}px system-ui, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(unit.code, ux + tileSize / 2, uy + tileSize / 2);

            if (unit.hp < 10) {
                const badgeW = tileSize * 0.34;
                const badgeH = tileSize * 0.28;
                ctx.fillStyle = "#0f172a";
                ctx.fillRect(ux + tileSize - badgeW - 2, uy + tileSize - badgeH - 2, badgeW, badgeH);
                ctx.fillStyle = "#facc15";
                ctx.font = `bold ${Math.max(9, Math.floor(tileSize * 0.22))}px monospace`;
                ctx.fillText(String(unit.hp), ux + tileSize - badgeW / 2 - 2, uy + tileSize - badgeH / 2 - 2);
            }
            ctx.restore();
        }

        // Selection cursor brackets
        const sx = originX + selectedCoord.x * tileSize;
        const sy = originY + selectedCoord.y * tileSize;
        const bLen = tileSize * 0.28;
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx + 2, sy + bLen); ctx.lineTo(sx + 2, sy + 2); ctx.lineTo(sx + bLen, sy + 2);
        ctx.moveTo(sx + tileSize - bLen, sy + 2); ctx.lineTo(sx + tileSize - 2, sy + 2); ctx.lineTo(sx + tileSize - 2, sy + bLen);
        ctx.moveTo(sx + 2, sy + tileSize - bLen); ctx.lineTo(sx + 2, sy + tileSize - 2); ctx.lineTo(sx + bLen, sy + tileSize - 2);
        ctx.moveTo(sx + tileSize - bLen, sy + tileSize - 2); ctx.lineTo(sx + tileSize - 2, sy + tileSize - 2); ctx.lineTo(sx + tileSize - 2, sy + tileSize - bLen);
        ctx.stroke();
    }, [activePlayer, camera, selectedCoord, selectedUnit, showGridCoords, tiles, units]);

    // Trigger canvas redraw on container resize
    useEffect(() => {
        const el = containerRef.current;
        if (!el) {
            return;
        }
        const obs = new ResizeObserver(() => {
            setCamera(c => ({ ...c }));
        });
        obs.observe(el);
        return () => obs.disconnect();
    }, []);

    const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
        dragRef.current = {
            active   : true,
            moved    : false,
            startX   : e.clientX,
            startY   : e.clientY,
            origPanX : camera.panX,
            origPanY : camera.panY,
        };
    };

    const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
        if (!dragRef.current.active) {
            return;
        }
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        if ((Math.abs(dx) > 5) || (Math.abs(dy) > 5)) {
            dragRef.current.moved = true;
            setCamera(prev => ({
                ...prev,
                panX : dragRef.current.origPanX + dx,
                panY : dragRef.current.origPanY + dy,
            }));
        }
    };

    const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
        const wasMoved = dragRef.current.moved;
        dragRef.current.active = false;
        if (wasMoved) {
            return;
        }

        const canvas = canvasRef.current;
        if (!canvas) {
            return;
        }
        const rect      = canvas.getBoundingClientRect();
        const clickX    = e.clientX - rect.left;
        const clickY    = e.clientY - rect.top;
        const tileSize  = TILE_PX * camera.zoom;
        const originX   = (rect.width - COLS * tileSize) / 2 + camera.panX;
        const originY   = (rect.height - ROWS * tileSize) / 2 + camera.panY;
        const gx        = Math.floor((clickX - originX) / tileSize);
        const gy        = Math.floor((clickY - originY) / tileSize);

        if ((gx >= 0) && (gx < COLS) && (gy >= 0) && (gy < ROWS)) {
            setSelectedCoord({ x : gx, y : gy });
        }
    };

    const handleWheel = (e: ReactWheelEvent<HTMLCanvasElement>): void => {
        const delta = e.deltaY > 0 ? -0.1 : 0.1;
        setCamera(prev => ({
            ...prev,
            zoom : Math.min(2.2, Math.max(0.7, Number((prev.zoom + delta).toFixed(2)))),
        }));
    };

    const handleEndTurn = (): void => {
        onConfirm({
            title       : t("结束回合", "End Turn"),
            content     : t(
                `确认结束 P${activePlayer} 的回合吗？下一位玩家将获得每日军费补给。`,
                `End Player ${activePlayer}'s turn and advance to the next commander?`,
            ),
            confirmText : t("结束回合", "End Turn"),
            cancelText  : t("取消", "Cancel"),
            onConfirm   : () => {
                const nextPlayer: 1 | 2 = activePlayer === 1 ? 2 : 1;
                const nextDay = nextPlayer === 1 ? day + 1 : day;
                setActivePlayer(nextPlayer);
                setDay(nextDay);
                setUnits(prev => prev.map(u => (u.owner === nextPlayer ? { ...u, acted : false } : u)));
                setFunds(prev => {
                    const next: [number, number] = [...prev] as [number, number];
                    next[nextPlayer - 1] += 4000;
                    return next;
                });
                onToast(t(`第 ${nextDay} 天 · P${nextPlayer} 行动开始`, `Day ${nextDay} · Player ${nextPlayer} Turn`), "success");
            },
        });
    };

    const currentFunds  = funds[activePlayer - 1];
    const currentEnergy = coEnergy[activePlayer - 1];
    const activeCoHead  = activePlayer === 1 ? "coHead0001" : "coHead0004";
    const activeCoName  = activePlayer === 1 ? "Will" : "Lin";
    const tileMeta      = TERRAIN_INFO[selectedTile.kind];

    return (
        <div ref={containerRef} className="relative h-full w-full overflow-hidden select-none">
            {/* Underlying Interactive Canvas (simulating BwWarPanel) */}
            <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onWheel={handleWheel}
                className="block h-full w-full cursor-grab active:cursor-grabbing"
                style={{ touchAction : "none" }}
            />

            {/* React Tactical HUD Overlay (pointer-events: none wrapper!) */}
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2.5 sm:p-3.5">
                {/* TOP BAR: SpwTopPanel / MpwTopPanel */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="tw-panel-surface pointer-events-auto flex flex-wrap items-center gap-3 px-3 py-1.5">
                        {/* Active Player CO & Energy */}
                        <div className="flex items-center gap-2.5">
                            <div
                                className="overflow-hidden rounded border-2"
                                style={{ borderColor : activePlayer === 1 ? "#ef4444" : "#3b82f6" }}
                            >
                                <SpriteImage atlas="coHead" frameKey={activeCoHead} size={38} />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                        P{activePlayer} · {activeCoName}
                                    </span>
                                    <TwBadge tone={activePlayer === 1 ? "danger" : "info"}>
                                        DAY {String(day).padStart(2, "0")}
                                    </TwBadge>
                                </div>
                                <div className="mt-1 flex items-center gap-2">
                                    <div
                                        className="h-2 w-24 overflow-hidden rounded-full"
                                        style={{ backgroundColor : "var(--tw-bg-subtle)" }}
                                    >
                                        <div
                                            className="h-full transition-all duration-300"
                                            style={{
                                                width           : `${currentEnergy}%`,
                                                backgroundColor : currentEnergy >= 100 ? "var(--tw-accent-primary)" : "var(--tw-accent-secondary)",
                                            }}
                                        />
                                    </div>
                                    <span className="text-[10px] font-semibold tabular-nums" style={{ color : "var(--tw-text-secondary)" }}>
                                        {currentEnergy}%
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="h-7 w-px" style={{ backgroundColor : "var(--tw-border-subtle)" }} />

                        {/* Funds & Weather */}
                        <div className="flex items-center gap-3 text-xs tabular-nums">
                            <div className="flex items-center gap-1.5">
                                <Coins className="h-3.5 w-3.5" style={{ color : "var(--tw-accent-primary)" }} />
                                <span className="font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                    {currentFunds.toLocaleString()}G
                                </span>
                                <span className="text-[11px]" style={{ color : "var(--tw-success)" }}>+4,000</span>
                            </div>

                            <div className="hidden items-center gap-1 sm:flex" style={{ color : "var(--tw-text-secondary)" }}>
                                <Sun className="h-3.5 w-3.5" style={{ color : "var(--tw-warning)" }} />
                                <span>{t("晴朗", "Clear")}</span>
                            </div>
                        </div>

                        {currentEnergy >= 100 && (
                            <TwButton
                                size="sm"
                                variant="primary"
                                icon={<Zap className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    setCoEnergy(prev => {
                                        const next: [number, number] = [...prev] as [number, number];
                                        next[activePlayer - 1] = 0;
                                        return next;
                                    });
                                    onToast(t(`${activeCoName} 发动了 CO 技能「全力推进」！`, `${activeCoName} activated CO Power!`), "success");
                                }}
                            >
                                {t("发动技能", "CO Power")}
                            </TwButton>
                        )}
                    </div>

                    {/* Top Right Quick Actions */}
                    <div className="pointer-events-auto flex items-center gap-2">
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<Menu className="h-3.5 w-3.5" />}
                            onClick={() => onConfirm({
                                title       : t("战局菜单", "War Menu"),
                                content     : t("战局进行中：可查看战报统计、保存进度或返回主大厅。", "Match in progress: inspect war stats, save progress, or exit to Lobby."),
                                confirmText : t("返回大厅", "Exit to Lobby"),
                                cancelText  : t("继续战斗", "Resume"),
                                onConfirm   : () => onGoScene("lobby"),
                            })}
                        >
                            {t("菜单", "Menu")}
                        </TwButton>
                        <TwButton
                            size="sm"
                            variant="primary"
                            icon={<Flag className="h-3.5 w-3.5" />}
                            onClick={handleEndTurn}
                        >
                            {t("结束回合", "End Turn")}
                        </TwButton>
                    </div>
                </div>

                {/* MIDDLE: Right-side Camera Toolbar + Floating Unit Action Menu */}
                <div className="flex items-center justify-between gap-2">
                    {/* Floating Unit Actions when selecting ready friendly unit */}
                    {selectedUnit && selectedUnit.owner === activePlayer && !selectedUnit.acted ? (
                        <div className="tw-panel-surface pointer-events-auto flex flex-col gap-1 p-1.5">
                            <div
                                className="px-2 py-1 text-[10px] font-bold tracking-wider uppercase"
                                style={{ color : "var(--tw-text-muted)" }}
                            >
                                {t("单位指令", "Unit Actions")}
                            </div>
                            <TwButton
                                size="sm"
                                variant="danger"
                                className="justify-start"
                                icon={<Swords className="h-3.5 w-3.5" />}
                                onClick={() => onToast(t(`${selectedUnit.typeZh} 进入攻击瞄准状态`, `${selectedUnit.typeEn} targeting`), "info")}
                            >
                                {t("攻击", "Attack")}
                            </TwButton>
                            <TwButton
                                size="sm"
                                variant="secondary"
                                className="justify-start"
                                icon={<Check className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    setUnits(prev => prev.map(u => (u.id === selectedUnit.id ? { ...u, acted : true } : u)));
                                    onToast(t(`${selectedUnit.typeZh} 已待机`, `${selectedUnit.typeEn} waited`), "info");
                                }}
                            >
                                {t("待机", "Wait")}
                            </TwButton>
                        </div>
                    ) : <div />}

                    {/* Right Camera & Grid Controls (SpwSidePanel) */}
                    <div className="tw-panel-surface pointer-events-auto flex flex-col gap-1 p-1.5">
                        <TwButton
                            size="sm"
                            variant="ghost"
                            title={t("放大", "Zoom In")}
                            onClick={() => setCamera(c => ({ ...c, zoom : Math.min(2.2, Number((c.zoom + 0.15).toFixed(2))) }))}
                        >
                            <ZoomIn className="h-4 w-4" />
                        </TwButton>
                        <TwButton
                            size="sm"
                            variant="ghost"
                            title={t("缩小", "Zoom Out")}
                            onClick={() => setCamera(c => ({ ...c, zoom : Math.max(0.7, Number((c.zoom - 0.15).toFixed(2))) }))}
                        >
                            <ZoomOut className="h-4 w-4" />
                        </TwButton>
                        <TwButton
                            size="sm"
                            variant="ghost"
                            title={t("重置视角", "Reset Camera")}
                            onClick={resetCamera}
                        >
                            <RotateCcw className="h-4 w-4" />
                        </TwButton>
                        <TwButton
                            size="sm"
                            variant={showGridCoords ? "primary" : "ghost"}
                            title={t("网格坐标", "Grid Coords")}
                            onClick={() => setShowGridCoords(v => !v)}
                        >
                            <Grid className="h-4 w-4" />
                        </TwButton>
                    </div>
                </div>

                {/* BOTTOM BRIEF PANELS: BwTileBriefPanel + BwUnitBriefPanel */}
                <div className="flex flex-wrap items-end justify-between gap-2">
                    {/* Bottom Left: Tile Brief */}
                    <div className="tw-panel-surface pointer-events-auto flex items-center gap-3 px-3 py-2">
                        <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded border text-xs font-bold"
                            style={{
                                backgroundColor : tileMeta.color,
                                borderColor     : "var(--tw-border-strong)",
                                color           : "#ffffff",
                            }}
                        >
                            {selectedTile.kind.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-[115px] text-xs">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                    {t(tileMeta.nameZh, tileMeta.nameEn)}
                                </span>
                                <span className="font-mono text-[10px]" style={{ color : "var(--tw-text-muted)" }}>
                                    ({selectedTile.x}, {selectedTile.y})
                                </span>
                            </div>
                            <div className="mt-1 flex items-center gap-2.5 text-[11px] tabular-nums" style={{ color : "var(--tw-text-secondary)" }}>
                                <span className="inline-flex items-center gap-1">
                                    <Shield className="h-3 w-3" style={{ color : "var(--tw-accent-secondary)" }} />
                                    {t("防御", "DEF")} ★{tileMeta.def}
                                </span>
                                {(selectedTile.kind === "city" || selectedTile.kind === "factory" || selectedTile.kind === "hq") && (
                                    <span>{t("占领", "CAP")} {selectedTile.capture}</span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Bottom Hint */}
                    <div
                        className="tw-elevated-surface hidden px-3 py-1.5 text-[11px] md:block"
                        style={{ color : "var(--tw-text-muted)" }}
                    >
                        {t("提示：可直接拖拽/滚轮缩放底层 Canvas 棋盘，点击任意格子联动更新 HUD", "Tip: Drag or scroll Canvas board; click any tile to sync HUD")}
                    </div>

                    {/* Bottom Right: Unit Brief */}
                    {selectedUnit ? (
                        <div className="tw-panel-surface pointer-events-auto flex items-center gap-3 px-3 py-2">
                            <div
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded border text-xs font-extrabold text-white"
                                style={{
                                    backgroundColor : selectedUnit.owner === 1 ? "#ef4444" : "#3b82f6",
                                    borderColor     : "#ffffff",
                                }}
                            >
                                {selectedUnit.code}
                            </div>
                            <div className="min-w-[140px] text-xs tabular-nums">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                        {t(selectedUnit.typeZh, selectedUnit.typeEn)}
                                    </span>
                                    <TwBadge tone={selectedUnit.acted ? "neutral" : "success"}>
                                        {selectedUnit.acted ? t("已行动", "Acted") : t("待命", "Ready")}
                                    </TwBadge>
                                </div>
                                <div className="mt-1 flex items-center gap-3 text-[11px]" style={{ color : "var(--tw-text-secondary)" }}>
                                    <span>HP {selectedUnit.hp}/10</span>
                                    <span>FUEL {selectedUnit.fuel}/{selectedUnit.maxFuel}</span>
                                    <span className="inline-flex items-center gap-0.5">
                                        <Crosshair className="h-3 w-3" />
                                        {selectedUnit.ammo}/{selectedUnit.maxAmmo}
                                    </span>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div
                            className="tw-panel-surface pointer-events-auto px-3 py-2 text-xs"
                            style={{ color : "var(--tw-text-muted)" }}
                        >
                            {t("当前格无单位", "No unit on tile")}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
