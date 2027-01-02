import { useEffect, useState } from "react";
import {
    Calculator,
    Download,
    Eye,
    FastForward,
    FilePenLine,
    Heart,
    Home,
    ListTodo,
    MessageSquareText,
    Palette,
    RefreshCw,
    RotateCw,
    Save,
    Settings,
    SlidersHorizontal,
    Sparkles,
    Star,
    Upload,
} from "lucide-react";
import {
    Campaigns_Mains_Gateway,
    Helpers_GameFlow,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    MultiPlayerWar_Model_MpwModel,
    MultiPlayerWar_Model_MpwProxy,
    Notifications_Dispatcher,
    ReplayWar_Model_RwModel,
    ReplayWar_Model_RwProxy,
    ReplayWars_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_War,
    SinglePlayerMode_Model_SpmModel,
    SinglePlayerMode_Model_SpmProxy,
    UiBridges_AppUiBridge,
    Users_Model,
    Users_Proxy,
    Utils_ClientErrorCode,
    WarTypes_Constants,
    Wars_Constants,
    WatchWar_Model_WwModel,
    type Notifications_Mapping,
} from "../../../internal.ts";
import { SpmWarSaveSlotExtraData } from "../../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import type { WarMenuDialogEntry } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import {
    getOverlayHeaderActionButtonClassName,
    getOverlayHeaderIconButtonClassName,
} from "../../primitives/OverlayChrome.tsx";
import { cn } from "../../utils/cn.ts";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";
import {
    checkCanDoWarMenuAction,
    handleSubmitNormalMapSuccess,
    openMapSimpleDialogueFromMenu,
    triggerEditMapFromWar,
    triggerFreeModeFromWar,
    triggerSimulationFromWar,
} from "./warMenuActions.ts";

export interface WarMenuModalProps {
    readonly entry: WarMenuDialogEntry;
    readonly onClose: () => void;
}

