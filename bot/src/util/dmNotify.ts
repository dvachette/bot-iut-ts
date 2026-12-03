import type { ButtonInteraction, EmbedBuilder } from "discord.js";
import { client } from "../client";
import { sendDirect } from "./send";
import { readSubscriptions, subscribersOf, unsubscribe, writeSubscriptions, type SubscriptionKind } from "./subscriptions";
import { buildUnsubscribeRow, parseUnsubscribeCustomId } from "./unsubscribeButtons";
import { moduleLogger } from "../logger";

const log = moduleLogger("subscriptions");

// Sends embeds by DM to the members subscribed to `kind` for a group. Never throws.
export async function notifySubscribers(guildId: string, group: string, kind: SubscriptionKind, embeds: readonly EmbedBuilder[]): Promise<void> {
    let userIds: string[];
    try {
        userIds = subscribersOf(readSubscriptions(guildId), group, kind);
    } catch (error) {
        log.error("Subscriptions unreadable", { guild: guildId, error });
        return;
    }
    if (userIds.length === 0 || embeds.length === 0) {
        return;
    }
    let failed = 0;
    for (const userId of userIds) {
        // One embed per message: the 6000-character limit applies to a whole message.
        // The last one carries the unsubscribe buttons.
        for (const [index, embed] of embeds.entries()) {
            const components = index === embeds.length - 1 ? [buildUnsubscribeRow(guildId, group)] : [];
            if (!(await sendDirect(userId, { embeds: [embed], components }))) {
                failed += 1;
                break;
            }
        }
    }
    log.info("Subscribers notified", { guild: guildId, group, kind, subscribers: userIds.length, failed });
}

export function isUnsubscribeButton(customId: string): boolean {
    return parseUnsubscribeCustomId(customId) !== null;
}

// Clicked from a DM: removes the clicking user's own subscription, whatever the server's permissions.
export async function handleUnsubscribeButton(interaction: ButtonInteraction): Promise<void> {
    const target = parseUnsubscribeCustomId(interaction.customId);
    if (target === null) {
        return;
    }
    const userId = interaction.user.id;
    const guildName = client.guilds.cache.get(target.guildId)?.name ?? "ce serveur";
    const store = readSubscriptions(target.guildId);
    const current = store[userId];
    // Buttons of older messages stay clickable: remove them once used.
    await interaction.update({ components: [] });
    if (current === undefined || (target.group !== null && !current.groups.includes(target.group))) {
        await interaction.followUp({ content: `Vous n'êtes déjà plus abonné${target.group === null ? "" : ` au groupe **${target.group}**`} sur **${guildName}**.` });
        return;
    }
    const next = unsubscribe(store, userId, target.group);
    writeSubscriptions(target.guildId, next);
    log.info("Subscription removed from a DM", { guild: target.guildId, user: userId, group: target.group ?? "all" });
    const remaining = next[userId]?.groups ?? [];
    await interaction.followUp({
        content: remaining.length === 0
            ? `✅ Vous ne recevrez plus de messages privés pour **${guildName}**.`
            : `✅ Désabonné du groupe **${target.group}**. Vous suivez encore : ${remaining.map((group) => `**${group}**`).join(", ")}.`,
    });
}

// A member who leaves the server can no longer be reached nor use /abonnement: drop their subscription.
export function forgetMember(guildId: string, userId: string): void {
    try {
        const store = readSubscriptions(guildId);
        if (store[userId] === undefined) {
            return;
        }
        writeSubscriptions(guildId, unsubscribe(store, userId, null));
        log.info("Subscription removed: member left the server", { guild: guildId, user: userId });
    } catch (error) {
        log.error("Could not remove the subscription of a departed member", { guild: guildId, user: userId, error });
    }
}
