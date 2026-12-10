import {
    SlashCommandBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    ChatInputCommandInteraction,
    ActionRowBuilder,
    MessageFlags,
} from "discord.js";
import { getEdtGroups } from "../util/getGroups";
import { GROUP_SELECT_MENU_ID } from "../util/groupSelect";

const MAX_OPTIONS_PER_MENU = 25;
const MAX_MENUS = 5;

export const data = new SlashCommandBuilder()
    .setName("select_group")
    .setDescription("Poste le sélecteur de groupe permanent dans ce salon");

export async function execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
        return interaction.reply({ content: "Vous n'etes pas sur un serveur.", flags: MessageFlags.Ephemeral })
    }
    const guildId = interaction.guildId;

    // Convention: half-groups "xxxa"/"xxxb" share one entry, labelled "xxx", which selects the "a" group.
    const groups = Object.keys(getEdtGroups(guildId)).filter(g => !g.endsWith("b"));
    if (groups.length === 0) {
        return interaction.reply({ content: "Aucun groupe n'est configuré.", flags: MessageFlags.Ephemeral });
    }
    if (groups.length > MAX_OPTIONS_PER_MENU * MAX_MENUS) {
        return interaction.reply({
            content: `Trop de groupes (${groups.length}) : un message Discord ne peut en proposer que ${MAX_OPTIONS_PER_MENU * MAX_MENUS}.`,
            flags: MessageFlags.Ephemeral,
        });
    }

    // A select menu holds at most 25 options and a message at most 5 rows: split groups across menus.
    const rows: ActionRowBuilder<StringSelectMenuBuilder>[] = [];
    for (let start = 0; start < groups.length; start += MAX_OPTIONS_PER_MENU) {
        const chunk = groups.slice(start, start + MAX_OPTIONS_PER_MENU);
        const label = (group: string) => group.endsWith("a") ? group.slice(0, -1) : group;
        const menu = new StringSelectMenuBuilder()
            .setCustomId(`${GROUP_SELECT_MENU_ID}:${rows.length}`)
            .setPlaceholder(groups.length > MAX_OPTIONS_PER_MENU ? `Groupes ${label(chunk[0])} à ${label(chunk[chunk.length - 1])}` : "Select a group")
            .addOptions(chunk.map(group => new StringSelectMenuOptionBuilder().setLabel(label(group)).setValue(group)));
        rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu));
    }

    await interaction.reply({ content: "Veuillez sélectionner votre groupe :", components: rows });
}
