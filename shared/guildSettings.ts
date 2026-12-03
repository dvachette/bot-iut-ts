// shared/guildSettings.ts — no Node imports: also used by the browser frontend.
export interface GuildSettings {
    adminRoleId: string;
    noClassRoleId: string;
    // Timetable change notifications
    watchChanges: boolean;
    watchHorizonDays: number;
    watchMentionRole: boolean;
}

export const WATCH_HORIZON_MIN_DAYS = 1;
export const WATCH_HORIZON_MAX_DAYS = 28;

export const DEFAULT_GUILD_SETTINGS: Readonly<GuildSettings> = {
    adminRoleId: "",
    noClassRoleId: "",
    watchChanges: false,
    watchHorizonDays: 7,
    watchMentionRole: false,
};
