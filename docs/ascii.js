const FRAMES = {
  target: [
    String.raw`
        .-------------------.
     .-'   .------------.    '-.
    /   .-'              '-.    \
   |   /   .----------.     \    |
   |  |   /   /\\      \     |   |
   |  |  |   |  ()    |    |   |
   |  |   \   \\//     /     |   |
    \  \   '-.______.-'     /   /
     '-. '----------------' .-'
        '-------------------'`,
    String.raw`
        .-------------------.
     .-'   .------------.    '-.
    /   .-'   TARGET // 01  '-.  \
   |   /   .----------.     \    |
   |  |   /   /\\      \     |   |
   |  |  |   |  ()    |    |   |
   |  |   \   \\//     /     |   |
    \  \   '-.______.-'     /   /
     '-. '----------------' .-'
        '-------------------'`,
    String.raw`
           \    |    /
            \   |   /
        .----\--|--/----.
     .-'     \ | /      '-.
    /   .-----\|/------.   \
   |   /   .-- V --.     \   |
   |  |   /  / \\   \     |  |
   |  |  |  |  ()  |    |  |
    \  \  \  \//  /    /  /
     '-. '-. '----' .-' .-'`,
  ],
  database: [
    String.raw`
       .-------------------.
      /   .---------------.  \
     /   /                 \  \
    |   |   DATA // 01      |  |
    |   |-------------------|  |
    |   |   ROWS [#######]  |  |
    |   |   VERSION [v1]    |  |
     \  \                   /  /
      '-.-----------------.-'`,
    String.raw`
       .-------------------.
      /   .---------------.  \
     /   /   SCHEMA // OK  \  \
    |   |   DATA // 02      |  |
    |   |-------------------|  |
    |   |   ROWS [#######]  |  |
    |   |   VERSION [v1]    |  |
     \  \                   /  /
      '-.-----------------.-'`,
    String.raw`
       .-------------------.
      /   .---------------.  \
     /   /   READ // BUFFER \  \
    |   |   DATA // 03      |  |
    |   |-------------------|  |
    |   |   ROWS [#######]  |  |
    |   |   VERSION [v1]    |  |
     \  \                   /  /
      '-.-----------------.-'`,
  ],
  filter: [
    String.raw`
  INPUT [7]           OUTPUT [6]
   |  |  |                |
   |  |  |                |
    \ | /                 |
     \|/                  |
      \                   /
       \                 /
        \               /
         \------------- /
              ||
              \/`,
    String.raw`
  INPUT [7]           OUTPUT [6]
   |  |  |                |
   |  |  |                |
    \ | /                 |
     \|/                  |
      \   FILTER // OK    /
       \                 /
        \               /
         \------------- /
              ||
              \/`,
    String.raw`
  INPUT [7]           OUTPUT [6]
   |  |  |                |
   |  |  |                |
    \ | /                 |
     \|/                  |
      \                   /
       \                 /
        \               /
         \------------- /
              ||
              \/`,
  ],
  aggregate: [
    String.raw`
  43000 |        ##
  21000 |  ##    ##
  18000 |  ##    ##  ##
  14000 |  ##    ##  ##  ##
   8000 |  ##    ##  ##  ##  ##
        +-------------------------
          SEC  IMP  VAL  PORT`,
    String.raw`
  43000 |        ##
  21000 |  ##    ##
  18000 |  ##    ##  ##
  14000 |  ##    ##  ##  ##
   8000 |  ##    ##  ##  ##  ##
        +-------------------------
          SUM  SUM  SUM  SUM`,
    String.raw`
  43000 |        ##
  21000 |  ##    ##
  18000 |  ##    ##  ##
  14000 |  ##    ##  ##  ##
   8000 |  ##    ##  ##  ##  ##
        +-------------------------
          GROUP // STAGE`,
  ],
  fork: [
    String.raw`
  v1 ----+----------------> v2 // AUTO
         |
         +----------------> FORK // v1
         |
         +----------------> PINNED // v1`,
    String.raw`
  v1 ----+----------------> v2 // AUTO
         |                  ADDITIVE
         +----------------> FORK // v1
         |                  BREAKING
         +----------------> PINNED // v1`,
    String.raw`
  v1 ----+----------------> v2 // AUTO
         |
         +----------------> FORK // v1
         |                  ORIGINAL UNCHANGED
         +----------------> PINNED // v1`,
  ],
  limit: [
    String.raw`
  [#########]----| |----[##]
  [#########]----| |----[##]
  [#########]----| |----[##]
  [#########]----| |----[##]
                 | |
              LIMIT // 2`,
    String.raw`
  [#########]----| |----[##]
  [#########]----| |----[##]
  [#########]----| |----[##]
  [#########]----| |----[##]
                 | |
              CAP // 500`,
    String.raw`
  [#########]----| |----[##]
  [#########]----| |----[##]
  [#########]----| |----[##]
  [#########]----| |----[##]
                 | |
              ROWS // 2`,
  ],
  rocket: [
    String.raw`
          /\
         /  \
        /----\
        | DK |
        | [] |
       /|    |\
      / |    | \
        /\\\\
       /  ||  \
          ||
         /  \\`,
    String.raw`
          /\
         /  \
        /----\
        | DK |
        | [] |
       /|    |\
      / |    | \
        /\\\\
       /  ||  \
          ||
         /  \\`,
    String.raw`
          /\
         /  \
        /----\
        | DK |
        | [] |
       /|    |\
      / |    | \
        /\\\\
       /  ||  \
          ||
         /  \\`,
  ],
  check: [
    String.raw`
  [ ] -> [ ] -> [ ] -> [x]
   |      |      |      |
   +------+------+------+
     CONTEXT PRESERVED`,
    String.raw`
  [x] -> [x] -> [x] -> [x]
   |      |      |      |
   +------+------+------+
     READY // COMPUTE`,
    String.raw`
  [ ] -> [ ] -> [ ] -> [x]
   |      |      |      |
   +------+------+------+
     OUTPUT // VERIFIED`,
  ],
};

