import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpDown, Filter, Map as MapIcon, User } from "lucide-react";
import {
    FloatText,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Maps_Constants,
    NormalMap_Model_NormalMapModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_MapFilter,
    type Common_View_CommonChooseSingleNormalMapIdPanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { MapRawData } from "../../../../proto/schema/CommonProto/Map/MapRawData.ts";
import { MiniMapCanvas } from "../../../components/MiniMapCanvas.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton, TwEmptyState } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

const MAPS_PER_PAGE = 50;

interface NormalMapRow {
    normalMapId  : number;
    mapName      : string;
    designerName : string;
    designerId   : number | null;
}

export function ReactCommonChooseSingleNormalMapIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleNormalMapIdPanel.OpenData>;
    openData : Common_View_CommonChooseSingleNormalMapIdPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [mapFilter, setMapFilter]     = useState<AuxiliaryTypes_MapFilter.MapFilter | null>(null);
    const [mapSorter, setMapSorter]     = useState<AuxiliaryTypes_AuxiliaryTypes.MapSorter>({
        sortType    : Maps_Constants.SortType.MapName,
        isAscending : true,
    });
    const [pageIndex, setPageIndex]     = useState(0);
    const [filteredIds, setFilteredIds] = useState<number[]>([]);
    const [pageRows, setPageRows]       = useState<NormalMapRow[]>([]);
    const [selectedId, setSelectedId]   = useState<number | null>(null);
    const [previewRaw, setPreviewRaw]   = useState<MapRawData | null>(null);
    const [gameConfig, setGameConfig]   = useState<GameConfigs_GameConfig.GameConfig | null>(null);

    useEffect(() => {
        setSelectedId(null);
        setPageIndex(0);
        setPreviewRaw(null);
    }, [openData]);

    useEffect(() => {
        if (!openData) {
            setFilteredIds([]);
            return;
        }
        let cancelled = false;
        void (async () => {
            const matched: number[] = [];
            await Promise.all(
                openData.availableNormalMapIdArray.map(async id => {
                    if (await NormalMap_Model_NormalMapModel.checkIsMeetFilter(id, mapFilter)) {
                        matched.push(id);
                    }
                }),
            );
            const sorted = (await NormalMap_Model_NormalMapModel.sortMapArray(
                matched.map(id => ({ normalMapId : id, extraData : id })),
                mapSorter,
            )).map(v => v.extraData);
            if (!cancelled) {
                setFilteredIds(sorted);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [openData, mapFilter, mapSorter]);

    const sliceIds = filteredIds.slice(pageIndex * MAPS_PER_PAGE, (pageIndex + 1) * MAPS_PER_PAGE);

    useEffect(() => {
        if (!openData) {
            setPageRows([]);
            return;
        }
        let cancelled = false;
        void Promise.all(
            sliceIds.map(async (id): Promise<NormalMapRow> => {
                const [brief, raw] = await Promise.all([
                    NormalMap_Model_NormalMapModel.getBriefData(id),
                    NormalMap_Model_NormalMapModel.getRawData(id),
                ]);
                const mapName = Lang_Utils.getLanguageText({
                    textArray : brief?.getMapNameArray() ?? raw?.getMapNameArray() ?? [],
                }) ?? Lang_Constants.UndefinedError;
                return {
                    normalMapId  : id,
                    mapName      : mapName,
                    designerName : brief?.getDesignerName() ?? raw?.getDesignerName() ?? "--",
                    designerId   : raw?.getDesignerUserId() ?? null,
                };
            }),
        ).then(rows => {
            if (!cancelled) {
                setPageRows(rows);
                if (rows.length > 0 && (selectedId == null || !rows.some(r => r.normalMapId === selectedId))) {
                    setSelectedId(rows[0].normalMapId);
                }
            }
        });
        return () => {
            cancelled = true;
        };
    }, [openData, filteredIds, pageIndex, langTick]);

    useEffect(() => {
        if (selectedId == null) {
            setPreviewRaw(null);
            return;
        }
        let cancelled = false;
        void Promise.all([
            NormalMap_Model_NormalMapModel.getRawData(selectedId),
            GameConfigs_Provider.getLatestGameConfig(),
        ]).then(([raw, gc]) => {
            if (!cancelled) {
                setPreviewRaw(raw ?? null);
                setGameConfig(gc);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [selectedId]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const totalPages   = Math.max(1, Math.ceil(filteredIds.length / MAPS_PER_PAGE));
    const filterActive = mapFilter != null && !mapFilter.checkIsEmpty();

    const confirmMap = (normalMapId: number): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        openData.callback(normalMapId);
        if (openData.isAutoClose !== false) {
            GamePanels_Manager.closePanel(config);
        }
    };

    return (
        <TwModalPage
            isOpen={true}
            title={openData.getTitleText() ?? Lang_Constants.UndefinedError}
            subtitle={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<MapIcon className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            leftPaneClassName="w-full lg:w-[48%]"
            onClose={handleClose}
            headerRight={(
                <div className="flex items-center gap-1.5">
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Filter className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonMapFilterPanel, {
                                mapFilter         : mapFilter,
                                callbackOnConfirm : nextFilter => {
                                    setMapFilter(nextFilter);
                                    setSelectedId(null);
                                    setPageIndex(0);
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0228)}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<ArrowUpDown className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseMapSorterPanel, {
                                currentSorter     : mapSorter,
                                callbackOnConfirm : nextSorter => {
                                    setMapSorter(nextSorter);
                                    setSelectedId(null);
                                    setPageIndex(0);
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1049)}
                    </TwButton>
                </div>
            )}
            pagination={{
                pageIndex         : pageIndex,
                totalPages        : totalPages,
                filterActiveLabel : filterActive ? Lang_Utils.getText(Lang_TextType.TextType.B1387) : null,
                onPrev            : () => setPageIndex(p => Math.max(0, p - 1)),
                onNext            : () => setPageIndex(p => Math.min(totalPages - 1, p + 1)),
            }}
            leftPane={pageRows.length === 0 ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="space-y-1.5">
                    {pageRows.map(row => {
                        const active = row.normalMapId === selectedId;
                        return (
                            <div
                                key={row.normalMapId}
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                    if (active) {
                                        confirmMap(row.normalMapId);
                                    } else {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        setSelectedId(row.normalMapId);
                                    }
                                }}
                                onKeyDown={e => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        if (active) {
                                            confirmMap(row.normalMapId);
                                        } else {
                                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                            setSelectedId(row.normalMapId);
                                        }
                                    }
                                }}
                                className={`tw-chamfer-control w-full cursor-pointer text-left transition hover:brightness-110 ${active ? "ring-1 ring-[var(--tw-accent-primary)]" : ""}`}
                                style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-center justify-between gap-2 px-3 py-2"
                                    style={{ backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 text-xs font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                            <span className="font-mono text-[11px]" style={{ color : "var(--tw-accent-primary)" }}>
                                                #{row.normalMapId}
                                            </span>
                                            <span className="truncate">{row.mapName}</span>
                                        </div>
                                        <div className="truncate text-[11px]" style={{ color : "var(--tw-text-muted)" }}>
                                            {row.designerName}
                                        </div>
                                    </div>
                                    {row.designerId != null && (
                                        <TwButton
                                            size="sm"
                                            variant="ghost"
                                            icon={<User className="h-3.5 w-3.5" />}
                                            onClick={e => {
                                                e.stopPropagation();
                                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, {
                                                    userId : row.designerId!,
                                                });
                                            }}
                                        />
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
            footer={(
                <div className="flex items-center gap-2">
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                    <TwButton
                        variant="primary"
                        disabled={selectedId == null}
                        onClick={() => {
                            if (selectedId != null) {
                                confirmMap(selectedId);
                            }
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                    </TwButton>
                </div>
            )}
        >
            <MiniMapCanvas
                className="h-full min-h-[260px] flex-1 border border-[var(--tw-border-subtle)]"
                emptyText={Lang_Utils.getText(Lang_TextType.TextType.B0278)}
                mapInfo={(previewRaw && gameConfig) ? {
                    mapRawData        : previewRaw,
                    gameConfig        : gameConfig,
                    overridingPlayers : null,
                } : null}
                onClick={() => {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    if (!previewRaw || !gameConfig) {
                        FloatText.showLang(Lang_TextType.TextType.B0278);
                        return;
                    }
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonShowMapPanel, {
                        mapInfo : {
                            mapRawData        : previewRaw,
                            gameConfig        : gameConfig,
                            overridingPlayers : null,
                        },
                    });
                }}
            />
        </TwModalPage>
    );
}
