import { useEffect, useState, type ReactNode } from "react";
import { ArrowDown, HelpCircle, Palette, RotateCcw } from "lucide-react";
import {
    FloatText,
    ForceSkins_Utils,
    GamePanels_Dict,
    GamePanels_Manager,
    HalfwayReplayWar_Model_HrwWar,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    ReplayWar_Model_RwWar,
    SinglePlayerWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type BaseWar_Model_War,
    type Common_View_CommonChooseOverridingSkinIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { SpmWarSaveSlotExtraData } from "../../../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import { SkinCircleIcon } from "../../../components/GameSprites.tsx";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

function isSameSkinArray(arr1: number[], arr2: number[]): boolean {
    if (arr1.length !== arr2.length) {
        return false;
    }
    return arr1.every((v, idx) => v === arr2[idx]);
}

function saveOverridingSkinIds(war: BaseWar_Model_War.War, revisedArray: number[] | undefined): void {
    if ((war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) || (war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar)) {
        const warId = war.getWarId();
        if (warId != null) {
            LocalData_Storage.setMpwOverridingSkinIdArray(warId, revisedArray);
        }
    } else if (war instanceof ReplayWar_Model_RwWar.RwWar) {
        const replayId = war.getReplayId();
        if (replayId != null) {
            LocalData_Storage.setRwOverridingSkinIdArray(replayId, revisedArray);
        }
    } else if (war instanceof SinglePlayerWars_War.War) {
        const extraData = war.getSaveSlotExtraData();
        if (extraData) {
            extraData.setOverridingSkinIdArray(revisedArray ?? []);
        } else {
            war.setSaveSlotExtraData(SpmWarSaveSlotExtraData.fromJson({
                overridingSkinIdArray : revisedArray ?? [],
            }));
        }
    }
}

export function ReactCommonChooseOverridingSkinIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseOverridingSkinIdPanel.OpenData>;
    openData : Common_View_CommonChooseOverridingSkinIdPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [targetSkins, setTargetSkins] = useState<number[]>(() => {
        if (!openData) {
            return [];
        }
        return ForceSkins_Utils.getRevisedOverridingSkinIdArray(openData.war)
            ?? ForceSkins_Utils.getOriginSkinIdArray(openData.war, false);
    });

    useEffect(() => {
        if (openData) {
            setTargetSkins(
                ForceSkins_Utils.getRevisedOverridingSkinIdArray(openData.war)
                ?? ForceSkins_Utils.getOriginSkinIdArray(openData.war, false),
            );
        }
    }, [openData]);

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

    const war         = openData.war;
    const originSkins = ForceSkins_Utils.getOriginSkinIdArray(war, false);

    const handleConfirm = (): void => {
        if (war.getActionPlanner()?.checkIsStateRequesting()) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        const revisedArray = isSameSkinArray(originSkins, targetSkins) ? undefined : targetSkins;
        saveOverridingSkinIds(war, revisedArray);
        war.getTileMap().forEachTile(t => t.flushDataToView());
        Notifications_Dispatcher.dispatch("BwOverridingSkinIdChanged", { war : war });
        openData.callback?.(revisedArray);
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0609)}
            icon={<Palette className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-2xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<HelpCircle className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0951),
                                });
                            }}
                        />
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<RotateCcw className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setTargetSkins(ForceSkins_Utils.getOriginSkinIdArray(war, false));
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0543)}
                        </TwButton>
                    </div>
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold" style={{ color : "var(--tw-text-muted)" }}>
                    <span>{Lang_Utils.getText(Lang_TextType.TextType.B0543)}</span>
                    <span>{Lang_Utils.getText(Lang_TextType.TextType.B1388)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {originSkins.map((originSkinId, idx) => {
                        const playerIndex  = idx + 1;
                        const targetSkinId = targetSkins[idx] ?? originSkinId;
                        return (
                            <button
                                key={playerIndex}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleSkinIdPanel, {
                                        availableSkinIdArray : ForceSkins_Utils.getAllSkinIdArray(false),
                                        currentSkinId        : targetSkinId,
                                        callback             : nextSkin => {
                                            setTargetSkins(prev => {
                                                const copy = prev.concat();
                                                copy[idx] = nextSkin;
                                                return copy;
                                            });
                                        },
                                    });
                                }}
                                className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                                style={{ background : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex flex-col items-center gap-2 p-3"
                                    style={{ backgroundColor : "var(--tw-bg-elevated)" }}
                                >
                                    <span className="font-mono text-xs font-bold" style={{ color : "var(--tw-text-secondary)" }}>
                                        P{playerIndex}
                                    </span>
                                    <SkinCircleIcon skinId={originSkinId} isSelected={true} size={26} />
                                    <ArrowDown className="h-3.5 w-3.5 opacity-60" style={{ color : "var(--tw-text-muted)" }} />
                                    <SkinCircleIcon skinId={targetSkinId} isSelected={true} size={28} />
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>
        </TwModalFrame>
    );
}
