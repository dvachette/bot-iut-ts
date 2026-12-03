import { EmbedBuilder, type MessageCreateOptions, type SendableChannels } from "discord.js";
import { client } from "../client";
import { logger } from "../logger";

const MAX_MESSAGE_LENGTH = 2000;

function resolveSendableChannel(channelID: string): SendableChannels | null {
    const channel = client.channels.cache.get(channelID);
    if (!channel) {
        logger.error(`Channel with ID ${channelID} not found.`);
        return null;
    }
    if (!channel.isSendable()) {
        logger.error(`Channel ${channelID} does not accept messages.`);
        return null;
    }
    return channel;
}

// Never throws: failures are logged so that one unreachable channel cannot crash the bot.
export async function send(channelID: string, message: string): Promise<boolean> {
    if (!message || message.length === 0) {
        logger.error(`Message is empty, not sending to channel ${channelID}.`);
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
        logger.info(`Message sent to channel ${channelID} in ${chunks.length} part(s).`);
        return true;
    } catch (error) {
        logger.error(`Failed to send message to channel ${channelID}: ${error}`);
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
        logger.info(`Message sent to channel ${channelID}.`);
        return true;
    } catch (error) {
        logger.error(`Failed to send message to channel ${channelID}: ${error}`);
        return false;
    }
}

export function sendEmbed(channelID: string, embed: EmbedBuilder): Promise<boolean> {
    return sendMessage(channelID, { embeds: [embed] });
}
