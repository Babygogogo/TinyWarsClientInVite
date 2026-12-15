import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tailwind.css";
import { ThemeProvider } from "./theme/ThemeContext.tsx";
import { PrototypeShowcase } from "./prototype/PrototypeShowcase.tsx";

export function mountPrototypeShowcase(rootElement: HTMLElement): void {
    rootElement.style.pointerEvents = "auto";

    createRoot(rootElement).render(
        <StrictMode>
            <ThemeProvider>
                <PrototypeShowcase />
            </ThemeProvider>
        </StrictMode>,
    );
}
