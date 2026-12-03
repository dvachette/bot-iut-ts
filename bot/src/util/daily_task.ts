import { EmbedBuilder } from "discord.js";
import { send, sendEmbed } from "./send";
import { getEdtGroups } from "./getGroups";
import { rangeBounds, type TimetableRange } from "./dateSet";
import { toParisIsoDate } from "./timetable";
import { fetchCourseEvents } from "../sources";
import { buildEmbeds, eventToLine, formatDayLabel, splitLinesIntoFields, type EmbedField } from "./embeds";
import type { CourseEvent } from "#/courseEvent";
import { moduleLogger } from "../logger";
import { notifySubscribers } from "./dmNotify";

const log = moduleLogger("timetable");

// isoDate: a day (YYYY-MM-DD, Paris time) of the day or week to send.
// notifySubscribers: also send it by DM to subscribed members (scheduled posts only, not manual commands).
export async function sendTimetables(
    range: TimetableRange,
    isoDate: string,
    guildId: string,
    options: { readonly notifySubscribers?: boolean } = {},
): Promise<void> {
    const startedAt = Date.now();
    let sent = 0;
    let failed = 0;

    const { from: startIsoDate, to: endIsoDate } = rangeBounds(range, isoDate);
    const rangeLabel = range === "day" ? `le ${isoDate}` : `la semaine du ${startIsoDate}`;
    const groups = getEdtGroups(guildId);

    for (const group in groups) {
        const groupData = groups[group];
        if (!groupData.channel) {
            log.warn("Group has no channel, skipped", { guild: guildId, group });
            continue;
        }

        let events: CourseEvent[];
        try {
            events = await fetchCourseEvents(groupData.edturl, startIsoDate, endIsoDate);
        } catch (error) {
            log.warn("Timetable download failed", { guild: guildId, group, range, from: startIsoDate, to: endIsoDate, error });
            failed += 1;
            await send(groupData.channel, `Aucun calendrier trouvé pour le groupe ${group}.`);
            continue;
        }

        if (events.length === 0) {
            await send(groupData.channel, `Aucun événement trouvé pour le groupe ${group}.`);
            continue;
        }

        const embeds = buildTimetableEmbeds(events, `📅 Emploi du temps pour le groupe ${group} ${rangeLabel}`);
        for (const embed of embeds) {
            await sendEmbed(groupData.channel, embed);
        }
        sent += 1;
        if (options.notifySubscribers === true) {
            await notifySubscribers(guildId, group, range === "day" ? "daily" : "weekly", embeds);
        }
    }

    log.info("Timetables sent", { guild: guildId, range, date: isoDate, groups: Object.keys(groups).length, sent, failed, durationMs: Date.now() - startedAt });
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
