import { useState, type ReactNode } from "react";
import { BookOpen } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonTutorialPanel,
    type GamePanels_Types,
} from "../../../internal.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwBadge, TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";

interface TutorialInfo {
    tutorialId      : number;
    titleTextType   : Lang_TextType.TextType;
    contentTextType : Lang_TextType.TextType;
    img             : string;
}

const TUTORIAL_INFO_ARRAY: readonly TutorialInfo[] = [
    { tutorialId : 1,  titleTextType : Lang_TextType.TextType.B0932, contentTextType : Lang_TextType.TextType.A0321, img : "tutorialContent0001" },
    { tutorialId : 2,  titleTextType : Lang_TextType.TextType.B0933, contentTextType : Lang_TextType.TextType.A0322, img : "tutorialContent0002" },
    { tutorialId : 3,  titleTextType : Lang_TextType.TextType.B0934, contentTextType : Lang_TextType.TextType.A0323, img : "tutorialContent0003" },
    { tutorialId : 4,  titleTextType : Lang_TextType.TextType.B0935, contentTextType : Lang_TextType.TextType.A0324, img : "tutorialContent0004" },
    { tutorialId : 5,  titleTextType : Lang_TextType.TextType.B0936, contentTextType : Lang_TextType.TextType.A0325, img : "tutorialContent0005" },
    { tutorialId : 6,  titleTextType : Lang_TextType.TextType.B0937, contentTextType : Lang_TextType.TextType.A0326, img : "tutorialContent0006" },
    { tutorialId : 7,  titleTextType : Lang_TextType.TextType.B0938, contentTextType : Lang_TextType.TextType.A0327, img : "tutorialContent0007" },
    { tutorialId : 8,  titleTextType : Lang_TextType.TextType.B0939, contentTextType : Lang_TextType.TextType.A0328, img : "tutorialContent0008" },
    { tutorialId : 9,  titleTextType : Lang_TextType.TextType.B0940, contentTextType : Lang_TextType.TextType.A0329, img : "tutorialContent0009" },
    { tutorialId : 10, titleTextType : Lang_TextType.TextType.Fuel,  contentTextType : Lang_TextType.TextType.A0330, img : "tutorialContent0010" },
    { tutorialId : 11, titleTextType : Lang_TextType.TextType.B0942, contentTextType : Lang_TextType.TextType.A0331, img : "tutorialContent0011" },
    { tutorialId : 12, titleTextType : Lang_TextType.TextType.B0943, contentTextType : Lang_TextType.TextType.A0332, img : "tutorialContent0012" },
    { tutorialId : 13, titleTextType : Lang_TextType.TextType.B0944, contentTextType : Lang_TextType.TextType.A0333, img : "tutorialContent0013" },
    { tutorialId : 14, titleTextType : Lang_TextType.TextType.B0945, contentTextType : Lang_TextType.TextType.A0334, img : "tutorialContent0014" },
    { tutorialId : 16, titleTextType : Lang_TextType.TextType.B0947, contentTextType : Lang_TextType.TextType.A0336, img : "tutorialContent0016" },
    { tutorialId : 17, titleTextType : Lang_TextType.TextType.B0438, contentTextType : Lang_TextType.TextType.A0337, img : "tutorialContent0017" },
    { tutorialId : 18, titleTextType : Lang_TextType.TextType.B0949, contentTextType : Lang_TextType.TextType.A0338, img : "tutorialContent0018" },
    { tutorialId : 19, titleTextType : Lang_TextType.TextType.B0950, contentTextType : Lang_TextType.TextType.A0339, img : "tutorialContent0019" },
    { tutorialId : 20, titleTextType : Lang_TextType.TextType.B0951, contentTextType : Lang_TextType.TextType.A0340, img : "tutorialContent0020" },
    { tutorialId : 21, titleTextType : Lang_TextType.TextType.B0952, contentTextType : Lang_TextType.TextType.A0341, img : "tutorialContent0021" },
    { tutorialId : 22, titleTextType : Lang_TextType.TextType.B0953, contentTextType : Lang_TextType.TextType.A0342, img : "tutorialContent0022" },
    { tutorialId : 23, titleTextType : Lang_TextType.TextType.B0954, contentTextType : Lang_TextType.TextType.A0343, img : "tutorialContent0023" },
    { tutorialId : 24, titleTextType : Lang_TextType.TextType.B0955, contentTextType : Lang_TextType.TextType.A0344, img : "tutorialContent0024" },
    { tutorialId : 25, titleTextType : Lang_TextType.TextType.B0956, contentTextType : Lang_TextType.TextType.A0345, img : "tutorialContent0025" },
    { tutorialId : 26, titleTextType : Lang_TextType.TextType.B0957, contentTextType : Lang_TextType.TextType.A0346, img : "tutorialContent0026" },
    { tutorialId : 27, titleTextType : Lang_TextType.TextType.B0958, contentTextType : Lang_TextType.TextType.A0347, img : "tutorialContent0027" },
    { tutorialId : 28, titleTextType : Lang_TextType.TextType.B0959, contentTextType : Lang_TextType.TextType.A0348, img : "tutorialContent0028" },
    { tutorialId : 29, titleTextType : Lang_TextType.TextType.B0960, contentTextType : Lang_TextType.TextType.A0349, img : "tutorialContent0029" },
    { tutorialId : 30, titleTextType : Lang_TextType.TextType.B0961, contentTextType : Lang_TextType.TextType.A0350, img : "tutorialContent0030" },
    { tutorialId : 31, titleTextType : Lang_TextType.TextType.B0962, contentTextType : Lang_TextType.TextType.A0351, img : "tutorialContent0031" },
    { tutorialId : 32, titleTextType : Lang_TextType.TextType.B0963, contentTextType : Lang_TextType.TextType.A0352, img : "tutorialContent0032" },
    { tutorialId : 33, titleTextType : Lang_TextType.TextType.B0964, contentTextType : Lang_TextType.TextType.A0353, img : "tutorialContent0033" },
    { tutorialId : 34, titleTextType : Lang_TextType.TextType.B0965, contentTextType : Lang_TextType.TextType.A0354, img : "tutorialContent0034" },
    { tutorialId : 35, titleTextType : Lang_TextType.TextType.B0966, contentTextType : Lang_TextType.TextType.A0355, img : "tutorialContent0035" },
    { tutorialId : 36, titleTextType : Lang_TextType.TextType.B0967, contentTextType : Lang_TextType.TextType.A0356, img : "tutorialContent0036" },
    { tutorialId : 37, titleTextType : Lang_TextType.TextType.B0968, contentTextType : Lang_TextType.TextType.A0357, img : "tutorialContent0037" },
    { tutorialId : 38, titleTextType : Lang_TextType.TextType.B0969, contentTextType : Lang_TextType.TextType.A0358, img : "tutorialContent0038" },
    { tutorialId : 39, titleTextType : Lang_TextType.TextType.B0970, contentTextType : Lang_TextType.TextType.A0359, img : "tutorialContent0039" },
    { tutorialId : 40, titleTextType : Lang_TextType.TextType.B0971, contentTextType : Lang_TextType.TextType.A0360, img : "tutorialContent0040" },
    { tutorialId : 41, titleTextType : Lang_TextType.TextType.B0972, contentTextType : Lang_TextType.TextType.A0361, img : "tutorialContent0041" },
    { tutorialId : 42, titleTextType : Lang_TextType.TextType.B0973, contentTextType : Lang_TextType.TextType.A0362, img : "tutorialContent0042" },
    { tutorialId : 43, titleTextType : Lang_TextType.TextType.B0974, contentTextType : Lang_TextType.TextType.A0363, img : "tutorialContent0043" },
    { tutorialId : 44, titleTextType : Lang_TextType.TextType.B0975, contentTextType : Lang_TextType.TextType.A0364, img : "tutorialContent0044" },
    { tutorialId : 45, titleTextType : Lang_TextType.TextType.B0976, contentTextType : Lang_TextType.TextType.A0365, img : "tutorialContent0045" },
];

