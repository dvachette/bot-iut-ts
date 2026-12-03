import fs from "fs";
import { EmbedBuilder } from "discord.js";
import type { CourseEvent } from "#/courseEvent";
import { getGuildConfig } from "#/guildData";
import { getEdtGroups } from "./getGroups";
import { addDays, toParisIsoDate } from "./timetable";
import { fetchCourseEvents } from "../sources";
import { countEventsInRange, deserializeSnapshot, diffSnapshots, serializeSnapshot, type EventChange, type StoredSnapshot } from "./eventDiff";
import { buildEmbeds, splitLinesIntoFields, toUnixSeconds, type EmbedField } from "./embeds";
import { sendMessage } from "./send";
import { writeAtomic } from "./files";
import { moduleLogger } from "../logger";
import { notifySubscribers } from "./dmNotify";

const log = moduleLogger("watch");

// An empty calendar replacing a non-empty one is accepted only after this many consecutive polls:
// ADE sometimes serves empty files, and trusting them would report every course as cancelled.
const EMPTY_RESULTS_BEFORE_TRUST = 3;
const CHANGE_COLOR = 0xdd6b20;

type EventsFetcher = (template: string, from: string, to: string) => Promise<CourseEvent[]>;

const emptyStreaks = new Map<string, number>();

function snapshotDir(guildId: string): string {
    return `var/${guildId}/snapshots`;
}

function snapshotPath(guildId: string, group: string): string {
    return `${snapshotDir(guildId)}/${group}.json`;
}

function readSnapshot(guildId: string, group: string): StoredSnapshot | null {
    const filePath = snapshotPath(guildId, group);
    if (!fs.existsSync(filePath)) {
        return null;
    }
    try {
        return deserializeSnapshot(fs.readFileSync(filePath, "utf-8"));
    } catch (error) {
        log.warn("Ignoring unreadable snapshot", { file: filePath, error });
        return null;
    }
}

function writeSnapshot(guildId: string, group: string, snapshot: StoredSnapshot): void {
    writeAtomic(snapshotPath(guildId, group), serializeSnapshot(snapshot));
}

function removeStaleSnapshots(guildId: string, groups: ReadonlySet<string>): void {
    const dir = snapshotDir(guildId);
    if (!fs.existsSync(dir)) {
        return;
    }
    for (const file of fs.readdirSync(dir)) {
        if (file.endsWith(".json") && !groups.has(file.slice(0, -".json".length))) {
            fs.rmSync(`${dir}/${file}`, { force: true });
        }
    }
}

function eventSlot(event: CourseEvent): string {
    return `<t:${toUnixSeconds(event.start)}:F> → <t:${toUnixSeconds(event.end)}:t>`;
}

function describeEvent(event: CourseEvent): string {
    const location = event.location ? ` en __${event.location}__` : "";
    return `**${event.title}**\n${eventSlot(event)}${location}`;
}

function describeModification(before: CourseEvent, after: CourseEvent): string {
    const lines = [`**${after.title}**`];
    if (before.start.getTime() !== after.start.getTime() || before.end.getTime() !== after.end.getTime()) {
        lines.push(`Horaire : ${eventSlot(before)}  ⇒  ${eventSlot(after)}`);
    } else {
        lines.push(eventSlot(after));
    }
    if (before.location !== after.location) {
        lines.push(`Salle : ${before.location || "?"} ⇒ __${after.location || "?"}__`);
    }
    if (before.teacher !== after.teacher) {
        lines.push(`Enseignant : ${before.teacher || "?"} ⇒ ${after.teacher || "?"}`);
    }
    if (before.title !== after.title) {
        lines.push(`Ancien intitulé : ${before.title}`);
    }
    return lines.join("\n");
}

