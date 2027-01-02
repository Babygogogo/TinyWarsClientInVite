import { useEffect, useRef, useState } from "react";
import {
    Activity,
    BarChart3,
    BookOpen,
    Calculator,
    Flame,
    GitBranch,
    LogOut,
    Mail,
    Map,
    Megaphone,
    MessageSquareWarning,
    ScrollText,
    ShieldCheck,
    Swords,
    Trophy,
} from "lucide-react";
import {
    AppSessions_AuthController,
    AppSessions_AuthUserStore,
    AuxiliaryTypes_ChatToTarget,
    Campaigns_Managements_Provider,
    Helpers_AppEnv,
    Lang_TextType,
    Lang_Utils,
    Lobby_BadgeStore,
    NormalMap_Model_NormalMapModel,
    RogueLike_Managements_Provider,
    UiBridges_AppUiBridge,
    Users_Constants,
} from "../../../internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { Button } from "../../primitives/Button.tsx";
import { closeSettingsModal } from "./settingsSliceStore.ts";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

const _badgeStoreAdapter = {
    getSnapshot: () => Lobby_BadgeStore.getSnapshot(),
    subscribe: (listener: Lobby_BadgeStore.LobbyBadgeListener) => (
        Lobby_BadgeStore.subscribe(listener)
    ),
};

export interface ToolsSettingsTabProps {
    readonly highlightGameManagement?: boolean;
    readonly onHighlightConsumed?: () => void;
}

