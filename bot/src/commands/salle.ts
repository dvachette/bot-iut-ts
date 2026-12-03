import {
    SlashCommandBuilder,
    MessageFlags,
    type AutocompleteInteraction,
    type ChatInputCommandInteraction,
    type CacheType,
} from "discord.js";
import type { CourseEvent } from "#/courseEvent";
import { buildTimetableEmbeds } from "../util/daily_task";
import { parseIsoDate } from "../util/dateSet";
import { computeAvailability, getRooms } from "../util/rooms";
import { addDays, fetchCourseEventsCached, mondayOf, parisDateTimeToInstant, toParisIsoDate } from "../util/timetable";
import { buildEmbeds, splitLinesIntoFields, toUnixSeconds } from "../util/embeds";
import { logger } from "../logger";

const AUTOCOMPLETE_LIMIT = 25;
const FETCH_CONCURRENCY = 5;
const TIME_PATTERN = /^([01]?\d|2[0-3])[:hH]([0-5]\d)$/;

export const data = new SlashCommandBuilder()
    .setName("salle")
    .setDescription("Emploi du temps et disponibilité des salles")
    .addSubcommand((sub) =>
        sub
            .setName("edt")
            .setDescription("Affiche l'emploi du temps d'une salle")
            .addStringOption((opt) =>
                opt.setName("nom").setDescription("Nom de la salle").setRequired(true).setAutocomplete(true),
            )
            .addStringOption((opt) =>
                opt.setName("date").setDescription("Date au format YYYY-MM-DD (par défaut : aujourd'hui)"),
            )
            .addBooleanOption((opt) =>
                opt.setName("semaine").setDescription("Afficher toute la semaine contenant la date"),
            ),
    )
    .addSubcommand((sub) =>
        sub
            .setName("libres")
            .setDescription("Liste les salles libres à un moment donné")
            .addStringOption((opt) =>
                opt.setName("heure").setDescription("Heure au format HH:MM (par défaut : maintenant)"),
            )
            .addStringOption((opt) =>
                opt.setName("date").setDescription("Date au format YYYY-MM-DD (par défaut : aujourd'hui)"),
            ),
    );

function normalize(text: string): string {
    return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const query = normalize(interaction.options.getFocused());
    const names = interaction.guildId ? Object.keys(getRooms(interaction.guildId)) : [];
    const matches = names
        .filter((name) => normalize(name).includes(query))
        .sort((a, b) => a.localeCompare(b, "fr", { numeric: true }))
        .slice(0, AUTOCOMPLETE_LIMIT);
    await interaction.respond(matches.map((name) => ({ name, value: name })));
}

// Parses the optional date option; null means invalid, undefined means "not given".
function readDate(interaction: ChatInputCommandInteraction): string | null | undefined {
    const raw = interaction.options.getString("date");
    if (raw === null) {
        return undefined;
    }
    const parsed = parseIsoDate(raw);
    return parsed === null ? null : parsed.toISOString().slice(0, 10);
}

async function mapWithConcurrency<T, R>(items: readonly T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array<R>(items.length);
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (nextIndex < items.length) {
            const index = nextIndex;
            nextIndex += 1;
            results[index] = await task(items[index]);
        }
    });
    await Promise.all(workers);
    return results;
}

async function showRoomTimetable(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
    const rooms = getRooms(guildId);
    const name = interaction.options.getString("nom", true);
    const template = rooms[name];
    if (template === undefined) {
        await interaction.reply({ content: `❌ Salle inconnue : ${name}.`, flags: MessageFlags.Ephemeral });
        return;
    }
    const date = readDate(interaction);
    if (date === null) {
        await interaction.reply({ content: "❌ Date invalide. Format attendu : YYYY-MM-DD.", flags: MessageFlags.Ephemeral });
        return;
    }

    const day = date ?? toParisIsoDate(new Date());
    const week = interaction.options.getBoolean("semaine") ?? false;
    const from = week ? mondayOf(day) : day;
    const to = week ? addDays(from, 6) : day;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    let events: CourseEvent[];
    try {
        events = await fetchCourseEventsCached(template, from, to);
    } catch (error) {
        logger.error(`Failed to fetch timetable of room ${name} (guild ${guildId}): ${error}`);
        await interaction.editReply("❌ Impossible de récupérer l'emploi du temps de cette salle.");
        return;
    }

    const label = week ? `semaine du ${from}` : day;
    if (events.length === 0) {
        await interaction.editReply(`✅ Aucun cours en **${name}** (${label}).`);
        return;
    }
    // Ephemeral replies accept up to 10 embeds per message.
    const embeds = buildTimetableEmbeds(events, `🏫 Salle ${name} — ${label}`);
    await interaction.editReply({ embeds: embeds.slice(0, 10) });
    for (let i = 10; i < embeds.length; i += 10) {
        await interaction.followUp({ embeds: embeds.slice(i, i + 10), flags: MessageFlags.Ephemeral });
    }
}

