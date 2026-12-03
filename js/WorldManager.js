// ========================================
// 天気・ゲーム内時間・系統シナジー
// データ: data/worldData.js / 見た目: world.css
// ========================================
//
// ・時間帯は1投ごとに進む（朝→昼→夕→夜）。空の色・太陽/月・右上の表示でわかる
// ・天気は数投ごとに変わり、系統ごとの出やすさや効果が変わる
// ・スキルで天気/時間帯を固定したり、変わりやすさ・珍しい天気の出やすさを変えたりできる
// ・系統シナジー（系統コンボ・七色の網・つながり釣り・図鑑の知恵・いまの狙い目）の売値計算もここ
//
// 既存コードとのつなぎ目:
//   GameState.getEffectsByType … 時間帯/天気の効果を足す（WonderManager と同じやり方）
//   GameState.settleBait       … 1投ごとに時間と天気を進める
//   FishingGame.selectFish     … weightMult(fish) で系統の出やすさを掛ける
//   FishingGame.cast           … decorateFish(fish) で雷雨の引きの強さを掛ける
//   FishingGame.catchSuccess   … beforeNormalCatch(fish) で売値ボーナスを掛ける

const WorldManager = {
    SAVE_KEY: 'fishing_world_v1',

    bandIdx: 0,         // TIME_BANDS の番号
    bandCast: 0,        // 今の時間帯に入ってから何投したか
    day: 1,
    weatherId: 'sunny',
    weatherLeft: 6,     // 天気が変わるまでの投数
    weatherAge: 99,     // 天気が変わってから何投したか（雨上がり用）
    forced: null,       // ふしぎな釣果などで呼んだ天気 { id, left }
    focusKey: null,     // いまの狙い目の系統キー
    recentCats: [],     // 直近の釣果の系統キー（七色の網）
    lastCat: null,      // 直前に釣った系統（系統コンボ・つながり釣り）
    catStreak: 0,       // 同じ系統の連続数

    get config() { return GAME_DATA.WORLD_CONFIG; },
    get bands() { return GAME_DATA.TIME_BANDS || []; },
    get weathers() { return GAME_DATA.WEATHERS || []; },

    getBand() { return this.bands[this.bandIdx] || this.bands[0]; },
    getWeather() { return this.weathers.find(w => w.id === this.weatherId) || this.weathers[0]; },
    getWeatherById(id) { return this.weathers.find(w => w.id === id); },

    // 系統データ（data/catchItems.js）。もともとの魚は「魚」系統として扱う
    getCategoryKey(fish) {
        if (!fish || fish.isTreasure || fish.isWonder || fish.isBoss) return null;
        return fish.categoryKey || 'fish';
    },
    getCategoryInfo(key) {
        if (key === 'fish') return { name: '魚', emoji: '🐟' };
        const cats = (typeof CATCH_CATEGORIES !== 'undefined') ? CATCH_CATEGORIES : {};
        for (const name in cats) {
            if (cats[name].key === key) return { name, emoji: cats[name].emoji };
        }
        return { name: key, emoji: '❔' };
    },
    categoryLabel(key) {
        const c = this.getCategoryInfo(key);
        return `${c.emoji}${c.name}`;
    },

    // ========================================
    // 初期化（main.js から1回）
    // ========================================
    init() {
        if (this._wrapped || typeof GameState === 'undefined') return;
        this._wrapped = true;
        const self = this;

        // 時間帯・天気の効果を既存のスキル効果として足す
        const origEffects = GameState.getEffectsByType.bind(GameState);
        GameState.getEffectsByType = function (type) {
            const list = origEffects(type);
            if (self._suspend) return list;
            self._suspend = true;
            try { self.extraEffects(type).forEach(e => list.push(e)); }
            finally { self._suspend = false; }
            return list;
        };

        // 1投ごとに時間と天気を進める（成功・失敗とも）
        const origSettle = GameState.settleBait.bind(GameState);
        GameState.settleBait = function (isSuccess) {
            const r = origSettle(isSuccess);
            self.tickCast();
            return r;
        };

        // セーブ読み込み / 新規ゲーム
        const origInit = GameState.init.bind(GameState);
        GameState.init = function (saveData = null) {
            const r = origInit(saveData);
            if (saveData) self.load(); else self.reset();
            self.render();
            return r;
        };

        // スキルを付け外ししたら、右上の表示（固定の🔒・狙い目）をすぐ描き直す
        ['equipSkill', 'unequipSkill', 'applySkillSet'].forEach(name => {
            const orig = GameState[name] && GameState[name].bind(GameState);
            if (!orig) return;
            GameState[name] = function (...args) {
                const r = orig(...args);
                self.render();
                return r;
            };
        });

        // 画面を開いたときも、時間帯と天気の空で描き直す
        if (typeof UIManager !== 'undefined') {
            UIManager.updateSkyVisuals = function () { self.render(); };
            const origShowScreen = UIManager.showScreen && UIManager.showScreen.bind(UIManager);
            if (origShowScreen) {
                UIManager.showScreen = function (...args) {
                    const r = origShowScreen(...args);
                    self.render();
                    return r;
                };
            }
        }

        this.load();
        this.render();
    },

    // ========================================
    // セーブ
    // ========================================
    save() {
        try {
            localStorage.setItem(this.SAVE_KEY, JSON.stringify({
                bandIdx: this.bandIdx, bandCast: this.bandCast, day: this.day,
                weatherId: this.weatherId, weatherLeft: this.weatherLeft, weatherAge: this.weatherAge,
                forced: this.forced, focusKey: this.focusKey,
                recentCats: this.recentCats, lastCat: this.lastCat, catStreak: this.catStreak
            }));
        } catch (e) { console.warn('天気・時間のセーブに失敗', e); }
    },
    load() {
        this.reset(false);
        try {
            const raw = localStorage.getItem(this.SAVE_KEY);
            if (!raw) return;
            const d = JSON.parse(raw);
            if (d.bandIdx >= 0 && d.bandIdx < this.bands.length) this.bandIdx = d.bandIdx;
            this.bandCast = Math.max(0, d.bandCast || 0);
            this.day = d.day || 1;
            if (this.getWeatherById(d.weatherId)) this.weatherId = d.weatherId;
            this.weatherLeft = d.weatherLeft > 0 ? d.weatherLeft : this.rollDuration();
            this.weatherAge = d.weatherAge >= 0 ? d.weatherAge : 99;
            this.forced = d.forced && this.getWeatherById(d.forced.id) ? d.forced : null;
            this.focusKey = d.focusKey || this.rollFocus();
            this.recentCats = Array.isArray(d.recentCats) ? d.recentCats.slice(-this.config.recentSize) : [];
            this.lastCat = d.lastCat || null;
            this.catStreak = d.catStreak || 0;
        } catch (e) { console.warn('天気・時間の読み込みに失敗', e); }
    },
    reset(doSave = true) {
        this.bandIdx = 0;
        this.bandCast = 0;
        this.day = 1;
        this.weatherId = 'sunny';
        this.weatherLeft = this.rollDuration();
        this.weatherAge = 99;
        this.forced = null;
        this.focusKey = this.rollFocus();
        this.recentCats = [];
        this.lastCat = null;
        this.catStreak = 0;
        if (doSave) this.save();
    },

    // ========================================
    // スキル効果の読み取り
    // ========================================
    effects(type) {
        return (typeof GameState !== 'undefined' && GameState.getEffectsByType) ? GameState.getEffectsByType(type) : [];
    },
    sum(type, key = 'value') {
        return this.effects(type).reduce((s, e) => s + (e[key] || 0), 0);
    },

    // 天気の固定（てるてる坊主など）。複数あれば最初のもの
    getWeatherLock() {
        const e = this.effects('weather_lock')[0];
        return e ? e.weather : null;
    },
    // 時間帯の固定。band: 'night' など / 'freeze' は今の時間帯で止める（時よ止まれ）
    getTimeLock() {
        const e = this.effects('time_lock')[0];
        return e ? e.band : null;
    },

    // 1つの時間帯が続く投数（時の早回し・のんびり釣り）
    getBandLength() {
        const m = 1 + this.sum('time_speed');
        return Math.max(2, Math.round(this.config.castsPerBand * Math.max(0.25, m)));
    },

    // 天気が続く投数（移り気な空・天候安定）
    rollDuration(rng = Math.random) {
        const c = this.config || { weatherMin: 4, weatherMax: 8 };
        const base = c.weatherMin + Math.floor(rng() * (c.weatherMax - c.weatherMin + 1));
        const m = 1 + (this._wrapped ? this.sum('weather_change') : 0);
        return Math.max(1, Math.round(base * Math.max(0.2, m)));
    },

    // 今の時間帯で起こりうる天気と重み
    weatherPool(bandId) {
        const rareMult = 1 + (this._wrapped ? this.sum('rare_weather_boost') : 0);
        // 天気の巫女: 珍しい天気しか来ない
        const rareOnly = this._wrapped && this.effects('weather_shrine').length > 0;
        return this.weathers
            .filter(w => !w.bands || w.bands.includes(bandId))
            .filter(w => !rareOnly || w.rare)
            .map(w => {
                let weight = w.weight;
                if (w.bandWeight && w.bandWeight[bandId]) weight *= w.bandWeight[bandId];
                if (w.rare) weight *= rareMult;
                return { w, weight };
            });
    },
    rollWeather(rng = Math.random) {
        const pool = this.weatherPool(this.getBand().id);
        const total = pool.reduce((s, p) => s + p.weight, 0);
        let r = rng() * total;
        for (const p of pool) { r -= p.weight; if (r < 0) return p.w.id; }
        return pool.length ? pool[pool.length - 1].w.id : 'sunny';
    },

    // いまの狙い目: 種類が多めの系統（＋魚）からランダムに1つ
    focusCandidates() {
        const counts = { fish: 0 };
        (GAME_DATA.FISH || []).forEach(f => {
            const k = f.categoryKey || 'fish';
            counts[k] = (counts[k] || 0) + 1;
        });
        const min = (this.config && this.config.focusMinItems) || 5;
        return Object.keys(counts).filter(k => counts[k] >= min);
    },
    rollFocus(rng = Math.random) {
        const c = this.focusCandidates();
        if (!c.length) return 'fish';
        let pick = c[Math.floor(rng() * c.length)];
        if (pick === this.focusKey && c.length > 1) pick = c[(c.indexOf(pick) + 1) % c.length];
        return pick;
    },

    // ========================================
    // 1投ごとに進める
    // ========================================
    tickCast() {
        const msgs = [];

        // --- 時間帯 ---
        const lock = this.getTimeLock();
        if (lock && lock !== 'freeze') {
            const idx = this.bands.findIndex(b => b.id === lock);
            if (idx >= 0 && idx !== this.bandIdx) { this.setBand(idx); msgs.push(this.bandMessage()); }
        } else if (lock !== 'freeze') {
            this.bandCast++;
            if (this.bandCast >= this.getBandLength()) {
                this.setBand((this.bandIdx + 1) % this.bands.length);
                msgs.push(this.bandMessage());
            }
        }

        // --- 天気 ---
        this.weatherAge++;
        const before = this.weatherId;
        if (this.forced) {
            this.forced.left--;
            if (this.forced.left <= 0) {
                this.forced = null;
                this.changeWeather(this.getWeatherLock() || this.rollWeather());
            } else {
                this.weatherId = this.forced.id;
            }
        } else {
            const wLock = this.getWeatherLock();
            if (wLock) {
                if (this.weatherId !== wLock) this.changeWeather(wLock);
            } else {
                this.weatherLeft--;
                const w = this.getWeather();
                const allowed = !w.bands || w.bands.includes(this.getBand().id);
                if (this.weatherLeft <= 0 || !allowed) this.changeWeather(this.rollWeather());
            }
        }
        if (this.weatherId !== before) msgs.push(this.weatherMessage());

        this.save();
        this.render();
        if (msgs.length && typeof UIManager !== 'undefined' && UIManager.showMessage) {
            UIManager.showMessage(msgs.join('　'), 2200);
        }
        return msgs;
    },

    setBand(idx) {
        const wasNight = this.getBand().id === 'night';
        this.bandIdx = idx;
        this.bandCast = 0;
        if (wasNight && this.getBand().id === 'morning') this.day++;
        this.focusKey = this.rollFocus();
    },
    changeWeather(id) {
        if (id === this.weatherId) { this.weatherLeft = this.rollDuration(); return; }
        this.weatherId = id;
        this.weatherLeft = this.rollDuration();
        this.weatherAge = 0;
    },

    bandMessage() {
        const b = this.getBand();
        return `${b.emoji} ${b.name}になった`;
    },
    weatherMessage() {
        const w = this.getWeather();
        const words = {
            sunny: 'が晴れた', cloudy: 'がくもってきた', rain: '雨が降ってきた', storm: '雷が鳴りはじめた',
            fog: '霧が出てきた', snow: '雪が降ってきた', sakura: '桜吹雪が舞いはじめた！',
            aurora: 'オーロラが出た！', meteor: '流星群だ！！'
        };
        const t = words[w.id] || `${w.name}になった`;
        return `${this.weatherEmoji(w)} ${t.startsWith('が') ? '空' + t : t}`;
    },
    // 天気・時間帯のイラストアイコン（images/ui/icon_w_*.webp）。無いものは絵文字のまま
    ICON_IDS: ['morning', 'day', 'evening', 'night', 'sunny', 'cloudy', 'rain', 'storm', 'fog', 'snow', 'sakura', 'aurora', 'meteor'],
    weatherIconId(w = this.getWeather()) {
        return (w.id === 'sunny' && this.getBand().id === 'night') ? 'night' : w.id;
    },
    iconHtml(id, emoji) {
        if (!this.ICON_IDS.includes(id)) return `<span class="wp-emoji">${emoji}</span>`;
        return `<span class="wp-icon" style="background-image:url('images/ui/icon_w_${id}.webp')" aria-hidden="true"></span>`;
    },

    weatherEmoji(w = this.getWeather()) {
        return (this.getBand().id === 'night' && w.nightEmoji) ? w.nightEmoji : w.emoji;
    },

    // ふしぎな釣果などから: 天気を呼ぶ / 時間帯を変える
    callWeather(id, casts = 6) {
        if (!this.getWeatherById(id)) return false;
        const before = this.weatherId;
        this.forced = { id, left: casts };
        this.weatherId = id;
        if (before !== id) this.weatherAge = 0;
        this.save();
        this.render();
        return true;
    },
    callBand(id) {
        const idx = this.bands.findIndex(b => b.id === id);
        if (idx < 0) return false;
        this.setBand(idx);
        this.save();
        this.render();
        return true;
    },

    // ========================================
    // 効果
    // ========================================
    // 時間帯・天気・雨上がり・図鑑の知恵などから、type の効果を返す
    extraEffects(type) {
        const out = [];
        const band = this.getBand();
        const weather = this.getWeather();
        [band, weather].forEach(src => {
            (src && src.effects || []).forEach(e => { if (e.type === type) out.push({ ...e, fromWorld: true }); });
        });

        // 雨上がり: 天気が変わった直後の数投はレアが出やすい
        if (type === 'rare_boost' && this.weatherAge < this.config.afterRainCasts) {
            const v = this.sum('after_rain');
            if (v > 0) out.push({ type: 'rare_boost', value: v, fromWorld: true });
        }
        // 図鑑の知恵: 経験値（売値は beforeNormalCatch）
        if (type === 'xp_boost') {
            const v = this.getWisdomBonus();
            if (v > 0) out.push({ type: 'xp_boost', value: v, fromWorld: true });
        }
        return out;
    },

    // 同じランクの中での出やすさ（FishingGame.selectFish から）
    weightMult(fish) {
        const key = this.getCategoryKey(fish);
        if (!key) return 1;
        let m = 1;
        const band = this.getBand();
        const weather = this.getWeather();
        if (band && band.categoryWeights && band.categoryWeights[key]) m *= band.categoryWeights[key];
        if (weather && weather.categoryWeights && weather.categoryWeights[key]) m *= weather.categoryWeights[key];
        if (key === this.focusKey) {
            this.effects('focus_category').forEach(e => { m *= (e.weightMult || 1); });
        }
        // つながり釣り: 直前の釣果とつながる系統が寄ってくる（草を釣ると虫が来る）
        if (this.findLink(this.lastCat, key)) {
            this.effects('category_link').forEach(e => { m *= (e.weight || 1); });
        }
        return m;
    },

    // 釣る前の補正（雷雨は引きが強い）
    decorateFish(fish) {
        if (!fish || fish.isTreasure || fish.isWonder || fish.isBoss) return fish;
        const w = this.getWeather();
        if (w && w.powerMult && w.powerMult !== 1) {
            return { ...fish, power: Math.max(1, Math.round(fish.power * w.powerMult)) };
        }
        return fish;
    },

    // 図鑑の知恵: 登録数10種ごとのボーナス
    getWisdomBonus() {
        const per = this.sum('encyclopedia_wisdom', 'per10');
        if (per <= 0 || typeof GameState === 'undefined') return 0;
        const n = Object.values(GameState.encyclopedia || {}).filter(e => e && e.count > 0).length;
        return Math.floor(n / 10) * per;
    },

    // 釣った直後の売値補正（FishingGame.catchSuccess から）。表示用のメモを返す
    beforeNormalCatch(fish, rng = Math.random) {
        const notes = [];
        const key = this.getCategoryKey(fish);
        if (!fish || !key) return notes;

        let add = 0;     // 足し算のボーナス（+10% なら 0.1）
        let mult = 1;    // 掛け算のボーナス

        // 天気の売値（雷雨）
        const w = this.getWeather();
        if (w.priceMult && w.priceMult !== 1) {
            mult *= w.priceMult;
            notes.push(`${w.emoji}売値×${w.priceMult}`);
        }
        // 雨天決行: 雨・雷雨・霧・雪のとき
        if (w.bad) {
            const v = this.sum('bad_weather_price');
            if (v > 0) { add += v; notes.push(`☔雨天決行+${Math.round(v * 100)}%`); }
        }

        // 系統コンボ: 直近10回（今回を含む）で、今回と同じ系統を釣った数（万物の釣り人は、ちがう系統も半分として数える）
        const master = this.effects('category_master').length > 0;
        this.catStreak = (key === this.lastCat) ? this.catStreak + 1 : 1;
        const prev = this.recentCats.slice(-(this.config.recentSize - 1));
        const sameN = prev.filter(k => k === key).length;
        const same = 1 + sameN + (master ? Math.floor((prev.length - sameN) / 2) : 0);
        const combo = this.getCategoryComboBonus(same);
        if (combo > 0) {
            add += combo;
            if (same >= 2) notes.push(`🔗${master ? '系統' : this.categoryLabel(key)}×${same}+${Math.round(combo * 100)}%`);
        }

        // つながり釣り
        const link = this.findLink(this.lastCat, key);
        if (link) {
            const lm = this.effects('category_link').reduce((m, e) => m * (e.mult || 1), 1);
            if (lm > 1) { mult *= lm; notes.push(`⛓️${link[2]}！×${lm}`); }
        }

        // 七色の網（今回の釣果も含めて数える）
        this.recentCats.push(key);
        while (this.recentCats.length > this.config.recentSize) this.recentCats.shift();
        const rainbow = this.getRainbowBonus();
        if (rainbow > 0) {
            add += rainbow;
            if (this.distinctRecent() >= 5) notes.push(`🌈${this.distinctRecent()}系統+${Math.round(rainbow * 100)}%`);
        }

        // 図鑑の知恵
        const wisdom = this.getWisdomBonus();
        if (wisdom > 0) add += wisdom;

        // いまの狙い目
        if (key === this.focusKey) {
            const v = this.sum('focus_category', 'price');
            if (v > 0) { add += v; notes.push(`🎯狙い目+${Math.round(v * 100)}%`); }
        }

        this.lastCat = key;
        const total = (1 + add) * mult;
        if (total !== 1 && fish.price > 0) fish.price = Math.max(1, Math.floor(fish.price * total));
        this.save();
        this.render();
        return notes;
    },

    // same: 直近の釣果（今回を含む）のうち、今回と同じ系統の数
    getCategoryComboBonus(same) {
        let bonus = 0;
        this.effects('category_combo').forEach(e => {
            bonus += e.perStack * Math.min(Math.max(0, same), e.maxStacks);
        });
        return bonus;
    },
    distinctRecent() { return new Set(this.recentCats).size; },
    getRainbowBonus() {
        const per = this.sum('rainbow_net', 'perKind');
        return per > 0 ? per * this.distinctRecent() : 0;
    },
    findLink(prev, next) {
        if (!prev || !next) return null;
        return (GAME_DATA.CATEGORY_LINKS || []).find(l => l[0] === prev && l[1] === next) || null;
    },
    // 次に釣るとつながる系統（パネル表示用）
    nextLinks() {
        if (!this.lastCat) return [];
        return (GAME_DATA.CATEGORY_LINKS || []).filter(l => l[0] === this.lastCat).map(l => l[1]);
    },

    // ========================================
    // 見た目
    // ========================================
    // 一日の進み具合 0〜1（朝の始まり=0）
    dayProgress() {
        const len = this.getBandLength();
        return (this.bandIdx + Math.min(this.bandCast, len) / len) / this.bands.length;
    },

    // 空の色: 時間帯と天気で決まる（空の着せ替えは廃止）
    skyColors() {
        const band = this.getBand();
        let colors = band.sky;
        const gloomy = { cloudy: 0.25, rain: 0.45, storm: 0.6, fog: 0.35, snow: 0.3 }[this.weatherId] || 0;
        if (gloomy) colors = colors.map(c => this.mix(c, band.id === 'night' ? '#1a1d24' : '#7a8592', gloomy));
        return colors;
    },
    waterColors() {
        const id = this.getBand().id;
        let colors = {
            morning: ['#4aa8d8', '#0b5f8f'],
            day: ['#38bdf8', '#0c4a6e'],
            evening: ['#5a6fa8', '#1b2a52'],
            night: ['#1b2f5a', '#050b1f']
        }[id];
        const gloomy = { rain: 0.3, storm: 0.45, fog: 0.2, snow: 0.15 }[this.weatherId] || 0;
        if (gloomy) colors = colors.map(c => this.mix(c, '#2a3440', gloomy));
        return colors;
    },
    mix(a, b, t) {
        const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
        const x = p(a), y = p(b);
        return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
    },

    render() {
        if (typeof document === 'undefined' || !document.getElementById) return;
        const screen = document.getElementById('fishing-screen');
        if (!screen || !screen.querySelector) return;
        const band = this.getBand();
        const w = this.getWeather();
        if (!band || !w) return;

        const [skyTop, skyBottom] = this.skyColors();
        const [waterTop, waterDeep] = this.waterColors();
        screen.style.background = `linear-gradient(180deg, ${skyTop} 0%, ${skyBottom} 29%, ${waterTop} 31%, ${waterDeep} 100%)`;
        screen.dataset.band = band.id;
        screen.dataset.weather = w.id;
        if (typeof document !== 'undefined' && document.body) document.body.dataset.band = band.id;

        this.renderSky(screen, band, w);
        this.renderFx(screen, w);
        this.renderStatus(band, w);
    },

    ensureEl(parent, id, cls, before) {
        let el = document.getElementById(id);
        if (!el) {
            el = document.createElement('div');
            el.id = id;
            el.className = cls;
            el.setAttribute('aria-hidden', 'true');
            if (before && before.parentNode === parent) parent.insertBefore(el, before);
            else parent.insertBefore(el, parent.firstChild);
        }
        return el;
    },

    // 太陽・月・星・オーロラ・流れ星
    renderSky(screen, band, w) {
        const clouds = screen.querySelector('.sky-clouds');
        const sky = this.ensureEl(screen, 'world-sky', 'world-sky', clouds);
        if (!sky.dataset.built) {
            sky.innerHTML = `
                <div class="ws-stars"></div>
                <div class="ws-aurora"><span></span><span></span></div>
                <div class="ws-meteors"><i></i><i></i><i></i></div>
                <div class="ws-body"><div class="ws-sun"></div><div class="ws-moon"></div></div>`;
            sky.dataset.built = '1';
        }
        // 太陽は朝〜夕に左から右へ、月は夜に左から右へ弧を描く
        const p = this.dayProgress();
        const dayPart = 3 / 4;
        const isNight = band.id === 'night';
        const t = isNight ? (p - dayPart) / (1 - dayPart) : p / dayPart;
        // 左上のステータスと右上のボタンに隠れないよう、画面の中央寄りを通る
        const tt = Math.max(0, Math.min(1, t));
        const x = 44 + 28 * tt;
        const y = 80 - Math.sin(Math.PI * tt) * 62;
        const body = sky.querySelector('.ws-body');
        body.style.left = `${x}%`;
        body.style.top = `${y}%`;
        body.dataset.kind = isNight ? 'moon' : 'sun';
        body.dataset.band = band.id;
        sky.dataset.band = band.id;
        sky.dataset.weather = w.id;
        if (clouds) clouds.dataset.weather = w.id;
    },

    // 雨・雪・桜・霧・雷（画面全体。操作のじゃまをしない）
    renderFx(screen, w) {
        const rod = document.getElementById('rod-scene');
        const fx = this.ensureEl(screen, 'world-fx', 'world-fx', rod);
        if (fx.dataset.weather === w.id) return;
        fx.dataset.weather = w.id;
        let html = '';
        if (w.id === 'rain' || w.id === 'storm') html = '<div class="wf-rain"></div><div class="wf-rain wf-rain2"></div>';
        else if (w.id === 'snow') html = '<div class="wf-snow"></div><div class="wf-snow wf-snow2"></div>';
        else if (w.id === 'fog') html = '<div class="wf-fog"></div><div class="wf-fog wf-fog2"></div>';
        else if (w.id === 'sakura') {
            html = Array.from({ length: 14 }, (_, i) =>
                `<i class="wf-petal" style="left:${(i * 37) % 100}%;animation-delay:${-(i * 0.9) % 8}s;animation-duration:${6 + (i % 5)}s"></i>`).join('');
        }
        if (w.id === 'storm') html += '<div class="wf-flash"></div>';
        fx.innerHTML = html;
    },

    // 右上の「時間帯・天気」表示（タップで詳しく）
    renderStatus(band = this.getBand(), w = this.getWeather()) {
        const host = document.querySelector('#fishing-screen .floating-status-right');
        if (!host) return;
        let btn = document.getElementById('world-status');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'world-status';
            btn.className = 'world-pill';
            btn.addEventListener('click', e => { e.stopPropagation(); this.showPanel(); });
            ['pointerdown', 'touchstart'].forEach(ev => btn.addEventListener(ev, e => e.stopPropagation()));
            host.appendChild(btn);
        }
        const len = this.getBandLength();
        const left = Math.max(1, len - this.bandCast);
        const timeLock = this.getTimeLock();
        const wLock = this.forced ? 'call' : this.getWeatherLock();
        const focusOn = this.effects('focus_category').length > 0;
        btn.dataset.band = band.id;
        btn.innerHTML = `
            <span class="wp-row">${this.iconHtml(band.id, band.emoji)}<span class="wp-text">${band.name}</span>${timeLock ? '<span class="wp-lock">🔒</span>' : `<span class="wp-dots">${'●'.repeat(Math.min(left, 8))}</span>`}</span>
            <span class="wp-row">${this.iconHtml(this.weatherIconId(w), this.weatherEmoji(w))}<span class="wp-text">${w.name}</span>${wLock ? '<span class="wp-lock">🔒</span>' : ''}</span>
            ${focusOn ? `<span class="wp-row wp-focus">🎯${this.categoryLabel(this.focusKey)}</span>` : ''}`;
        btn.title = `${band.name}（あと${left}投） / ${w.name}`;
    },

    effectText(list) {
        return (list || []).map(e => {
            switch (e.type) {
                case 'wait_time_reduction': return `待ち時間-${Math.round(e.value * 100)}%`;
                case 'rare_boost': return `レア出現+${Math.round(e.value * 100)}%`;
                case 'title_boost': return `ヌシ(称号)×${e.value}`;
                case 'wonder_chance': return `ふしぎ出現+${Math.round(e.value * 100)}%`;
                case 'bait_save': return `餌が戻る+${Math.round(e.value * 100)}%`;
                case 'treasure_boost': return `宝箱+${Math.round(e.value * 100)}%`;
                default: return '';
            }
        }).filter(Boolean).join(' / ');
    },
    weightText(cw) {
        return Object.entries(cw || {}).sort((a, b) => b[1] - a[1])
            .map(([k, v]) => `${this.categoryLabel(k)}×${v}`).join('　');
    },

    showPanel() {
        if (typeof WonderManager !== 'undefined' && WonderManager.showing) return;
        const band = this.getBand();
        const w = this.getWeather();
        const len = this.getBandLength();
        const timeLock = this.getTimeLock();
        const wLock = this.getWeatherLock();
        const weatherLeft = this.forced ? `呼ばれた天気（あと${this.forced.left}投）`
            : wLock ? 'スキルで固定中' : `あと${this.weatherLeft}投くらい`;
        const nextBand = this.bands[(this.bandIdx + 1) % this.bands.length];
        const bandLeft = timeLock ? 'スキルで固定中' : `あと${Math.max(1, len - this.bandCast)}投で${nextBand.emoji}${nextBand.name}`;

        const synergy = [];
        if (this.lastCat) synergy.push(`直前の釣果: ${this.categoryLabel(this.lastCat)}`);
        if (this.effects('category_combo').length && this.recentCats.length) {
            const cnt = {};
            this.recentCats.forEach(k => { cnt[k] = (cnt[k] || 0) + 1; });
            const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${this.categoryLabel(k)}×${n}`).join(' ');
            synergy.push(`系統コンボ（直近${this.recentCats.length}回）: ${top}`);
        }
        const nl = this.nextLinks();
        if (nl.length && this.effects('category_link').length) synergy.push(`つながる系統: ${nl.map(k => this.categoryLabel(k)).join(' ')}`);
        if (this.effects('rainbow_net').length) synergy.push(`七色の網: 直近${this.recentCats.length}回で${this.distinctRecent()}系統`);
        const wisdom = this.getWisdomBonus();
        if (wisdom > 0) synergy.push(`図鑑の知恵: 売値・経験値+${Math.round(wisdom * 100)}%`);

        const bossBtn = (typeof BossManager !== 'undefined')
            ? `<button class="world-boss-btn">👹 ボス図鑑 ${BossManager.discoveredCount()}/${BossManager.items.length}</button>` : '';

        const html = `
            <h2 class="wonder-title">${band.emoji} ${this.day}日目の${band.name}</h2>
            <div class="world-sec">
                <div class="world-sec-head">${band.emoji} 時間帯: ${band.name}<span>${bandLeft}</span></div>
                <div class="world-sec-body">${band.note}</div>
                <div class="world-sec-weights">${this.weightText(band.categoryWeights)}</div>
            </div>
            <div class="world-sec">
                <div class="world-sec-head">${this.weatherEmoji(w)} 天気: ${w.name}<span>${weatherLeft}</span></div>
                <div class="world-sec-body">${w.note}${this.weatherAge < this.config.afterRainCasts && this.sum('after_rain') > 0 ? '<br>☔ 雨上がり効果中！' : ''}</div>
                <div class="world-sec-weights">${this.weightText(w.categoryWeights)}</div>
            </div>
            <div class="world-sec">
                <div class="world-sec-head">🎯 いまの狙い目: ${this.categoryLabel(this.focusKey)}</div>
                <div class="world-sec-body">${this.effects('focus_category').length ? 'スキル「いまの狙い目」で出やすく・高く売れる' : '「いまの狙い目」スキルを付けると出やすくなる'}（時間帯ごとに変わる）</div>
            </div>
            ${synergy.length ? `<div class="world-sec"><div class="world-sec-head">🔗 系統シナジー</div><div class="world-sec-body">${synergy.join('<br>')}</div></div>` : ''}
            ${bossBtn}
            <button class="wonder-close-btn">とじる</button>`;

        const ov = (typeof WonderManager !== 'undefined') ? WonderManager.openOverlay(html) : null;
        if (!ov) return;
        ov.classList.add('panel', 'world-panel');
        const close = () => { ov.remove(); WonderManager.showing = false; WonderManager.flush(); };
        ov.querySelector('.wonder-close-btn').addEventListener('click', close, { once: true });
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
        const bb = ov.querySelector('.world-boss-btn');
        if (bb) bb.addEventListener('click', e => { e.stopPropagation(); ov.remove(); WonderManager.showing = false; BossManager.showPanel(); });
    },

    // 雷雨のときの稲光（釣り画面にいるときだけ）
    startLightning() {
        if (this._lightningTimer || typeof window === 'undefined' || !window.setTimeout) return;
        const loop = () => {
            this._lightningTimer = setTimeout(loop, 6000 + Math.random() * 9000);
            if (this.weatherId !== 'storm') return;
            const flash = document.querySelector('#world-fx .wf-flash');
            if (!flash || typeof UIManager === 'undefined' || UIManager.currentScreen !== 'fishing') return;
            flash.classList.remove('on');
            void flash.offsetWidth;
            flash.classList.add('on');
            if (typeof VfxManager !== 'undefined') VfxManager.onLightning();
        };
        this._lightningTimer = setTimeout(loop, 5000);
    }
};

if (typeof window !== 'undefined') {
    window.WorldManager = WorldManager;
}