export function ToolsSettingsTab({ highlightGameManagement, onHighlightConsumed }: ToolsSettingsTabProps) {
    const userId = useExternalStoreSelector(_authStoreAdapter, s => s.auth.userId);
    const privileges = useExternalStoreSelector(_authStoreAdapter, s => s.privileges);
    const badge = useExternalStoreSelector(_badgeStoreAdapter, s => s);
    const { t } = useLang();

    const [hasDesigningCampaign, setHasDesigningCampaign] = useState(false);
    const [hasDesigningRogueLike, setHasDesigningRogueLike] = useState(false);
    const [isMapMgmtRed, setIsMapMgmtRed] = useState(false);
    const mgmtSectionRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        let cancelled = false;
        void Promise.allSettled([
            Campaigns_Managements_Provider.getDesigningCampaignIdArray(),
            RogueLike_Managements_Provider.getDesigningCampaignIdArray(),
            NormalMap_Model_NormalMapModel.checkIsRedForMapManagement(),
        ]).then(([campaignRes, rlRes, mapRedRes]) => {
            if (cancelled) {
                return;
            }
            setHasDesigningCampaign(
                campaignRes.status === "fulfilled" && (campaignRes.value?.length ?? 0) > 0,
            );
            setHasDesigningRogueLike(
                rlRes.status === "fulfilled" && (rlRes.value?.length ?? 0) > 0,
            );
            setIsMapMgmtRed(mapRedRes.status === "fulfilled" && Boolean(mapRedRes.value));
        });
        return () => {
            cancelled = true;
        };
    }, [badge.hasGameSettingsRed]);

    const canManageCampaign = privileges.isCampaignManager || hasDesigningCampaign;
    const canManageRogueLike = privileges.isRogueLikeManager || hasDesigningRogueLike;
    const canManageGame = privileges.isAdmin
        || privileges.isMapCommittee
        || privileges.isAutoTourneyCommittee
        || canManageCampaign
        || canManageRogueLike;

    useEffect(() => {
        if (highlightGameManagement && canManageGame && mgmtSectionRef.current != null) {
            mgmtSectionRef.current.scrollIntoView({ block: "nearest" });
            onHighlightConsumed?.();
        }
    }, [highlightGameManagement, canManageGame, onHighlightConsumed]);

    let gameVersionName: string;
    try {
        gameVersionName = Lang_Utils.getGameVersionName(Helpers_AppEnv.getGameVersion()) ?? "";
    } catch {
        gameVersionName = "";
    }

    const handleLogout = (): void => {
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A1002),
            showRedConfirm: true,
            callback: () => {
                closeSettingsModal(false);
                void AppSessions_AuthController.logout();
            },
        });
    };

    return (
        <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                    {t(Lang_TextType.TextType.SettingsTabTools)}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<GitBranch className="size-4 text-text-secondary" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("CommonChangeVersionPanel");
                        }}
                        className="justify-start"
                    >
                        {`${t(Lang_TextType.TextType.B1277)}: ${gameVersionName}`}
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<BarChart3 className="size-4 text-text-secondary" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("CommonGameChartPanel", {});
                        }}
                        className="justify-start"
                    >
                        {t(Lang_TextType.TextType.B0900)}
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<Calculator className="size-4 text-text-secondary" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("CommonDamageCalculatorPanel", {
                                data: null,
                                war: null,
                                needReviseWeaponType: true,
                            });
                        }}
                        className="justify-start"
                    >
                        {t(Lang_TextType.TextType.B0828)}
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<Mail className="size-4 text-text-secondary" aria-hidden="true" />}
                        rightIcon={badge.hasUnreadMail ? (
                            <Badge variant="danger" size="sm" numeric>
                                {badge.unreadMailCount > 99 ? "99+" : (badge.unreadMailCount > 0 ? badge.unreadMailCount : "!")}
                            </Badge>
                        ) : undefined}
                        onClick={() => {
                            void openPanelOrLegacy("MailPanel");
                        }}
                        className="justify-start"
                    >
                        {t(Lang_TextType.TextType.B1276)}
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<MessageSquareWarning className="size-4 text-text-secondary" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("ChatPanel", {
                                toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({
                                    toUserId: Users_Constants.Common.AdminUserId,
                                }),
                            });
                        }}
                        className="justify-start"
                    >
                        {t(Lang_TextType.TextType.B0453)}
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<ScrollText className="size-4 text-text-secondary" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("ChangeLogPanel");
                        }}
                        className="justify-start"
                    >
                        {t(Lang_TextType.TextType.B0457)}
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<Activity className="size-4 text-text-secondary" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("CommonServerStatusPanel");
                        }}
                        className="justify-start"
                    >
                        {t(Lang_TextType.TextType.B0327)}
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<BookOpen className="size-4 text-text-secondary" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("CommonTutorialPanel");
                        }}
                        className="justify-start"
                    >
                        {t(Lang_TextType.TextType.B0978)}
                    </Button>
                </div>
            </section>

            {canManageGame && (
                <section
                    ref={mgmtSectionRef}
                    data-game-management-section="true"
                    className="flex flex-col gap-2 rounded-panel border border-border-default bg-surface-1 p-3"
                >
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                        {t(Lang_TextType.TextType.B0878)}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {privileges.isAdmin && (
                            <>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    leftIcon={<ShieldCheck className="size-4 text-accent-gold" aria-hidden="true" />}
                                    onClick={() => {
                                        if (userId != null) {
                                            void openPanelOrLegacyUnsafe("GmSetUserFullPrivilegePanel", { userId });
                                        }
                                    }}
                                    className="justify-start"
                                >
                                    {t(Lang_TextType.TextType.B0460)}
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    leftIcon={<Megaphone className="size-4 text-text-secondary" aria-hidden="true" />}
                                    onClick={() => {
                                        void openPanelOrLegacyUnsafe("BroadcastMessageListPanel");
                                    }}
                                    className="justify-start"
                                >
                                    {t(Lang_TextType.TextType.B0880)}
                                </Button>
                            </>
                        )}
                        {privileges.isMapCommittee && (
                            <Button
                                type="button"
                                variant="secondary"
                                leftIcon={<Map className="size-4 text-text-secondary" aria-hidden="true" />}
                                rightIcon={(isMapMgmtRed || badge.hasGameSettingsRed) ? (
                                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-status-error" />
                                ) : undefined}
                                onClick={() => {
                                    void openPanelOrLegacy("MmMainMenuPanel");
                                }}
                                className="justify-start"
                            >
                                {t(Lang_TextType.TextType.B0192)}
                            </Button>
                        )}
                        {privileges.isAutoTourneyCommittee && (
                            <Button
                                type="button"
                                variant="secondary"
                                leftIcon={<Trophy className="size-4 text-text-secondary" aria-hidden="true" />}
                                onClick={() => {
                                    void openPanelOrLegacyUnsafe("AtGlobalSettingsPanel");
                                }}
                                className="justify-start"
                            >
                                {t(Lang_TextType.TextType.B1036)}
                            </Button>
                        )}
                        {canManageCampaign && (
                            <Button
                                type="button"
                                variant="secondary"
                                leftIcon={<Swords className="size-4 text-text-secondary" aria-hidden="true" />}
                                onClick={() => {
                                    void openPanelOrLegacyUnsafe("CmCampaignListPanel");
                                }}
                                className="justify-start"
                            >
                                {t(Lang_TextType.TextType.B1133)}
                            </Button>
                        )}
                        {canManageRogueLike && (
                            <Button
                                type="button"
                                variant="secondary"
                                leftIcon={<Flame className="size-4 text-text-secondary" aria-hidden="true" />}
                                onClick={() => {
                                    void openPanelOrLegacyUnsafe("RmCampaignListPanel");
                                }}
                                className="justify-start"
                            >
                                {t(Lang_TextType.TextType.RogueLikeManagement)}
                            </Button>
                        )}
                    </div>
                </section>
            )}

            <section className="flex flex-wrap items-center justify-between gap-2 rounded-panel border border-danger/40 bg-status-error-subtle p-3">
                <span className="text-[13px] font-medium text-text-primary">
                    {t(Lang_TextType.TextType.B1488)}
                </span>
                <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    sfx="cancel"
                    leftIcon={<LogOut className="size-4" aria-hidden="true" />}
                    onClick={handleLogout}
                >
                    {t(Lang_TextType.TextType.B1488)}
                </Button>
            </section>
        </div>
    );
}
