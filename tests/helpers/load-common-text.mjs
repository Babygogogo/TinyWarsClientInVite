import { readFileSync } from "node:fs";

export function loadCommonTextSplit() {
    return [0, 1, 2].map(lang =>
        JSON.parse(readFileSync(new URL(`../../src/lang/CommonText.${lang}.json`, import.meta.url), "utf8")),
    );
}

export function loadCommonTextTriple() {
    const [zh, en, es] = loadCommonTextSplit();
    const merged = {};
    for (const key of Object.keys(zh)) {
        merged[key] = [zh[key], en[key], es[key]];
    }
    return merged;
}