export function buildChangeEmbeds(group: string, changes: readonly EventChange[]): EmbedBuilder[] {
    const added = changes.filter((c) => c.kind === "added").map((c) => describeEvent(c.event));
    const removed = changes.filter((c) => c.kind === "removed").map((c) => describeEvent(c.event));
    const modified = changes.flatMap((c) => (c.kind === "modified" ? [describeModification(c.before, c.after)] : []));

    const fields: EmbedField[] = [
        ...splitLinesIntoFields("✏️ Modifié", modified),
        ...splitLinesIntoFields("➕ Ajouté", added),
        ...splitLinesIntoFields("➖ Annulé", removed),
    ];
    return buildEmbeds(`⚠️ Changement d'emploi du temps — groupe ${group}`, fields, CHANGE_COLOR);
}

// Returns false when at least one message could not be posted (missing channel or permission).
async function notifyChanges(guildId: string, channelId: string, roleId: string | null, group: string, changes: readonly EventChange[]): Promise<boolean> {
    const embeds = buildChangeEmbeds(group, changes);
    await notifySubscribers(guildId, group, "changes", embeds);
    let allSent = true;
    for (const [index, embed] of embeds.entries()) {
        const mention = index === 0 && roleId !== null;
        const sent = await sendMessage(channelId, {
            content: mention ? `<@&${roleId}>` : undefined,
            embeds: [embed],
            allowedMentions: { roles: mention ? [roleId] : [] },
        });
        allSent &&= sent;
    }
    return allSent;
}

export interface GroupWatchResult {
    readonly group: string;
    readonly outcome: "baseline" | "unchanged" | "changed" | "download-failed" | "empty-ignored" | "error";
    readonly changes: number;
    // For "changed": whether the notification could be posted in the group's channel.
    readonly notified?: boolean;
}

async function watchGroup(
    guildId: string,
    group: string,
    entry: { channel: string; role: string; edturl: string },
    window: { from: string; to: string },
    mentionRole: boolean,
    fetchEvents: EventsFetcher,
    now: Date,
): Promise<GroupWatchResult> {
    let events: CourseEvent[];
    try {
        events = await fetchEvents(entry.edturl, window.from, window.to);
    } catch (error) {
        log.warn("Download failed, previous snapshot kept", { guild: guildId, group, error });
        return { group, outcome: "download-failed", changes: 0 };
    }

    const next: StoredSnapshot = { url: entry.edturl, checkedAt: now.toISOString(), ...window, events };
    const previous = readSnapshot(guildId, group);
    if (previous === null || previous.url !== entry.edturl) {
        writeSnapshot(guildId, group, next);
        log.info("Baseline stored", { guild: guildId, group, events: events.length });
        return { group, outcome: "baseline", changes: 0 };
    }

    const streakKey = `${guildId}/${group}`;
    if (events.length === 0 && countEventsInRange(previous, window.from, window.to) > 0) {
        const streak = (emptyStreaks.get(streakKey) ?? 0) + 1;
        emptyStreaks.set(streakKey, streak);
        if (streak < EMPTY_RESULTS_BEFORE_TRUST) {
            log.warn("Empty calendar ignored", { guild: guildId, group, attempt: `${streak}/${EMPTY_RESULTS_BEFORE_TRUST}` });
            return { group, outcome: "empty-ignored", changes: 0 };
        }
    }
    emptyStreaks.delete(streakKey);

    const changes = diffSnapshots(previous, next, now);
    writeSnapshot(guildId, group, next);
    if (changes.length === 0) {
        log.debug("No change", { guild: guildId, group, events: events.length });
        return { group, outcome: "unchanged", changes: 0 };
    }

    log.info("Changes detected", {
        guild: guildId,
        group,
        added: changes.filter((c) => c.kind === "added").length,
        removed: changes.filter((c) => c.kind === "removed").length,
        modified: changes.filter((c) => c.kind === "modified").length,
    });
    const notified = await notifyChanges(guildId, entry.channel, mentionRole ? entry.role : null, group, changes);
    if (!notified) {
        log.error("Changes detected but not posted: check the channel and the bot permissions", { guild: guildId, group, channel: entry.channel });
    }
    return { group, outcome: "changed", changes: changes.length, notified };
}

