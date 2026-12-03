import dotenv from "dotenv";
import { optional, required } from "@dvachette/easy.env"

dotenv.config({ quiet: true });

export const config = {
    INTERNAL_PORT: required("INTERNAL_PORT"),
    INTERNAL_API_SECRET: required("INTERNAL_API_SECRET"),
    SERVER_PORT: optional("SERVER_PORT", "3100"),
    DISCORD_TOKEN: required("DISCORD_TOKEN"),
    // Sandbox calendars editable from the web manager. Test instances only.
    SANDBOX_ENABLED: optional("SANDBOX_ENABLED", "false") === "true",
};