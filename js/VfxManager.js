// ========================================
// きらきら・衝撃波などのスプライト演出（パーティクル）
// 画像: images/fx/*.webp（Kenney「Particle Pack」CC0 / images/fx/LICENSE_kenney.txt）
// ========================================
//
// ・画面いちばん手前の canvas（#vfx-top）に描く。粒が無いときは止まっているので軽い
// ・白い画像に色を付けて（色ごとにキャッシュ）、加算合成で光らせる
// ・既存の処理の「あと」に差し込むだけ（FxManager と同じやり方）
//     ヒット / ゲージ停止 / 釣り上げ / ふしぎな釣果 / ボス / 珍しい天気・雷
// ・水面（FxManager の水面 canvas）に、太陽・月の照り返しと雨の波紋を足す

const VfxManager = {
    TEX: ['sparkle', 'cross', 'star', 'bolt', 'dot', 'ring', 'twirl', 'streak', 'glow', 'magic'],
    tex: {},
    tinted: {},
    parts: [],
    running: false,

    COLORS: {
        white: '255,255,255', water: '190,230,255', gold: '255,214,90', red: '255,90,80',
        green: '120,255,160', blue: '120,190,255', purple: '210,150,255', pink: '255,170,210',
        orange: '255,160,80', moon: '220,230,255', aurora: '120,255,190'
    },
    // ランク → 色
    rankColor(r) {
        return { D: 'white', C: 'green', B: 'blue', A: 'purple', S: 'gold', SS: 'gold', GOD: 'gold' }[r] || 'white';
    },
    rankIdx(r) { return Math.max(0, ['D', 'C', 'B', 'A', 'S', 'SS', 'GOD'].indexOf(r)); },

    init() {
        if (this._init || typeof document === 'undefined') return;
        this._init = true;
        this.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

        const c = document.createElement('canvas');
        c.id = 'vfx-top';
        c.setAttribute('aria-hidden', 'true');
        document.body.appendChild(c);
        this.canvas = c;
        this.ctx = c.getContext('2d');
        this.resize();
        window.addEventListener('resize', () => this.resize());

        this.TEX.forEach(n => {
            const img = new Image();
            img.src = `images/fx/${n}.webp`;
            this.tex[n] = img;
        });

        this.hook();
    },

    resize() {
        if (!this.canvas) return;
        this.dpr = Math.min(2, window.devicePixelRatio || 1);
        this.W = window.innerWidth;
        this.H = window.innerHeight;
        this.canvas.width = Math.round(this.W * this.dpr);
        this.canvas.height = Math.round(this.H * this.dpr);
    },

    // 色付きの画像（キャッシュ）
    tintTex(name, color) {
        const key = name + '|' + color;
        if (this.tinted[key]) return this.tinted[key];
        const img = this.tex[name];
        if (!img || !img.complete || !img.naturalWidth) return null;
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = `rgb(${this.COLORS[color] || color})`;
        x.fillRect(0, 0, c.width, c.height);
        this.tinted[key] = c;
        return c;
    },

    // ========================================
    // 粒を出す
    // ========================================
    // p: { tex, x, y, vx, vy, g(重力), drag, life(秒), size, size1(最後の大きさ), rot, vr, color, alpha, fadeIn, delay }
    add(p) {
        if (this.reduced && this.parts.length > 30) return;
        this.parts.push(Object.assign({
            tex: 'dot', vx: 0, vy: 0, g: 0, drag: 0, life: 1, size: 24, size1: null,
            rot: 0, vr: 0, color: 'white', alpha: 1, fadeIn: 0.08, delay: 0, age: 0
        }, p));
        if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
        this.start();
    },

    burst(x, y, n, opt = {}) {
        for (let i = 0; i < n; i++) {
            const ang = (opt.angle != null ? opt.angle : 0) + (opt.spread != null ? (Math.random() - 0.5) * opt.spread : Math.random() * Math.PI * 2);
            const sp = (opt.speed || 4) * (0.5 + Math.random() * 0.8);
            this.add({
                tex: opt.tex || 'dot', x, y,
                vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
                g: opt.g || 0, drag: opt.drag != null ? opt.drag : 0.04,
                life: (opt.life || 0.7) * (0.7 + Math.random() * 0.6),
                size: (opt.size || 16) * (0.6 + Math.random() * 0.8), size1: opt.size1,
                rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * (opt.vr || 0.2),
                color: opt.color || 'white', alpha: opt.alpha || 1, delay: (opt.delay || 0) + Math.random() * (opt.jitter || 0)
            });
        }
    },
    ring(x, y, color, size = 60, size1 = 220, life = 0.5, alpha = 0.9) {
        this.add({ tex: 'ring', x, y, size, size1, life, color, alpha, fadeIn: 0 });
    },
    glow(x, y, color, size = 120, life = 0.5, alpha = 0.9) {
        this.add({ tex: 'glow', x, y, size, size1: size * 1.4, life, color, alpha, fadeIn: 0.02 });
    },
    // 枠の中のランダムな場所でキラキラ（瞬くように）
    twinkle(rect, n, color, opt = {}) {
        for (let i = 0; i < n; i++) {
            this.add({
                tex: opt.tex || (Math.random() < 0.5 ? 'sparkle' : 'cross'),
                x: rect.left + Math.random() * rect.width, y: rect.top + Math.random() * rect.height,
                vy: -(opt.rise || 0.2) * Math.random(), size: (opt.size || 26) * (0.5 + Math.random()), size1: 0,
                life: 0.8 + Math.random() * 0.8, delay: Math.random() * (opt.span || 1.2),
                vr: 0.03, color, alpha: 1, fadeIn: 0.35
            });
        }
    },

    // ========================================
    // 揺れ（CSS の translate を使うので、既存の transform アニメとぶつからない）
    // ========================================
    shake(px = 6, ms = 260) {
        if (this.reduced) return;
        const el = document.querySelector('.screen.active');
        if (!el) return;
        const start = performance.now();
        const step = now => {
            const k = (now - start) / ms;
            if (k >= 1) { el.style.translate = ''; return; }
            const a = px * (1 - k) * (1 - k);
            el.style.translate = `${(Math.random() - 0.5) * 2 * a}px ${(Math.random() - 0.5) * 2 * a}px`;
            requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    },

    // ========================================
    // 描画ループ（粒があるときだけ）
    // ========================================
    start() {
        if (this.running || !this.ctx) return;
        this.running = true;
        this.last = performance.now();
        requestAnimationFrame(t => this.loop(t));
    },
    loop(now) {
        const dt = Math.min(0.05, (now - this.last) / 1000);
        this.last = now;
        const ctx = this.ctx;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, this.W, this.H);
        ctx.globalCompositeOperation = 'lighter';
        const f = dt * 60;
        for (let i = this.parts.length - 1; i >= 0; i--) {
            const p = this.parts[i];
            if (p.delay > 0) { p.delay -= dt; continue; }
            p.age += dt;
            const k = p.age / p.life;
            if (k >= 1) { this.parts.splice(i, 1); continue; }
            p.vx *= (1 - p.drag * f);
            p.vy = p.vy * (1 - p.drag * f) + p.g * f;
            p.x += p.vx * f;
            p.y += p.vy * f;
            p.rot += p.vr * f;
            const img = this.tintTex(p.tex, p.color);
            if (!img) continue;
            const size = p.size1 == null ? p.size : p.size + (p.size1 - p.size) * k;
            const fadeIn = p.fadeIn > 0 ? Math.min(1, k / p.fadeIn) : 1;
            ctx.globalAlpha = Math.max(0, p.alpha * fadeIn * (1 - k) * (1 - k * 0.3));
            ctx.save();
            ctx.translate(p.x, p.y);
            if (p.rot) ctx.rotate(p.rot);
            ctx.drawImage(img, -size / 2, -size / 2, size, size);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        if (this.parts.length) requestAnimationFrame(t => this.loop(t));
        else { this.running = false; ctx.clearRect(0, 0, this.W, this.H); }
    },

    // ========================================
    // 位置（画面＝ビューポート座標）
    // ========================================
    center(el) {
        if (!el || !el.getBoundingClientRect) return null;
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) return null;
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, rect: r };
    },
    bobber() {
        if (typeof FxManager === 'undefined' || !FxManager.bobberPoint) return null;
        const p = FxManager.bobberPoint();
        const scr = FxManager.screen && FxManager.screen();
        if (!p || !scr) return null;
        const s = scr.getBoundingClientRect();
        return { x: p.x + s.left, y: p.y + s.top };
    },

    // ========================================
    // 各場面の演出
    // ========================================
    onHit() {
        const fish = (typeof FishingGame !== 'undefined') ? FishingGame.currentFish : null;
        const p = this.bobber();
        if (!p || !fish) return;
        const boss = !!fish.isBoss;
        const r = this.rankIdx(fish.rarity);
        const col = boss ? 'red' : this.rankColor(fish.rarity);
        this.glow(p.x, p.y, boss ? 'red' : 'water', 90 + r * 20, 0.35, 0.8);
        this.ring(p.x, p.y, 'water', 30, 160 + r * 30, 0.45, 0.8);
        // 水柱（上に吹き上がるしずく）
        this.burst(p.x, p.y, 12 + r * 4, { tex: 'dot', angle: -Math.PI / 2, spread: 1.1, speed: 6 + r, g: 0.32, drag: 0.01, life: 0.8, size: 10, color: 'water' });
        // 大物ほど色付きの火花
        if (r >= 2 || boss) {
            this.burst(p.x, p.y, 6 + r * 2, { tex: 'cross', speed: 5, life: 0.5, size: 22, color: col, drag: 0.08 });
        }
        if (boss) { this.shake(10, 420); this.sfx('boss'); }
        else if (r >= 3) this.shake(4 + r, 240);
    },

    onJudge(zone) {
        const ind = this.center(document.getElementById('gauge-indicator'));
        if (!ind) return;
        if (zone === 'red') {
            this.glow(ind.x, ind.y, 'gold', 110, 0.4);
            this.ring(ind.x, ind.y, 'gold', 20, 180, 0.45);
            this.burst(ind.x, ind.y, 14, { tex: 'sparkle', speed: 6, life: 0.6, size: 26, color: 'gold', drag: 0.07, vr: 0.3 });
            this.shake(3, 160);
        } else if (zone === 'green') {
            this.ring(ind.x, ind.y, 'green', 16, 110, 0.35, 0.7);
            this.burst(ind.x, ind.y, 7, { tex: 'cross', speed: 4, life: 0.45, size: 18, color: 'green' });
        } else {
            this.burst(ind.x, ind.y, 6, { tex: 'dot', speed: 2, life: 0.4, size: 14, color: 'white', alpha: 0.4 });
        }
    },

    onCatchCard(fish) {
        setTimeout(() => {
            const card = document.querySelector('#result-overlay .result-card');
            const art = this.center(card && (card.querySelector('.fx-result-fish') || card.querySelector('.icon-circle')));
            if (!card || !art) return;
            const r = this.rankIdx(fish.rarity);
            const col = this.rankColor(fish.rarity);
            const pad = 26;
            const rect = { left: art.rect.left - pad, top: art.rect.top - pad, width: art.rect.width + pad * 2, height: art.rect.height + pad * 2 };
            this.glow(art.x, art.y, col, 140 + r * 30, 0.7, 0.55);
            this.twinkle(rect, 4 + r * 4, col, { span: 1 + r * 0.3 });
            if (r >= 3) this.ring(art.x, art.y, col, 40, 260, 0.6, 0.7);
            if (r >= 4) {
                // 下からきらきらが立ちのぼる
                const cr = card.getBoundingClientRect();
                for (let i = 0; i < 18; i++) {
                    this.add({ tex: 'dot', x: cr.left + Math.random() * cr.width, y: cr.bottom - 10, vy: -(1.5 + Math.random() * 2),
                        vx: (Math.random() - 0.5) * 0.6, life: 1.4 + Math.random(), size: 8 + Math.random() * 8, color: 'gold', delay: Math.random() * 1.2, fadeIn: 0.2 });
                }
            }
            // ヌシ（称号付き）: 金色の雨
            if (fish.hasTitle) this.goldRain(26);
            // 売値をカウントアップ
            this.countUp(card);
        }, 250);
    },

    // 「¥4,000」のような数字を 0 から数え上げる
    countUp(card, ms = 650) {
        if (this.reduced) return;
        const els = Array.from(card.querySelectorAll('*')).filter(el => el.children.length === 0 && /^[¥￥]\s?[\d,]+$/.test(el.textContent.trim()));
        els.forEach(el => {
            const text = el.textContent.trim();
            const target = parseInt(text.replace(/[^\d]/g, ''), 10);
            if (!(target > 0)) return;
            const prefix = text.match(/^[¥￥]\s?/)[0];
            const start = performance.now();
            const step = now => {
                const k = Math.min(1, (now - start) / ms);
                const v = Math.round(target * (1 - Math.pow(1 - k, 3)));
                el.textContent = prefix + v.toLocaleString();
                if (k < 1) requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        });
    },

    goldRain(n = 24) {
        for (let i = 0; i < n; i++) {
            this.add({ tex: Math.random() < 0.6 ? 'sparkle' : 'star', x: Math.random() * this.W, y: -20 - Math.random() * 60,
                vy: 2 + Math.random() * 2.5, vx: (Math.random() - 0.5) * 0.8, vr: 0.05, life: 2 + Math.random(),
                size: 14 + Math.random() * 18, color: 'gold', delay: Math.random() * 1.2, fadeIn: 0.1 });
        }
    },

    onWonderCard() {
        setTimeout(() => {
            const em = this.center(document.querySelector('#result-overlay .wonder-catch-emoji'));
            if (!em) return;
            this.add({ tex: 'twirl', x: em.x, y: em.y, size: 120, size1: 200, vr: 0.12, life: 0.9, color: 'purple', alpha: 0.9 });
            this.twinkle({ left: em.x - 80, top: em.y - 80, width: 160, height: 160 }, 12, 'pink', { span: 1 });
        }, 250);
    },
    onWonderResult() {
        setTimeout(() => {
            const em = this.center(document.querySelector('.wonder-overlay .wonder-emoji'));
            if (!em) return;
            this.add({ tex: 'magic', x: em.x, y: em.y, size: 90, size1: 240, vr: 0.04, life: 1, color: 'purple', alpha: 0.8 });
            this.burst(em.x, em.y, 16, { tex: 'sparkle', speed: 5, life: 0.9, size: 24, color: 'gold', drag: 0.06, vr: 0.2 });
        }, 150);
    },

    onBossRound() {
        const box = this.center(document.querySelector('#fishing-area .gauge-battle .boss-hp'));
        if (box) {
            this.ring(box.x, box.y, 'red', 30, 260, 0.5, 0.9);
            this.burst(box.x, box.y, 10, { tex: 'cross', speed: 5, life: 0.5, size: 22, color: 'red' });
        }
        this.shake(8, 300);
        this.sfx('round');
    },
    onBossThunder() {
        const bar = this.center(document.querySelector('#fishing-area .gauge-bar'));
        if (!bar) return;
        this.add({ tex: 'bolt', x: bar.x + (Math.random() - 0.5) * bar.rect.width * 0.6, y: bar.y - 40, size: 150, rot: Math.random() * 0.6 - 0.3, life: 0.3, color: 'blue', fadeIn: 0 });
        this.sfx('thunder');
    },
    onBossDefeat() {
        setTimeout(() => {
            const em = this.center(document.querySelector('#result-overlay .wonder-catch-emoji'));
            if (!em) return;
            this.glow(em.x, em.y, 'gold', 260, 0.9, 0.8);
            this.ring(em.x, em.y, 'gold', 40, 360, 0.7);
            this.burst(em.x, em.y, 30, { tex: 'sparkle', speed: 8, g: 0.12, life: 1.2, size: 28, color: 'gold', drag: 0.03, vr: 0.2 });
            this.goldRain(30);
            this.shake(9, 400);
        }, 250);
    },

    // 雷雨の稲光（空に稲妻）
    onLightning() {
        const sky = this.center(document.getElementById('world-sky'));
        if (!sky) return;
        this.add({ tex: 'bolt', x: sky.rect.left + sky.rect.width * (0.2 + Math.random() * 0.6), y: sky.rect.top + sky.rect.height * 0.45,
            size: 200, rot: Math.random() * 0.8 - 0.4, life: 0.35, color: 'white', fadeIn: 0 });
        this.sfx('thunder');
    },
    // 珍しい天気になった
    onRareWeather(id) {
        const sky = this.center(document.getElementById('world-sky'));
        if (!sky) return;
        const col = { sakura: 'pink', aurora: 'aurora', meteor: 'gold' }[id] || 'white';
        this.twinkle(sky.rect, 24, col, { span: 1.6, size: 30 });
        this.sfx('weather');
    },

    sfx(name) {
        if (typeof SoundManager !== 'undefined' && SoundManager.play) SoundManager.play(name);
    },

    // ========================================
    // 水面: 太陽・月の照り返し、雨の波紋（FxManager の水面ループから毎フレーム呼ばれる）
    // ========================================
    waterLayer(fx, ctx, W, H, t, horizon) {
        if (typeof WorldManager === 'undefined' || !WorldManager._wrapped) return;
        const band = WorldManager.getBand().id;
        const w = WorldManager.weatherId;

        // きらめきの色（FxManager の照り返しに使われる）
        fx.glintRGB = { morning: '255,215,170', day: '255,255,240', evening: '255,170,110', night: '210,225,255' }[band];
        fx.glintMul = ({ sunny: 1, cloudy: 0.5, rain: 0.15, storm: 0.05, fog: 0.2, snow: 0.35 }[w] ?? 0.8) * (band === 'night' ? 0.45 : 1);

        // 太陽・月の照り返しの柱
        const body = document.querySelector('#world-sky .ws-body');
        const scr = fx.screen();
        if (body && scr && !fx.reducedMotion) {
            const br = body.getBoundingClientRect();
            const sr = scr.getBoundingClientRect();
            const x = br.left - sr.left;
            const strength = ({ sunny: 1, cloudy: 0.45, rain: 0.12, storm: 0, fog: 0.18, snow: 0.3, sakura: 0.9, aurora: 0.7, meteor: 0.8 }[w] ?? 0.6)
                * (band === 'night' ? 0.55 : 1);
            if (strength > 0.03) {
                const rgb = { morning: '255,190,130', day: '255,250,215', evening: '255,140,80', night: '225,235,255' }[band];
                const depth = (H - horizon) * 0.55;
                // ぼんやりした光の帯（水平線で明るく、手前ほど広がって薄く）
                const gw = 70;
                const grad = ctx.createLinearGradient(0, horizon, 0, horizon + depth);
                grad.addColorStop(0, `rgba(${rgb},${0.28 * strength})`);
                grad.addColorStop(1, `rgba(${rgb},0)`);
                ctx.save();
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.moveTo(x - gw * 0.35, horizon);
                ctx.lineTo(x + gw * 0.35, horizon);
                ctx.lineTo(x + gw * 1.4, horizon + depth);
                ctx.lineTo(x - gw * 1.4, horizon + depth);
                ctx.closePath();
                ctx.filter = 'blur(10px)';
                ctx.fill();
                ctx.restore();
                ctx.lineCap = 'round';
                for (let i = 0; i < 22; i++) {
                    const k = i / 22;
                    const y = horizon + 3 + Math.pow(k, 1.4) * depth;
                    const wob = Math.sin(t * 2.4 + i * 1.7) * (3 + k * 10);
                    const half = (6 + k * 28) * (0.6 + 0.4 * Math.sin(t * 3.1 + i * 2.3));
                    const a = strength * (1 - k) * 0.85 * (0.6 + 0.4 * Math.sin(t * 4 + i));
                    if (a < 0.02) continue;
                    ctx.strokeStyle = `rgba(${rgb},${a})`;
                    ctx.lineWidth = 1.5 + k * 3;
                    ctx.beginPath();
                    ctx.moveTo(x + wob - half, y);
                    ctx.lineTo(x + wob + half, y);
                    ctx.stroke();
                }
            }
        }
        // オーロラの映りこみ
        if (w === 'aurora') {
            const g = ctx.createLinearGradient(0, horizon, 0, horizon + (H - horizon) * 0.4);
            g.addColorStop(0, `rgba(120,255,190,${0.12 + 0.05 * Math.sin(t)})`);
            g.addColorStop(1, 'rgba(120,255,190,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, horizon, W, (H - horizon) * 0.4);
        }

        // 雨: 水面のあちこちに小さな波紋
        const rate = { rain: 0.18, storm: 0.35 }[w] || 0;
        if (rate && Math.random() < rate) {
            const k = Math.random();
            fx.addRipple(Math.random() * W, horizon + 10 + Math.pow(k, 0.8) * (H - horizon - 10), 0.12 + k * 0.25, 0.5);
        }
    },

    // ========================================
    // 既存の処理への差し込み
    // ========================================
    after(obj, name, fn) {
        if (!obj || typeof obj[name] !== 'function') return;
        const orig = obj[name];
        const self = this;
        obj[name] = function (...args) {
            const r = orig.apply(this, args);
            try { fn.apply(self, args); } catch (e) { console.warn('VFX', name, e); }
            return r;
        };
    },
    before(obj, name, fn) {
        if (!obj || typeof obj[name] !== 'function') return;
        const orig = obj[name];
        const self = this;
        obj[name] = function (...args) {
            try { fn.apply(self, args); } catch (e) { console.warn('VFX', name, e); }
            return orig.apply(this, args);
        };
    },

    hook() {
        if (typeof UIManager !== 'undefined') {
            this.after(UIManager, 'showHit', function () { this.onHit(); });
            this.after(UIManager, 'showCatchSuccess', function (fish) { if (fish) this.onCatchCard(fish); });
        }
        if (typeof FishingGame !== 'undefined') {
            this.before(FishingGame, 'resolveCatch', function () {
                if (FishingGame.isProcessing) return;
                this.onJudge(UIManager.getGaugeZone(FishingGame.gaugePosition));
            });
        }
        if (typeof WonderManager !== 'undefined') {
            this.after(WonderManager, 'showCatchCard', function () { this.onWonderCard(); });
            this.after(WonderManager, 'showResult', function () { this.onWonderResult(); });
        }
        if (typeof BossManager !== 'undefined') {
            this.after(BossManager, 'onBattleStart', function (game) { if (game && game.battlePhase > 1) this.onBossRound(); });
            this.after(BossManager, 'flash', function () { this.onBossThunder(); });
            this.after(BossManager, 'showDefeatCard', function () { this.onBossDefeat(); });
        }
        if (typeof WorldManager !== 'undefined') {
            const self = this;
            const origTick = WorldManager.tickCast.bind(WorldManager);
            WorldManager.tickCast = function (...args) {
                const before = this.weatherId;
                const r = origTick(...args);
                const w = this.getWeather();
                if (this.weatherId !== before && w && w.rare) { try { self.onRareWeather(w.id); } catch (e) { /* 演出なしでOK */ } }
                return r;
            };
            const origCall = WorldManager.callWeather.bind(WorldManager);
            WorldManager.callWeather = function (id, casts) {
                const before = this.weatherId;
                const r = origCall(id, casts);
                const w = this.getWeatherById(id);
                if (r && before !== id && w && w.rare) { try { self.onRareWeather(id); } catch (e) { /* 演出なしでOK */ } }
                return r;
            };
        }
    }
};

if (typeof window !== 'undefined') {
    window.VfxManager = VfxManager;
}
