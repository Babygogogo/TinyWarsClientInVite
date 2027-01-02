import { useEffect, useState } from "react";
import {
    Calculator,
    Eye,
    FilePenLine,
    Flag,
    Grid2X2Check,
    Handshake,
    Palette,
    RotateCw,
    Sparkles,
    Star,
    Trash2,
    XCircle,
} from "lucide-react";
import {
    Lang_TextType,
    Lang_Utils,
    Maps_Constants,
    Notifications_Dispatcher,
    RogueLike_War,
    SinglePlayerMode_Model_SpmProxy,
    UiBridges_AppUiBridge,
    Users_Model,
    Users_Proxy,
    type Notifications_Mapping,
} from "../../../internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import type { WarAdvancedMenuDialogEntry } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";
import {
    checkCanDoWarMenuAction,
    handleSubmitNormalMapSuccess,
    triggerDeleteUnitOnCursor,
    triggerEditMapFromWar,
    triggerFreeModeFromWar,
    triggerSurrender,
    triggerVoteForDraw,
} from "./warMenuActions.ts";

export interface WarAdvancedMenuModalProps {
    readonly entry: WarAdvancedMenuDialogEntry;
    readonly onClose: () => void;
}

export function WarAdvancedMenuModal({ entry, onClose }: WarAdvancedMenuModalProps) {
    const { t, languageType } = useLang();
    const [revision, setRevision] = useState(0);
    void languageType;
    void revision;

    const isMpw = entry.kind === "MpwWarAdvancedMenuPanel";
    const war = entry.war;

    useEffect(() => {
        const listeners: Array<Parameters<typeof Notifications_Dispatcher.addEventListeners>[0][number]> = [
            {
                type: "UnitAndTileTextureVersionChanged",
                callback: () => setRevision(prev => prev + 1),
            },
            {
                type: "UserSettingsOpacitySettingsChanged",
                callback: () => setRevision(prev => prev + 1),
            },
            {
                type: "MsgUserSetMapRating",
                callback: () => setRevision(prev => prev + 1),
            },
            {
                type: "MsgMeSubmitNormalMap",
                callback: (data: Notifications_Mapping.Mapping["MsgMeSubmitNormalMap"]) => {
                    handleSubmitNormalMapSuccess(data);
                },
            },
        ];
        if (!isMpw) {
            listeners.push({
                type: "MsgSpmDeleteWarSaveSlot",
                callback: () => {
                    UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0141));
                },
            });
        }
        return Notifications_Dispatcher.addEventListeners(listeners, null);
    }, [isMpw]);

    const handleMapRating = (): void => {
        const normalMapId = war.getNormalMapId();
        if (normalMapId == null) {
            return;
        }
        UiBridges_AppUiBridge.inputInteger({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0363),
            currentValue: Users_Model.getMapRating(normalMapId) || 0,
            minValue: Maps_Constants.Common.MinRating,
            maxValue: Maps_Constants.Common.MaxRating,
            getHelpText: isMpw ? () => Lang_Utils.getText(Lang_TextType.TextType.A0238) : undefined,
            callback: value => {
                Users_Proxy.reqUserSetMapRating(normalMapId, value);
            },
        });
    };

    const handleDeleteSpwSave = (): void => {
        if (entry.kind !== "SpwWarAdvancedMenuPanel") {
            return;
        }
        if (!checkCanDoWarMenuAction(entry.war)) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }
        const saveSlotIndex = entry.war.getSaveSlotIndex();
        if (saveSlotIndex == null) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0929);
            return;
        }
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0140),
            callback: () => {
                SinglePlayerMode_Model_SpmProxy.reqSpmDeleteWarSaveSlot(saveSlotIndex);
            },
        });
    };

    const buttonClass = "justify-start whitespace-normal text-left leading-snug h-auto min-h-[var(--tw-control-height-md)] py-2";
    const normalMapId = war.getNormalMapId();
    const showMarkGrid = (!isMpw) || (entry.war.getPlayerLoggedIn() != null);
    const showDeleteGame = (!isMpw) && (!(entry.war instanceof RogueLike_War.War));
    const showCustomCounter = war.getWarEventManager().checkIsCustomCounterRelevant();
    const unitOpacity = Users_Model.getSelfSettingsOpacitySettings()?.getUnitOpacity() ?? 100;
    const hasOngoingDrawVote = war.getDrawVoteManager().checkHasOngoingVote();

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId={entry.kind}
            zClassName={WAR_DIALOG_Z_BASE}
            size="md"
            title={t(Lang_TextType.TextType.B0155)}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        data-war-adv-action="draw"
                        leftIcon={<Handshake className="size-4 shrink-0" aria-hidden="true" />}
                        onClick={() => triggerVoteForDraw(war, isMpw, onClose)}
                    >
                        {hasOngoingDrawVote
                            ? t(Lang_TextType.TextType.B0841)
                            : t(Lang_TextType.TextType.B0690)}
                    </Button>
                    <Button
                        type="button"
                        variant="danger"
                        data-war-adv-action="surrender"
                        leftIcon={<Flag className="size-4 shrink-0" aria-hidden="true" />}
                        onClick={() => triggerSurrender(war, isMpw, onClose)}
                    >
                        {t(Lang_TextType.TextType.B0055)}
                    </Button>
                </div>
            )}
        >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                    type="button"
                    variant="secondary"
                    data-war-adv-action="freeMode"
                    leftIcon={<Sparkles className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                    onClick={() => triggerFreeModeFromWar(war, true)}
                    className={buttonClass}
                >
                    {t(Lang_TextType.TextType.B1285)}
                </Button>
                <Button
                    type="button"
                    variant="secondary"
                    data-war-adv-action="overrideSkin"
                    leftIcon={<Palette className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                    onClick={() => {
                        void openPanelOrLegacyUnsafe("CommonChooseOverridingSkinIdPanel", { war });
                    }}
                    className={buttonClass}
                >
                    {t(Lang_TextType.TextType.B0609)}
                </Button>
                <Button
                    type="button"
                    variant="secondary"
                    data-war-adv-action="rotation"
                    leftIcon={<RotateCw className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                    onClick={() => {
                        void openPanelOrLegacy("BwBoardTransformPanel", { war });
                        onClose();
                    }}
                    className={buttonClass}
                >
                    {t(Lang_TextType.TextType.B1482)}
                </Button>
                <Button
                    type="button"
                    variant="secondary"
                    data-war-adv-action="deleteUnit"
                    leftIcon={<XCircle className="size-4 shrink-0 text-status-error" aria-hidden="true" />}
                    onClick={() => triggerDeleteUnitOnCursor(war, isMpw)}
                    className={buttonClass}
                >
                    {t(Lang_TextType.TextType.B0081)}
                </Button>
                {showDeleteGame && (
                    <Button
                        type="button"
                        variant="secondary"
                        data-war-adv-action="deleteGame"
                        leftIcon={<Trash2 className="size-4 shrink-0 text-status-error" aria-hidden="true" />}
                        onClick={handleDeleteSpwSave}
                        className={buttonClass}
                    >
                        {t(Lang_TextType.TextType.B0420)}
                    </Button>
                )}
                <Button
                    type="button"
                    variant="secondary"
                    data-war-adv-action="unitOpacity"
                    leftIcon={<Eye className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                    onClick={() => {
                        Users_Model.reqTickSelfSettingsUnitOpacity();
                        setRevision(prev => prev + 1);
                    }}
                    className={buttonClass}
                >
                    {`${t(Lang_TextType.TextType.B0747)}: ${unitOpacity}%`}
                </Button>
                {showMarkGrid && (
                    <Button
                        type="button"
                        variant="secondary"
                        data-war-adv-action="markGrid"
                        leftIcon={<Grid2X2Check className="size-4 shrink-0 text-focus-ring" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("BwMarkGridPanel", { war });
                            onClose();
                        }}
                        className={buttonClass}
                    >
                        {t(Lang_TextType.TextType.B1108)}
                    </Button>
                )}
                <Button
                    type="button"
                    variant="secondary"
                    data-war-adv-action="editMap"
                    leftIcon={<FilePenLine className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                    onClick={() => triggerEditMapFromWar(war)}
                    className={buttonClass}
                >
                    {t(Lang_TextType.TextType.B0458)}
                </Button>
                {normalMapId != null && (
                    <Button
                        type="button"
                        variant="secondary"
                        data-war-adv-action="mapRating"
                        leftIcon={<Star className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                        onClick={handleMapRating}
                        className={buttonClass}
                    >
                        {`${t(Lang_TextType.TextType.B0804)}: ${Users_Model.getMapRating(normalMapId) ?? "--"}`}
                    </Button>
                )}
                {showCustomCounter && (
                    <Button
                        type="button"
                        variant="secondary"
                        data-war-adv-action="customCounter"
                        leftIcon={<Calculator className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacyUnsafe("BwCustomCounterListPanel", { war });
                        }}
                        className={buttonClass}
                    >
                        {t(Lang_TextType.TextType.B1143)}
                    </Button>
                )}
            </div>
        </WarDialogOverlay>
    );
}
