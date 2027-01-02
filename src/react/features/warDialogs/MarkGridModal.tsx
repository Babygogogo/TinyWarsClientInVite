import { useEffect, useState } from "react";
import { Bookmark, BookmarkX, ClipboardCopy, ClipboardPaste, HelpCircle } from "lucide-react";
import {
    DeprecatedPositionFilter_Utils,
    GridMarks_Constants,
    GridMarks_Utils,
    Helpers_Collection,
    Helpers_ImageSource,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwProxy,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    ReplayWar_Model_RwWarBase,
    SinglePlayerWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Tiles_Utils_Filter,
    UiBridges_AppUiBridge,
    Units_Utils_Filter,
    Visibilities_Utils,
    type AuxiliaryTypes_PositionFilter,
    type UiBridges_PanelOpenDataMap,
} from "../../../internal.ts";
import { GridMarkData } from "../../../proto/schema/CommonProto/Structure/GridMarkData.ts";
import type { TileFilter } from "../../../proto/schema/CommonProto/Structure/TileFilter.ts";
import type { UnitFilter } from "../../../proto/schema/CommonProto/Structure/UnitFilter.ts";
import { openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import { getOverlayHeaderActionButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";
import {
    WAR_DIALOG_Z_BASE,
    WarDialogOverlay,
    setWarDialogSelectedMarkType,
    useWarDialogSelectedMarkType,
} from "./WarDialogOverlay.tsx";

export interface MarkGridModalProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwMarkGridPanel">;
    readonly onClose: () => void;
}

function _readInitialVisibleMarkTypes(war: UiBridges_PanelOpenDataMap.PanelOpenData<"BwMarkGridPanel">["war"]): Set<number> {
    let hiddenList: number[] = [];
    if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
        hiddenList = war.getPlayerLoggedIn()?.getHiddenGridMarkTypeIdList() ?? [];
    } else if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
        hiddenList = war.getGridMarkData().getHiddenMarkTypeIdList();
    } else if (war instanceof SinglePlayerWars_War.War) {
        hiddenList = war.getSaveSlotExtraData().createIfNotExistsGridMarkData().getHiddenMarkTypeIdList();
    }
    return new Set(GridMarks_Constants.AllGridMarkTypeId.filter(id => !hiddenList.includes(id)));
}

