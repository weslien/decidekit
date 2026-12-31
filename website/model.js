import { getGPUDevice } from './gpu-device.js';

export const FEATURE_COUNT = 16;
export const HIDDEN_COUNT = 8;
export const MAX_OPTIONS = 8;

const HIDDEN_WEIGHTS = [
  0.2, 1.0, 0.2, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.2, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1,
  0.2, 0.1, 0.2, 1.0, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.2, 0.8, 0.0, 0.0, 0.0, 0.1,
  0.1, 0.0, 0.0, 0.0, 0.0, 1.0, -0.8, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1,
  0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, -0.8, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1,
  0.1, 0.2, 0.0, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.4, 0.2, 0.0, 0.0, 0.0, 0.2,
  0.1, 0.1, 0.0, 0.2, 0.0, 0.0, 0.0, 0.0, 0.0, 0.2, 1.0, 0.4, 0.0, 0.0, 0.0, 0.1,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.8, 1.0, 0.6, 0.0,
  0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.4, 1.0,
];
const HIDDEN_BIAS = [0.01, -0.01, 0.02, -0.02, 0.01, -0.01, 0.0, 0.02];

const AFFINITY = {
  goal: {
    spend: [1.0, 0.2, 0.8, 0.8, 0.8, 0.2, 0.5, 0.8], budget: [0.7, 0.5, 0.7, 0.8, 0.7, 0.3, 0.5, 0.7],
    status: [0.2, 1.0, 0.6, 0.7, 0.5, 0.4, 0.4, 0.6], rows: [0.1, 0.2, 0.2, 0.3, 0.1, 0.1, 0.2, 0.2],
  },
  datasource: {
    metrics: [0.9, 0.6, 0.8, 0.8, 0.8, 0.5, 0.5, 0.9], onboarding: [0.5, 0.8, 0.6, 0.7, 0.6, 0.4, 0.4, 0.6], telemetry: [0.2, 0.3, 0.3, 0.4, 0.2, 0.2, 0.2, 0.3],
  },
  filter: {
    open: [0.8, 0.7, 0.8, 0.8, 0.7, 0.5, 0.5, 0.7], pending: [0.8, 1.0, 0.8, 0.8, 0.7, 0.5, 0.5, 0.9], all: [0.2, 0.3, 0.3, 0.4, 0.2, 0.2, 0.2, 0.2],
  },
  shape: {
    stage: [0.9, 0.5, 0.8, 0.8, 1.0, 0.4, 0.5, 0.9], customer: [0.7, 0.6, 0.7, 0.7, 0.4, 1.0, 0.5, 0.7],
    approval: [0.5, 0.9, 0.6, 0.7, 0.4, 0.5, 0.5, 0.6], rows: [0.2, 0.3, 0.3, 0.3, 0.1, 0.2, 0.2, 0.2],
  },
  versioning: { auto: [0.8, 0.6, 0.8, 1.0, 0.7, 0.5, 0.5, 0.9], pinned: [0.5, 0.5, 0.5, 0.1, 0.5, 0.4, 0.4, 0.4] },
  limit: {
    100: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.0, 0.5], 500: [0.8, 0.7, 0.8, 0.8, 0.7, 0.6, 0.8, 0.9], 1000: [0.7, 0.6, 0.7, 0.7, 0.6, 0.5, 0.6, 0.7],
  },
  execution: { async: [0.8, 0.6, 1.0, 0.8, 0.7, 0.5, 0.5, 0.9], preview: [0.5, 0.5, 0.1, 0.5, 0.4, 0.4, 0.4, 0.4] },
};

const has = (text, words) => words.some((word) => text.includes(word));
const exact = (text, word) => new RegExp(`\\b${word}\\b`, 'i').test(text);

export function featureVector(context) {
  const intent = context.goal.toLowerCase();
  const history = context.history?.length || 0;
  return [
    1.0,
    has(intent, ['spend', 'spent', 'cost', 'expense', 'actual']) ? 1 : 0,
    has(intent, ['budget', 'planned', 'forecast']) ? 1 : 0,
    has(intent, ['status', 'approval', 'pending', 'customer count']) ? 1 : 0,
    has(intent, ['raw', 'rows', 'records']) ? 1 : 0,
    has(intent, ['async', 'materialize', 'durable']) ? 1 : 0,
    has(intent, ['preview', 'dry run']) ? 1 : 0,
    has(intent, ['auto', 'additive', 'compatible']) ? 1 : 0,
    has(intent, ['pinned', 'frozen', 'strict', 'hold']) ? 1 : 0,
    has(intent, ['stage']) ? 1 : 0,
    has(intent, ['customer']) ? 1 : 0,
    has(intent, ['approval']) ? 1 : 0,
    exact(intent, '100') ? 1 : 0,
    exact(intent, '500') ? 1 : 0,
    exact(intent, '1000') ? 1 : 0,
    Math.min(1, history / 7 + (context.datasource ? 0.25 : 0)),
  ];
}

