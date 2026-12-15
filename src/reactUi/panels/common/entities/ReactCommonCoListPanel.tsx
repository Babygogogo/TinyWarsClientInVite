import { useEffect, useState, type ReactNode } from "react";
import { Sparkles, Users } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    SingleCustomWars_War,
    SingleFreeWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonCoListPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoEyeImage } from "../../../components/GameSprites.tsx";
import { ReactCoInfoCard } from "../../../components/ReactCoInfoCard.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwBadge, TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonCoListPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonCoListPanel.OpenData>;
    openData : Common_View_CommonCoListPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedPlayerIndex, setSelectedPlayerIndex] = useState<number>(
        () => openData?.playerIndex ?? Players_Constants.PlayerIndex.First,
    );

    useEffect(() => {
        if (openData) {
            setSelectedPlayerIndex(openData.playerIndex);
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

    const war        = openData.war;
    const gameConfig = war.getGcData();
    const players    = war.getPlayerManager().getAllPlayers(false);
    const activePlayer = players.find(p => p.getPlayerIndex() === selectedPlayerIndex) ?? players[0];

    const handleOpenTalents = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if ((war instanceof SingleCustomWars_War.War) || (war instanceof SingleFreeWars_War.War)) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpwPlayerTalentPanel, {
                war                : war,
                initialPlayerIndex : selectedPlayerIndex,
            });
        } else {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwOwnedTalentListPanel, {
                gameConfig         : gameConfig,
                war                : war,
                initialPlayerIndex : selectedPlayerIndex,
            });
        }
    };

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0140)}
            icon={<Users className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            leftPaneClassName="w-full lg:w-72"
            onClose={handleClose}
            headerRight={(
                <TwButton
                    size="sm"
                    variant="secondary"
                    icon={<Sparkles className="h-3.5 w-3.5" />}
                    onClick={handleOpenTalents}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.RlwOwnedTalents)}
                </TwButton>
            )}
            leftPane={(
                <div className="space-y-2">
                    {players.map(player => {
                        const pIdx    = player.getPlayerIndex();
                        const coId    = player.getCoId();
                        const skinId  = player.getUnitAndTileSkinId();
                        const isAlive = player.getAliveState() !== Players_Constants.AliveStateId.Dead;
                        const active  = pIdx === activePlayer?.getPlayerIndex();
                        const coName  = gameConfig.getCoBasicCfg(coId)?.getName() ?? "--";

                        return (
                            <button
                                key={pIdx}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedPlayerIndex(pIdx);
                                }}
                                className="tw-chamfer-control w-full cursor-pointer text-left transition hover:brightness-110"
                                style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-center gap-3 px-3 py-2"
                                    style={{ backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                                >
                                    <CoEyeImage
                                        gameConfig={gameConfig}
                                        coId={coId}
                                        isAlive={isAlive}
                                        skinId={skinId}
                                        width={56}
                                        height={26}
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5">
                                            <TwBadge tone={active ? "accent" : "neutral"}>P{pIdx}</TwBadge>
                                        </div>
                                        <div className="mt-0.5 truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                            {coName}
                                        </div>
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            {activePlayer && (
                <ReactCoInfoCard gameConfig={gameConfig} coId={activePlayer.getCoId()} />
            )}
        </TwModalPage>
    );
}
