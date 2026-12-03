import { EmbedBuilder } from "discord.js";
import { send, sendEmbed } from "./send";
import { getEdtGroups } from "./getGroups";
import { getRangeStart, getRangeEnd, type TimetableRange } from "./dateSet";
import { fetchCourseEvents, toParisIsoDate } from "./timetable";
import { buildEmbeds, eventToLine, formatDayLabel, splitLinesIntoFields, type EmbedField } from "./embeds";
import type { CourseEvent } from "#/courseEvent";
import { logger } from "../logger";

export async function sendTimetables(range: TimetableRange, reference: Date, guildId: string): Promise<void> {
    const isoDate = reference.toISOString().slice(0, 10);
    logger.info(`Sending timetables for guild=${guildId}, range=${range}, reference=${isoDate}`);

    const startIsoDate = getRangeStart(range, reference).toISOString().slice(0, 10);
    const endIsoDate = getRangeEnd(range, reference).toISOString().slice(0, 10);
    const rangeLabel = range === "day" ? `le ${isoDate}` : `la semaine du ${isoDate}`;
    const groups = getEdtGroups(guildId);

    for (const group in groups) {
        const groupData = groups[group];
        if (!groupData.channel) {
            logger.warn(`No channel found for group ${group} in guild ${guildId}. Skipping.`);
            continue;
        }

        let events: CourseEvent[];
        try {
            events = await fetchCourseEvents(groupData.edturl, startIsoDate, endIsoDate);
        } catch (error) {
            logger.error(`Failed to download timetable for group ${group} (guild ${guildId}): ${error}`);
            await send(groupData.channel, `Aucun calendrier trouvé pour le groupe ${group}.`);
            continue;
        }

        if (events.length === 0) {
            await send(groupData.channel, `Aucun événement trouvé pour le groupe ${group}.`);
            continue;
        }

        for (const embed of buildTimetableEmbeds(events, `📅 Emploi du temps pour le groupe ${group} ${rangeLabel}`)) {
            await sendEmbed(groupData.channel, embed);
        }
    }

    logger.info(`Timetables sent for guild=${guildId}, range=${range}, reference=${isoDate}`);
}

export function buildTimetableEmbeds(events: readonly CourseEvent[], title: string): EmbedBuilder[] {
    return buildEmbeds(title, groupEventsByDay(events), 0x2b6cb0);
}

function groupEventsByDay(events: readonly CourseEvent[]): EmbedField[] {
    const byDay = new Map<string, CourseEvent[]>();
    for (const event of events) {
        const dayKey = toParisIsoDate(event.start);
        if (!byDay.has(dayKey)) {
            byDay.set(dayKey, []);
        }
        byDay.get(dayKey)!.push(event);
    }

    return Array.from(byDay.values()).flatMap((dayEvents) =>
        splitLinesIntoFields(`🗓️ **${formatDayLabel(dayEvents[0].start)}**`, dayEvents.map(eventToLine)),
    );
}