async function showFreeRooms(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
    const rooms = getRooms(guildId);
    const names = Object.keys(rooms).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
    if (names.length === 0) {
        await interaction.reply({ content: "Aucune salle n'est configurée (onglet Salles de /config gui).", flags: MessageFlags.Ephemeral });
        return;
    }

    const date = readDate(interaction);
    const rawTime = interaction.options.getString("heure");
    const timeMatch = rawTime === null ? null : TIME_PATTERN.exec(rawTime.trim());
    if (date === null || (rawTime !== null && timeMatch === null)) {
        await interaction.reply({ content: "❌ Format attendu : date YYYY-MM-DD, heure HH:MM.", flags: MessageFlags.Ephemeral });
        return;
    }

    const now = new Date();
    const day = date ?? toParisIsoDate(now);
    if (timeMatch === null && day !== toParisIsoDate(now)) {
        await interaction.reply({ content: "❌ Précisez l'heure (HH:MM) pour un autre jour qu'aujourd'hui.", flags: MessageFlags.Ephemeral });
        return;
    }
    const at = timeMatch === null
        ? now
        : parisDateTimeToInstant(day, `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}`);

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const results = await mapWithConcurrency(names, FETCH_CONCURRENCY, async (name) => {
        try {
            return { name, events: await fetchCourseEventsCached(rooms[name], day, day) };
        } catch (error) {
            logger.warn(`Failed to fetch timetable of room ${name} (guild ${guildId}): ${error}`);
            return { name, events: null };
        }
    });

    const freeLines: string[] = [];
    const busyLines: string[] = [];
    const failed: string[] = [];
    for (const { name, events } of results) {
        if (events === null) {
            failed.push(name);
            continue;
        }
        const availability = computeAvailability(events, at);
        if (availability.free) {
            freeLines.push(availability.until === null
                ? `**${name}** — libre jusqu'à la fin de la journée`
                : `**${name}** — libre jusqu'à <t:${toUnixSeconds(availability.until)}:t>`);
        } else {
            busyLines.push(`**${name}** — ${availability.currentEvent.title} (fin <t:${toUnixSeconds(availability.currentEvent.end)}:t>)`);
        }
    }

    const fields = [
        ...splitLinesIntoFields(`✅ Libres (${freeLines.length})`, freeLines, "\n"),
        ...splitLinesIntoFields(`⛔ Occupées (${busyLines.length})`, busyLines, "\n"),
    ];
    const title = `🏫 Salles libres le ${day} à <t:${toUnixSeconds(at)}:t>`;
    const embeds = buildEmbeds(`🏫 Disponibilité des salles le ${day}`, fields, 0x2f855a);
    const warning = failed.length > 0 ? `\n⚠️ Emploi du temps indisponible pour : ${failed.join(", ")}` : "";
    await interaction.editReply({ content: `${title}${warning}`, embeds: embeds.slice(0, 10) });
}

export async function execute(interaction: ChatInputCommandInteraction<CacheType>): Promise<void> {
    if (!interaction.guildId) {
        await interaction.reply({ content: "Commande utilisable uniquement sur un serveur.", flags: MessageFlags.Ephemeral });
        return;
    }
    const subcommand = interaction.options.getSubcommand(true);
    if (subcommand === "edt") {
        await showRoomTimetable(interaction, interaction.guildId);
    } else if (subcommand === "libres") {
        await showFreeRooms(interaction, interaction.guildId);
    } else {
        await interaction.reply({ content: "Sous-commande inconnue.", flags: MessageFlags.Ephemeral });
    }
}
