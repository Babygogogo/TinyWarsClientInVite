import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronRight, Gamepad2 } from "lucide-react";
import {
    AutoTourneys_Constants,
    AutoTourneys_Mains_Provider,
    AutoTourneys_Rooms_Provider,
    AuxiliaryTypes_ChatToTarget,
    Chat_Provider,
    CoopCustomRoom_Model_CcrModel,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Lobby_Model_LobbyModel,
    MultiCustomRoom_Model_McrModel,
    MultiFreeRoom_Model_MfrModel,
    MultiMatchRoom_Model_MmrModel,
    MultiPlayerRooms_Constants,
    MultiPlayerWar_Model_MpwModel,
    MultiRankRoom_Model_MrrModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    WarTypes_Constants,
    WatchWar_Model_WwModel,
    type GamePanels_Types,
    type Lobby_View_LobbyStartPanel,
} from "../../../internal.ts";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";

interface StartCommandItem {
    id          : string;
    label       : string;
    children?   : readonly StartCommandItem[];
    checkIsRed? : () => Promise<boolean>;
    onClick?    : () => void | Promise<void>;
}

export function ReactLobbyStartPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Lobby_View_LobbyStartPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [col1Id, setCol1Id]   = useState<string | null>(null);
    const [col2Id, setCol2Id]   = useState<string | null>(null);
    const [redMap, setRedMap]   = useState<Record<string, boolean>>({});

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const tree = useMemo<readonly StartCommandItem[]>(() => {
        const closeSelf = (): void => {
            GamePanels_Manager.closePanel(config);
        };

        return [
            {
                id       : "C0_SinglePlayer",
                label    : Lang_Utils.getText(Lang_TextType.TextType.B0138) ?? Lang_Constants.UndefinedError,
                children : [
                    {
                        id      : "C1_Sp_Campaign",
                        label   : Lang_Utils.getText(Lang_TextType.TextType.B1135) ?? Lang_Constants.UndefinedError,
                        onClick : () => {
                            Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CampaignCreateCampaignsPanel, void 0);
                        },
                    },
                    {
                        id      : "C1_Sp_WarRoom",
                        label   : Lang_Utils.getText(Lang_TextType.TextType.B0614) ?? Lang_Constants.UndefinedError,
                        onClick : () => {
                            Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SrrCreateMapListPanel, {
                                mapFilter            : null,
                                mapSorter            : null,
                                usePreviousFilter    : true,
                                usePreviousPageIndex : true,
                            });
                        },
                    },
                    {
                        id      : "C1_Sp_Sandbox",
                        label   : Lang_Utils.getText(Lang_TextType.TextType.B1262) ?? Lang_Constants.UndefinedError,
                        onClick : () => {
                            Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ScrCreateMapListPanel, {
                                mapFilter            : null,
                                mapSorter            : null,
                                usePreviousFilter    : true,
                                usePreviousPageIndex : true,
                            });
                        },
                    },
                    {
                        id      : "C1_Sp_Continue",
                        label   : Lang_Utils.getText(Lang_TextType.TextType.B0024) ?? Lang_Constants.UndefinedError,
                        onClick : () => {
                            Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpmWarListPanel, void 0);
                        },
                    },
                ],
            },
            {
                id         : "C0_MultiPlayer",
                label      : Lang_Utils.getText(Lang_TextType.TextType.B0137) ?? Lang_Constants.UndefinedError,
                checkIsRed : () => Lobby_Model_LobbyModel.checkIsRedForMultiPlayer(true),
                children   : [
                    {
                        id       : "C1_Mp_RankedMode",
                        label    : Lang_Utils.getText(Lang_TextType.TextType.B0404) ?? Lang_Constants.UndefinedError,
                        children : [
                            {
                                id      : "C2_Mp_RankedMode_SetGameNumber",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0413) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    closeSelf();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MrrSetMaxConcurrentCountPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_RankedMode_SetGameTimer",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B1284) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    closeSelf();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MrrSetTimerPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_RankedMode_BanMap",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0084) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    closeSelf();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MrrBanMapPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_RankedMode_PreviewMap",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0594) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MrrPreviewMapListPanel, { hasFog : false });
                                },
                            },
                        ],
                    },
                    {
                        id       : "C1_Mp_MatchMode",
                        label    : Lang_Utils.getText(Lang_TextType.TextType.B1012) ?? Lang_Constants.UndefinedError,
                        children : [
                            {
                                id      : "C2_Mp_MatchMode_SetGameNumber",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0413) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    closeSelf();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MmrSetMaxConcurrentCountPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_MatchMode_SetGameTimer",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B1284) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    closeSelf();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MmrSetTimerPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_MatchMode_BanMap",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0084) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    closeSelf();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MmrBanMapPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_MatchMode_PreviewMap",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0594) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MmrPreviewMapListPanel, { hasFog : false });
                                },
                            },
                        ],
                    },
                    {
                        id         : "C1_Mp_AutoTourneyMode",
                        label      : Lang_Utils.getText(Lang_TextType.TextType.B1022) ?? Lang_Constants.UndefinedError,
                        checkIsRed : () => AutoTourneys_Mains_Provider.checkIsRedForRegistration(),
                        children   : [
                            {
                                id         : "C2_Mp_AutoTourney_Registration",
                                label      : Lang_Utils.getText(Lang_TextType.TextType.B1025) ?? Lang_Constants.UndefinedError,
                                checkIsRed : () => AutoTourneys_Mains_Provider.checkIsRedForRegistration(),
                                onClick    : async () => {
                                    const tourneyIdArray = (await AutoTourneys_Mains_Provider.getSinglePhaseInfoArrayForPhase(AutoTourneys_Constants.PhaseId.Registration))?.map(v => v.getTourneyId());
                                    if (tourneyIdArray.length <= 0) {
                                        FloatText.showLang(Lang_TextType.TextType.A0403);
                                        return;
                                    }
                                    for (const tourneyId of tourneyIdArray) {
                                        AutoTourneys_Mains_Provider.setIsNotifiedForRegistration(tourneyId, true);
                                    }
                                    closeSelf();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().AtRegisterPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_AutoTourney_TourneyInfo",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0423) ?? Lang_Constants.UndefinedError,
                                onClick : async () => {
                                    if ((await AutoTourneys_Mains_Provider.getLastTourneyId()) == null) {
                                        FloatText.showLang(Lang_TextType.TextType.B0278);
                                        return;
                                    }
                                    closeSelf();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().AtTourneyInfoPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_AutoTourney_PreviewMap",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0594) ?? Lang_Constants.UndefinedError,
                                onClick : async () => {
                                    const tourneyIdArray = (await AutoTourneys_Mains_Provider.getAtPhaseInfo())?.infoArray.map(v => v.getTourneyId()) ?? [];
                                    if (tourneyIdArray.length <= 0) {
                                        FloatText.showLang(Lang_TextType.TextType.B0278);
                                        return;
                                    }
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().AtrPreviewMapListPanel, {
                                        tourneyId : Math.max(...tourneyIdArray),
                                    });
                                },
                            },
                        ],
                    },
                    {
                        id       : "C1_Mp_CreateRoom",
                        label    : Lang_Utils.getText(Lang_TextType.TextType.B0000) ?? Lang_Constants.UndefinedError,
                        children : [
                            {
                                id      : "C2_Mp_CreateRoom_Mcr",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B1011) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().McrCreateMapListPanel, {
                                        mapFilter            : null,
                                        mapSorter            : null,
                                        usePreviousFilter    : true,
                                        usePreviousPageIndex : true,
                                    });
                                },
                            },
                            {
                                id      : "C2_Mp_CreateRoom_Ccr",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0646) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CcrCreateMapListPanel, {
                                        mapFilter            : null,
                                        mapSorter            : null,
                                        usePreviousFilter    : true,
                                        usePreviousPageIndex : true,
                                    });
                                },
                            },
                        ],
                    },
                    {
                        id      : "C1_Mp_JoinRoom",
                        label   : Lang_Utils.getText(Lang_TextType.TextType.B0580) ?? Lang_Constants.UndefinedError,
                        onClick : () => {
                            Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MpwJoinRoomListPanel, {
                                preferredRoomType : MultiPlayerRooms_Constants.MultiPlayerRoomType.Mcr,
                                filter            : null,
                            });
                        },
                    },
                    {
                        id         : "C1_Mp_MyRooms",
                        label      : Lang_Utils.getText(Lang_TextType.TextType.B0410) ?? Lang_Constants.UndefinedError,
                        checkIsRed : () => Helpers_Misc.checkIsAnyPromiseTrue([
                            MultiRankRoom_Model_MrrModel.checkIsRed(),
                            MultiCustomRoom_Model_McrModel.checkIsRed(),
                            MultiFreeRoom_Model_MfrModel.checkIsRed(),
                            CoopCustomRoom_Model_CcrModel.checkIsRed(),
                            MultiMatchRoom_Model_MmrModel.checkIsRed(),
                            AutoTourneys_Rooms_Provider.checkIsRed(),
                        ]),
                        onClick : () => {
                            Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MpwMyRoomListPanel, void 0);
                        },
                    },
                    {
                        id         : "C1_Mp_MyGames",
                        label      : Lang_Utils.getText(Lang_TextType.TextType.B1283) ?? Lang_Constants.UndefinedError,
                        checkIsRed : () => Helpers_Misc.checkIsAnyPromiseTrue([
                            MultiPlayerWar_Model_MpwModel.checkIsRedForMyMrwWars(),
                            MultiPlayerWar_Model_MpwModel.checkIsRedForMyMcwWars(),
                            MultiPlayerWar_Model_MpwModel.checkIsRedForMyMfwWars(),
                            MultiPlayerWar_Model_MpwModel.checkIsRedForMyCcwWars(),
                            MultiPlayerWar_Model_MpwModel.checkIsRedForMyMmwWars(),
                            MultiPlayerWar_Model_MpwModel.checkIsRedForMyAtwWars(),
                        ]),
                        onClick : () => {
                            Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MpwMyWarListPanel, void 0);
                        },
                    },
                    {
                        id         : "C1_Mp_Spectate",
                        label      : Lang_Utils.getText(Lang_TextType.TextType.B0872) ?? Lang_Constants.UndefinedError,
                        checkIsRed : () => WatchWar_Model_WwModel.checkIsRed(),
                        children   : [
                            {
                                id      : "C2_Mp_Spectate_MakeRequest",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0207) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WwMakeRequestWarsPanel, { filter : null });
                                },
                            },
                            {
                                id         : "C2_Mp_Spectate_HandleRequest",
                                label      : Lang_Utils.getText(Lang_TextType.TextType.B0208) ?? Lang_Constants.UndefinedError,
                                checkIsRed : async () => !!WatchWar_Model_WwModel.getRequestedWarIdArray()?.length,
                                onClick    : () => {
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WwHandleRequestWarsPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_Spectate_DeleteSpectator",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0219) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WwDeleteWatcherWarsPanel, void 0);
                                },
                            },
                            {
                                id      : "C2_Mp_Spectate_Continue",
                                label   : Lang_Utils.getText(Lang_TextType.TextType.B0222) ?? Lang_Constants.UndefinedError,
                                onClick : () => {
                                    Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WwOngoingWarsPanel, void 0);
                                },
                            },
                        ],
                    },
                    {
                        id      : "C1_Mp_Replay",
                        label   : Lang_Utils.getText(Lang_TextType.TextType.B0710) ?? Lang_Constants.UndefinedError,
                        onClick : () => {
                            Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RwReplayListPanel, {
                                filter               : null,
                                usePreviousFilter    : true,
                                usePreviousPageIndex : true,
                            });
                        },
                    },
                ],
            },
            {
                id      : "C0_MapEditor",
                label   : Lang_Utils.getText(Lang_TextType.TextType.B0271) ?? Lang_Constants.UndefinedError,
                onClick : () => {
                    closeSelf();
                    Helpers_GameFlow.gotoMyWarListPanel(WarTypes_Constants.WarTypeId.Me);
                },
            },
            {
                id         : "C0_Chat",
                label      : Lang_Utils.getText(Lang_TextType.TextType.B0383) ?? Lang_Constants.UndefinedError,
                checkIsRed : async () => Chat_Provider.checkHasUnreadMessage(),
                onClick    : () => {
                    closeSelf();
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChatPanel, {
                        toTarget : new AuxiliaryTypes_ChatToTarget.ChatToTarget({}),
                    });
                },
            },
            {
                id      : "C0_MyProfile",
                label   : Lang_Utils.getText(Lang_TextType.TextType.B0169) ?? Lang_Constants.UndefinedError,
                onClick : () => {
                    closeSelf();
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, {
                        userId : Helpers_Misc.getExisted(Users_Model.getSelfUserId()),
                    });
                },
            },
            {
                id      : "C0_GameChart",
                label   : Lang_Utils.getText(Lang_TextType.TextType.B0900) ?? Lang_Constants.UndefinedError,
                onClick : () => {
                    closeSelf();
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonGameChartPanel, void 0);
                },
            },
            {
                id         : "C0_GameSettings",
                label      : Lang_Utils.getText(Lang_TextType.TextType.B0604) ?? Lang_Constants.UndefinedError,
                checkIsRed : () => Lobby_Model_LobbyModel.checkIsRedForGameSettings(),
                onClick    : () => {
                    closeSelf();
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSettingsPanel, void 0);
                },
            },
        ];
    }, [config]);

    const col0Item  = tree.find(i => i.id === col1Id);
    const col1Items = col0Item?.children ?? [];
    const col1Item  = col1Items.find(i => i.id === col2Id);
    const col2Items = col1Item?.children ?? [];

    useEffect(() => {
        let cancelled = false;
        const collect = (items: readonly StartCommandItem[]): void => {
            for (const item of items) {
                if (item.checkIsRed) {
                    void item.checkIsRed().then(v => {
                        if (!cancelled) {
                            setRedMap(prev => (prev[item.id] === v ? prev : { ...prev, [item.id] : v }));
                        }
                    });
                }
                if (item.children) {
                    collect(item.children);
                }
            }
        };
        collect(tree);
        return () => {
            cancelled = true;
        };
    }, [tree]);

    return (
        <div
            className="pointer-events-auto fixed inset-0 flex items-end justify-end p-4 pb-16 sm:p-6 sm:pb-18"
            style={{ backgroundColor : "var(--tw-bg-overlay)" }}
            onClick={handleClose}
        >
            <div
                className="tw-animate-modal-in flex max-h-[82%] max-w-full flex-row-reverse gap-2 overflow-x-auto"
                onClick={e => e.stopPropagation()}
            >
                <StartColumn
                    title="START"
                    items={tree}
                    activeId={col1Id}
                    redMap={redMap}
                    onSelect={item => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        if (item.children) {
                            setCol1Id(item.id);
                            setCol2Id(null);
                        } else {
                            void item.onClick?.();
                        }
                    }}
                />

                {col1Items.length > 0 && (
                    <StartColumn
                        title={col0Item?.label ?? ""}
                        items={col1Items}
                        activeId={col2Id}
                        redMap={redMap}
                        onSelect={item => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            if (item.children) {
                                setCol2Id(item.id);
                            } else {
                                void item.onClick?.();
                            }
                        }}
                    />
                )}

                {col2Items.length > 0 && (
                    <StartColumn
                        title={col1Item?.label ?? ""}
                        items={col2Items}
                        activeId={null}
                        redMap={redMap}
                        onSelect={item => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            void item.onClick?.();
                        }}
                    />
                )}
            </div>
        </div>
    );
}

