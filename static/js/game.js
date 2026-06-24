/* ─── Café Rush — Game Engine ──────────────────────────────────────────── */

const API = {
  sessionToken: null,

  async startGame(name) {
    try {
      const r = await fetch('/api/game/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player_name: name })
      });
      const data = await r.json();
      this.sessionToken = data.token || null;
    } catch (_) {
      this.sessionToken = null;
    }
  },

  async saveScore(name, score) {
    try {
      await fetch('/api/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player_name: name, score, token: this.sessionToken })
      });
    } catch (_) {}
  },

  async getScores() {
    try {
      const r = await fetch('/api/scores');
      return await r.json();
    } catch (_) { return []; }
  }
};

/* ─── Audio (Web Audio API — no external files needed) ──────────────────── */
let audioCtx = null;
function getAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
function playTone(freq, type, duration, gain = 0.18) {
  try {
    const ctx = getAudio();
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.connect(vol); vol.connect(ctx.destination);
    osc.type = type; osc.frequency.setValueAtTime(freq, ctx.currentTime);
    vol.gain.setValueAtTime(gain, ctx.currentTime);
    vol.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start(); osc.stop(ctx.currentTime + duration);
  } catch (_) {}
}
const SFX = {
  serve()     { playTone(660, 'sine', 0.18); setTimeout(() => playTone(880, 'sine', 0.22), 80); },
  spill()     { playTone(160, 'sawtooth', 0.3, 0.12); },
  gameOver()  { [440,330,220].forEach((f,i) => setTimeout(() => playTone(f,'sine',0.4), i*150)); },
  levelUp()   { [520,660,880].forEach((f,i) => setTimeout(() => playTone(f,'sine',0.25), i*100)); }
};

/* ─── Difficulty ─────────────────────────────────────────────────────────── */
function getDifficulty(score) {
  if (score < 8)  return { maxCups: 2, tiltTime: 3200, spawnDelay: 2200 };
  if (score < 18) return { maxCups: 3, tiltTime: 2600, spawnDelay: 1800 };
  if (score < 30) return { maxCups: 4, tiltTime: 2100, spawnDelay: 1500 };
  if (score < 45) return { maxCups: 5, tiltTime: 1700, spawnDelay: 1300 };
                  return { maxCups: 6, tiltTime: 1300, spawnDelay: 1100 };
}

