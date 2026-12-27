"use client";

import LeadCapture from "./lead-capture";
import SavingsChart from "./savings-chart";
import OptimizationLeverChart from "./optimization-lever-chart";
import ShareReportButton from "./share-report-button";
import {
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { allModels } from "@/data/model-registry";
import {
  workloadProviders,
  workloadSchema,
  type Workload,
} from "@/types/workload";
import {
  workloadComparisonInputSchema,
  type WorkloadComparisonInput,
} from "@/types/workload-comparison";
import {
  workloadIntakeApiErrorSchema,
  workloadIntakeResultSchema,
  type WorkloadIntakeFieldSource,
  type WorkloadIntakeFieldSources,
  type WorkloadIntakeModelFieldName,
} from "@/types/workload-intake";
import {
  compareWorkloadAcrossModels,
  type OptimizationScenario,
  type WorkloadComparisonResult,
} from "@/lib/workload-comparison";
import {
  getSavedWorkloadsSnapshot,
  getServerSavedWorkloadsSnapshot,
  parseSavedWorkloadsSnapshot,
  pendingSavedWorkloadsSnapshot,
  removeSavedWorkload,
  saveWorkloads,
  savedWorkloadSchema,
  subscribeToSavedWorkloads,
  upsertSavedWorkload,
  type SavedWorkload,
} from "@/lib/workload-storage";

const qualityOrder = ["low", "standard", "high"] as const;

const initialComparisonInput: WorkloadComparisonInput = {
  monthlyRequestVolume: 10_000,
  averageInputTokensPerRequest: 1_000,
  averageOutputTokensPerRequest: 500,
  requiredQualityTier: "standard",
  cachedInputTokensPerRequest: 0,
  cacheWriteTokensPerRequest: 0,
  batchProcessingPreference: "standard",
  baselineModelId: "",
  routingAllocations: [],
};

function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(value);
}

function formatSavingsPercentage(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(value / 100);
}

function renderOptimizationScenario(
  scenario: OptimizationScenario,
): ReactNode {
  if (scenario.status === "not-configured") {
    return (
      <span>
        Not configured
        <details>
          <summary>Why?</summary>
          <ul>
            {scenario.assumptions.map((assumption) => (
              <li key={assumption}>{assumption}</li>
            ))}
          </ul>
        </details>
      </span>
    );
  }
  if (scenario.status === "incomplete") {
    return (
      <span>
        Incomplete pricing
        <details>
          <summary>Reason and assumptions</summary>
          <ul>
            {scenario.issues.map((issue, index) => (
              <li key={`${issue.code}-${index}`}>{issue.message}</li>
            ))}
            {scenario.assumptions.map((assumption) => (
              <li key={assumption}>{assumption}</li>
            ))}
          </ul>
        </details>
      </span>
    );
  }
  const monthlySavings = scenario.monthlySavingsUsd;
  return (
    <span>
      <strong>{formatUsd(scenario.estimatedMonthlyCostUsd!)} / month</strong>
      <br />
      {monthlySavings === undefined
        ? "Savings delta exceeds the supported exact range"
        : `${monthlySavings >= 0 ? "Savings" : "Higher cost"}: ${formatUsd(monthlySavings)} / month`}
      {scenario.annualSavingsUsd !== undefined && (
        <>
          {" · "}
          {formatUsd(scenario.annualSavingsUsd)} / year
        </>
      )}
      {scenario.savingsPercentage !== undefined &&
        ` · ${formatSavingsPercentage(scenario.savingsPercentage)}`}
      <details>
        <summary>Assumptions, breakdown and sources</summary>
        <p>
          Reference: {formatUsd(scenario.baselineMonthlyCostUsd!)} / month
        </p>
        <ul>
          {scenario.assumptions.map((assumption) => (
            <li key={assumption}>{assumption}</li>
          ))}
          {scenario.lineItems.map((item, index) => (
            <li key={`${item.category}-${index}`}>
              {item.category}: {item.tokens.toLocaleString()} tokens ×{" "}
              {item.requestCount.toLocaleString()} requests at{" "}
              {formatUsd(item.ratePerMillionTokens)} / million
              {item.requestMode === "batch" ? " (Batch)" : " (Standard)"}
              {item.committedCapacityPercentage > 0
                ? ` · ${item.committedCapacityPercentage}% committed usage, ×${item.committedCapacityMultiplier} blended rate`
                : ""}{" "}
              = {formatUsd(item.costUsd)}
            </li>
          ))}
        </ul>
        <ul>
          {scenario.pricingSources.map((source) => (
            <li key={source.pricingSourceUrl}>
              <a href={source.pricingSourceUrl} target="_blank" rel="noreferrer">
                {source.name} source
              </a>{" "}
              · checked {source.pricingVerifiedAt.slice(0, 10)}
            </li>
          ))}
        </ul>
      </details>
    </span>
  );
}

function verificationLabel(
  status: string,
  verifiedAt: string,
  apiModelIdStatus: string,
): string {
  if (status === "not-calculated") {
    return "Not calculated · below the required quality tier";
  }
  if (status === "incomplete") {
    const idNote =
      apiModelIdStatus === "needs-review" ? " · API ID needs review" : "";
    return `Incomplete pricing · checked ${verifiedAt.slice(0, 10)}${idNote}`;
  }
  if (apiModelIdStatus === "needs-review") {
    return `Pricing checked ${verifiedAt.slice(0, 10)} · API ID needs review`;
  }
  return `Verified ${verifiedAt.slice(0, 10)}`;
}

function readNumber(formData: FormData, name: string): number {
  const value = formData.get(name);
  if (typeof value !== "string" || value.trim() === "") {
    return Number.NaN;
  }
  return Number(value);
}

function readOptionalNumber(formData: FormData, name: string): number | undefined {
  const value = formData.get(name);
  if (typeof value !== "string" || value.trim() === "") {
    return undefined;
  }
  return Number(value);
}

function exactBaselineForIntake(workload: Workload): string | undefined {
  const requestedModel = workload.model.trim().toLowerCase();
  const matches = allModels.filter(
    (model) =>
      model.provider === workload.provider &&
      (model.id.toLowerCase() === requestedModel ||
        model.name.toLowerCase() === requestedModel),
  );
  return matches.length === 1 ? matches[0].id : undefined;
}

