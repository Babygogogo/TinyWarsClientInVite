import { useState } from "react";
import { useNotify } from "./useNotify.tsx";

export function useGameLanguage(): number {
    const [rev, setRev] = useState(0);
    useNotify("LanguageChanged", () => {
        setRev(r => r + 1);
    });
    return rev;
}
