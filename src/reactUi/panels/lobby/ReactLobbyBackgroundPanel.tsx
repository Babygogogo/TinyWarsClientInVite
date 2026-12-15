import type { ReactNode } from "react";
import bg002 from "../../../assets/resource/assets/texture/background/bg_002.png";
import { useTheme } from "../../theme/ThemeContext.tsx";

export function ReactLobbyBackgroundPanel(): ReactNode {
    const { themeId } = useTheme();
    const isLight     = themeId === "warroom-light";

    return (
        <div
            className="pointer-events-none fixed inset-0 overflow-hidden"
            style={{ backgroundColor : "var(--tw-bg-canvas)" }}
        >
            <div
                className="pointer-events-none absolute inset-0 bg-cover bg-center transition-opacity duration-300"
                style={{
                    backgroundImage : `url(${bg002})`,
                    opacity         : isLight ? 0.12 : 0.28,
                }}
            />
            <div
                className="tw-tactical-grid pointer-events-none absolute inset-0"
                style={{
                    background : isLight
                        ? "linear-gradient(180deg, rgba(238,242,247,0.86) 0%, rgba(238,242,247,0.75) 55%, rgba(238,242,247,0.92) 100%)"
                        : "linear-gradient(180deg, rgba(8,13,22,0.82) 0%, rgba(11,16,25,0.68) 55%, rgba(7,11,18,0.94) 100%)",
                }}
            />
        </div>
    );
}
