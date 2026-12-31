import {
  STEPS, DEFAULT_INTENT, EXAMPLE_INTENTS, createSession, currentStep, getOptions, buildContext,
  answerSession, backSession, nativeSteps, buildNodes, compileSQL,
} from './flow.js';
import { TinyDecisionModel } from './model.js';
import { createRaster } from './gpu.js';
import { AsciiOverlay } from './ascii.js';
import { runPipeline } from './duckdb.js';
import initWasm, { WasmInterview, WasmSystemOneClient } from './pkg/decidekit_wasm.js';

const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const state = {
  session: createSession(), options: [], suggestion: null, selected: null, native: null,
  model: new TinyDecisionModel(), raster: null, ascii: null, remote: null, mode: 'local',
  busy: false, running: false, error: null, result: null, started: false, artStep: -1,
  motion: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  sound: false, audio: null, lastContext: null, lastScores: null, remoteConfig: { endpoint: '', model: 'Cloudflare/clef-flash', token: '' },
};

function step() { return currentStep(state.session); }
function isReview() { return state.session.status === 'review' || state.session.status === 'completed' || step().id === 'review' || state.session.step_index >= STEPS.length - 1; }

function updateArt() {
  const index = state.session.step_index;
  if (state.artStep === index) return;
  state.artStep = index;
  const current = step();
  state.raster?.engine.setMode(index);
  state.ascii?.setMode({ mode: index, art: current.art, title: current.title, kicker: current.kicker });
}

