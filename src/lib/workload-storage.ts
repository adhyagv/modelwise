import { z } from "zod";
import { workloadComparisonInputSchema } from "@/types/workload-comparison";
import { workloadSchema } from "@/types/workload";
import { workloadIntakeFieldSourcesSchema } from "@/types/workload-intake";

export const savedWorkloadsStorageKey = "modelwise.saved-workloads.v1";
export const pendingSavedWorkloadsSnapshot = Symbol("pending-workloads");

export const savedWorkloadSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  // Optional for backward compatibility with workloads saved before descriptions were persisted.
  description: z.string().max(4_000).default(""),
  input: workloadComparisonInputSchema,
  intakeWorkload: workloadSchema.optional(),
  intakeFieldSources: workloadIntakeFieldSourcesSchema.optional(),
}).superRefine((workload, context) => {
  if (Boolean(workload.intakeWorkload) !== Boolean(workload.intakeFieldSources)) {
    context.addIssue({
      code: "custom",
      message: "Intake workload data and its field sources must be stored together.",
      path: ["intakeFieldSources"],
    });
  }
});

export const savedWorkloadsSchema = z.array(savedWorkloadSchema);

export type SavedWorkload = z.infer<typeof savedWorkloadSchema>;

interface WorkloadStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type StorageResult<T> =
  | { success: true; value: T }
  | { success: false; error: string };

const storageReadErrorSnapshot = Symbol("workload-storage-read-error");
const savedWorkloadsChangedEvent = "modelwise:saved-workloads-changed";

function getBrowserStorage(): WorkloadStorage | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function subscribeToSavedWorkloads(onChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === savedWorkloadsStorageKey
    ) {
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(savedWorkloadsChangedEvent, onChange);

  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(savedWorkloadsChangedEvent, onChange);
  };
}

export function getSavedWorkloadsSnapshot():
  | string
  | null
  | symbol {
  const storage = getBrowserStorage();
  if (!storage) {
    return storageReadErrorSnapshot;
  }

  try {
    return storage.getItem(savedWorkloadsStorageKey);
  } catch {
    return storageReadErrorSnapshot;
  }
}

export function getServerSavedWorkloadsSnapshot():
  | string
  | null
  | symbol {
  return pendingSavedWorkloadsSnapshot;
}

function formatValidationError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "workloads";
      return `${path}: ${issue.message}`;
    })
    .join(" ");
}

export function parseSavedWorkloadsSnapshot(
  serialized: string | null | symbol,
): StorageResult<SavedWorkload[]> {
  if (typeof serialized === "symbol") {
    return {
      success: false,
      error: "Local storage could not be read; saved workloads were not loaded.",
    };
  }
  if (serialized === null) {
    return { success: true, value: [] };
  }

  let storedValue: unknown;
  try {
    storedValue = JSON.parse(serialized);
  } catch {
    return {
      success: false,
      error:
        "Saved workload data is not valid JSON; it was left unchanged and not loaded.",
    };
  }

  const parsed = savedWorkloadsSchema.safeParse(storedValue);
  if (!parsed.success) {
    return {
      success: false,
      error: `Saved workload data is invalid; it was left unchanged and not loaded. ${formatValidationError(parsed.error)}`,
    };
  }

  return { success: true, value: parsed.data };
}

export function loadSavedWorkloads(
  storage: WorkloadStorage | undefined = getBrowserStorage(),
): StorageResult<SavedWorkload[]> {
  if (!storage) {
    return {
      success: false,
      error: "Local storage is unavailable; saved workloads could not be loaded.",
    };
  }

  let serialized: string | null;
  try {
    serialized = storage.getItem(savedWorkloadsStorageKey);
  } catch {
    return {
      success: false,
      error: "Local storage could not be read; saved workloads were not loaded.",
    };
  }

  return parseSavedWorkloadsSnapshot(serialized);
}

export function saveWorkloads(
  workloads: readonly SavedWorkload[],
  storage?: WorkloadStorage,
): StorageResult<SavedWorkload[]> {
  const isBrowserStorage = storage === undefined;
  const targetStorage = storage ?? getBrowserStorage();
  if (!targetStorage) {
    return {
      success: false,
      error: "Local storage is unavailable; workloads were not saved.",
    };
  }

  const parsed = savedWorkloadsSchema.safeParse(workloads);
  if (!parsed.success) {
    return {
      success: false,
      error: `Workloads were not saved because the data is invalid. ${formatValidationError(parsed.error)}`,
    };
  }

  try {
    targetStorage.setItem(
      savedWorkloadsStorageKey,
      JSON.stringify(parsed.data),
    );
  } catch {
    return {
      success: false,
      error: "Local storage could not save workloads; your changes were not applied.",
    };
  }

  if (isBrowserStorage && typeof window !== "undefined") {
    window.dispatchEvent(new Event(savedWorkloadsChangedEvent));
  }

  return { success: true, value: parsed.data };
}

export function upsertSavedWorkload(
  workloads: readonly SavedWorkload[],
  workload: SavedWorkload,
): SavedWorkload[] {
  const existingIndex = workloads.findIndex(
    (item) => item.id === workload.id,
  );
  if (existingIndex === -1) {
    return [...workloads, workload];
  }

  return workloads.map((item, index) =>
    index === existingIndex ? workload : item,
  );
}

export function removeSavedWorkload(
  workloads: readonly SavedWorkload[],
  workloadId: string,
): SavedWorkload[] {
  return workloads.filter((workload) => workload.id !== workloadId);
}
