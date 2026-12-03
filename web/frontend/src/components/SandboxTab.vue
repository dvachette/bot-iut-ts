<!-- web/frontend/src/components/SandboxTab.vue -->
<!-- Hand-made timetables (sandbox://<name>) to test the bot without ADE. Only shown when SANDBOX_ENABLED. -->
<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import DataTable from "primevue/datatable";
import Column from "primevue/column";
import InputText from "primevue/inputtext";
import Select from "primevue/select";
import Button from "primevue/button";
import Message from "primevue/message";
import { useToast } from "primevue/usetoast";
import { apiRequest, errorText } from "@/api";
import { trackUnsavedChanges } from "@/unsaved";
import { isValidSandboxName, sandboxUrl, validateSandboxStore, type SandboxEvent, type SandboxStore } from "#/sandbox";

// Dates and times are edited in the browser's local time (expected: Europe/Paris).
interface EventRow {
    id: string;
    uid: string;
    date: string; // YYYY-MM-DD
    start: string; // HH:MM
    end: string; // HH:MM
    title: string;
    location: string;
    teacher: string;
}

interface WatchResponse {
    enabled: boolean;
    results: { group: string; outcome: string; changes: number; notified?: boolean }[];
}

const OUTCOME_LABELS: Readonly<Record<string, string>> = {
    baseline: "référence enregistrée (premier passage, rien n'est posté)",
    unchanged: "aucun changement",
    "download-failed": "calendrier introuvable ou injoignable",
    "empty-ignored": "calendrier vide ignoré (sécurité anti-panne, accepté au 3ᵉ passage)",
    error: "erreur (voir les logs du bot)",
};

let lastRowId = 0;

function newRowId(): string {
    lastRowId += 1;
    return `sandbox-row-${lastRowId}`;
}

const pad = (value: number): string => String(value).padStart(2, "0");

function localDate(date: Date): string {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localTime(date: Date): string {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toRow(event: SandboxEvent): EventRow {
    const start = new Date(event.start);
    const end = new Date(event.end);
    return {
        id: newRowId(),
        uid: event.uid,
        date: localDate(start),
        start: localTime(start),
        end: localTime(end),
        title: event.title,
        location: event.location,
        teacher: event.teacher,
    };
}

function toEvent(row: EventRow): SandboxEvent {
    const instant = (time: string): string => {
        const date = new Date(`${row.date}T${time}`);
        return Number.isNaN(date.getTime()) ? "" : date.toISOString();
    };
    return {
        uid: row.uid,
        start: instant(row.start),
        end: instant(row.end),
        title: row.title.trim(),
        location: row.location.trim(),
        teacher: row.teacher.trim(),
    };
}

function sortRows(rows: EventRow[]): EventRow[] {
    return rows.sort((a, b) => `${a.date}T${a.start}`.localeCompare(`${b.date}T${b.start}`));
}

const toast = useToast();
const calendars = ref<Record<string, EventRow[]>>({});
const selected = ref<string | null>(null);
const newCalendarName = ref<string>("");
const savedSnapshot = ref<string>("{}");
const loading = ref<boolean>(true);
const saving = ref<boolean>(false);
const watching = ref<boolean>(false);
const loadError = ref<string | null>(null);

const calendarNames = computed<string[]>(() => Object.keys(calendars.value).sort());
const rows = computed<EventRow[]>(() => (selected.value === null ? [] : (calendars.value[selected.value] ?? [])));

function toStore(): SandboxStore {
    const store: SandboxStore = {};
    for (const [name, list] of Object.entries(calendars.value)) {
        store[name] = list.map(toEvent);
    }
    return store;
}

const dirty = computed<boolean>(() => JSON.stringify(toStore()) !== savedSnapshot.value);
trackUnsavedChanges(dirty);

async function load(): Promise<void> {
    try {
        const data = await apiRequest<{ calendars: SandboxStore }>("sandbox");
        const loaded: Record<string, EventRow[]> = {};
        for (const [name, events] of Object.entries(data.calendars)) {
            loaded[name] = sortRows(events.map(toRow));
        }
        calendars.value = loaded;
        selected.value = calendarNames.value[0] ?? null;
        savedSnapshot.value = JSON.stringify(toStore());
    } catch (error) {
        loadError.value = errorText(error);
    } finally {
        loading.value = false;
    }
}

function createCalendar(): void {
    const name = newCalendarName.value.trim();
    if (!isValidSandboxName(name)) {
        toast.add({ severity: "warn", summary: "Nom invalide", detail: "Lettres, chiffres, _ et - uniquement (32 max).", life: 5000 });
        return;
    }
    if (calendars.value[name] !== undefined) {
        toast.add({ severity: "warn", summary: "Ce calendrier existe déjà", life: 4000 });
        return;
    }
    calendars.value[name] = [];
    selected.value = name;
    newCalendarName.value = "";
}

function deleteCalendar(): void {
    if (selected.value === null || !window.confirm(`Supprimer le calendrier « ${selected.value} » ?`)) {
        return;
    }
    delete calendars.value[selected.value];
    selected.value = calendarNames.value[0] ?? null;
}

function addCourse(): void {
    if (selected.value === null) {
        return;
    }
    calendars.value[selected.value].push({
        id: newRowId(),
        uid: crypto.randomUUID(),
        date: localDate(new Date()),
        start: "08:00",
        end: "10:00",
        title: "Nouveau cours",
        location: "S26",
        teacher: "",
    });
}

function removeCourse(id: string): void {
    if (selected.value !== null) {
        calendars.value[selected.value] = calendars.value[selected.value].filter((row) => row.id !== id);
    }
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar-day arithmetic on YYYY-MM-DD (noon avoids daylight-saving edge cases).
function shiftDate(isoDate: string, days: number): string {
    const date = new Date(`${isoDate}T12:00`);
    date.setDate(date.getDate() + days);
    return localDate(date);
}

// Monday of the week containing the date.
function mondayOfDate(isoDate: string): string {
    const weekday = new Date(`${isoDate}T12:00`).getDay();
    return shiftDate(isoDate, weekday === 0 ? -6 : 1 - weekday);
}

// Monday of the week to bring a calendar to: the current one, or the next one on weekends.
function targetMonday(): string {
    const today = localDate(new Date());
    const weekday = new Date().getDay();
    return weekday === 0 || weekday === 6 ? shiftDate(mondayOfDate(today), 7) : mondayOfDate(today);
}

// Moves every course of the selected calendar by whole weeks: weekdays and times are kept.
function shiftWeeks(weeks: number): void {
    if (selected.value === null || weeks === 0) {
        return;
    }
    for (const row of calendars.value[selected.value]) {
        row.date = shiftDate(row.date, weeks * 7);
    }
}

// Slides the calendar so that its first week becomes the current week (next week on weekends).
function bringToCurrentWeek(): void {
    if (selected.value === null || rows.value.length === 0) {
        return;
    }
    const firstDate = rows.value.map((row) => row.date).sort()[0];
    const days = Date.parse(`${targetMonday()}T12:00:00Z`) - Date.parse(`${mondayOfDate(firstDate)}T12:00:00Z`);
    const weeks = Math.round(days / (7 * DAY_MS));
    if (weeks === 0) {
        toast.add({ severity: "info", summary: "Le calendrier commence déjà cette semaine", life: 3000 });
        return;
    }
    shiftWeeks(weeks);
    toast.add({ severity: "info", summary: `Calendrier décalé de ${weeks > 0 ? "+" : ""}${weeks} semaine(s)`, detail: "Enregistrez pour appliquer.", life: 4000 });
}

const SAMPLE_DAY: readonly Omit<EventRow, "id" | "uid" | "date">[] = [
    { start: "08:00", end: "10:00", title: "Algorithmique", location: "S26", teacher: "DUPONT JEAN" },
    { start: "10:15", end: "12:15", title: "Réseaux", location: "S13", teacher: "MARTIN CLAIRE" },
    { start: "14:00", end: "16:00", title: "Bases de données", location: "S21", teacher: "BERNARD LUC" },
];

// Monday to Friday of the current week (next week on weekends), three courses a day.
function addSampleWeek(): void {
    if (selected.value === null) {
        return;
    }
    const monday = new Date();
    const weekday = monday.getDay();
    monday.setDate(monday.getDate() + (weekday === 0 ? 1 : weekday === 6 ? 2 : 1 - weekday));
    const added: EventRow[] = [];
    for (let offset = 0; offset < 5; offset += 1) {
        const day = new Date(monday);
        day.setDate(monday.getDate() + offset);
        for (const course of SAMPLE_DAY) {
            added.push({ ...course, id: newRowId(), uid: crypto.randomUUID(), date: localDate(day) });
        }
    }
    calendars.value[selected.value] = sortRows([...calendars.value[selected.value], ...added]);
}

async function copyUrl(): Promise<void> {
    if (selected.value === null) {
        return;
    }
    await navigator.clipboard.writeText(sandboxUrl(selected.value));
    toast.add({ severity: "info", summary: "URL copiée", detail: sandboxUrl(selected.value), life: 3000 });
}

async function save(): Promise<void> {
    const store = toStore();
    const problem = validateSandboxStore(store);
    if (problem !== null) {
        toast.add({ severity: "warn", summary: "Calendrier invalide", detail: problem, life: 6000 });
        return;
    }
    saving.value = true;
    try {
        await apiRequest<void>("sandbox", "PUT", store);
        for (const list of Object.values(calendars.value)) {
            sortRows(list);
        }
        savedSnapshot.value = JSON.stringify(toStore());
        toast.add({ severity: "success", summary: "Enregistré", life: 3000 });
    } catch (error) {
        toast.add({ severity: "error", summary: "Échec de l'enregistrement", detail: errorText(error), life: 6000 });
    } finally {
        saving.value = false;
    }
}

function describeOutcome(result: WatchResponse["results"][number]): string {
    if (result.outcome !== "changed") {
        return OUTCOME_LABELS[result.outcome] ?? result.outcome;
    }
    return result.notified === false
        ? `${result.changes} changement(s) détecté(s) mais NON posté(s) : salon introuvable ou permission manquante`
        : `${result.changes} changement(s) posté(s)`;
}

async function runWatch(): Promise<void> {
    watching.value = true;
    try {
        const result = await apiRequest<WatchResponse>("sandbox/watch", "POST");
        if (!result.enabled) {
            toast.add({ severity: "warn", summary: "Détection désactivée", detail: "Activez-la dans l'onglet Paramètres.", life: 6000 });
            return;
        }
        const detail = result.results
            .map((r) => `${r.group} : ${describeOutcome(r)}`)
            .join(" ; ");
        toast.add({ severity: "success", summary: "Détection effectuée", detail: detail || "Aucun groupe configuré.", life: 10000 });
    } catch (error) {
        toast.add({ severity: "error", summary: "Échec de la détection", detail: errorText(error), life: 6000 });
    } finally {
        watching.value = false;
    }
}

onMounted(load);
</script>

<template>
    <Message v-if="loadError !== null" severity="error">{{ loadError }}</Message>
    <div v-else class="sandbox">
        <Message severity="warn" :closable="false">
            Instance de test : ces calendriers remplacent ADE pour les groupes ou salles dont l'URL est
            <code>sandbox://&lt;nom&gt;</code> (à coller dans l'onglet Emplois du temps ou Salles). Ils sont
            communs à tous les serveurs de cette instance. Les heures sont celles de votre navigateur.
        </Message>

        <div class="toolbar">
            <Select
                v-model="selected"
                :options="calendarNames"
                placeholder="Aucun calendrier"
                :loading="loading"
                class="calendar-select"
            />
            <Button
                icon="pi pi-copy"
                label="Copier l'URL"
                severity="secondary"
                text
                :disabled="selected === null"
                @click="copyUrl"
            />
            <Button
                icon="pi pi-trash"
                label="Supprimer"
                severity="danger"
                text
                :disabled="selected === null"
                @click="deleteCalendar"
            />
            <span class="spacer" />
            <InputText v-model="newCalendarName" placeholder="nouveau-calendrier" @keyup.enter="createCalendar" />
            <Button icon="pi pi-plus" label="Créer" severity="secondary" @click="createCalendar" />
        </div>

        <DataTable v-if="selected !== null" :value="rows" dataKey="id" size="small" :loading="loading">
            <template #empty>Aucun cours. Ajoutez-en ou générez une semaine type.</template>
            <Column header="Date" style="width: 11rem">
                <template #body="{ data }">
                    <InputText v-model="data.date" type="date" fluid />
                </template>
            </Column>
            <Column header="Début" style="width: 7.5rem">
                <template #body="{ data }">
                    <InputText v-model="data.start" type="time" fluid />
                </template>
            </Column>
            <Column header="Fin" style="width: 7.5rem">
                <template #body="{ data }">
                    <InputText v-model="data.end" type="time" fluid />
                </template>
            </Column>
            <Column header="Intitulé">
                <template #body="{ data }">
                    <InputText v-model="data.title" fluid />
                </template>
            </Column>
            <Column header="Salle" style="width: 7rem">
                <template #body="{ data }">
                    <InputText v-model="data.location" fluid />
                </template>
            </Column>
            <Column header="Enseignant" style="width: 11rem">
                <template #body="{ data }">
                    <InputText v-model="data.teacher" fluid />
                </template>
            </Column>
            <Column style="width: 3.5rem">
                <template #body="{ data }">
                    <Button
                        icon="pi pi-trash"
                        severity="danger"
                        text
                        rounded
                        aria-label="Supprimer le cours"
                        @click="removeCourse(data.id)"
                    />
                </template>
            </Column>
        </DataTable>

        <div class="actions">
            <div class="group">
                <Button label="Ajouter un cours" icon="pi pi-plus" severity="secondary" :disabled="selected === null" @click="addCourse" />
                <Button label="Semaine type" icon="pi pi-calendar-plus" severity="secondary" :disabled="selected === null" @click="addSampleWeek" />
            </div>
            <div class="group">
                <Button
                    icon="pi pi-angle-left"
                    severity="secondary"
                    text
                    :disabled="rows.length === 0"
                    aria-label="Reculer d'une semaine"
                    v-tooltip.top="'Reculer tous les cours d\'une semaine'"
                    @click="shiftWeeks(-1)"
                />
                <Button
                    label="Amener à cette semaine"
                    icon="pi pi-calendar"
                    severity="secondary"
                    text
                    :disabled="rows.length === 0"
                    v-tooltip.top="'Décale tous les cours pour que la première semaine du calendrier devienne la semaine en cours (la suivante le week-end)'"
                    @click="bringToCurrentWeek"
                />
                <Button
                    icon="pi pi-angle-right"
                    severity="secondary"
                    text
                    :disabled="rows.length === 0"
                    aria-label="Avancer d'une semaine"
                    v-tooltip.top="'Avancer tous les cours d\'une semaine'"
                    @click="shiftWeeks(1)"
                />
            </div>
            <div class="group">
                <Button
                    label="Lancer la détection maintenant"
                    icon="pi pi-sync"
                    severity="secondary"
                    :loading="watching"
                    :disabled="dirty"
                    v-tooltip.top="dirty ? 'Enregistrez d\'abord' : 'Compare les calendriers à la dernière référence et poste les changements'"
                    @click="runWatch"
                />
                <Button label="Enregistrer" icon="pi pi-save" :disabled="!dirty" :loading="saving" @click="save" />
            </div>
        </div>
    </div>
</template>

<style scoped>
.sandbox {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.toolbar,
.actions,
.group {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
}

.actions {
    justify-content: space-between;
}

.calendar-select {
    min-width: 14rem;
}

.spacer {
    flex: 1;
}
</style>