export function buildModelInput(context, options) {
  const step = context.current_step;
  return {
    features: featureVector(context),
    hiddenWeights: HIDDEN_WEIGHTS,
    hiddenBias: HIDDEN_BIAS,
    affinities: options.flatMap((option) => AFFINITY[step]?.[option.id] || [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3]),
    biases: options.map((option, index) => (option.prior ?? 0.5) * 0.5 + (options.length - index) * 0.01),
  };
}

export function cpuProbabilities(input, optionCount) {
  const hidden = Array.from({ length: HIDDEN_COUNT }, (_, h) => {
    let value = input.hiddenBias[h];
    for (let f = 0; f < FEATURE_COUNT; f += 1) value += input.hiddenWeights[h * FEATURE_COUNT + f] * input.features[f];
    return Math.tanh(value);
  });
  const logits = Array.from({ length: optionCount }, (_, option) => {
    let value = input.biases[option];
    for (let h = 0; h < HIDDEN_COUNT; h += 1) value += input.affinities[option * HIDDEN_COUNT + h] * hidden[h];
    return value;
  });
  const maximum = Math.max(...logits);
  const exponentials = logits.map((value) => Math.exp(value - maximum));
  const total = exponentials.reduce((sum, value) => sum + value, 0);
  return exponentials.map((value) => value / total);
}

const WGSL = `
struct Params { n_options: u32, n_features: u32, n_hidden: u32, pad: u32 };
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> features: array<f32>;
@group(0) @binding(2) var<storage, read> hidden_weights: array<f32>;
@group(0) @binding(3) var<storage, read> hidden_bias: array<f32>;
@group(0) @binding(4) var<storage, read> affinities: array<f32>;
@group(0) @binding(5) var<storage, read> biases: array<f32>;
@group(0) @binding(6) var<storage, read_write> logits: array<f32>;
@group(0) @binding(7) var<storage, read_write> probabilities: array<f32>;
var<workgroup> max_logit: f32;
var<workgroup> sum_exp: f32;

@compute @workgroup_size(8)
fn logits_main(@builtin(global_invocation_id) gid: vec3u) {
  let option = gid.x;
  if (option >= params.n_options) { return; }
  var result = biases[option];
  for (var h = 0u; h < params.n_hidden; h = h + 1u) {
    var activation = hidden_bias[h];
    for (var f = 0u; f < params.n_features; f = f + 1u) {
      activation = activation + hidden_weights[h * params.n_features + f] * features[f];
    }
    result = result + affinities[option * params.n_hidden + h] * tanh(activation);
  }
  logits[option] = result;
}

@compute @workgroup_size(8)
fn softmax_main(@builtin(global_invocation_id) gid: vec3u) {
  let option = gid.x;
  if (gid.x == 0u) {
    var maximum = logits[0];
    for (var i = 1u; i < params.n_options; i = i + 1u) { maximum = max(maximum, logits[i]); }
    var total = 0.0;
    for (var i = 0u; i < params.n_options; i = i + 1u) { total = total + exp(logits[i] - maximum); }
    max_logit = maximum;
    sum_exp = total;
  }
  workgroupBarrier();
  if (option < params.n_options) {
    probabilities[option] = exp(logits[option] - max_logit) / sum_exp;
  }
}
`;

export class TinyDecisionModel {
  constructor() {
    this.device = null;
    this.logitsPipeline = null;
    this.softmaxPipeline = null;
    this.bindGroupLayout = null;
    this.pipelineLayout = null;
    this.engine = 'cpu';
    this.model = 'TinyCPU-1';
    this.reason = 'WebGPU has not been initialized.';
  }

