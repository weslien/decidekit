const native = require('./decidekit_node.node');

const parse = (value) => typeof value === 'string' ? JSON.parse(value) : value;

class SystemOneClient {
  constructor({ endpoint, model, token = null, headers = {}, timeoutMs = 20000 }) {
    if (!endpoint || !model) throw new Error('endpoint and model are required');
    this.native = new native.SystemOneClient(endpoint, model, token, headers, timeoutMs);
  }

  capabilities() {
    return this.native.capabilities();
  }

  decide(state, questions) {
    return this.native.decide(state, questions);
  }
}

class Interview {
  constructor(steps, { client = null, allowRules = false } = {}) {
    if (!Array.isArray(steps) || steps.length === 0) throw new Error('At least one step is required');
    this.steps = steps;
    this.client = client;
    this.allowRules = allowRules;
    this.native = new native.NodeInterview(JSON.stringify(steps));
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
      this.native.setSuggestion(JSON.stringify(answer.suggestion));
      return;
    }
    if (!this.allowRules) throw new Error('HTTP 503: no decision client configured and rules are disabled');
    const option = options[0];
    if (!option) throw new Error('HTTP 422: no valid options for current step');
    this.native.setSuggestion(JSON.stringify({
      source: 'rules',
      model: 'deterministic-rules',
      option_id: option.id,
      probabilities: {},
      confidence: null,
      request_id: null,
      reason: 'Selected the first valid option using deterministic rules; not Clef.',
    }));
  }

  async create(intent = '', metadata = {}) {
    this.intent = intent;
    await this.#prepare(this.steps[0], null, this.steps[0].options, metadata);
    this.current = parse(this.native.create(intent, JSON.stringify(metadata)));
    return this.current;
  }

  async ask(sessionId) {
    const session = this.current?.session;
    if (!session) throw new Error('HTTP 404: interview session not found');
    const step = this.steps[session.step_index];
    await this.#prepare(step, session);
    this.current = parse(this.native.ask(sessionId));
    return this.current;
  }

  async askWithOptions(sessionId, options) {
    const session = this.current?.session;
    if (!session) throw new Error('HTTP 404: interview session not found');
    const step = this.steps[session.step_index];
    await this.#prepare(step, session, options);
    this.current = parse(this.native.askWithOptions(sessionId, JSON.stringify(options)));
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
    this.current = parse(this.native.answer(sessionId, optionId, options === undefined ? undefined : JSON.stringify(options)));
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
    this.current = parse(this.native.back(sessionId, targetStepId, options === undefined ? undefined : JSON.stringify(options)));
    return this.current;
  }

  async complete(sessionId, result = null) {
    this.current = parse(this.native.complete(sessionId, result === null ? undefined : JSON.stringify(result)));
    return this.current;
  }
}

module.exports = {
  Interview,
  SystemOneClient,
  NodeInterview: native.NodeInterview,
  NativeSystemOneClient: native.SystemOneClient,
};
