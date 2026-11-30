// ========================================
// TreasureManager - いろいろな宝箱（data/chestData.js）
// ========================================
// - どの宝箱が出るかを決める（木・銀・金の段階 → その中から種類。時間帯・天気・竿で出やすさが変わる）
// - 宝箱ごとの中身の傾向（お金が多い、餌が多い、スキルの系統、天気を呼ぶ、呪い…）
// - 見つけた宝箱を記録して、初めての箱に NEW を付ける
// 呼び出し元: FishingGame.selectFish（rollChest）/ FishingGame.processTreasureChest（各フック）

const TreasureManager = {
    SAVE_KEY: 'fishing_chest_v1',
    found: {},          // { chestId: 回数 }

    get defs() { return (GAME_DATA && GAME_DATA.CHESTS) || []; },
    getDef(id) { return this.defs.find(d => d.id === id) || null; },

    load() {
        try { this.found = JSON.parse(localStorage.getItem(this.SAVE_KEY) || '{}') || {}; } catch (e) { this.found = {}; }
    },
    save() {
        try { localStorage.setItem(this.SAVE_KEY, JSON.stringify(this.found)); } catch (e) { /* 保存できなくても続ける */ }
    },
    init() {
        this.load();
        if (typeof GameState !== 'undefined' && GameState.init && !this._wrapped) {
            this._wrapped = true;
            const self = this;
            const origInit = GameState.init.bind(GameState);
            GameState.init = function (saveData = null) {
                const r = origInit(saveData);
                if (saveData) self.load(); else { self.found = {}; self.save(); }
                return r;
            };
        }
    },

    // 段階（WOOD / SILVER / GOLD）を決める
    rollTier(weights) {
        const total = Object.values(weights).reduce((a, b) => a + b, 0);
        let r = Math.random() * total;
        for (const k of ['WOOD', 'SILVER', 'GOLD']) {
            r -= (weights[k] || 0);
            if (r < 0) return k;
        }
        return 'GOLD';
    },

    // 種類ごとの出やすさ（時間帯・天気・竿の chest_lure）
    weightOf(def) {
        let w = def.weight || 1;
        if (def.when && typeof WorldManager !== 'undefined') {
            const band = WorldManager.getBand && WorldManager.getBand();
            const weather = WorldManager.getWeather && WorldManager.getWeather();
            if (band && def.when.band && def.when.band[band.id]) w *= def.when.band[band.id];
            if (weather && def.when.weather && def.when.weather[weather.id]) w *= def.when.weather[weather.id];
        }
        if (typeof GameState !== 'undefined') {
            GameState.getEffectsByType('chest_lure').forEach(e => { if (e.chest === def.id) w *= (e.value || 1); });
        }
        return w;
    },

    // 宝箱を1つ選んで、釣果のデータにして返す
    rollChest(tierWeights) {
        const weights = Object.assign({}, tierWeights);
        const magnet = typeof GameState !== 'undefined' && GameState.getEffectsByType('magnet').length > 0;
        if (magnet) weights.WOOD = 0;   // マグネット: 木の段階の箱は出ない
        const tier = this.rollTier(weights);
        const pool = this.defs.filter(d => d.tier === tier);
        let def = pool[0];
        if (pool.length) {
            const ws = pool.map(d => this.weightOf(d));
            let r = Math.random() * ws.reduce((a, b) => a + b, 0);
            for (let i = 0; i < pool.length; i++) { r -= ws[i]; if (r < 0) { def = pool[i]; break; } }
        }
        return this.toFish(def, tier);
    },

    toFish(def, tier) {
        const base = GAME_DATA.TREASURE_CONFIG.chestData[tier];
        return {
            id: `treasure_${def ? def.id : tier.toLowerCase()}`,
            name: def ? def.name : base.name,
            rarity: base.rarity,
            power: base.power,
            price: 0,
            icon: base.icon,
            description: def ? def.description : base.description,
            isTreasure: true,
            treasureType: tier,
            chestId: def ? def.id : null
        };
    },

    // ---------- 開けるときのフック（FishingGame.processTreasureChest） ----------

    // 開ける前: 見つけた記録と NEW、外れ（サメ・呪い）の判定
    beforeOpen(chest) {
        const def = this.getDef(chest.chestId);
        if (!def) return { def: null };
        const isNew = !this.found[def.id];
        this.found[def.id] = (this.found[def.id] || 0) + 1;
        this.save();
        chest.isNewChest = isNew;
        if (def.risk && Math.random() < def.risk.chance) {
            const results = [{ type: 'curse', name: def.risk.text }];
            if (def.risk.curseBait && GameState.baitStock > 0) {
                const lost = Math.max(1, Math.floor(GameState.baitStock * def.risk.curseBait));
                GameState.baitStock = Math.max(0, GameState.baitStock - lost);
                results.push({ type: 'curse', name: `🪱 餌 -${lost.toLocaleString()}` });
            }
            return { def, failed: true, results };
        }
        return { def };
    },

    mult(def, key) {
        return def && def.mult && typeof def.mult[key] === 'number' ? def.mult[key] : 1;
    },

    // スキルの抽選プール（系統の指定・段階アップ）
    skillPool(def, tier) {
        const t = Math.min(4, tier + ((def && def.skillTierUp) || 0));
        let pool = GAME_DATA.SKILLS.filter(s => s.tier === t);
        if (def && Array.isArray(def.skillGroups)) {
            const g = pool.filter(s => def.skillGroups.includes(s.group));
            if (g.length) pool = g;
        }
        return pool;
    },

    // 開けた後: 追加の中身（バフ・天気・ボス・手紙…）。表示用の結果を返す
    extras(def) {
        const out = [];
        if (!def) return out;
        const W = typeof WonderManager !== 'undefined' ? WonderManager : null;
        const give = (gifts) => {
            if (!W || !W.applyGifts) return;
            W.applyGifts(gifts).forEach(line => out.push({ type: 'extra', name: line }));
        };
        if (def.gifts) give(def.gifts);
        if (def.rareWeather) {
            const ids = ['sakura', 'aurora', 'meteor'].filter(id => {
                const w = typeof WorldManager !== 'undefined' && WorldManager.getWeatherById(id);
                const band = WorldManager.getBand && WorldManager.getBand();
                return w && (!w.bands || (band && w.bands.includes(band.id)));
            });
            if (ids.length) give([{ type: 'weather', id: ids[Math.floor(Math.random() * ids.length)], casts: 8 }]);
        }
        if (def.skipBand && typeof WorldManager !== 'undefined') {
            const next = (WorldManager.bandIdx + 1) % WorldManager.bands.length;
            give([{ type: 'band', id: WorldManager.bands[next].id }]);
        }
        if (def.bossChance && Math.random() < def.bossChance && typeof BossManager !== 'undefined') {
            const list = (GAME_DATA.BOSSES || []);
            if (list.length) give([{ type: 'boss', id: list[Math.floor(Math.random() * list.length)].id }]);
        }
        if (def.letters) {
            const letter = this.LETTERS[Math.floor(Math.random() * this.LETTERS.length)];
            out.push({ type: 'letter', name: `✉️「${letter.text}」` });
            give(letter.gifts);
        }
        return out;
    },

    // ボトルメールの手紙
    LETTERS: [
        { text: 'この地図の先に宝が眠っている…', gifts: [{ type: 'buff', buff: { name: '宝の地図', emoji: '🗺️', casts: 5, effects: [{ type: 'treasure_boost', value: 0.25 }] } }] },
        { text: 'おなかがすいたら、これを食べてね', gifts: [{ type: 'bait', casts: 8, min: 10 }] },
        { text: '晴れた日に読んでください。いいことがありますように', gifts: [{ type: 'fever', n: 2 }] },
        { text: '大物はいつも、あきらめた次の一投に来る', gifts: [{ type: 'buff', buff: { name: '大物の予感', emoji: '🎣', casts: 5, effects: [{ type: 'big_game_boost', value: 2 }] } }] },
        { text: '拾ってくれた人へ。少しだけどお礼です', gifts: [{ type: 'money', casts: 6, min: 300 }] },
        { text: 'ガチャはね、回すまで何が出るかわからないから楽しいの', gifts: [{ type: 'ticket', n: 1 }] }
    ],

    // ---------- 宝箱の一覧（戦績画面などで使う） ----------
    listHtml() {
        const label = GAME_DATA.CHEST_TIER_LABEL || {};
        return this.defs.map(d => {
            const n = this.found[d.id] || 0;
            return `<div class="chest-book-item ${n ? '' : 'unknown'}">
                <img src="images/chest/${d.id}_closed.webp" alt="" loading="lazy">
                <div class="chest-book-info">
                    <div class="chest-book-name">${n ? d.name : '？？？'}<span class="chest-book-tier tier-${d.tier}">${label[d.tier] || ''}</span></div>
                    <div class="chest-book-trend">${n ? d.trend : 'まだ見つけていない'}</div>
                </div>
                <div class="chest-book-count">${n ? `×${n}` : ''}</div>
            </div>`;
        }).join('');
    }
};

if (typeof window !== 'undefined') window.TreasureManager = TreasureManager;