/* ─── Particle System ────────────────────────────────────────────────────── */
class Particle {
  constructor(x, y, opts = {}) {
    this.x = x; this.y = y;
    this.vx = (Math.random() - 0.5) * (opts.spread || 4);
    this.vy = -Math.random() * (opts.lift || 3) - 1;
    this.life = 1;
    this.decay = opts.decay || 0.025;
    this.radius = opts.radius || (Math.random() * 5 + 3);
    this.color = opts.color || '#6B3F24';
    this.gravity = opts.gravity || 0.12;
  }
  update() {
    this.x += this.vx; this.y += this.vy;
    this.vy += this.gravity;
    this.vx *= 0.97;
    this.life -= this.decay;
  }
  draw(ctx) {
    ctx.globalAlpha = Math.max(0, this.life);
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  get dead() { return this.life <= 0; }
}

/* ─── Score Float ────────────────────────────────────────────────────────── */
class ScoreFloat {
  constructor(x, y, text, color = '#D4853C') {
    this.x = x; this.y = y; this.text = text; this.color = color;
    this.life = 1; this.vy = -1.5;
  }
  update() { this.y += this.vy; this.life -= 0.022; }
  draw(ctx) {
    ctx.globalAlpha = Math.max(0, this.life);
    ctx.font = `900 22px Nunito, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, this.x, this.y);
    ctx.globalAlpha = 1;
  }
  get dead() { return this.life <= 0; }
}

/* ─── Cup Class ──────────────────────────────────────────────────────────── */
class Cup {
  constructor(x, y, tiltTime) {
    this.x = x; this.y = y;
    this.angle = 0;
    this.tiltDir = Math.random() > 0.5 ? 1 : -1;
    this.maxAngle = Math.PI / 4;
    this.tiltTime = tiltTime; // ms to reach max angle
    this.elapsed = 0;
    this.state = 'tilting'; // tilting | served | spilled | dying
    this.alpha = 1;
    this.coffeeLevel = 0;
    this.hovered = false;
    this.pulseScale = 1;
    // Pour animation
    this.pourY = 0;
    this.pourActive = false;
    this.pourElapsed = 0;
    this.pourDuration = 700;
  }

  get tiltPct() { return Math.abs(this.angle) / this.maxAngle; }
  get hitW() { return 64; }
  get hitH() { return 80; }

  update(dt) {
    if (this.state === 'tilting') {
      this.elapsed += dt;
      const pct = Math.min(1, this.elapsed / this.tiltTime);
      this.angle = pct * this.maxAngle * this.tiltDir;
      if (pct >= 1) this.state = 'spilled';
    }

    if (this.pourActive) {
      this.pourElapsed += dt;
      const p = Math.min(1, this.pourElapsed / this.pourDuration);
      this.coffeeLevel = Math.min(0.75, p * 0.85);
      if (p >= 1) { this.pourActive = false; this.state = 'served'; }
    }

    if (this.state === 'served') {
      this.alpha -= 0.028;
      this.coffeeLevel = Math.min(0.85, this.coffeeLevel + 0.02);
      this.pulseScale = 1 + Math.sin(Date.now() * 0.01) * 0.04;
    }
    if (this.state === 'spilled') {
      this.alpha -= 0.022;
    }
  }

  serve() {
    if (this.state !== 'tilting') return;
    this.state = 'pouring';
    this.pourActive = true;
    this.pourElapsed = 0;
    this.angle = 0; // straighten cup
    this.elapsed = 0;
  }

  containsPoint(px, py) {
    return Math.abs(px - this.x) < this.hitW / 2 &&
           Math.abs(py - this.y) < this.hitH / 2;
  }

  get isDead() { return this.alpha <= 0; }

  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x, this.y);
    ctx.scale(this.pulseScale, this.pulseScale);

    const angle = (this.state === 'pouring') ? 0 : this.angle;
    ctx.rotate(angle);

    /* Cup constants */
    const tw = 46, bw = 32, ch = 58; // top width, bottom width, cup height

    /* Saucer (counter-rotates slightly for realism) */
    ctx.save();
    ctx.rotate(-angle * 0.2);
    ctx.beginPath();
    ctx.ellipse(0, 4, 36, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#EDE0D4';
    ctx.fill();
    ctx.strokeStyle = '#C8B4A0';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    /* Saucer inner ring */
    ctx.beginPath();
    ctx.ellipse(0, 4, 22, 5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#D4C4B0';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    /* Cup body path (reused for clip + stroke) */
    const cupPath = () => {
      ctx.beginPath();
      ctx.moveTo(-tw / 2, -ch);
      ctx.bezierCurveTo(-tw / 2, -ch + 10, -bw / 2, -10, -bw / 2, 0);
      ctx.lineTo(bw / 2, 0);
      ctx.bezierCurveTo(bw / 2, -10, tw / 2, -ch + 10, tw / 2, -ch);
      ctx.closePath();
    };

    /* Fill (clipped) */
    ctx.save();
    cupPath();
    ctx.clip();
    /* White porcelain */
    ctx.fillStyle = '#FAFAF8';
    ctx.fill();
    /* Coffee inside */
    if (this.coffeeLevel > 0) {
      const fillY = -ch * this.coffeeLevel;
      ctx.fillStyle = '#3D1F0A';
      ctx.fillRect(-tw / 2, fillY, tw, ch * this.coffeeLevel + 2);
      /* Crema surface */
      ctx.beginPath();
      ctx.ellipse(0, fillY, tw / 2 - 2, 5, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#8B5A2B';
      ctx.fill();
    }
    ctx.restore();

    /* Cup outline */
    cupPath();
    const isWarning = this.tiltPct > 0.55;
    ctx.strokeStyle = this.hovered
      ? '#D4853C'
      : (isWarning ? 'rgba(200,60,40,0.7)' : '#C4A882');
    ctx.lineWidth = this.hovered ? 2.5 : 1.8;
    ctx.stroke();

    /* Rim ellipse */
    ctx.beginPath();
    ctx.ellipse(0, -ch, tw / 2, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#FAFAF8';
    ctx.fill();
    ctx.strokeStyle = '#C4A882';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    /* Handle */
    ctx.beginPath();
    ctx.arc(tw / 2 + 9, -ch / 2 - 4, 13, -Math.PI * 0.38, Math.PI * 0.38);
    ctx.strokeStyle = '#FAFAF8';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#C4A882';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* Tilt warning arc */
    if (this.state === 'tilting' && this.tiltPct > 0.2) {
      const p = (this.tiltPct - 0.2) / 0.8;
      const r = isWarning ? `rgba(200,60,40,${0.3 + p * 0.6})` : `rgba(212,133,60,${p * 0.7})`;
      ctx.beginPath();
      ctx.arc(0, 0, 42, Math.PI + 0.1, Math.PI * 2 - 0.1);
      ctx.strokeStyle = r;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    /* Steam (3 wisps from rim when coffee is inside) */
    if (this.coffeeLevel > 0.3 && this.state === 'served') {
      const t = Date.now() * 0.002;
      for (let i = 0; i < 3; i++) {
        const sx = (i - 1) * 12;
        const waveX = Math.sin(t + i * 1.3) * 5;
        ctx.beginPath();
        ctx.moveTo(sx, -ch - 4);
        ctx.quadraticCurveTo(sx + waveX, -ch - 16, sx - waveX, -ch - 28);
        ctx.strokeStyle = `rgba(200,190,180,${0.5 - i * 0.1})`;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    ctx.restore();

    /* Pour stream (not rotated — falls from above) */
    if (this.pourActive) {
      const streamH = this.y - 48; // top of cup in world space
      const progress = Math.min(1, this.pourElapsed / this.pourDuration);
      ctx.save();
      ctx.globalAlpha = this.alpha * 0.9;
      const grad = ctx.createLinearGradient(this.x, 40, this.x, streamH);
      grad.addColorStop(0, '#2C1A08');
      grad.addColorStop(1, '#5C3317');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 5 - progress * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.x, 40);
      ctx.lineTo(this.x, streamH - 8);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/* ─── Game Class ─────────────────────────────────────────────────────────── */
class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cups = [];
    this.particles = [];
    this.floats = [];
    this.score = 0;
    this.lives = 3;
    this.playerName = '';
    this.running = false;
    this.lastTime = 0;
    this.spawnTimer = 0;
    this.shakeAmt = 0;
    this.prevLevel = 0;
    this.resize();
  }

  resize() {
    this.canvas.width  = this.canvas.offsetWidth;
    this.canvas.height = this.canvas.offsetHeight;
    this.W = this.canvas.width;
    this.H = this.canvas.height;
    this.counterY = Math.round(this.H * 0.73);
    this.spawnY   = this.counterY - 10;
  }

  async start(name) {
    this.playerName = name;
    this.cups = []; this.particles = []; this.floats = [];
    this.score = 0; this.lives = 3;
    this.shakeAmt = 0; this.spawnTimer = 0; this.prevLevel = 0;
    await API.startGame(name);
    this.running = true;
    this.lastTime = performance.now();
    this.updateHUD();
    requestAnimationFrame(t => this.loop(t));
  }

  stop() { this.running = false; }

  loop(now) {
    if (!this.running) return;
    const dt = Math.min(50, now - this.lastTime);
    this.lastTime = now;
    this.update(dt);
    this.draw();
    requestAnimationFrame(t => this.loop(t));
  }

  /* ─ Update ─ */
  update(dt) {
    const diff = getDifficulty(this.score);

    /* Spawn cups */
    this.spawnTimer += dt;
    if (this.spawnTimer >= diff.spawnDelay &&
        this.cups.filter(c => c.state === 'tilting' || c.state === 'pouring').length < diff.maxCups) {
      this.spawnCup(diff.tiltTime);
      this.spawnTimer = 0;
    }

    /* Update cups */
    for (const cup of this.cups) {
      const wasTilting = cup.state === 'tilting';
      cup.update(dt);
      if (wasTilting && cup.state === 'spilled') {
        this.onSpill(cup);
      }
    }
    this.cups = this.cups.filter(c => !c.isDead);

    /* Particles & floats */
    this.particles.forEach(p => p.update());
    this.particles = this.particles.filter(p => !p.dead);
    this.floats.forEach(f => f.update());
    this.floats = this.floats.filter(f => !f.dead);

    /* Screen shake decay */
    this.shakeAmt *= 0.85;

    /* Level up check */
    const lvl = Math.floor(this.score / 10);
    if (lvl > this.prevLevel) { this.prevLevel = lvl; SFX.levelUp(); }
  }

  spawnCup(tiltTime) {
    const margin = 100;
    const charX = this.W - 150; // avoid character area
    let tries = 0, x;
    do {
      x = margin + Math.random() * (charX - margin * 2);
      tries++;
    } while (tries < 20 && this.cups.some(c =>
      Math.abs(c.x - x) < 90 && (c.state === 'tilting' || c.state === 'pouring')
    ));
    this.cups.push(new Cup(x, this.spawnY, tiltTime));
  }

  handleClick(cx, cy) {
    let hit = false;
    for (const cup of this.cups) {
      if (cup.state === 'tilting' && cup.containsPoint(cx, cy)) {
        cup.serve();
        this.score++;
        this.updateHUD();
        SFX.serve();
        this.floats.push(new ScoreFloat(cup.x, cup.y - 70, '+1'));
        /* Steam burst on serve */
        for (let i = 0; i < 8; i++) {
          this.particles.push(new Particle(cup.x, cup.y - 60, {
            color: `hsl(30,${20 + Math.random()*30}%,${70 + Math.random()*20}%)`,
            spread: 3, lift: 2.5, decay: 0.03, radius: 3 + Math.random() * 4, gravity: 0.05
          }));
        }
        hit = true;
        break;
      }
    }
    return hit;
  }

  onSpill(cup) {
    this.lives--;
    this.shakeAmt = 10;
    SFX.spill();
    this.updateHUD();
    /* Coffee splash particles */
    for (let i = 0; i < 16; i++) {
      this.particles.push(new Particle(cup.x, cup.y, {
        color: i % 3 === 0 ? '#A67C52' : '#4A2C17',
        spread: 8, lift: 4, decay: 0.02, radius: 4 + Math.random() * 6, gravity: 0.18
      }));
    }
    this.floats.push(new ScoreFloat(cup.x, cup.y - 50, '¡Se volcó!', '#C83C28'));
    if (this.lives <= 0) {
      setTimeout(() => this.endGame(), 600);
    }
  }

  async endGame() {
    this.running = false;
    SFX.gameOver();
    await API.saveScore(this.playerName, this.score);
    showGameOver(this.score, this.playerName);
  }

  updateHUD() {
    document.getElementById('hud-player').textContent = `☕ ${this.playerName}`;
    const scoreEl = document.getElementById('score-display');
    scoreEl.textContent = this.score;
    scoreEl.classList.remove('score-pop');
    void scoreEl.offsetWidth; // reflow
    scoreEl.classList.add('score-pop');
    const livesEl = document.getElementById('hud-lives');
    livesEl.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const span = document.createElement('span');
      span.textContent = i < this.lives ? '☕' : '💧';
      livesEl.appendChild(span);
    }
  }

  /* ─ Draw ─ */
  draw() {
    const { ctx, W, H } = this;
    ctx.save();

    /* Screen shake */
    if (this.shakeAmt > 0.5) {
      ctx.translate(
        (Math.random() - 0.5) * this.shakeAmt,
        (Math.random() - 0.5) * this.shakeAmt
      );
    }

    this.drawBackground();
    this.drawCounter();
    for (const cup of this.cups) cup.draw(ctx);
    this.particles.forEach(p => p.draw(ctx));
    this.floats.forEach(f => f.draw(ctx));

    ctx.restore();
  }

  drawBackground() {
    const { ctx, W, H, counterY } = this;

    /* Wall gradient (warm café interior) */
    const wallGrad = ctx.createLinearGradient(0, 0, 0, counterY);
    wallGrad.addColorStop(0,   '#2A1508');
    wallGrad.addColorStop(0.3, '#3D1F0A');
    wallGrad.addColorStop(0.7, '#5C3317');
    wallGrad.addColorStop(1,   '#6B3F24');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, W, counterY);

    /* Window glow (top center) */
    const win = ctx.createRadialGradient(W * 0.38, 0, 10, W * 0.38, 0, W * 0.45);
    win.addColorStop(0,   'rgba(242,192,128,0.30)');
    win.addColorStop(0.5, 'rgba(212,133,60,0.10)');
    win.addColorStop(1,   'transparent');
    ctx.fillStyle = win;
    ctx.fillRect(0, 0, W, counterY);

    /* Window pane (decorative) */
    const wW = 180, wH = 140, wX = W * 0.38 - wW / 2, wY = 24;
    ctx.save();
    ctx.shadowColor = 'rgba(242,192,128,0.4)';
    ctx.shadowBlur = 30;
    const wGrad = ctx.createLinearGradient(wX, wY, wX, wY + wH);
    wGrad.addColorStop(0, 'rgba(255,220,160,0.35)');
    wGrad.addColorStop(1, 'rgba(200,150,80,0.15)');
    ctx.fillStyle = wGrad;
    ctx.strokeStyle = 'rgba(200,160,80,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(wX, wY, wW, wH, 6);
    ctx.fill();
    ctx.stroke();
    /* Cross divider */
    ctx.strokeStyle = 'rgba(200,160,80,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wX + wW / 2, wY); ctx.lineTo(wX + wW / 2, wY + wH);
    ctx.moveTo(wX, wY + wH / 2); ctx.lineTo(wX + wW, wY + wH / 2);
    ctx.stroke();
    ctx.restore();

    /* Ambient coffee bean decorations (static) */
    this._drawBeans(ctx, W, counterY);

    /* Floor / base area */
    ctx.fillStyle = '#1A0E08';
    ctx.fillRect(0, counterY + 56, W, H - counterY - 56);
  }

  _drawBeans(ctx, W, counterY) {
    const beans = [
      [W*0.08, counterY*0.75], [W*0.14, counterY*0.60],
      [W*0.78, counterY*0.70], [W*0.85, counterY*0.55],
      [W*0.05, counterY*0.40], [W*0.92, counterY*0.80]
    ];
    for (const [bx, by] of beans) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(bx * 0.017 % (Math.PI * 2));
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#8B5A2B';
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0);
      ctx.strokeStyle = '#6B3F24'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
    }
  }

  drawCounter() {
    const { ctx, W, H, counterY } = this;
    const cH = H - counterY;

    /* Counter top surface — dark walnut */
    const wood = ctx.createLinearGradient(0, counterY, 0, counterY + 56);
    wood.addColorStop(0,   '#3A1F0A');
    wood.addColorStop(0.12,'#5C3317');
    wood.addColorStop(0.4, '#4A2810');
    wood.addColorStop(0.7, '#3A1F0A');
    wood.addColorStop(1,   '#2C1508');
    ctx.fillStyle = wood;
    ctx.fillRect(0, counterY, W, 56);

    /* Wood grain lines */
    ctx.save();
    ctx.globalAlpha = 0.12;
    for (let i = 0; i < 8; i++) {
      const gy = counterY + 6 + i * 6.5;
      ctx.beginPath();
      ctx.moveTo(0, gy); ctx.lineTo(W, gy + (i % 2 === 0 ? 3 : -2));
      ctx.strokeStyle = '#8B5A2B';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();

    /* Counter edge highlight */
    ctx.beginPath();
    ctx.moveTo(0, counterY); ctx.lineTo(W, counterY);
    ctx.strokeStyle = 'rgba(200,160,80,0.30)';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* Counter front face */
    ctx.fillStyle = '#1A0A03';
    ctx.fillRect(0, counterY + 56, W, cH - 56);
    /* Front panel line */
    ctx.beginPath();
    ctx.moveTo(0, counterY + 57); ctx.lineTo(W, counterY + 57);
    ctx.strokeStyle = 'rgba(90,50,20,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/* ─── Screen Management ──────────────────────────────────────────────────── */
let currentGame = null;
const screens = ['menu','game','gameover','leaderboard'];

function showScreen(name) {
  screens.forEach(s => {
    const el = document.getElementById(`screen-${s}`);
    el.classList.toggle('active', s === name);
  });
}

function showGameOver(score, name) {
  document.getElementById('final-score-value').textContent = score;
  document.getElementById('rank-msg').textContent = 'Guardando puntuación...';
  showScreen('gameover');
  API.getScores().then(scores => {
    const rank = scores.findIndex(s => s.player_name === name && s.score === score);
    if (rank === 0)      document.getElementById('rank-msg').textContent = '🥇 ¡Nuevo récord!';
    else if (rank === 1) document.getElementById('rank-msg').textContent = '🥈 ¡2do lugar!';
    else if (rank === 2) document.getElementById('rank-msg').textContent = '🥉 ¡3er lugar!';
    else if (rank > 0)   document.getElementById('rank-msg').textContent = `#${rank + 1} en el ranking`;
    else                 document.getElementById('rank-msg').textContent = '¡Sigue practicando!';
  });
}

