
import { logger } from "./logger";
import { MessageFlags, type Interaction } from "discord.js";
import { client } from "./client";
import { config } from "./config";
import { commands } from "./commands";
import { deployCommands, removeGlobalCommands } from "./deploy-commands";
import cron from "node-cron"
import { canRunCommand } from "./util/perm";
import { sendTimetables } from "./util/daily_task";
import { nextMondayInParis, tomorrowInParis } from "./util/dateSet";
import { watchAllGuilds } from "./util/changeWatcher";
import { handleGroupSelect, isGroupSelectMenu } from "./util/groupSelect";
import { generateDefaultGuildData } from "./util/guildData";
import { startInternalServer } from "./internalServer";
import { configureSources } from "./sources";

client.once("ready", async () => {
    await removeGlobalCommands();
    for (const guildId of client.guilds.cache.keys()) {
        generateDefaultGuildData(guildId);
        try {
            await deployCommands({ guildId });
            logger.info(`Deployed commands to guild: ${guildId}`);
        } catch (error) {
            logger.error(`Error deploying commands to guild ${guildId}: ${error}`);
        }
    }
    logger.info("Discord bot is ready! 🤖");
});

client.on("guildCreate", async (guild) => {
    generateDefaultGuildData(guild.id);
    try {
        await deployCommands({ guildId: guild.id });
        logger.info(`Deployed commands to guild: ${guild.name}`);
    } catch (error) {
        logger.error(`Error deploying commands to guild ${guild.id}: ${error}`);
    }
});

async function handleInteraction(interaction: Interaction): Promise<void> {
    if (interaction.isAutocomplete()) {
        const command = commands[interaction.commandName as keyof typeof commands];
        if (command !== undefined && "autocomplete" in command) {
            await command.autocomplete(interaction);
        }
        return;
    }

    if (interaction.isStringSelectMenu() && isGroupSelectMenu(interaction.customId)) {
        await handleGroupSelect(interaction);
        return;
    }

    if (!interaction.isChatInputCommand()) {
        return;
    }

    const { commandName } = interaction;
    logger.info(`Received command: ${commandName} from user: ${interaction.user.id} in guild: ${interaction.guild?.id} (${interaction.guild?.name})`);
    if (!commands[commandName as keyof typeof commands]) {
        logger.info(`Command ${commandName} not found.`);
        await interaction.reply({ content: "Unknown command", flags: MessageFlags.Ephemeral });
        return;
    }
    if (!interaction.guild) {
        logger.info(`Command ${commandName} used in DM by user: ${interaction.user.id}, aborting.`);
        await interaction.reply({ content: "This command can only be used in a server.", flags: MessageFlags.Ephemeral });
        return;
    }
    if (!canRunCommand(interaction)) {
        logger.info(`User ${interaction.user.id} does not have permission to use command: ${commandName}, aborting.`);
        await interaction.reply({ content: "You do not have permission to use this command.", flags: MessageFlags.Ephemeral });
        return;
    }
    await commands[commandName as keyof typeof commands].execute(interaction);
}

// Tells the user something went wrong, whatever state the interaction is in.
async function replyWithError(interaction: Interaction): Promise<void> {
    if (!interaction.isRepliable()) {
        return;
    }
    const content = "❌ Une erreur inattendue est survenue.";
    try {
        if (interaction.deferred || interaction.replied) {
            await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
        } else {
            await interaction.reply({ content, flags: MessageFlags.Ephemeral });
        }
    } catch (error) {
        logger.error(`Failed to report error to user ${interaction.user.id}: ${error}`);
    }
}

client.on("interactionCreate", async (interaction) => {
    try {
        await handleInteraction(interaction);
    } catch (error) {
        const stack = error instanceof Error ? error.stack ?? error.message : String(error);
        logger.error(`Unhandled error while processing interaction ${interaction.id} from user ${interaction.user.id}: ${stack}`);
        await replyWithError(interaction);
    }
});

client.on("error", (error) => {
    logger.error(`Discord client error: ${error.stack ?? error.message}`);
});

// Last-resort safety net: without these handlers, Node exits on the first unhandled rejection.
process.on("unhandledRejection", (reason) => {
    const detail = reason instanceof Error ? reason.stack ?? reason.message : String(reason);
    logger.error(`Unhandled promise rejection: ${detail}`);
});

// The process state is unknown after a synchronous uncaught exception: log it and let Docker restart us.
process.on("uncaughtException", (error) => {
    logger.error(`Uncaught exception: ${error.stack ?? error.message}`);
    process.exit(1);
});

configureSources({ sandboxEnabled: config.SANDBOX_ENABLED });
if (config.SANDBOX_ENABLED) {
    logger.warn("Sandbox calendars are enabled (SANDBOX_ENABLED=true): this must be a test instance.");
}

client.login(config.DISCORD_TOKEN);
startInternalServer();
// index.ts — cron blocks
// Crons run in Paris time, whatever the timezone of the host.
const CRON_OPTIONS = { timezone: "Europe/Paris" } as const;

// Sunday to Thursday at 18:00: tomorrow's timetable.
cron.schedule("0 18 * * 0-4", async () => {
    const tomorrow = tomorrowInParis();
    for (const guild of client.guilds.cache.values()) {
        try {
            await sendTimetables("day", tomorrow, guild.id);
        } catch (error) {
            logger.error(`Failed to send daily timetable for guild ${guild.id}: ${error}`);
        }
    }
}, CRON_OPTIONS);

// Sunday at 17:50: next week's timetable.
cron.schedule("50 17 * * 0", async () => {
    const monday = nextMondayInParis();
    for (const guild of client.guilds.cache.values()) {
        try {
            await sendTimetables("week", monday, guild.id);
        } catch (error) {
            logger.error(`Failed to send weekly timetable for guild ${guild.id}: ${error}`);
        }
    }
}, CRON_OPTIONS);

if (cron.validate(config.WATCH_CRON)) {
    cron.schedule(config.WATCH_CRON, async () => {
        await watchAllGuilds(client.guilds.cache.map((guild) => guild.id));
    }, CRON_OPTIONS);
} else {
    logger.error(`Invalid WATCH_CRON expression "${config.WATCH_CRON}", timetable change detection disabled.`);
}