function StartColumn({
    title,
    items,
    activeId,
    redMap,
    onSelect,
}: {
    title    : string;
    items    : readonly StartCommandItem[];
    activeId : string | null;
    redMap   : Record<string, boolean>;
    onSelect : (item: StartCommandItem) => void;
}): ReactNode {
    return (
        <div className="tw-chamfer-shell flex w-44 shrink-0 sm:w-48">
            <div className="tw-chamfer-panel flex w-full flex-col" style={{ background : "var(--tw-metallic-border)" }}>
                <div className="tw-chamfer-panel-inner flex max-h-full w-full flex-col overflow-hidden">
                    <div
                        className="flex items-center gap-1.5 border-b px-3 py-2 text-[11px] font-bold tracking-wider uppercase"
                        style={{
                            borderColor     : "var(--tw-border-subtle)",
                            color           : "var(--tw-text-muted)",
                            backgroundColor : "var(--tw-bg-elevated)",
                        }}
                    >
                        <Gamepad2 className="h-3.5 w-3.5" />
                        <span className="truncate">{title}</span>
                    </div>
                    <div className="tw-scrollbar tw-touch-scroll flex flex-col gap-1 overflow-y-auto p-1.5">
                        {items.map(item => {
                            const isActive = activeId === item.id;
                            const hasRed   = !!redMap[item.id];
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => onSelect(item)}
                                    className="tw-chamfer-control-inner flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left text-xs font-medium transition hover:brightness-110"
                                    style={{
                                        backgroundColor : isActive ? "var(--tw-accent-primary)" : "transparent",
                                        color           : isActive ? "var(--tw-text-on-accent)" : "var(--tw-text-primary)",
                                    }}
                                >
                                    <span className="flex items-center gap-2 truncate">
                                        <span className="truncate">{item.label}</span>
                                        {hasRed && (
                                            <span
                                                className="h-2 w-2 shrink-0 rounded-full"
                                                style={{ backgroundColor : isActive ? "#ffffff" : "var(--tw-danger)" }}
                                            />
                                        )}
                                    </span>
                                    {item.children && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-75" />}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}
