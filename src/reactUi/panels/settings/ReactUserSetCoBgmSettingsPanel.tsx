import { useEffect, useState, type ReactNode } from "react";
import { Music2, RotateCcw, Users } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ImageSource,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserSetCoBgmSettingsPanel,
} from "../../../internal.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserSetCoBgmSettingsPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Users_Views_UserSetCoBgmSettingsPanel.OpenData>;
    openData : Users_Views_UserSetCoBgmSettingsPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [coCategoryId, setCoCategoryId] = useState<number | null>(
        () => openData?.gameConfig?.getAllEnabledCoCategoryIdArray()[0] ?? null,
    );
    const [, setTick]                     = useState(0);

    useEffect(() => {
        setCoCategoryId(openData?.gameConfig?.getAllEnabledCoCategoryIdArray()[0] ?? null);
    }, [openData?.gameConfig]);

    useNotify("MsgUserSetCoBgmSettings", e => {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        const data = Helpers_Misc.getExisted(e.data).msg;
        if (data.getCoCategoryId() === coCategoryId) {
            setTick(v => v + 1);
        }
    });

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const gameConfig = openData?.gameConfig;
    if (gameConfig == null) {
        return null;
    }

    const coCategoryCfg = coCategoryId == null ? null : gameConfig.getCoCategoryCfg(coCategoryId);
    const coId          = coCategoryId == null ? null : gameConfig.getCoIdByCategoryId(coCategoryId);
    const coEyeKey      = coId == null ? null : Helpers_ImageSource.getCoEye(gameConfig, coId, true);
    const bgmCodeArray  = coCategoryId == null
        ? []
        : (
            Users_Model.getSelfSettings()?.getCoBgmSettings()?.find(v => v.getCoCategoryId() === coCategoryId)?.getBgmCodeArray()
            ?? coCategoryCfg?.getBgmCodeArray()
            ?? []
        );

    const openBgmPicker = (index: 0 | 1 | 2): void => {
        if (coCategoryId == null) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const cfg  = Helpers_Misc.getExisted(gameConfig.getCoCategoryCfg(coCategoryId));
        const arr  = Users_Model.getSelfSettings()?.getCoBgmSettings()?.find(v => v.getCoCategoryId() === coCategoryId)?.getBgmCodeArray()
            ?? cfg.getBgmCodeArray();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SoundsChooseSingleBgmPanel, {
            gameConfig        : gameConfig,
            currentBgmCode    : arr[index],
            callbackOnConfirm : bgmCode => {
                const next: number[] = [arr[0], arr[1], arr[2]];
                next[index] = bgmCode;
                Users_Proxy.reqUserSetCoBgmSettings(coCategoryId, next);
            },
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0992)}
            icon={<Music2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <TwButton
                        variant="secondary"
                        icon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() => {
                            if (coCategoryId == null) {
                                return;
                            }
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
                                callback   : () => {
                                    Users_Proxy.reqUserSetCoBgmSettings(coCategoryId, null);
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0567)}
                    </TwButton>

                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            <div className="space-y-3">
                {/* CO Selector */}
                <div className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                        {coEyeKey && (
                            <div
                                className="overflow-hidden border p-1"
                                style={{ borderColor : "var(--tw-border-strong)", backgroundColor : "var(--tw-bg-input)" }}
                            >
                                <SpriteImage atlas="coHead" frameKey={coEyeKey} width={64} />
                            </div>
                        )}
                        <span className="truncate text-sm font-bold" style={{ color : "var(--tw-text-primary)" }}>
                            {coCategoryCfg?.getName() ?? Lang_Constants.UndefinedError}
                        </span>
                    </div>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Users className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleCoCategoryIdPanel, {
                                availableCoCategoryIdArray : gameConfig.getAllEnabledCoCategoryIdArray(),
                                currentCoCategoryId        : coCategoryId,
                                gameConfig                 : gameConfig,
                                isBan                      : false,
                                callbackOnConfirm          : nextId => {
                                    setCoCategoryId(nextId);
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0425)}
                    </TwButton>
                </div>

                {/* 3 CO BGM Slots */}
                {[
                    { label : Lang_Utils.getText(Lang_TextType.TextType.B0576), idx : 0 as const },
                    { label : Lang_Utils.getText(Lang_TextType.TextType.B0577), idx : 1 as const },
                    { label : Lang_Utils.getText(Lang_TextType.TextType.B0578), idx : 2 as const },
                ].map(row => (
                    <div key={row.idx} className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                        <span className="text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                            {row.label}
                        </span>
                        <TwButton
                            size="sm"
                            variant="secondary"
                            onClick={() => openBgmPicker(row.idx)}
                        >
                            {Lang_Utils.getBgmSfxName(bgmCodeArray[row.idx], gameConfig) ?? Lang_Constants.UndefinedError}
                        </TwButton>
                    </div>
                ))}
            </div>
        </TwModalFrame>
    );
}
