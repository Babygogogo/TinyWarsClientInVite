import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tailwind.css";
import { ThemeProvider } from "./theme/ThemeContext.tsx";
import { PrototypeShowcase } from "./prototype/PrototypeShowcase.tsx";

export function mountPrototypeShowcase(rootElement: HTMLElement): void {
    rootElement.style.display = "block";
    rootElement.style.position = "fixed";
    rootElement.style.inset = "0";
    rootElement.style.zIndex = "2000";
    rootElement.style.pointerEvents = "auto";

    createRoot(rootElement).render(
        <StrictMode>
            <ThemeProvider>
                <PrototypeShowcase />
            </ThemeProvider>
        </StrictMode>,
    );
}