export function MarkGridModal({ openData, onClose }: MarkGridModalProps) {
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const war = openData.war;

    const selectedMarkTypeId = useWarDialogSelectedMarkType();
    const [visibleMarkTypes, setVisibleMarkTypes] = useState<Set<number>>(() => _readInitialVisibleMarkTypes(war));
    const [positionFilter, setPositionFilter] = useState<AuxiliaryTypes_PositionFilter.PositionFilter | null>(null);
    const [unitFilter, setUnitFilter] = useState<UnitFilter | null>(null);
    const [tileFilter, setTileFilter] = useState<TileFilter | null>(null);
    const [isInVision, setIsInVision] = useState<boolean | null>(null);

    useEffect(() => {
        return Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "MsgMpwCommonSetPlayerIndexesForShowMarkedGrid",
                    callback: () => {
                        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                    },
                },
                {
                    type: "MsgMpwCommonMarkTile",
                    callback: () => {
                        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                    },
                },
            ],
            null,
        );
    }, []);

    const handleImport = async (): Promise<void> => {
        let text: string;
        try {
            window.focus();
            text = await navigator.clipboard.readText();
        } catch {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0275);
            return;
        }
        let data: GridMarkData;
        try {
            data = GridMarkData.fromJson(JSON.parse(text));
        } catch {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0784);
            return;
        }
        if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
            MultiPlayerWar_Model_MpwProxy.reqMpwCommonSetGridMarkList(
                Helpers_Misc.getExisted(war.getWarId()),
                data.getGridIdAndMarkTypeIdList(),
            );
            return;
        }
        if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
            war.getGridMarkData().setGridIdAndMarkTypeIdList(data.getGridIdAndMarkTypeIdList());
            Notifications_Dispatcher.dispatch("GridMarkListChanged", { war });
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
            return;
        }
        if (war instanceof SinglePlayerWars_War.War) {
            war.getSaveSlotExtraData().createIfNotExistsGridMarkData().setGridIdAndMarkTypeIdList(data.getGridIdAndMarkTypeIdList());
            Notifications_Dispatcher.dispatch("GridMarkListChanged", { war });
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
        }
    };

    const handleExport = async (): Promise<void> => {
        try {
            window.focus();
            const data = new GridMarkData();
            if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
                data.setGridIdAndMarkTypeIdList(war.getPlayerLoggedIn()?.getGridMarkList() ?? []);
            } else if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
                data.setGridIdAndMarkTypeIdList(war.getGridMarkData().getGridIdAndMarkTypeIdList());
            } else if (war instanceof SinglePlayerWars_War.War) {
                data.setGridIdAndMarkTypeIdList(war.getSaveSlotExtraData().getGridMarkData()?.getGridIdAndMarkTypeIdList() ?? []);
            }
            await navigator.clipboard.writeText(JSON.stringify(data.toJson()));
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0235));
        } catch {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0275);
        }
    };

    const handleApplyShow = (): void => {
        const hiddenMarkTypeIdList = GridMarks_Constants.AllGridMarkTypeId.filter(id => !visibleMarkTypes.has(id));
        if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
            MultiPlayerWar_Model_MpwProxy.reqMpwCommonSetHiddenGridMarkTypeIdList(
                Helpers_Misc.getExisted(war.getWarId()),
                hiddenMarkTypeIdList,
            );
            return;
        }
        if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
            const data = war.getGridMarkData();
            if (!Helpers_Collection.checkIsSameSet(new Set(data.getHiddenMarkTypeIdList()), new Set(hiddenMarkTypeIdList))) {
                data.setHiddenMarkTypeIdList(hiddenMarkTypeIdList);
                Notifications_Dispatcher.dispatch("HiddenGridMarkTypeIdListChanged", { war });
            }
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
            return;
        }
        if (war instanceof SinglePlayerWars_War.War) {
            const data = war.getSaveSlotExtraData().createIfNotExistsGridMarkData();
            if (!Helpers_Collection.checkIsSameSet(new Set(data.getHiddenMarkTypeIdList()), new Set(hiddenMarkTypeIdList))) {
                data.setHiddenMarkTypeIdList(hiddenMarkTypeIdList);
                Notifications_Dispatcher.dispatch("HiddenGridMarkTypeIdListChanged", { war });
            }
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
        }
    };

    const getMetGridIdArray = (teamIndex: number): number[] => {
        const tilesInVision = Visibilities_Utils.getAllTilesVisibleToTeam(war, teamIndex);
        const unitsInVision = Visibilities_Utils.getAllUnitsOnMapVisibleToTeams(war, new Set([teamIndex]));
        const unitMap = war.getUnitMap();
        const mapSize = unitMap.getMapSize();
        const gridIdArray: number[] = [];

        for (const tile of war.getTileMap().getAllTiles()) {
            const inVis = tilesInVision.has(tile);
            if ((isInVision != null) && (isInVision !== inVis)) {
                continue;
            }
            if ((positionFilter != null) && !DeprecatedPositionFilter_Utils.checkIsMeet(positionFilter, tile)) {
                continue;
            }
            if (tileFilter != null) {
                if ((inVis && !Tiles_Utils_Filter.checkIsMeet(tileFilter, tile))
                    || (!inVis && !Tiles_Utils_Filter.checkIsMeetAsOutOfVision(tileFilter, tile))) {
                    continue;
                }
            }
            const gridIndex = tile.getGridIndex();
            if (unitFilter != null) {
                const unit = unitMap.getUnitOnMap(gridIndex);
                if ((unit == null) || !unitsInVision.has(unit) || !Units_Utils_Filter.checkIsMeet(unitFilter, unit)) {
                    continue;
                }
            }
            gridIdArray.push(gridIndex.getGridId(mapSize));
        }
        return gridIdArray;
    };

    const handleBatchMark = (): void => {
        const player = war instanceof MultiPlayerWar_Model_MpwWar.MpwWar
            ? war.getPlayerLoggedIn()
            : war.getPlayerInTurn();
        if (player == null) {
            return;
        }
        const met = getMetGridIdArray(player.getTeamIndex());
        const addIds = met.filter(id => player.getMarkTypeId(id) !== selectedMarkTypeId);
        if (addIds.length === 0) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0090);
            return;
        }
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0193, met.length, addIds.length),
            callback: () => {
                if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
                    MultiPlayerWar_Model_MpwProxy.reqMpwCommonMarkGrid(
                        Helpers_Misc.getExisted(war.getWarId()),
                        addIds,
                        [],
                        selectedMarkTypeId,
                    );
                } else if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
                    GridMarks_Utils.updateGridMarkList(war.getGridMarkData().getGridIdAndMarkTypeIdList(), addIds, [], selectedMarkTypeId);
                    Notifications_Dispatcher.dispatch("GridMarkListChanged", { war });
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                } else if (war instanceof SinglePlayerWars_War.War) {
                    GridMarks_Utils.updateGridMarkList(war.getSaveSlotExtraData().createIfNotExistsGridMarkData().getGridIdAndMarkTypeIdList(), addIds, [], selectedMarkTypeId);
                    Notifications_Dispatcher.dispatch("GridMarkListChanged", { war });
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                } else {
                    player.updateGridMarkList(addIds, [], selectedMarkTypeId);
                }
            },
        });
    };

    const handleBatchUnmark = (): void => {
        const player = war instanceof MultiPlayerWar_Model_MpwWar.MpwWar
            ? war.getPlayerLoggedIn()
            : war.getPlayerInTurn();
        if (player == null) {
            return;
        }
        const met = getMetGridIdArray(player.getTeamIndex());
        const deleteIds = met.filter(id => player.getMarkTypeId(id) != null);
        if (deleteIds.length === 0) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0090);
            return;
        }
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0193, met.length, deleteIds.length),
            callback: () => {
                if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
                    MultiPlayerWar_Model_MpwProxy.reqMpwCommonMarkGrid(
                        Helpers_Misc.getExisted(war.getWarId()),
                        [],
                        deleteIds,
                        selectedMarkTypeId,
                    );
                } else if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
                    GridMarks_Utils.updateGridMarkList(war.getGridMarkData().getGridIdAndMarkTypeIdList(), [], deleteIds, selectedMarkTypeId);
                    Notifications_Dispatcher.dispatch("GridMarkListChanged", { war });
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                } else if (war instanceof SinglePlayerWars_War.War) {
                    GridMarks_Utils.updateGridMarkList(war.getSaveSlotExtraData().createIfNotExistsGridMarkData().getGridIdAndMarkTypeIdList(), [], deleteIds, selectedMarkTypeId);
                    Notifications_Dispatcher.dispatch("GridMarkListChanged", { war });
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                } else {
                    player.updateGridMarkList([], deleteIds, selectedMarkTypeId);
                }
            },
        });
    };

    const inVisionText = isInVision == null
        ? t(Lang_TextType.TextType.B0776)
        : (isInVision ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No));

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwMarkGridPanel"
            zClassName={WAR_DIALOG_Z_BASE}
            size="lg"
            title={t(Lang_TextType.TextType.B1108)}
            headerActions={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-mark-grid-import="true"
                        leftIcon={<ClipboardPaste className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={() => {
                            void handleImport();
                        }}
                        className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                    >
                        {t(Lang_TextType.TextType.B1253)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-mark-grid-export="true"
                        leftIcon={<ClipboardCopy className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={() => {
                            void handleExport();
                        }}
                        className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                    >
                        {t(Lang_TextType.TextType.B1479)}
                    </Button>
                </>
            )}
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="flex flex-col gap-4">
                {/* Visibility section */}
                <section className="flex flex-col gap-2.5 rounded-panel border border-border-default bg-surface-1 p-3">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-text-primary">
                            {t(Lang_TextType.TextType.B1309)}
                        </h3>
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            data-mark-grid-apply-show="true"
                            onClick={handleApplyShow}
                        >
                            {t(Lang_TextType.TextType.B0026)}
                        </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {GridMarks_Constants.AllGridMarkTypeId.map(markTypeId => {
                            const visible = visibleMarkTypes.has(markTypeId);
                            return (
                                <button
                                    key={markTypeId}
                                    type="button"
                                    data-mark-grid-visible-type={markTypeId}
                                    aria-pressed={visible}
                                    onClick={() => {
                                        setVisibleMarkTypes(prev => {
                                            const next = new Set(prev);
                                            if (next.has(markTypeId)) {
                                                next.delete(markTypeId);
                                            } else {
                                                next.add(markTypeId);
                                            }
                                            return next;
                                        });
                                    }}
                                    className={cn(
                                        "inline-flex size-10 cursor-pointer items-center justify-center rounded-control border transition-opacity",
                                        visible
                                            ? "border-accent-gold-border bg-accent-gold-subtle opacity-100"
                                            : "border-border-subtle bg-surface-2 opacity-40",
                                    )}
                                >
                                    <SpriteIcon
                                        spriteKey={Helpers_ImageSource.getGridMark(markTypeId)}
                                        width={24}
                                        height={24}
                                        pixelated
                                        className="border-0 bg-transparent"
                                    />
                                </button>
                            );
                        })}
                    </div>
                </section>

                {/* Batch mark section */}
                <section className="flex flex-col gap-3 rounded-panel border border-border-default bg-surface-1 p-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                            <h3 className="text-sm font-semibold text-text-primary">
                                {t(Lang_TextType.TextType.B1109)}
                            </h3>
                            <button
                                type="button"
                                aria-label="Help"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    UiBridges_AppUiBridge.showHelp({
                                        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0850),
                                    });
                                }}
                                className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-text-muted hover:text-text-primary"
                            >
                                <HelpCircle className="size-4" aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                        {GridMarks_Constants.AllGridMarkTypeId.map(markTypeId => {
                            const active = selectedMarkTypeId === markTypeId;
                            return (
                                <button
                                    key={markTypeId}
                                    type="button"
                                    data-mark-grid-active-type={markTypeId}
                                    aria-pressed={active}
                                    onClick={() => setWarDialogSelectedMarkType(markTypeId)}
                                    className={cn(
                                        "inline-flex size-9 cursor-pointer items-center justify-center rounded-control border",
                                        active
                                            ? "border-accent-gold-border bg-accent-gold-subtle"
                                            : "border-border-subtle bg-surface-2 hover:border-border-strong",
                                    )}
                                >
                                    <SpriteIcon
                                        spriteKey={Helpers_ImageSource.getGridMark(markTypeId)}
                                        width={22}
                                        height={22}
                                        pixelated
                                        className="border-0 bg-transparent"
                                    />
                                </button>
                            );
                        })}
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                                void openPanelOrLegacyUnsafe("WePositionFilterPanel", {
                                    currentFilter: positionFilter,
                                    mapSize: war.getTileMap().getMapSize(),
                                    callback: (f: AuxiliaryTypes_PositionFilter.PositionFilter | null) => setPositionFilter(f),
                                });
                            }}
                            className="justify-between"
                        >
                            <span>{t(Lang_TextType.TextType.B1073)}</span>
                            <span className="font-mono text-xs text-accent-gold">
                                {positionFilter ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No)}
                            </span>
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                                void openPanelOrLegacyUnsafe("WeTileFilterPanel", {
                                    currentFilter: tileFilter,
                                    playersCountUnneutral: war.getPlayersCountUnneutral(),
                                    gameConfig: war.getGcData(),
                                    mapSize: war.getTileMap().getMapSize(),
                                    callback: (f: TileFilter | null) => setTileFilter(f),
                                });
                            }}
                            className="justify-between"
                        >
                            <span>{t(Lang_TextType.TextType.TileFilter)}</span>
                            <span className="font-mono text-xs text-accent-gold">
                                {tileFilter ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No)}
                            </span>
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                                void openPanelOrLegacyUnsafe("WeUnitFilterPanel", {
                                    currentFilter: unitFilter,
                                    playersCountUnneutral: war.getPlayersCountUnneutral(),
                                    gameConfig: war.getGcData(),
                                    mapSize: war.getTileMap().getMapSize(),
                                    callback: (f: UnitFilter | null) => setUnitFilter(f),
                                });
                            }}
                            className="justify-between"
                        >
                            <span>{t(Lang_TextType.TextType.UnitFilter)}</span>
                            <span className="font-mono text-xs text-accent-gold">
                                {unitFilter ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No)}
                            </span>
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-mark-grid-in-vision="true"
                            onClick={() => {
                                setIsInVision(prev => (prev == null ? true : (prev ? false : null)));
                            }}
                            className="justify-between"
                        >
                            <span>{t(Lang_TextType.TextType.B1110)}</span>
                            <span className="font-mono text-xs text-accent-gold">{inVisionText}</span>
                        </Button>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            data-mark-grid-batch-unmark="true"
                            leftIcon={<BookmarkX className="size-4 shrink-0" aria-hidden="true" />}
                            onClick={handleBatchUnmark}
                        >
                            {t(Lang_TextType.TextType.B0915)}
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            data-mark-grid-batch-mark="true"
                            leftIcon={<Bookmark className="size-4 shrink-0" aria-hidden="true" />}
                            onClick={handleBatchMark}
                        >
                            {t(Lang_TextType.TextType.B0914)}
                        </Button>
                    </div>
                </section>
            </div>
        </WarDialogOverlay>
    );
}
