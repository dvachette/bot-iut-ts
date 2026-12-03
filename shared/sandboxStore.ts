// shared/sandboxStore.ts — Node side: storage of sandbox calendars, shared by the bot and the web backend.
import fs from "fs";
import type { SandboxStore } from "./sandbox";

// Global (not per guild): the sandbox only exists on test instances.
export const SANDBOX_STORE_PATH = "var/sandbox.json";

export function readSandboxStore(): SandboxStore {
    if (!fs.existsSync(SANDBOX_STORE_PATH)) {
        return {};
    }
    return JSON.parse(fs.readFileSync(SANDBOX_STORE_PATH, "utf-8")) as SandboxStore;
}
