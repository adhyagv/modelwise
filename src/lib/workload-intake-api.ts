import { workloadIntakeRequestSchema } from "@/types/workload-intake";
import { readJsonBody } from "./request-guards";
import {
  parseWorkloadDescription,
  WorkloadIntakeError,
  type WorkloadTextGenerator,
} from "./workload-intake";

export interface WorkloadIntakeApiDependencies {
  apiKey: string | undefined;
  generateText: WorkloadTextGenerator;
  createId?: () => string;
  logProviderError?: (diagnostic: GeminiProviderDiagnostic) => void;
}

export interface GeminiProviderDiagnostic {
  name: string;
  status?: number;
  code?: string;
  message: string;
}

function errorResponse(
  error: string,
  code: string,
  status: number,
): Response {
  return Response.json({ error, code }, { status });
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}

function providerErrorFromMessage(
  message: unknown,
): Record<string, unknown> | undefined {
  if (typeof message !== "string") {
    return undefined;
  }

  try {
    return asRecord(asRecord(JSON.parse(message))?.error);
  } catch {
    return undefined;
  }
}

function safeProviderDiagnostic(
  error: unknown,
  description: string,
): GeminiProviderDiagnostic {
  const errorRecord = asRecord(error);
  const providerMessageFromBody =
    asRecord(errorRecord?.error) ??
    providerErrorFromMessage(errorRecord?.message);
  const providerError = providerMessageFromBody;
  const causeRecord = asRecord(errorRecord?.cause);
  const providerMessage =
    typeof providerError?.message === "string"
      ? providerError.message
      : error instanceof Error
        ? error.message
        : undefined;
  let message = providerMessage ?? "No provider error message was available.";

  if (description.length > 0) {
    message = message.replaceAll(description, "[request text redacted]");
  }
  message = message
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[API key redacted]")
    .replace(
      /\b(x-goog-api-key|api[_ -]?key|authorization)\b\s*[:=]\s*[^,\s;]+/gi,
      "$1=[redacted]",
    )
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .slice(0, 500);

  const status =
    typeof errorRecord?.status === "number"
      ? errorRecord.status
      : typeof errorRecord?.statusCode === "number"
        ? errorRecord.statusCode
        : typeof providerError?.code === "number"
          ? providerError.code
          : undefined;
  const code =
    typeof providerError?.status === "string"
      ? providerError.status
      : typeof errorRecord?.code === "string"
        ? errorRecord.code
        : typeof causeRecord?.code === "string"
          ? causeRecord.code
          : undefined;

  return {
    name: error instanceof Error ? error.name : "UnknownError",
    ...(status === undefined ? {} : { status }),
    ...(code === undefined ? {} : { code }),
    message,
  };
}

function logProviderFailure(
  error: unknown,
  description: string,
  logProviderError: WorkloadIntakeApiDependencies["logProviderError"],
): void {
  const diagnostic = safeProviderDiagnostic(error, description);
  if (logProviderError) {
    logProviderError(diagnostic);
    return;
  }

  console.error(
    "[workload-intake] Gemini provider error",
    JSON.stringify(diagnostic),
  );
}

export async function handleWorkloadIntakeRequest(
  request: Request,
  dependencies: WorkloadIntakeApiDependencies,
): Promise<Response> {
  const body = await readJsonBody(request, 16 * 1024);
  if (!body.success) {
    return body.reason === "too-large"
      ? errorResponse("Request body is too large.", "invalid-request", 413)
      : errorResponse("Request body must be valid JSON.", "invalid-request", 400);
  }

  const parsedRequest = workloadIntakeRequestSchema.safeParse(body.data);
  if (!parsedRequest.success) {
    return errorResponse(
      "Enter a workload description of 1 to 4,000 characters.",
      "invalid-request",
      400,
    );
  }

  if (!dependencies.apiKey?.trim()) {
    return errorResponse(
      "Plain-English intake is unavailable because GEMINI_API_KEY is not configured. Use the manual workload form instead.",
      "missing-api-key",
      503,
    );
  }

  try {
    const result = await parseWorkloadDescription(
      parsedRequest.data.description,
      dependencies.generateText,
      dependencies.createId,
    );
    return Response.json(result);
  } catch (error) {
    if (error instanceof WorkloadIntakeError) {
      switch (error.code) {
        case "timeout":
          return errorResponse(
            "Gemini took too long to respond. Retry or enter the workload manually.",
            error.code,
            504,
          );
        case "invalid-json":
          return errorResponse(
            "Gemini returned unreadable JSON. Retry or enter the workload manually.",
            error.code,
            502,
          );
        case "invalid-schema":
          return errorResponse(
            "Gemini's response did not match the workload schema. Retry or enter the workload manually.",
            error.code,
            502,
          );
        case "invalid-input":
          return errorResponse(
            "Enter a workload description of 1 to 4,000 characters.",
            error.code,
            400,
          );
        case "provider":
          logProviderFailure(
            error.cause ?? error,
            parsedRequest.data.description,
            dependencies.logProviderError,
          );
          return errorResponse(
            "Gemini is unavailable. Retry or enter the workload manually.",
            error.code,
            502,
          );
        case "provider-unavailable":
          logProviderFailure(
            error.cause ?? error,
            parsedRequest.data.description,
            dependencies.logProviderError,
          );
          return errorResponse(
            "Google Gemini is temporarily unavailable. Retry shortly or enter the workload manually.",
            error.code,
            503,
          );
      }
    }

    logProviderFailure(
      error,
      parsedRequest.data.description,
      dependencies.logProviderError,
    );
    return errorResponse(
      "Workload intake failed. Retry or enter the workload manually.",
      "provider",
      502,
    );
  }
}
