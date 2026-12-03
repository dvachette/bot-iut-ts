import YAML from 'yaml';
import fs from 'fs';
import type { EdtConfig, EdtGroupEntry } from '#/edtConfig';
import { getGuildDataPath } from './guildData';

export function getEdtGroups(guildId: string): Readonly<Record<string, EdtGroupEntry>> {
    const filePath = getGuildDataPath(guildId, "timetables");
    if (!fs.existsSync(filePath)) {
        return {};
    }
    const doc = YAML.parse(fs.readFileSync(filePath, 'utf8')) as EdtConfig | null;
    return doc?.groups ?? {};
}

export function getRolesId(guildId: string): string[] {
    return Object.values(getEdtGroups(guildId)).map((group) => group.role);
}

export function getRoleId(group: string, guildId: string): string | undefined {
    return getEdtGroups(guildId)[group]?.role;
}
