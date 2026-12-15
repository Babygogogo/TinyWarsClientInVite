import { useState, type FormEvent, type ReactNode } from "react";
import { KeyRound, LogIn, ShieldCheck, User, UserPlus } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_NoSleep,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    Users_Utils,
} from "../../../internal.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwBadge, TwButton, TwInput, TwPanel } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserLoginPanel(): ReactNode {
    useGameLanguage();

    const [account, setAccount]                 = useState(() => LocalData_Storage.getAccount());
    const [rememberPwd, setRememberPwd]         = useState(() => LocalData_Storage.getIsRememberPassword());
    const [password, setPassword]               = useState(() => (LocalData_Storage.getIsRememberPassword() ? LocalData_Storage.getPassword() : ""));
    const [isLoggingIn, setIsLoggingIn]         = useState(false);

    useNotify("MsgUserLogin", () => {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0000));
        setIsLoggingIn(true);
    });
    useNotify("MsgUserSilentLogin", () => {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0000));
        setIsLoggingIn(true);
    });

    const handleToggleRemember = (): void => {
        Sounds_SoundPlayer.init();
        const next = !rememberPwd;
        LocalData_Storage.setIsRememberPassword(next);
        setRememberPwd(next);
        Sounds_SoundPlayer.playShortSfx(next ? Sounds_Constants.ShortSfxCode.ButtonConfirm01 : Sounds_Constants.ShortSfxCode.ButtonCancel01);
    };

    const handleGuestLogin = (): void => {
        Sounds_SoundPlayer.init();
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        Helpers_NoSleep.enable();

        const silentToken = LocalData_Storage.getSilentLoginToken();
        if (silentToken) {
            Users_Model.setSelfSilentLoginToken(silentToken);
        }
        Users_Proxy.reqUserSilentLogin(silentToken, false);
    };

    const handleRegister = (): void => {
        Sounds_SoundPlayer.init();
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        Helpers_NoSleep.enable();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserRegisterPanel, void 0);
    };

    const handleForgetPassword = (): void => {
        Sounds_SoundPlayer.init();
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetPasswordWithEmailPanel, {
            account : account,
        });
    };

    const handleLogin = (e: FormEvent): void => {
        e.preventDefault();
        Sounds_SoundPlayer.init();
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        Helpers_NoSleep.enable();

        if (!Users_Utils.checkIsAccountValid(account)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0001));
            return;
        }
        if (!Users_Utils.checkIsPasswordValid(password)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0003));
            return;
        }

        LocalData_Storage.setAccount(account);
        LocalData_Storage.setPassword(password);
        Users_Model.setSelfAccount(account);
        Users_Model.setSelfPassword(password);
        Users_Proxy.reqLogin(account, password, false);
    };

    return (
        <div className="pointer-events-none fixed inset-x-0 top-14 bottom-14 flex items-center justify-center overflow-y-auto px-4 py-3 tw-scrollbar tw-touch-scroll sm:px-6">
            <div
                className="pointer-events-auto grid w-full max-w-5xl items-center gap-6 md:grid-cols-[1.05fr_420px]"
                onClick={() => Sounds_SoundPlayer.init()}
            >
                {/* Brand & CO Bust Showcase */}
                <div className="hidden flex-col justify-center md:flex">
                    <div className="relative flex items-end gap-5">
                        <div className="tw-chamfer-shell">
                            <div className="tw-chamfer-panel" style={{ background : "var(--tw-metallic-border)" }}>
                                <div className="tw-chamfer-panel-inner p-2.5">
                                    <SpriteImage
                                        atlas="coBust0001"
                                        frameKey="coBust0001"
                                        width={175}
                                        height={262}
                                        alt="CO Bust"
                                    />
                                    <div
                                        className="mt-1.5 flex items-center justify-between border-t pt-1.5 text-[11px]"
                                        style={{ borderColor : "var(--tw-border-subtle)", color : "var(--tw-text-muted)" }}
                                    >
                                        <span>CO #0001</span>
                                        <span style={{ color : "var(--tw-accent-primary)" }}>RUBINELLE</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-3 pb-2">
                            <TwBadge tone="info">ADVANCE WARS · WEB</TwBadge>
                            <h1
                                className="text-3xl font-extrabold tracking-tight lg:text-4xl"
                                style={{ color : "var(--tw-text-primary)" }}
                            >
                                TINY WARS
                            </h1>
                            <p
                                className="max-w-xs text-sm leading-relaxed"
                                style={{ color : "var(--tw-text-secondary)" }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.A0833)}
                            </p>
                            <div className="flex flex-wrap gap-2 pt-1">
                                <TwBadge tone="accent">{Lang_Utils.getGameVersionName(window.GAME_VERSION)}</TwBadge>
                                <TwBadge tone="neutral">v.{window.CLIENT_VERSION}</TwBadge>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Login Card */}
                <TwPanel
                    title={Lang_Utils.getText(Lang_TextType.TextType.B0173)}
                    subtitle={Lang_Utils.getText(Lang_TextType.TextType.A0195)}
                    headerRight={<TwBadge tone="accent">{Lang_Utils.getGameVersionName(window.GAME_VERSION)}</TwBadge>}
                    bodyClassName="p-5"
                >
                    <form onSubmit={handleLogin} className="space-y-4">
                        <TwInput
                            label={`${Lang_Utils.getText(Lang_TextType.TextType.B0170)}:`}
                            icon={<User className="h-4 w-4" />}
                            value={account}
                            onChange={e => setAccount(e.target.value)}
                            autoComplete="username"
                        />

                        <TwInput
                            label={`${Lang_Utils.getText(Lang_TextType.TextType.B0171)}:`}
                            icon={<KeyRound className="h-4 w-4" />}
                            isPassword
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            autoComplete="current-password"
                        />

                        <div className="flex items-center justify-between text-xs">
                            <label
                                className="flex cursor-pointer items-center gap-2 select-none"
                                style={{ color : "var(--tw-text-secondary)" }}
                            >
                                <input
                                    type="checkbox"
                                    checked={rememberPwd}
                                    onChange={handleToggleRemember}
                                    className="h-3.5 w-3.5"
                                    style={{ accentColor : "var(--tw-accent-primary)" }}
                                />
                                <span>{Lang_Utils.getText(Lang_TextType.TextType.B0172)}</span>
                            </label>

                            <button
                                type="button"
                                onClick={handleForgetPassword}
                                className="cursor-pointer font-medium hover:underline"
                                style={{ color : "var(--tw-accent-secondary)" }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0626)}
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                            <TwButton
                                variant="secondary"
                                icon={<ShieldCheck className="h-4 w-4" />}
                                onClick={handleGuestLogin}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B1487)}
                            </TwButton>
                            <TwButton
                                variant="secondary"
                                icon={<UserPlus className="h-4 w-4" />}
                                onClick={handleRegister}
                            >
                                {`${Lang_Utils.getText(Lang_TextType.TextType.B0174)}*`}
                            </TwButton>
                        </div>

                        <TwButton
                            type="submit"
                            variant="primary"
                            size="lg"
                            disabled={isLoggingIn}
                            className="w-full"
                            icon={<LogIn className="h-4 w-4" />}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0173)}
                        </TwButton>
                    </form>
                </TwPanel>
            </div>
        </div>
    );
}
