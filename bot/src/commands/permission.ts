import {
    MessageFlags,
    SlashCommandBuilder,
    type AutocompleteInteraction,
    type CacheType,
    type ChatInputCommandInteraction,
    type SlashCommandStringOption,
} from "discord.js";
import { getGuildConfig } from "../util/guildData";
import { getPermissions, savePermissions, type PermissionGroup } from "../util/perm";
import { truncate } from "../util/embeds";
import { moduleLogger } from "../logger";
// Circular import (index.ts imports this file): only read inside functions, once every module is loaded.
import { commands } from "./index";

const log = moduleLogger("permission");
const MAX_REPLY_LENGTH = 2000;
const AUTOCOMPLETE_LIMIT = 25;
const MAX_CHOICE_LENGTH = 100;
// Commands that change the bot's configuration: granting them to everyone deserves a warning.
const SENSITIVE_COMMANDS: ReadonlySet<string> = new Set(["permission", "config", "edt_config", "broadcast", "role", "detection"]);

function commandDescriptions(): Map<string, string> {
    return new Map(Object.values(commands).map((command) => [command.data.name, command.data.description]));
}

const commandOption = (description: string, required = true) => (option: SlashCommandStringOption) =>
    option.setName("commande").setDescription(description).setRequired(required).setAutocomplete(true);

export const data = new SlashCommandBuilder()
    .setName("permission")
    .setDescription("Choisir quels rôles peuvent utiliser chaque commande du bot")
    .addSubcommand((sub) =>
        sub
            .setName("accorder")
            .setDescription("Autorise un rôle à utiliser une commande")
            .addStringOption(commandOption("Commande à autoriser"))
            .addRoleOption((option) => option.setName("role").setDescription("Rôle autorisé (@everyone : tout le monde)").setRequired(true)),
    )
    .addSubcommand((sub) =>
        sub
            .setName("retirer")
            .setDescription("Retire à un rôle le droit d'utiliser une commande")
            .addStringOption(commandOption("Commande concernée"))
            .addRoleOption((option) => option.setName("role").setDescription("Rôle à retirer").setRequired(true)),
    )
    .addSubcommand((sub) =>
        sub
            .setName("voir")
            .setDescription("Affiche qui peut utiliser quoi (tout, une commande ou un rôle)")
            .addStringOption(commandOption("Commande à détailler", false))
            .addRoleOption((option) => option.setName("role").setDescription("Rôle dont lister les commandes")),
    )
    .addSubcommand((sub) =>
        sub
            .setName("reinitialiser")
            .setDescription("Retire tous les rôles d'une commande (elle redevient réservée aux admins)")
            .addStringOption(commandOption("Commande à réinitialiser")),
    );

export async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const query = interaction.options.getFocused().toLowerCase();
    const choices = [...commandDescriptions()]
        .filter(([name, description]) => name.includes(query) || description.toLowerCase().includes(query))
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(0, AUTOCOMPLETE_LIMIT)
        .map(([name, description]) => ({ name: truncate(`/${name} — ${description}`, MAX_CHOICE_LENGTH), value: name }));
    await interaction.respond(choices);
}

function reply(interaction: ChatInputCommandInteraction, content: string): Promise<unknown> {
    // Role mentions are displayed but never ping anyone.
    return interaction.reply({ content: truncate(content, MAX_REPLY_LENGTH), allowedMentions: { parse: [] }, flags: MessageFlags.Ephemeral });
}

function roleMention(roleId: string, guildId: string): string {
    return roleId === guildId ? "@everyone" : `<@&${roleId}>`;
}

