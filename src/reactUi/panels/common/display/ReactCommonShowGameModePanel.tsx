import type { ReactNode } from "react";
import { Check, Gamepad2, HelpCircle } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonShowGameModePanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwEmptyState, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonShowGameModePanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonShowGameModePanel.OpenData>;
    openData : Common_View_CommonShowGameModePanel.OpenData | undefined;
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

    const sortedModes = openData.availableGameModeArray.concat().sort((a, b) => a - b);
    const currentSet  = new Set(openData.currentGameModeArray);

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0153)}
            icon={<Gamepad2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-lg"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            {sortedModes.length === 0 ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="space-y-1.5">
                    {sortedModes.map(mode => {
                        const isSelected = currentSet.has(mode);
                        return (
                            <div
                                key={mode}
                                className="tw-chamfer-control"
                                style={{ background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-center justify-between gap-2 px-3.5 py-2"
                                    style={{ backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                                >
                                    <div className="flex min-w-0 items-center gap-2">
                                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0" style={{ color : "var(--tw-accent-primary)" }} />}
                                        <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                            {Lang_Utils.getGameModeName(mode) ?? Lang_Constants.UndefinedError}
                                        </span>
                                    </div>
                                    <TwButton
                                        size="sm"
                                        variant="ghost"
                                        icon={<HelpCircle className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                                getContent : () => Lang_Utils.getGameModeHelpText(mode) ?? Lang_Constants.UndefinedError,
                                            });
                                        }}
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </TwModalFrame>
    );
}
