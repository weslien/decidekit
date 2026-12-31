import { getGPUDevice } from './gpu-device.js';

const SHADER = `
struct Params {
  time: f32,
  mode: u32,
  transition: f32,
  width: f32,
  height: f32,
  pointer_x: f32,
  pointer_y: f32,
  frame: u32,
  pad: u32,
};
@group(0) @binding(0) var<uniform> params: Params;

struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> VertexOutput {
  var positions = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  let position = positions[index];
  var output: VertexOutput;
  output.position = vec4f(position, 0.0, 1.0);
  output.uv = position * 0.5 + 0.5;
  return output;
}

fn hash21(point: vec2f) -> f32 {
  return fract(sin(dot(point, vec2f(127.1, 311.7))) * 43758.5453);
}

fn sd_segment(point: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = point - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

fn shape_mask(uv: vec2f, mode: u32) -> f32 {
  if (mode == 0u) {
    let point = (uv - vec2f(0.5, 0.5)) * vec2f(1.6, 1.0);
    let distance = length(point);
    if (abs(distance - 0.24) < 0.025 || abs(distance - 0.12) < 0.018 ||
        (abs(uv.x - 0.5) < 0.008 && abs(uv.y - 0.5) < 0.32) ||
        (abs(uv.y - 0.5) < 0.008 && abs(uv.x - 0.5) < 0.32)) { return 1.0; }
  }
  if (mode == 1u) {
    let point = abs(uv - vec2f(0.5, 0.5));
    if (point.x < 0.28 && point.y < 0.22) {
      if (point.y > 0.18 || point.x > 0.24 || abs(point.y - 0.08) < 0.012 || abs(point.y + 0.08) < 0.012) { return 1.0; }
    }
  }
  if (mode == 2u) {
    if (uv.y > 0.2 && uv.y < 0.72 && abs(uv.x - 0.5) < (0.72 - uv.y) * 0.55) { return 1.0; }
    if (abs(uv.x - 0.5) < 0.015 && uv.y > 0.65 && uv.y < 0.85) { return 1.0; }
  }
  if (mode == 3u) {
    let column = floor(uv.x * 5.0);
    let local = fract(uv.x * 5.0);
    let height = 0.18 + 0.55 * hash21(vec2f(column, 3.0));
    if (local < 0.62 && uv.x > 0.12 && uv.x < 0.88 && uv.y > 0.82 - height && uv.y < 0.82) { return 1.0; }
  }
  if (mode == 4u) {
    let trunk = sd_segment(uv, vec2f(0.18, 0.5), vec2f(0.48, 0.5));
    let upper = sd_segment(uv, vec2f(0.48, 0.5), vec2f(0.82, 0.25));
    let lower = sd_segment(uv, vec2f(0.48, 0.5), vec2f(0.82, 0.75));
    if (min(trunk, min(upper, lower)) < 0.018) { return 1.0; }
  }
  if (mode == 5u) {
    if ((abs(uv.x - 0.35) < 0.015 || abs(uv.x - 0.65) < 0.015) && uv.y > 0.2 && uv.y < 0.8) { return 1.0; }
    if (uv.x > 0.35 && uv.x < 0.65 && (abs(uv.y - 0.35) < 0.012 || abs(uv.y - 0.65) < 0.012)) { return 1.0; }
  }
  if (mode == 6u) {
    let point = uv - vec2f(0.5, 0.48);
    if (point.y > -0.2 && point.y < 0.25 && abs(point.x) < (0.25 - point.y) * 0.35) { return 1.0; }
    if (point.y <= -0.2 && point.y > -0.38 && abs(point.x) < (point.y + 0.38) * 0.4) { return 1.0; }
  }
  if (mode == 7u) {
    let first = sd_segment(uv, vec2f(0.25, 0.52), vec2f(0.43, 0.68));
    let second = sd_segment(uv, vec2f(0.43, 0.68), vec2f(0.75, 0.32));
    if (min(first, second) < 0.025) { return 1.0; }
  }
  return 0.0;
}

@fragment
fn fs_main(input: VertexOutput) -> @location(0) vec4f {
  let pixel = floor(input.uv * vec2f(160.0, 90.0)) / vec2f(160.0, 90.0);
  let cell = floor(pixel * vec2f(160.0, 90.0));
  let noise = hash21(cell + vec2f(floor(params.time * 8.0), f32(params.mode)));
  let glitch = params.transition * (0.4 + 0.6 * hash21(vec2f(floor(params.time * 18.0), 7.0)));
  let shifted = pixel + vec2f((noise - 0.5) * 0.06 * glitch, 0.0);
  let mask = shape_mask(shifted, params.mode);
  let scan = 0.72 + 0.28 * sin(pixel.y * 900.0 + params.time * 5.0);
  var color = vec3f(0.015, 0.018, 0.02);
  let acid_threshold = select(0.86, 0.93, params.width < 800.0);
  let orange_threshold = select(0.10, 0.05, params.width < 800.0);
  if (noise > acid_threshold) {
    color = vec3f(0.71, 1.0, 0.0) * scan;
  } else if (noise < orange_threshold) {
    color = vec3f(1.0, 0.36, 0.2) * scan;
  } else {
    color = vec3f(0.04, 0.05, 0.06) * scan;
  }
  if (mask > 0.5) {
    color = mix(color, vec3f(0.96, 0.95, 0.88), 0.88);
  }
  if (fract(pixel.y * 90.0) < 0.08) { color = color * 0.35; }
  if (params.transition > 0.5 && noise > 0.96) { color = vec3f(1.0, 1.0, 1.0); }
  return vec4f(color, 1.0);
}
`;

