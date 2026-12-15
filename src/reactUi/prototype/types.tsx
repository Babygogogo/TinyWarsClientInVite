export type PrototypeSceneId = "login" | "lobby" | "battle" | "spec";

export interface ConfirmRequest {
    title           : string;
    content         : string;
    confirmText?    : string;
    cancelText?     : string;
    dangerConfirm?  : boolean;
    onConfirm       : () => void;
}

export interface SceneProps {
    onToast     : (text: string, tone?: "info" | "success" | "warning") => void;
    onConfirm   : (req: ConfirmRequest) => void;
    onGoScene   : (scene: PrototypeSceneId) => void;
}
