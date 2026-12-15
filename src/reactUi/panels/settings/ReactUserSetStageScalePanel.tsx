import { useRef, useState, type ReactNode } from "react";
import { Maximize2, RotateCcw } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Stages_Constants,
    Stages_StageManager,
    type GamePanels_Types,
    type Users_Views_UserSetStageScalePanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame, TwSlider } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";

export function ReactUserSetStageScalePanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserSetStageScalePanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const prevScaleRef                    = useRef<number>(Stages_StageManager.getStageScale());
    const [selectedScale, setSelectedScale] = useState<number>(() => Stages_StageManager.getStageScale());

    const handleCancel = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        Stages_StageManager.setStageScale(prevScaleRef.current || Stages_Constants.Scale.MinScale);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleCancel();
        }
    });

    const handleChangeScale = (val: number): void => {
        const clamped = Math.floor(Math.max(Stages_Constants.Scale.MinScale, Math.min(Stages_Constants.Scale.MaxScale, val)));
        setSelectedScale(clamped);
        Stages_StageManager.setStageScale(clamped);
    };

    const handleDefault = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        handleChangeScale(Stages_Constants.Scale.MinScale);
    };

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        LocalData_Storage.setStageScale(selectedScale || Stages_Constants.Scale.MinScale);
        GamePanels_Manager.closePanel(config);
    };

    const displayScale = selectedScale || Stages_Constants.Scale.MinScale;

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0558)}
            icon={<Maximize2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleCancel}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <TwButton
                        variant="secondary"
                        icon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={handleDefault}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0543)}
                    </TwButton>
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleCancel}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <TwSlider
                label={Lang_Utils.getText(Lang_TextType.TextType.B0559)}
                min={Stages_Constants.Scale.MinScale}
                max={Stages_Constants.Scale.MaxScale}
                step={1}
                value={displayScale}
                valueText={`${(10000 / displayScale).toFixed(2)}%`}
                onChange={handleChangeScale}
            />
        </TwModalFrame>
    );
}