const GLYPHS = '!@#$%&*?/\\[]{}<>_=-+';
const MARQUEE = 'DECIDEKIT // CONTEXT IS THE INTERFACE // EVERY ANSWER CHANGES THE NEXT OPTION // CONFIRM BEFORE COMPUTE // ';

function random(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function glitch(text, seed, amount) {
  const randomValue = random(seed);
  return [...text].map((character) => character !== '\n' && randomValue() < amount ? GLYPHS[Math.floor(randomValue() * GLYPHS.length)] : character).join('');
}

export class AsciiOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.mode = 0;
    this.art = 'target';
    this.title = '';
    this.kicker = '';
    this.motion = true;
    this.frameId = null;
    this.transition = 0;
    this.started = performance.now();
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(this.canvas.clientWidth * ratio));
    this.canvas.height = Math.max(1, Math.floor(this.canvas.clientHeight * ratio));
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  setMode({ mode, art, title, kicker }) {
    this.mode = mode;
    this.art = art;
    this.title = title;
    this.kicker = kicker;
    this.transition = 1;
    this.started = performance.now();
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
    this.resize();
    const context = this.context;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const pad = Math.max(12, width * 0.025);
    const fontSize = Math.max(9, Math.min(15, width / 65));
    const lineHeight = fontSize + 3;
    const captionBase = height - pad - 34;
    const drawText = (text, x, y) => {
      context.save();
      context.lineJoin = 'round';
      context.lineWidth = Math.max(2, Math.min(5, fontSize / 3));
      context.strokeStyle = 'rgba(5,6,7,.94)';
      context.strokeText(text, x, y);
      context.fillText(text, x, y);
      context.restore();
    };
    context.clearRect(0, 0, width, height);
    context.textBaseline = 'top';
    context.textAlign = 'left';
    context.font = `${fontSize}px "Courier New", monospace`;
    const frames = FRAMES[this.art] || FRAMES.target;
    const frame = frames[Math.floor(time / 220) % frames.length];
    const art = this.transition > 0.04 ? glitch(frame, Math.floor(time / 90), 0.035 * this.transition) : frame;
    context.fillStyle = '#b6ff00';
    art.split('\n').forEach((line, index) => drawText(line, pad, pad + index * lineHeight));
    context.strokeStyle = '#b6ff00';
    context.lineWidth = 1;
    context.strokeRect(pad - 6, pad - 6, width - 2 * pad + 12, height - 2 * pad + 12);
    context.fillStyle = '#ff5c35';
    context.font = `bold ${Math.max(28, width / 12)}px "Courier New", monospace`;
    context.textAlign = 'right';
    drawText(String(this.mode + 1).padStart(2, '0'), width - pad, pad);
    context.textAlign = 'left';
    context.font = `${fontSize}px "Courier New", monospace`;
    context.fillStyle = '#f4f1e8';
    drawText(this.kicker, pad, captionBase - lineHeight * 3);
    const characters = this.motion ? Math.min(this.title.length, Math.floor((time - this.started) / 18)) : this.title.length;
    drawText(this.title.slice(0, Math.max(0, characters)), pad, captionBase - lineHeight * 2);
    context.fillStyle = 'rgba(255,92,53,.55)';
    const scanRange = Math.max(1, captionBase - pad - lineHeight * 4);
    const scanY = pad + (time / 18) % scanRange;
    context.fillRect(pad, scanY, width - 2 * pad, 2);
    context.fillStyle = '#b6ff00';
    const marquee = MARQUEE.repeat(3);
    const marqueeWidth = context.measureText(marquee).width;
    const x = width - ((time * 0.08) % (width + marqueeWidth));
    const marqueeY = captionBase - lineHeight;
    context.save();
    context.beginPath();
    context.rect(pad, marqueeY - 2, width - 2 * pad, lineHeight + 4);
    context.clip();
    drawText(marquee, x, marqueeY);
    drawText(marquee, x + marqueeWidth, marqueeY);
    context.restore();
    this.transition *= 0.94;
  }

  destroy() {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
  }
}