export class RasterEngine {
  constructor(canvas, device, format) {
    this.canvas = canvas;
    this.device = device;
    this.format = format;
    this.mode = 0;
    this.transition = 0;
    this.motion = true;
    this.frameId = null;
    this.frame = 0;
    this.pointer = [0.5, 0.5];
  }

  async init() {
    this.resize();
    this.context = this.canvas.getContext('webgpu');
    this.context.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });
    this.uniform = this.device.createBuffer({ size: 36, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const module = this.device.createShaderModule({ code: SHADER });
    this.pipeline = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs_main' },
      fragment: { module, entryPoint: 'fs_main', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
    });
    this.bindGroup = this.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniform } }],
    });
    this.resizeHandler = () => this.resize();
    window.addEventListener('resize', this.resizeHandler);
    this.canvas.addEventListener('pointermove', (event) => {
      const bounds = this.canvas.getBoundingClientRect();
      this.pointer = [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height];
    });
    return this;
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(this.canvas.clientWidth * ratio));
    this.canvas.height = Math.max(1, Math.floor(this.canvas.clientHeight * ratio));
  }

  setMode(mode) {
    this.mode = mode;
    this.transition = 1;
  }

  setMotion(enabled) {
    this.motion = enabled;
    if (!enabled && this.frameId !== null) cancelAnimationFrame(this.frameId);
    if (enabled) this.start();
    else this.render(performance.now());
  }

  start() {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    const tick = (time) => {
      this.render(time);
      if (this.motion) this.frameId = requestAnimationFrame(tick);
      else this.frameId = null;
    };
    this.frameId = requestAnimationFrame(tick);
  }

  render(time) {
    const data = new ArrayBuffer(36);
    const floats = new Float32Array(data);
    const uints = new Uint32Array(data);
    floats[0] = time / 1000;
    uints[1] = this.mode;
    floats[2] = this.transition;
    floats[3] = this.canvas.clientWidth;
    floats[4] = this.canvas.clientHeight;
    floats[5] = this.pointer[0];
    floats[6] = this.pointer[1];
    uints[7] = this.frame;
    floats[8] = 0;
    this.device.queue.writeBuffer(this.uniform, 0, data);
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: this.context.getCurrentTexture().createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store',
      }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.draw(3);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
    this.transition *= 0.90;
    this.frame += 1;
  }

  destroy() {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.resizeHandler);
    this.uniform.destroy();
  }
}

const hash = (x, y) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

function segment(point, a, b) {
  const pa = [point[0] - a[0], point[1] - a[1]];
  const ba = [b[0] - a[0], b[1] - a[1]];
  const h = Math.max(0, Math.min(1, (pa[0] * ba[0] + pa[1] * ba[1]) / (ba[0] ** 2 + ba[1] ** 2)));
  return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h);
}