function sourceLabel(source: WorkloadIntakeFieldSource | undefined): string {
  switch (source) {
    case "provided":
      return "From description";
    case "inferred":
      return "Inferred · review";
    case "defaulted":
      return "Defaulted · review";
    case "edited":
      return "Edited by you";
    default:
      return "Source not available";
  }
}

function parseComparisonForm(
  form: HTMLFormElement,
  requiredQualityTier: (typeof qualityOrder)[number],
  baselineModelId: string,
) {
  const formData = new FormData(form);
  return workloadComparisonInputSchema.safeParse({
    monthlyRequestVolume: readNumber(formData, "monthlyRequestVolume"),
    averageInputTokensPerRequest: readNumber(
      formData,
      "averageInputTokensPerRequest",
    ),
    averageOutputTokensPerRequest: readNumber(
      formData,
      "averageOutputTokensPerRequest",
    ),
    requiredQualityTier,
    cachedInputTokensPerRequest: readNumber(
      formData,
      "cachedInputTokensPerRequest",
    ),
    cacheWriteTokensPerRequest: readNumber(
      formData,
      "cacheWriteTokensPerRequest",
    ),
    cacheWriteTtlMinutes: readOptionalNumber(formData, "cacheWriteTtlMinutes"),
    batchProcessingPreference: formData.get("batchProcessingPreference"),
    baselineModelId,
    routingAllocations: (() => {
      const firstModelId = formData.get("routingModelAId");
      const secondModelId = formData.get("routingModelBId");
      const percentage = readNumber(formData, "routingModelAPercentage");
      const first =
        typeof firstModelId === "string" ? firstModelId : "";
      const second =
        typeof secondModelId === "string" ? secondModelId : "";
      if (first && second) {
        return [
          { modelId: first, percentage },
          { modelId: second, percentage: 100 - percentage },
        ];
      }
      if (first || second) {
        return [{ modelId: first || second, percentage: 100 }];
      }
      return [];
    })(),
  });
}