// Accepts "/salle" as well as "salle"; null when no such command exists.
function resolveCommand(raw: string): string | null {
    const name = raw.trim().replace(/^\//, "").toLowerCase();
    return commandDescriptions().has(name) ? name : null;
}

function adminFooter(guildId: string): string {
    const adminRoleId = getGuildConfig(guildId).adminRoleId;
    return "\n\n*Le propriétaire, les administrateurs du serveur"
        + (adminRoleId ? ` et le rôle ${roleMention(adminRoleId, guildId)}` : "")
        + " peuvent toujours tout utiliser.*";
}

function overview(permissions: PermissionGroup, guildId: string): string {
    const lines = [...commandDescriptions().keys()].sort().map((name) => {
        const roles = permissions[name] ?? [];
        return `**/${name}** : ${roles.length === 0 ? "admins uniquement" : roles.map((id) => roleMention(id, guildId)).join(", ")}`;
    });
    return `Qui peut utiliser quoi :\n${lines.join("\n")}${adminFooter(guildId)}`;
}

export async function execute(interaction: ChatInputCommandInteraction<CacheType>): Promise<void> {
    const guildId = interaction.guildId;
    if (!guildId) {
        await interaction.reply({ content: "Commande utilisable uniquement sur un serveur.", flags: MessageFlags.Ephemeral });
        return;
    }
    const subcommand = interaction.options.getSubcommand(true);
    const rawCommand = interaction.options.getString("commande");
    const role = interaction.options.getRole("role");
    const permissions = getPermissions(guildId);

    const command = rawCommand === null ? null : resolveCommand(rawCommand);
    if (rawCommand !== null && command === null) {
        await reply(interaction, `La commande \`${rawCommand}\` n'existe pas. Choisissez-la dans la liste proposée.`);
        return;
    }

    if (subcommand === "voir") {
        if (command !== null) {
            const roles = permissions[command] ?? [];
            await reply(interaction, roles.length === 0
                ? `**/${command}** est réservée aux admins.${adminFooter(guildId)}`
                : `**/${command}** est utilisable par : ${roles.map((id) => roleMention(id, guildId)).join(", ")}${adminFooter(guildId)}`);
        } else if (role !== null) {
            const allowed = Object.keys(permissions).filter((name) => permissions[name].includes(role.id) || permissions[name].includes(guildId)).sort();
            await reply(interaction, allowed.length === 0
                ? `${roleMention(role.id, guildId)} ne peut utiliser aucune commande.${adminFooter(guildId)}`
                : `${roleMention(role.id, guildId)} peut utiliser : ${allowed.map((name) => `**/${name}**`).join(", ")}`
                    + (role.id !== guildId && allowed.some((name) => permissions[name].includes(guildId)) ? "\n*(y compris les commandes ouvertes à @everyone)*" : ""));
        } else {
            await reply(interaction, overview(permissions, guildId));
        }
        return;
    }

    if (command === null) {
        await reply(interaction, "Précisez une commande.");
        return;
    }
    const current = permissions[command] ?? [];

    switch (subcommand) {
        case "accorder": {
            if (role === null) {
                return;
            }
            if (current.includes(role.id)) {
                await reply(interaction, `${roleMention(role.id, guildId)} peut déjà utiliser **/${command}**.`);
                return;
            }
            permissions[command] = [...current, role.id];
            savePermissions(permissions, guildId);
            log.info("Permission granted", { guild: guildId, command, role: role.id, by: interaction.user.id });
            const warning = role.id === guildId && SENSITIVE_COMMANDS.has(command)
                ? `\n⚠️ **/${command}** modifie la configuration du bot : tout le monde peut maintenant l'utiliser.`
                : "";
            await reply(interaction, `✅ ${roleMention(role.id, guildId)} peut maintenant utiliser **/${command}**.${warning}`);
            return;
        }
        case "retirer": {
            if (role === null) {
                return;
            }
            if (!current.includes(role.id)) {
                await reply(interaction, `${roleMention(role.id, guildId)} n'avait pas accès à **/${command}**.`);
                return;
            }
            const remaining = current.filter((id) => id !== role.id);
            if (remaining.length === 0) {
                delete permissions[command];
            } else {
                permissions[command] = remaining;
            }
            savePermissions(permissions, guildId);
            log.info("Permission revoked", { guild: guildId, command, role: role.id, by: interaction.user.id });
            await reply(interaction, `✅ ${roleMention(role.id, guildId)} ne peut plus utiliser **/${command}**.`
                + (remaining.length === 0 ? " Elle est désormais réservée aux admins." : ""));
            return;
        }
        case "reinitialiser":
            if (current.length === 0) {
                await reply(interaction, `**/${command}** est déjà réservée aux admins.`);
                return;
            }
            delete permissions[command];
            savePermissions(permissions, guildId);
            log.info("Permissions reset", { guild: guildId, command, by: interaction.user.id });
            await reply(interaction, `✅ **/${command}** est de nouveau réservée aux admins (${current.length} rôle(s) retiré(s)).`);
            return;
        default:
            await reply(interaction, "Sous-commande inconnue.");
    }
}
