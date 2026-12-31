const parse = (value) => typeof value === 'string' ? JSON.parse(value) : value;

export class Interview {
  constructor(steps, { client = null, allowRules = false, native }) {
    if (!Array.isArray(steps) || steps.length === 0) throw new Error('At least one step is required');
    if (!native) throw new Error('A WasmInterview instance is required');
    this.steps = steps;
    this.client = client;
    this.allowRules = allowRules;
    this.native = native;
    this.current = null;
    this.intent = '';
  }

  async #prepare(step, session, options = step.options, metadata = undefined) {
    if (!step) return;
    if (this.client) {
      const state = {
        intent: session?.intent ?? this.intent ?? '',
        step: step.id,
        answers: session?.answers ?? {},
        metadata: metadata ?? session?.metadata ?? {},
        options,
      };
      const question = { ...step.question };
      if (question.type === 'choice' && (!question.criteria || Object.keys(question.criteria).length === 0)) {
        question.criteria = Object.fromEntries(options.map((option) => [option.id, option.description || option.label]));
      }
      if (question.type === 'score' && (!question.options || question.options.length === 0)) {
        question.options = options.map((option) => option.id);
      }
      const response = await this.client.decide(state, { [step.id]: question });
      const answer = response.answers?.[step.id];
      if (!answer?.suggestion) throw new Error(`HTTP 502: response did not answer ${step.id}`);
      this.native.setSuggestion(answer.suggestion);
      return;
    }
    if (!this.allowRules) throw new Error('HTTP 503: no decision client configured and rules are disabled');
    const option = options[0];
    if (!option) throw new Error('HTTP 422: no valid options for current step');
    this.native.setSuggestion({
      source: 'rules',
      model: 'deterministic-rules',
      option_id: option.id,
      probabilities: {},
      confidence: null,
      request_id: null,
      reason: 'Selected the first valid option using deterministic rules; not Clef.',
    });
  }

  async create(intent = '', metadata = {}) {
    this.intent = intent;
    await this.#prepare(this.steps[0], null, this.steps[0].options, metadata);
    this.current = parse(this.native.create(intent, metadata));
    return this.current;
  }

  async ask(sessionId) {
    const session = this.current?.session;
    if (!session) throw new Error('HTTP 404: interview session not found');
    await this.#prepare(this.steps[session.step_index], session);
    this.current = parse(this.native.ask(sessionId));
    return this.current;
  }

  async askWithOptions(sessionId, options) {
    const session = this.current?.session;
    if (!session) throw new Error('HTTP 404: interview session not found');
    const step = this.steps[session.step_index];
    await this.#prepare(step, session, options);
    this.current = parse(this.native.askWithOptions(sessionId, options));
    return this.current;
  }

  async answer(sessionId, optionId, options = undefined) {
    const session = this.current?.session;
    if (!session) throw new Error('HTTP 404: interview session not found');
    const currentStep = this.steps[session.step_index];
    const nextStep = this.steps[session.step_index + 1];
    if (nextStep) {
      const nextSession = {
        ...session,
        step_index: session.step_index + 1,
        answers: { ...session.answers, [currentStep.id]: optionId },
      };
      await this.#prepare(nextStep, nextSession);
    }
    this.current = parse(this.native.answer(sessionId, optionId, options));
    return this.current;
  }

  async back(sessionId, targetStepId, options = undefined) {
    const session = this.current?.session;
    if (!session) throw new Error('HTTP 404: interview session not found');
    const targetIndex = this.steps.findIndex((step) => step.id === targetStepId);
    if (targetIndex < 0) throw new Error('HTTP 400: unknown back target');
    const step = this.steps[targetIndex];
    const answers = Object.fromEntries(Object.entries(session.answers).filter(([id]) => {
      const index = this.steps.findIndex((candidate) => candidate.id === id);
      return index < targetIndex;
    }));
    await this.#prepare(step, { ...session, step_index: targetIndex, answers, status: 'active' }, options ?? step.options);
    this.current = parse(this.native.back(sessionId, targetStepId, options));
    return this.current;
  }

  async complete(sessionId, result = null) {
    this.current = parse(this.native.complete(sessionId, result));
    return this.current;
  }
}
