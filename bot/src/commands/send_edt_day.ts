import { ChatInputCommandInteraction, SlashCommandBuilder, type CacheType } from "discord.js";
import { sendTimetables } from "../util/daily_task";
import { moduleLogger } from "../logger";

const log = moduleLogger("command");
import { parseIsoDate, tomorrowInParis } from "../util/dateSet";

export const data = new SlashCommandBuilder()
    .setName("send_edt_day")
    .setDescription("Envoie l'emploi du temps d'un jour donné (par défaut : demain)")
    .addStringOption((opt) =>
        opt
            .setName("date")
            .setDescription("Date au format YYYY-MM-DD (par défaut : demain)")
            .setRequired(false),
    );

export async function execute(interaction: ChatInputCommandInteraction<CacheType>) {
    await interaction.deferReply();

    const guildId = interaction.guildId;
    if (!guildId) {
        await interaction.editReply("❌ Cette commande ne peut être utilisée que sur un serveur.");
        return;
    }
    const dateOption = interaction.options.getString("date");
    let reference: string;

    if (dateOption !== null) {
        const parsed = parseIsoDate(dateOption);
        if (parsed === null) {
            await interaction.editReply("❌ Date invalide. Format attendu : YYYY-MM-DD.");
            return;
        }
        reference = parsed;
    } else {
        reference = tomorrowInParis();
    }
    try {
        await sendTimetables("day", reference, guildId);
        await interaction.editReply("✅ Terminé.");
    } catch (err) {
        await interaction.editReply("❌ Erreur.");
        log.error("Timetable command failed", { guild: guildId, error: err });
    }
}