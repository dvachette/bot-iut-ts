import fs from "fs";
import { EmbedBuilder } from "discord.js";
import type { CourseEvent } from "#/courseEvent";
import { getGuildConfig } from "#/guildData";
import { getEdtGroups } from "./getGroups";
import { addDays, toParisIsoDate } from "./timetable";
import { fetchCourseEvents } from "../sources";
import { countEventsInRange, deserializeSnapshot, diffSnapshots, serializeSnapshot, type EventChange, type TimetableSnapshot } from "./eventDiff";
import { buildEmbeds, splitLinesIntoFields, toUnixSeconds, type EmbedField } from "./embeds";
import { sendMessage } from "./send";
import { writeAtomic } from "./files";
import { logger } from "../logger";

// An empty calendar replacing a non-empty one is accepted only after this many consecutive polls:
// ADE sometimes serves empty files, and trusting them would report every course as cancelled.
const EMPTY_RESULTS_BEFORE_TRUST = 3;
const CHANGE_COLOR = 0xdd6b20;

type StoredSnapshot = TimetableSnapshot & { readonly url: string };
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
        logger.warn(`Ignoring unreadable snapshot ${filePath}: ${error}`);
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

async function notifyChanges(channelId: string, roleId: string | null, group: string, changes: readonly EventChange[]): Promise<void> {
    const embeds = buildChangeEmbeds(group, changes);
    for (const [index, embed] of embeds.entries()) {
        const mention = index === 0 && roleId !== null;
        await sendMessage(channelId, {
            content: mention ? `<@&${roleId}>` : undefined,
            embeds: [embed],
            allowedMentions: { roles: mention ? [roleId] : [] },
        });
    }
}

export interface GroupWatchResult {
    readonly group: string;
    readonly outcome: "baseline" | "unchanged" | "changed" | "download-failed" | "empty-ignored" | "error";
    readonly changes: number;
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
        logger.warn(`Change watch: download failed for group ${group} (guild ${guildId}), keeping previous snapshot: ${error}`);
        return { group, outcome: "download-failed", changes: 0 };
    }

    const next: StoredSnapshot = { url: entry.edturl, ...window, events };
    const previous = readSnapshot(guildId, group);
    if (previous === null || previous.url !== entry.edturl) {
        writeSnapshot(guildId, group, next);
        logger.info(`Change watch: baseline stored for group ${group} (guild ${guildId}), ${events.length} event(s).`);
        return { group, outcome: "baseline", changes: 0 };
    }

    const streakKey = `${guildId}/${group}`;
    if (events.length === 0 && countEventsInRange(previous, window.from, window.to) > 0) {
        const streak = (emptyStreaks.get(streakKey) ?? 0) + 1;
        emptyStreaks.set(streakKey, streak);
        if (streak < EMPTY_RESULTS_BEFORE_TRUST) {
            logger.warn(`Change watch: empty calendar for group ${group} (guild ${guildId}), ignored (${streak}/${EMPTY_RESULTS_BEFORE_TRUST}).`);
            return { group, outcome: "empty-ignored", changes: 0 };
        }
    }
    emptyStreaks.delete(streakKey);

    const changes = diffSnapshots(previous, next, now);
    writeSnapshot(guildId, group, next);
    if (changes.length === 0) {
        return { group, outcome: "unchanged", changes: 0 };
    }

    logger.info(`Change watch: ${changes.length} change(s) for group ${group} (guild ${guildId}).`);
    await notifyChanges(entry.channel, mentionRole ? entry.role : null, group, changes);
    return { group, outcome: "changed", changes: changes.length };
}

// Returns what happened for each group, or null when detection is disabled for the guild.
export async function watchGuild(guildId: string, fetchEvents: EventsFetcher, now: Date = new Date()): Promise<GroupWatchResult[] | null> {
    const settings = getGuildConfig(guildId);
    if (!settings.watchChanges) {
        return null;
    }
    const groups = getEdtGroups(guildId);
    const from = toParisIsoDate(now);
    const window = { from, to: addDays(from, settings.watchHorizonDays - 1) };

    const results: GroupWatchResult[] = [];
    for (const group of Object.keys(groups)) {
        try {
            results.push(await watchGroup(guildId, group, groups[group], window, settings.watchMentionRole, fetchEvents, now));
        } catch (error) {
            logger.error(`Change watch failed for group ${group} (guild ${guildId}): ${error}`);
            results.push({ group, outcome: "error", changes: 0 });
        }
    }
    removeStaleSnapshots(guildId, new Set(Object.keys(groups)));
    return results;
}

let running = false;

// Polls every guild once. Identical URLs (same group on several servers) are downloaded only once per run.
export async function watchAllGuilds(guildIds: readonly string[]): Promise<void> {
    if (running) {
        logger.warn("Change watch: previous run still in progress, skipping.");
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

    try {
        for (const guildId of guildIds) {
            try {
                await watchGuild(guildId, fetchOnce);
            } catch (error) {
                logger.error(`Change watch failed for guild ${guildId}: ${error}`);
            }
        }
    } finally {
        running = false;
    }
}
