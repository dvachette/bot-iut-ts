import {
    GuildMember,
    MessageFlags,
    SlashCommandBuilder,
    type AutocompleteInteraction,
    type ChatInputCommandInteraction,
    type CacheType,
} from "discord.js";
import { getEdtGroups } from "../util/getGroups";
import { sendDirect } from "../util/send";
import {
    readSubscriptions,
    subscribe,
    unsubscribe,
    writeSubscriptions,
    type Subscription,
    type SubscriptionKind,
} from "../util/subscriptions";
import { moduleLogger } from "../logger";
import { buildUnsubscribeRow } from "../util/unsubscribeButtons";

const log = moduleLogger("subscriptions");
const AUTOCOMPLETE_LIMIT = 25;

const KIND_LABELS: Readonly<Record<SubscriptionKind, string>> = {
    daily: "emploi du temps du lendemain (18h, du dimanche au jeudi)",
    weekly: "emploi du temps de la semaine suivante (dimanche 17h50)",
    changes: "alertes de changement",
};

export const data = new SlashCommandBuilder()
    .setName("abonnement")
    .setDescription("Recevoir l'emploi du temps de son groupe en message privé")
    .addSubcommand((sub) =>
        sub
            .setName("activer")
            .setDescription("S'abonner (par défaut : le groupe de vos rôles, tous les envois)")
            .addStringOption((option) =>
                option.setName("groupe").setDescription("Groupe à suivre (par défaut : celui de vos rôles)").setAutocomplete(true),
            )
            .addBooleanOption((option) => option.setName("quotidien").setDescription("Emploi du temps du lendemain, chaque soir"))
            .addBooleanOption((option) => option.setName("hebdomadaire").setDescription("Emploi du temps de la semaine suivante, le dimanche soir"))
            .addBooleanOption((option) => option.setName("changements").setDescription("Alertes quand un cours change")),
    )
    .addSubcommand((sub) =>
        sub
            .setName("desactiver")
            .setDescription("Se désabonner d'un groupe, ou de tout")
            .addStringOption((option) =>
                option.setName("groupe").setDescription("Groupe à ne plus suivre (par défaut : tous)").setAutocomplete(true),
            ),
    )
    .addSubcommand((sub) => sub.setName("statut").setDescription("Affiche votre abonnement"));

export async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const query = interaction.options.getFocused().toLowerCase();
    const guildId = interaction.guildId;
    if (!guildId) {
        await interaction.respond([]);
        return;
    }
    const names = interaction.options.getSubcommand() === "desactiver"
        ? [...(readSubscriptions(guildId)[interaction.user.id]?.groups ?? [])]
        : Object.keys(getEdtGroups(guildId));
    await interaction.respond(
        names
            .filter((name) => name.toLowerCase().includes(query))
            .sort((a, b) => a.localeCompare(b, "fr"))
            .slice(0, AUTOCOMPLETE_LIMIT)
            .map((name) => ({ name, value: name })),
    );
}

