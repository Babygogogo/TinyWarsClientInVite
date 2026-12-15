import { useMemo, useState, type ReactNode } from "react";
import { Award, HelpCircle } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Collection,
    Helpers_ImageSource,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Medals_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserMedalPanel,
} from "../../../internal.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwButton, TwEmptyState, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";

function formatMedalTime(timestamp: number): string {
    const t1 = Lang_Utils.getTimestampShortText(timestamp, { hour : false, minute : false, second : false });
    const t2 = Lang_Utils.getTimestampShortText(timestamp, { year : false, month : false, date : false });
    return `${t1} ${t2}`;
}

export function ReactUserMedalPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserMedalPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const ownMedals = useMemo(() => {
        const now = Timer_TimerModel.getServerTimestamp();
        return (Users_Model.getSelfInfo()?.getUserComplexInfo()?.getUserMedalInfo()?.getOwnMedalArray() ?? []).filter(m => {
            const expire = m.getExpireTimestamp();
            return (expire == null) || (expire >= now);
        });
    }, []);

    const [selectedMedalIds, setSelectedMedalIds] = useState<number[]>(() => {
        const initial = Users_Model.getSelfShowMedalIdArray()[0];
        if ((initial != null) && (ownMedals.some(m => m.getMedalId() === initial))) {
            return [initial];
        }
        return [];
    });

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const toggleMedal = (medalId: number): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setSelectedMedalIds(prev => {
            if (prev.includes(medalId)) {
                return prev.filter(id => id !== medalId);
            }
            const max = Medals_Constants.Common.MedalMaxShowCount;
            if (max <= 1) {
                return [medalId];
            }
            return prev.length >= max ? [...prev.slice(1), medalId] : [...prev, medalId];
        });
    };

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        const medalId = selectedMedalIds[0];
        if (medalId != Users_Model.getSelfShowMedalIdArray()[0]) {
            Users_Proxy.reqUserSetShowMedalIdArray(Helpers_Collection.getNonNullElements([medalId]));
        }
        GamePanels_Manager.closePanel(config);
    };

    const activeMedalId = selectedMedalIds.length ? selectedMedalIds[selectedMedalIds.length - 1] : null;
    const activeInfo    = activeMedalId == null ? null : ownMedals.find(m => m.getMedalId() === activeMedalId) ?? null;

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1018)}
            icon={<Award className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <TwButton
                        variant="ghost"
                        size="sm"
                        icon={<HelpCircle className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0402),
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0143)}
                    </TwButton>

                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="space-y-4">
                {ownMedals.length === 0 ? (
                    <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.A0401)} />
                ) : (
                    <div className="grid grid-cols-5 gap-2 sm:grid-cols-7">
                        {ownMedals.map(info => {
                            const medalId    = info.getMedalId();
                            const isSelected = selectedMedalIds.includes(medalId);
                            return (
                                <button
                                    key={medalId}
                                    type="button"
                                    onClick={() => toggleMedal(medalId)}
                                    className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                                    style={{
                                        background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                                    }}
                                >
                                    <div
                                        className="tw-chamfer-control-inner flex items-center justify-center p-2"
                                        style={{
                                            backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                        }}
                                    >
                                        <SpriteImage
                                            atlas="medal"
                                            frameKey={Helpers_ImageSource.getMedal(medalId)}
                                            size={40}
                                        />
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}

                {activeMedalId != null && activeInfo != null && (
                    <div className="tw-elevated-surface space-y-2 p-3.5">
                        <div className="flex items-center gap-3">
                            <SpriteImage
                                atlas="medal"
                                frameKey={Helpers_ImageSource.getMedal(activeMedalId)}
                                size={36}
                            />
                            <div className="text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                {Lang_Utils.getMedalDesc(activeMedalId) ?? Lang_Constants.UndefinedError}
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-1 border-t pt-2 text-[11px] tabular-nums sm:grid-cols-2" style={{ borderColor : "var(--tw-border-subtle)" }}>
                            <div>
                                <span style={{ color : "var(--tw-text-muted)" }}>{`${Lang_Utils.getText(Lang_TextType.TextType.B1020)}: `}</span>
                                <span style={{ color : "var(--tw-text-secondary)" }}>{formatMedalTime(activeInfo.getObtainTimestamp())}</span>
                            </div>
                            <div>
                                <span style={{ color : "var(--tw-text-muted)" }}>{`${Lang_Utils.getText(Lang_TextType.TextType.B1021)}: `}</span>
                                <span style={{ color : "var(--tw-text-secondary)" }}>
                                    {activeInfo.getExpireTimestamp() == null ? "--" : formatMedalTime(activeInfo.getExpireTimestamp()!)}
                                </span>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </TwModalFrame>
    );
}
