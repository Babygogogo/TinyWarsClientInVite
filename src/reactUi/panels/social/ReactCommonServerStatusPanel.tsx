import { useEffect, useState, type ReactNode } from "react";
import { Activity } from "lucide-react";
import {
    Common_Model_CommonProxy,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonServerStatusPanel,
    type GamePanels_Types,
} from "../../../internal.ts";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

interface ServerStatusData {
    totalAccounts   : string;
    totalOnlineTime : string;
    newAccounts     : string;
    activeAccounts  : string;
    ongoingMpwInfo  : string;
}

export function ReactCommonServerStatusPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Common_View_CommonServerStatusPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [status, setStatus] = useState<ServerStatusData | null>(null);

    useEffect(() => {
        Common_Model_CommonProxy.reqCommonGetServerStatus();
    }, []);

    useNotify("MsgCommonGetServerStatus", e => {
        const data            = Helpers_Misc.getExisted(e.data).msg;
        const totalOnlineTime = data.getTotalOnlineTime();
        const activeAccounts  = data.getActiveAccounts();
        const newAccounts     = data.getNewAccounts();
        const ongoingMpwInfo  = data.getOngoingMpwInfo();

        setStatus({
            totalAccounts   : `${data.getTotalAccounts() ?? Lang_Constants.UndefinedError}`,
            totalOnlineTime : totalOnlineTime == null ? Lang_Constants.UndefinedError : Lang_Utils.getTimeDurationText(totalOnlineTime, " "),
            activeAccounts  : activeAccounts == null ? Lang_Constants.UndefinedError : activeAccounts.join(" / "),
            newAccounts     : newAccounts == null ? Lang_Constants.UndefinedError : newAccounts.join(" / "),
            ongoingMpwInfo  : ongoingMpwInfo == null
                ? Lang_Constants.UndefinedError
                : `${ongoingMpwInfo[0]} (${Lang_Utils.getText(Lang_TextType.TextType.Players)}: ${ongoingMpwInfo[1]})`,
        });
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

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0327)}
            icon={<Activity className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="space-y-2.5 text-xs tabular-nums">
                <StatRow label={Lang_Utils.getText(Lang_TextType.TextType.B0328)} value={status?.totalAccounts ?? "..."} />
                <StatRow label={Lang_Utils.getText(Lang_TextType.TextType.B0329)} value={status?.totalOnlineTime ?? "..."} />
                <StatRow label={Lang_Utils.getText(Lang_TextType.TextType.B0330)} value={status?.newAccounts ?? "..."} />
                <StatRow label={Lang_Utils.getText(Lang_TextType.TextType.B0331)} value={status?.activeAccounts ?? "..."} />
                <StatRow label={Lang_Utils.getText(Lang_TextType.TextType.B1101)} value={status?.ongoingMpwInfo ?? "..."} />
            </div>
        </TwModalFrame>
    );
}

function StatRow({ label, value }: { label: string | null; value: string }): ReactNode {
    return (
        <div className="tw-elevated-surface flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span style={{ color : "var(--tw-text-muted)" }}>{label ?? "--"}</span>
            <span className="font-bold" style={{ color : "var(--tw-text-primary)" }}>{value}</span>
        </div>
    );
}
