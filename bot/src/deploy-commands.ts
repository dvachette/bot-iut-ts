import { logger } from "./logger";
import { REST, Routes, RESTGetAPIApplicationCommandsResult } from "discord.js";
import { config } from "./config";
import { commands } from "./commands";

const commandsData = Object.values(commands).map((command) => command.data);

const rest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);

type DeployCommandsProps = {
  guildId: string;
};

// Commands are registered per guild: remove leftover global commands (from older versions)
// so that they do not show up twice. Called once at startup.
export async function removeGlobalCommands(): Promise<void> {
  try {
    const globalCommands = await rest.get(
      Routes.applicationCommands(config.DISCORD_CLIENT_ID)
    ) as RESTGetAPIApplicationCommandsResult;

    for (const command of globalCommands) {
      logger.info(`Unregistering global command: ${command.name}`);
      await rest.delete(Routes.applicationCommand(config.DISCORD_CLIENT_ID, command.id));
    }
  } catch (error) {
    logger.error(`Error while unregistering global commands: ${error}`);
  }
}

// Replaces the guild's commands with the current set (a single bulk overwrite request).
export async function deployCommands({ guildId }: DeployCommandsProps): Promise<void> {
  await rest.put(
    Routes.applicationGuildCommands(config.DISCORD_CLIENT_ID, guildId),
    { body: commandsData }
  );
}