export function WarMenuModal({ entry, onClose }: WarMenuModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    void languageType;

    const [spectateRed, setSpectateRed] = useState(false);
    const [warListRed, setWarListRed] = useState(false);
    const [replayRating, setReplayRating] = useState<number | null>(null);
    const [favoriteRevision, setFavoriteRevision] = useState(0);
    void favoriteRevision;

    const mpwWarId = entry.kind === "MpwWarMenuPanel" ? entry.war.getWarId() : null;
    const replayId = entry.kind === "RwWarMenuPanel" ? entry.war.getReplayId() : null;

    useEffect(() => {
        if (entry.kind !== "MpwWarMenuPanel") {
            return;
        }
        let cancelled = false;
        const refreshSpectate = async (): Promise<void> => {
            if (mpwWarId == null) {
                return;
            }
            const info = await WatchWar_Model_WwModel.getWatchIncomingInfo(mpwWarId);
            if (!cancelled) {
                setSpectateRed(Boolean(info?.getRequestSrcUserIdArray()?.length));
            }
        };
        const refreshWarList = async (): Promise<void> => {
            const isRed = await MultiPlayerWar_Model_MpwModel.checkIsRedForAllMyWars([mpwWarId ?? 0]);
            if (!cancelled) {
                setWarListRed(isRed);
            }
        };
        void refreshSpectate();
        void refreshWarList();

        const unsub = Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "LobbyBadgeUpdated",
                    callback: () => {
                        void refreshWarList();
                    },
                },
                {
                    type: "MsgMpwWatchGetIncomingInfo",
                    callback: () => {
                        void refreshSpectate();
                    },
                },
            ],
            null,
        );
        return () => {
            cancelled = true;
            unsub();
        };
    }, [entry.kind, mpwWarId]);

    useEffect(() => {
        if (entry.kind !== "RwWarMenuPanel") {
            return;
        }
        let cancelled = false;
        const refreshRating = async (): Promise<void> => {
            if (replayId == null) {
                return;
            }
            const rating = await ReplayWar_Model_RwModel.getReplaySelfRating(replayId);
            if (!cancelled) {
                setReplayRating(rating ?? null);
            }
        };
        void refreshRating();

        const unsub = Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "MsgReplaySetSelfRating",
                    callback: () => {
                        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.OperationSucceeded));
                        void refreshRating();
                    },
                },
                {
                    type: "MsgUserModifyFavoriteReplayIdArray",
                    callback: () => {
                        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.OperationSucceeded));
                        setFavoriteRevision(prev => prev + 1);
                    },
                },
                {
                    type: "MsgMeSubmitNormalMap",
                    callback: (data: Notifications_Mapping.Mapping["MsgMeSubmitNormalMap"]) => {
                        handleSubmitNormalMapSuccess(data);
                    },
                },
            ],
            null,
        );
        return () => {
            cancelled = true;
            unsub();
        };
    }, [entry.kind, replayId]);

    const handleOpenCalculator = (): void => {
        void openPanelOrLegacy("CommonDamageCalculatorPanel", {
            war: entry.war,
            needReviseWeaponType: true,
            data: null,
        });
        onClose();
    };

    const handleOpenSettings = (): void => {
        void openPanelOrLegacy("UserSettingsPanel");
    };

    const handleGotoLobby = (): void => {
        if (((entry.kind === "MpwWarMenuPanel") || (entry.kind === "SpwWarMenuPanel")) && !checkCanDoWarMenuAction(entry.war)) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }
        UiBridges_AppUiBridge.showConfirm({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0054),
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0025),
            callback: () => Helpers_GameFlow.gotoLobby(),
        });
    };

    const handleSpwSaveGame = async (): Promise<void> => {
        if (entry.kind !== "SpwWarMenuPanel") {
            return;
        }
        const war = entry.war;
        if (!checkCanDoWarMenuAction(war)) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        if (war instanceof RogueLike_War.War) {
            UiBridges_AppUiBridge.showConfirm({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RlwSaveWar),
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0071),
                callback: () => RogueLike_Mains_Gateway.reqRlwSaveWar(war, war.getSaveSlotExtraData()),
            });
            return;
        }

        if (war.getSaveSlotIndex() == null) {
            const currentSlotIndex = await SinglePlayerMode_Model_SpmModel.getAvailableSlotIndex();
            void openPanelOrLegacy("CommonChooseSingleSpmSaveSlotPanel", {
                currentSlotIndex,
                needComment: true,
                needConfirmOverwrite: true,
                callback: (slotIndex, comment) => {
                    const saveSlotExtraData = war.getSaveSlotExtraData();
                    SinglePlayerMode_Model_SpmProxy.reqSpmCreateSfw({
                        slotIndex,
                        slotExtraData: SpmWarSaveSlotExtraData.fromJson({
                            slotComment: comment,
                            mpwWarId: saveSlotExtraData.getMpwWarId(),
                            overridingSkinIdArray: [],
                            gridMarkData: saveSlotExtraData.getGridMarkData()?.toJson(),
                        }),
                        warData: war.serializeForCreateSfw(),
                    });
                },
            });
            return;
        }

        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0071),
            callback: () => {
                const warType = war.getWarType();
                if ((warType === WarTypes_Constants.WarTypeId.ScwFog) || (warType === WarTypes_Constants.WarTypeId.ScwStd)) {
                    SinglePlayerMode_Model_SpmProxy.reqSpmSaveScw(war);
                } else if ((warType === WarTypes_Constants.WarTypeId.SfwFog) || (warType === WarTypes_Constants.WarTypeId.SfwStd)) {
                    SinglePlayerMode_Model_SpmProxy.reqSpmSaveSfw(war);
                } else if ((warType === WarTypes_Constants.WarTypeId.SrwFog) || (warType === WarTypes_Constants.WarTypeId.SrwStd)) {
                    SinglePlayerMode_Model_SpmProxy.reqSpmSaveSrw(war);
                } else if ((warType === WarTypes_Constants.WarTypeId.CampFog) || (warType === WarTypes_Constants.WarTypeId.CampStd)) {
                    Campaigns_Mains_Gateway.reqCampaignSaveWar(war);
                } else {
                    throw Helpers_Misc.newError(
                        `Invalid warType: ${warType}`,
                        Utils_ClientErrorCode.ClientErrorCode.SpwWarMenuPanel_OnTOuchedBtnSaveGame_00,
                    );
                }
            },
        });
    };

    const handleSpwLoadGame = async (): Promise<void> => {
        if (entry.kind !== "SpwWarMenuPanel") {
            return;
        }
        const war = entry.war;
        if (!checkCanDoWarMenuAction(war)) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
            return;
        }

        if (war instanceof RogueLike_War.War) {
            const save = await RogueLike_Mains_Provider.getUserSave();
            const worldSave = save?.worldSave ?? null;
            const warSave = save?.warSave ?? null;
            if (RogueLike_Mains_Provider.checkHasValidWarSave(worldSave, warSave) && (warSave != null)) {
                UiBridges_AppUiBridge.showConfirm({
                    getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0261),
                    getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0072),
                    getTextForConfirm: () => Lang_Utils.getText(Lang_TextType.TextType.RlwLoadWarSave),
                    getTextForCancel: () => Lang_Utils.getText(Lang_TextType.TextType.RlwRestartLevel),
                    showButtonClose: true,
                    callback: () => {
                        void Helpers_GameFlow.gotoSinglePlayerWar({
                            slotIndex: null,
                            warData: RogueLike_Mains_Provider.decodeWarSaveData(warSave),
                            slotExtraData: warSave.getExtraData() ?? null,
                            overridingBgmCode: war.getOverridingBgmCode(),
                        });
                    },
                    callbackOnCancel: () => {
                        UiBridges_AppUiBridge.showConfirm({
                            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RlwRestartLevel),
                            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A1040),
                            callback: () => Helpers_GameFlow.gotoRlwCampPanel(),
                        });
                    },
                });
            } else {
                UiBridges_AppUiBridge.showConfirm({
                    getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RlwRestartLevel),
                    getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A1040),
                    callback: () => Helpers_GameFlow.gotoRlwCampPanel(),
                });
            }
            return;
        }

        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0072),
            callback: () => {
                void openPanelOrLegacy("CommonChooseSingleSpmSaveSlotPanel", {
                    currentSlotIndex: war.getSaveSlotIndex() ?? 0,
                    needComment: false,
                    needConfirmOverwrite: false,
                    needNonEmptyData: true,
                    callback: async slotIndex => {
                        const slotInfo = await SinglePlayerMode_Model_SpmModel.getSlotFullData(slotIndex);
                        if (slotInfo != null) {
                            void Helpers_GameFlow.gotoSinglePlayerWar({
                                slotIndex,
                                warData: slotInfo.warData,
                                slotExtraData: slotInfo.extraData,
                            });
                        }
                    },
                });
            },
        });
    };

    const handleRwRate = async (): Promise<void> => {
        if (entry.kind !== "RwWarMenuPanel") {
            return;
        }
        const war = entry.war;
        const currentValue = (await ReplayWar_Model_RwModel.getReplaySelfRating(war.getReplayId())) ?? 5;
        UiBridges_AppUiBridge.inputInteger({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0365),
            currentValue,
            minValue: ReplayWars_Constants.Common.MinRating,
            maxValue: ReplayWars_Constants.Common.MaxRating,
            callback: value => {
                ReplayWar_Model_RwProxy.reqReplaySetSelfRating(war.getReplayId(), value);
            },
        });
    };

    const handleRwFavorite = (): void => {
        if (entry.kind !== "RwWarMenuPanel") {
            return;
        }
        const targetReplayId = entry.war.getReplayId();
        if (targetReplayId == null) {
            return;
        }
        if (Users_Model.checkIsFavoriteReplayId(targetReplayId)) {
            Users_Proxy.reqUserModifyFavoriteReplayIdArray([], [targetReplayId]);
        } else {
            Users_Proxy.reqUserModifyFavoriteReplayIdArray([targetReplayId], []);
        }
    };

    const renderActionButtonClass = "justify-start whitespace-normal text-left leading-snug h-auto min-h-[var(--tw-control-height-md)] py-2";

    const hasDialogueEntry = ((entry.kind === "MpwWarMenuPanel") || (entry.kind === "SpwWarMenuPanel"))
        && (
            (entry.war.getInstanceWarRule().getMapSimpleDialogueArray().length > 0)
            || (entry.war.getWarEventManager().getCalledDialogueActionIdArray().length > 0)
        );
    const hasTaskObjective = (entry.kind === "SpwWarMenuPanel")
        && ((entry.war.getInstanceWarRule().getTaskObjectiveFullData()?.getTaskObjectiveArray().length ?? 0) > 0);
    const spwMpwWarId = entry.kind === "SpwWarMenuPanel" ? entry.war.getSaveSlotExtraData()?.getMpwWarId() : null;
    const isRwFavorite = (entry.kind === "RwWarMenuPanel") && Users_Model.checkIsFavoriteReplayId(entry.war.getReplayId());

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId={entry.kind}
            zClassName={WAR_DIALOG_Z_BASE}
            size="md"
            title={t(Lang_TextType.TextType.B0155)}
            headerActions={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-war-menu-calculator="true"
                        aria-label={t(Lang_TextType.TextType.B0828)}
                        title={t(Lang_TextType.TextType.B0828)}
                        leftIcon={<Calculator className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={handleOpenCalculator}
                        className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                    >
                        {isShortLandscape ? null : t(Lang_TextType.TextType.B0828)}
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-war-menu-settings="true"
                        aria-label={t(Lang_TextType.TextType.B0560)}
                        title={t(Lang_TextType.TextType.B0560)}
                        onClick={handleOpenSettings}
                        className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                    >
                        <Settings className="size-4" aria-hidden="true" />
                    </Button>
                </>
            )}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    {entry.kind === "MpwWarMenuPanel" && (
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-goto-war-list="true"
                            leftIcon={<ListTodo className="size-4 shrink-0" aria-hidden="true" />}
                            onClick={() => {
                                if (!checkCanDoWarMenuAction(entry.war)) {
                                    UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
                                    return;
                                }
                                UiBridges_AppUiBridge.showConfirm({
                                    getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0652),
                                    getContent: () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
                                    callback: () => {
                                        if (entry.war.getPlayerLoggedIn() != null) {
                                            void Helpers_GameFlow.gotoMyWarListPanel(entry.war.getWarType());
                                        } else {
                                            void Helpers_GameFlow.gotoWatchWarListPanel();
                                        }
                                    },
                                });
                            }}
                            className="relative"
                        >
                            <span>{t(Lang_TextType.TextType.B0652)}</span>
                            {warListRed && (
                                <span
                                    aria-hidden="true"
                                    data-war-menu-red-dot="warList"
                                    className="absolute -right-1 -top-1 size-2.5 rounded-full bg-status-error ring-2 ring-surface-3"
                                />
                            )}
                        </Button>
                    )}

                    {entry.kind === "SpwWarMenuPanel" && (
                        <>
                            {spwMpwWarId != null && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    data-war-menu-goto-mpw="true"
                                    onClick={() => {
                                        if (!checkCanDoWarMenuAction(entry.war)) {
                                            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
                                            return;
                                        }
                                        UiBridges_AppUiBridge.showConfirm({
                                            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0711),
                                            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
                                            callback: async () => {
                                                await UiBridges_AppUiBridge.withBlock({
                                                    title: Lang_Utils.getText(Lang_TextType.TextType.B0088),
                                                    content: Lang_Utils.getText(Lang_TextType.TextType.A0040),
                                                }, async () => {
                                                    const warData = await MultiPlayerWar_Model_MpwModel.getOngoingWarData(spwMpwWarId);
                                                    if (warData) {
                                                        await Helpers_GameFlow.gotoMultiPlayerWar(warData);
                                                    } else {
                                                        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                                                    }
                                                });
                                            },
                                        });
                                    }}
                                >
                                    {t(Lang_TextType.TextType.B0711)}
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="secondary"
                                data-war-menu-goto-war-list="true"
                                onClick={() => {
                                    if (!checkCanDoWarMenuAction(entry.war)) {
                                        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0239));
                                        return;
                                    }
                                    UiBridges_AppUiBridge.showConfirm({
                                        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0652),
                                        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
                                        callback: () => Helpers_GameFlow.gotoMyWarListPanel(entry.war.getWarType()),
                                    });
                                }}
                            >
                                {entry.war instanceof RogueLike_War.War
                                    ? t(Lang_TextType.TextType.RlwCamp)
                                    : t(Lang_TextType.TextType.B0652)}
                            </Button>
                        </>
                    )}

                    {entry.kind === "RwWarMenuPanel" && (
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-goto-replay-list="true"
                            onClick={() => {
                                UiBridges_AppUiBridge.showConfirm({
                                    getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0651),
                                    getContent: () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
                                    callback: () => {
                                        if (entry.war.getSettingsForSrw()) {
                                            void Helpers_GameFlow.gotoSrrCreateMapListPanel();
                                        } else {
                                            void Helpers_GameFlow.gotoRwReplayListPanel();
                                        }
                                    },
                                });
                            }}
                        >
                            {t(Lang_TextType.TextType.B0651)}
                        </Button>
                    )}

                    {entry.kind === "HrwWarMenuPanel" && (
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-goto-ongoing-war="true"
                            onClick={() => {
                                UiBridges_AppUiBridge.showConfirm({
                                    getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0711),
                                    getContent: () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
                                    callback: async () => {
                                        await UiBridges_AppUiBridge.withBlock({
                                            title: Lang_Utils.getText(Lang_TextType.TextType.B0088),
                                            content: Lang_Utils.getText(Lang_TextType.TextType.A0040),
                                        }, async () => {
                                            const warData = await MultiPlayerWar_Model_MpwModel.getOngoingWarData(entry.war.getWarId() ?? 0);
                                            if (warData) {
                                                await Helpers_GameFlow.gotoMultiPlayerWar(warData);
                                            } else {
                                                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                                            }
                                        });
                                    },
                                });
                            }}
                        >
                            {t(Lang_TextType.TextType.B0711)}
                        </Button>
                    )}

                    <Button
                        type="button"
                        variant="secondary"
                        data-war-menu-goto-lobby="true"
                        leftIcon={<Home className="size-4 shrink-0" aria-hidden="true" />}
                        onClick={handleGotoLobby}
                    >
                        {t(Lang_TextType.TextType.B0054)}
                    </Button>
                </div>
            )}
        >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {entry.kind === "MpwWarMenuPanel" && (
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="simulation"
                            leftIcon={<Sparkles className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                            onClick={() => triggerSimulationFromWar(entry.war, "mpw")}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0325)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="replay"
                            leftIcon={<FastForward className="size-4 shrink-0 text-focus-ring" aria-hidden="true" />}
                            onClick={() => {
                                UiBridges_AppUiBridge.showConfirm({
                                    getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0249),
                                    callback: async () => {
                                        await UiBridges_AppUiBridge.withBlock({
                                            title: Lang_Utils.getText(Lang_TextType.TextType.B0088),
                                            content: Lang_Utils.getText(Lang_TextType.TextType.A0040),
                                        }, async () => {
                                            const warData = await MultiPlayerWar_Model_MpwModel.getHalfwayReplayData(entry.war.getWarId() ?? 0);
                                            if (warData) {
                                                await Helpers_GameFlow.gotoHalfwayReplayWar(warData);
                                            } else {
                                                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                                            }
                                        });
                                    },
                                });
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0710)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="spectate"
                            leftIcon={<Eye className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacyUnsafe("MpwSpectatePanel", { war: entry.war });
                            }}
                            className={cn(renderActionButtonClass, "relative")}
                        >
                            <span>{t(Lang_TextType.TextType.B0872)}</span>
                            {spectateRed && (
                                <span
                                    aria-hidden="true"
                                    data-war-menu-red-dot="spectate"
                                    className="absolute right-2 top-2 size-2.5 rounded-full bg-status-error"
                                />
                            )}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="sync"
                            leftIcon={<RefreshCw className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                MultiPlayerWar_Model_MpwProxy.reqMpwCommonSyncWar(
                                    entry.war,
                                    entry.war.getActionPlanner()?.checkIsStateRequesting()
                                        ? Wars_Constants.SyncRequestTypeId.PlayerForce
                                        : Wars_Constants.SyncRequestTypeId.PlayerRequest,
                                );
                                onClose();
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0089)}
                        </Button>
                        {hasDialogueEntry && (
                            <Button
                                type="button"
                                variant="secondary"
                                data-war-menu-action="dialogue"
                                leftIcon={<MessageSquareText className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                                onClick={() => openMapSimpleDialogueFromMenu(entry.war, onClose)}
                                className={renderActionButtonClass}
                            >
                                {t(Lang_TextType.TextType.B1098)}
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="advanced"
                            leftIcon={<SlidersHorizontal className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                onClose();
                                void openPanelOrLegacy("MpwWarAdvancedMenuPanel", { war: entry.war });
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0080)}
                        </Button>
                    </>
                )}

                {entry.kind === "SpwWarMenuPanel" && (
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="save"
                            leftIcon={<Save className="size-4 shrink-0 text-status-success" aria-hidden="true" />}
                            onClick={() => {
                                void handleSpwSaveGame();
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0260)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="load"
                            leftIcon={<Upload className="size-4 shrink-0 text-focus-ring" aria-hidden="true" />}
                            onClick={() => {
                                void handleSpwLoadGame();
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0261)}
                        </Button>
                        {hasDialogueEntry && (
                            <Button
                                type="button"
                                variant="secondary"
                                data-war-menu-action="dialogue"
                                leftIcon={<MessageSquareText className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                                onClick={() => openMapSimpleDialogueFromMenu(entry.war, onClose)}
                                className={renderActionButtonClass}
                            >
                                {t(Lang_TextType.TextType.B1098)}
                            </Button>
                        )}
                        {hasTaskObjective && (
                            <Button
                                type="button"
                                variant="secondary"
                                data-war-menu-action="objective"
                                leftIcon={<ListTodo className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                                onClick={() => {
                                    void openPanelOrLegacy("BwTaskObjectivePanel", { war: entry.war });
                                    onClose();
                                }}
                                className={renderActionButtonClass}
                            >
                                {t(Lang_TextType.TextType.B1214)}
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="simulation"
                            leftIcon={<Sparkles className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                            onClick={() => triggerSimulationFromWar(entry.war, "spw")}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0325)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="advanced"
                            leftIcon={<SlidersHorizontal className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacy("SpwWarAdvancedMenuPanel", { war: entry.war });
                                onClose();
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0080)}
                        </Button>
                    </>
                )}

                {entry.kind === "RwWarMenuPanel" && (
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="favorite"
                            leftIcon={<Heart className={cn("size-4 shrink-0", isRwFavorite ? "text-status-error" : "text-text-secondary")} aria-hidden="true" />}
                            onClick={handleRwFavorite}
                            className={renderActionButtonClass}
                        >
                            {`${t(Lang_TextType.TextType.B1291)}: ${Lang_Utils.getTextForYesOrNo(isRwFavorite)}`}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="rate"
                            leftIcon={<Star className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                            onClick={() => {
                                void handleRwRate();
                            }}
                            className={renderActionButtonClass}
                        >
                            {`${t(Lang_TextType.TextType.B0363)}: ${replayRating ?? "--"}`}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="simulation"
                            leftIcon={<Sparkles className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                            onClick={() => triggerSimulationFromWar(entry.war, "rw")}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0325)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="freeMode"
                            leftIcon={<Download className="size-4 shrink-0 text-focus-ring" aria-hidden="true" />}
                            onClick={() => triggerFreeModeFromWar(entry.war, false)}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0557)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="editMap"
                            leftIcon={<FilePenLine className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => triggerEditMapFromWar(entry.war)}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0458)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="overrideSkin"
                            leftIcon={<Palette className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacyUnsafe("CommonChooseOverridingSkinIdPanel", { war: entry.war });
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0609)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="rotation"
                            leftIcon={<RotateCw className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacy("BwBoardTransformPanel", { war: entry.war });
                                onClose();
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B1482)}
                        </Button>
                    </>
                )}

                {entry.kind === "HrwWarMenuPanel" && (
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="simulation"
                            leftIcon={<Sparkles className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                            onClick={() => triggerSimulationFromWar(entry.war, "hrw")}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0325)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="freeMode"
                            leftIcon={<Download className="size-4 shrink-0 text-focus-ring" aria-hidden="true" />}
                            onClick={() => triggerFreeModeFromWar(entry.war, false)}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0557)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="overrideSkin"
                            leftIcon={<Palette className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacyUnsafe("CommonChooseOverridingSkinIdPanel", { war: entry.war });
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B0609)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-war-menu-action="rotation"
                            leftIcon={<RotateCw className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacy("BwBoardTransformPanel", { war: entry.war });
                                onClose();
                            }}
                            className={renderActionButtonClass}
                        >
                            {t(Lang_TextType.TextType.B1482)}
                        </Button>
                    </>
                )}
            </div>
        </WarDialogOverlay>
    );
}
