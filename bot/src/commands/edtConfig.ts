import {
    SlashCommandBuilder,
    ChatInputCommandInteraction,
    type CacheType,
    MessageFlags,
} from "discord.js";
import YAML from "yaml";
import { moduleLogger } from "../logger";

const log = moduleLogger("command");
import { getGuildDataPath } from "../util/guildData";
import { validateEdtConfig, type EdtConfig } from "#/edtConfig";
import { writeAtomic } from "../util/files";
import { config } from "../config";


export const data = new SlashCommandBuilder()
    .setName("edt_config")
    .setDescription("Gère la configuration des emplois du temps")
    .addSubcommand((sub) =>
        sub
            .setName("upload")
            .setDescription("Remplace la configuration edt.yaml par un fichier fourni")
            .addAttachmentOption((opt) =>
                opt.setName("fichier").setDescription("Fichier edt.yaml").setRequired(true),
            ),
    );


export async function execute(interaction: ChatInputCommandInteraction<CacheType>) {
    const subcommand = interaction.options.getSubcommand(true);
    if (subcommand !== "upload") {
        await interaction.reply({ content: "Sous-commande inconnue.", flags: MessageFlags.Ephemeral });
        return;
    }

    const attachment = interaction.options.getAttachment("fichier", true);

    if (!attachment.name.endsWith(".yml") && !attachment.name.endsWith(".yaml")) {
        await interaction.reply({ content: "❌ Le fichier doit avoir une extension .yml ou .yaml." });
        return;
    }

    await interaction.deferReply();

    let rawContent: string;
    try {
        const response = await fetch(attachment.url);
        if (!response.ok) {
            await interaction.editReply(`❌ Échec du téléchargement du fichier (HTTP ${response.status}).`);
            return;
        }
        rawContent = await response.text();
    } catch (error) {
        log.warn("edt.yaml attachment download failed", { guild: interaction.guildId ?? undefined, error });
        await interaction.editReply("❌ Échec du téléchargement du fichier.");
        return;
    }

    let parsed: unknown;
    try {
        parsed = YAML.parse(rawContent);
    } catch (error) {
        await interaction.editReply(`❌ YAML invalide : ${error instanceof Error ? error.message : String(error)}`);
        return;
    }

    const guild = interaction.guild;
    if (!guild) {
        await interaction.editReply("❌ Commande utilisable uniquement sur un serveur.");
        return;
    }
    const validationError: string | null = validateEdtConfig(
        parsed,
        new Set(guild.roles.cache.keys()),
        new Set(guild.channels.cache.keys()),
        { allowSandbox: config.SANDBOX_ENABLED },
    );
    if (validationError !== null) {
        await interaction.editReply(`❌ ${validationError}`);
        return;
    }

    const guildId = interaction.guildId!;
    const destPath = getGuildDataPath(guildId, "timetables");

    try {
        writeAtomic(destPath, rawContent);
    } catch (error) {
        log.error("edt.yaml write failed", { guild: guildId, error });
        await interaction.editReply("❌ Échec de l'écriture du fichier de configuration.");
        return;
    }

    const groupCount = Object.keys((parsed as EdtConfig).groups).length;
    log.info("edt.yaml uploaded", { guild: guildId, user: interaction.user.id, groups: groupCount });
    await interaction.editReply(`✅ Configuration mise à jour (${groupCount} groupe(s)).`);
}