export {
  buildChatMessages,
  type ChatPromptInput,
} from "./chat/prompt";
export { createDeterministicProvider, DeterministicAiProvider } from "./deterministic";
export {
  type AiEnvSource,
  type AiProviderOptions,
  type AiProviderStatus,
  createAiProvider,
  getAiProviderStatus,
} from "./factory";
export {
  createOpenAiProvider,
  type FetchLike,
  type OpenAiCompatibleConfig,
  OpenAiCompatibleProvider,
} from "./openai";
export {
  buildAuditWeekPrompt,
  buildCritiqueTasksPrompt,
  buildDiagnoseDayPrompt,
  buildPrompt,
  buildSystemPrompt,
  formatFactsBlock,
  PERSONA_NAMES,
  type PromptBundle,
} from "./prompts";
export {
  AI_LOCALES,
  AI_ROLES,
  AI_TASKS,
  type AiErrorCode,
  type AiLocale,
  AiLocaleSchema,
  type AiMessage,
  type AiProvider,
  AiProviderError,
  type AiRequest,
  type AiResult,
  type AiRole,
  type AiTask,
  type AiUsage,
  type PersonaFacts,
  type PersonaOutput,
  PersonaOutputSchema,
  parsePersonaOutput,
  type TaskFact,
} from "./provider";
export { type ChatHandlerDeps, createChatHandler } from "./routes/chat";
export type {
  AiRouteContext,
  AiRouteContextResolver,
  AiRouteRepos,
} from "./routes/context";
export { createDiagnoseHandler, type DiagnoseHandlerDeps } from "./routes/diagnose";
export {
  createReviewAuditHandler,
  type ReviewAuditHandlerDeps,
  renderAuditText,
} from "./routes/review-audit";
export {
  AI_CHAT_HISTORY_LIMIT,
  AI_CHAT_HOURLY_LIMIT,
  AI_CHAT_WINDOW_MS,
  AI_ROUTE_BODY_MAX_BYTES,
  type AiRouteError,
  AiRouteErrorSchema,
  CHAT_MESSAGE_MAX_LENGTH,
  type ChatRequest,
  ChatRequestSchema,
  type DiagnoseRequest,
  DiagnoseRequestSchema,
  type ReviewAuditRequest,
  ReviewAuditRequestSchema,
} from "./routes/schemas";