function exampleTable(example) {
  if (!example) return '';
  return `<div class="example-table-wrap" tabindex="0" role="region" aria-label="Short example data"><table class="example-table"><thead><tr>${example.columns.map((column) => `<th>${esc(column)}</th>`).join('')}</tr></thead><tbody>${example.rows.slice(0, 3).map((row) => `<tr>${row.map((value) => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function nativeQuestion(current, options) {
  const native = nativeSteps().find((item) => item.id === current.id);
  return {
    ...native.question,
    criteria: Object.fromEntries(options.map((option) => [option.id, option.description])),
    options: options.map((option) => option.id),
  };
}

async function prepareSuggestion() {
  if (isReview()) { state.suggestion = null; return null; }
  const current = step();
  const context = buildContext(state.session, state.options);
  state.lastContext = context;
  let suggestion;
  if (state.remote) {
    const response = await state.remote.decide(context, { [current.id]: nativeQuestion(current, state.options) });
    const answer = response.answers?.[current.id];
    if (!answer?.suggestion) throw new Error(`SystemOne did not answer ${current.id}`);
    suggestion = answer.suggestion;
    state.mode = 'remote';
  } else {
    const scored = await state.model.score(context, state.options);
    state.lastScores = scored;
    suggestion = scored.suggestion;
    state.mode = 'local';
  }
  state.native.setSuggestion(suggestion);
  state.suggestion = suggestion;
  return suggestion;
}

async function applyResponse(response) {
  const previousHistory = state.session.history || [];
  state.session = response.session;
  state.session.history = STEPS.slice(0, state.session.step_index).map((item) => {
    const optionId = state.session.answers[item.id];
    const previous = previousHistory.find((entry) => entry.step === item.id && entry.option_id === optionId);
    return { step: item.id, option_id: optionId, label: previous?.label || optionId };
  });
  if (response.result !== undefined) state.result = response.result;
  state.options = isReview() ? [] : getOptions(step().id, state.session);
  state.selected = null;
  state.suggestion = null;
  state.error = null;
  updateArt();
  if (!isReview()) await prepareSuggestion();
  render();
}

async function begin() {
  if (state.busy) return;
  state.busy = true;
  state.error = null;
  const intent = $('#intent').value.trim() || DEFAULT_INTENT;
  const endpoint = $('#endpoint').value.trim();
  const model = $('#model').value.trim() || 'Cloudflare/clef-flash';
  const token = $('#token').value || null;
  state.remoteConfig = { endpoint, model, token };
  try {
    state.remote = endpoint ? new WasmSystemOneClient(endpoint, model, token, {}, 20000) : null;
    state.mode = endpoint ? 'remote' : 'local';
    state.session = createSession(intent);
    state.native = new WasmInterview(nativeSteps());
    state.options = getOptions(step().id, state.session);
    state.started = true;
    await prepareSuggestion();
    const response = state.native.create(intent, { source: 'retro-static' });
    await applyResponse(response);
    beep(440, 0.08);
  } catch (error) {
    state.error = error.message || String(error);
    state.started = false;
    render();
  } finally {
    state.busy = false;
    render();
  }
}

async function confirm() {
  if (state.busy || isReview()) return;
  const optionId = state.selected || state.suggestion?.option_id;
  const option = state.options.find((item) => item.id === optionId);
  if (!option) {
    state.error = 'Select a valid option or use the model suggestion.';
    render();
    return;
  }
  state.busy = true;
  state.error = null;
  render();
  const previousSession = state.session;
  const previousOptions = state.options;
  try {
    const nextSession = answerSession(previousSession, option);
    state.session = nextSession;
    if (nextSession.step_index < STEPS.length - 1) {
      state.options = getOptions(step().id, nextSession);
      await prepareSuggestion();
    } else {
      state.options = [];
    }
    const response = state.native.answer(previousSession.id, option.id, previousOptions);
    await applyResponse(response);
    beep(660, 0.06);
  } catch (error) {
    state.session = previousSession;
    state.options = previousOptions;
    state.error = error.message || String(error);
    beep(110, 0.15);
  } finally {
    state.busy = false;
    render();
  }
}

async function backTo(targetIndex) {
  if (state.busy || targetIndex < 0 || targetIndex >= state.session.step_index) return;
  state.busy = true;
  state.error = null;
  render();
  const previousSession = state.session;
  try {
    const targetSession = backSession(previousSession, targetIndex);
    state.session = targetSession;
    state.options = getOptions(step().id, targetSession);
    await prepareSuggestion();
    const response = state.native.back(previousSession.id, step().id, state.options);
    await applyResponse(response);
    beep(330, 0.06);
  } catch (error) {
    state.session = previousSession;
    state.error = error.message || String(error);
  } finally {
    state.busy = false;
    render();
  }
}

async function complete() {
  if (state.busy || state.session.status !== 'review') return;
  state.busy = true;
  state.running = true;
  state.error = null;
  render();
  const materialize = state.session.answers.execution === 'async';
  let completion = null;
  let failure = null;
  try {
    completion = state.native.complete(state.session.id, { executed: materialize });
    const computed = await runPipeline(completion.session, materialize);
    completion.result = computed;
    completion.session.result = computed;
    beep(880, 0.12);
  } catch (error) {
    failure = error;
    state.result = null;
    if (completion) completion.result = null;
    beep(110, 0.15);
  } finally {
    if (completion) {
      await applyResponse(completion);
      if (failure) state.error = failure.message || String(failure);
    } else if (failure) {
      state.error = failure.message || String(failure);
    }
    state.busy = false;
    state.running = false;
    render();
  }
}

function restart() {
  state.session = createSession($('#intent').value.trim() || DEFAULT_INTENT);
  state.native = new WasmInterview(nativeSteps());
  state.options = getOptions(step().id, state.session);
  state.suggestion = null;
  state.selected = null;
  state.result = null;
  state.error = null;
  state.started = false;
  state.artStep = -1;
  render();
}

function beep(frequency, duration) {
  if (!state.sound) return;
  try {
    state.audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = state.audio.createOscillator();
    const gain = state.audio.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.035, state.audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, state.audio.currentTime + duration);
    oscillator.connect(gain).connect(state.audio.destination);
    oscillator.start();
    oscillator.stop(state.audio.currentTime + duration);
  } catch {}
}

function renderContext() {
  const context = buildContext(state.session, state.options);
  $('#context').textContent = JSON.stringify(context, null, 2);
  $('#history').innerHTML = state.session.history.length
    ? state.session.history.map((item) => `<span class="history-chip">${esc(item.step)} → ${esc(item.option_id)}</span>`).join('')
    : '<span class="history-empty">NO PRIOR ANSWERS // CONTEXT STARTS EMPTY</span>';
  const engine = state.remote ? `SYSTEMONE // ${esc(state.remoteConfig.model)}` : `${esc(state.model.engine.toUpperCase())} // ${esc(state.model.model)}`;
  $('#model-card').innerHTML = `<strong>${engine}</strong><span>8 TANH UNITS // 16 CONTEXT FEATURES // SOFTMAX</span><p>${esc(state.model.reason || 'Full ordered history is included in every scoring request.')}</p>`;
}

function renderOptions() {
  const container = $('#options');
  if (isReview()) {
    container.innerHTML = '';
    return;
  }
  const suggested = state.suggestion?.option_id;
  const probabilities = state.suggestion?.probabilities || {};
  container.innerHTML = state.options.map((option) => {
    const probability = Number(probabilities[option.id] || 0);
    return `<article class="option ${state.selected === option.id ? 'selected' : ''} ${suggested === option.id ? 'suggested' : ''}" data-option="${esc(option.id)}" tabindex="0" role="radio" aria-checked="${state.selected === option.id}">
      ${suggested === option.id ? '<span class="option-badge">MODEL PICK</span>' : ''}
      <h3>${esc(option.label)}</h3><p>${esc(option.description)}</p>
      <div class="score-label"><span>CONTEXT SCORE</span><strong>${(probability * 100).toFixed(1)}%</strong></div>
      <div class="score-track"><i style="width:${(probability * 100).toFixed(1)}%"></i></div>
      ${exampleTable(option.example)}
    </article>`;
  }).join('');
}

function renderTimeline() {
  $('#timeline').innerHTML = STEPS.map((item, index) => {
    const status = index < state.session.step_index ? 'done' : index === state.session.step_index ? 'current' : 'locked';
    return `<button type="button" class="timeline-step ${status}" data-back="${index}" ${index >= state.session.step_index || state.busy ? 'disabled' : ''}><span>${String(index + 1).padStart(2, '0')}</span>${esc(item.id.toUpperCase())}<small>${status.toUpperCase()}</small></button>`;
  }).join('');
}

function renderReview() {
  const container = $('#review');
  if (!isReview()) {
    container.innerHTML = '';
    return;
  }
  const nodes = buildNodes(state.session);
  const output = nodes.at(-1).table;
  const result = state.result;
  container.innerHTML = `<section class="review-card"><p class="kicker">DEPENDENCY CHAIN // VERIFIED</p><div class="node-list">${nodes.map((node, index) => `<div class="node-row"><span>${String(index + 1).padStart(2, '0')}</span><strong>${esc(node.type)}</strong><small>${esc(node.table || node.column || node.groupBy || node.alias || '')}</small></div>`).join('')}</div><label class="sql-label">COMPILED SQL // ${esc(output)}</label><pre class="sql">${esc(compileSQL(state.session, state.session.answers.execution === 'async'))}</pre>${state.running ? '<p class="computing">LOADING DUCKDB-WASM // EXECUTING REAL ROWS...</p>' : ''}${result ? `<div class="result-meta"><span>${esc(result.engine.toUpperCase())}</span><span>${result.rowCount} ROWS</span><span>${result.materialized ? 'MATERIALIZED' : 'PREVIEW'} // ${esc(result.outputTable)}</span>${result.materialized ? '<span>BROWSER SESSION // NOT DURABLE</span>' : ''}</div><div class="example-table-wrap" tabindex="0" role="region" aria-label="Pipeline result"><table class="example-table result-table"><thead><tr>${result.columns.map((column) => `<th>${esc(column)}<small>${esc(result.types[column])}</small></th>`).join('')}</tr></thead><tbody>${result.rows.map((row) => `<tr>${result.columns.map((column) => `<td>${esc(row[column])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<button type="button" class="button primary" data-action="complete" ${state.busy ? 'disabled' : ''}>${state.session.answers.execution === 'async' ? 'MATERIALIZE IN BROWSER' : 'RUN PREVIEW'}</button>`}</section>`;
}

function renderControls() {
  const review = isReview();
  if (review) {
    const completed = state.session.status === 'completed';
    $('#controls').innerHTML = `<button type="button" class="button" data-action="back" ${completed || state.busy ? 'disabled' : ''}>← BACK</button><button type="button" class="button" data-action="restart">RESTART</button>`;
    return;
  }
  $('#controls').innerHTML = `<button type="button" class="button" data-action="back" ${state.session.step_index === 0 || state.busy ? 'disabled' : ''}>← BACK</button><button type="button" class="button" data-action="suggestion" ${!state.suggestion || state.busy ? 'disabled' : ''}>USE MODEL PICK</button><button type="button" class="button primary" data-action="confirm" ${state.busy ? 'disabled' : ''}>CONFIRM →</button><button type="button" class="button" data-action="restart">RESTART</button>`;
}

function render() {
  const current = step();
  $('#step-kicker').textContent = current.kicker;
  $('#step-title').textContent = isReview() ? 'Review the dependency chain.' : current.title;
  $('#step-instruction').textContent = current.instruction;
  $('#art-label').textContent = `${current.art.toUpperCase()} // FRAME ${String(state.session.step_index + 1).padStart(2, '0')}`;
  $('#intro').hidden = state.started;
  $('#options').hidden = isReview();
  $('#review').hidden = !isReview();
  renderContext();
  renderOptions();
  renderTimeline();
  renderReview();
  renderControls();
  const renderMode = state.raster?.mode === 'webgpu' ? 'WEBGPU RASTER' : 'CPU RASTER';
  const modelMode = state.remote ? 'SYSTEMONE REMOTE' : `${state.model.engine.toUpperCase()} MODEL`;
  $('#render-mode').textContent = renderMode;
  $('#model-mode').textContent = modelMode;
  $('#motion-toggle').textContent = `MOTION: ${state.motion ? 'ON' : 'OFF'}`;
  $('#sound-toggle').textContent = `SOUND: ${state.sound ? 'ON' : 'OFF'}`;
  $('#status').innerHTML = `<span>RENDER // ${renderMode}</span><span>MODEL // ${modelMode}</span><span>CONTEXT // ${JSON.stringify(state.lastContext || {}).length} CHARS</span><span>STEP // ${Math.min(state.session.step_index + 1, STEPS.length)}/${STEPS.length}</span><span>DUCKDB // ${state.running ? 'RUNNING' : state.result ? 'RESULT READY' : 'LAZY LOAD'}</span>${state.error ? `<span class="error-text">ERROR // ${esc(state.error)}</span>` : ''}`;
  if (state.error) $('#status').classList.add('has-error');
  else $('#status').classList.remove('has-error');
}

async function boot() {
  try {
    await initWasm();
    state.native = new WasmInterview(nativeSteps());
    state.raster = await createRaster($('#raster'));
    state.ascii = new AsciiOverlay($('#ascii'));
    state.ascii.motion = state.motion;
    state.raster.engine.motion = state.motion;
    await state.model.init();
    state.options = getOptions(step().id, state.session);
    updateArt();
    if (state.motion) {
      state.raster.engine.start();
      state.ascii.start();
    } else {
      state.raster.engine.render(performance.now());
      state.ascii.render(performance.now());
    }
    render();
    window.decidekitDemo = {
      ready: true,
      exampleIntents: EXAMPLE_INTENTS,
      state,
      get session() { return state.session; },
      get options() { return state.options; },
      get result() { return state.result; },
      get context() { return state.lastContext; },
      get engine() { return { raster: state.raster?.mode, model: state.model.engine, remote: Boolean(state.remote) }; },
      begin, confirm, backTo, complete, restart,
    };
  } catch (error) {
    console.error(error);
    $('#fatal').hidden = false;
    $('#fatal').textContent = `INITIALIZATION FAILURE // ${error.message || error}`;
    window.decidekitDemo = { ready: false, error: String(error) };
  }
}

document.addEventListener('click', (event) => {
  const preset = event.target.closest('[data-preset]');
  if (preset) {
    const selected = EXAMPLE_INTENTS[preset.dataset.preset];
    if (!selected) return;
    $('#intent').value = selected.intent;
    document.querySelectorAll('[data-preset]').forEach((button) => {
      const active = button === preset;
      button.classList.toggle('selected', active);
      button.setAttribute('aria-pressed', String(active));
    });
    return;
  }
  const option = event.target.closest('[data-option]');
  if (option) {
    state.selected = option.dataset.option;
    renderOptions();
    return;
  }
  const back = event.target.closest('[data-back]');
  if (back && !back.disabled) {
    backTo(Number(back.dataset.back));
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  if (action === 'begin') begin();
  else if (action === 'confirm') confirm();
  else if (action === 'back') backTo(state.session.step_index - 1);
  else if (action === 'complete') complete();
  else if (action === 'restart') restart();
  else if (action === 'suggestion') {
    state.selected = state.suggestion?.option_id || null;
    renderOptions();
  } else if (action === 'motion') {
    state.motion = !state.motion;
    state.raster?.engine.setMotion(state.motion);
    state.ascii?.setMotion(state.motion);
    render();
  } else if (action === 'sound') {
    state.sound = !state.sound;
    if (state.sound) beep(520, 0.05);
    render();
  }
});

document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    confirm();
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'intent') {
    document.querySelectorAll('[data-preset]').forEach((button) => {
      button.classList.remove('selected');
      button.setAttribute('aria-pressed', 'false');
    });
  }
  if (event.target.id === 'endpoint') state.remoteConfig.endpoint = event.target.value;
  if (event.target.id === 'model') state.remoteConfig.model = event.target.value;
  if (event.target.id === 'token') state.remoteConfig.token = event.target.value;
});

boot();
