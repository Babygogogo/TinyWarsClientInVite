import {
    Activity,
    BarChart3,
    BookOpen,
    Layers,
    ScrollText,
    Shield,
    Swords,
    Trophy,
    Users,
} from "lucide-react";
import {
    Cos_Constants,
    GameConfigs_Provider,
    Lang_TextType,
} from "../../../internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";

export interface GameChartMenuModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function GameChartMenuModal({ open, onClose }: GameChartMenuModalProps) {
    const { t } = useLang();

    const handleOpenUnits = async (): Promise<void> => {
        const gameConfig = await GameConfigs_Provider.getLatestGameConfig();
        void openPanelOrLegacy("CommonDamageChartPanel", { gameConfig });
    };

    const handleOpenTiles = async (): Promise<void> => {
        const gameConfig = await GameConfigs_Provider.getLatestGameConfig();
        void openPanelOrLegacy("CommonTileChartPanel", { gameConfig });
    };

    const handleOpenCos = async (): Promise<void> => {
        const gameConfig = await GameConfigs_Provider.getLatestGameConfig();
        void openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
            gameConfig,
            currentCoIdArray: [],
            isBan: false,
            getTitleText: null,
            availableCoIdArray: gameConfig.getAllEnabledCoArray()
                .filter(v => (
                    (v.getCoCategoryId() !== Cos_Constants.CategoryId.Empty)
                    && (v.getCoCategoryId() !== Cos_Constants.CategoryId.Random)
                ))
                .map(v => v.getCoId()),
        });
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CommonGameChartPanel"
            scope="route"
            layer={10}
            containerClassName="z-[31]"
            size="md"
            title={t(Lang_TextType.TextType.B0900)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="flex flex-col gap-4">
                <section className="flex flex-col gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                        {t(Lang_TextType.TextType.B0436)}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Button
                            type="button"
                            variant="secondary"
                            data-game-chart-btn="lb-mrw"
                            leftIcon={<Trophy className="size-4 text-accent-gold" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacy("LbMrwListPanel");
                            }}
                            className="justify-start"
                        >
                            {t(Lang_TextType.TextType.B0404)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-game-chart-btn="lb-spm"
                            leftIcon={<Trophy className="size-4 text-status-success" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacy("LbSpmOverallListPanel");
                            }}
                            className="justify-start"
                        >
                            {t(Lang_TextType.TextType.B0614)}
                        </Button>
                    </div>
                </section>

                <section className="flex flex-col gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                        {t(Lang_TextType.TextType.B0840)}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Button
                            type="button"
                            variant="secondary"
                            data-game-chart-btn="units"
                            leftIcon={<Swords className="size-4 text-focus-ring" aria-hidden="true" />}
                            onClick={() => {
                                void handleOpenUnits();
                            }}
                            className="justify-start"
                        >
                            {t(Lang_TextType.TextType.Units)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-game-chart-btn="tiles"
                            leftIcon={<Layers className="size-4 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void handleOpenTiles();
                            }}
                            className="justify-start"
                        >
                            {t(Lang_TextType.TextType.B0899)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-game-chart-btn="cos"
                            leftIcon={<Shield className="size-4 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void handleOpenCos();
                            }}
                            className="justify-start"
                        >
                            {t(Lang_TextType.TextType.B0425)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-game-chart-btn="co-stats"
                            leftIcon={<BarChart3 className="size-4 text-text-secondary" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacy("CommonCoStatisticsPanel", {
                                    filter: undefined,
                                    usePreviousFilter: true,
                                });
                            }}
                            className="justify-start"
                        >
                            {t(Lang_TextType.TextType.B1076)}
                        </Button>
                    </div>
                </section>

                <section className="flex flex-col gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                        {t(Lang_TextType.TextType.B1279)}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Button
                            type="button"
                            variant="secondary"
                            data-game-chart-btn="online-users"
                            leftIcon={<Users className="size-4 text-status-online" aria-hidden="true" />}
                            onClick={() => {
                                void openPanelOrLegacy("UserOnlineUsersPanel");
                            }}
                            className="justify-start"
                        >
                            {t(Lang_TextType.TextType.B0151)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            data-game-chart-btn="server-status"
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
                            data-game-chart-btn="change-log"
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
                            data-game-chart-btn="tutorial"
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
            </div>
        </AdaptiveOverlay>
    );
}