  async init() {
    const gpu = await getGPUDevice();
    if (!gpu.available) {
      this.reason = gpu.reason;
      return this;
    }
    this.device = gpu.device;
    const module = this.device.createShaderModule({ code: WGSL });
    this.bindGroupLayout = this.device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      ...[1, 2, 3, 4, 5].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } })),
      ...[6, 7].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } })),
    ] });
    this.pipelineLayout = this.device.createPipelineLayout({ bindGroupLayouts: [this.bindGroupLayout] });
    this.logitsPipeline = this.device.createComputePipeline({ layout: this.pipelineLayout, compute: { module, entryPoint: 'logits_main' } });
    this.softmaxPipeline = this.device.createComputePipeline({ layout: this.pipelineLayout, compute: { module, entryPoint: 'softmax_main' } });
    this.engine = 'webgpu';
    this.model = 'TinyGPU-1';
    this.reason = null;
    return this;
  }

  async score(context, options) {
    const exceedsGPU = options.length > MAX_OPTIONS;
    if (exceedsGPU) {
      this.engine = 'cpu'; this.model = 'TinyCPU-1';
      this.reason = `${options.length} valid options exceed the ${MAX_OPTIONS}-option WebGPU demo limit; using the labeled CPU fallback.`;
    }
    const input = buildModelInput(context, options);
    let probabilities;
    if (!exceedsGPU && this.device && this.logitsPipeline) {
      try {
        probabilities = await this.gpuProbabilities(input, options.length);
        this.engine = 'webgpu'; this.model = 'TinyGPU-1'; this.reason = null;
      } catch (error) {
        this.reason = `WebGPU scoring failed: ${error.message}`;
        probabilities = cpuProbabilities(input, options.length);
        this.engine = 'cpu'; this.model = 'TinyCPU-1';
      }
    } else {
      probabilities = cpuProbabilities(input, options.length);
    }
    const ranked = options.map((option, index) => ({ ...option, probability: probabilities[index], confidence: probabilities[index] }));
    const probabilitiesById = Object.fromEntries(ranked.map((option) => [option.id, option.probability]));
    const top = [...ranked].sort((a, b) => b.probability - a.probability)[0];
    return {
      ranked,
      probabilities: probabilitiesById,
      engine: this.engine,
      model: this.model,
      reason: this.reason,
      suggestion: {
        source: this.engine === 'webgpu' ? 'webgpu' : 'cpu',
        model: this.model,
        option_id: top.id,
        probabilities: probabilitiesById,
        confidence: top.probability,
        request_id: null,
        reason: `${this.model} local context scorer · full prior-decision history included`,
      },
    };
  }

  async gpuProbabilities(input, optionCount) {
    const device = this.device;
    const storage = (values) => {
      const data = values instanceof Float32Array ? values : new Float32Array(values);
      const buffer = device.createBuffer({ size: Math.max(4, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
      device.queue.writeBuffer(buffer, 0, data);
      return buffer;
    };
    const params = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(params, 0, new Uint32Array([optionCount, FEATURE_COUNT, HIDDEN_COUNT, 0]));
    const buffers = {
      params,
      features: storage(input.features), hiddenWeights: storage(input.hiddenWeights), hiddenBias: storage(input.hiddenBias),
      affinities: storage(input.affinities), biases: storage(input.biases), logits: storage(new Float32Array(MAX_OPTIONS)),
      probabilities: storage(new Float32Array(MAX_OPTIONS)),
    };
    const bindGroup = device.createBindGroup({
      layout: this.bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: buffers.params } },
        { binding: 1, resource: { buffer: buffers.features } },
        { binding: 2, resource: { buffer: buffers.hiddenWeights } },
        { binding: 3, resource: { buffer: buffers.hiddenBias } },
        { binding: 4, resource: { buffer: buffers.affinities } },
        { binding: 5, resource: { buffer: buffers.biases } },
        { binding: 6, resource: { buffer: buffers.logits } },
        { binding: 7, resource: { buffer: buffers.probabilities } },
      ],
    });
    const readback = device.createBuffer({ size: MAX_OPTIONS * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const encoder = device.createCommandEncoder();
    const logitsPass = encoder.beginComputePass();
    logitsPass.setPipeline(this.logitsPipeline);
    logitsPass.setBindGroup(0, bindGroup);
    logitsPass.dispatchWorkgroups(1);
    logitsPass.end();
    const softmaxPass = encoder.beginComputePass();
    softmaxPass.setPipeline(this.softmaxPipeline);
    softmaxPass.setBindGroup(0, bindGroup);
    softmaxPass.dispatchWorkgroups(1);
    softmaxPass.end();
    encoder.copyBufferToBuffer(buffers.probabilities, 0, readback, 0, MAX_OPTIONS * 4);
    device.queue.submit([encoder.finish()]);
    await readback.mapAsync(GPUMapMode.READ);
    const probabilities = Array.from(new Float32Array(readback.getMappedRange()).slice(0, optionCount));
    readback.unmap();
    Object.values(buffers).forEach((buffer) => buffer.destroy());
    readback.destroy();
    return probabilities;
  }
}
