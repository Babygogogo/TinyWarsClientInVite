import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins : [react()],
    test    : {
        environment  : "happy-dom",
        include      : ["tests/react/**/*.test.{ts,tsx}"],
        setupFiles   : ["./tests/react/setup.ts"],
        restoreMocks : true,
        clearMocks   : true,
    },
});
