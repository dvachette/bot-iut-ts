import { EmbedBuilder, type MessageCreateOptions, type SendableChannels } from "discord.js";
import { client } from "../client";
import { moduleLogger } from "../logger";

const log = moduleLogger("discord");

const MAX_MESSAGE_LENGTH = 2000;

function resolveSendableChannel(channelID: string): SendableChannels | null {
    const channel = client.channels.cache.get(channelID);
    if (!channel) {
        log.warn("Channel not found", { channel: channelID });
        return null;
    }
    if (!channel.isSendable()) {
        log.warn("Channel does not accept messages", { channel: channelID });
        return null;
    }
    return channel;
}

// Never throws: failures are logged so that one unreachable channel cannot crash the bot.
export async function send(channelID: string, message: string): Promise<boolean> {
    if (!message || message.length === 0) {
        log.warn("Empty message not sent", { channel: channelID });
        return false;
    }
    const channel = resolveSendableChannel(channelID);
    if (channel === null) {
        return false;
    }

    const chunks = message.match(new RegExp(`[\\s\\S]{1,${MAX_MESSAGE_LENGTH}}`, "g")) ?? [];
    try {
        for (const chunk of chunks) {
            await channel.send(chunk);
        }
        log.debug("Message sent", { channel: channelID, parts: chunks.length });
        return true;
    } catch (error) {
        log.error("Message not sent", { channel: channelID, error });
        return false;
    }
}

// Never throws: failures are logged so that one unreachable channel cannot crash the bot.
export async function sendMessage(channelID: string, options: MessageCreateOptions): Promise<boolean> {
    const channel = resolveSendableChannel(channelID);
    if (channel === null) {
        return false;
    }
    try {
        await channel.send(options);
        log.debug("Message sent", { channel: channelID });
        return true;
    } catch (error) {
        log.error("Message not sent", { channel: channelID, error });
        return false;
    }
}

export function sendEmbed(channelID: string, embed: EmbedBuilder): Promise<boolean> {
    return sendMessage(channelID, { embeds: [embed] });
}

// Direct message to a user. Never throws: a member with closed DMs must not break a run.
export async function sendDirect(userId: string, options: MessageCreateOptions): Promise<boolean> {
    try {
        const user = await client.users.fetch(userId);
        await user.send(options);
        log.debug("Direct message sent", { user: userId });
        return true;
    } catch (error) {
        log.warn("Direct message not sent", { user: userId, error });
        return false;
    }
}
