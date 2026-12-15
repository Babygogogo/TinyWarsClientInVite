import { useEffect, useState, type ReactNode } from "react";
import { Edit3, Film, Map as MapIcon, Play, RotateCw, Star, User } from "lucide-react";
import {
    AuxiliaryTypes_MapSize,
    AuxiliaryTypes_ReplayFilter,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Geometries_Constants,
    Geometries_Utils_BoardViewTransform,
    Helpers_GameFlow,
    Helpers_Misc,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    Maps_Constants,
    Maps_Utils_MapRawData,
    NormalMap_Model_NormalMapModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Users_Model,
    Users_Proxy,
    type Common_View_CommonShowMapPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { MapRawData } from "../../../../proto/schema/CommonProto/Map/MapRawData.ts";
import { MiniMapCanvas } from "../../../components/MiniMapCanvas.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../../hooks/useNotify.tsx";

async function generateRevisedMapRawData(openData: Common_View_CommonShowMapPanel.OpenData): Promise<MapRawData | null> {
    if (openData.mapInfo) {
        return openData.mapInfo.mapRawData.clone();
    }
    if (openData.warInfo) {
        const warData                = openData.warInfo.warData.clone();
        const normalMapId            = Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(warData);
        const mapRawData             = normalMapId == null ? null : await NormalMap_Model_NormalMapModel.getRawData(normalMapId);
        const instanceWarRule        = warData.getSettingsForCommon()?.getInstanceWarRule();
        const warEventFullData       = instanceWarRule?.getWarEventFullData();
        const mapSimpleDialogueArray = instanceWarRule?.getMapSimpleDialogueArray();
        const field                  = warData.getField();
        const tileMap                = field?.getTileMap();
        const unitMap                = field?.getUnitMap();
        const mapSize                = AuxiliaryTypes_MapSize.MapSize.createWithSerialTileMap(tileMap);
        const timestamp              = Timer_TimerModel.getServerTimestamp();

        return MapRawData.fromJson({
            normalMapId           : null,
            designerName          : mapRawData?.getDesignerName(),
            designerUserId        : mapRawData?.getDesignerUserId(),
            mapNameArray          : mapRawData?.getMapNameArray().map(v => v.toJson()) ?? [],
            mapWidth              : mapSize.getWidth(),
            mapHeight             : mapSize.getHeight(),
            playersCountUnneutral : (warData.getPlayerManager()?.getPlayers()?.length ?? 0) - 1,
            modifiedTime          : timestamp,
            campaignMapData       : null,
            rogueLikeMapData      : null,
            tileDataArray         : tileMap?.getTiles().map(v => v.toJson()) ?? [],
            unitDataArray         : unitMap?.getUnits().map(v => v.toJson()) ?? [],
            templateWarRuleArray  : [{
                warEventIdArray          : warEventFullData?.getEventArray()?.map(v => v.getEventId()) ?? [],
                ruleAvailability         : null,
                ruleId                   : 0,
                warRuleCommonData        : instanceWarRule?.getWarRuleCommonData()?.toJson(),
                ruleNameArray            : instanceWarRule?.getRuleNameArray().map(v => v.toJson()) ?? [],
                lastModifiedTimestamp    : timestamp,
                mapSimpleDialogueIdArray : mapSimpleDialogueArray?.map(v => v.getDialogueId()) ?? [],
                taskObjectiveIdArray     : [],
            }],
            warEventFullData       : warEventFullData?.toJson(),
            taskObjectiveFullData  : instanceWarRule?.getTaskObjectiveFullData()?.toJson(),
            mapExtraText           : mapRawData?.getMapExtraText()?.toJson(),
            mapTagIdFlags          : mapRawData?.getMapTagIdFlags(),
            mapSimpleDialogueArray : mapSimpleDialogueArray?.map(v => v.toJson()) ?? [],
            tileCustomNameArray    : tileMap?.getTileCustomNameArray().map(v => v.toJson()) ?? [],
            unitCustomNameArray    : unitMap?.getUnitCustomNameArray().map(v => v.toJson()) ?? [],
        });
    }
    return null;
}

export function ReactCommonShowMapPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonShowMapPanel.OpenData>;
    openData : Common_View_CommonShowMapPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [revisedMap, setRevisedMap]     = useState<MapRawData | null>(null);
    const [canPlay, setCanPlay]           = useState(false);
    const [transformId, setTransformId]   = useState<Geometries_Constants.BoardViewTransformId>(
        Geometries_Constants.BoardViewTransformId.Identity,
    );
    const [, setRatingRev]                = useState(0);

    useEffect(() => {
        setTransformId(Geometries_Constants.BoardViewTransformId.Identity);
        if (!openData) {
            setRevisedMap(null);
            setCanPlay(false);
            return;
        }
        let cancelled = false;
        void (async () => {
            const raw = await generateRevisedMapRawData(openData);
            const ok  = raw != null && !(await Maps_Utils_MapRawData.getErrorCode({
                mapRawData                       : raw,
                allowRedundantWarEvents          : false,
                allowRedundantMapSimpleDialogues : false,
            }));
            if (!cancelled) {
                setRevisedMap(raw);
                setCanPlay(ok);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [openData]);

    useNotify("MsgUserSetMapRating", () => setRatingRev(v => v + 1));

    useNotify("MsgMeSubmitNormalMap", e => {
        if (!openData) {
            return;
        }
        const slotIndex = Helpers_Misc.getExisted(e.data).msg.getSlotIndex() ?? 0;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0872),
            callback   : async () => {
                const mapEditorData             = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
                const srcNormalMapIdForAddEvent = mapEditorData?.srcNormalMapIdForAddEvent ?? null;
                const enterEditor = (): void => {
                    Helpers_GameFlow.gotoMapEditorWar({
                        mapRawData                : mapEditorData?.mapRawData,
                        slotIndex                 : slotIndex,
                        isReview                  : false,
                        srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                        gridMarkData              : mapEditorData?.gridMarkData,
                    });
                };
                if (srcNormalMapIdForAddEvent == null) {
                    enterEditor();
                } else {
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                        getContent : () => Lang_Utils.getText(Lang_TextType.TextType.R0015),
                        callback   : enterEditor,
                    });
                }
            },
        });
    });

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

    let titleText = "";
    if (openData.mapInfo) {
        const raw              = openData.mapInfo.mapRawData;
        const campaignMapData  = raw.getCampaignMapData();
        const rogueLikeMapData = raw.getRogueLikeMapData();
        const mapName          = Lang_Utils.getLanguageText({ textArray : raw.getMapNameArray() }) ?? "----";
        if (campaignMapData) {
            titleText = `${Lang_Utils.getText(Lang_TextType.TextType.B1135)} #${campaignMapData.getCampaignId()}-${campaignMapData.getCampaignMapId()} ${mapName}`;
        } else if (rogueLikeMapData) {
            titleText = `${Lang_Utils.getText(Lang_TextType.TextType.RlwCampaign)} #${rogueLikeMapData.getRlwCampaignId()}-${rogueLikeMapData.getLevelId()} ${mapName}`;
        } else {
            titleText = `#${raw.getNormalMapId()} ${mapName}`;
        }
    }

    const normalMapId    = revisedMap?.getNormalMapId() ?? null;
    const designerUserId = revisedMap?.getDesignerUserId() ?? null;
    const myRating       = normalMapId == null ? null : Users_Model.getMapRating(normalMapId);

    const handlePlay = async (): Promise<void> => {
        if (!revisedMap || await Maps_Utils_MapRawData.getErrorCode({
            mapRawData                       : revisedMap,
            allowRedundantWarEvents          : false,
            allowRedundantMapSimpleDialogues : false,
        })) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            availableNumberArray : [1, 2],
            currentNumber        : 1,
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B0401),
            getNumberMainText    : num => Lang_Utils.getText(num === 1 ? Lang_TextType.TextType.B0325 : Lang_TextType.TextType.B0557),
            callbackOnConfirm    : num => {
                if (num === 1) {
                    void Helpers_GameFlow.checkAndCreateSimulation(revisedMap, null);
                } else {
                    void Helpers_GameFlow.checkAndCreateMultiFreeWar(revisedMap);
                }
            },
        });
    };

    const handleEdit = (): void => {
        const cloned = revisedMap?.clone();
        if (!cloned) {
            FloatText.showLang(Lang_TextType.TextType.A0871);
            return;
        }
        for (const rule of cloned.getTemplateWarRuleArray()) {
            rule.getRuleAvailability()?.setCanMrw(false);
        }
        cloned.setCampaignMapData(null);
        cloned.setRogueLikeMapData(null);

        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonChooseSingleMapEditorSlotPanel);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleMapEditorSlotPanel, {
            currentSlotIndex     : 0,
            needConfirmOverwrite : true,
            needNonEmptySlot     : false,
            getHelpText          : null,
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B1454),
            callback             : slotIndex => MapEditor_Models_MeProxy.reqMeSubmitNormalMap({
                slotIndex                 : slotIndex,
                mapRawData                : cloned,
                needReview                : false,
                srcNormalMapIdForAddEvent : null,
                gridMarkData              : null,
            }),
        });
    };

    return (
        <TwModalPage
            isOpen={true}
            title={titleText || Lang_Utils.getText(Lang_TextType.TextType.B0225)}
            icon={<MapIcon className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-6xl"
            heightClass="h-[88vh]"
            onClose={handleClose}
            headerRight={(
                <div className="flex flex-wrap items-center gap-1.5">
                    {canPlay && (
                        <TwButton
                            size="sm"
                            variant="primary"
                            icon={<Play className="h-3.5 w-3.5" />}
                            onClick={() => void handlePlay()}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0401)}
                        </TwButton>
                    )}
                    {designerUserId != null && (
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<User className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, {
                                    userId : designerUserId,
                                });
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0251)}
                        </TwButton>
                    )}
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Edit3 className="h-3.5 w-3.5" />}
                        onClick={handleEdit}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0243)}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<RotateCw className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setTransformId(prev => Geometries_Utils_BoardViewTransform.rotateClockwise90(prev));
                        }}
                    />
                </div>
            )}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        {normalMapId != null && (
                            <>
                                <TwButton
                                    size="sm"
                                    variant="secondary"
                                    icon={<Film className="h-3.5 w-3.5" />}
                                    onClick={() => {
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                                            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0952),
                                            callback   : () => Helpers_GameFlow.gotoRwReplayListPanel({
                                                usePreviousFilter    : false,
                                                usePreviousPageIndex : false,
                                                filter               : new AuxiliaryTypes_ReplayFilter.ReplayFilter({
                                                    normalMapId : normalMapId,
                                                }),
                                            }),
                                        });
                                    }}
                                >
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0710)}
                                </TwButton>
                                <TwButton
                                    size="sm"
                                    variant="secondary"
                                    icon={<Star className="h-3.5 w-3.5" />}
                                    onClick={() => {
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0363),
                                            currentValue : Users_Model.getMapRating(normalMapId) || 0,
                                            minValue     : Maps_Constants.Common.MinRating,
                                            maxValue     : Maps_Constants.Common.MaxRating,
                                            getHelpText  : () => Lang_Utils.getText(Lang_TextType.TextType.A0238),
                                            callback     : value => {
                                                Users_Proxy.reqUserSetMapRating(normalMapId, value);
                                            },
                                        });
                                    }}
                                >
                                    {`${Lang_Utils.getText(Lang_TextType.TextType.B0363)}: ${myRating ?? "--"}`}
                                </TwButton>
                            </>
                        )}
                    </div>
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            <MiniMapCanvas
                className="h-full min-h-[300px] w-full flex-1 border border-[var(--tw-border-subtle)]"
                emptyText={Lang_Utils.getText(Lang_TextType.TextType.B0278)}
                mapInfo={openData.mapInfo ?? null}
                warInfo={openData.warInfo ?? null}
                boardViewTransformId={transformId}
                interactive={true}
            />
        </TwModalPage>
    );
}
