import { useState, type ReactNode } from "react";
import { Download, HelpCircle, RefreshCw } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    GameVersions_Constants,
    GameVersions_Utils,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChangeVersionPanel,
    type GamePanels_Types,
} from "../../../internal.ts";
import { TwBadge, TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";

const AVAILABLE_VERSIONS: readonly GameVersions_Constants.TypeName[] = [
    GameVersions_Constants.TypeName.Legacy,
    GameVersions_Constants.TypeName.Test,
    GameVersions_Constants.TypeName.Dor,
    GameVersions_Constants.TypeName.Trilogy,
    GameVersions_Constants.TypeName.TinyWars2,
];

function getDownloadFilename(version: GameVersions_Constants.TypeName): string | null {
    switch (version) {
        case GameVersions_Constants.TypeName.Legacy     : return "TinyWars_Classic_Landscape.apk";
        case GameVersions_Constants.TypeName.Test       : return "TinyWars_Experimental_Landscape.apk";
        case GameVersions_Constants.TypeName.Dor        : return "TinyWars_DoR_Landscape.apk";
        case GameVersions_Constants.TypeName.Trilogy    : return "TinyWars_Trilogy_Landscape.apk";
        case GameVersions_Constants.TypeName.TinyWars2  : return "TinyWars2_Landscape.apk";
        default                                         : return null;
    }
}

function downloadFile(filename: string): void {
    const a = document.createElement("a");
    a.href  = `https://tinywars.online/game/legacy/file/${filename}`;
    a.click();
}

export function ReactCommonChangeVersionPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Common_View_CommonChangeVersionPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [selectedVersion, setSelectedVersion] = useState<GameVersions_Constants.TypeName>(
        () => (AVAILABLE_VERSIONS.includes(window.GAME_VERSION) ? window.GAME_VERSION : AVAILABLE_VERSIONS[0]),
    );

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        if (selectedVersion === window.GAME_VERSION) {
            GamePanels_Manager.closePanel(config);
            return;
        }
        const url = GameVersions_Utils.getGameEssentialConfig(selectedVersion)?.clientUrl;
        if (url == null) {
            throw Helpers_Misc.newError("CommonChangeVersionPanel._onTouchedBtnConfirm() empty url.");
        }
        window.open(url);
        GamePanels_Manager.closePanel(config);
    };

    const handleDownload = (): void => {
        const filename = getDownloadFilename(selectedVersion);
        if (filename == null) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0555),
            callback   : () => {
                downloadFile(filename);
                GamePanels_Manager.closePanel(config);
            },
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1277)}
            icon={<RefreshCw className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <TwButton
                        variant="ghost"
                        size="sm"
                        icon={<HelpCircle className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0219),
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0143)}
                    </TwButton>

                    <div className="flex flex-wrap items-center gap-2">
                        <TwButton
                            variant="secondary"
                            icon={<Download className="h-3.5 w-3.5" />}
                            onClick={handleDownload}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B1179)}
                        </TwButton>
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0520)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="space-y-2.5">
                {AVAILABLE_VERSIONS.map(version => {
                    const isSelected = version === selectedVersion;
                    const isCurrent  = version === window.GAME_VERSION;
                    return (
                        <button
                            key={version}
                            type="button"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setSelectedVersion(version);
                            }}
                            className="tw-chamfer-control block w-full cursor-pointer text-left transition hover:brightness-110"
                            style={{
                                background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                            }}
                        >
                            <div
                                className="tw-chamfer-control-inner space-y-1 p-3.5"
                                style={{
                                    backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                }}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                        {Lang_Utils.getGameVersionName(version) || Lang_Constants.UndefinedError}
                                    </span>
                                    {isCurrent && (
                                        <TwBadge tone="accent">
                                            {`(${Lang_Utils.getText(Lang_TextType.TextType.B0623)})`}
                                        </TwBadge>
                                    )}
                                </div>
                                <p className="text-xs leading-relaxed" style={{ color : "var(--tw-text-secondary)" }}>
                                    {Lang_Utils.getGameVersionDesc(version) || Lang_Constants.UndefinedError}
                                </p>
                            </div>
                        </button>
                    );
                })}
            </div>
        </TwModalFrame>
    );
}
