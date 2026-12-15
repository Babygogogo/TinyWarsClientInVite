import { useEffect, useState, type ReactNode } from "react";
import { Save } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    SinglePlayerMode_Model_SpmModel,
    SinglePlayerWars_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseSingleSpmSaveSlotPanel,
    type Common_View_CommonInputPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { SerialWar } from "../../../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";
import { MiniMapCanvas } from "../../../components/MiniMapCanvas.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

interface SaveSlotItem {
    slotIndex : number;
    warData   : SerialWar | null;
    title     : string;
    timestamp : string;
    mapName   : string;
}

export function ReactCommonChooseSingleSpmSaveSlotPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleSpmSaveSlotPanel.OpenData>;
    openData : Common_View_CommonChooseSingleSpmSaveSlotPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [selectedSlot, setSelectedSlot] = useState<number>(() => openData?.currentSlotIndex ?? 0);
    const [slots, setSlots]               = useState<SaveSlotItem[]>([]);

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
        const maxSlots = SinglePlayerWars_Constants.Common.MaxSaveSlotCount;

        void Promise.all(
            Array.from({ length : maxSlots }, async (_, slotIndex): Promise<SaveSlotItem> => {
                const slotInfo = await SinglePlayerMode_Model_SpmModel.getSlotFullData(slotIndex);
                const warData  = slotInfo?.warData ?? null;
                if (!slotInfo || !warData) {
                    return {
                        slotIndex : slotIndex,
                        warData   : null,
                        title     : `#${slotIndex}`,
                        timestamp : "",
                        mapName   : "----",
                    };
                }
                const warTypeId = Helpers_ProtoSchema_WarSerialization_SerialWar.getWarTypeId(warData);
                const ts        = slotInfo.extraData?.getTimestamp();
                const mapName   = await SinglePlayerMode_Model_SpmModel.getSlotName(slotIndex);
                return {
                    slotIndex : slotIndex,
                    warData   : warData,
                    title     : `#${slotIndex} ${Lang_Utils.getWarTypeName(warTypeId) ?? ""}`,
                    timestamp : ts == null ? "" : Lang_Utils.getTimestampShortText(ts),
                    mapName   : mapName ?? "----",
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
        const slotData = await SinglePlayerMode_Model_SpmModel.getSlotFullData(slotIndex);
        if (slotData == null && openData.needNonEmptyData) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);

        const proceed = (): void => {
            if (!openData.needComment) {
                openData.callback(slotIndex, null);
                GamePanels_Manager.closePanel(config);
                return;
            }
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
                title        : Lang_Utils.getText(Lang_TextType.TextType.B0088),
                maxChars     : SinglePlayerWars_Constants.Common.MaxSaveSlotCommentLength,
                currentValue : "",
                tips         : Lang_Utils.getText(Lang_TextType.TextType.A0144),
                canBeEmpty   : true,
                charRestrict : null,
                callback     : (inputPanel: Common_View_CommonInputPanel.Panel) => {
                    openData.callback(slotIndex, inputPanel.getInputText());
                    GamePanels_Manager.closePanel(config);
                },
            });
        };

        if (!openData.needConfirmOverwrite || slotData == null) {
            proceed();
        } else {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0070),
                callback   : proceed,
            });
        }
    };

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0259)}
            subtitle={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<Save className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            leftPaneClassName="w-full lg:w-[46%]"
            onClose={handleClose}
            onHelp={openData.getHelpText ? () => {
                const text = openData.getHelpText?.();
                if (text) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                        getContent : () => text,
                    });
                }
            } : undefined}
            leftPane={(
                <div className="space-y-1.5">
                    {slots.map(slot => {
                        const isSelected = slot.slotIndex === selectedSlot;
                        return (
                            <button
                                key={slot.slotIndex}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    if (isSelected) {
                                        void handleConfirmSlot(slot.slotIndex);
                                    } else {
                                        setSelectedSlot(slot.slotIndex);
                                    }
                                }}
                                className={`tw-chamfer-control w-full cursor-pointer text-left transition hover:brightness-110 ${isSelected ? "ring-1 ring-[var(--tw-accent-primary)]" : ""}`}
                                style={{ background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner space-y-0.5 px-3 py-2"
                                    style={{ backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                                >
                                    <div className="flex items-center justify-between gap-2 text-[11px]">
                                        <span className="font-bold" style={{ color : "var(--tw-accent-primary)" }}>
                                            {slot.title}
                                        </span>
                                        <span className="font-mono tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                            {slot.timestamp}
                                        </span>
                                    </div>
                                    <div className="truncate text-xs font-medium" style={{ color : "var(--tw-text-primary)" }}>
                                        {slot.mapName}
                                    </div>
                                </div>
                            </button>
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
                    warInfo={activeSlot?.warData ? {
                        warData            : activeSlot.warData,
                        showInitialWarData : true,
                        overridingPlayers  : activeSlot.warData.getPlayerManager()?.getPlayers(),
                    } : null}
                    onClick={activeSlot?.warData ? () => {
                        const wd = activeSlot.warData!;
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonShowMapPanel, {
                            warInfo : {
                                warData            : wd,
                                showInitialWarData : true,
                                overridingPlayers  : wd.getPlayerManager()?.getPlayers(),
                            },
                        });
                    } : undefined}
                />
            </div>
        </TwModalPage>
    );
}
