import dotenv from "dotenv";
import { optional, required } from "@dvachette/easy.env";

dotenv.config();
export const config = {
  DISCORD_TOKEN: required("DISCORD_TOKEN"),
  DISCORD_CLIENT_ID: required("DISCORD_CLIENT_ID"),
  INTERNAL_PORT: required("INTERNAL_PORT"),
  INTERNAL_API_SECRET: required("INTERNAL_API_SECRET"),
  WEB_INTERNAL_URL: required("WEB_INTERNAL_URL"),
  WEB_PUBLIC_URL: required("WEB_PUBLIC_URL"),
  // Timetable change detection schedule (Europe/Paris): every 30 minutes from 7:00 to 21:30 by default
  WATCH_CRON: optional("WATCH_CRON", "*/30 7-21 * * *"),
  // Accept sandbox:// calendars edited from the web manager. Test instances only.
  SANDBOX_ENABLED: optional("SANDBOX_ENABLED", "false") === "true"
};

