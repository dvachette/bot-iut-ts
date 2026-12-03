import { EmbedBuilder } from "discord.js";
import type { CourseEvent } from "#/courseEvent";

// Discord embed limits: https://discord.com/developers/docs/resources/message#embed-object-embed-limits
export const EMBED_LIMITS = {
    title: 256,
    fieldName: 256,
    fieldValue: 1024,
    fieldsPerEmbed: 25,
    totalChars: 6000,
} as const;

export interface EmbedField {
    readonly name: string;
    readonly value: string;
}

export function truncate(text: string, max: number): string {
    return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

// Splits lines into fields whose value fits in the field value limit; extra fields are named "(suite)".
export function splitLinesIntoFields(name: string, lines: readonly string[], separator = "\n\n"): EmbedField[] {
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
        name: truncate(index === 0 ? name : `${name} (suite)`, EMBED_LIMITS.fieldName),
        value,
    }));
}

// Groups fields into embeds respecting both the fields count and the total characters limits.
export function packFieldsIntoEmbeds(fields: readonly EmbedField[]): EmbedField[][] {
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

export function buildEmbeds(title: string, fields: readonly EmbedField[], color: number): EmbedBuilder[] {
    const chunks = packFieldsIntoEmbeds(fields);
    return chunks.map((chunk, index) => {
        const suffix = chunks.length > 1 ? ` (${index + 1}/${chunks.length})` : "";
        return new EmbedBuilder()
            .setTitle(truncate(`${title}${suffix}`, EMBED_LIMITS.title))
            .addFields(chunk)
            .setColor(color);
    });
}

export function toUnixSeconds(date: Date): number {
    return Math.floor(date.getTime() / 1000);
}

export function formatDayLabel(date: Date): string {
    return date.toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Paris",
    });
}

export function eventToLine(event: CourseEvent): string {
    const location = event.location || "Lieu inconnu";
    return `**${event.title}** : ${event.teacher}\n<t:${toUnixSeconds(event.start)}:t> - <t:${toUnixSeconds(event.end)}:t> en __${location}__`;
}