export default function ModelComparison() {
  const storageSnapshot = useSyncExternalStore(
    subscribeToSavedWorkloads,
    getSavedWorkloadsSnapshot,
    getServerSavedWorkloadsSnapshot,
  );
  const storageReady = storageSnapshot !== pendingSavedWorkloadsSnapshot;
  const workloadLoad =
    storageSnapshot === pendingSavedWorkloadsSnapshot
      ? undefined
      : parseSavedWorkloadsSnapshot(storageSnapshot);
  const workloads = workloadLoad?.success ? workloadLoad.value : [];
  const storageError =
    workloadLoad && !workloadLoad.success ? workloadLoad.error : null;
  const [selectedWorkloadId, setSelectedWorkloadId] = useState<
    string | null | undefined
  >(undefined);
  const [workloadNameOverride, setWorkloadNameOverride] = useState<
    string | null
  >(null);
  const [requiredQualityTierOverride, setRequiredQualityTierOverride] =
    useState<(typeof qualityOrder)[number] | null>(null);
  const [baselineModelIdOverride, setBaselineModelIdOverride] = useState<
    string | null
  >(null);
  const [formVersion, setFormVersion] = useState(0);
  const [storageWriteError, setStorageWriteError] = useState<string | null>(
    null,
  );
  const [workloadStatus, setWorkloadStatus] = useState<string | null>(null);
  const [comparison, setComparison] =
    useState<WorkloadComparisonResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intakeDescriptionDraft, setIntakeDescriptionDraft] = useState<{
    workloadId: string | null;
    value: string;
  } | null>(null);
  const [intakeDraft, setIntakeDraft] = useState<Workload | null>(null);
  const [intakeFieldSources, setIntakeFieldSources] =
    useState<WorkloadIntakeFieldSources | null>(null);
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [intakeError, setIntakeError] = useState<string | null>(null);
  const [intakeStatus, setIntakeStatus] = useState<string | null>(null);
  const [intakeApplied, setIntakeApplied] = useState(false);
  const [comparisonPrefill, setComparisonPrefill] =
    useState<Partial<WorkloadComparisonInput> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const activeWorkloadId =
    selectedWorkloadId === undefined
      ? (workloads[0]?.id ?? null)
      : workloads.some((workload) => workload.id === selectedWorkloadId)
        ? selectedWorkloadId
        : null;

  const selectedWorkload = workloads.find(
    (workload) => workload.id === activeWorkloadId,
  );
  // The description textarea is outside the keyed comparison form. Derive its
  // saved value from the active record and keep only an explicitly edited draft
  // keyed to that workload. This restores descriptions on initial hydration,
  // selection changes, and refresh without an effect that can race with input.
  const intakeDescription =
    intakeDescriptionDraft?.workloadId === activeWorkloadId
      ? intakeDescriptionDraft.value
      : (selectedWorkload?.description ?? "");

  function updateIntakeDescription(value: string) {
    setIntakeDescriptionDraft({ workloadId: activeWorkloadId, value });
  }

  const intakeDraftForReview =
    intakeDraft ?? selectedWorkload?.intakeWorkload ?? null;
  const intakeSourcesForReview =
    intakeFieldSources ?? selectedWorkload?.intakeFieldSources ?? null;
  const baseInput = selectedWorkload?.input ?? initialComparisonInput;
  const activeInput = { ...baseInput, ...comparisonPrefill };
  const activeRoutingAllocations = activeInput.routingAllocations ?? [];
  const requiredQualityTier =
    requiredQualityTierOverride ?? activeInput.requiredQualityTier;
  const compatibleModels = allModels.filter(
    (model) =>
      qualityOrder.indexOf(model.qualityTier) >=
      qualityOrder.indexOf(requiredQualityTier),
  );
  const storedBaselineIsCompatible = compatibleModels.some(
    (model) => model.id === activeInput.baselineModelId,
  );
  const baselineModelId =
    baselineModelIdOverride ??
    (storedBaselineIsCompatible ? activeInput.baselineModelId : "");
  const currentBaselineIsCompatible = compatibleModels.some(
    (model) => model.id === baselineModelId,
  );
  const workloadName =
    workloadNameOverride ?? selectedWorkload?.name ?? "My workload";
  const maxMonthlySavings = comparison?.ranked.reduce(
    (maximum, model) => Math.max(maximum, model.potentialMonthlySavingsUsd ?? 0),
    0,
  ) ?? 0;
  const bestSavingsModel = comparison?.ranked.find(
    (model) => (model.potentialMonthlySavingsUsd ?? 0) > 0,
  ) ?? null;

  async function handleIntakeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIntakeBusy(true);
    setIntakeError(null);
    setIntakeStatus(null);

    try {
      const response = await fetch("/api/workload/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: intakeDescription }),
      });

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        setIntakeError("The intake API returned an unreadable response.");
        return;
      }

      if (!response.ok) {
        const parsedError = workloadIntakeApiErrorSchema.safeParse(body);
        setIntakeError(
          parsedError.success
            ? parsedError.data.error
            : "Workload intake failed. Use the manual form below.",
        );
        return;
      }

      const parsedResult = workloadIntakeResultSchema.safeParse(body);
      if (!parsedResult.success) {
        setIntakeError(
          "The intake response did not match the workload schema. Use the manual form below.",
        );
        return;
      }

      setIntakeDraft(parsedResult.data.workload);
      setIntakeFieldSources(parsedResult.data.fieldSources);
      setIntakeApplied(false);
      setIntakeError(null);
    } catch {
      setIntakeError(
        "Could not reach the workload intake service. Use the manual form below.",
      );
    } finally {
      setIntakeBusy(false);
    }
  }

  function updateIntakeField<K extends WorkloadIntakeModelFieldName>(
    field: K,
    value: Workload[K],
  ) {
    if (!intakeDraftForReview) {
      return;
    }

    setIntakeDraft({ ...intakeDraftForReview, [field]: value });
    if (intakeSourcesForReview) {
      setIntakeFieldSources({
        ...intakeSourcesForReview,
        [field]: "edited",
      });
    }
    setIntakeApplied(false);
    setIntakeStatus(null);
  }

  function handleApplyIntakeDraft() {
    const parsedWorkload = workloadSchema.safeParse(intakeDraftForReview);
    if (!parsedWorkload.success) {
      setIntakeError(
        parsedWorkload.error.issues.map((issue) => issue.message).join(" "),
      );
      return;
    }

    const workload = parsedWorkload.data;
    const baselineId = exactBaselineForIntake(workload) ?? "";
    setIntakeDraft(workload);
    setIntakeDescriptionDraft({ workloadId: null, value: intakeDescription });
    setSelectedWorkloadId(null);
    setWorkloadNameOverride(workload.name);
    setRequiredQualityTierOverride(workload.requiredQualityTier);
    setBaselineModelIdOverride(baselineId);
    setComparisonPrefill({
      monthlyRequestVolume: workload.monthlyRequestVolume,
      averageInputTokensPerRequest: workload.averageInputTokensPerRequest,
      averageOutputTokensPerRequest: workload.averageOutputTokensPerRequest,
      cachedInputTokensPerRequest: 0,
      cacheWriteTokensPerRequest: 0,
      batchProcessingPreference: "standard",
    });
    setFormVersion((version) => version + 1);
    setComparison(null);
    setError(null);
    setIntakeError(null);
    setIntakeApplied(true);
    setIntakeStatus(
      baselineId
        ? "Reviewed fields were applied to a new workload draft."
        : "Reviewed fields were applied. Select a baseline model in the manual form.",
    );
  }

  function activateWorkload(workload: SavedWorkload) {
    setSelectedWorkloadId(workload.id);
    setWorkloadNameOverride(null);
    setRequiredQualityTierOverride(null);
    setBaselineModelIdOverride(null);
    setComparisonPrefill(null);
    setIntakeDraft(null);
    setIntakeFieldSources(null);
    setIntakeApplied(false);
    setIntakeStatus(null);
    setFormVersion((version) => version + 1);
    setComparison(null);
    setWorkloadStatus(null);
    setError(null);
  }

  function startNewWorkload(name = `Workload ${workloads.length + 1}`) {
    setIntakeDescriptionDraft(null);
    setSelectedWorkloadId(null);
    setWorkloadNameOverride(name);
    setRequiredQualityTierOverride(initialComparisonInput.requiredQualityTier);
    setBaselineModelIdOverride(initialComparisonInput.baselineModelId);
    setComparisonPrefill(null);
    setIntakeDraft(null);
    setIntakeFieldSources(null);
    setIntakeApplied(false);
    setIntakeStatus(null);
    setFormVersion((version) => version + 1);
    setComparison(null);
    setError(null);
    setWorkloadStatus(null);
  }

  function handleWorkloadSelection(workloadId: string) {
    if (!workloadId) {
      startNewWorkload();
      return;
    }

    const workload = workloads.find((item) => item.id === workloadId);
    if (workload) {
      activateWorkload(workload);
    }
  }

  function handleSaveWorkload() {
    if (!formRef.current) {
      return;
    }

    const parsedInput = parseComparisonForm(
      formRef.current,
      requiredQualityTier,
      baselineModelId,
    );
    if (!parsedInput.success) {
      setComparison(null);
      setError(
        parsedInput.error.issues.map((issue) => issue.message).join(" "),
      );
      return;
    }

    const parsedWorkload = savedWorkloadSchema.safeParse({
      id: activeWorkloadId ?? crypto.randomUUID(),
      name: workloadName,
      description: intakeDescription,
      input: parsedInput.data,
      ...(intakeApplied &&
      intakeDraftForReview &&
      intakeSourcesForReview
        ? {
            intakeWorkload: intakeDraftForReview,
            intakeFieldSources: intakeSourcesForReview,
          }
        : selectedWorkload?.intakeWorkload &&
            selectedWorkload.intakeFieldSources
          ? {
              intakeWorkload: selectedWorkload.intakeWorkload,
              intakeFieldSources: selectedWorkload.intakeFieldSources,
            }
          : {}),
    });
    if (!parsedWorkload.success) {
      setError(
        parsedWorkload.error.issues.map((issue) => issue.message).join(" "),
      );
      return;
    }

    const updatedWorkloads = upsertSavedWorkload(
      workloads,
      parsedWorkload.data,
    );
    const result = saveWorkloads(updatedWorkloads);
    if (!result.success) {
      setStorageWriteError(result.error);
      return;
    }

    setSelectedWorkloadId(parsedWorkload.data.id);
    setWorkloadNameOverride(parsedWorkload.data.name);
    setRequiredQualityTierOverride(null);
    setBaselineModelIdOverride(null);
    setComparisonPrefill(null);
    setFormVersion((version) => version + 1);
    setStorageWriteError(null);
    setComparison(null);
    setError(null);
    setWorkloadStatus("Workload saved in this browser.");
  }

  function handleDeleteWorkload() {
    if (!activeWorkloadId) {
      return;
    }

    const updatedWorkloads = removeSavedWorkload(
      workloads,
      activeWorkloadId,
    );
    const result = saveWorkloads(updatedWorkloads);
    if (!result.success) {
      setStorageWriteError(result.error);
      return;
    }

    setComparison(null);
    const nextWorkload = result.value[0];
    if (nextWorkload) {
      activateWorkload(nextWorkload);
    } else {
      startNewWorkload(`Workload ${result.value.length + 1}`);
    }
    setStorageWriteError(null);
    setWorkloadStatus("Workload deleted from this browser.");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedInput = parseComparisonForm(
      event.currentTarget,
      requiredQualityTier,
      baselineModelId,
    );

    if (!parsedInput.success) {
      setComparison(null);
      setError(parsedInput.error.issues.map((issue) => issue.message).join(" "));
      return;
    }

    setComparison(
      compareWorkloadAcrossModels(
        parsedInput.data,
        allModels,
        new Date().toISOString(),
      ),
    );
    setError(null);
  }

  function handleFormChange() {
    setComparison(null);
    setError(null);
  }

  function handleTierChange(value: (typeof qualityOrder)[number]) {
    setRequiredQualityTierOverride(value);
    setBaselineModelIdOverride("");
  }

  return (
    <section
      className="comparison-section"
      id="workload-comparison"
      aria-labelledby="comparison-title"
    >
      <div className="comparison-heading">
        <p className="eyebrow">WORKLOAD COMPARISON</p>
        <h2 id="comparison-title">Compare costs for your workload.</h2>
        <p>
          Use the same request volume, token counts, cache assumptions, and
          processing mode for every model.
        </p>
        <p className="pricing-context-note">
          The estimate uses each provider&apos;s global/default region and base
          service tier, plus the Standard/Batch mode selected below. Optional
          region and service tiers are not selected. Models needing unresolved
          context, such as time-dependent rates, are excluded with the reason
          shown. Each request uses the entered averages, and context thresholds
          apply to that representative request.
        </p>
      </div>

      <section className="intake-panel" aria-labelledby="intake-title">
        <div className="intake-heading">
          <h3 id="intake-title">Describe your workload</h3>
          <p>
            Gemini can draft workload fields from plain English. Review every
            extracted or defaulted value before applying it; manual entry below
            remains available.
          </p>
        </div>
        <form className="intake-request" onSubmit={handleIntakeSubmit}>
          <label className="intake-description">
            Workload description
            <textarea
              value={intakeDescription}
              maxLength={4_000}
              onChange={(event) => updateIntakeDescription(event.target.value)}
              placeholder="For example: A support assistant handles about 3,000 requests each month. Each request has roughly 700 input tokens and 250 output tokens."
              required
            />
          </label>
          <button
            className="secondary-button"
            type="submit"
            disabled={intakeBusy || !intakeDescription.trim()}
          >
            {intakeBusy ? "Parsing workload..." : "Extract fields with Gemini"}
          </button>
        </form>
        <p className="field-help intake-privacy">
          The description is sent to Google Gemini through the server API route.
          It is not used for cost calculations.
        </p>
        {intakeError && (
          <p className="form-error" role="alert">
            {intakeError}
          </p>
        )}
        {intakeStatus && (
          <p className="field-help" role="status">
            {intakeStatus}
          </p>
        )}

        {intakeDraftForReview && (
          <fieldset className="intake-review">
            <legend>Review extracted workload fields</legend>
            <p className="field-help">
              Values marked inferred or defaulted need your review. Repeated
              prefix is not treated as cached tokens, and batch eligibility
              does not select Batch pricing.
            </p>
            <p className="field-help">
              The internal ID is server-generated. The baseline model below is
              selected only for an exact provider and catalogue model match.
            </p>
            <div className="form-grid intake-review-grid">
              <label>
                <span>
                  Workload name{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.name ?? "unknown"}`}
                  >
                    {sourceLabel(intakeSourcesForReview?.name)}
                  </span>
                </span>
                <input
                  value={intakeDraftForReview.name}
                  onChange={(event) =>
                    updateIntakeField("name", event.target.value)
                  }
                />
              </label>
              <label>
                <span>
                  Provider{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.provider ?? "unknown"}`}
                  >
                    {sourceLabel(intakeSourcesForReview?.provider)}
                  </span>
                </span>
                <select
                  value={intakeDraftForReview.provider}
                  onChange={(event) => {
                    const provider = workloadProviders.find(
                      (candidate) => candidate === event.target.value,
                    );
                    if (provider) {
                      updateIntakeField("provider", provider);
                    }
                  }}
                >
                  {workloadProviders.map((provider) => (
                    <option key={provider} value={provider}>
                      {provider}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>
                  Model{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.model ?? "unknown"}`}
                  >
                    {sourceLabel(intakeSourcesForReview?.model)}
                  </span>
                </span>
                <input
                  value={intakeDraftForReview.model}
                  onChange={(event) =>
                    updateIntakeField("model", event.target.value)
                  }
                />
              </label>
              <label>
                <span>
                  Monthly request volume{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.monthlyRequestVolume ?? "unknown"}`}
                  >
                    {sourceLabel(intakeSourcesForReview?.monthlyRequestVolume)}
                  </span>
                </span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={intakeDraftForReview.monthlyRequestVolume}
                  onChange={(event) =>
                    updateIntakeField(
                      "monthlyRequestVolume",
                      Number(event.target.value),
                    )
                  }
                />
              </label>
              <label>
                <span>
                  Average input tokens{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.averageInputTokensPerRequest ?? "unknown"}`}
                  >
                    {sourceLabel(
                      intakeSourcesForReview?.averageInputTokensPerRequest,
                    )}
                  </span>
                </span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={intakeDraftForReview.averageInputTokensPerRequest}
                  onChange={(event) =>
                    updateIntakeField(
                      "averageInputTokensPerRequest",
                      Number(event.target.value),
                    )
                  }
                />
              </label>
              <label>
                <span>
                  Average output tokens{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.averageOutputTokensPerRequest ?? "unknown"}`}
                  >
                    {sourceLabel(
                      intakeSourcesForReview?.averageOutputTokensPerRequest,
                    )}
                  </span>
                </span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={intakeDraftForReview.averageOutputTokensPerRequest}
                  onChange={(event) =>
                    updateIntakeField(
                      "averageOutputTokensPerRequest",
                      Number(event.target.value),
                    )
                  }
                />
              </label>
              <label>
                <span>
                  Task type{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.taskType ?? "unknown"}`}
                  >
                    {sourceLabel(intakeSourcesForReview?.taskType)}
                  </span>
                </span>
                <input
                  value={intakeDraftForReview.taskType}
                  onChange={(event) =>
                    updateIntakeField("taskType", event.target.value)
                  }
                />
              </label>
              <label>
                <span>
                  Required quality tier{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.requiredQualityTier ?? "unknown"}`}
                  >
                    {sourceLabel(intakeSourcesForReview?.requiredQualityTier)}
                  </span>
                </span>
                <select
                  value={intakeDraftForReview.requiredQualityTier}
                  onChange={(event) =>
                    updateIntakeField(
                      "requiredQualityTier",
                      event.target.value as Workload["requiredQualityTier"],
                    )
                  }
                >
                  {qualityOrder.map((tier) => (
                    <option key={tier} value={tier}>
                      {tier[0].toUpperCase() + tier.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>
                  Repeated prefix{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.repeatedPrefixPercentage ?? "unknown"}`}
                  >
                    {sourceLabel(
                      intakeSourcesForReview?.repeatedPrefixPercentage,
                    )}
                  </span>
                </span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={intakeDraftForReview.repeatedPrefixPercentage}
                  onChange={(event) =>
                    updateIntakeField(
                      "repeatedPrefixPercentage",
                      Number(event.target.value),
                    )
                  }
                />
              </label>
              <label>
                <span>
                  Batch-eligible requests{" "}
                  <span
                    className={`intake-source intake-source-${intakeSourcesForReview?.batchEligiblePercentage ?? "unknown"}`}
                  >
                    {sourceLabel(intakeSourcesForReview?.batchEligiblePercentage)}
                  </span>
                </span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={intakeDraftForReview.batchEligiblePercentage}
                  onChange={(event) =>
                    updateIntakeField(
                      "batchEligiblePercentage",
                      Number(event.target.value),
                    )
                  }
                />
              </label>
            </div>
            <button
              className="secondary-button"
              type="button"
              onClick={handleApplyIntakeDraft}
            >
              Use reviewed fields in a new workload
            </button>
          </fieldset>
        )}
      </section>

      <div className="workload-manager">
        <label>
          Saved workloads
          <select
            value={activeWorkloadId ?? ""}
            disabled={!storageReady || workloads.length === 0}
            onChange={(event) => handleWorkloadSelection(event.target.value)}
          >
            <option value="">Select a saved workload</option>
            {workloads.map((workload) => (
              <option key={workload.id} value={workload.id}>
                {workload.name}
              </option>
            ))}
          </select>
        </label>
        <div className="workload-actions">
          <button
            className="secondary-button"
            type="button"
            disabled={!storageReady}
            onClick={() => startNewWorkload()}
          >
            New workload
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={!storageReady}
            onClick={handleSaveWorkload}
          >
            Save workload
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={!storageReady || !activeWorkloadId}
            onClick={handleDeleteWorkload}
          >
            Delete workload
          </button>
        </div>
      </div>
      <p className="field-help storage-note">
        Workloads are saved in this browser only; they are not uploaded to a
        server.
      </p>
      {(storageError ?? storageWriteError) && (
        <p className="form-error" role="alert">
          {storageWriteError ?? storageError}
        </p>
      )}
      {workloadStatus && (
        <p className="field-help" role="status">
          {workloadStatus}
        </p>
      )}

      <form
        key={`${activeWorkloadId ?? "new"}-${formVersion}`}
        ref={formRef}
        className="workload-form"
        onSubmit={handleSubmit}
        onChange={handleFormChange}
      >
        <label className="workload-name-field">
          Workload name
          <input
            name="workloadName"
            value={workloadName}
            onChange={(event) => setWorkloadNameOverride(event.target.value)}
          />
        </label>
        <div className="form-grid">
          <label>
            Monthly request volume
            <input
              name="monthlyRequestVolume"
              type="number"
              min="1"
              step="1"
              defaultValue={activeInput.monthlyRequestVolume}
              required
            />
          </label>
          <label>
            Average input tokens per request
            <input
              name="averageInputTokensPerRequest"
              type="number"
              min="0"
              step="1"
              defaultValue={activeInput.averageInputTokensPerRequest}
              required
            />
          </label>
          <label>
            Average output tokens per request
            <input
              name="averageOutputTokensPerRequest"
              type="number"
              min="0"
              step="1"
              defaultValue={activeInput.averageOutputTokensPerRequest}
              required
            />
          </label>
          <label>
            Required model quality
            <select
              name="requiredQualityTier"
              value={requiredQualityTier}
              onChange={(event) =>
                handleTierChange(
                  event.target.value as (typeof qualityOrder)[number],
                )
              }
            >
              {qualityOrder.map((tier) => (
                <option key={tier} value={tier}>
                  {tier[0].toUpperCase() + tier.slice(1)} or higher
                </option>
              ))}
            </select>
          </label>
          <label>
            Current baseline model
            <select
              name="baselineModelId"
              value={baselineModelId}
              onChange={(event) =>
                setBaselineModelIdOverride(event.target.value)
              }
              required
            >
              <option value="">Select your current model</option>
              {compatibleModels.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name} · {model.provider}
                </option>
              ))}
            </select>
          </label>
          <label>
            Batch processing
            <select
              name="batchProcessingPreference"
              defaultValue={activeInput.batchProcessingPreference}
            >
              <option value="standard">Standard for all requests</option>
              <option value="batch">Batch for all requests</option>
            </select>
          </label>
        </div>

        <fieldset className="cache-fields">
          <legend>Cache usage, if known</legend>
          <p className="field-help">
            Enter average token counts per request. Leave both at zero when
            cache usage is unknown; cache hits are never inferred.
          </p>
          <div className="form-grid">
            <label>
              Cached input tokens per request
              <input
                name="cachedInputTokensPerRequest"
                type="number"
                min="0"
                step="1"
                defaultValue={activeInput.cachedInputTokensPerRequest}
                required
              />
            </label>
            <label>
              Cache-write tokens per request
              <input
                name="cacheWriteTokensPerRequest"
                type="number"
                min="0"
                step="1"
                defaultValue={activeInput.cacheWriteTokensPerRequest}
                required
              />
            </label>
            <label>
              Cache-write TTL in minutes
              <input
                name="cacheWriteTtlMinutes"
                type="number"
                min="1"
                step="1"
                defaultValue={activeInput.cacheWriteTtlMinutes}
                placeholder="Required when cache writes are entered"
              />
            </label>
          </div>
          <p className="field-help">
            Cached and cache-write tokens must be disjoint and together cannot
            exceed average input tokens. Cache TTLs unsupported by a model
            exclude it from the ranking.
          </p>
        </fieldset>

        <p className="field-help batch-help">
          Batch mode applies to the entire workload. Models without documented
          Batch eligibility or rates are excluded rather than priced as
          standard requests.
        </p>
        <fieldset className="cache-fields routing-fields">
          <legend>Optional model route mix</legend>
          <p className="field-help">
            Set an explicit split across up to two quality-compatible models.
            This costs the mix you specify; it does not claim benchmark-based
            task routing. Leave both models blank to skip routing.
          </p>
          <div className="form-grid">
            <label>
              First route model
              <select
                name="routingModelAId"
                defaultValue={activeRoutingAllocations[0]?.modelId ?? ""}
              >
                <option value="">No route mix</option>
                {compatibleModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name} · {model.provider}
                  </option>
                ))}
              </select>
            </label>
            <label>
              First model request share (%)
              <input
                name="routingModelAPercentage"
                type="number"
                min="1"
                max="100"
                step="1"
                defaultValue={
                  activeRoutingAllocations[0]?.percentage ?? 50
                }
              />
            </label>
            <label>
              Second route model
              <select
                name="routingModelBId"
                defaultValue={activeRoutingAllocations[1]?.modelId ?? ""}
              >
                <option value="">No second model</option>
                {compatibleModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name} · {model.provider}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="field-help">
            When both models are selected, the second receives the remaining
            requests. Integer request counts are allocated deterministically;
            every selected model must have complete pricing.
          </p>
        </fieldset>
        <p className="field-help">
          Negative savings means higher spend than the baseline. Savings
          percentage is unavailable when the baseline cost is zero.
        </p>

        <button className="primary-button" type="submit">
          Compare models
          <span aria-hidden="true">-&gt;</span>
        </button>
        {(error ??
          (selectedWorkload && !currentBaselineIsCompatible
            ? "Select a current baseline model that meets the required quality tier."
            : null)) && (
          <p className="form-error" role="alert">
            {error ??
              "Select a current baseline model that meets the required quality tier."}
          </p>
        )}
      </form>

      {comparison && (
        <div className="comparison-results" aria-live="polite">
          <p className="calculation-date">
            Calculated {comparison.calculatedAt}
          </p>
          <section className="calculation-assumptions" aria-label="Calculation assumptions">
            <h3>Calculation assumptions</h3>
            <ul>
              {comparison.assumptions.map((assumption) => (
                <li key={assumption}>{assumption}</li>
              ))}
            </ul>
          </section>
          <section className="results-overview" aria-labelledby="overview-title">
            <div className="results-heading">
              <h3 id="overview-title">Savings overview</h3>
              <span>Best complete model estimate</span>
            </div>
            {comparison.baseline.status === "complete" ? (
              <div className="overview-grid">
                <article><span>Current monthly spend</span><strong>{formatUsd(comparison.baseline.estimatedMonthlyCostUsd)}</strong></article>
                <article><span>Best potential monthly savings</span><strong>{formatUsd(maxMonthlySavings)}</strong></article>
                <article><span>Best potential annual savings</span><strong>{formatUsd(maxMonthlySavings * 12)}</strong></article>
              </div>
            ) : (
              <p className="empty-state">Savings overview is unavailable until baseline pricing is complete.</p>
            )}
            <SavingsChart items={comparison.ranked.slice(0, 3).map((model) => ({
              name: model.name,
              provider: model.provider,
              cost: model.estimatedMonthlyCostUsd,
              savings: model.potentialMonthlySavingsUsd ?? 0,
            }))} />
            {comparison.baseline.status === "complete" && (
              <ShareReportButton report={{
                title: "LLM cost analysis",
                monthlyRequestVolume: comparison.input.monthlyRequestVolume,
                averageInputTokensPerRequest: comparison.input.averageInputTokensPerRequest,
                averageOutputTokensPerRequest: comparison.input.averageOutputTokensPerRequest,
                requiredQualityTier: comparison.input.requiredQualityTier,
                baselineModel: comparison.baseline.model.name,
                baselineProvider: comparison.baseline.model.provider,
                baselineMonthlyUsd: comparison.baseline.estimatedMonthlyCostUsd,
                ...(bestSavingsModel ? {
                  optimizedModel: bestSavingsModel.name,
                  optimizedProvider: bestSavingsModel.provider,
                  optimizedMonthlyUsd: bestSavingsModel.estimatedMonthlyCostUsd,
                } : {}),
                monthlySavingsUsd: maxMonthlySavings,
                annualSavingsUsd: maxMonthlySavings * 12,
                savingsPercentage: comparison.baseline.estimatedMonthlyCostUsd > 0
                  ? (maxMonthlySavings / comparison.baseline.estimatedMonthlyCostUsd) * 100
                  : 0,
                recommendations: comparison.ranked.slice(0, 3).map((model) => ({
                  model: model.name,
                  provider: model.provider,
                  monthlyCostUsd: model.estimatedMonthlyCostUsd,
                  monthlySavingsUsd: model.potentialMonthlySavingsUsd,
                })),
                calculatedAt: comparison.calculatedAt,
              }} />
            )}
          </section>
          {comparison.baseline.status === "complete" && (
            maxMonthlySavings > 1_000 ? (
              <LeadCapture
                interest="meterline-review"
                title="Saving more than $1,000 a month? Talk to Meterline."
                description="Request a high-volume LLM cost review. Your cost analysis is not sent with this contact request."
                buttonLabel="Request a Meterline review"
              />
            ) : maxMonthlySavings < 50 ? (
              <LeadCapture
                interest="savings-alert"
                title="Your estimated savings opportunity is below $50 a month."
                description="Register interest in updates if your model prices or traffic assumptions change. This prototype records interest but does not schedule recurring alerts."
                buttonLabel="Register for savings alerts"
              />
            ) : (
              <LeadCapture
                interest="general"
                title="Get help reviewing your optimization options"
                description="Share an email if you would like the team to follow up about this analysis."
                buttonLabel="Request a follow-up"
              />
            )
          )}
          <section className="baseline-card" aria-labelledby="baseline-title">
            <h3 id="baseline-title">Current baseline model cost</h3>
            <p>
              <strong>{comparison.baseline.model.name}</strong>
              <span> · {comparison.baseline.model.provider}</span>
            </p>
            {comparison.baseline.status === "complete" ? (
              <p>
                {formatUsd(comparison.baseline.estimatedMonthlyCostUsd!)} / month
                {" · "}
                {formatUsd(comparison.baseline.costPerRequestUsd!)} / request
                {comparison.baseline.estimatedAnnualCostUsd !== undefined &&
                  ` · ${formatUsd(comparison.baseline.estimatedAnnualCostUsd)} / year`}
              </p>
            ) : (
              <p>
                Baseline pricing is incomplete; savings cannot be calculated.
              </p>
            )}
            <p className="pricing-status">
              {verificationLabel(
                comparison.baseline.pricingVerificationStatus,
                comparison.baseline.model.pricingVerifiedAt,
                comparison.baseline.model.apiModelIdStatus,
              )}
            </p>
            <a
              href={comparison.baseline.model.pricingSourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              Official pricing source
            </a>
            {comparison.baseline.status === "complete" &&
              comparison.baseline.lineItems.length > 0 && (
                <details className="cost-breakdown">
                  <summary>Cost breakdown and source dates</summary>
                  <ul>
                    {comparison.baseline.lineItems.map((item, index) => (
                      <li key={`${item.category}-${index}`}>
                        {item.category}: {item.tokens.toLocaleString()} tokens ×{" "}
                        {item.requestCount.toLocaleString()} requests at{" "}
                        {formatUsd(item.ratePerMillionTokens)} / million ={" "}
                        {formatUsd(item.costUsd)}
                        {item.committedCapacityPercentage > 0 &&
                          ` · ${item.committedCapacityPercentage}% committed usage at ×${item.committedCapacityMultiplier} blended rate`}
                      </li>
                    ))}
                    {comparison.baseline.pricingSources.map((source) => (
                      <li key={source.pricingSourceUrl}>
                        {source.name}: checked{" "}
                        {source.pricingVerifiedAt.slice(0, 10)} ·{" "}
                        <a
                          href={source.pricingSourceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          source
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            {comparison.baseline.issues.length > 0 && (
              <ul className="issue-list">
                {comparison.baseline.issues.map((issue, index) => (
                  <li key={`${issue.code}-${issue.category}-${index}`}>
                    {issue.category ? `${issue.category}: ` : ""}
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="optimization-title">
            <div className="results-heading">
              <h3 id="optimization-title">Independent optimization scenarios</h3>
              <span>Each compares against standard, uncached cost</span>
            </div>
            <p className="field-help">
              These are separate alternatives, not additive savings. The
              commitment scenario uses a documented 20% usage-share assumption,
              not an assumed 20% price discount. Incomplete or undocumented
              pricing is shown as incomplete.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Prompt caching</th>
                    <th scope="col">Batch processing</th>
                    <th scope="col">20% committed capacity</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.optimizationScenarios.map((scenarios) => (
                    <tr key={scenarios.modelId}>
                      <th scope="row">{scenarios.modelName}</th>
                      <td>{renderOptimizationScenario(scenarios.promptCaching)}</td>
                      <td>{renderOptimizationScenario(scenarios.batch)}</td>
                      <td>{renderOptimizationScenario(scenarios.committedCapacity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(() => {
              const baselineScenarios = comparison.optimizationScenarios.find(
                (item) => item.modelId === comparison.baseline.model.id,
              );
              return (
                <OptimizationLeverChart items={[
                  { label: "Prompt caching", status: baselineScenarios?.promptCaching.status ?? "not-configured", savings: baselineScenarios?.promptCaching.monthlySavingsUsd },
                  { label: "Batch processing", status: baselineScenarios?.batch.status ?? "not-configured", savings: baselineScenarios?.batch.monthlySavingsUsd },
                  { label: "20% committed capacity", status: baselineScenarios?.committedCapacity.status ?? "not-configured", savings: baselineScenarios?.committedCapacity.monthlySavingsUsd },
                  { label: "Model routing", status: comparison.routing.status === "complete" ? "complete" : comparison.routing.status, savings: comparison.routing.status === "complete" ? comparison.routing.monthlySavingsUsd : undefined },
                ]} />
              );
            })()}
          </section>

          <section aria-labelledby="routing-title">
            <div className="results-heading">
              <h3 id="routing-title">Model routing scenario</h3>
            </div>
            {comparison.routing.status === "not-configured" ? (
              <p className="empty-state">
                No route split was provided. Add one in the workload form to
                estimate a multi-model request mix.
              </p>
            ) : comparison.routing.status === "incomplete" ? (
              <div className="empty-state">
                <p>{comparison.routing.reason}</p>
                {comparison.routing.issues.length > 0 && (
                  <ul className="issue-list">
                    {comparison.routing.issues.map((issue, index) => (
                      <li key={`${issue.code}-${index}`}>{issue.message}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <>
                <p>
                  Estimated {formatUsd(comparison.routing.estimatedMonthlyCostUsd)}{" "}
                  / month · {formatUsd(comparison.routing.monthlySavingsUsd)}{" "}
                  monthly savings ·{" "}
                  {comparison.routing.annualSavingsUsd === undefined
                    ? "annual value exceeds the supported range"
                    : `${formatUsd(comparison.routing.annualSavingsUsd)} / year`}
                </p>
                <p className="field-help">
                  Reference baseline:{" "}
                  {formatUsd(comparison.routing.baselineMonthlyCostUsd)} / month
                  {comparison.routing.savingsPercentage === undefined
                    ? ""
                    : ` · ${formatSavingsPercentage(comparison.routing.savingsPercentage)}`}
                </p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Model</th>
                        <th scope="col">Request share</th>
                        <th scope="col">Monthly requests</th>
                        <th scope="col">Monthly cost</th>
                        <th scope="col">Pricing sources</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparison.routing.allocations.map((allocation) => (
                        <tr key={allocation.modelId}>
                          <th scope="row">
                            {allocation.modelName} · {allocation.provider}
                            {allocation.lineItems.length > 0 && (
                              <details>
                                <summary>Cost breakdown</summary>
                                <ul>
                                  {allocation.lineItems.map((item, index) => (
                                    <li key={`${item.category}-${index}`}>
                                      {item.category}: {formatUsd(item.costUsd)}
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            )}
                          </th>
                          <td>{allocation.percentage}%</td>
                          <td>{allocation.requestCount.toLocaleString()}</td>
                          <td>{formatUsd(allocation.monthlyCostUsd)}</td>
                          <td>
                            {allocation.pricingSources.map((source) => (
                              <a
                                key={source.pricingSourceUrl}
                                href={source.pricingSourceUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {source.name} ·{" "}
                                {source.pricingVerifiedAt.slice(0, 10)}
                              </a>
                            ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="field-help">
                  {comparison.routing.assumptions.map((assumption) => (
                    <li key={assumption}>{assumption}</li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section aria-labelledby="ranked-title">
            <div className="results-heading">
              <h3 id="ranked-title">Eligible models, lowest monthly cost first</h3>
              <span>{comparison.ranked.length} ranked</span>
            </div>
            {comparison.ranked.length === 0 ? (
              <p className="empty-state">
                No models have complete pricing for these assumptions.
              </p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Model</th>
                      <th scope="col">Provider</th>
                      <th scope="col">Estimated monthly cost</th>
                      <th scope="col">Cost per request</th>
                      <th scope="col">Potential monthly savings</th>
                      <th scope="col">Potential annual savings</th>
                      <th scope="col">Savings percentage</th>
                      <th scope="col">Pricing verification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.ranked.map((model) => (
                      <tr key={model.id}>
                        <th scope="row">{model.name}</th>
                        <td>{model.provider}</td>
                        <td>{formatUsd(model.estimatedMonthlyCostUsd)}</td>
                        <td>{formatUsd(model.costPerRequestUsd)}</td>
                        <td>
                          {model.potentialMonthlySavingsUsd === undefined
                            ? "—"
                            : formatUsd(model.potentialMonthlySavingsUsd)}
                        </td>
                        <td>
                          {model.potentialAnnualSavingsUsd === undefined
                            ? "—"
                            : formatUsd(model.potentialAnnualSavingsUsd)}
                        </td>
                        <td>
                          {model.savingsPercentage === undefined
                            ? "—"
                            : formatSavingsPercentage(model.savingsPercentage)}
                        </td>
                        <td>
                          <span className="pricing-status">
                            {verificationLabel(
                              model.pricingVerificationStatus,
                              model.pricingVerifiedAt,
                              model.apiModelIdStatus,
                            )}
                          </span>
                          <a
                            href={model.pricingSourceUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Source
                          </a>
                          <details>
                            <summary>Cost breakdown</summary>
                            <ul>
                              {model.lineItems.map((item, index) => (
                                <li key={`${item.category}-${index}`}>
                                  {item.category}:{" "}
                                  {item.tokens.toLocaleString()} tokens ×{" "}
                                  {item.requestCount.toLocaleString()} requests
                                  at {formatUsd(item.ratePerMillionTokens)} /
                                  million = {formatUsd(item.costUsd)}
                                  {item.committedCapacityPercentage > 0 &&
                                    ` · ${item.committedCapacityPercentage}% committed usage at ×${item.committedCapacityMultiplier} blended rate`}
                                </li>
                              ))}
                              {model.pricingSources.map((source) => (
                                <li key={source.pricingSourceUrl}>
                                  {source.name} source checked{" "}
                                  {source.pricingVerifiedAt.slice(0, 10)}
                                </li>
                              ))}
                            </ul>
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="excluded-title">
            <div className="results-heading">
              <h3 id="excluded-title">Not included in rankings</h3>
              <span>{comparison.excluded.length} excluded</span>
            </div>
            {comparison.excluded.length === 0 ? (
              <p className="empty-state">
                No models were excluded for these assumptions.
              </p>
            ) : (
              <div className="excluded-list">
                {comparison.excluded.map((model) => (
                  <article className="excluded-model" key={model.id}>
                    <div>
                      <h4>
                        {model.name} <span>· {model.provider}</span>
                      </h4>
                      <p>{model.exclusionReason}</p>
                      <p className="pricing-status">
                        {verificationLabel(
                          model.pricingVerificationStatus,
                          model.pricingVerifiedAt,
                          model.apiModelIdStatus,
                        )}
                      </p>
                      {model.issues.length > 0 && (
                        <ul className="issue-list">
                          {model.issues.map((issue, index) => (
                            <li
                              key={`${issue.code}-${issue.category}-${index}`}
                            >
                              {issue.category ? `${issue.category}: ` : ""}
                              {issue.message}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <a
                      href={model.pricingSourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Official source
                    </a>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
