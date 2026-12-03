import {
    SlashCommandBuilder,
    MessageFlags,
    type ChatInputCommandInteraction,
    type CacheType,
} from "discord.js";
import { getGuildConfig } from "#/guildData";
import { config } from "../config";
import { fetchCourseEvents } from "../sources";
import { getWatchStatus, watchGuild, type GroupWatchResult } from "../util/changeWatcher";
import { toUnixSeconds, truncate } from "../util/embeds";

const MAX_REPLY_LENGTH = 2000;

const OUTCOME_LABELS: Readonly<Record<GroupWatchResult["outcome"], string>> = {
    baseline: "📌 référence enregistrée (premier passage ou URL modifiée : rien n'est posté)",
    unchanged: "✅ aucun changement",
    changed: "🔔 changement(s) posté(s) dans le salon du groupe",
    "download-failed": "❌ calendrier introuvable ou injoignable (voir les logs)",
    "empty-ignored": "⚠️ calendrier vide ignoré (protection contre les pannes d'ADE, accepté au 3ᵉ passage)",
    error: "❌ erreur (voir les logs)",
};

export const data = new SlashCommandBuilder()
    .setName("detection")
    .setDescription("Détection des changements d'emploi du temps")
    .addSubcommand((sub) =>
        sub.setName("lancer").setDescription("Vérifie maintenant les emplois du temps de tous les groupes"),
    )
    .addSubcommand((sub) =>
        sub.setName("statut").setDescription("Affiche les réglages et la dernière vérification de chaque groupe"),
    );

function formatResult(result: GroupWatchResult): string {
    const label = OUTCOME_LABELS[result.outcome];
    if (result.outcome !== "changed") {
        return `**${result.group}** : ${label}`;
    }
    return result.notified === false
        ? `**${result.group}** : ❌ ${result.changes} changement(s) détecté(s) mais **non posté(s)** : salon introuvable ou permission « Envoyer des messages » manquante pour le bot`
        : `**${result.group}** : 🔔 ${result.changes} changement(s) posté(s) dans le salon du groupe`;
}

async function run(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const settings = getGuildConfig(guildId);
    const outcome = await watchGuild(guildId, fetchCourseEvents, { force: true });

    if (outcome.status === "busy") {
        await interaction.editReply("⏳ Une vérification est déjà en cours pour ce serveur, réessayez dans un instant.");
        return;
    }
    if (outcome.status === "disabled" || outcome.results.length === 0) {
        await interaction.editReply("Aucun groupe n'est configuré (onglet Emplois du temps de `/config gui`).");
        return;
    }

    const lines = [
        `Vérification sur ${settings.watchHorizonDays} jour(s) à partir d'aujourd'hui :`,
        ...outcome.results.map(formatResult),
    ];
    if (!settings.watchChanges) {
        lines.push("", "⚠️ La détection **automatique** est désactivée : activez-la dans `/config gui` → Paramètres.");
    }
    if (outcome.results.some((result) => result.outcome === "baseline")) {
        lines.push("", "Modifiez un cours puis relancez la commande pour voir les changements postés.");
    }
    await interaction.editReply(truncate(lines.join("\n"), MAX_REPLY_LENGTH));
}

async function status(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
    const settings = getGuildConfig(guildId);
    const groups = getWatchStatus(guildId);
    const lines = [
        `Détection automatique : **${settings.watchChanges ? "activée" : "désactivée"}** (\`${config.WATCH_CRON}\`, heure de Paris)`,
        `Période surveillée : ${settings.watchHorizonDays} jour(s) — mention du rôle : ${settings.watchMentionRole ? "oui" : "non"}`,
        "",
        ...(groups.length === 0
            ? ["Aucun groupe n'est configuré."]
            : groups.map((group) => {
                const checked = group.checkedAt === null
                    ? "jamais vérifié"
                    : `vérifié <t:${toUnixSeconds(group.checkedAt)}:R>, ${group.events} cours du ${group.window?.from} au ${group.window?.to}`;
                return `**${group.group}** (${group.source}) : ${checked}`;
            })),
    ];
    await interaction.reply({ content: truncate(lines.join("\n"), MAX_REPLY_LENGTH), flags: MessageFlags.Ephemeral });
}

export async function execute(interaction: ChatInputCommandInteraction<CacheType>): Promise<void> {
    if (!interaction.guildId) {
        await interaction.reply({ content: "Commande utilisable uniquement sur un serveur.", flags: MessageFlags.Ephemeral });
        return;
    }
    const subcommand = interaction.options.getSubcommand(true);
    if (subcommand === "lancer") {
        await run(interaction, interaction.guildId);
    } else {
        await status(interaction, interaction.guildId);
    }
}
