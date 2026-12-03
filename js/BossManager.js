// ========================================
// ボス（天気・時間帯がそろうと現れる大物）
// データ: data/worldData.js の BOSSES / BOSS_CONFIG
// ========================================
//
// ・天気か時間帯が合うと出現候補になり、両方そろうと出やすさ3倍
// ・何ラウンドもゲージを止める必要があり、ボスごとにゲージのしかけ（ギミック）がある
// ・逃げられてもペナルティなし。釣るとお金・チケット・スキルがもらえる
//
// 既存コードとのつなぎ目（FishingGame）:
//   selectFish        … rollEncounter()
//   hit               … ヒット受付時間を延ばす
//   startGaugeBattle  … onBattleStart(game, redZoneWidth) → 赤ゾーンの幅を返す
//   animateGauge      … onFrame(game, dtFrames, now)
//   resolveCatch      … adjustCatchRate(zone, rate)
//   catchSuccess      … onDefeated(fish, onClose)
//   catchFailed       … onEscaped(fish)

const BossManager = {
    SAVE_KEY: 'fishing_boss_v1',

    record: {},       // { bossId: { seen, caught } }
    cooldown: 0,

    get config() { return GAME_DATA.BOSS_CONFIG; },
    get items() { return GAME_DATA.BOSSES || []; },
    getItem(id) { return this.items.find(b => b.id === id); },

    init() {
        if (this._wrapped || typeof GameState === 'undefined') return;
        this._wrapped = true;
        const self = this;

        const origSettle = GameState.settleBait.bind(GameState);
        GameState.settleBait = function (isSuccess) {
            const r = origSettle(isSuccess);
            if (self.cooldown > 0) self.cooldown--;
            return r;
        };
        const origInit = GameState.init.bind(GameState);
        GameState.init = function (saveData = null) {
            const r = origInit(saveData);
            if (saveData) self.load(); else self.reset();
            return r;
        };
        this.load();
    },

    save() {
        try { localStorage.setItem(this.SAVE_KEY, JSON.stringify({ record: this.record, cooldown: this.cooldown })); }
        catch (e) { console.warn('ボスのセーブに失敗', e); }
    },
    load() {
        this.reset(false);
        try {
            const raw = localStorage.getItem(this.SAVE_KEY);
            if (!raw) return;
            const d = JSON.parse(raw);
            this.record = d.record || {};
            this.cooldown = d.cooldown || 0;
        } catch (e) { console.warn('ボスの読み込みに失敗', e); }
    },
    reset(doSave = true) {
        this.record = {};
        this.cooldown = 0;
        this._forceNext = null;
        if (doSave) this.save();
    },

    discoveredCount() { return Object.values(this.record).filter(r => r.seen).length; },

    // ========================================
    // 出現
    // ========================================
    // 今の天気・時間帯で出やすいボスと重み
    candidates() {
        if (typeof WorldManager === 'undefined') return [];
        const wId = WorldManager.weatherId;
        const bId = WorldManager.getBand().id;
        return this.items.map(b => {
            const wm = b.weather.includes(wId);
            const tm = b.time.includes(bId);
            let weight = 0;
            if (wm && tm) weight = 3;
            else if (wm && !b.time.length) weight = 2;   // 時間帯を問わないボスは天気だけで出やすい
            else if (wm || tm) weight = 1;
            return { boss: b, weight };
        }).filter(c => c.weight > 0);
    },

    getChance() {
        const lure = (GameState.getEffectsByType ? GameState.getEffectsByType('boss_lure') : [])
            .reduce((s, e) => s + (e.value || 0), 0);
        return this.config.baseChance * (1 + lure);
    },

    rollEncounter(rng = Math.random) {
        if (this._forceNext) {
            const b = this.getItem(this._forceNext);
            this._forceNext = null;
            if (b) return this.makeCatch(b);
        }
        if (!this.items.length || this.cooldown > 0) return null;
        if ((GameState.rank || 1) < this.config.minRank) return null;
        const cands = this.candidates();
        if (!cands.length) return null;
        const best = Math.max(...cands.map(c => c.weight));
        if (rng() >= this.getChance() * best) return null;

        let r = rng() * cands.reduce((s, c) => s + c.weight, 0);
        let pick = cands[0].boss;
        for (const c of cands) { r -= c.weight; if (r < 0) { pick = c.boss; break; } }
        return this.makeCatch(pick);
    },

    // 次の一投でボスを呼ぶ（ふしぎな釣果・デバッグ用）
    summon(id) {
        const b = id ? this.getItem(id) : this.items[Math.floor(Math.random() * this.items.length)];
        if (!b) return false;
        this._forceNext = b.id;
        return b;
    },
    debugNext(id) { return this.summon(id) ? 'OK' : 'not found'; },

    basePower() {
        if (typeof WonderManager !== 'undefined' && WonderManager.basePower) return WonderManager.basePower();
        return GameState.getTotalPower ? GameState.getTotalPower() : 10;
    },

    makeCatch(b) {
        this.cooldown = this.config.cooldown;
        const rec = this.record[b.id] || (this.record[b.id] = { seen: 0, caught: 0 });
        rec.seen++;
        this.save();
        return {
            id: b.id, bossId: b.id,
            name: b.name, emoji: b.emoji,
            rarity: 'S',
            power: Math.max(10, Math.round(this.basePower() * b.powerRate)),
            price: 0, weight: 1,
            icon: 'warning',
            description: b.appear,
            rounds: b.rounds,
            isBoss: true
        };
    },

    // 待機中の予告メッセージ
    omen(fish) {
        const b = this.getItem(fish.bossId);
        return b ? `⚠️ 巨大な影が近づいてくる…！ ${b.emoji}` : '⚠️ 巨大な影が…！';
    },

    // ========================================
    // ゲージバトル
    // ========================================
    onBattleStart(game, redZoneWidth) {
        const fish = game.currentFish;
        const b = this.getItem(fish.bossId);
        if (!b) return redZoneWidth;
        const round = game.battlePhase || 1;
        const st = this.battle = {
            boss: b, round, rounds: b.rounds,
            center: 50, centerDir: 1, nextFlip: 0, burstUntil: 0, nextBurst: 0,
            blinkUntil: 0, nextBlink: 0, freezeUntil: 0, nextThunder: 0
        };
        const has = g => b.gimmicks.includes(g);

        // 赤ゾーンは少し広めから（何ラウンドもあるので）
        let width = Math.min(34, redZoneWidth * 1.25);
        if (has('shrink')) width *= Math.pow(0.78, round - 1);
        width = Math.max(6, width);
        if (has('teleport') && round > 1) st.center = 22 + Math.random() * 56;
        if (has('moving')) st.center = 30 + Math.random() * 40;

        if (typeof UIManager !== 'undefined') {
            UIManager.zoneCenter = st.center;
            if (UIManager.showGaugeBattle) UIManager.showGaugeBattle(fish, width);
            this.decorateGauge(st);
        }
        return width;
    },

    decorateGauge(st) {
        if (typeof document === 'undefined') return;
        const box = document.querySelector('#fishing-area .gauge-battle');
        if (!box) return;
        box.classList.add('boss-battle');
        const title = box.querySelector('.gauge-battle-title');
        if (title) title.innerHTML = `ボス戦！ <span class="boss-name">${st.boss.name}</span>`;
        // ボスの姿をゲージの上に大きく出す
        if (st.boss.image && !box.querySelector('.boss-portrait')) {
            const pic = document.createElement('img');
            pic.className = 'boss-portrait';
            pic.src = st.boss.image;
            pic.alt = st.boss.name;
            if (title && title.parentNode === box) box.insertBefore(pic, title); else if (box.appendChild) box.appendChild(pic);
        }
        const hp = document.createElement('div');
        hp.className = 'boss-hp';
        hp.innerHTML = Array.from({ length: st.rounds }, (_, i) =>
            `<span class="boss-hp-pip${i < st.round - 1 ? ' done' : ''}"></span>`).join('');
        const gc = box.querySelector('.gauge-container');
        if (gc && gc.parentNode === box) box.insertBefore(hp, gc); else if (box.appendChild) box.appendChild(hp);
        const tags = { teleport: '赤ゾーンが移動', moving: '赤ゾーンが動く', reverse: '急に向きが変わる', burst: '急加速する', blink: '針が消える', shrink: '赤ゾーンが縮む', thunder: '雷で止まる' };
        const ins = box.querySelector('.gauge-instruction');
        if (ins) ins.textContent = `${st.round}/${st.rounds}ラウンド・${st.boss.gimmicks.map(g => tags[g]).join('・')}！`;
    },

    // 毎フレーム: ギミックを動かす（dt は60fps換算のフレーム数）
    onFrame(game, dt, now) {
        const st = this.battle;
        if (!st || !game.currentFish || !game.currentFish.isBoss) return;
        const b = st.boss;
        const has = g => b.gimmicks.includes(g);
        if (typeof now !== 'number') now = Date.now();

        // 雷: 一瞬止まる（止まっている間は動きを戻す）
        if (has('thunder')) {
            if (!st.nextThunder) st.nextThunder = now + 900 + Math.random() * 1400;
            if (now >= st.nextThunder) {
                st.freezeUntil = now + 260;
                st.nextThunder = now + 1300 + Math.random() * 1800;
                this.flash();
            }
            if (now < st.freezeUntil) {
                game.gaugePosition -= game.gaugeSpeed * game.gaugeDirection * dt;
            }
        }
        // 急加速: 余分に進める
        if (has('burst')) {
            if (!st.nextBurst) st.nextBurst = now + 700 + Math.random() * 1200;
            if (now >= st.nextBurst) { st.burstUntil = now + 380; st.nextBurst = now + 1400 + Math.random() * 1600; }
            if (now < st.burstUntil) game.gaugePosition += game.gaugeSpeed * game.gaugeDirection * dt * 1.3;
        }
        // 急な方向転換
        if (has('reverse')) {
            if (!st.nextFlip) st.nextFlip = now + 600 + Math.random() * 900;
            if (now >= st.nextFlip) { game.gaugeDirection *= -1; st.nextFlip = now + 700 + Math.random() * 1100; }
        }
        game.gaugePosition = Math.max(0, Math.min(100, game.gaugePosition));

        // 赤ゾーンが動く
        if (has('moving') && typeof UIManager !== 'undefined') {
            st.center += 0.35 * st.centerDir * dt;
            const half = (UIManager.redZoneWidth || 10) / 2 + (UIManager.greenZoneWidth || 10);
            if (st.center > 100 - half) { st.center = 100 - half; st.centerDir = -1; }
            if (st.center < half) { st.center = half; st.centerDir = 1; }
            UIManager.zoneCenter = st.center;
            if (UIManager.layoutGaugeZones) UIManager.layoutGaugeZones();
        }
        // 針が消える
        if (has('blink') && typeof document !== 'undefined') {
            if (!st.nextBlink) st.nextBlink = now + 800 + Math.random() * 900;
            if (now >= st.nextBlink) { st.blinkUntil = now + 450 + Math.random() * 250; st.nextBlink = now + 1300 + Math.random() * 1200; }
            const ind = document.getElementById('gauge-indicator');
            if (ind) ind.classList.toggle('boss-hidden', now < st.blinkUntil);
        }
    },

    flash() {
        if (typeof document === 'undefined') return;
        const box = document.querySelector('#fishing-area .gauge-battle');
        if (box) { box.classList.remove('boss-flash'); void box.offsetWidth; box.classList.add('boss-flash'); }
    },

    adjustCatchRate(zone, rate, bonus = 0) {
        const base = this.config.catchRate[zone] || 0;
        return Math.min(1, base + bonus);
    },

    // 次のラウンドへ（FishingGame.resolveCatch から）
    nextRoundMessage(fish, round) {
        const b = this.getItem(fish.bossId);
        const left = (fish.rounds || 1) - round + 1;
        return `${b ? b.emoji : ''} ${fish.name}はまだ暴れている！ あと${left}回！`;
    },

    endBattle() {
        this.battle = null;
        if (typeof UIManager !== 'undefined') UIManager.zoneCenter = 50;
    },

    // ========================================
    // 結果
    // ========================================
    onEscaped(fish) {
        this.endBattle();
        if (typeof UIManager !== 'undefined' && UIManager.showMessage) {
            UIManager.showMessage(`${fish.emoji || ''} ${fish.name}は深みへ帰っていった…（ペナルティなし）`, 2600);
        }
    },

    rewardMoney(b) {
        const per = (typeof WonderManager !== 'undefined' && WonderManager.incomePerCast) ? WonderManager.incomePerCast() : 100;
        return Math.floor(per * b.reward.casts);
    },

    onDefeated(fish, onClose) {
        this.endBattle();
        const b = this.getItem(fish.bossId);
        if (!b) { onClose && onClose(); return; }
        const rec = this.record[b.id] || (this.record[b.id] = { seen: 1, caught: 0 });
        const first = !rec.caught;
        rec.caught++;
        this.save();

        // ごほうび（初めて釣ったときはお金とチケットが2倍）
        const lines = [];
        const money = this.rewardMoney(b) * (first ? 2 : 1);
        GameState.addMoney(money);
        lines.push(`💰 ${money.toLocaleString()} G`);
        const tickets = b.reward.tickets * (first ? 2 : 1);
        GameState.gachaTickets = (GameState.gachaTickets || 0) + tickets;
        lines.push(`🎫 ガチャチケ ×${tickets}`);
        const tiers = b.reward.skillTiers;
        const tier = tiers[Math.min((typeof RodManager !== 'undefined' ? RodManager.rank() : (GameState.rodRankIndex || 0)), tiers.length - 1)];
        const pool = (GAME_DATA.SKILLS || []).filter(s => s.tier === tier);
        if (pool.length) {
            const s = pool[Math.floor(Math.random() * pool.length)];
            GameState.skillInventory[s.id] = (GameState.skillInventory[s.id] || 0) + 1;
            lines.push(`📜 スキル「${s.name}」`);
        }
        GameState.addExp(Math.max(10, Math.floor(fish.power * 2)));
        GameState.totalFishCaught = (GameState.totalFishCaught || 0) + 1;
        if (typeof SaveManager !== 'undefined') SaveManager.save(GameState);
        if (typeof UIManager !== 'undefined' && UIManager.updateStatus) UIManager.updateStatus();
        if (typeof MissionManager !== 'undefined') MissionManager.checkMission('boss_caught', { bossId: b.id });

        this.showDefeatCard(b, lines, first, onClose);
        console.log(`👹 ボスを釣り上げた: ${b.name}`);
    },

    showDefeatCard(b, lines, first, onClose) {
        const area = (typeof document !== 'undefined') ? document.getElementById('fishing-area') : null;
        if (!area || typeof UIManager === 'undefined') { onClose && onClose(); return; }
        if (UIManager.updateRodView) UIManager.updateRodView('success');
        area.innerHTML = `
            <div class="result-overlay success" id="result-overlay">
                <div class="result-card rarity-S wonder-catch-card boss-catch-card">
                    <div class="card-header">${first ? 'NEW! ボスを釣り上げた！' : 'ボスを釣り上げた！'}</div>
                    <div class="result-animation">
                        <div class="icon-circle rarity-S">
                            <span class="wonder-catch-emoji">${b.image && typeof Art !== 'undefined' ? Art.img(b.image, 'wonder-catch-art boss-catch-art') : b.emoji}</span>
                            <div class="rarity-glow"></div>
                        </div>
                    </div>
                    <div class="result-content">
                        <h2 class="fish-name">${b.name}</h2>
                        <p class="wonder-catch-text">${b.defeat}</p>
                        <div class="wonder-gifts"><div class="wonder-gifts-title">${first ? 'はじめてのごほうび（2倍）' : 'ごほうび'}</div>${lines.map(l => `<div class="wonder-gift">${l}</div>`).join('')}</div>
                    </div>
                    <div class="tap-hint">TAP TO CLOSE</div>
                </div>
            </div>`;
        if (typeof FxManager !== 'undefined') {
            try {
                // ステータス表示を薄くしたまま（ごほうびカードが縦に長いので重ならないように）。閉じると showIdle で戻る
                FxManager.setFocus && FxManager.setFocus(true);
                FxManager.stopFishShadow && FxManager.stopFishShadow();
                FxManager.sound && FxManager.sound('success', { rarity: 'S' });
                const card = area.querySelector('.result-card');
                if (card && FxManager.confetti) FxManager.confetti(card, 40);
            } catch (e) { /* 演出なしでOK */ }
        }
        if (typeof SoundManager !== 'undefined' && SoundManager.stopReel) SoundManager.stopReel();
        UIManager.setupResultOverlayClose(onClose);
    },

    // ボス図鑑
    showPanel() {
        if (typeof WonderManager === 'undefined') return;
        const wName = id => { const w = WorldManager.getWeatherById(id); return w ? `${w.emoji}${w.name}` : id; };
        const tName = id => { const t = (GAME_DATA.TIME_BANDS || []).find(x => x.id === id); return t ? `${t.emoji}${t.name}` : id; };
        const rows = this.items.map(b => {
            const r = this.record[b.id] || {};
            const cond = `${b.weather.map(wName).join('・')}${b.time.length ? ' × ' + b.time.map(tName).join('・') : ''}`;
            if (!r.seen) {
                return `<div class="wonder-row boss-row unknown"><span class="wonder-row-emoji">？</span><span class="wonder-row-name">？？？<small>${b.hint}</small></span><span class="wonder-row-count"></span></div>`;
            }
            return `<div class="wonder-row boss-row"><span class="wonder-row-emoji">${b.image && typeof Art !== 'undefined' ? Art.img(b.image, 'em-img') : b.emoji}</span><span class="wonder-row-name">${b.name}<small>${cond}</small></span><span class="wonder-row-count">${r.caught ? `👑${r.caught}` : '逃した'}</span></div>`;
        }).join('');
        const lock = (GameState.rank || 1) < this.config.minRank ? `<div class="wonder-empty">ランク${this.config.minRank}から現れるようになる</div>` : '';
        const ov = WonderManager.openOverlay(`
            <h2 class="wonder-title">👹 ボス図鑑 ${this.discoveredCount()}/${this.items.length}</h2>
            ${lock}
            <div class="wonder-list">${rows}</div>
            <button class="wonder-close-btn">とじる</button>`);
        ov.classList.add('panel');
        const close = () => { ov.remove(); WonderManager.showing = false; WonderManager.flush(); };
        ov.querySelector('.wonder-close-btn').addEventListener('click', close, { once: true });
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
    }
};

if (typeof window !== 'undefined') {
    window.BossManager = BossManager;
}
