import {
    ChannelType,
    MessageFlags,
    SlashCommandBuilder,
    type AutocompleteInteraction,
    type ChatInputCommandInteraction,
    type CacheType,
    type SlashCommandStringOption,
} from "discord.js";
import * as fs from "fs";
import { send } from "../util/send";
import { getGuildDataPath } from "../util/guildData";
import { writeAtomic } from "../util/files";
import { truncate } from "../util/embeds";

// Broadcast group name -> channel ids
type BroadcastGroups = Record<string, string[]>;

const MAX_GROUP_NAME_LENGTH = 50;
const MAX_REPLY_LENGTH = 2000;
const AUTOCOMPLETE_LIMIT = 25;
const BROADCAST_CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;

function readGroups(guildId: string): BroadcastGroups {
    const filePath = getGuildDataPath(guildId, "groups");
    if (!fs.existsSync(filePath)) {
        return {};
    }
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as BroadcastGroups;
}

function writeGroups(groups: BroadcastGroups, guildId: string): void {
    writeAtomic(getGuildDataPath(guildId, "groups"), JSON.stringify(groups, null, 4));
}

const groupOption = (description: string) => (option: SlashCommandStringOption) =>
    option.setName("groupe").setDescription(description).setRequired(true).setAutocomplete(true);

export const data = new SlashCommandBuilder()
    .setName("broadcast")
    .setDescription("Diffuse des messages dans des groupes de salons")
    .addSubcommand((sub) =>
        sub
            .setName("send")
            .setDescription("Envoie un message dans tous les salons d'un groupe")
            .addStringOption(groupOption("Groupe de diffusion"))
            .addStringOption((option) =>
                option.setName("message").setDescription("Message à envoyer").setRequired(true).setMaxLength(2000),
            ),
    )
    .addSubcommand((sub) =>
        sub
            .setName("create")
            .setDescription("Crée un groupe de diffusion vide")
            .addStringOption((option) =>
                option.setName("groupe").setDescription("Nom du nouveau groupe").setRequired(true).setMaxLength(MAX_GROUP_NAME_LENGTH),
            ),
    )
    .addSubcommand((sub) =>
        sub
            .setName("delete")
            .setDescription("Supprime un groupe de diffusion")
            .addStringOption(groupOption("Groupe à supprimer")),
    )
    .addSubcommand((sub) =>
        sub
            .setName("list")
            .setDescription("Liste les groupes de diffusion, ou les salons d'un groupe")
            .addStringOption((option) =>
                option.setName("groupe").setDescription("Groupe dont lister les salons").setAutocomplete(true),
            ),
    )
    .addSubcommand((sub) =>
        sub
            .setName("add")
            .setDescription("Ajoute un salon à un groupe de diffusion")
            .addStringOption(groupOption("Groupe de diffusion"))
            .addChannelOption((option) =>
                option.setName("salon").setDescription("Salon à ajouter").setRequired(true).addChannelTypes(...BROADCAST_CHANNEL_TYPES),
            ),
    )
    .addSubcommand((sub) =>
        sub
            .setName("remove")
            .setDescription("Retire un salon d'un groupe de diffusion")
            .addStringOption(groupOption("Groupe de diffusion"))
            .addChannelOption((option) =>
                option.setName("salon").setDescription("Salon à retirer").setRequired(true).addChannelTypes(...BROADCAST_CHANNEL_TYPES),
            ),
    );

export async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const query = interaction.options.getFocused().toLowerCase();
    const names = interaction.guildId ? Object.keys(readGroups(interaction.guildId)) : [];
    await interaction.respond(
        names
            .filter((name) => name.toLowerCase().includes(query))
            .sort((a, b) => a.localeCompare(b, "fr"))
            .slice(0, AUTOCOMPLETE_LIMIT)
            .map((name) => ({ name, value: name })),
    );
}

