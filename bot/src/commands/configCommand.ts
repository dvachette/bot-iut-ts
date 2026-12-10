// bot/src/commands/configCommand.ts
import {
    SlashCommandBuilder,
    ChatInputCommandInteraction,
    type CacheType,
    MessageFlags,
} from "discord.js";
import { randomBytes } from "crypto";
import { config } from "../config";
import { moduleLogger } from "../logger";

const log = moduleLogger("command");

export const data = new SlashCommandBuilder()
    .setName("config")
    .setDescription("Gère la configuration du bot sur ce serveur")
    .addSubcommand((sub) =>
        sub
            .setName("gui")
            .setDescription("Génère un lien à usage unique vers l'interface web de configuration"),
    );

export async function execute(interaction: ChatInputCommandInteraction<CacheType>): Promise<void> {
    const subcommand = interaction.options.getSubcommand(true);
    if (subcommand !== "gui") {
        await interaction.reply({ content: "Sous-commande inconnue.", flags: MessageFlags.Ephemeral });
        return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guildId = interaction.guildId!;
    const token = randomBytes(32).toString("hex");

    try {
        const response = await fetch(`${config.WEB_INTERNAL_URL}/internal/tokens`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${config.INTERNAL_API_SECRET}`,
            },
            body: JSON.stringify({ token, guildId }),
        });

        if (!response.ok) {
            log.error("Web link registration refused", { guild: guildId, status: response.status });
            await interaction.editReply("❌ Impossible de générer le lien (le service web a refusé la requête).");
            return;
        }
    } catch (error) {
        log.error("Web service unreachable", { guild: guildId, error });
        await interaction.editReply("❌ Impossible de joindre le service web.");
        return;
    }

    const baseUrl = config.WEB_PUBLIC_URL.replace(/\/+$/, "");
    log.info("Web link generated", { guild: guildId, user: interaction.user.id });
    await interaction.editReply(
        `🔗 ${baseUrl}/${token}\nValable 1 heure. Une seule personne à la fois peut utiliser ce lien.`,
    );
}