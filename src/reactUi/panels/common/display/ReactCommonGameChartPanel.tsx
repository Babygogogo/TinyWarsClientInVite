import { type ReactNode } from "react";
import { BarChart3, Compass, Trophy } from "lucide-react";
import {
    Cos_Constants,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonGameChartPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonGameChartPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonGameChartPanel.OpenData>;
    openData : Common_View_CommonGameChartPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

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

    const openUnits = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonDamageChartPanel, {
            gameConfig : await GameConfigs_Provider.getLatestGameConfig(),
        });
    };

    const openTiles = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonTileChartPanel, {
            gameConfig : await GameConfigs_Provider.getLatestGameConfig(),
        });
    };

    const openCos = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const gameConfig = await GameConfigs_Provider.getLatestGameConfig();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonShowCoIdPanel, {
            gameConfig         : gameConfig,
            currentCoIdArray   : [],
            isBan              : false,
            getTitleText       : null,
            availableCoIdArray : gameConfig.getAllEnabledCoArray()
                .filter(v => (v.getCoCategoryId() !== Cos_Constants.CategoryId.Empty) && (v.getCoCategoryId() !== Cos_Constants.CategoryId.Random))
                .map(v => v.getCoId()),
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0900)}
            icon={<BarChart3 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-2xl"
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="flex flex-col gap-4">
                <section className="flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color : "var(--tw-text-secondary)" }}>
                        <Trophy className="h-3.5 w-3.5" style={{ color : "var(--tw-accent-primary)" }} />
                        <span>{Lang_Utils.getText(Lang_TextType.TextType.B0436)}</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <TwButton
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LbMrwListPanel, void 0);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0404)}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LbSpmOverallListPanel, void 0);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0614)}
                        </TwButton>
                    </div>
                </section>

                <section className="flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color : "var(--tw-text-secondary)" }}>
                        <BarChart3 className="h-3.5 w-3.5" style={{ color : "var(--tw-accent-primary)" }} />
                        <span>{Lang_Utils.getText(Lang_TextType.TextType.B0840)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <TwButton variant="secondary" onClick={() => { void openUnits(); }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.Units)}
                        </TwButton>
                        <TwButton variant="secondary" onClick={() => { void openTiles(); }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0899)}
                        </TwButton>
                        <TwButton variant="secondary" onClick={() => { void openCos(); }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0425)}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonCoStatisticsPanel, {
                                    filter            : undefined,
                                    usePreviousFilter : true,
                                });
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B1076)}
                        </TwButton>
                    </div>
                </section>

                <section className="flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color : "var(--tw-text-secondary)" }}>
                        <Compass className="h-3.5 w-3.5" style={{ color : "var(--tw-accent-primary)" }} />
                        <span>{Lang_Utils.getText(Lang_TextType.TextType.B1279)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <TwButton
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonTutorialPanel, void 0);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0978)}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserOnlineUsersPanel, void 0);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0151)}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChangeLogPanel, void 0);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0457)}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonServerStatusPanel, void 0);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0327)}
                        </TwButton>
                    </div>
                </section>
            </div>
        </TwModalFrame>
    );
}
