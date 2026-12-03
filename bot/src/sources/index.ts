import type { CourseEvent } from "#/courseEvent";
import { parseSandboxUrl } from "#/sandbox";
import { adeSource } from "./ade";
import { sandboxSource } from "./sandbox";
import type { TimetableSource } from "./types";

export type { TimetableSource } from "./types";

let sandboxEnabled = false;

// Called once at startup from the configuration (kept out of config.ts so tests need no environment).
export function configureSources(options: { readonly sandboxEnabled: boolean }): void {
    sandboxEnabled = options.sandboxEnabled;
}

// Picks the source matching a configured URL: sandbox://<name> or an ADE URL template.
export function resolveSource(url: string): TimetableSource {
    const sandboxName = parseSandboxUrl(url);
    if (sandboxName !== null) {
        if (!sandboxEnabled) {
            throw new Error(`Sandbox calendar ${url} used but SANDBOX_ENABLED is off on this instance`);
        }
        return sandboxSource(sandboxName);
    }
    return adeSource(url);
}

// Inclusive range of calendar dates (YYYY-MM-DD, Paris time).
export function fetchCourseEvents(url: string, from: string, to: string): Promise<CourseEvent[]> {
    try {
        return resolveSource(url).fetchEvents(from, to);
    } catch (error) {
        return Promise.reject(error);
    }
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { readonly expiresAt: number; readonly events: Promise<CourseEvent[]> }>();

// Same as fetchCourseEvents, memoized for a few minutes when the source allows it
// (concurrent callers share one request).
export function fetchCourseEventsCached(url: string, from: string, to: string): Promise<CourseEvent[]> {
    let source: TimetableSource;
    try {
        source = resolveSource(url);
    } catch (error) {
        return Promise.reject(error);
    }
    if (!source.cacheable) {
        return source.fetchEvents(from, to);
    }

    const key = `${source.key}|${from}|${to}`;
    const now = Date.now();
    for (const [cachedKey, entry] of cache) {
        if (entry.expiresAt <= now) {
            cache.delete(cachedKey);
        }
    }
    const hit = cache.get(key);
    if (hit !== undefined) {
        return hit.events;
    }
    const events = source.fetchEvents(from, to);
    cache.set(key, { expiresAt: now + CACHE_TTL_MS, events });
    events.catch(() => cache.delete(key));
    return events;
}