function reply(interaction: ChatInputCommandInteraction, content: string): Promise<unknown> {
    const payload = { content: truncate(content, MAX_REPLY_LENGTH), allowedMentions: { parse: [] } };
    return interaction.deferred || interaction.replied
        ? interaction.editReply(payload)
        : interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

async function sendToGroup(interaction: ChatInputCommandInteraction, groups: BroadcastGroups, group: string): Promise<void> {
    const channels = groups[group];
    if (channels.length === 0) {
        await reply(interaction, `Le groupe **${group}** ne contient aucun salon : ajoutez-en avec \`/broadcast add\`.`);
        return;
    }
    const message = interaction.options.getString("message", true);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const failed: string[] = [];
    for (const channelId of channels) {
        if (!(await send(channelId, message))) {
            failed.push(channelId);
        }
    }
    await reply(interaction, failed.length === 0
        ? `✅ Message envoyé dans les ${channels.length} salon(s) du groupe **${group}**.`
        : `⚠️ Message envoyé dans ${channels.length - failed.length}/${channels.length} salon(s). Échec dans : ${failed.map((id) => `<#${id}>`).join(", ")} (salon supprimé ou permission manquante).`);
}

export async function execute(interaction: ChatInputCommandInteraction<CacheType>): Promise<void> {
    const guildId = interaction.guildId;
    if (!guildId) {
        await interaction.reply({ content: "Commande utilisable uniquement sur un serveur.", flags: MessageFlags.Ephemeral });
        return;
    }
    const subcommand = interaction.options.getSubcommand(true);
    const groups = readGroups(guildId);
    const group = interaction.options.getString("groupe")?.trim() ?? null;

    if (subcommand === "list") {
        if (group === null) {
            const names = Object.keys(groups).sort((a, b) => a.localeCompare(b, "fr"));
            await reply(interaction, names.length === 0
                ? "Aucun groupe de diffusion. Créez-en un avec `/broadcast create`."
                : `Groupes de diffusion :\n${names.map((name) => `- **${name}** (${groups[name].length} salon(s))`).join("\n")}`);
            return;
        }
        if (groups[group] === undefined) {
            await reply(interaction, `Le groupe **${group}** n'existe pas.`);
            return;
        }
        await reply(interaction, groups[group].length === 0
            ? `Le groupe **${group}** ne contient aucun salon.`
            : `Salons du groupe **${group}** :\n${groups[group].map((id) => `- <#${id}>`).join("\n")}`);
        return;
    }

    if (group === null || group.length === 0) {
        await reply(interaction, "Précisez un nom de groupe.");
        return;
    }

    if (subcommand === "create") {
        if (groups[group] !== undefined) {
            await reply(interaction, `Le groupe **${group}** existe déjà.`);
            return;
        }
        groups[group] = [];
        writeGroups(groups, guildId);
        await reply(interaction, `✅ Groupe **${group}** créé. Ajoutez-y des salons avec \`/broadcast add\`.`);
        return;
    }

    if (groups[group] === undefined) {
        await reply(interaction, `Le groupe **${group}** n'existe pas. Créez-le avec \`/broadcast create\`.`);
        return;
    }

    switch (subcommand) {
        case "send":
            await sendToGroup(interaction, groups, group);
            return;
        case "delete":
            delete groups[group];
            writeGroups(groups, guildId);
            await reply(interaction, `✅ Groupe **${group}** supprimé.`);
            return;
        case "add": {
            const channel = interaction.options.getChannel("salon", true);
            if (groups[group].includes(channel.id)) {
                await reply(interaction, `<#${channel.id}> fait déjà partie du groupe **${group}**.`);
                return;
            }
            groups[group].push(channel.id);
            writeGroups(groups, guildId);
            await reply(interaction, `✅ <#${channel.id}> ajouté au groupe **${group}**.`);
            return;
        }
        case "remove": {
            const channel = interaction.options.getChannel("salon", true);
            if (!groups[group].includes(channel.id)) {
                await reply(interaction, `<#${channel.id}> ne fait pas partie du groupe **${group}**.`);
                return;
            }
            groups[group] = groups[group].filter((id) => id !== channel.id);
            writeGroups(groups, guildId);
            await reply(interaction, `✅ <#${channel.id}> retiré du groupe **${group}**.`);
            return;
        }
        default:
            await reply(interaction, "Sous-commande inconnue.");
    }
}
