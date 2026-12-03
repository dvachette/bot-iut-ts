import { EmbedBuilder } from "discord.js";
import { send, sendEmbed } from "./send";
import { getEdtGroups } from "./getGroups";
import { cleanupRangeDir, downloadRangeICS } from "./downloadIcs";
import type { TimetableRange } from "./dateSet";
import fs from "fs";
import * as ical from "node-ical";
import { logger } from "../logger";



export async function sendTimetables(range: TimetableRange, reference: Date, guildId: string): Promise<void> {
    logger.info(`Sending timetables for guild=${guildId}, range=${range}, reference=${reference.toISOString().slice(0, 10)}`);

    const dir = await downloadRangeICS(range, reference, guildId);

    try {
        await sendAllGroupsOfGuild(dir, range, reference, guildId);
    } catch (error) {
        logger.error(`Failed to send timetables for guild ${guildId}: ${error}`);
    } finally {
        cleanupRangeDir(dir);
    }

    logger.info(`Timetables sent for guild=${guildId}, range=${range}, reference=${reference.toISOString().slice(0, 10)}`);
}

async function sendAllGroupsOfGuild(dir: string, range: TimetableRange, reference: Date, guildId: string): Promise<void> {
    const groups = getEdtGroups(guildId);

    for (const group in groups) {
        const groupData = groups[group];

        if (!groupData.channel) {
            logger.warn(`No channel found for group ${group} in guild ${guildId}. Skipping.`);
            continue;
        }

        try {
            const embeds = buildEmbedsForGroup(dir, group, range, reference);

            if (embeds === null) {
                await send(groupData.channel, `Aucun calendrier trouvé pour le groupe ${group}.`);
                continue;
            }
            if (embeds.length === 0) {
                await send(groupData.channel, `Aucun événement trouvé pour le groupe ${group}.`);
                continue;
            }

            for (const embed of embeds) {
                await sendEmbed(groupData.channel, embed);
            }
        } catch (error) {
            logger.error(`Failed to process timetable for group ${group} (guild ${guildId}): ${error}`);
        }
    }
}

function buildEmbedsForGroup(
    dir: string,
    group: string,
    range: TimetableRange,
    reference: Date,
): EmbedBuilder[] | null {
    const filePath = `${dir}/${group}.ics`;

    if (!fs.existsSync(filePath)) {
        return null;
    }

    const calendarFile = fs.readFileSync(filePath, "utf8");
    const data = ical.parseICS(calendarFile);

    const events = Object.values(data).filter(
        (entry): entry is ical.VEvent => entry.type === "VEVENT",
    );
    events.sort((a, b) => a.start.getTime() - b.start.getTime());

    if (events.length === 0) {
        return [];
    }

    const isoDate = reference.toISOString().slice(0, 10);
    const rangeLabel = range === "day" ? `le ${isoDate}` : `la semaine du ${isoDate}`;
    const baseTitle = `📅 Emploi du temps pour le groupe ${group} ${rangeLabel}`;
    const embedChunks = packFieldsIntoEmbeds(groupEventsByDay(events));

    return embedChunks.map((fields, index) => {
        const suffix = embedChunks.length > 1 ? ` (${index + 1}/${embedChunks.length})` : "";
        return new EmbedBuilder()
            .setTitle(truncate(`${baseTitle}${suffix}`, EMBED_LIMITS.title))
            .addFields(fields)
            .setColor(0x2b6cb0);
    });
}

// Discord embed limits: https://discord.com/developers/docs/resources/message#embed-object-embed-limits
const EMBED_LIMITS = {
    title: 256,
    fieldName: 256,
    fieldValue: 1024,
    fieldsPerEmbed: 25,
    totalChars: 6000,
} as const;

interface EmbedField {
    readonly name: string;
    readonly value: string;
}

function truncate(text: string, max: number): string {
    return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

// Splits the lines of one day into fields whose value fits in the field value limit.
function buildDayFields(dayLabel: string, lines: readonly string[]): EmbedField[] {
    const separator = "\n\n";
    const values: string[] = [];
    let current = "";

    for (const rawLine of lines) {
        const line = truncate(rawLine, EMBED_LIMITS.fieldValue);
        if (current.length === 0) {
            current = line;
        } else if (current.length + separator.length + line.length <= EMBED_LIMITS.fieldValue) {
            current += separator + line;
        } else {
            values.push(current);
            current = line;
        }
    }
    if (current.length > 0) {
        values.push(current);
    }

    return values.map((value, index) => ({
        name: truncate(index === 0 ? `🗓️ **${dayLabel}**` : `🗓️ **${dayLabel}** (suite)`, EMBED_LIMITS.fieldName),
        value,
    }));
}

// Groups fields into embeds respecting both the fields count and the total characters limits.
function packFieldsIntoEmbeds(fields: readonly EmbedField[]): EmbedField[][] {
    // Reserve room for the title in the total characters budget.
    const budget = EMBED_LIMITS.totalChars - EMBED_LIMITS.title;
    const embeds: EmbedField[][] = [];
    let current: EmbedField[] = [];
    let currentSize = 0;

    for (const field of fields) {
        const size = field.name.length + field.value.length;
        if (current.length > 0 && (current.length >= EMBED_LIMITS.fieldsPerEmbed || currentSize + size > budget)) {
            embeds.push(current);
            current = [];
            currentSize = 0;
        }
        current.push(field);
        currentSize += size;
    }
    if (current.length > 0) {
        embeds.push(current);
    }
    return embeds;
}

function groupEventsByDay(events: readonly ical.VEvent[]): EmbedField[] {
    const byDay = new Map<string, ical.VEvent[]>();

    for (const event of events) {
        const dayKey = event.start.toISOString().slice(0, 10);
        if (!byDay.has(dayKey)) {
            byDay.set(dayKey, []);
        }
        byDay.get(dayKey)!.push(event);
    }

    return Array.from(byDay.values()).flatMap((dayEvents) =>
        buildDayFields(formatDayLabel(dayEvents[0].start), dayEvents.map(eventToLine)),
    );
}

function formatDayLabel(date: Date): string {
    return date.toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
    });
}

function eventToLine(event: ical.VEvent): string {
    const startTs = Math.floor(event.start.getTime() / 1000);
    const endTs = Math.floor(event.end.getTime() / 1000);

    const descriptionLines = (event.description ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .reverse();
    const description = descriptionLines.length >= 2 ? descriptionLines[1] : "";

    const location = event.location ? event.location : "Lieu inconnu";
    const summary = event.summary ?? "Sans titre";

    return `**${summary}** : ${description}\n<t:${startTs}:t> - <t:${endTs}:t> en __${location}__`;
}
