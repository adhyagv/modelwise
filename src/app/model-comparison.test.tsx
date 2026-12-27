import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ModelComparison from "./model-comparison";
import {
  savedWorkloadsStorageKey,
  type SavedWorkload,
} from "@/lib/workload-storage";

const originalDescription =
  "Customer support assistant handling 100,000 requests monthly.";
const secondDescription =
  "Research assistant handling 25,000 requests monthly.";

function makeWorkload(
  id: string,
  name: string,
  description: string,
): SavedWorkload {
  return {
    id,
    name,
    description,
    input: {
      monthlyRequestVolume: 10_000,
      averageInputTokensPerRequest: 1_000,
      averageOutputTokensPerRequest: 500,
      requiredQualityTier: "standard",
      cachedInputTokensPerRequest: 0,
      cacheWriteTokensPerRequest: 0,
      batchProcessingPreference: "standard",
      baselineModelId: "gpt-6.3-astra",
      routingAllocations: [],
    },
  };
}

function setElementValue(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  const prototype = Object.getPrototypeOf(element) as object;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  setter?.call(element, value);
  element.dispatchEvent(
    new Event(element instanceof HTMLSelectElement ? "change" : "input", {
      bubbles: true,
    }),
  );
}

function findRequired<T extends Element>(
  container: ParentNode,
  selector: string,
): T {
  const element = container.querySelector<T>(selector);
  if (!element) throw new Error(`Expected element not found: ${selector}`);
  return element;
}

async function renderApp(container: HTMLDivElement): Promise<Root> {
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(ModelComparison));
  });
  return root;
}

beforeEach(() => {
  window.localStorage.clear();
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = "";
});

describe("workload description persistence in the comparison UI", () => {
  it("restores a selected description and persists edits through a page reload", async () => {
    const first = makeWorkload("workload-one", "Customer Support", originalDescription);
    const second = makeWorkload("workload-two", "Research", secondDescription);
    window.localStorage.setItem(
      savedWorkloadsStorageKey,
      JSON.stringify([first, second]),
    );

    const container = document.createElement("div");
    document.body.appendChild(container);
    let root = await renderApp(container);

    const descriptionField = findRequired<HTMLTextAreaElement>(
      container,
      ".intake-description textarea",
    );
    expect(descriptionField.value).toBe(originalDescription);

    const savedWorkloadSelect = findRequired<HTMLSelectElement>(
      container,
      ".workload-manager select",
    );
    await act(async () => {
      setElementValue(savedWorkloadSelect, second.id);
    });
    expect(descriptionField.value).toBe(secondDescription);

    const editedDescription =
      "Updated research workload description that must survive a refresh.";
    await act(async () => {
      setElementValue(descriptionField, editedDescription);
    });
    await act(async () => {
      const saveButton = Array.from(container.querySelectorAll("button")).find(
        (button) => button.textContent?.trim() === "Save workload",
      );
      if (!saveButton) throw new Error("Save workload button was not found.");
      saveButton.click();
    });

    const stored = JSON.parse(
      window.localStorage.getItem(savedWorkloadsStorageKey) ?? "[]",
    ) as SavedWorkload[];
    expect(stored.find((workload) => workload.id === second.id)?.description).toBe(
      editedDescription,
    );

    await act(async () => root.unmount());
    root = await renderApp(container);
    const reloadedSelect = findRequired<HTMLSelectElement>(
      container,
      ".workload-manager select",
    );
    await act(async () => {
      setElementValue(reloadedSelect, second.id);
    });
    expect(
      findRequired<HTMLTextAreaElement>(container, ".intake-description textarea")
        .value,
    ).toBe(editedDescription);

    await act(async () => root.unmount());
  });

  it("clears the previous description when starting a new workload", async () => {
    window.localStorage.setItem(
      savedWorkloadsStorageKey,
      JSON.stringify([
        makeWorkload("workload-one", "Customer Support", originalDescription),
      ]),
    );
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = await renderApp(container);

    await act(async () => {
      const newButton = Array.from(container.querySelectorAll("button")).find(
        (button) => button.textContent?.trim() === "New workload",
      );
      if (!newButton) throw new Error("New workload button was not found.");
      newButton.click();
    });

    expect(
      findRequired<HTMLTextAreaElement>(container, ".intake-description textarea")
        .value,
    ).toBe("");
    await act(async () => root.unmount());
  });
});
