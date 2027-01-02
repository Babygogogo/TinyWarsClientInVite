import { useEffect, useMemo, useState } from "react";
import { Bookmark, BookmarkX, Grid2X2Check, HelpCircle, Layers, Pencil, Plus } from "lucide-react";
import {
    ForceSkins_Utils,
    GridMarks_Constants,
    GridMarks_Utils,
    Helpers_Collection,
    Helpers_ImageSource,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwProxy,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    Players_Constants,
    ReplayWar_Model_RwWarBase,
    SinglePlayerWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Tiles_Constants_Common,
    Tiles_Utils_Serialization,
    UiBridges_AppUiBridge,
    type Notifications_Mapping,
    type UiBridges_PanelOpenDataMap,
} from "../../../internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import { getOverlayHeaderActionButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { Tabs } from "../../primitives/Tabs.tsx";
import { cn } from "../../utils/cn.ts";
import { LiveTileSprite, UnitSprite } from "../profile/GameSprites.tsx";
import {
    WAR_DIALOG_Z_CHILD,
    WarDialogOverlay,
    setWarDialogSelectedMarkType,
    useWarDialogSelectedMarkType,
} from "./WarDialogOverlay.tsx";
import {
    buildTileDamageRows,
    buildTileInfoRows,
    buildTileMoveCostRows,
    modifyTileInfoField,
    type TileInfoRowSpec,
} from "./tileDetailModel.ts";

export interface TileDetailModalProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwTileDetailPanel">;
    readonly onClose: () => void;
}

