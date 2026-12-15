import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Disc3, HelpCircle, Search, X } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Sounds_Utils,
    type GamePanels_Types,
    type Sounds_Panels_ChooseSingleBgmPanel,
} from "../../../internal.ts";
import { TwBadge, TwButton, TwEmptyState, TwInput, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactSoundsChooseSingleBgmPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Sounds_Panels_ChooseSingleBgmPanel.OpenData>;
    openData : Sounds_Panels_ChooseSingleBgmPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [filterText, setFilterText]     = useState("");
    const [selectedBgm, setSelectedBgm]   = useState<number>(() => openData?.currentBgmCode ?? Sounds_SoundPlayer.getPlayingBgmCode());
    const [, setTick]                     = useState(0);

    useEffect(() => {
        setSelectedBgm(openData?.currentBgmCode ?? Sounds_SoundPlayer.getPlayingBgmCode());
        setFilterText("");
    }, [openData]);

    useNotify("SoundManagerPlayingBgmCodeChanged", () => setTick(v => v + 1));

    const handleCancel = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        openData?.callbackOnCancel?.();
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleCancel();
        }
    });

    const handleConfirm = (bgmCode: number): void => {
        if (!openData) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        const cb = openData.callbackOnConfirm;
        GamePanels_Manager.closePanel(config);
        cb(bgmCode);
    };

    const filteredBgms = useMemo(() => {
        if (!openData) {
            return [];
        }
        const query = filterText.trim().toLowerCase();
        return Sounds_Utils.getAllBgmCodeArray().filter(bgmCode => {
            if (!query) {
                return true;
            }
            const name = Lang_Utils.getBgmSfxName(bgmCode, openData.gameConfig)?.toLowerCase();
            return (name != null) && (name.indexOf(query) >= 0);
        });
    }, [filterText, openData]);

    if (!openData) {
        return null;
    }

    const ongoingCode = Sounds_SoundPlayer.getPlayingBgmCode();
    const ongoingName = Lang_Utils.getBgmSfxName(ongoingCode, openData.gameConfig) ?? "----";

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0541)}
            icon={<Disc3 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleCancel}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <TwButton
                        variant="ghost"
                        size="sm"
                        icon={<HelpCircle className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0820),
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0143)}
                    </TwButton>

                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleCancel}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton
                            variant="primary"
                            icon={<Check className="h-4 w-4" />}
                            onClick={() => handleConfirm(selectedBgm)}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="space-y-3">
                {/* Ongoing BGM bar */}
                <button
                    type="button"
                    onClick={() => handleConfirm(ongoingCode)}
                    className="tw-elevated-surface flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left transition hover:brightness-110"
                >
                    <span className="text-xs font-semibold" style={{ color : "var(--tw-text-muted)" }}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B1281)}
                    </span>
                    <TwBadge tone="accent">{ongoingName}</TwBadge>
                </button>

                {/* Filter input */}
                <div className="flex items-end gap-2">
                    <div className="flex-1">
                        <TwInput
                            icon={<Search className="h-4 w-4" />}
                            value={filterText}
                            onChange={e => setFilterText(e.target.value)}
                            placeholder={Lang_Utils.getText(Lang_TextType.TextType.B0132)}
                        />
                    </div>
                    {filterText && (
                        <TwButton
                            variant="secondary"
                            icon={<X className="h-4 w-4" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setFilterText("");
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                    )}
                </div>

                {/* BGM list */}
                {filteredBgms.length === 0 ? (
                    <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                ) : (
                    <div className="tw-scrollbar tw-touch-scroll max-h-[42vh] space-y-1.5 overflow-y-auto pr-1">
                        {filteredBgms.map(bgmCode => {
                            const fullName   = Lang_Utils.getBgmSfxName(bgmCode, openData.gameConfig) ?? "--";
                            const splitIndex = fullName.lastIndexOf("(");
                            const mainName   = splitIndex > 0 ? fullName.slice(0, splitIndex).trim() : fullName;
                            const tagName    = splitIndex > 0 ? fullName.slice(splitIndex).trim() : null;
                            const isSelected = bgmCode === selectedBgm;

                            return (
                                <div
                                    key={bgmCode}
                                    className="tw-chamfer-control flex items-center justify-between gap-2"
                                    style={{
                                        background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                                    }}
                                >
                                    <div
                                        className="tw-chamfer-control-inner flex w-full items-center justify-between gap-2 px-3 py-2"
                                        style={{
                                            backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                        }}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => {
                                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                                Sounds_SoundPlayer.playBgm(bgmCode);
                                                setSelectedBgm(bgmCode);
                                            }}
                                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                                        >
                                            <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                                {mainName}
                                            </span>
                                            {tagName && <TwBadge tone="neutral">{tagName}</TwBadge>}
                                        </button>

                                        {isSelected && (
                                            <TwButton
                                                size="sm"
                                                variant="primary"
                                                icon={<Check className="h-3.5 w-3.5" />}
                                                onClick={() => handleConfirm(bgmCode)}
                                            >
                                                {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                                            </TwButton>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </TwModalFrame>
    );
}
