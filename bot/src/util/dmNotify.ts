import type { EmbedBuilder } from "discord.js";
import { sendDirect } from "./send";
import { readSubscriptions, subscribersOf, type SubscriptionKind } from "./subscriptions";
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
        for (const embed of embeds) {
            if (!(await sendDirect(userId, { embeds: [embed] }))) {
                failed += 1;
                break;
            }
        }
    }
    log.info("Subscribers notified", { guild: guildId, group, kind, subscribers: userIds.length, failed });
}
