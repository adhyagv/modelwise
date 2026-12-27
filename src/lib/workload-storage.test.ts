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
  description: "Customer support assistant handling 1,000 requests each month.",
  input: {
    monthlyRequestVolume: 1_000,
    averageInputTokensPerRequest: 500,
    averageOutputTokensPerRequest: 200,
    requiredQualityTier: "standard",
    cachedInputTokensPerRequest: 100,
    cacheWriteTokensPerRequest: 0,
    batchProcessingPreference: "standard",
    baselineModelId: "gpt-4.1-mini",
    routingAllocations: [],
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

  it("persists and restores the exact plain-English workload description", () => {
    const storage = new MemoryStorage();
    const description =
      "  Customer support assistant: 100,000 monthly requests, 1,000 input tokens, and 500 output tokens.  ";
    const workload = { ...firstWorkload, description };

    const saved = saveWorkloads([workload], storage);
    expect(saved.success).toBe(true);
    expect(storage.getItem(savedWorkloadsStorageKey)).toContain(description);
    expect(loadSavedWorkloads(storage)).toMatchObject({
      success: true,
      value: [{ id: workload.id, description }],
    });
  });

  it("loads older saved workloads without a description as an empty description", () => {
    const storage = new MemoryStorage();
    const olderWorkload = { ...firstWorkload } as Partial<SavedWorkload>;
    delete olderWorkload.description;
    storage.setItem(savedWorkloadsStorageKey, JSON.stringify([olderWorkload]));

    expect(loadSavedWorkloads(storage)).toMatchObject({
      success: true,
      value: [{ id: firstWorkload.id, description: "" }],
    });
  });

  it("persists explicit route shares with a saved workload", () => {
    const storage = new MemoryStorage();
    const routedWorkload: SavedWorkload = {
      ...firstWorkload,
      input: {
        ...firstWorkload.input,
        routingAllocations: [
          { modelId: "gpt-6.3-astra", percentage: 70 },
          { modelId: "claude-sonnet-5.5", percentage: 30 },
        ],
      },
    };
    const saved = saveWorkloads([routedWorkload], storage);

    expect(saved.success).toBe(true);
    expect(loadSavedWorkloads(storage)).toMatchObject({
      success: true,
      value: [{ input: { routingAllocations: routedWorkload.input.routingAllocations } }],
    });
  });

  it("round-trips reviewed intake fields and provenance", () => {
    const workloadWithIntake: SavedWorkload = {
      ...firstWorkload,
      intakeWorkload: {
        id: "intake-1",
        name: "Support assistant",
        provider: "Anthropic",
        model: "Claude Sonnet",
        monthlyRequestVolume: 1_000,
        averageInputTokensPerRequest: 500,
        averageOutputTokensPerRequest: 200,
        taskType: "Customer support",
        requiredQualityTier: "standard",
        repeatedPrefixPercentage: 20,
        batchEligiblePercentage: 0,
      },
      intakeFieldSources: {
        id: "defaulted",
        name: "provided",
        provider: "provided",
        model: "provided",
        monthlyRequestVolume: "provided",
        averageInputTokensPerRequest: "provided",
        averageOutputTokensPerRequest: "provided",
        taskType: "provided",
        requiredQualityTier: "inferred",
        repeatedPrefixPercentage: "edited",
        batchEligiblePercentage: "defaulted",
      },
    };
    const storage = new MemoryStorage();

    expect(saveWorkloads([workloadWithIntake], storage)).toEqual({
      success: true,
      value: [workloadWithIntake],
    });
    expect(loadSavedWorkloads(storage)).toEqual({
      success: true,
      value: [workloadWithIntake],
    });
  });

  it("rejects stored intake data without matching field provenance", () => {
    const storage = new MemoryStorage();
    const withoutSources = {
      ...firstWorkload,
      intakeWorkload: {
        id: "intake-1",
        name: "Support assistant",
        provider: "Anthropic",
        model: "Claude Sonnet",
        monthlyRequestVolume: 1_000,
        averageInputTokensPerRequest: 500,
        averageOutputTokensPerRequest: 200,
        taskType: "Customer support",
        requiredQualityTier: "standard",
        repeatedPrefixPercentage: 20,
        batchEligiblePercentage: 0,
      },
    };
    storage.setItem(savedWorkloadsStorageKey, JSON.stringify([withoutSources]));

    expect(loadSavedWorkloads(storage).success).toBe(false);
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
