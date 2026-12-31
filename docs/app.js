import {
  STEPS, DEFAULT_INTENT, EXAMPLE_INTENTS, DATASOURCES, sourceRowCount, sourceSample, sourceOrigin, compatibleGoals,
  createSession, currentStep, getOptions, buildContext,
  answerSession, backSession, nativeSteps, buildNodes, compileSQL,
} from './flow.js';
import { TinyDecisionModel } from './model.js';
import { createRaster } from './gpu.js';
import { AsciiOverlay } from './ascii.js';
import { runPipeline, inspectCSV, dropCSV } from './duckdb.js';
import { fetchCSV, DATASET_LIMITS } from './datasets.js';
import initWasm, { WasmInterview, WasmSystemOneClient } from './pkg/decidekit_wasm.js';

const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const state = {
  session: createSession(), options: [], suggestion: null, selected: null, native: null,
  model: new TinyDecisionModel(), raster: null, ascii: null, remote: null, mode: 'local',
  busy: false, running: false, error: null, result: null, started: false, artStep: -1,
  motion: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  sound: false, audio: null, lastContext: null, lastScores: null, customSequence: 0, datasetMessage: null, remoteConfig: { endpoint: '', model: 'Cloudflare/clef-flash', token: '' },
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

function exampleTable(example, label = 'ILLUSTRATIVE EXAMPLE // NOT QUERY INPUT') {
  if (!example) return '';
  return `<p class="example-label">${esc(label)}</p><div class="example-table-wrap" tabindex="0" role="region" aria-label="Short example data"><table class="example-table"><thead><tr>${example.columns.map((column) => `<th>${esc(column)}</th>`).join('')}</tr></thead><tbody>${example.rows.slice(0, 3).map((row) => `<tr>${row.map((value) => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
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

async function addCustomCSV(input, metadata = {}) {
  if (state.busy) return false;
  state.busy = true;
  state.datasetMessage = { error: false, text: 'INSPECTING CSV // DUCKDB-WASM IS READING THE ACTUAL HEADER, TYPES, AND ROWS...' };
  render();
  let table = null;
  try {
    const resolved = await input;
    const details = resolved && typeof resolved === 'object' ? resolved : {};
    const csv = typeof resolved === 'string' ? resolved : details.csv;
    if (typeof csv !== 'string') throw new Error('CSV input did not contain text');
    const bytes = new TextEncoder().encode(csv).byteLength;
    if (bytes > DATASET_LIMITS.maxBytes) throw new Error(`CSV exceeds the ${DATASET_LIMITS.maxBytes}-byte limit`);
    if (Object.keys(DATASOURCES).length >= DATASET_LIMITS.maxDatasets) throw new Error(`Library is limited to ${DATASET_LIMITS.maxDatasets} datasets; remove one first`);
    const sequence = state.customSequence + 1;
    state.customSequence = sequence;
    const id = `custom-${sequence}`;
    table = id.replaceAll('-', '_');
    const inspected = await inspectCSV(table, csv);
    if (!Number.isInteger(inspected.rowCount) || inspected.rowCount < 1) throw new Error('CSV must contain at least one data row');
    if (inspected.rowCount > DATASET_LIMITS.maxRows) throw new Error(`CSV exceeds the ${DATASET_LIMITS.maxRows}-row limit`);
    if (!inspected.schema.length || inspected.schema.length > DATASET_LIMITS.maxColumns) throw new Error(`CSV must have 1–${DATASET_LIMITS.maxColumns} columns`);
    const origin = details.origin || metadata.origin;
    const originLabel = details.originLabel || metadata.originLabel || origin;
    const displayTitle = String(details.displayTitle || metadata.displayTitle || id).slice(0, 120);
    DATASOURCES[id] = {
      id, title: `Custom CSV ${sequence}`, displayTitle,
      description: 'Custom CSV snapshot for this tab; raw rows are excluded from model context.',
      version: 1, table, schema: inspected.schema, csv, rowCount: inspected.rowCount,
      sample: inspected.sample, origin, originLabel, custom: true,
    };
    state.datasetMessage = { error: false, text: `ADDED ${id} // ${displayTitle} // ${inspected.rowCount} rows // ${inspected.schema.length} columns // goals: ${compatibleGoals(DATASOURCES[id]).join(', ')}${origin === 'cors-url' ? ' // URL query omitted from labels and context' : ''}` };
    return true;
  } catch (error) {
    if (table) await dropCSV(table).catch(() => {});
    state.datasetMessage = { error: true, text: `DATASET ERROR // ${String(error.message || error).slice(0, 500)}` };
    return false;
  } finally {
    state.busy = false;
    render();
  }
}

function addLocalFile() {
  if (state.busy) return;
  const input = $('#csv-file');
  const file = input.files?.[0];
  if (!file) {
    state.datasetMessage = { error: true, text: 'DATASET ERROR // Choose a .csv file first' };
    render();
    return;
  }
  if (!file.name.toLowerCase().endsWith('.csv')) {
    state.datasetMessage = { error: true, text: 'DATASET ERROR // Only .csv files are supported in this prototype' };
    render();
    return;
  }
  if (file.size > DATASET_LIMITS.maxBytes) {
    state.datasetMessage = { error: true, text: `DATASET ERROR // File exceeds the ${DATASET_LIMITS.maxBytes}-byte limit` };
    render();
    return;
  }
  addCustomCSV(file.text(), { origin: 'local-file', originLabel: `Local file // ${file.name}`, displayTitle: file.name });
}

function titleFromURL(label) {
  try {
    const part = new URL(label).pathname.split('/').filter(Boolean).pop() || 'remote.csv';
    return decodeURIComponent(part);
  } catch { return 'Remote CSV'; }
}

function addURLDataset() {
  if (state.busy) return;
  const value = $('#csv-url').value.trim();
  if (!value) {
    state.datasetMessage = { error: true, text: 'DATASET ERROR // Enter an http(s) CSV URL first' };
    render();
    return;
  }
  addCustomCSV(fetchCSV(value).then((result) => ({ ...result, displayTitle: titleFromURL(result.originLabel) })), { origin: 'cors-url' }).then((added) => {
    if (added) $('#csv-url').value = '';
  });
}

async function removeCustomDataset(id) {
  const source = DATASOURCES[id];
  if (state.busy || state.started || !source?.custom) return;
  state.busy = true;
  state.datasetMessage = { error: false, text: `REMOVING ${id} // DROPPING BROWSER TABLE...` };
  render();
  try {
    await dropCSV(source.table);
    delete DATASOURCES[id];
    state.datasetMessage = { error: false, text: `REMOVED ${id} // other datasets are unchanged` };
  } catch (error) {
    state.datasetMessage = { error: true, text: `REMOVE ERROR // ${String(error.message || error).slice(0, 300)}` };
  } finally {
    state.busy = false;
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

function activeDatasource() {
  return DATASOURCES[state.session.answers.datasource] || null;
}

function sampleTable(sample) {
  return `<div class="example-table-wrap" tabindex="0" role="region" aria-label="Active source sample rows"><table class="example-table"><thead><tr>${sample.columns.map((column) => `<th>${esc(column)}</th>`).join('')}</tr></thead><tbody>${sample.rows.map((row) => `<tr>${row.map((value) => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function renderSideLibrary() {
  const sources = Object.values(DATASOURCES);
  $('#library-data-summary').textContent = `DATA LIBRARY // ${sources.length} SOURCES`;
  $('#library-data-body').innerHTML = sources.map((source) => `<div class="library-row"><strong>${esc(source.displayTitle || source.title)}</strong><span>${esc(source.id)} // ${esc(sourceOrigin(source))} // ${sourceRowCount(source)} rows // ${esc(compatibleGoals(source).join(', '))}</span></div>`).join('');
}

function renderDataCard() {
  const source = activeDatasource();
  const count = Object.keys(DATASOURCES).length;
  $('#data-mode').textContent = `DATA // ${source ? source.id : `${count} SOURCES`}`;
  $('#active-data-summary').textContent = source ? `ACTIVE DATA // ${source.id} // ${sourceRowCount(source)} INPUT ROWS` : 'ACTIVE DATA // NO SOURCE CONFIRMED';
  if (!source) {
    $('#active-data-body').innerHTML = `<p class="data-note">${count} datasets are available. Goal options currently use library schemas only; no row query has run. Confirm a datasource, review the compiled SQL, then explicitly run it.</p>`;
    renderSideLibrary();
    return;
  }
  const sample = sourceSample(source);
  $('#active-data-body').innerHTML = `<p class="data-title">${esc(source.displayTitle || source.title)}</p><div class="data-meta"><span>${esc(sourceOrigin(source))}</span><span>SCHEMA v${esc(source.version)}</span><span>${sourceRowCount(source)} INPUT ROWS</span><span>${source.schema.length} COLUMNS</span></div><p>${esc(source.description || 'Custom CSV snapshot for this tab.')}</p><p><strong>TABLE //</strong> ${esc(source.table)}<br><strong>ORIGIN //</strong> ${esc(source.originLabel || 'Built-in fictional CSV')}</p><table class="data-schema"><thead><tr><th>COLUMN</th><th>DUCKDB TYPE</th></tr></thead><tbody>${source.schema.map(([name, type]) => `<tr><td>${esc(name)}</td><td>${esc(type)}</td></tr>`).join('')}</tbody></table><p class="example-label">SOURCE PREVIEW // FIRST ${sample.rows.length} ROWS // NOT OUTPUT</p>${sampleTable(sample)}<p class="data-note">SQL reads this exact table. Output is derived; source rows are not modified. The v1 snapshot is immutable during this flow.</p>`;
  renderSideLibrary();
}

function renderDatasetLibrary() {
  const sources = Object.values(DATASOURCES);
  $('#dataset-list').innerHTML = sources.map((source) => `<article class="dataset-card"><h3>${esc(source.displayTitle || source.title)}</h3><p>${esc(source.id)} // ${esc(sourceOrigin(source))} // ${sourceRowCount(source)} rows // ${source.schema.length} columns // v${esc(source.version)}</p><p>${esc(source.description || 'Custom CSV snapshot.')}</p><p>${esc(source.originLabel || 'Built-in fictional CSV')}</p><div>${compatibleGoals(source).map((goal) => `<span class="dataset-goal">${esc(goal)}</span>`).join('')}</div>${source.custom ? `<button type="button" class="button dataset-remove" data-remove-dataset="${esc(source.id)}" ${state.busy ? 'disabled' : ''}>REMOVE ${esc(source.id)}</button>` : ''}</article>`).join('');
  const message = state.datasetMessage || { error: false, text: `${sources.length} / ${DATASET_LIMITS.maxDatasets} sources // CSV limits: ${DATASET_LIMITS.maxBytes} bytes, ${DATASET_LIMITS.maxRows} rows, ${DATASET_LIMITS.maxColumns} columns` };
  $('#dataset-status').textContent = message.text;
  $('#dataset-status').classList.toggle('error', Boolean(message.error));
  document.querySelectorAll('[data-action="add-file"], [data-action="add-url"], [data-action="begin"]').forEach((button) => { button.disabled = state.busy; });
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
      ${option.datasource ? `<span class="option-origin">${esc(sourceOrigin(option.datasource))} // ${esc(option.datasource.id)}</span>` : ''}
      <h3>${esc(option.label)}</h3><p>${esc(option.description)}</p>
      <div class="score-label"><span>CONTEXT SCORE</span><strong>${(probability * 100).toFixed(1)}%</strong></div>
      <div class="score-track"><i style="width:${(probability * 100).toFixed(1)}%"></i></div>
      ${exampleTable(option.example, option.exampleKind === 'source' ? 'SOURCE PREVIEW // FIRST 3 ROWS' : 'ILLUSTRATIVE EXAMPLE // NOT QUERY INPUT')}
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
  container.innerHTML = `<section class="review-card"><div class="plan-note"><strong>INTENT ≠ SQL //</strong> Original goal text remains model context. The confirmed options below control execution, including manual overrides such as a different grouping column.</div><p class="kicker">DEPENDENCY CHAIN // VERIFIED</p><div class="node-list">${nodes.map((node, index) => `<div class="node-row"><span>${String(index + 1).padStart(2, '0')}</span><strong>${esc(node.type)}</strong><small>${esc(node.table || node.column || node.groupBy || node.alias || '')}</small></div>`).join('')}</div><label class="sql-label">COMPILED SQL // ${esc(output)}</label><pre class="sql">${esc(compileSQL(state.session, state.session.answers.execution === 'async'))}</pre>${state.running ? '<p class="computing">LOADING DUCKDB-WASM // EXECUTING REAL ROWS...</p>' : ''}${result ? `<div class="result-meta"><span>${esc(result.engine.toUpperCase())}</span><span>PLAN // ${esc(state.session.answers.goal)} → ${esc(state.session.answers.shape)}</span><span>INPUT // ${esc(result.sourceId)} // ${result.inputRowCount} ROWS</span><span>OUTPUT // ${result.rowCount} ROWS</span><span>${result.materialized ? 'MATERIALIZED' : 'PREVIEW'} // ${esc(result.outputTable)}</span>${result.materialized ? '<span>BROWSER SESSION // NOT DURABLE</span>' : ''}</div><div class="example-table-wrap" tabindex="0" role="region" aria-label="Pipeline result"><table class="example-table result-table"><thead><tr>${result.columns.map((column) => `<th>${esc(column)}<small>${esc(result.types[column])}</small></th>`).join('')}</tr></thead><tbody>${result.rows.map((row) => `<tr>${result.columns.map((column) => `<td>${esc(row[column])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<button type="button" class="button primary" data-action="complete" ${state.busy ? 'disabled' : ''}>${state.session.answers.execution === 'async' ? 'MATERIALIZE IN BROWSER' : 'RUN PREVIEW'}</button>`}</section>`;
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
  const active = activeDatasource();
  $('#step-kicker').textContent = current.kicker;
  $('#step-title').textContent = isReview() ? 'Review the dependency chain.' : current.title;
  $('#step-instruction').textContent = current.instruction;
  $('#art-label').textContent = `${current.art.toUpperCase()} // FRAME ${String(state.session.step_index + 1).padStart(2, '0')}`;
  $('#intro').hidden = state.started;
  $('#options').hidden = isReview();
  $('#review').hidden = !isReview();
  renderDataCard();
  renderDatasetLibrary();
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
  $('#status').innerHTML = `<span>RENDER // ${renderMode}</span><span>MODEL // ${modelMode}</span><span>DATA // ${active ? `${esc(active.table)} // ${sourceRowCount(active)} INPUT ROWS` : 'NO SOURCE CONFIRMED'}</span><span>CONTEXT // ${JSON.stringify(state.lastContext || {}).length} CHARS</span><span>STEP // ${Math.min(state.session.step_index + 1, STEPS.length)}/${STEPS.length}</span><span>DUCKDB // ${state.running ? 'RUNNING' : state.result ? 'RESULT READY' : 'LAZY LOAD'}</span>${state.error ? `<span class="error-text">ERROR // ${esc(state.error)}</span>` : ''}`;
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
      get datasets() { return Object.values(DATASOURCES); },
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
  const remove = event.target.closest('[data-remove-dataset]');
  if (remove) {
    removeCustomDataset(remove.dataset.removeDataset);
    return;
  }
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
  else if (action === 'add-file') addLocalFile();
  else if (action === 'add-url') addURLDataset();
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

document.addEventListener('change', (event) => {
  if (event.target.id === 'csv-file') {
    const file = event.target.files?.[0];
    $('#csv-file-label').textContent = file ? `${file.name} // ${file.size} bytes // ready to inspect` : 'NO FILE SELECTED';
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
