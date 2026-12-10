// web/frontend/src/unsaved.ts
import { computed, onUnmounted, reactive, watch, type Ref } from "vue";

const dirtySources = reactive(new Set<symbol>());

export const hasUnsavedChanges = computed<boolean>(() => dirtySources.size > 0);

// Registers a tab's "dirty" flag so that the page can warn before losing unsaved changes.
export function trackUnsavedChanges(dirty: Ref<boolean>): void {
    const id = Symbol("unsaved");
    watch(
        dirty,
        (value) => {
            if (value) {
                dirtySources.add(id);
            } else {
                dirtySources.delete(id);
            }
        },
        { immediate: true },
    );
    onUnmounted(() => dirtySources.delete(id));
}
