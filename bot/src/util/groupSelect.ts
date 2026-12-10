import { StringSelectMenuInteraction, GuildMember, MessageFlags, InteractionReplyOptions } from "discord.js";
import { getRoleId, getRolesId } from "./getGroups";
import { moduleLogger } from "../logger";

const log = moduleLogger("group-select");
import { getGuildConfig } from "./guildData";

// Messages posted before multi-menu support use the bare id; newer ones add ":<index>".
export const GROUP_SELECT_MENU_ID = "groupSelectMenu";

export function isGroupSelectMenu(customId: string): boolean {
    return customId === GROUP_SELECT_MENU_ID || customId.startsWith(`${GROUP_SELECT_MENU_ID}:`);
}

export async function handleGroupSelect(interaction: StringSelectMenuInteraction): Promise<void> {
    try {
        const selectedGroup = interaction.values[0];
        const selectedGroupDisplay = selectedGroup.endsWith("a") ? selectedGroup.slice(0, -1) : selectedGroup;

        const member = interaction.member as GuildMember | null;
        if (member === null) {
            await interaction.reply({ content: "Erreur : impossible de récupérer vos informations de membre.", flags: MessageFlags.Ephemeral });
            return;
        }

        const guild = interaction.guild;
        if (guild === null) {
            await interaction.reply({ content: "Erreur : impossible de récupérer les informations du serveur.", flags: MessageFlags.Ephemeral });
            return;
        }

        const targetRoleID = getRoleId(selectedGroup, guild.id);
        if (targetRoleID === undefined || !guild.roles.cache.has(targetRoleID)) {
            log.error("Group role not found", { guild: guild.id, group: selectedGroup, role: targetRoleID });
            await interaction.reply({ content: "Le rôle associé à votre groupe est introuvable sur ce serveur. Contactez un développeur.", flags: MessageFlags.Ephemeral });
            return;
        }

        const memberRoles = member.roles;
        const groupRoles = getRolesId(guild.id);

        for (const role of groupRoles) {
            if (memberRoles.cache.has(role.valueOf())) {
                await member.roles.remove(role.valueOf());
            }
        }

        const noClassRoleID = getGuildConfig(guild.id).noClassRoleId
        if (memberRoles.cache.has(noClassRoleID.valueOf())) {
            await member.roles.remove(noClassRoleID);
        }

        await member.roles.add(targetRoleID);
        log.info("Group selected", { guild: guild.id, user: member.user.id, group: selectedGroup });

        await interaction.reply({ content: `Vous avez sélectionné le groupe : **${selectedGroupDisplay}**`, flags: MessageFlags.Ephemeral });
    } catch (error) {
        log.error("Group selection failed", { guild: interaction.guildId ?? undefined, user: interaction.user.id, error });

        const errorMessage: InteractionReplyOptions = { content: "❌ Une erreur est survenue lors de l'attribution de votre groupe.", flags: MessageFlags.Ephemeral };
        if (interaction.replied || interaction.deferred) {
            await interaction.followUp(errorMessage);
        } else {
            await interaction.reply(errorMessage);
        }
    }
}