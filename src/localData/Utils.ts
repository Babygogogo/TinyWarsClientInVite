
import {
    Helpers_AppEnv,
} from "../internal.ts";

export function getKeyPrefix(): string {
    return `TinyWarsStorage_${Helpers_AppEnv.getGameVersion()}_`;
}
export function getOldDatabaseName(): string {
    return `TinyWarsDb_${Helpers_AppEnv.getGameVersion()}`;
}
export function getNewDatabaseName(): string {
    return "New" + getOldDatabaseName();
}
export function getNewDatabaseVersion(): number {
    return 10;
}
