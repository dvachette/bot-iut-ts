<!-- web/frontend/src/App.vue -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import Tabs from "primevue/tabs";
import TabList from "primevue/tablist";
import Tab from "primevue/tab";
import TabPanels from "primevue/tabpanels";
import TabPanel from "primevue/tabpanel";
import Toast from "primevue/toast";
import Message from "primevue/message";
import Button from "primevue/button";
import SettingsTab from "@/components/SettingsTab.vue";
import { LINK_TOKEN, apiRequest, linkStatus } from "@/api";
import { hasUnsavedChanges } from "@/unsaved";
import { sandboxEnabled } from "@/session";
import SandboxTab from "@/components/SandboxTab.vue";
import EdtTab from "@/components/EdtTab.vue"
import PermissionsTab from "@/components/PermissionsTab.vue";
import BroadcastsTab from "@/components/BroadcastsTab.vue";
import RoomsTab from "@/components/RoomsTab.vue";

interface SessionInfo {
    guildName: string | null;
    expiresAt: string;
    sandbox: boolean;
}

const activeTab = ref<string>("edt");
const session = ref<SessionInfo | null>(null);
const released = ref<boolean>(false);
const releasing = ref<boolean>(false);

const blockingMessage = computed<string | null>(() => {
    if (LINK_TOKEN === null) {
        return "Lien invalide.";
    }
    if (released.value) {
        return "Session libérée : le lien peut maintenant être ouvert ailleurs.";
    }
    if (linkStatus.value === "locked") {
        return "Ce lien est déjà utilisé dans une autre session.";
    }
    if (linkStatus.value === "expired") {
        return "Ce lien a expiré ou n'est plus valide. Relancez /config gui sur Discord.";
    }
    return null;
});

const expiryLabel = computed<string | null>(() => {
    if (session.value === null) {
        return null;
    }
    return new Date(session.value.expiresAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
});

let expiryTimer: ReturnType<typeof setTimeout> | undefined;

async function loadSession(): Promise<void> {
    try {
        session.value = await apiRequest<SessionInfo>("session");
        sandboxEnabled.value = session.value.sandbox;
        const remainingMs = new Date(session.value.expiresAt).getTime() - Date.now();
        // setTimeout delays are capped to ~24.8 days, far above the link lifetime.
        expiryTimer = setTimeout(() => (linkStatus.value = "expired"), Math.max(remainingMs, 0));
    } catch {
        // linkStatus already reflects locked/expired links.
    }
}

async function releaseSession(): Promise<void> {
    if (hasUnsavedChanges.value && !window.confirm("Des modifications ne sont pas enregistrées. Libérer quand même ?")) {
        return;
    }
    releasing.value = true;
    try {
        await apiRequest<void>("session", "DELETE");
        released.value = true;
    } finally {
        releasing.value = false;
    }
}

function warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (hasUnsavedChanges.value && blockingMessage.value === null) {
        event.preventDefault();
    }
}

onMounted(() => {
    window.addEventListener("beforeunload", warnBeforeUnload);
    if (LINK_TOKEN !== null) {
        void loadSession();
    }
});

onUnmounted(() => {
    window.removeEventListener("beforeunload", warnBeforeUnload);
    clearTimeout(expiryTimer);
});
</script>

<template>
    <Toast />
    <main class="layout">
        <header class="header">
            <div>
                <h1>Configuration du bot</h1>
                <p v-if="session?.guildName" class="subtitle">Serveur : <strong>{{ session.guildName }}</strong></p>
            </div>
            <div v-if="blockingMessage === null && expiryLabel !== null" class="session">
                <small>Lien valide jusqu'à {{ expiryLabel }}</small>
                <Button
                    label="Libérer le lien"
                    icon="pi pi-sign-out"
                    severity="secondary"
                    size="small"
                    text
                    :loading="releasing"
                    @click="releaseSession"
                />
            </div>
        </header>
        <Message v-if="blockingMessage !== null" severity="error">{{ blockingMessage }}</Message>
        <Tabs v-else v-model:value="activeTab">
            <TabList>
                <Tab value="edt">Emplois du temps</Tab>
                <Tab value="rooms">Salles</Tab>
                <Tab value="permissions">Permissions</Tab>
                <Tab value="broadcasts">Broadcasts</Tab>
                <Tab value="settings">Paramètres</Tab>
                <Tab v-if="sandboxEnabled" value="sandbox">Bac à sable</Tab>
            </TabList>
            <TabPanels>
                <TabPanel value="edt">
                    <EdtTab />
                </TabPanel>
                <TabPanel value="rooms">
                    <RoomsTab />
                </TabPanel>
                <TabPanel value="permissions">
                    <PermissionsTab />
                </TabPanel>
                <TabPanel value="broadcasts">
                    <BroadcastsTab />
                </TabPanel>
                <TabPanel value="settings">
                    <SettingsTab />
                </TabPanel>
                <TabPanel v-if="sandboxEnabled" value="sandbox">
                    <SandboxTab />
                </TabPanel>
            </TabPanels>
        </Tabs>
    </main>
</template>

<style scoped>
.layout {
    max-width: 1200px;
    margin: 0 auto;
    padding: 1.5rem;
}

.header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
    flex-wrap: wrap;
}

.subtitle {
    margin: -0.5rem 0 1rem;
    color: var(--p-text-muted-color);
}

.session {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 1.5rem;
}
</style>