async function showLeaderboard() {
  showScreen('leaderboard');
  const list = document.getElementById('leaderboard-list');
  list.innerHTML = '<p class="lb-empty">Cargando...</p>';
  const scores = await API.getScores();
  if (!scores.length) {
    list.innerHTML = '<p class="lb-empty">Sin puntuaciones aún. ¡Sé el primero!</p>';
    return;
  }
  list.innerHTML = scores.map((s, i) => {
    const cls = i === 0 ? 'lb-gold' : i === 1 ? 'lb-silver' : i === 2 ? 'lb-bronze' : '';
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`;
    return `<div class="lb-row ${cls}">
      <span class="lb-rank">${medal}</span>
      <span class="lb-name">${escHtml(s.player_name)}</span>
      <span class="lb-score">${s.score}</span>
    </div>`;
  }).join('');
}

function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/* ─── Bootstrap ──────────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  const canvas  = document.getElementById('game-canvas');
  const nameIn  = document.getElementById('player-name');

  currentGame = new Game(canvas);

  /* Resize handler */
  window.addEventListener('resize', () => {
    if (canvas.offsetWidth > 0) currentGame.resize();
  });

  /* Menu → Play */
  document.getElementById('btn-play').addEventListener('click', () => {
    const name = nameIn.value.trim() || 'Barista';
    showScreen('game');
    requestAnimationFrame(() => {
      currentGame.resize();
      currentGame.start(name);
    });
  });

  /* Enter key in name field */
  nameIn.addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('btn-play').click();
  });

  /* Menu → Leaderboard */
  document.getElementById('btn-leaderboard').addEventListener('click', showLeaderboard);

  /* Game Over → Retry */
  document.getElementById('btn-retry').addEventListener('click', () => {
    showScreen('game');
    requestAnimationFrame(() => { currentGame.resize(); currentGame.start(currentGame.playerName); });
  });

  /* Game Over → Menu */
  document.getElementById('btn-menu').addEventListener('click', () => showScreen('menu'));

  /* Leaderboard → Back */
  document.getElementById('btn-back').addEventListener('click', () => showScreen('menu'));

  /* Canvas click/tap */
  function handleCanvasInput(e) {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width  / rect.width;
    const scaleY = canvas.height / rect.height;
    let cx, cy;
    if (e.touches) {
      cx = (e.touches[0].clientX - rect.left) * scaleX;
      cy = (e.touches[0].clientY - rect.top)  * scaleY;
    } else {
      cx = (e.clientX - rect.left) * scaleX;
      cy = (e.clientY - rect.top)  * scaleY;
    }
    if (currentGame && currentGame.running) currentGame.handleClick(cx, cy);
  }
  canvas.addEventListener('click',      handleCanvasInput);
  canvas.addEventListener('touchstart', handleCanvasInput, { passive: false });

  /* Hover — update cup glow + cursor */
  canvas.addEventListener('mousemove', e => {
    if (!currentGame || !currentGame.running) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width  / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top)  * scaleY;
    let overCup = false;
    for (const cup of currentGame.cups) {
      cup.hovered = cup.state === 'tilting' && cup.containsPoint(mx, my);
      if (cup.hovered) overCup = true;
    }
    canvas.style.cursor = overCup ? 'pointer' : 'default';
  });

  showScreen('menu');
});