function shapeMask(point, mode) {
  const [x, y] = point;
  if (mode === 0) {
    const distance = Math.hypot((x - 0.5) * 1.6, y - 0.5);
    return Math.abs(distance - 0.24) < 0.025 || Math.abs(distance - 0.12) < 0.018 || (Math.abs(x - 0.5) < 0.008 && Math.abs(y - 0.5) < 0.32) || (Math.abs(y - 0.5) < 0.008 && Math.abs(x - 0.5) < 0.32) ? 1 : 0;
  }
  if (mode === 1) {
    const px = Math.abs(x - 0.5), py = Math.abs(y - 0.5);
    return px < 0.28 && py < 0.22 && (py > 0.18 || px > 0.24 || Math.abs(py - 0.08) < 0.012 || Math.abs(py + 0.08) < 0.012) ? 1 : 0;
  }
  if (mode === 2) return y > 0.2 && y < 0.72 && Math.abs(x - 0.5) < (0.72 - y) * 0.55 || Math.abs(x - 0.5) < 0.015 && y > 0.65 && y < 0.85 ? 1 : 0;
  if (mode === 3) {
    const column = Math.floor(x * 5), local = (x * 5) % 1, height = 0.18 + 0.55 * hash(column, 3);
    return local < 0.62 && x > 0.12 && x < 0.88 && y > 0.82 - height && y < 0.82 ? 1 : 0;
  }
  if (mode === 4) return Math.min(segment(point, [0.18, 0.5], [0.48, 0.5]), segment(point, [0.48, 0.5], [0.82, 0.25]), segment(point, [0.48, 0.5], [0.82, 0.75])) < 0.018 ? 1 : 0;
  if (mode === 5) return (Math.abs(x - 0.35) < 0.015 || Math.abs(x - 0.65) < 0.015) && y > 0.2 && y < 0.8 || x > 0.35 && x < 0.65 && (Math.abs(y - 0.35) < 0.012 || Math.abs(y - 0.65) < 0.012) ? 1 : 0;
  if (mode === 6) {
    const px = x - 0.5, py = y - 0.48;
    return py > -0.2 && py < 0.25 && Math.abs(px) < (0.25 - py) * 0.35 || py <= -0.2 && py > -0.38 && Math.abs(px) < (py + 0.38) * 0.4 ? 1 : 0;
  }
  if (mode === 7) return Math.min(segment(point, [0.25, 0.52], [0.43, 0.68]), segment(point, [0.43, 0.68], [0.75, 0.32])) < 0.025 ? 1 : 0;
  return 0;
}

export class RasterFallback {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.mode = 0;
    this.motion = true;
    this.frameId = null;
    this.transition = 0;
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(this.canvas.clientWidth * ratio));
    this.canvas.height = Math.max(1, Math.floor(this.canvas.clientHeight * ratio));
  }

  setMode(mode) { this.mode = mode; this.transition = 1; }
  setMotion(enabled) {
    this.motion = enabled;
    if (!enabled && this.frameId !== null) cancelAnimationFrame(this.frameId);
    if (enabled) this.start(); else this.render(performance.now());
  }
  start() {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    const tick = (time) => { this.render(time); if (this.motion) this.frameId = requestAnimationFrame(tick); else this.frameId = null; };
    this.frameId = requestAnimationFrame(tick);
  }
  render(time) {
    this.resize();
    const { width, height } = this.canvas;
    const context = this.context;
    const cell = Math.max(4, Math.floor(width / 160));
    context.fillStyle = '#050607';
    context.fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += cell) {
      for (let x = 0; x < width; x += cell) {
        const u = x / width, v = y / height;
        const noise = hash(Math.floor(x / cell) + Math.floor(time / 120), Math.floor(y / cell) + this.mode);
        const mask = shapeMask([u + (noise - 0.5) * 0.06 * this.transition, v], this.mode);
        const small = this.canvas.clientWidth < 600;
        context.fillStyle = mask ? '#f4f1e8' : noise > (small ? 0.93 : 0.86) ? '#b6ff00' : noise < (small ? 0.05 : 0.1) ? '#ff5c35' : '#11151a';
        context.fillRect(x, y, cell - 1, cell - 1);
      }
    }
    context.fillStyle = 'rgba(0,0,0,.28)';
    for (let y = 0; y < height; y += 4) context.fillRect(0, y, width, 1);
    this.transition *= 0.9;
  }
  destroy() { if (this.frameId !== null) cancelAnimationFrame(this.frameId); }
}

export async function createRaster(canvas) {
  const gpu = await getGPUDevice();
  if (gpu.available) {
    const format = navigator.gpu.getPreferredCanvasFormat();
    const engine = new RasterEngine(canvas, gpu.device, format);
    await engine.init();
    return { engine, mode: 'webgpu', reason: null };
  }
  return { engine: new RasterFallback(canvas), mode: 'cpu', reason: gpu.reason };
}
