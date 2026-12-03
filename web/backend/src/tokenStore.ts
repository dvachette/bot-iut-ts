// web/backend/src/tokenStore.ts
import fs from "fs";
import { createHash } from "node:crypto";
import { writeAtomic } from "@/services/guildFiles";
import { moduleLogger } from "@/logger";

const log = moduleLogger("tokens");

interface TokenEntry {
    guildId: string;
    expiresAt: number;
    sessionId: string | null;
}

// Persisted so that links survive a restart or redeploy. Keys are SHA-256 hashes:
// the file never contains a usable link.
const STORE_PATH = "var/web-tokens.json";

const store = new Map<string, TokenEntry>(loadStore());

function hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

function loadStore(): [string, TokenEntry][] {
    try {
        if (!fs.existsSync(STORE_PATH)) {
            return [];
        }
        const entries = Object.entries(JSON.parse(fs.readFileSync(STORE_PATH, "utf-8")) as Record<string, TokenEntry>);
        return entries.filter(([, entry]) => entry.expiresAt > Date.now());
    } catch (error) {
        log.warn("Ignoring unreadable token store", { file: STORE_PATH, error });
        return [];
    }
}

function persist(): void {
    const now = Date.now();
    for (const [key, entry] of store) {
        if (entry.expiresAt < now) {
            store.delete(key);
        }
    }
    try {
        writeAtomic(STORE_PATH, JSON.stringify(Object.fromEntries(store)));
    } catch (error) {
        log.error("Token store not saved", { file: STORE_PATH, error });
    }
}

export function registerToken(token: string, guildId: string, ttlMs: number): void {
    store.set(hashToken(token), { guildId, expiresAt: Date.now() + ttlMs, sessionId: null });
    persist();
}

export function getEntry(token: string): TokenEntry | null {
    const key = hashToken(token);
    const entry = store.get(key);
    if (!entry) {
        return null;
    }
    if (entry.expiresAt < Date.now()) {
        store.delete(key);
        persist();
        return null;
    }
    return entry;
}

// Renvoie true si sessionId obtient/possède déjà le lock, false s'il est pris par une autre session
export function claimOrCheckLock(token: string, sessionId: string): boolean {
    const entry = store.get(hashToken(token));
    if (!entry) {
        return false;
    }
    if (entry.sessionId === null) {
        entry.sessionId = sessionId;
        persist();
        return true;
    }
    return entry.sessionId === sessionId;
}

// Frees the lock held by sessionId so that the link can be opened elsewhere.
export function releaseLock(token: string, sessionId: string): boolean {
    const entry = store.get(hashToken(token));
    if (!entry || entry.sessionId !== sessionId) {
        return false;
    }
    entry.sessionId = null;
    persist();
    return true;
}