export function ReactCommonTutorialPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Common_View_CommonTutorialPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [selectedIndex, setSelectedIndex] = useState(0);
    const activeInfo                        = TUTORIAL_INFO_ARRAY[selectedIndex] ?? TUTORIAL_INFO_ARRAY[0];

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0978)}
            icon={<BookOpen className="h-4 w-4" style={{ color : "var(--tw-accent-secondary)" }} />}
            accentTone="info"
            maxWidthClass="max-w-4xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0146)}
                </TwButton>
            )}
        >
            <div className="grid gap-4 md:grid-cols-[230px_1fr]">
                {/* Left Index */}
                <div className="tw-scrollbar tw-touch-scroll flex max-h-[54vh] flex-col gap-1 overflow-y-auto pr-1">
                    {TUTORIAL_INFO_ARRAY.map((info, idx) => {
                        const isActive = idx === selectedIndex;
                        return (
                            <button
                                key={info.tutorialId}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedIndex(idx);
                                }}
                                className="tw-chamfer-control-inner flex cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs font-medium transition hover:brightness-110"
                                style={{
                                    backgroundColor : isActive ? "var(--tw-accent-primary)" : "var(--tw-bg-elevated)",
                                    color           : isActive ? "var(--tw-text-on-accent)" : "var(--tw-text-primary)",
                                }}
                            >
                                <span className="shrink-0 font-mono text-[10px] opacity-75 tabular-nums">
                                    {String(idx + 1).padStart(2, "0")}
                                </span>
                                <span className="truncate">{Lang_Utils.getText(info.titleTextType)}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Right Detail */}
                <div className="tw-elevated-surface flex flex-col gap-4 p-4">
                    <div className="flex items-center justify-between gap-2 border-b pb-2.5" style={{ borderColor : "var(--tw-border-subtle)" }}>
                        <h4 className="text-base font-bold" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getText(activeInfo.titleTextType)}
                        </h4>
                        <TwBadge tone="info">#{activeInfo.tutorialId}</TwBadge>
                    </div>

                    <div
                        className="flex items-center justify-center overflow-hidden border p-3"
                        style={{
                            borderColor     : "var(--tw-border-subtle)",
                            backgroundColor : "var(--tw-bg-input)",
                        }}
                    >
                        <SpriteImage
                            atlas="tutorial"
                            frameKey={activeInfo.img}
                            width={340}
                            alt={Lang_Utils.getText(activeInfo.titleTextType)}
                        />
                    </div>

                    <p className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color : "var(--tw-text-secondary)" }}>
                        {Lang_Utils.getText(activeInfo.contentTextType)}
                    </p>
                </div>
            </div>
        </TwModalFrame>
    );
}
