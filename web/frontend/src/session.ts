// web/frontend/src/session.ts
import { ref } from "vue";

// Set from GET /session: whether this instance accepts sandbox:// calendars.
export const sandboxEnabled = ref<boolean>(false);
