import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const _defaultConfigDir = fileURLToPath(
    new URL("../../../TinyWarsGameServerCs/Resource/GameConfiguration", import.meta.url),
);

export function getGameConfigDir() {
    const override = process.env.TW_GAME_CONFIG_DIR?.trim();
    return override ? path.resolve(override) : _defaultConfigDir;
}

export function getGameConfigFilePath(versionOrFilename) {
    let filename = versionOrFilename;
    if (!filename.startsWith("FullConfig")) {
        filename = `FullConfig${filename}`;
    }
    if (!filename.endsWith(".bin")) {
        filename = `${filename}.bin`;
    }
    return path.join(getGameConfigDir(), filename);
}

export function readGameConfigBytes(versionOrFilename) {
    const filePath = getGameConfigFilePath(versionOrFilename);
    if (!existsSync(filePath)) {
        throw new Error(
            `Game config fixture not found: ${filePath}. Ensure sibling repo TinyWarsGameServerCs is present or set TW_GAME_CONFIG_DIR.`,
        );
    }
    return readFileSync(filePath);
}
