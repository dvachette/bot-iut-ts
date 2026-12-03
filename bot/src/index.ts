
import { moduleLogger } from "./logger";
import { MessageFlags, type ChatInputCommandInteraction, type Interaction } from "discord.js";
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
import { forgetMember, handleUnsubscribeButton, isUnsubscribeButton } from "./util/dmNotify";
import { generateDefaultGuildData } from "./util/guildData";
import { startInternalServer } from "./internalServer";
import { configureSources } from "./sources";

const log = moduleLogger("bot");
const commandLog = moduleLogger("command");

// "salle edt", "detection lancer"...: command name with its subcommand, if any.
function describeCommand(interaction: ChatInputCommandInteraction): string {
    const subcommand = interaction.options.getSubcommand(false);
    return subcommand === null ? interaction.commandName : `${interaction.commandName} ${subcommand}`;
}

client.once("ready", async () => {
    await removeGlobalCommands();
    for (const guildId of client.guilds.cache.keys()) {
        generateDefaultGuildData(guildId);
        try {
            await deployCommands({ guildId });
            log.debug("Commands deployed", { guild: guildId });
        } catch (error) {
            log.error("Command deployment failed", { guild: guildId, error });
        }
    }
    log.info("Bot ready", { user: client.user?.tag, guilds: client.guilds.cache.size, commands: Object.keys(commands).length });
});

client.on("guildCreate", async (guild) => {
    generateDefaultGuildData(guild.id);
    try {
        await deployCommands({ guildId: guild.id });
        log.info("Joined guild", { guild: guild.id, name: guild.name });
    } catch (error) {
        log.error("Command deployment failed", { guild: guild.id, error });
    }
});

client.on("guildMemberRemove", (member) => {
    forgetMember(member.guild.id, member.id);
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

    // Unsubscribe buttons live in DMs: no server, no permission check (a user only edits their own subscription).
    if (interaction.isButton() && isUnsubscribeButton(interaction.customId)) {
        await handleUnsubscribeButton(interaction);
        return;
    }

    if (!interaction.isChatInputCommand()) {
        return;
    }

    const { commandName } = interaction;
    const context = { command: describeCommand(interaction), user: interaction.user.id, guild: interaction.guildId ?? "DM" };
    if (!commands[commandName as keyof typeof commands]) {
        commandLog.warn("Unknown command", context);
        await interaction.reply({ content: "Unknown command", flags: MessageFlags.Ephemeral });
        return;
    }
    if (!interaction.guild) {
        commandLog.info("Command refused: used outside a server", context);
        await interaction.reply({ content: "This command can only be used in a server.", flags: MessageFlags.Ephemeral });
        return;
    }
    if (!canRunCommand(interaction)) {
        commandLog.info("Command refused: missing permission", context);
        await interaction.reply({ content: "You do not have permission to use this command.", flags: MessageFlags.Ephemeral });
        return;
    }
    const startedAt = Date.now();
    commandLog.info("Command", context);
    await commands[commandName as keyof typeof commands].execute(interaction);
    commandLog.debug("Command completed", { ...context, durationMs: Date.now() - startedAt });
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
        log.warn("Could not report the error to the user", { user: interaction.user.id, error });
    }
}

client.on("interactionCreate", async (interaction) => {
    try {
        await handleInteraction(interaction);
    } catch (error) {
        commandLog.error("Interaction failed", {
            command: interaction.isChatInputCommand() ? describeCommand(interaction) : undefined,
            type: interaction.type,
            user: interaction.user.id,
            guild: interaction.guildId ?? "DM",
            error,
        });
        await replyWithError(interaction);
    }
});

client.on("error", (error) => {
    log.error("Discord client error", { error });
});

// Last-resort safety net: without these handlers, Node exits on the first unhandled rejection.
process.on("unhandledRejection", (reason) => {
    log.error("Unhandled promise rejection", { error: reason instanceof Error ? reason : new Error(String(reason)) });
});

// The process state is unknown after a synchronous uncaught exception: log it and let Docker restart us.
process.on("uncaughtException", (error) => {
    log.error("Uncaught exception, exiting", { error });
    process.exit(1);
});

configureSources({ sandboxEnabled: config.SANDBOX_ENABLED });
if (config.SANDBOX_ENABLED) {
    log.warn("Sandbox calendars enabled (SANDBOX_ENABLED=true): this must be a test instance");
}

client.login(config.DISCORD_TOKEN);
startInternalServer();
// Crons run in Paris time, whatever the timezone of the host.
const CRON_OPTIONS = { timezone: "Europe/Paris" } as const;

// Sunday to Thursday at 18:00: tomorrow's timetable.
cron.schedule("0 18 * * 0-4", async () => {
    const tomorrow = tomorrowInParis();
    for (const guild of client.guilds.cache.values()) {
        try {
            await sendTimetables("day", tomorrow, guild.id, { notifySubscribers: true });
        } catch (error) {
            log.error("Daily timetable failed", { guild: guild.id, error });
        }
    }
}, CRON_OPTIONS);

// Sunday at 17:50: next week's timetable.
cron.schedule("50 17 * * 0", async () => {
    const monday = nextMondayInParis();
    for (const guild of client.guilds.cache.values()) {
        try {
            await sendTimetables("week", monday, guild.id, { notifySubscribers: true });
        } catch (error) {
            log.error("Weekly timetable failed", { guild: guild.id, error });
        }
    }
}, CRON_OPTIONS);

if (cron.validate(config.WATCH_CRON)) {
    cron.schedule(config.WATCH_CRON, async () => {
        await watchAllGuilds(client.guilds.cache.map((guild) => guild.id));
    }, CRON_OPTIONS);
} else {
    log.error("Invalid WATCH_CRON, change detection disabled", { cron: config.WATCH_CRON });
}