export type GuildWatchResult =
    | { readonly status: "disabled" }
    | { readonly status: "busy" }
    | { readonly status: "done"; readonly results: readonly GroupWatchResult[] };

// Guilds being checked right now: a manual run and the cron must not notify the same changes twice.
const guildsInProgress = new Set<string>();

// Checks every group of a guild. `force` runs even when automatic detection is disabled in the settings.
export async function watchGuild(
    guildId: string,
    fetchEvents: EventsFetcher,
    options: { readonly now?: Date; readonly force?: boolean } = {},
): Promise<GuildWatchResult> {
    const now = options.now ?? new Date();
    const settings = getGuildConfig(guildId);
    if (!settings.watchChanges && options.force !== true) {
        return { status: "disabled" };
    }
    if (guildsInProgress.has(guildId)) {
        return { status: "busy" };
    }
    guildsInProgress.add(guildId);
    try {
        const groups = getEdtGroups(guildId);
        const from = toParisIsoDate(now);
        const window = { from, to: addDays(from, settings.watchHorizonDays - 1) };

        const results: GroupWatchResult[] = [];
        for (const group of Object.keys(groups)) {
            try {
                results.push(await watchGroup(guildId, group, groups[group], window, settings.watchMentionRole, fetchEvents, now));
            } catch (error) {
                log.error("Group check failed", { guild: guildId, group, error });
                results.push({ group, outcome: "error", changes: 0 });
            }
        }
        removeStaleSnapshots(guildId, new Set(Object.keys(groups)));
        return { status: "done", results };
    } finally {
        guildsInProgress.delete(guildId);
    }
}

export interface GroupWatchStatus {
    readonly group: string;
    readonly source: "ADE" | "bac à sable";
    readonly checkedAt: Date | null;
    readonly events: number | null;
    readonly window: { readonly from: string; readonly to: string } | null;
}

// Last known state of each group, for diagnostics.
export function getWatchStatus(guildId: string): GroupWatchStatus[] {
    const groups = getEdtGroups(guildId);
    return Object.keys(groups).map((group) => {
        const snapshot = readSnapshot(guildId, group);
        const upToDate = snapshot !== null && snapshot.url === groups[group].edturl;
        return {
            group,
            source: groups[group].edturl.startsWith("sandbox://") ? "bac à sable" : "ADE",
            checkedAt: upToDate && snapshot.checkedAt !== undefined ? new Date(snapshot.checkedAt) : null,
            events: upToDate ? snapshot.events.length : null,
            window: upToDate ? { from: snapshot.from, to: snapshot.to } : null,
        };
    });
}

let running = false;

// Polls every guild once. Identical URLs (same group on several servers) are downloaded only once per run.
export async function watchAllGuilds(guildIds: readonly string[]): Promise<void> {
    if (running) {
        log.warn("Previous run still in progress, skipping");
        return;
    }
    running = true;
    const perRun = new Map<string, Promise<CourseEvent[]>>();
    const fetchOnce: EventsFetcher = (template, from, to) => {
        // Guilds may watch different horizons: the key includes the date range.
        const key = `${template}|${from}|${to}`;
        let pending = perRun.get(key);
        if (pending === undefined) {
            pending = fetchCourseEvents(template, from, to);
            perRun.set(key, pending);
        }
        return pending;
    };

    const startedAt = Date.now();
    const totals = { guilds: 0, groups: 0, changes: 0, failures: 0 };
    try {
        for (const guildId of guildIds) {
            try {
                const outcome = await watchGuild(guildId, fetchOnce);
                if (outcome.status !== "done") {
                    continue;
                }
                totals.guilds += 1;
                totals.groups += outcome.results.length;
                totals.changes += outcome.results.reduce((sum, result) => sum + result.changes, 0);
                totals.failures += outcome.results.filter((result) => result.outcome === "download-failed" || result.outcome === "error" || result.notified === false).length;
            } catch (error) {
                log.error("Guild check failed", { guild: guildId, error });
            }
        }
        log.info("Run finished", { ...totals, durationMs: Date.now() - startedAt });
    } finally {
        running = false;
    }
}
