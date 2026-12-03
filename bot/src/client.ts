import { Client, GatewayIntentBits } from "discord.js";

// Own module so that helpers (send...) can use the client without importing index.ts.
export const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
    ]
});
