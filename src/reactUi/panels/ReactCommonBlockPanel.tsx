import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import type { Common_View_CommonBlockPanel } from "../../internal.ts";
import { TwModalFrame } from "../components/primitives.tsx";
import { useModalKeyboard } from "../hooks/useModalKeyboard.tsx";

export function ReactCommonBlockPanel({
    openData,
}: {
    openData : Common_View_CommonBlockPanel.OpenData | undefined;
}): ReactNode {
    // Swallow keyboard input while blocking modal is active.
    useModalKeyboard(openData != null, () => {
        // intentionally blocked
    });

    if (!openData) {
        return null;
    }

    return (
        <TwModalFrame
            isOpen={true}
            title={openData.title}
            accentTone="info"
            maxWidthClass="max-w-md"
            showCloseButton={false}
            closeOnBackdrop={false}
            icon={<Loader2 className="h-4 w-4 animate-spin" style={{ color : "var(--tw-accent-secondary)" }} />}
        >
            <div className="whitespace-pre-wrap">{openData.content}</div>
        </TwModalFrame>
    );
}
