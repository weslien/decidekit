import { Interview } from './controller.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const STYLES = `
:host { display: block; color: #2e2e2e; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
* { box-sizing: border-box; }
button, input, textarea { font: inherit; }
button { cursor: pointer; }
button:disabled { cursor: not-allowed; opacity: .5; }
button:focus-visible, input:focus-visible, textarea:focus-visible, [tabindex]:focus-visible { outline: 3px solid #1677ff; outline-offset: 2px; }
.shell { max-width: 960px; margin: auto; }
.header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
h1, h2, h3, p { margin-top: 0; }
h1 { font-size: 24px; letter-spacing: -.03em; margin-bottom: 4px; }
h2 { font-size: 20px; }
.kicker { color: #0958d9; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
.badge { display: inline-flex; align-items: center; padding: 5px 8px; border-radius: 6px; font-size: 12px; font-weight: 700; }
.connected { color: #227804; background: #f0f9f1; border: 1px solid #b7dfb9; }
.rules { color: #a86116; background: #fffbe6; border: 1px solid #ffe58f; }
.error { color: #b42318; background: #fff1f0; border: 1px solid #ffccc7; padding: 11px; border-radius: 7px; margin: 10px 0; white-space: pre-wrap; }
.card { background: #fff; border: 1px solid #d9dee7; border-radius: 10px; padding: 20px; box-shadow: 0 5px 20px rgba(17,24,39,.05); }
.muted { color: #4b5563; font-size: 13px; line-height: 1.55; }
.label { display: block; color: #2e2e2e; font-size: 12px; font-weight: 700; margin: 12px 0 5px; }
input, textarea { width: 100%; padding: 9px; color: #111827; background: #fff; border: 1px solid #b8c4d4; border-radius: 6px; }
textarea { min-height: 84px; resize: vertical; }
.button { padding: 8px 12px; color: #2e2e2e; background: #fff; border: 1px solid #b8c4d4; border-radius: 6px; font-weight: 650; }
.primary { color: #fff; background: #1677ff; border-color: #1677ff; }
.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.progress { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px; color: #4b5563; font-size: 12px; margin-bottom: 16px; }
.track { height: 6px; background: #e6ebf2; border-radius: 6px; overflow: hidden; }
.fill { height: 100%; background: #1677ff; }
.suggestion { margin: 14px 0; padding: 13px; background: #f0f7ff; border: 1px solid #b2ddff; border-radius: 8px; }
.suggestion-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.probabilities { display: grid; gap: 6px; margin-top: 10px; }
.probability { display: grid; grid-template-columns: minmax(100px,1fr) minmax(80px,2fr) 52px; align-items: center; gap: 8px; font-size: 12px; }
.bar { height: 6px; background: #d6e4ff; border-radius: 4px; overflow: hidden; }
.bar > i { display: block; height: 100%; background: #1677ff; }
.options { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 9px; margin-top: 14px; }
.option { position: relative; display: flex; align-items: flex-start; gap: 8px; padding: 12px; background: #fff; border: 1px solid #d9dee7; border-radius: 8px; cursor: pointer; }
.option.selected { background: #f0f7ff; border-color: #1677ff; box-shadow: 0 0 0 2px #e6f4ff; }
.option.suggested:not(.selected) { border-color: #91caff; }
.option input { width: auto; margin-top: 3px; accent-color: #1677ff; }
.option strong, .option small { display: block; }
.option strong { font-size: 13px; }
.option small { margin-top: 4px; color: #4b5563; font-size: 11px; line-height: 1.45; }
.option-badge { position: absolute; top: 6px; right: 6px; color: #0958d9; font-size: 10px; font-weight: 800; text-transform: uppercase; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11px; background: #fff; }
th, td { padding: 6px; border-bottom: 1px solid #e1e7ef; text-align: left; vertical-align: top; }
th { color: #2e2e2e; background: #eaf0f7; }
.table-wrap { max-width: 100%; max-height: 180px; overflow: auto; border: 1px solid #e1e7ef; border-radius: 6px; }
.example { margin-top: 9px; padding-top: 8px; border-top: 1px solid #e1e7ef; }
.review-list { display: grid; gap: 7px; }
.review-row { display: flex; justify-content: space-between; gap: 10px; padding: 8px; background: #f7f8fa; border-radius: 6px; font-size: 12px; }
pre { max-height: 240px; overflow: auto; padding: 11px; color: #d6e4ff; background: #111827; border-radius: 7px; font-size: 11px; white-space: pre-wrap; overflow-wrap: anywhere; }
.footer { padding: 12px 4px; color: #6b7280; font-size: 11px; text-align: center; }
.config { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; margin-top: 12px; }
.check { display: flex; align-items: center; gap: 7px; font-size: 12px; }
.check input { width: auto; }
@media (max-width: 640px) { .options, .config { grid-template-columns: 1fr; } .header { flex-direction: column; } .card { padding: 14px; } .actions .button { flex: 1; } }
`;

function exampleTable(example) {
  if (!example?.columns || !example?.rows) return '';
  return `<div class="example"><div class="table-wrap" tabindex="0" role="region" aria-label="Short example data"><table><thead><tr>${example.columns.map((column) => `<th>${esc(column)}</th>`).join('')}</tr></thead><tbody>${example.rows.slice(0, 3).map((row) => `<tr>${row.map((value) => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
}

export class DecidekitInterview extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.current = null;
    this.selectedOption = null;
    this.busy = false;
    this.error = null;
    this.capabilities = null;
    this.intent = 'Show pending spend by stage';
    this.allowRules = true;
    this.endpoint = '';
    this.modelName = 'Cloudflare/clef-flash';
    this.token = null;
  }

  connectedCallback() {
    this.render();
    this.shadowRoot.addEventListener('click', (event) => this.onClick(event));
    this.shadowRoot.addEventListener('change', (event) => this.onChange(event));
  }

  configure({ nativeModule, steps, autoStart = false }) {
    this.nativeModule = nativeModule;
    this.steps = steps;
    if (autoStart) this.start();
    else this.render();
  }

  sourceBadge() {
    const source = this.current?.question?.suggestion?.source || this.capabilities?.source;
    const model = this.current?.question?.suggestion?.model || this.capabilities?.model;
    if (source === 'systemone') return `<span class="badge connected">SystemOne · ${esc(model || 'connected')}</span>`;
    if (source === 'rules') return '<span class="badge rules">Rules preview · not Clef</span>';
    if (!source) return '<span class="badge rules">Checking decision model…</span>';
    return '<span class="badge rules">Decision model unavailable</span>';
  }

  async start() {
    if (!this.nativeModule || !this.steps) {
      this.error = 'Call configure() with the initialized WASM module and steps first.';
      this.render();
      return;
    }
    const intentInput = this.shadowRoot.querySelector('#intent');
    if (intentInput) this.intent = intentInput.value;
    this.endpoint = this.shadowRoot.querySelector('#endpoint')?.value.trim() || '';
    this.modelName = this.shadowRoot.querySelector('#model')?.value.trim() || 'Cloudflare/clef-flash';
    this.token = this.shadowRoot.querySelector('#token')?.value || null;
    this.allowRules = this.shadowRoot.querySelector('#allow-rules')?.checked ?? this.allowRules;
    this.busy = true;
    this.error = null;
    this.render();
    try {
      const native = new this.nativeModule.WasmInterview(this.steps);
      const client = this.endpoint ? new this.nativeModule.WasmSystemOneClient(this.endpoint, this.modelName, this.token, {}, 20000) : null;
      this.interview = new Interview(this.steps, { client, allowRules: this.allowRules, native });
      if (client) {
        this.capabilities = await client.capabilities();
        this.capabilities.source = this.capabilities.available ? 'systemone' : 'unavailable';
      } else {
        this.capabilities = { source: 'rules', model: 'deterministic-rules' };
      }
      this.current = await this.interview.create(this.intent, { source: 'web-component' });
    } catch (error) {
      this.error = error.message || String(error);
    }
    this.busy = false;
    this.render();
  }

  async continueInterview() {
    if (!this.selectedOption || !this.current?.session) return;
    this.busy = true;
    this.error = null;
    this.render();
    try {
      this.current = await this.interview.answer(this.current.session.id, this.selectedOption);
      this.selectedOption = null;
    } catch (error) {
      this.error = error.message || String(error);
    }
    this.busy = false;
    this.render();
  }

  async back() {
    const session = this.current?.session;
    if (!session) return;
    const targetIndex = Math.max(0, session.step_index - 1);
    const target = this.steps[targetIndex];
    if (!target) return;
    this.busy = true;
    this.error = null;
    this.render();
    try {
      this.current = await this.interview.back(session.id, target.id);
      this.selectedOption = null;
    } catch (error) {
      this.error = error.message || String(error);
    }
    this.busy = false;
    this.render();
  }

  async complete() {
    if (!this.current?.session) return;
    this.busy = true;
    this.error = null;
    this.render();
    try {
      this.current = await this.interview.complete(this.current.session.id, { executed: false });
    } catch (error) {
      this.error = error.message || String(error);
    }
    this.busy = false;
    this.render();
  }

  onClick(event) {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'start' || action === 'retry') this.start();
    else if (action === 'use-suggestion') {
      this.selectedOption = this.current.question.suggestion.option_id;
      this.render();
    } else if (action === 'continue') this.continueInterview();
    else if (action === 'back') this.back();
    else if (action === 'complete') this.complete();
    else if (action === 'restart') {
      this.current = null;
      this.selectedOption = null;
      this.error = null;
      this.interview = null;
      this.render();
    }
  }

  onChange(event) {
    if (event.target.matches('[data-option]')) {
      this.selectedOption = event.target.value;
      this.render();
    }
  }

  suggestionTemplate(question) {
    const suggestion = question.suggestion;
    const selected = question.options.find((option) => option.id === suggestion.option_id);
    return `<section class="suggestion"><div class="suggestion-head"><div><p class="kicker">${suggestion.source === 'systemone' ? 'SYSTEMONE SUGGESTION' : 'DETERMINISTIC RULES · NOT CLEF'}</p><h3>${esc(selected?.label || suggestion.option_id)}</h3></div><button type="button" class="button" data-action="use-suggestion" ${this.busy ? 'disabled' : ''}>Use suggestion</button></div>${suggestion.reason ? `<p class="muted">${esc(suggestion.reason)}</p>` : ''}<div class="probabilities">${question.options.map((option) => {
      const value = Number(suggestion.probabilities?.[option.id] || 0);
      return `<div class="probability"><span>${esc(option.label)}</span><div class="bar"><i style="width:${(value * 100).toFixed(1)}%"></i></div><strong>${(value * 100).toFixed(1)}%</strong></div>`;
    }).join('')}</div><small class="muted">${esc(suggestion.model || '')}${suggestion.request_id ? ` · ${esc(String(suggestion.request_id).slice(0, 18))}` : ''}</small></section>`;
  }

  questionTemplate(question) {
    return `<div class="progress"><span>Step ${question.progress} of ${question.total}</span><div class="track" role="progressbar" aria-valuemin="0" aria-valuemax="${question.total}" aria-valuenow="${question.progress}"><div class="fill" style="width:${question.progress / question.total * 100}%"></div></div><small>${esc(this.current.session.id.slice(0, 8))}</small></div><p class="kicker">${esc(question.step)}</p><h2>${esc(question.title)}</h2><p class="muted">${esc(question.instructions)}</p>${this.suggestionTemplate(question)}<div class="options" role="radiogroup" aria-label="Valid options">${question.options.map((option) => `<label class="option ${this.selectedOption === option.id ? 'selected' : ''} ${question.suggestion.option_id === option.id ? 'suggested' : ''}"><input type="radio" name="decidekit-option" value="${esc(option.id)}" data-option ${this.selectedOption === option.id ? 'checked' : ''} ${this.busy ? 'disabled' : ''}><span><strong>${esc(option.label)}</strong><small>${esc(option.description || '')}</small>${exampleTable(option.metadata?.example)}</span>${question.suggestion.option_id === option.id ? '<span class="option-badge">Suggested</span>' : ''}</label>`).join('')}</div><div class="actions"><button type="button" class="button" data-action="back" ${question.progress <= 1 || this.busy ? 'disabled' : ''}>Back</button><button type="button" class="button primary" data-action="continue" ${!this.selectedOption || this.busy ? 'disabled' : ''}>Confirm & continue</button></div>`;
  }

  reviewTemplate() {
    const session = this.current.session;
    return `<p class="kicker">REVIEW</p><h2>Confirm the interview</h2><div class="review-list">${Object.entries(session.answers).map(([step, answer]) => `<div class="review-row"><strong>${esc(step)}</strong><span>${esc(answer)}</span></div>`).join('')}</div><p class="muted">No pipeline or external action has run. Completion is explicit and idempotent.</p><div class="actions"><button type="button" class="button" data-action="back" ${this.busy ? 'disabled' : ''}>Back</button><button type="button" class="button primary" data-action="complete" ${this.busy ? 'disabled' : ''}>Complete interview</button></div>`;
  }

  resultTemplate() {
    return `<p class="kicker">COMPLETE</p><h2>Interview completed</h2><p class="muted">Session ${esc(this.current.session.id)}</p><pre>${esc(JSON.stringify(this.current.result ?? this.current.session.answers, null, 2))}</pre><div class="actions"><button type="button" class="button primary" data-action="restart">Start another</button></div>`;
  }

  introTemplate() {
    return `<p class="kicker">HUMAN-CONFIRMED INTERVIEW</p><h2>One decision at a time.</h2><p class="muted">Suggestions rank only valid options. You confirm every answer; the Rust core owns state and validation.</p><label class="label" for="intent">Intent</label><textarea id="intent">${esc(this.intent)}</textarea><div class="config"><div><label class="label" for="endpoint">SystemOne endpoint · optional</label><input id="endpoint" value="${esc(this.endpoint)}" placeholder="https://gateway.example/v1/systemone"></div><div><label class="label" for="model">Model</label><input id="model" value="${esc(this.modelName)}"></div><div><label class="label" for="token">Token · optional</label><input id="token" type="password" value="${esc(this.token ?? '')}" autocomplete="off"></div><label class="check"><input id="allow-rules" type="checkbox" ${this.allowRules ? 'checked' : ''}>Allow labeled offline rules</label></div><p class="muted">Connected mode sends intent, answers, options, and approved metadata to the endpoint and requires CORS. Offline rules run locally and are not Clef.</p><div class="actions"><button type="button" class="button primary" data-action="start" ${this.busy ? 'disabled' : ''}>Start interview</button></div>`;
  }

  render() {
    let body;
    if (this.current?.session?.status === 'completed') body = this.resultTemplate();
    else if (this.current?.review || (this.current?.session && !this.current?.question)) body = this.reviewTemplate();
    else if (this.current?.question) body = this.questionTemplate(this.current.question);
    else body = this.introTemplate();
    this.shadowRoot.innerHTML = `<style>${STYLES}</style><div class="shell"><header class="header"><div><p class="kicker">DECIDEKIT</p><h1>Decision interviews, confirmed by people.</h1></div>${this.sourceBadge()}</header>${this.error ? `<div class="error" role="alert">${esc(this.error)} <button type="button" class="button" data-action="retry">Retry</button></div>` : ''}${this.busy ? '<p class="muted" role="status">Contacting the decision service…</p>' : ''}<main class="card">${body}</main><footer class="footer">Suggestions are not executions · every answer is journaled · completion is explicit</footer></div>`;
  }
}

if (!customElements.get('decidekit-interview')) {
  customElements.define('decidekit-interview', DecidekitInterview);
}
