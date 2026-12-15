import { useEffect, useState, type ReactNode } from "react";
import { FolderOpen, Play } from "lucide-react";
import {
    FloatText,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeModel,
    Maps_Constants,
    Maps_Utils_MapRawData,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseSingleMapEditorSlotPanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { MapRawData } from "../../../../proto/schema/CommonProto/Map/MapRawData.ts";
import { MiniMapCanvas } from "../../../components/MiniMapCanvas.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

interface SlotItemInfo {
    slotIndex    : number;
    mapRawData   : MapRawData | null;
    label        : string;
    labelColor   : string;
    mapName      : string;
    canPlay      : boolean;
}

function getReviewStatusColor(status: Maps_Constants.ReviewStatus | number): string {
    switch (status) {
        case Maps_Constants.ReviewStatus.None      : return "#c9d3df";
        case Maps_Constants.ReviewStatus.Reviewing : return "#ffff00";
        case Maps_Constants.ReviewStatus.Rejected  : return "#ff0000";
        case Maps_Constants.ReviewStatus.Accepted  : return "#00ff00";
        default                                    : return "#ffffff";
    }
}

export function ReactCommonChooseSingleMapEditorSlotPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleMapEditorSlotPanel.OpenData>;
    openData : Common_View_CommonChooseSingleMapEditorSlotPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [selectedSlot, setSelectedSlot]   = useState<number>(() => openData?.currentSlotIndex ?? 0);
    const [slots, setSlots]                 = useState<SlotItemInfo[]>([]);
    const [gameConfig, setGameConfig]       = useState<GameConfigs_GameConfig.GameConfig | null>(null);

    useEffect(() => {
        if (openData) {
            setSelectedSlot(openData.currentSlotIndex);
        }
    }, [openData]);

    useEffect(() => {
        if (!openData) {
            setSlots([]);
            return;
        }
        let cancelled = false;
        const maxSlots = MapEditor_Models_MeModel.getMaxSlotsCount();
        void GameConfigs_Provider.getLatestGameConfig().then(gc => {
            if (!cancelled) {
                setGameConfig(gc);
            }
        });

        void Promise.all(
            Array.from({ length : maxSlots }, async (_, slotIndex): Promise<SlotItemInfo> => {
                const data       = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
                const mapRawData = data?.mapRawData ?? null;
                const status     = data?.reviewStatus ?? 0;

                let label: string;
                const srcNormalId = data?.srcNormalMapIdForAddEvent;
                if (srcNormalId != null) {
                    label = `#${slotIndex} ${Lang_Utils.getText(Lang_TextType.TextType.B1006)} #${srcNormalId}`;
                } else {
                    const campaignData = mapRawData?.getCampaignMapData();
                    const rlwData      = mapRawData?.getRogueLikeMapData();
                    if (campaignData != null) {
                        label = `#${slotIndex} ${Lang_Utils.getText(Lang_TextType.TextType.B1135)} ${campaignData.getCampaignId()}-${campaignData.getCampaignMapId()}`;
                    } else if (rlwData != null) {
                        label = `#${slotIndex} ${Lang_Utils.getText(Lang_TextType.TextType.RlwCampaign)} ${rlwData.getRlwCampaignId()}-${rlwData.getLevelId()}`;
                    } else {
                        label = `#${slotIndex} ${Lang_Utils.getMapReviewStatusText(status) ?? Lang_Constants.UndefinedError}`;
                    }
                }

                const mapName = (mapRawData
                    ? Lang_Utils.getLanguageText({ textArray : mapRawData.getMapNameArray() })
                    : "") || `(${Lang_Utils.getText(Lang_TextType.TextType.B0277)})`;

                let canPlay = false;
                if (mapRawData && openData.allowPlay) {
                    const err = await Maps_Utils_MapRawData.getErrorCode({
                        mapRawData                     : mapRawData,
                        allowRedundantWarEvents        : false,
                        allowRedundantMapSimpleDialogues : false,
                    });
                    canPlay = !err;
                }

                return {
                    slotIndex  : slotIndex,
                    mapRawData : mapRawData,
                    label      : label,
                    labelColor : getReviewStatusColor(status),
                    mapName    : mapName,
                    canPlay    : canPlay,
                };
            }),
        ).then(built => {
            if (!cancelled) {
                setSlots(built);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [openData, langTick]);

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

    const activeSlot = slots.find(s => s.slotIndex === selectedSlot) ?? null;

    const handleConfirmSlot = async (slotIndex: number): Promise<void> => {
        const data        = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
        const isEmptySlot = data?.mapRawData == null;
        if (openData.needNonEmptySlot && isEmptySlot) {
            FloatText.showLang(Lang_TextType.TextType.A0442);
            return;
        }

        const execute = (): void => {
            openData.callback(slotIndex);
            GamePanels_Manager.closePanel(config);
        };

        if (!openData.needConfirmOverwrite || isEmptySlot) {
            execute();
        } else {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0070),
                callback   : execute,
            });
        }
    };

    const handlePlaySlot = async (slotIndex: number): Promise<void> => {
        const data       = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
        const mapRawData = data?.mapRawData;
        if (!mapRawData) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            currentNumber        : 1,
            availableNumberArray : [1, 2],
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B0401),
            getNumberMainText    : num => {
                if (num === 1) {
                    return Lang_Utils.getText(Lang_TextType.TextType.B0325);
                }
                return Lang_Utils.getText(Lang_TextType.TextType.B0557);
            },
            callbackOnConfirm    : num => {
                if (num === 1) {
                    void Helpers_GameFlow.checkAndCreateSimulation(mapRawData, data?.gridMarkData);
                } else {
                    void Helpers_GameFlow.checkAndCreateMultiFreeWar(mapRawData);
                }
            },
        });
    };

    return (
        <TwModalPage
            isOpen={true}
            title={openData.getTitleText?.() ?? Lang_Utils.getText(Lang_TextType.TextType.B1256)}
            subtitle={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<FolderOpen className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            leftPaneClassName="w-full lg:w-[46%]"
            onClose={handleClose}
            onHelp={openData.getHelpText ? () => {
                const helpFunc = openData.getHelpText;
                if (helpFunc) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                        getContent : () => helpFunc(),
                    });
                }
            } : undefined}
            leftPane={(
                <div className="space-y-1.5">
                    {slots.map(slot => {
                        const isSelected = slot.slotIndex === selectedSlot;
                        return (
                            <div
                                key={slot.slotIndex}
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    if (isSelected) {
                                        void handleConfirmSlot(slot.slotIndex);
                                    } else {
                                        setSelectedSlot(slot.slotIndex);
                                    }
                                }}
                                onKeyDown={e => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        if (isSelected) {
                                            void handleConfirmSlot(slot.slotIndex);
                                        } else {
                                            setSelectedSlot(slot.slotIndex);
                                        }
                                    }
                                }}
                                className={`tw-chamfer-control w-full cursor-pointer text-left transition hover:brightness-110 ${isSelected ? "ring-1 ring-[var(--tw-accent-primary)]" : ""}`}
                                style={{ background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-center justify-between gap-2 px-3 py-2"
                                    style={{ backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-[11px] font-bold" style={{ color : slot.labelColor }}>
                                            {slot.label}
                                        </div>
                                        <div className="truncate text-xs font-medium" style={{ color : "var(--tw-text-primary)" }}>
                                            {slot.mapName}
                                        </div>
                                    </div>
                                    {slot.canPlay && (
                                        <TwButton
                                            size="sm"
                                            variant="secondary"
                                            icon={<Play className="h-3 w-3" />}
                                            onClick={e => {
                                                e.stopPropagation();
                                                void handlePlaySlot(slot.slotIndex);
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
                    <TwButton variant="primary" onClick={() => void handleConfirmSlot(selectedSlot)}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                    </TwButton>
                </div>
            )}
        >
            <div className="flex h-full min-h-[260px] flex-col gap-2">
                <MiniMapCanvas
                    className="min-h-[240px] flex-1 border border-[var(--tw-border-subtle)]"
                    emptyText={Lang_Utils.getText(Lang_TextType.TextType.B0278)}
                    mapInfo={(activeSlot?.mapRawData && gameConfig) ? {
                        mapRawData        : activeSlot.mapRawData,
                        gameConfig        : gameConfig,
                        overridingPlayers : null,
                    } : null}
                    onClick={activeSlot?.mapRawData && gameConfig ? () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonShowMapPanel, {
                            mapInfo : {
                                mapRawData        : activeSlot.mapRawData!,
                                gameConfig        : gameConfig,
                                overridingPlayers : null,
                            },
                        });
                    } : undefined}
                />
            </div>
        </TwModalPage>
    );
}