export function TileDetailModal({ openData, onClose }: TileDetailModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isMobilePortrait = mode === "mobilePortrait";
    const { tile, callbackForAddUnit } = openData;
    const war = tile.getWar();
    const gcData = tile.getGameConfig();

    const selectedMarkTypeId = useWarDialogSelectedMarkType();
    const [revision, setRevision] = useState(0);
    const [mobileTab, setMobileTab] = useState<"info" | "chart">("info");
    const [expandedCategoryRow, setExpandedCategoryRow] = useState<TileInfoRowSpec | null>(null);
    void languageType;
    void revision;

    useEffect(() => {
        return Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "BwTileIsHighlightedChanged",
                    callback: () => setRevision(prev => prev + 1),
                },
                {
                    type: "BwTileBuffChanged",
                    callback: (data: Notifications_Mapping.Mapping["BwTileBuffChanged"]) => {
                        if (data.tile === tile) {
                            setRevision(prev => prev + 1);
                        }
                    },
                },
                {
                    type: "BwTileCustomNameIdChanged",
                    callback: () => setRevision(prev => prev + 1),
                },
                {
                    type: "BwBoardViewTransformChanged",
                    callback: (data: Notifications_Mapping.Mapping["BwBoardViewTransformChanged"]) => {
                        if (data.war === war) {
                            setRevision(prev => prev + 1);
                        }
                    },
                },
                {
                    type: "MsgMpwCommonMarkTile",
                    callback: (data: Notifications_Mapping.Mapping["MsgMpwCommonMarkTile"]) => {
                        const tileId = tile.getGridIndex().getGridId(war.getTileMap().getMapSize());
                        if (data.msg.getGridIdArrayForAddMark().indexOf(tileId) >= 0) {
                            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0848);
                        }
                        setRevision(prev => prev + 1);
                    },
                },
                {
                    type: "GridMarkAdded",
                    callback: () => setRevision(prev => prev + 1),
                },
                {
                    type: "GridMarkDeleted",
                    callback: () => setRevision(prev => prev + 1),
                },
            ],
            null,
        );
    }, [tile, war]);

    const gridId = tile.getGridIndex().getGridId(war.getTileMap().getMapSize());
    const canMark = (() => {
        if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
            const player = war.getPlayerLoggedIn();
            return (player != null) && (player.getMarkTypeId(gridId) !== selectedMarkTypeId);
        }
        if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
            return war.getGridMarkData().getGridIdAndMarkTypeIdList().find(v => v.getGridId() === gridId)?.getMarkTypeId() !== selectedMarkTypeId;
        }
        if (war instanceof SinglePlayerWars_War.War) {
            return war.getSaveSlotExtraData().getGridMarkData()?.getGridIdAndMarkTypeIdList().find(v => v.getGridId() === gridId)?.getMarkTypeId() !== selectedMarkTypeId;
        }
        return !war.getPlayerInTurn().getMarkTypeId(gridId);
    })();

    const secondaryLang = Lang_Utils.getSecondaryLanguageType();
    const customName1 = tile.getCustomName(languageType);
    const customName2 = tile.getCustomName(secondaryLang);
    const primaryName = (customName1 ?? customName2)
        ? (customName1 ?? customName2 ?? Lang_Constants.UndefinedError)
        : (Lang_Utils.getTileName(tile.getTileTypeId(), gcData, languageType) ?? Lang_Constants.UndefinedError);
    const secondaryName = (customName1 ?? customName2)
        ? (customName1 ? (customName2 ?? "----") : "----")
        : (Lang_Utils.getTileName(tile.getTileTypeId(), gcData, secondaryLang) ?? Lang_Constants.UndefinedError);

    const hasHp = tile.getMaxHp() != null;
    const infoRows = useMemo(() => buildTileInfoRows(war, tile), [war, tile, revision, languageType]);
    const moveCostRows = useMemo(() => (hasHp ? [] : buildTileMoveCostRows(tile)), [hasHp, tile, revision]);
    const damageRows = useMemo(() => (hasHp ? buildTileDamageRows(tile) : []), [hasHp, tile, revision]);

    const handleMark = (): void => {
        if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
            const player = war.getPlayerLoggedIn();
            if ((player == null) || (player.getMarkTypeId(gridId) === selectedMarkTypeId)) {
                return;
            }
            MultiPlayerWar_Model_MpwProxy.reqMpwCommonMarkGrid(Helpers_Misc.getExisted(war.getWarId()), [gridId], [], selectedMarkTypeId);
            return;
        }
        if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
            if (GridMarks_Utils.addGridMark(war.getGridMarkData().getGridIdAndMarkTypeIdList(), gridId, selectedMarkTypeId)) {
                Notifications_Dispatcher.dispatch("GridMarkAdded", { war, gridId });
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0848);
                setRevision(prev => prev + 1);
            } else {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            }
            return;
        }
        if (war instanceof SinglePlayerWars_War.War) {
            if (GridMarks_Utils.addGridMark(war.getSaveSlotExtraData().createIfNotExistsGridMarkData().getGridIdAndMarkTypeIdList(), gridId, selectedMarkTypeId)) {
                Notifications_Dispatcher.dispatch("GridMarkAdded", { war, gridId });
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0848);
                setRevision(prev => prev + 1);
            } else {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            }
            return;
        }
        const player = war.getPlayerInTurn();
        if (player.getMarkTypeId(gridId)) {
            return;
        }
        player.addGridMark(gridId, selectedMarkTypeId);
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0848);
        setRevision(prev => prev + 1);
    };

    const handleUnmark = (): void => {
        if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
            const player = war.getPlayerLoggedIn();
            if ((player == null) || !player.getMarkTypeId(gridId)) {
                return;
            }
            MultiPlayerWar_Model_MpwProxy.reqMpwCommonMarkGrid(Helpers_Misc.getExisted(war.getWarId()), [], [gridId], selectedMarkTypeId);
            return;
        }
        if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
            if (GridMarks_Utils.deleteGridMark(war.getGridMarkData().getGridIdAndMarkTypeIdList(), gridId)) {
                Notifications_Dispatcher.dispatch("GridMarkDeleted", { war, gridId });
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                setRevision(prev => prev + 1);
            } else {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            }
            return;
        }
        if (war instanceof SinglePlayerWars_War.War) {
            if (GridMarks_Utils.deleteGridMark(war.getSaveSlotExtraData().createIfNotExistsGridMarkData().getGridIdAndMarkTypeIdList(), gridId)) {
                Notifications_Dispatcher.dispatch("GridMarkDeleted", { war, gridId });
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                setRevision(prev => prev + 1);
            } else {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            }
            return;
        }
        const player = war.getPlayerInTurn();
        if (!player.getMarkTypeId(gridId)) {
            return;
        }
        player.deleteGridMark(gridId);
        setRevision(prev => prev + 1);
    };

    const handleModifyType = (): void => {
        if (!war.getCanCheat()) {
            return;
        }
        void openPanelOrLegacyUnsafe("CommonChooseTileInfoPanel", {
            gameConfig: gcData,
            finalSkinIdArray: ForceSkins_Utils.getFinalSkinIdArray(war, true),
            currentTileInfo: {
                tileBaseShapeId: tile.getBaseShapeId(),
                tileBaseType: tile.getBaseTypeId(),
                tileDecorationShapeId: tile.getDecorationShapeId(),
                tileDecorationType: tile.getDecorationTypeId(),
                tileObjectShapeId: tile.getObjectShapeId(),
                tileObjectType: tile.getObjectTypeId(),
                tilePlayerIndex: tile.getPlayerIndex(),
            },
            callback: (tileInfo: {
                tileBaseShapeId: number;
                tileBaseType: number;
                tileDecorationShapeId: number;
                tileDecorationType: number | null;
                tileObjectShapeId: number;
                tileObjectType: number;
                tilePlayerIndex: number;
            }) => {
                const gridIndex = tile.getGridIndex();
                const newCfg = Helpers_Misc.getExisted(
                    gcData.getTileTemplateCfgByBaseTypeAndObjectType(tileInfo.tileBaseType, tileInfo.tileObjectType),
                );
                const data = Tiles_Utils_Serialization.create({
                    gridIndex: gridIndex.toProto().toJson(),
                    groupedLocationIdArray: tile.getGroupedLocationIdArray(),
                    playerIndex: tileInfo.tilePlayerIndex,
                    baseType: tileInfo.tileBaseType,
                    baseShapeId: tileInfo.tileBaseShapeId,
                    objectType: tileInfo.tileObjectType,
                    objectShapeId: tileInfo.tileObjectShapeId,
                    decorationType: tileInfo.tileDecorationType,
                    decorationShapeId: tileInfo.tileDecorationShapeId,
                    isHighlighted: tile.getIsHighlighted(),
                    unfixedBuffArray: tile.getUnfixedBuffList().map(v => v.toJson()),
                    customNameId: tile.getCustomNameId() ?? null,
                    currentHp: newCfg.getMaxHp() ?? null,
                    currentBuildPoint: null,
                    currentCapturePoint: null,
                    customBuildingData: null,
                    customCannonData: null,
                    customCrystalData: null,
                    customLaserTurretData: null,
                });
                tile.init(data, gcData);
                tile.startRunning(war);
                tile.flushDataToView();
                war.updateTilesAndUnitsOnVisibilityChanged(false);
                Notifications_Dispatcher.dispatch("BwTileChanged", { gridIndex });
                setRevision(prev => prev + 1);
            },
        });
    };

    const handleModifyName = (): void => {
        if (!war.getCanCheat()) {
            return;
        }
        const arr = war.getTileMap().getTileCustomNameArray();
        void openPanelOrLegacy("CommonChooseSingleNumberPanel", {
            getTitleText: () => Lang_Utils.getText(Lang_TextType.TextType.B1430),
            availableNumberArray: Helpers_Collection.createRange(0, Tiles_Constants_Common.CustomName.MaxId + 1, 1),
            currentNumber: tile.getCustomNameId(),
            columnsCount: 4,
            showNumber: true,
            getNumberMainText: num => num === 0
                ? `(${Lang_Utils.getText(Lang_TextType.TextType.B0391)})`
                : (Lang_Utils.getLanguageText({ textArray: arr?.find(v => v.getNameId() === num)?.getNameTextArray() ?? [] }) ?? "----"),
            callbackForSettings: () => {
                void openPanelOrLegacyUnsafe("MeTileCustomNameListPanel", { war });
            },
            callbackOnConfirm: num => {
                tile.setCustomNameId(num === 0 ? null : num, true);
                setRevision(prev => prev + 1);
            },
        });
    };

    const chartSkinPlayerIndex = hasHp ? Players_Constants.PlayerIndex.First : (tile.getPlayerIndex() || 1);
    const chartEffectiveSkinId = ForceSkins_Utils.getFinalSkinId(war, chartSkinPlayerIndex);

    const renderInfoPanel = () => (
        <div className="flex flex-col gap-1.5">
            {infoRows.map(row => (
                <div
                    key={row.infoType}
                    className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5 text-xs"
                >
                    <div className="flex min-w-0 items-center gap-1">
                        <span className="truncate font-medium text-text-secondary">{row.title}</span>
                        {row.helpContent != null && (
                            <button
                                type="button"
                                aria-label={row.title}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    UiBridges_AppUiBridge.showHelp({
                                        getTitle: () => row.title,
                                        getContent: () => row.helpContent ?? "",
                                    });
                                }}
                                className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-text-muted hover:text-text-primary"
                            >
                                <HelpCircle className="size-3.5" aria-hidden="true" />
                            </button>
                        )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                        {row.isBuffRow ? (
                            <button
                                type="button"
                                data-tile-detail-buffs-btn="true"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    void openPanelOrLegacyUnsafe("BwTileBuffListPanel", {
                                        tile,
                                        canModify: war.getCanCheat(),
                                    });
                                }}
                                className="tw-tabular cursor-pointer rounded border border-border-default bg-surface-3 px-2 py-0.5 font-mono text-text-primary hover:border-border-strong"
                            >
                                {row.value}
                            </button>
                        ) : row.unitTypeList != null ? (
                            <button
                                type="button"
                                onClick={() => setExpandedCategoryRow(prev => (prev?.infoType === row.infoType ? null : row))}
                                className="cursor-pointer rounded px-1 py-0.5 font-medium text-focus-ring hover:bg-surface-3"
                            >
                                {row.value}
                            </button>
                        ) : (
                            <span className="tw-tabular font-mono text-text-primary">{row.value}</span>
                        )}
                        {row.extra != null && (
                            <span className="tw-tabular rounded bg-surface-3 px-1.5 py-0.5 font-mono text-xs text-accent-gold">
                                {row.extra}
                            </span>
                        )}
                        {row.canModify && (
                            <button
                                type="button"
                                aria-label={`Edit ${row.title}`}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    modifyTileInfoField(war, tile, row.infoType, () => setRevision(prev => prev + 1));
                                }}
                                className="inline-flex size-6 cursor-pointer items-center justify-center rounded border border-border-default bg-surface-3 text-text-secondary hover:border-border-strong hover:text-text-primary"
                            >
                                <Pencil className="size-3" aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </div>
            ))}

            {expandedCategoryRow != null && (expandedCategoryRow.unitTypeList?.length ?? 0) > 0 && (
                <div
                    data-tile-category-units="true"
                    className="flex flex-col gap-1.5 rounded-control border border-accent-gold-border bg-surface-1 p-2.5"
                >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-accent-gold">
                        <span>{expandedCategoryRow.title}</span>
                        <button
                            type="button"
                            onClick={() => setExpandedCategoryRow(null)}
                            className="cursor-pointer text-text-muted hover:text-text-primary"
                        >
                            {t(Lang_TextType.TextType.B0204)}
                        </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {expandedCategoryRow.unitTypeList!.map(unitType => (
                            <div
                                key={unitType}
                                className="flex items-center gap-1.5 rounded border border-border-subtle bg-surface-2 px-2 py-1 text-xs"
                            >
                                <UnitSprite unitTypeId={unitType} playerIndex={chartSkinPlayerIndex} skinId={chartEffectiveSkinId} size={22} />
                                <span className="truncate text-text-primary">
                                    {Lang_Utils.getUnitName(unitType, gcData) ?? Lang_Constants.UndefinedError}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );

    const renderChartPanel = () => (
        hasHp ? (
            <div className="flex flex-col gap-1.5">
                <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem] items-center gap-2 px-2 text-xs font-semibold text-text-muted">
                    <span>{t(Lang_TextType.TextType.B0334)}</span>
                    <span className="text-right">{t(Lang_TextType.TextType.B0692)}</span>
                    <span className="text-right">{t(Lang_TextType.TextType.B0693)}</span>
                </div>
                {damageRows.map(row => (
                    <div
                        key={row.unitType}
                        className="grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem] items-center gap-2 rounded-control border border-border-subtle bg-surface-2 px-2 py-1 text-xs"
                    >
                        <div className="flex min-w-0 items-center gap-2">
                            <UnitSprite unitTypeId={row.unitType} playerIndex={chartSkinPlayerIndex} skinId={chartEffectiveSkinId} size={24} />
                            <span className="truncate text-text-primary">
                                {Lang_Utils.getUnitName(row.unitType, gcData) ?? Lang_Constants.UndefinedError}
                            </span>
                        </div>
                        <span className="tw-tabular text-right font-mono text-text-primary">
                            {row.primaryDamage == null ? "--" : row.primaryDamage}
                        </span>
                        <span className="tw-tabular text-right font-mono text-text-secondary">
                            {row.secondaryDamage == null ? "--" : row.secondaryDamage}
                        </span>
                    </div>
                ))}
            </div>
        ) : (
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {moveCostRows.map(row => (
                    <div
                        key={row.unitType}
                        className="flex items-center justify-between gap-1.5 rounded-control border border-border-subtle bg-surface-2 px-2 py-1 text-xs"
                    >
                        <div className="flex min-w-0 items-center gap-1.5">
                            <UnitSprite unitTypeId={row.unitType} playerIndex={chartSkinPlayerIndex} skinId={chartEffectiveSkinId} size={22} />
                            <span className="truncate text-text-primary">
                                {Lang_Utils.getUnitName(row.unitType, gcData) ?? Lang_Constants.UndefinedError}
                            </span>
                        </div>
                        <span className="tw-tabular shrink-0 font-mono font-semibold text-accent-gold">
                            {row.cost == null ? "--" : row.cost}
                        </span>
                    </div>
                ))}
            </div>
        )
    );

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwTileDetailPanel"
            zClassName={WAR_DIALOG_Z_CHILD}
            size="xl"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.B0423)}
            headerActions={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-tile-detail-chart-btn="true"
                        aria-label={t(Lang_TextType.TextType.B0910)}
                        title={t(Lang_TextType.TextType.B0910)}
                        leftIcon={<Layers className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("CommonTileChartPanel", { gameConfig: gcData });
                            onClose();
                        }}
                        className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                    >
                        {isShortLandscape ? null : t(Lang_TextType.TextType.B0910)}
                    </Button>
                    {callbackForAddUnit != null && (
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            data-tile-detail-add-unit-btn="true"
                            leftIcon={<Plus className="size-3.5 shrink-0" aria-hidden="true" />}
                            onClick={() => {
                                callbackForAddUnit();
                                onClose();
                            }}
                            className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                        >
                            {t(Lang_TextType.TextType.B0535)}
                        </Button>
                    )}
                </>
            )}
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="flex flex-col gap-3">
                {/* Identity header */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-default bg-surface-2 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-3">
                        <LiveTileSprite tile={tile} war={war} size={36} />
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-2">
                                <span className="text-sm font-semibold text-text-primary">{primaryName}</span>
                                <span className="text-xs text-text-muted">{secondaryName}</span>
                            </div>
                            <span className="tw-tabular font-mono text-xs text-accent-gold">
                                {`x${tile.getGridX()} y${tile.getGridY()}`}
                            </span>
                        </div>
                    </div>
                    {war.getCanCheat() && (
                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<Pencil className="size-3.5 shrink-0" aria-hidden="true" />}
                                onClick={handleModifyType}
                                className="whitespace-nowrap"
                            >
                                {t(Lang_TextType.TextType.B0899)}
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<Pencil className="size-3.5 shrink-0" aria-hidden="true" />}
                                onClick={handleModifyName}
                                className="whitespace-nowrap"
                            >
                                {t(Lang_TextType.TextType.B1430)}
                            </Button>
                        </div>
                    )}
                </div>

                {/* Inline grid mark selector */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-1 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                        {GridMarks_Constants.AllGridMarkTypeId.map(markTypeId => {
                            const active = selectedMarkTypeId === markTypeId;
                            return (
                                <button
                                    key={markTypeId}
                                    type="button"
                                    data-tile-mark-type={markTypeId}
                                    aria-pressed={active}
                                    onClick={() => setWarDialogSelectedMarkType(markTypeId)}
                                    className={cn(
                                        "inline-flex size-8 cursor-pointer items-center justify-center rounded-control border",
                                        active
                                            ? "border-accent-gold-border bg-accent-gold-subtle"
                                            : "border-border-subtle bg-surface-2 hover:border-border-strong",
                                    )}
                                >
                                    <SpriteIcon
                                        spriteKey={Helpers_ImageSource.getGridMark(markTypeId)}
                                        width={20}
                                        height={20}
                                        pixelated
                                        className="border-0 bg-transparent"
                                    />
                                </button>
                            );
                        })}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {canMark ? (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                data-tile-detail-mark-btn="true"
                                leftIcon={<Bookmark className="size-3.5" aria-hidden="true" />}
                                onClick={handleMark}
                            >
                                {t(Lang_TextType.TextType.B0914)}
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                data-tile-detail-unmark-btn="true"
                                leftIcon={<BookmarkX className="size-3.5" aria-hidden="true" />}
                                onClick={handleUnmark}
                            >
                                {t(Lang_TextType.TextType.B0915)}
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-tile-detail-batch-mark-btn="true"
                            leftIcon={<Grid2X2Check className="size-3.5" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacy("BwMarkGridPanel", { war });
                                onClose();
                            }}
                        >
                            {t(Lang_TextType.TextType.B1109)}
                        </Button>
                    </div>
                </div>

                {/* Details + Chart / MoveCost */}
                {isMobilePortrait ? (
                    <Tabs
                        value={mobileTab}
                        onValueChange={v => setMobileTab(v === "chart" ? "chart" : "info")}
                        items={[
                            {
                                value: "info",
                                label: t(Lang_TextType.TextType.B0423),
                                content: renderInfoPanel(),
                            },
                            {
                                value: "chart",
                                label: hasHp ? t(Lang_TextType.TextType.B0334) : t(Lang_TextType.TextType.B0351),
                                content: renderChartPanel(),
                            },
                        ]}
                    />
                ) : (
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                        {renderInfoPanel()}
                        <div className="flex flex-col gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                                {hasHp ? t(Lang_TextType.TextType.B0334) : `${t(Lang_TextType.TextType.B0351)} (${t(Lang_TextType.TextType.B1282)})`}
                            </h3>
                            {renderChartPanel()}
                        </div>
                    </div>
                )}
            </div>
        </WarDialogOverlay>
    );
}
