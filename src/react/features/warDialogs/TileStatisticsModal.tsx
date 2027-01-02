import { useMemo } from "react";
import {
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    TileObjects_Utils,
    Visibilities_Utils,
    type Tiles_Tile,
} from "../../../internal.ts";
import type { BwTileStatisticsOpenData } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { cn } from "../../utils/cn.ts";
import { TileLayersSprite } from "../profile/GameSprites.tsx";
import { WAR_DIALOG_Z_CHILD, WarDialogOverlay } from "./WarDialogOverlay.tsx";

interface TileStatRow {
    readonly tileType: number;
    readonly tileObjectType: number;
    readonly name: string;
    readonly total: number;
    readonly countArray: readonly number[];
}

export interface TileStatisticsModalProps {
    readonly openData: BwTileStatisticsOpenData;
    readonly onClose: () => void;
}

export function TileStatisticsModal({ openData, onClose }: TileStatisticsModalProps) {
    const { t, languageType } = useLang();
    const war = openData.war;
    const playersCount = war.getPlayersCountUnneutral();

    const rows = useMemo<readonly TileStatRow[]>(() => {
        void languageType;
        const gcData = war.getGcData();
        const allTiles = war.getTileMap().getAllTiles();
        const visibleSet = Visibilities_Utils.getAllTilesVisibleToTeams(
            war,
            war.getPlayerManager().getWatcherTeamIndexesForSelf(),
        );
        const buckets: Tiles_Tile.Tile[][] = [];
        for (let i = 0; i <= playersCount; ++i) {
            buckets.push([]);
        }
        for (const tile of allTiles) {
            if (visibleSet.has(tile) || tile.getTemplateCfg().getIsAlwaysShowOwner()) {
                buckets[tile.getPlayerIndex()]?.push(tile);
            } else {
                buckets[0]?.push(tile);
            }
        }

        const result: TileStatRow[] = [];
        for (const tileType of gcData.getAllTileTypeArraySortedByWeight()) {
            const tileObjectType = gcData.getTileObjectTypeByTileType(tileType);
            if (tileObjectType == null) {
                continue;
            }
            const tileObjectCfg = TileObjects_Utils.getTileObjectCfg(tileObjectType);
            if ((tileObjectCfg == null) || tileObjectCfg.isNeutralOnly) {
                continue;
            }
            result.push({
                tileType,
                tileObjectType,
                name: Lang_Utils.getTileName(tileType, gcData) ?? Lang_Constants.UndefinedError,
                total: allTiles.filter(v => v.getTileTypeId() === tileType).length,
                countArray: buckets.map(list => list.filter(tileItem => tileItem.getTileTypeId() === tileType).length),
            });
        }
        return result;
    }, [war, playersCount, languageType]);

    const playerHeaders: number[] = [];
    for (let i = 0; i <= playersCount; ++i) {
        playerHeaders.push(i);
    }

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwTileStatisticsPanel"
            zClassName={WAR_DIALOG_Z_CHILD}
            size="xl"
            title={t(Lang_TextType.TextType.B1296)}
            bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="min-h-0 flex-1 overflow-auto">
                <table className="w-full min-w-[28rem] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-surface-2">
                        <tr className="border-b border-border-default text-text-secondary">
                            <th className="sticky left-0 z-20 min-w-[8rem] bg-surface-2 px-3 py-2 font-semibold">
                                {t(Lang_TextType.TextType.B0899)}
                            </th>
                            <th className="px-2 py-2 text-right font-semibold text-accent-gold">
                                {t(Lang_TextType.TextType.B1295)}
                            </th>
                            {playerHeaders.map(idx => (
                                <th key={idx} className="px-2 py-2 text-right font-mono font-semibold">
                                    {`P${idx}`}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row, rowIdx) => (
                            <tr
                                key={row.tileType}
                                data-tile-stat-type={row.tileType}
                                className={cn(
                                    "border-b border-border-subtle",
                                    rowIdx % 2 === 1 ? "bg-surface-1/50" : "bg-transparent",
                                )}
                            >
                                <td
                                    className={cn(
                                        "sticky left-0 z-[5] px-3 py-2",
                                        rowIdx % 2 === 1 ? "bg-surface-1" : "bg-surface-3",
                                    )}
                                >
                                    <div className="flex items-center gap-2">
                                        <TileLayersSprite
                                            baseTypeId={-1}
                                            objectTypeId={row.tileObjectType}
                                            size={24}
                                            skinId={Players_Constants.PlayerIndex.Neutral}
                                        />
                                        <span className="min-w-0 truncate text-text-primary">{row.name}</span>
                                    </div>
                                </td>
                                <td className="tw-tabular px-2 py-2 text-right font-mono font-semibold text-accent-gold">
                                    {row.total}
                                </td>
                                {playerHeaders.map(idx => (
                                    <td
                                        key={idx}
                                        className="tw-tabular px-2 py-2 text-right font-mono text-text-primary"
                                    >
                                        {row.countArray[idx] ?? 0}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </WarDialogOverlay>
    );
}
