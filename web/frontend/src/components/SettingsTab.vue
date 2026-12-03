<!-- web/frontend/src/components/SettingsTab.vue -->
<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import Select from "primevue/select";
import Button from "primevue/button";
import Message from "primevue/message";
import ToggleSwitch from "primevue/toggleswitch";
import InputNumber from "primevue/inputnumber";
import Fieldset from "primevue/fieldset";
import { useToast } from "primevue/usetoast";
import { apiRequest, errorText } from "@/api";
import { trackUnsavedChanges } from "@/unsaved";
import {
    DEFAULT_GUILD_SETTINGS,
    WATCH_HORIZON_MAX_DAYS,
    WATCH_HORIZON_MIN_DAYS,
    type GuildSettings,
} from "#/guildSettings";

interface RoleOption {
    id: string;
    name: string;
}

interface SettingsResponse {
    settings: GuildSettings;
    roles: RoleOption[];
}

const toast = useToast();
const roles = ref<RoleOption[]>([]);
const saved = ref<GuildSettings>({ ...DEFAULT_GUILD_SETTINGS });
const form = ref<GuildSettings>({ ...DEFAULT_GUILD_SETTINGS });
const loading = ref<boolean>(true);
const saving = ref<boolean>(false);
const loadError = ref<string | null>(null);

const dirty = computed<boolean>(() => JSON.stringify(form.value) !== JSON.stringify(saved.value));
trackUnsavedChanges(dirty);

// PrimeVue Select uses null for "cleared", the API uses "".
const adminRoleId = computed<string | null>({
    get: () => form.value.adminRoleId || null,
    set: (value) => (form.value.adminRoleId = value ?? ""),
});
const noClassRoleId = computed<string | null>({
    get: () => form.value.noClassRoleId || null,
    set: (value) => (form.value.noClassRoleId = value ?? ""),
});

async function load(): Promise<void> {
    try {
        const data: SettingsResponse = await apiRequest<SettingsResponse>("settings");
        roles.value = data.roles;
        saved.value = { ...data.settings };
        form.value = { ...data.settings };
    } catch (error) {
        loadError.value = errorText(error);
    } finally {
        loading.value = false;
    }
}

async function save(): Promise<void> {
    const payload: GuildSettings = { ...form.value };
    saving.value = true;
    try {
        await apiRequest<void>("settings", "PUT", payload);
        saved.value = payload;
        toast.add({ severity: "success", summary: "Enregistré", life: 3000 });
    } catch (error) {
        toast.add({
            severity: "error",
            summary: "Échec de l'enregistrement",
            detail: errorText(error),
            life: 6000,
        });
    } finally {
        saving.value = false;
    }
}

onMounted(load);
</script>

<template>
    <Message v-if="loadError !== null" severity="error">{{ loadError }}</Message>
    <div v-else class="settings">
        <div class="field">
            <label for="adminRole">Rôle administrateur</label>
            <Select
                id="adminRole"
                v-model="adminRoleId"
                :options="roles"
                optionLabel="name"
                optionValue="id"
                placeholder="Non configuré"
                :loading="loading"
                showClear
            />
            <small>Peut lancer toutes les commandes du bot, y compris /config.</small>
        </div>
        <div class="field">
            <label for="noClassRole">Rôle « sans classe »</label>
            <Select
                id="noClassRole"
                v-model="noClassRoleId"
                :options="roles"
                optionLabel="name"
                optionValue="id"
                placeholder="Non configuré"
                :loading="loading"
                showClear
            />
        </div>

        <Fieldset legend="Détection des changements d'emploi du temps">
            <div class="fieldset-content">
                <div class="toggle">
                    <ToggleSwitch inputId="watchChanges" v-model="form.watchChanges" />
                    <label for="watchChanges">Prévenir les groupes quand leur emploi du temps change</label>
                </div>
                <small>
                    Le bot vérifie les emplois du temps toutes les 30 minutes (de 7h à 21h30) et poste
                    les cours ajoutés, annulés ou modifiés dans le salon du groupe.
                </small>
                <div class="field">
                    <label for="watchHorizon">Période surveillée (jours, à partir d'aujourd'hui)</label>
                    <InputNumber
                        inputId="watchHorizon"
                        v-model="form.watchHorizonDays"
                        :min="WATCH_HORIZON_MIN_DAYS"
                        :max="WATCH_HORIZON_MAX_DAYS"
                        :allowEmpty="false"
                        showButtons
                        :disabled="!form.watchChanges"
                    />
                </div>
                <div class="toggle">
                    <ToggleSwitch
                        inputId="watchMention"
                        v-model="form.watchMentionRole"
                        :disabled="!form.watchChanges"
                    />
                    <label for="watchMention">Mentionner le rôle du groupe</label>
                </div>
            </div>
        </Fieldset>

        <Button label="Enregistrer" icon="pi pi-save" :disabled="!dirty" :loading="saving" @click="save" />
    </div>
</template>

<style scoped>
.settings {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    max-width: 36rem;
}

.field {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.fieldset-content {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.toggle {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}
</style>