function reply(interaction: ChatInputCommandInteraction, content: string): Promise<unknown> {
    const payload = { content, allowedMentions: { parse: [] } };
    return interaction.deferred || interaction.replied
        ? interaction.editReply(payload)
        : interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

function describe(subscription: Subscription): string {
    const kinds = (Object.keys(KIND_LABELS) as SubscriptionKind[]).filter((kind) => subscription[kind]);
    return `Groupe(s) : ${subscription.groups.map((group) => `**${group}**`).join(", ")}\n`
        + (kinds.length === 0 ? "Aucun envoi activé." : kinds.map((kind) => `- ${KIND_LABELS[kind]}`).join("\n"));
}

// Timetable groups whose role the member has.
function groupsFromRoles(interaction: ChatInputCommandInteraction, guildId: string): string[] {
    const member = interaction.member;
    if (!(member instanceof GuildMember)) {
        return [];
    }
    return Object.entries(getEdtGroups(guildId))
        .filter(([, entry]) => entry.role && member.roles.cache.has(entry.role))
        .map(([group]) => group);
}

async function activate(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
    const allGroups = getEdtGroups(guildId);
    const requested = interaction.options.getString("groupe");
    let groups: string[];
    if (requested !== null) {
        if (allGroups[requested] === undefined) {
            await reply(interaction, `Le groupe **${requested}** n'existe pas.`);
            return;
        }
        groups = [requested];
    } else {
        groups = groupsFromRoles(interaction, guildId);
        if (groups.length === 0) {
            await reply(interaction, "Aucun groupe trouvé dans vos rôles : précisez l'option `groupe`, ou choisissez votre groupe avec `/select_group`.");
            return;
        }
    }

    const store = readSubscriptions(guildId);
    const previous = store[interaction.user.id];
    const kinds: Record<SubscriptionKind, boolean> = {
        daily: interaction.options.getBoolean("quotidien") ?? previous?.daily ?? true,
        weekly: interaction.options.getBoolean("hebdomadaire") ?? previous?.weekly ?? true,
        changes: interaction.options.getBoolean("changements") ?? previous?.changes ?? true,
    };

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    // Checks that the bot can reach the member before saving anything.
    const reachable = await sendDirect(interaction.user.id, {
        content: `✅ Abonnement à l'emploi du temps de ${groups.map((group) => `**${group}**`).join(", ")} sur **${interaction.guild?.name ?? "ce serveur"}**. `
            + "Désabonnez-vous à tout moment avec les boutons ci-dessous, ceux des prochains messages, ou `/abonnement desactiver` sur le serveur.",
        components: [buildUnsubscribeRow(guildId, groups.length === 1 ? groups[0] : null)],
    });
    if (!reachable) {
        await reply(interaction, "❌ Je n'arrive pas à vous envoyer de message privé. Autorisez les messages privés des membres de ce serveur "
            + "(Paramètres du serveur → Confidentialité → Messages privés), puis relancez la commande.");
        return;
    }

    const next = subscribe(store, interaction.user.id, groups, kinds);
    writeSubscriptions(guildId, next);
    log.info("Subscription updated", { guild: guildId, user: interaction.user.id, groups: next[interaction.user.id].groups, ...kinds });
    await reply(interaction, `✅ Abonnement enregistré.\n${describe(next[interaction.user.id])}`);
}

async function deactivate(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
    const group = interaction.options.getString("groupe");
    const store = readSubscriptions(guildId);
    const current = store[interaction.user.id];
    if (current === undefined) {
        await reply(interaction, "Vous n'êtes abonné à aucun groupe.");
        return;
    }
    if (group !== null && !current.groups.includes(group)) {
        await reply(interaction, `Vous n'êtes pas abonné au groupe **${group}**.`);
        return;
    }
    const next = unsubscribe(store, interaction.user.id, group);
    writeSubscriptions(guildId, next);
    log.info("Subscription removed", { guild: guildId, user: interaction.user.id, group: group ?? "all" });
    const remaining = next[interaction.user.id];
    await reply(interaction, remaining === undefined
        ? "✅ Vous ne recevrez plus de messages privés."
        : `✅ Désabonné du groupe **${group}**.\n${describe(remaining)}`);
}

export async function execute(interaction: ChatInputCommandInteraction<CacheType>): Promise<void> {
    const guildId = interaction.guildId;
    if (!guildId) {
        await interaction.reply({ content: "Commande utilisable uniquement sur un serveur.", flags: MessageFlags.Ephemeral });
        return;
    }
    switch (interaction.options.getSubcommand(true)) {
        case "activer":
            await activate(interaction, guildId);
            return;
        case "desactiver":
            await deactivate(interaction, guildId);
            return;
        default: {
            const current = readSubscriptions(guildId)[interaction.user.id];
            await reply(interaction, current === undefined
                ? "Vous n'êtes abonné à aucun groupe. Abonnez-vous avec `/abonnement activer`."
                : describe(current));
        }
    }
}
