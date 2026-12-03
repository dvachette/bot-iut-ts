// "Se désabonner" buttons attached to direct messages: they work without the slash command,
// hence from the DM itself, even for a member who no longer sees the server's commands.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";

const PREFIX = "unsubscribe";
const MAX_CUSTOM_ID_LENGTH = 100;
const MAX_LABEL_LENGTH = 80;
const SNOWFLAKE_PATTERN = /^\d{17,20}$/;

export interface UnsubscribeTarget {
    readonly guildId: string;
    readonly group: string | null; // null: every group of the guild
}

export function unsubscribeCustomId(target: UnsubscribeTarget): string {
    return target.group === null ? `${PREFIX}:${target.guildId}` : `${PREFIX}:${target.guildId}:${target.group}`;
}

// Null when the id is not an unsubscribe button. The guild id is checked strictly: it ends up in a file path.
export function parseUnsubscribeCustomId(customId: string): UnsubscribeTarget | null {
    const [prefix, guildId, ...rest] = customId.split(":");
    if (prefix !== PREFIX || guildId === undefined || !SNOWFLAKE_PATTERN.test(guildId)) {
        return null;
    }
    const group = rest.join(":");
    return { guildId, group: group.length === 0 ? null : group };
}

// One button for the group (when its name fits in a custom id) and one for the whole server.
export function buildUnsubscribeRow(guildId: string, group: string | null): ActionRowBuilder<ButtonBuilder> {
    const row = new ActionRowBuilder<ButtonBuilder>();
    const groupId = group === null ? null : unsubscribeCustomId({ guildId, group });
    if (group !== null && groupId !== null && groupId.length <= MAX_CUSTOM_ID_LENGTH) {
        const label = `Ne plus suivre ${group}`;
        row.addComponents(
            new ButtonBuilder()
                .setCustomId(groupId)
                .setStyle(ButtonStyle.Secondary)
                .setLabel(label.length <= MAX_LABEL_LENGTH ? label : `${label.slice(0, MAX_LABEL_LENGTH - 1)}…`),
        );
    }
    row.addComponents(
        new ButtonBuilder()
            .setCustomId(unsubscribeCustomId({ guildId, group: null }))
            .setStyle(ButtonStyle.Danger)
            .setLabel("Se désabonner de tout"),
    );
    return row;
}
