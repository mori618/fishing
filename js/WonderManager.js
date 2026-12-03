// ========================================
// ふしぎな釣果マネージャー
// 卵の孵化・来訪者・お守り・ランプなど「釣ると何かが起きるもの」を管理する
// データ: data/wonderItems.js
//
// 既存コードへの接続:
//  - GameState.getEffectsByType を包み、効果中のバフを既存スキル効果として足す
//  - GameState.settleBait を包み、1投ごとに残り回数を減らす
//  - GameState.init を包み、セーブの読み込み/新規リセットを行う
//  - UIManager.showIdle を包み、待ち行列のイベント（孵化など）を表示する
//  - FishingGame からは rollEncounter / onCaught / beforeNormalCatch / onFishCaught を呼ぶ
// ========================================

const WonderManager = {
    SAVE_KEY: 'fishing_wonder_save',

    // 保存される状態
    active: [],      // [{ uid, id, kind:'countdown'|'buff', unit, remaining, need, buff }]
    discovered: {},  // { wonderId: 釣った回数 }
    pieces: {},      // { collectId: 枚数 }
    recent: [],      // 最近釣った魚の値段（プレゼント額の基準。補正前の値）

    // 表示待ちのイベント
    queue: [],
    showing: false,
    _uid: 0,

    get config() { return GAME_DATA.WONDER_CONFIG; },
    get items() { return GAME_DATA.WONDER_ITEMS || []; },
    getItem(id) { return this.items.find(w => w.id === id); },

    // ========================================
    // 初期化（main.js から1回）
    // ========================================
    init() {
        if (this._wrapped || typeof GameState === 'undefined') return;
        this._wrapped = true;
        const self = this;

        // 効果中のバフを既存のスキル効果として足す
        const origEffects = GameState.getEffectsByType.bind(GameState);
        GameState.getEffectsByType = function (type) {
            const list = origEffects(type);
            if (self._suspend) return list;
            self.getActiveBuffs().forEach(b => {
                (b.effects || []).forEach(e => { if (e.type === type) list.push(e); });
            });
            return list;
        };

        // 1投ごとに残り回数を減らす（成功・失敗とも）
        const origSettle = GameState.settleBait.bind(GameState);
        GameState.settleBait = function (isSuccess) {
            const r = origSettle(isSuccess);
            self.tickCast();
            return r;
        };

        // セーブ読み込み / 新規ゲームでリセット
        const origInit = GameState.init.bind(GameState);
        GameState.init = function (saveData = null) {
            const r = origInit(saveData);
            if (saveData) self.load(); else self.reset();
            self.renderStatus();
            return r;
        };

        // 釣り画面が待機状態に戻ったら、たまったイベントを出す
        if (typeof UIManager !== 'undefined') {
            const origIdle = UIManager.showIdle.bind(UIManager);
            UIManager.showIdle = function (...args) {
                const r = origIdle(...args);
                self.renderStatus();
                // すぐ出す（遅らせると、連打で次の投げが先に始まってイベントが出ないままになる）
                self.flush();
                return r;
            };
        }
    },

    // ========================================
    // セーブ
    // ========================================
    save() {
        try {
            localStorage.setItem(this.SAVE_KEY, JSON.stringify({
                active: this.active, discovered: this.discovered, pieces: this.pieces, recent: this.recent, uid: this._uid
            }));
        } catch (e) { console.warn('ふしぎな釣果のセーブに失敗', e); }
    },
    load() {
        this.reset(false);
        try {
            const raw = localStorage.getItem(this.SAVE_KEY);
            if (!raw) return;
            const d = JSON.parse(raw);
            this.active = Array.isArray(d.active) ? d.active.filter(a => this.getItem(a.id) || a.kind === 'buff') : [];
            this.discovered = d.discovered || {};
            this.pieces = d.pieces || {};
            this.recent = Array.isArray(d.recent) ? d.recent.slice(-30) : [];
            this._uid = d.uid || this.active.length;
        } catch (e) { console.warn('ふしぎな釣果の読み込みに失敗', e); }
    },
    reset(doSave = true) {
        this.active = [];
        this.discovered = {};
        this.pieces = {};
        this.recent = [];
        this.queue = [];
        this._uid = 0;
        if (doSave) this.save();
    },

    // ========================================
    // 効果中のバフ（来訪者・呪いの効果も含む）
    // ========================================
    getActiveBuffs() {
        return this.active.map(a => a.buff).filter(Boolean);
    },
    getPriceMult() {
        // 呪い返し: 呪いの売値ダウンを、売値アップに変える
        const eater = this.sumEffect('curse_eater');
        return this.getActiveBuffs().reduce((m, b) => {
            if (b.curse && eater > 0 && (b.priceMult || 1) < 1) return m * (1 + eater);
            return m * (b.priceMult || 1);
        }, 1);
    },

    // スキル・天気の効果の合計（ふしぎ探知・孵化促進・大家族など）
    sumEffect(type, key = 'value') {
        if (typeof GameState === 'undefined' || !GameState.getEffectsByType) return 0;
        return GameState.getEffectsByType(type).reduce((s, e) => s + (e[key] || 0), 0);
    },
    maxCountdowns() {
        return this.config.maxCountdowns + this.sumEffect('big_family', 'slots');
    },

    // buff定義 → 実際に効く形（power_boost の rate を現在パワーから固定値へ）
    // ふしぎな釣果の効果を除いた素のパワー（効果の重ねがけで膨らまないように）
    basePower() {
        if (typeof GameState.getTotalPower !== 'function') return 10;
        this._suspend = true;
        try { return GameState.getTotalPower(); } finally { this._suspend = false; }
    },

    materializeBuff(def) {
        const effects = (def.effects || []).map(e => {
            if (e.type === 'power_boost' && e.rate) {
                const base = this.basePower();
                return { type: 'power_boost', value: Math.max(1, Math.ceil(base * e.rate)) };
            }
            return { ...e };
        });
        return { name: def.name, emoji: def.emoji, effects, priceMult: def.priceMult, highTier: !!def.highTier, curse: !!def.curse };
    },

    addBuff(def) {
        this.active.push({
            uid: ++this._uid, id: 'buff', kind: 'buff', unit: 'cast',
            remaining: def.casts, need: def.casts, buff: this.materializeBuff(def)
        });
    },

    // ========================================
    // 出現抽選（FishingGame.selectFish から）
    // ========================================
    rollEncounter() {
        if (!this.items.length) return null;

        // 天狗の羽団扇など: 効果中は毎回「上位ランク確定」
        if (this.getActiveBuffs().some(b => b.highTier)) {
            GameState.highTierGuaranteed = true;
        }

        if (this._forceNext) {
            const forced = this.getItem(this._forceNext);
            this._forceNext = null;
            if (forced) return this.makeCatch(forced);
        }

        // ふしぎ探知・霧・流星群で出やすくなる
        if (Math.random() >= this.config.baseChance + this.sumEffect('wonder_chance')) return null;

        const countdowns = this.active.filter(a => a.kind === 'countdown').length;
        const maxCd = this.maxCountdowns();
        const pieceWeight = 1 + this.sumEffect('piece_finder', 'weight');
        const pool = this.items.filter(w => {
            if (w.kind === 'countdown') {
                if (countdowns >= maxCd) return false;
                if (this.active.some(a => a.id === w.id)) return false; // 同じ来訪者・卵は同時に1つまで
            }
            return true;
        });
        if (!pool.length) return null;

        // 餌を多く使うほどレアなふしぎが出やすい
        const tier = (typeof GameState.getActiveBaitTier === 'function') ? GameState.getActiveBaitTier() : null;
        const rankIdx = tier ? (tier.effectiveRank || 0) : 0;
        const growth = this.config.rarityGrowthPerBaitRank || {};
        const weightOf = w => {
            const base = (w.weight || this.config.rarityWeight[w.rarity] || 10) * (w.kind === 'collect' ? pieceWeight : 1);
            return Math.max(base * 0.2, base * (1 + (growth[w.rarity] || 0) * rankIdx));
        };
        let r = Math.random() * pool.reduce((s, w) => s + weightOf(w), 0);
        let pick = pool[0];
        for (const w of pool) { r -= weightOf(w); if (r < 0) { pick = w; break; } }

        // 上位確定フラグは今回使わずに残す（ふしぎ枠で消費しない）
        return this.makeCatch(pick);
    },

    makeCatch(w) {
        const player = this.basePower();
        const rate = this.config.powerRate[w.rarity] || 0.5;
        return {
            id: w.id,
            name: w.name,
            rarity: w.rarity,
            power: Math.max(3, Math.floor(player * rate)),
            price: 0,
            weight: 10,
            icon: 'auto_awesome',
            emoji: w.emoji,
            description: w.catchText,
            isWonder: true
        };
    },

    // デバッグ用: 次の一投で指定のふしぎな釣果を釣る（例: WonderManager.debugNext('wonder_dragon_egg')）
    debugNext(id) { this._forceNext = id; return this.getItem(id) ? 'OK' : 'not found'; },

    // ========================================
    // ふしぎな釣果を釣った（FishingGame.catchSuccess から）
    // ========================================
    onCaught(fish, onClose) {
        const w = this.getItem(fish.id);
        if (!w) { onClose && onClose(); return; }

        const isNew = !this.discovered[w.id];
        this.discovered[w.id] = (this.discovered[w.id] || 0) + 1;

        GameState.addExp(Math.max(1, Math.floor(fish.power)));

        let note = '';
        if (w.kind === 'countdown') {
            // 孵化促進: カウントダウンが短くなる（呪いも早く解ける）
            const need = Math.max(1, Math.round(w.need * (1 - Math.min(0.8, this.sumEffect('hatch_speed')))));
            this.active.push({
                uid: ++this._uid, id: w.id, kind: 'countdown', unit: w.unit,
                remaining: need, need: need,
                buff: w.while ? this.materializeBuff(w.while) : null
            });
            note = w.unit === 'fish' ? `🥚 あと 魚${need}匹` : `⏱ あと ${need}回`;
        } else if (w.kind === 'buff') {
            this.addBuff(w.buff);
            note = `${w.buff.emoji} ${w.buff.name}（${w.buff.casts}回）`;
        } else if (w.kind === 'collect') {
            note = this.addPiece(w.id);
        } else if (w.kind === 'instant') {
            this.queue.push({ item: w, result: w.result });
            note = '何かが起きそう…！';
        }
        // 釣った瞬間に起きること（雷様の太鼓で雷雨になる など）
        if (w.onCatch) {
            const extra = this.applyGifts(w.onCatch);
            if (extra.length) note = note ? `${note}<br>${extra.join('<br>')}` : extra.join('<br>');
        }
        this.save();

        this.showCatchCard(w, fish, note, isNew, onClose);
        if (typeof MissionManager !== 'undefined') MissionManager.checkMission('wonder_caught', { wonderId: w.id });
        console.log(`✨ ふしぎな釣果: ${w.name} (${w.kind})`);
    },

    // 欠片集め: そろうのに必要な数が減る（最低2枚）
    pieceNeed(w) {
        return Math.max(2, w.need - this.sumEffect('piece_finder'));
    },
    addPiece(id) {
        const w = this.getItem(id);
        if (!w) return '';
        const need = this.pieceNeed(w);
        this.pieces[id] = (this.pieces[id] || 0) + 1;
        if (this.pieces[id] >= need) {
            this.pieces[id] -= need;
            this.queue.push({ item: w, result: w.result });
            return `${w.emoji} ${need}/${need} そろった！`;
        }
        return `${w.emoji} ${this.pieces[id]}/${need}`;
    },

    // ========================================
    // 通常の魚を釣ったとき
    // ========================================
    // 売値補正（招き猫・呪いなど）を釣果に反映
    beforeNormalCatch(fish) {
        if (fish && fish.price > 0 && !fish.isTreasure) {
            this.recent.push(fish.price);
            if (this.recent.length > 30) this.recent.shift();
        }
        const m = this.getPriceMult();
        if (m !== 1 && fish && fish.price > 0) {
            fish.price = Math.max(1, Math.floor(fish.price * m));
        }
        return m;
    },

    // 釣った匹数ぶん卵の残りを減らす
    onFishCaught(count = 1) {
        let changed = false;
        this.active.forEach(a => {
            if (a.kind === 'countdown' && a.unit === 'fish' && a.remaining > 0) {
                a.remaining = Math.max(0, a.remaining - count);
                changed = true;
            }
        });
        if (changed) this.resolveFinished();
    },

    // 1投ごと（settleBait の後）
    tickCast() {
        let changed = false;
        this.active.forEach(a => {
            if (a.unit === 'cast' && a.remaining > 0) {
                a.remaining--;
                changed = true;
            }
        });
        if (changed) this.resolveFinished();
    },

    resolveFinished() {
        const done = this.active.filter(a => a.remaining <= 0);
        this.active = this.active.filter(a => a.remaining > 0);
        done.forEach(a => {
            if (a.kind === 'countdown') {
                const w = this.getItem(a.id);
                if (w) this.queue.push({ item: w, result: w.result });
                // 召喚士: 孵る・去るたびにフィーバーゲージ
                const fever = this.sumEffect('summoner');
                if (fever > 0 && typeof GameState.progressFever === 'function') {
                    for (let i = 0; i < fever; i++) GameState.progressFever(true);
                    if (typeof UIManager !== 'undefined' && UIManager.updateFeverVisuals) UIManager.updateFeverVisuals();
                }
            } else if (a.kind === 'buff' && a.buff && a.need > 1) {
                if (typeof UIManager !== 'undefined') UIManager.showMessage(`${a.buff.emoji} ${a.buff.name}の効果が切れた`, 1800);
            }
        });
        this.save();
        this.renderStatus();
    },

    // ========================================
    // プレゼント
    // ========================================
    // 「1投あたりの稼ぎ」の目安: 最近釣った魚の値段の中央値（ヌシなどの外れ値に強い）
    // 記録が少ないうちは、いまの餌の使用数での期待値を使う
    incomePerCast() {
        const cfg = this.config;
        if (this.recent.length >= 5) {
            const a = [...this.recent].sort((x, y) => x - y);
            return Math.max(cfg.minIncomePerCast, a[a.length >> 1]);
        }
        return Math.max(cfg.minIncomePerCast, this.expectedPriceForBait(GameState.baitUseCount || 0));
    },
    expectedPriceForBait(count) {
        const tier = (typeof GameState.getBaitTier === 'function') ? GameState.getBaitTier(count) : null;
        if (!tier) return this.config.minIncomePerCast;
        const tot = Object.values(tier.weights).reduce((s, v) => s + v, 0);
        let ev = 0;
        for (const r in tier.weights) {
            const pool = GAME_DATA.FISH.filter(f => f.rarity === r);
            const tw = pool.reduce((s, f) => s + (f.weight || 1), 0);
            if (!tw) continue;
            ev += tier.weights[r] / tot * pool.reduce((s, f) => s + f.price * (f.weight || 1), 0) / tw;
        }
        return ev;
    },
    // お金: casts 投ぶんの稼ぎ（最低 min）
    giftMoney(g) {
        const mult = 1 + this.sumEffect('big_family', 'giftMult');   // 大家族
        return Math.floor(Math.max(g.min || 0, (g.casts || 0) * this.incomePerCast()) * mult);
    },
    // 餌: casts 投ぶん（いまの使用数×投数。最低 min）
    giftBait(g) {
        return Math.max(g.min || 0, (g.casts || 0) * Math.max(1, GameState.baitUseCount || 0));
    },
    // 経験値: 次のランクまでに必要な量の levels 倍
    giftExp(g) {
        const need = (typeof GameState.getNextRankExp === 'function') ? GameState.getNextRankExp() : 100;
        return Math.max(10, Math.floor(need * (g.levels || 0)));
    },

    // gifts を実行して、表示用の文字列配列を返す
    applyGifts(gifts) {
        const lines = [];
        (gifts || []).forEach(g => {
            switch (g.type) {
                case 'money': {
                    const amt = this.giftMoney(g);
                    GameState.addMoney(amt);
                    lines.push(`💰 ${amt.toLocaleString()} G`);
                    break;
                }
                case 'exp': {
                    const amt = this.giftExp(g);
                    GameState.addExp(amt);
                    lines.push(`🆙 経験値 ${amt.toLocaleString()}`);
                    break;
                }
                case 'ticket':
                    GameState.gachaTickets = (GameState.gachaTickets || 0) + g.n;
                    lines.push(`🎫 ガチャチケ ×${g.n}`);
                    break;
                case 'bait': {
                    const n = this.giftBait(g);
                    GameState.baitStock = (typeof GameState.clampBaitStock === 'function')
                        ? GameState.clampBaitStock(GameState.baitStock + n)
                        : GameState.baitStock + n;
                    lines.push(`🪱 餌 ×${n}`);
                    break;
                }
                case 'fever': {
                    let started = false;
                    for (let i = 0; i < g.n; i++) {
                        const res = GameState.progressFever(true);
                        if (res && res.message === 'start') started = true;
                    }
                    if (typeof UIManager !== 'undefined' && UIManager.updateFeverVisuals) UIManager.updateFeverVisuals();
                    lines.push(started ? '🔥 フィーバー突入！' : `🔥 フィーバーゲージ +${g.n}`);
                    break;
                }
                case 'skill': {
                    const tier = Array.isArray(g.tiers)
                        ? g.tiers[Math.min((typeof RodManager !== 'undefined' ? RodManager.rank() : (GameState.rodRankIndex || 0)), g.tiers.length - 1)]
                        : g.tier;
                    const s = this.randomSkill(tier);
                    if (s) {
                        GameState.skillInventory[s.id] = (GameState.skillInventory[s.id] || 0) + 1;
                        lines.push(`📜 スキル「${s.name}」`);
                    }
                    break;
                }
                case 'buff':
                    this.addBuff(g.buff);
                    lines.push(`${g.buff.emoji} ${g.buff.name}（${g.buff.casts}回）`);
                    break;
                case 'piece':
                    lines.push(`🗺️ ${this.getItem(g.id) ? this.getItem(g.id).name : '欠片'} ${this.addPiece(g.id)}`);
                    break;
                case 'weather': {
                    // 天気を呼ぶ（js/WorldManager.js）
                    if (typeof WorldManager !== 'undefined' && WorldManager.callWeather(g.id, g.casts || 6)) {
                        const wd = WorldManager.getWeatherById(g.id);
                        lines.push(`${wd.emoji} ${wd.name}を呼んだ（${g.casts || 6}投）`);
                    }
                    break;
                }
                case 'band': {
                    if (typeof WorldManager !== 'undefined' && WorldManager.callBand(g.id)) {
                        const b = WorldManager.getBand();
                        lines.push(`${b.emoji} ${b.name}になった`);
                    }
                    break;
                }
                case 'boss': {
                    // 次の一投でボスが来る（js/BossManager.js）
                    if (typeof BossManager !== 'undefined') {
                        const b = BossManager.summon(g.id);
                        if (b) lines.push(`👹 次の一投で${b.name}が来る…！`);
                    }
                    break;
                }
                case 'wonder': {
                    const w = this.getItem(g.id);
                    if (w) {
                        this.discovered[w.id] = (this.discovered[w.id] || 0) + 1;
                        this.queue.unshift({ item: w, result: w.result });
                        lines.push(`${w.emoji} ${w.name}`);
                    }
                    break;
                }
            }
        });
        if (typeof SaveManager !== 'undefined') SaveManager.save(GameState);
        this.save();
        if (typeof UIManager !== 'undefined') {
            if (UIManager.updateStatus) UIManager.updateStatus();
            if (UIManager.updateBaitInfo) UIManager.updateBaitInfo();
        }
        return lines;
    },

    randomSkill(tier) {
        const all = (GAME_DATA.SKILLS || []).filter(s => s.tier === tier);
        const pool = all.length ? all : (GAME_DATA.SKILLS || []).filter(s => s.tier >= 1);
        return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    },

    // ========================================
    // イベント表示
    // ========================================
    flush() {
        if (this.showing || !this.queue.length) return;
        if (typeof UIManager !== 'undefined' && UIManager.currentScreen !== 'fishing') return;
        if (typeof FishingGame !== 'undefined' && FishingGame.state !== 'idle') return;

        const ev = this.queue.shift();
        const res = ev.result || {};
        if (res.choice) {
            this.showChoice(ev.item, res.choice);
        } else if (res.outcomes) {
            const total = res.outcomes.reduce((s, o) => s + (o.w || 1), 0);
            let r = Math.random() * total;
            let pick = res.outcomes[0];
            for (const o of res.outcomes) { r -= (o.w || 1); if (r < 0) { pick = o; break; } }
            this.showResult(ev.item, pick);
        } else {
            this.showResult(ev.item, res);
        }
    },

    openOverlay(html) {
        this.showing = true;
        const ov = document.createElement('div');
        ov.className = 'wonder-overlay';
        ov.innerHTML = `<div class="wonder-card">${html}</div>`;
        // 釣り画面のタップ（キャスト）に伝わらないようにする
        ['pointerdown', 'click', 'touchstart'].forEach(ev => ov.addEventListener(ev, e => e.stopPropagation()));
        document.body.appendChild(ov);
        return ov;
    },
    closeOverlay(ov) {
        ov.classList.add('closing');
        setTimeout(() => {
            ov.remove();
            this.showing = false;
            this.renderStatus();
            this.flush();
        }, 200);
    },

    giftsHtml(lines) {
        if (!lines.length) return '';
        return `<div class="wonder-gifts"><div class="wonder-gifts-title">プレゼント</div>${lines.map(l => `<div class="wonder-gift">${l}</div>`).join('')}</div>`;
    },

    showResult(item, res) {
        const lines = this.applyGifts(res.gifts);
        const ov = this.openOverlay(`
            <div class="wonder-from">${item.emoji} ${item.name}</div>
            <div class="wonder-emoji wonder-pop">${item.resultImage && typeof Art !== 'undefined' ? Art.img(res === item.result ? item.resultImage : item.image, 'wonder-art') : (res.emoji || item.emoji)}</div>
            <h2 class="wonder-title">${res.title || ''}</h2>
            <p class="wonder-text">${res.text || ''}</p>
            ${this.giftsHtml(lines)}
            <div class="tap-hint">TAP TO CLOSE</div>
        `);
        if (typeof SoundManager !== 'undefined' && SoundManager.play) { try { SoundManager.play('success', { rarity: item.rarity }); } catch (e) { /* 無音でOK */ } }
        if (typeof FxManager !== 'undefined' && FxManager.confetti && lines.length) {
            try { FxManager.confetti(ov.querySelector('.wonder-card'), 30); } catch (e) { /* 演出なしでOK */ }
        }
        setTimeout(() => ov.addEventListener('click', () => this.closeOverlay(ov), { once: true }), 400);
    },

    showChoice(item, choice) {
        const ov = this.openOverlay(`
            <div class="wonder-from">${item.emoji} ${item.name}</div>
            <div class="wonder-emoji wonder-pop">${item.image && typeof Art !== 'undefined' ? Art.img(item.image, 'wonder-art') : item.emoji}</div>
            <p class="wonder-text wonder-prompt">${choice.prompt}</p>
            <div class="wonder-choices">
                ${choice.options.map((o, i) => `<button class="wonder-choice-btn" data-i="${i}">${o.label}</button>`).join('')}
            </div>
        `);
        ov.querySelectorAll('.wonder-choice-btn').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const opt = choice.options[Number(btn.dataset.i)];
                ov.remove();
                this.showing = false;
                this.showResult(item, opt);
            }, { once: true });
        });
    },

    // 釣り上げたときのカード（#fishing-area 内。既存の結果カードと同じ閉じ方）
    showCatchCard(w, fish, note, isNew, onClose) {
        const area = document.getElementById('fishing-area');
        if (!area || typeof UIManager === 'undefined') { onClose && onClose(); return; }
        if (UIManager.updateRodView) UIManager.updateRodView('success');
        area.innerHTML = `
            <div class="result-overlay success" id="result-overlay">
                <div class="result-card rarity-${w.rarity} wonder-catch-card">
                    <div class="card-header">${isNew ? 'NEW! ふしぎな釣果' : 'ふしぎな釣果'}</div>
                    <div class="result-animation">
                        <div class="icon-circle rarity-${w.rarity}">
                            <span class="wonder-catch-emoji">${w.image && typeof Art !== 'undefined' ? Art.img(w.image, 'wonder-catch-art') : w.emoji}</span>
                            <div class="rarity-glow"></div>
                        </div>
                    </div>
                    <div class="result-content">
                        <div class="rank-display">
                            <span class="rank-label">RANK</span>
                            <span class="rank-char rarity-${w.rarity}">${w.rarity}</span>
                        </div>
                        <h2 class="fish-name">${w.name}</h2>
                        <p class="wonder-catch-text">${w.catchText || ''}</p>
                        ${note ? `<div class="wonder-catch-note">${note}</div>` : ''}
                    </div>
                    <div class="tap-hint">TAP TO CLOSE</div>
                </div>
            </div>`;
        if (typeof FxManager !== 'undefined') {
            try {
                FxManager.setFocus && FxManager.setFocus(false);
                FxManager.stopFishShadow && FxManager.stopFishShadow();
                FxManager.sound && FxManager.sound('success', { rarity: w.rarity });
                const card = area.querySelector('.result-card');
                if (card && FxManager.confetti && (w.rarity === 'A' || w.rarity === 'S')) FxManager.confetti(card, 24);
            } catch (e) { /* 演出なしでOK */ }
        }
        if (typeof SoundManager !== 'undefined' && SoundManager.stopReel) SoundManager.stopReel();
        UIManager.setupResultOverlayClose(onClose);
        this.renderStatus();
    },

    // ========================================
    // 釣り画面の「ふしぎ」ボタンと一覧
    // ========================================
    renderStatus() {
        const host = document.querySelector('#fishing-screen .floating-status-left');
        if (!host) return;
        let btn = document.getElementById('wonder-status');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'wonder-status';
            btn.className = 'status-pill wonder-pill';
            btn.addEventListener('click', e => { e.stopPropagation(); this.showPanel(); });
            const mission = host.querySelector('#mission-display');
            host.insertBefore(btn, mission || null);
        }
        const found = Object.keys(this.discovered).length;
        if (!found && !this.active.length) { btn.style.display = 'none'; return; }
        btn.style.display = '';
        const chips = this.active.slice(0, 4).map(a => {
            const emoji = a.kind === 'countdown' ? (this.getItem(a.id) || {}).emoji : a.buff.emoji;
            return `<span class="wonder-chip${a.buff && a.buff.curse ? ' curse' : ''}">${emoji}${a.remaining}</span>`;
        }).join('');
        btn.innerHTML = `<span class="status-icon"><span class="material-icons">auto_awesome</span></span>
            <span class="status-value wonder-chips">${chips || `${found}/${this.items.length}`}</span>`;
    },

    showPanel() {
        const activeHtml = this.active.length ? this.active.map(a => {
            const w = a.kind === 'countdown' ? this.getItem(a.id) : null;
            const emoji = w ? w.emoji : a.buff.emoji;
            const name = w ? w.name : a.buff.name;
            const unit = a.unit === 'fish' ? `魚あと${a.remaining}匹` : `あと${a.remaining}回`;
            const sub = a.buff && a.kind === 'countdown' ? `（${a.buff.name}）` : '';
            return `<div class="wonder-row${a.buff && a.buff.curse ? ' curse' : ''}"><span class="wonder-row-emoji">${w && w.image && typeof Art !== 'undefined' ? Art.img(w.image, 'em-img') : emoji}</span><span class="wonder-row-name">${name}${sub}</span><span class="wonder-row-count">${unit}</span></div>`;
        }).join('') : '<div class="wonder-empty">いまは何もない</div>';

        const pieceHtml = Object.entries(this.pieces).filter(([, n]) => n > 0).map(([id, n]) => {
            const w = this.getItem(id);
            return w ? `<div class="wonder-row"><span class="wonder-row-emoji">${w.image && typeof Art !== 'undefined' ? Art.img(w.image, 'em-img') : w.emoji}</span><span class="wonder-row-name">${w.name}</span><span class="wonder-row-count">${n}/${this.pieceNeed(w)}</span></div>` : '';
        }).join('');

        const book = this.items.map(w => {
            const got = this.discovered[w.id];
            return `<div class="wonder-book-cell${got ? '' : ' unknown'} rarity-${w.rarity}" title="${got ? w.name : '？？？'}">
                <span class="wonder-book-emoji">${got ? (w.image && typeof Art !== 'undefined' ? Art.img(w.image, 'wonder-book-art') : w.emoji) : '？'}</span>
                <span class="wonder-book-name">${got ? w.name : '？？？'}</span></div>`;
        }).join('');
        const found = Object.keys(this.discovered).length;

        const ov = this.openOverlay(`
            <h2 class="wonder-title">✨ ふしぎな釣果</h2>
            <div class="wonder-section-title">育てているもの・効果</div>
            <div class="wonder-list">${activeHtml}${pieceHtml}</div>
            <div class="wonder-section-title">ふしぎ図鑑 ${found}/${this.items.length}</div>
            <div class="wonder-book">${book}</div>
            <button class="wonder-close-btn">とじる</button>
        `);
        ov.classList.add('panel');
        const close = () => { ov.remove(); this.showing = false; this.flush(); };
        ov.querySelector('.wonder-close-btn').addEventListener('click', close, { once: true });
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
    }
};

if (typeof window !== 'undefined') {
    window.WonderManager = WonderManager;
}
