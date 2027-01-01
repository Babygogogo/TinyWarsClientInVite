import { Lang_TextType } from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { RegisterForm } from "./RegisterForm.tsx";

export interface RegisterModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function RegisterModal({ open, onClose }: RegisterModalProps) {
    const { t } = useLang();

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserRegisterPanel"
            scope="route"
            size="md"
            title={t(Lang_TextType.TextType.B0174)}
        >
            <RegisterForm
                onSuccess={onClose}
                onCancel={onClose}
            />
        </AdaptiveOverlay>
    );
}
