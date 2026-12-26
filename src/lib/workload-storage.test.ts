import { describe, expect, it } from "vitest";
import {
  loadSavedWorkloads,
  removeSavedWorkload,
  saveWorkloads,
  savedWorkloadsStorageKey,
  upsertSavedWorkload,
  type SavedWorkload,
} from "./workload-storage";

const firstWorkload: SavedWorkload = {
  id: "workload-1",
  name: "Support assistant",
  input: {
    monthlyRequestVolume: 1_000,
    averageInputTokensPerRequest: 500,
    averageOutputTokensPerRequest: 200,
    requiredQualityTier: "standard",
    cachedInputTokensPerRequest: 100,
    cacheWriteTokensPerRequest: 0,
    batchProcessingPreference: "standard",
    baselineModelId: "gpt-4.1-mini",
  },
};

class MemoryStorage {
  private readonly entries = new Map<string, string>();

  getItem(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.entries.set(key, value);
  }
}

describe("saved workload management", () => {
  it("adds workloads, edits them by ID, and removes them", () => {
    const secondWorkload = { ...firstWorkload, id: "workload-2", name: "Search" };
    const added = upsertSavedWorkload([], firstWorkload);
    const withSecond = upsertSavedWorkload(added, secondWorkload);
    const edited = upsertSavedWorkload(withSecond, {
      ...firstWorkload,
      name: "Updated support assistant",
    });

    expect(edited).toHaveLength(2);
    expect(edited[0].name).toBe("Updated support assistant");
    expect(removeSavedWorkload(edited, "workload-1")).toEqual([secondWorkload]);
  });
});

describe("saved workload persistence", () => {
  it("treats empty storage as an empty workload list", () => {
    expect(loadSavedWorkloads(new MemoryStorage())).toEqual({
      success: true,
      value: [],
    });
  });

  it("round-trips saved workloads through local storage", () => {
    const storage = new MemoryStorage();
    const saved = saveWorkloads([firstWorkload], storage);

    expect(saved).toEqual({ success: true, value: [firstWorkload] });
    expect(storage.getItem(savedWorkloadsStorageKey)).not.toBeNull();
    expect(loadSavedWorkloads(storage)).toEqual(saved);
  });

  it.each([
    ["malformed JSON", "{not-json"],
    [
      "schema-invalid data",
      JSON.stringify([{ ...firstWorkload, input: { ...firstWorkload.input, monthlyRequestVolume: -1 } }]),
    ],
  ])("rejects %s without changing stored data", (_description, serialized) => {
    const storage = new MemoryStorage();
    storage.setItem(savedWorkloadsStorageKey, serialized);

    const result = loadSavedWorkloads(storage);

    expect(result.success).toBe(false);
    expect(storage.getItem(savedWorkloadsStorageKey)).toBe(serialized);
  });

  it("reports local storage write failures", () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("Storage quota exceeded");
      },
    };

    expect(saveWorkloads([firstWorkload], storage)).toEqual({
      success: false,
      error:
        "Local storage could not save workloads; your changes were not applied.",
    });
  });

  it("reports local storage read failures", () => {
    const storage = {
      getItem: () => {
        throw new Error("Storage is blocked");
      },
      setItem: () => {},
    };

    expect(loadSavedWorkloads(storage)).toEqual({
      success: false,
      error: "Local storage could not be read; saved workloads were not loaded.",
    });
  });
});
