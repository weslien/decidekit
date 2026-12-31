export interface OptionItem { id: string; label: string; description?: string; metadata?: unknown }
export interface Step { id: string; title?: string; question: Record<string, unknown>; options: OptionItem[] }
export interface Suggestion { source: string; model: string; option_id: string; probabilities: Record<string, number>; confidence?: number | null; request_id?: string | null; reason?: string | null }
export interface Session { id: string; intent: string; metadata: unknown; step_index: number; answers: Record<string, string>; events: unknown[]; status: string; result?: unknown }
export interface InterviewResponse { session: Session; question?: { step: string; options: OptionItem[]; suggestion: Suggestion }; review: boolean }
export declare class SystemOneClient {
  constructor(options: { endpoint: string; model: string; token?: string | null; headers?: Record<string, string>; timeoutMs?: number });
  capabilities(): Promise<Record<string, unknown>>;
  decide(state: unknown, questions: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export declare class Interview {
  constructor(steps: Step[], options?: { client?: SystemOneClient | null; allowRules?: boolean });
  create(intent?: string, metadata?: unknown): Promise<InterviewResponse>;
  ask(sessionId: string): Promise<InterviewResponse>;
  askWithOptions(sessionId: string, options: OptionItem[]): Promise<InterviewResponse>;
  answer(sessionId: string, optionId: string, options?: OptionItem[]): Promise<InterviewResponse>;
  back(sessionId: string, targetStepId: string, options?: OptionItem[]): Promise<InterviewResponse>;
  complete(sessionId: string, result?: unknown): Promise<Record<string, unknown>>;
}
export declare class NodeInterview {
  constructor(stepsJson: string);
  setSuggestion(suggestionJson: string): void;
  create(intent: string, metadataJson?: string): string;
  ask(sessionId: string): string;
  askWithOptions(sessionId: string, optionsJson: string): string;
  answer(sessionId: string, optionId: string, optionsJson?: string): string;
  back(sessionId: string, targetStepId: string, optionsJson?: string): string;
  complete(sessionId: string, resultJson?: string): string;
}
export declare class NativeSystemOneClient {
  constructor(endpoint: string, model: string, token?: string | null, headers?: Record<string, string>, timeoutMs?: number);
  capabilities(): Promise<Record<string, unknown>>;
  decide(state: unknown, questions: unknown): Promise<Record<string, unknown>>;
}
