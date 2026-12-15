import { useEffect, useRef, useState, type ReactNode } from "react";
import { Layers, RotateCcw } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserSetOpacityPanel,
} from "../../../internal.ts";
import { UserOpacitySettings } from "../../../proto/schema/CommonProto/User/UserOpacitySettings.ts";
import { TwButton, TwModalFrame, TwSlider } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";

export function ReactUserSetOpacityPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserSetOpacityPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const prevRef     = useRef<UserOpacitySettings>(Users_Model.getSelfSettingsOpacitySettings()?.clone() ?? new UserOpacitySettings());
    const [, setTick] = useState(0);

    useEffect(() => {
        prevRef.current = Users_Model.getSelfSettingsOpacitySettings()?.clone() ?? new UserOpacitySettings();
        setTick(v => v + 1);
    }, []);

    const handleCancel = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        Users_Model.setSelfSettingsOpacitySettings(prevRef.current);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleCancel();
        }
    });

    const curSettings = Users_Model.getSelfSettingsOpacitySettings() ?? new UserOpacitySettings();
    const unitOpacity = curSettings.getUnitOpacity() ?? 100;
    const baseOpacity = curSettings.getTileBaseOpacity() ?? 100;
    const objOpacity  = curSettings.getTileObjectOpacity() ?? 100;
    const decOpacity  = curSettings.getTileDecorationOpacity() ?? 100;

    const updateOpacity = (mutate: (s: UserOpacitySettings) => void): void => {
        const next = (Users_Model.getSelfSettingsOpacitySettings() ?? new UserOpacitySettings()).clone();
        mutate(next);
        Users_Model.setSelfSettingsOpacitySettings(next);
        setTick(v => v + 1);
    };

    const handleDefault = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        Users_Model.setSelfSettingsOpacitySettings(UserOpacitySettings.fromJson({
            unitOpacity           : 100,
            tileBaseOpacity       : 100,
            tileDecorationOpacity : 100,
            tileObjectOpacity     : 100,
        }));
        setTick(v => v + 1);
    };

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        const current = Users_Model.getSelfSettingsOpacitySettings() ?? new UserOpacitySettings();
        const prev    = prevRef.current;
        if (((current.getTileBaseOpacity() ?? 100) !== (prev.getTileBaseOpacity() ?? 100))
            || ((current.getTileDecorationOpacity() ?? 100) !== (prev.getTileDecorationOpacity() ?? 100))
            || ((current.getTileObjectOpacity() ?? 100) !== (prev.getTileObjectOpacity() ?? 100))
            || ((current.getUnitOpacity() ?? 100) !== (prev.getUnitOpacity() ?? 100))
        ) {
            Users_Proxy.reqUserSetSettings({
                opacitySettings : current.toJson(),
                coBgmSettings   : [],
            });
        }
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0827)}
            icon={<Layers className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={false}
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
            <div className="space-y-3">
                <TwSlider
                    label={Lang_Utils.getText(Lang_TextType.TextType.Units)}
                    min={0}
                    max={100}
                    value={unitOpacity}
                    valueText={`${unitOpacity}%`}
                    onChange={val => updateOpacity(s => s.setUnitOpacity(val))}
                />
                <TwSlider
                    label={Lang_Utils.getText(Lang_TextType.TextType.TileBase)}
                    min={0}
                    max={100}
                    value={baseOpacity}
                    valueText={`${baseOpacity}%`}
                    onChange={val => updateOpacity(s => s.setTileBaseOpacity(val))}
                />
                <TwSlider
                    label={Lang_Utils.getText(Lang_TextType.TextType.TileObject)}
                    min={0}
                    max={100}
                    value={objOpacity}
                    valueText={`${objOpacity}%`}
                    onChange={val => updateOpacity(s => s.setTileObjectOpacity(val))}
                />
                <TwSlider
                    label={Lang_Utils.getText(Lang_TextType.TextType.TileDecoration)}
                    min={0}
                    max={100}
                    value={decOpacity}
                    valueText={`${decOpacity}%`}
                    onChange={val => updateOpacity(s => s.setTileDecorationOpacity(val))}
                />
            </div>
        </TwModalFrame>
    );
}
