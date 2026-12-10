import * as fs from "fs";
import { getGuildDataPath } from "./guildData";
import { writeAtomic } from "./files";

// What a member receives by direct message, for the groups they follow.
export interface Subscription {
    readonly groups: readonly string[];
    readonly daily: boolean; // next day's timetable, sent with the 18:00 post
    readonly weekly: boolean; // next week's timetable, sent with the Sunday post
    readonly changes: boolean; // change alerts from the watcher
}

export type SubscriptionKind = "daily" | "weekly" | "changes";

// User id -> subscription
export type SubscriptionStore = Record<string, Subscription>;

export function readSubscriptions(guildId: string): SubscriptionStore {
    const filePath = getGuildDataPath(guildId, "subscriptions");
    if (!fs.existsSync(filePath)) {
        return {};
    }
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as SubscriptionStore;
}

export function writeSubscriptions(guildId: string, store: SubscriptionStore): void {
    writeAtomic(getGuildDataPath(guildId, "subscriptions"), JSON.stringify(store, null, 4));
}

// Adds groups to a member's subscription and sets the kinds; returns a new store.
export function subscribe(
    store: SubscriptionStore,
    userId: string,
    groups: readonly string[],
    kinds: Readonly<Record<SubscriptionKind, boolean>>,
): SubscriptionStore {
    const current = store[userId]?.groups ?? [];
    const merged = [...new Set([...current, ...groups])].sort((a, b) => a.localeCompare(b, "fr"));
    return { ...store, [userId]: { groups: merged, ...kinds } };
}

// Removes one group (or every group when null) from a member's subscription; returns a new store.
export function unsubscribe(store: SubscriptionStore, userId: string, group: string | null): SubscriptionStore {
    const current = store[userId];
    if (current === undefined) {
        return store;
    }
    const groups = group === null ? [] : current.groups.filter((name) => name !== group);
    const { [userId]: _removed, ...rest } = store;
    return groups.length === 0 ? rest : { ...rest, [userId]: { ...current, groups } };
}

export function subscribersOf(store: SubscriptionStore, group: string, kind: SubscriptionKind): string[] {
    return Object.entries(store)
        .filter(([, subscription]) => subscription[kind] && subscription.groups.includes(group))
        .map(([userId]) => userId);
}
