"use client";

import { useState, type FormEvent } from "react";
import { allModels } from "@/data/model-registry";
import { workloadComparisonInputSchema } from "@/types/workload-comparison";
import {
  compareWorkloadAcrossModels,
  type WorkloadComparisonResult,
} from "@/lib/workload-comparison";

const qualityOrder = ["low", "standard", "high"] as const;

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

export default function ModelComparison() {
  const [requiredQualityTier, setRequiredQualityTier] =
    useState<(typeof qualityOrder)[number]>("standard");
  const [baselineModelId, setBaselineModelId] = useState("");
  const [comparison, setComparison] =
    useState<WorkloadComparisonResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const compatibleModels = allModels.filter(
    (model) =>
      qualityOrder.indexOf(model.qualityTier) >=
      qualityOrder.indexOf(requiredQualityTier),
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsedInput = workloadComparisonInputSchema.safeParse({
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
      cacheWriteTtlMinutes: readOptionalNumber(
        formData,
        "cacheWriteTtlMinutes",
      ),
      batchProcessingPreference: formData.get("batchProcessingPreference"),
      baselineModelId,
    });

    if (!parsedInput.success) {
      setComparison(null);
      setError(parsedInput.error.issues.map((issue) => issue.message).join(" "));
      return;
    }

    setComparison(compareWorkloadAcrossModels(parsedInput.data));
    setError(null);
  }

  function handleFormChange() {
    setComparison(null);
    setError(null);
  }

  function handleTierChange(value: (typeof qualityOrder)[number]) {
    setRequiredQualityTier(value);
    setBaselineModelId("");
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

      <form className="workload-form" onSubmit={handleSubmit} onChange={handleFormChange}>
        <div className="form-grid">
          <label>
            Monthly request volume
            <input
              name="monthlyRequestVolume"
              type="number"
              min="1"
              step="1"
              defaultValue="10000"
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
              defaultValue="1000"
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
              defaultValue="500"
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
              onChange={(event) => setBaselineModelId(event.target.value)}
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
              defaultValue="standard"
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
                defaultValue="0"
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
                defaultValue="0"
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
        <p className="field-help">
          Negative savings means higher spend than the baseline. Savings
          percentage is unavailable when the baseline cost is zero.
        </p>

        <button className="primary-button" type="submit">
          Compare models
          <span aria-hidden="true">-&gt;</span>
        </button>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>

      {comparison && (
        <div className="comparison-results" aria-live="polite">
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
