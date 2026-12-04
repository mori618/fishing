// ========================================
// たい焼きマネージャー（特別枠）
// データ: data/taiyakiData.js　画像: images/taiyaki/
//
// - 1投ごとに「たい焼き枠」を抽選（FishingGame.selectFish から rollEncounter）
// - 釣ったら効果（gifts）を WonderManager.applyGifts で実行し、図鑑に記録
// - 頭（25）→ 胴（26, 何個でも）→ しっぽ（27）で「連結たい焼き」が完成
//   頭を持っている間は、何を釣っても必ず胴かしっぽ（FishingGame.selectFish → rollLinkPart）。
//   頭を持っていないと胴・しっぽは釣れない
// - 全種そろうと onComplete()（何が起きるかはあとで決める）
//
// 効果の型（スキル・竿・一時効果から GameState.getEffectsByType で読む）
//   taiyaki_chance   { value }  … 出現率 +value
//   taiyaki_gift     { value }  … お金・餌・経験値のプレゼント +value（0.3 = +30%）
//   taiyaki_body     { value }  … 頭を持っている間、胴が釣れる確率 +value（もとは bodyRate）
//   taiyaki_link_bonus { value } … 連結たい焼きのごほうびを胴 value つぶん多く数える
//   taiyaki_encore   { value }  … value の確率で効果がもう一度
//   taiyaki_new_lure { value }  … 図鑑にまだないたい焼きが value 倍出やすい
// ========================================

const TaiyakiManager = {
    SAVE_KEY: 'fishing_taiyaki_save',
    ICON_EMOJI: '🥮', // 一時効果の表示用。画面では js/ArtManager.js がたい焼きの絵に置きかえる

    // 保存される状態
    discovered: {},   // { taiyakiId: 釣った数 }
    chain: null,      // つなぎ中 { body: 胴の数 }。頭がないときは null
    bestLink: 0,      // 連結たい焼きの最長（胴の数）
    links: 0,         // 連結たい焼きを完成させた回数
    completed: false, // 全種そろったか

    get config() { return GAME_DATA.TAIYAKI_CONFIG; },
    get items() { return GAME_DATA.TAIYAKI_ITEMS || []; },
    getItem(id) { return this.items.find(t => t.id === id); },
    byPart(part) { return this.items.find(t => t.part === part); },

    // ========================================
    // 初期化（main.js から1回）
    // ========================================
    init() {
        if (this._wrapped || typeof GameState === 'undefined') return;
        this._wrapped = true;
        const self = this;
        const origInit = GameState.init.bind(GameState);
        GameState.init = function (saveData = null) {
            const r = origInit(saveData);
            if (saveData) self.load(); else self.reset();
            self.renderStatus();
            return r;
        };
        if (typeof UIManager !== 'undefined') {
            const origIdle = UIManager.showIdle.bind(UIManager);
            UIManager.showIdle = function (...args) {
                const r = origIdle(...args);
                self.renderStatus();
                return r;
            };
        }
    },

    save() {
        try {
            localStorage.setItem(this.SAVE_KEY, JSON.stringify({
                discovered: this.discovered, chain: this.chain, bestLink: this.bestLink, links: this.links, completed: this.completed
            }));
        } catch (e) { console.warn('たい焼きのセーブに失敗', e); }
    },
    load() {
        this.reset(false);
        try {
            const raw = localStorage.getItem(this.SAVE_KEY);
            if (!raw) return;
            const d = JSON.parse(raw);
            this.discovered = d.discovered || {};
            this.chain = d.chain && typeof d.chain.body === 'number' ? d.chain : null;
            this.bestLink = d.bestLink || 0;
            this.links = d.links || 0;
            this.completed = !!d.completed;
        } catch (e) { console.warn('たい焼きの読み込みに失敗', e); }
    },
    reset(doSave = true) {
        this.discovered = {};
        this.chain = null;
        this.bestLink = 0;
        this.links = 0;
        this.completed = false;
        if (doSave) this.save();
    },

    sumEffect(type) {
        if (typeof GameState === 'undefined') return 0;
        return GameState.getEffectsByType(type).reduce((s, e) => s + (e.value || 0), 0);
    },
    productEffect(type) {
        if (typeof GameState === 'undefined') return 1;
        return GameState.getEffectsByType(type).reduce((m, e) => m * (e.value || 1), 1);
    },
    foundCount() { return this.items.filter(t => this.discovered[t.id]).length; },

    // ========================================
    // 出現抽選（FishingGame.selectFish から）
    // ========================================
    chance() {
        return this.config.baseChance + this.sumEffect('taiyaki_chance');
    },
    // 頭を持っている間に胴が釣れる確率（残りはしっぽ）
    bodyRate() {
        return Math.min(this.config.bodyRateMax, this.config.bodyRate + this.sumEffect('taiyaki_body'));
    },
    // つなぎ中の一投：必ず胴かしっぽ
    rollLinkPart() {
        if (this._forceNext) {
            const forced = this.getItem(this._forceNext);
            this._forceNext = null;
            if (forced) return this.makeCatch(forced);
        }
        return this.makeCatch(this.byPart(Math.random() < this.bodyRate() ? 'body' : 'tail'));
    },
    // 釣れる候補: 頭を持っている間は胴・しっぽだけ。持っていないときは胴・しっぽ以外
    pool() {
        const linkPart = t => t.part === 'body' || t.part === 'tail';
        return this.items.filter(t => this.chain ? linkPart(t) : !linkPart(t));
    },
    weightOf(t) {
        let w = this.config.rarityWeight[t.rarity] || 10;
        if (!this.discovered[t.id]) w *= this.productEffect('taiyaki_new_lure');
        return w;
    },
    rollEncounter() {
        if (!this.items.length) return null;
        if (this._forceNext) {
            const forced = this.getItem(this._forceNext);
            this._forceNext = null;
            if (forced) return this.makeCatch(forced);
        }
        if (Math.random() >= this.chance()) return null;
        const pool = this.pool();
        if (!pool.length) return null;
        let r = Math.random() * pool.reduce((s, t) => s + this.weightOf(t), 0);
        let pick = pool[0];
        for (const t of pool) { r -= this.weightOf(t); if (r < 0) { pick = t; break; } }
        return this.makeCatch(pick);
    },
    makeCatch(t) {
        const player = (typeof WonderManager !== 'undefined') ? WonderManager.basePower() : 10;
        const rate = this.config.powerRate[t.rarity] || 0.4;
        return {
            id: t.id,
            name: t.name,
            rarity: t.rarity,
            power: Math.max(3, Math.floor(player * rate)),
            price: 0,
            weight: 10,
            icon: 'bakery_dining',
            image: t.image,
            description: t.text,
            isWonder: true,   // 系統コンボなどの対象外にする（js/WorldManager.js）
            isTaiyaki: true
        };
    },
    // デバッグ: 次の一投で必ずこのたい焼き（例: TaiyakiManager.debugNext('taiyaki_25')）
    debugNext(id) { this._forceNext = id; return this.getItem(id) ? 'OK' : 'not found'; },

    // ========================================
    // 釣り上げたとき（FishingGame.handleSuccess から）
    // ========================================
    onCaught(fish, onClose) {
        const t = this.getItem(fish.id);
        if (!t) { onClose && onClose(); return; }

        const isNew = !this.discovered[t.id];
        this.discovered[t.id] = (this.discovered[t.id] || 0) + 1;
        GameState.addExp(Math.max(1, Math.floor(fish.power)));

        let note = '';
        let lines = [];
        let linkDone = null;
        if (t.part) {
            const r = this.handlePart(t);
            note = r.note;
            lines = r.lines;
            linkDone = r.linkDone;
        } else {
            lines = this.give(t.gifts);
            // おかわり: もう一度
            if (Math.random() < this.sumEffect('taiyaki_encore')) {
                lines = lines.concat(['おかわり！ もう一度'], this.give(t.gifts));
            }
        }
        this.save();

        this.showCatchCard(t, note, lines, isNew, linkDone, () => {
            if (!this.completed && this.foundCount() >= this.items.length) {
                this.completed = true;
                this.save();
                this.onComplete(onClose);
                return;
            }
            onClose && onClose();
        });
        if (typeof MissionManager !== 'undefined') MissionManager.checkMission('wonder_caught', { wonderId: t.id });
        console.log(`たい焼き: ${t.name}${isNew ? '（初）' : ''}`);
    },

    // 頭・胴・しっぽ
    handlePart(t) {
        if (t.part === 'head') {
            if (this.chain) {
                return { note: 'もう頭はつないである。この頭はおいしくいただいた。', lines: this.give([{ type: 'money', casts: 1 }]) };
            }
            this.chain = { body: 0 };
            return { note: 'つなぎはじめた！ しっぽを釣るまで、何を釣っても胴かしっぽになる（胴は何個でもつながる）', lines: [] };
        }
        if (t.part === 'body') {
            if (!this.chain) {
                return { note: '頭がないのでつなげられない。胴はおいしくいただいた。', lines: this.give([{ type: 'exp', levels: 0.03 }]) };
            }
            this.chain.body++;
            return { note: `胴をつないだ！ いま 頭＋胴${this.chain.body}つ。しっぽで完成`, lines: [] };
        }
        // しっぽ
        if (!this.chain) {
            return { note: '頭がないのでつなげられない。しっぽは魚の餌にした。', lines: this.give([{ type: 'bait', casts: 1, min: 3 }]) };
        }
        const n = this.chain.body;
        const bonus = Math.max(0, Math.round(this.sumEffect('taiyaki_link_bonus')));
        this.chain = null;
        this.links++;
        const isBest = n > this.bestLink;
        if (isBest) this.bestLink = n;
        const lines = this.give(this.config.linkReward(n + bonus));
        return {
            note: `連結たい焼きが完成！ 胴${n}つ${isBest && this.links > 1 ? '（最長記録）' : ''}${bonus ? `<br>金のたい焼き：胴${n + bonus}つぶんのごほうび` : ''}`,
            lines,
            linkDone: n
        };
    },

    // ごほうびを実行（あんこ増量でお金・餌・経験値を増やす）
    give(gifts) {
        if (!gifts || !gifts.length || typeof WonderManager === 'undefined') return [];
        const mult = 1 + this.sumEffect('taiyaki_gift');
        const list = gifts.map(g => {
            const c = { ...g };
            if (c.type === 'money' || c.type === 'bait') { c.casts = (c.casts || 0) * mult; if (c.min) c.min = Math.floor(c.min * mult); }
            if (c.type === 'exp') c.levels = (c.levels || 0) * mult;
            if (c.type === 'buff') c.buff = { emoji: this.ICON_EMOJI, ...c.buff };
            return c;
        });
        return WonderManager.applyGifts(list);
    },

    // ========================================
    // 全種そろったとき（何が起きるかはあとで決める）
    // ========================================
    onComplete(onClose) {
        // TODO: 全種コンプリートのごほうび・イベントを決める
        const ov = this.openOverlay(`
            <div class="taiyaki-complete-art">${this.linkHtml(3, 'taiyaki-link-big')}</div>
            <h2 class="wonder-title">たい焼きが全${this.items.length}種そろった！</h2>
            <p class="wonder-text">図鑑がたい焼きでいっぱいになった。何かが起きる…かもしれない。</p>
            <div class="tap-hint">TAP TO CLOSE</div>
        `);
        if (typeof FxManager !== 'undefined' && FxManager.confetti) {
            try { FxManager.confetti(ov.querySelector('.wonder-card'), 40); } catch (e) { /* 演出なしでOK */ }
        }
        setTimeout(() => ov.addEventListener('click', () => this.closeOverlay(ov, onClose), { once: true }), 400);
    },

    // ========================================
    // 表示
    // ========================================
    img(src, cls) { return `<img class="${cls}" src="${src}" alt="" draggable="false">`; },

    // 頭＋胴×n＋しっぽの絵（3枚の絵がぴったりつながる）
    linkHtml(n, cls = 'taiyaki-link', withTail = true) {
        const h = this.byPart('head'), b = this.byPart('body'), t = this.byPart('tail');
        if (!h || !b || !t) return '';
        const parts = [h.image].concat(Array(Math.max(0, n)).fill(b.image));
        if (withTail) parts.push(t.image);
        return `<div class="${cls}">${parts.map(src => this.img(src, 'taiyaki-link-part')).join('')}</div>`;
    },

    showCatchCard(t, note, lines, isNew, linkDone, onClose) {
        const area = document.getElementById('fishing-area');
        if (!area || typeof UIManager === 'undefined') { onClose && onClose(); return; }
        if (UIManager.updateRodView) UIManager.updateRodView('success');
        const art = linkDone !== null && linkDone !== undefined
            ? this.linkHtml(linkDone, 'taiyaki-link taiyaki-link-card')
            : this.img(t.image, 'taiyaki-catch-art');
        const found = this.foundCount();
        area.innerHTML = `
            <div class="result-overlay success" id="result-overlay">
                <div class="result-card rarity-${t.rarity} wonder-catch-card taiyaki-catch-card">
                    <div class="card-header">${isNew ? 'NEW! たい焼き' : 'たい焼き'}</div>
                    <div class="result-animation">
                        <div class="icon-circle rarity-${t.rarity}${linkDone !== null && linkDone !== undefined ? ' taiyaki-wide' : ''}">
                            <span class="wonder-catch-emoji">${art}</span>
                            <div class="rarity-glow"></div>
                        </div>
                    </div>
                    <div class="result-content">
                        <div class="rank-display">
                            <span class="rank-label">No.${String(t.no).padStart(2, '0')}</span>
                            <span class="rank-char rarity-${t.rarity}">${t.rarity}</span>
                        </div>
                        <h2 class="fish-name">${t.name}</h2>
                        <p class="wonder-catch-text">${t.text || ''}</p>
                        ${note ? `<div class="wonder-catch-note">${note}</div>` : ''}
                        ${lines.length ? `<div class="wonder-catch-note taiyaki-gifts">${lines.join('<br>')}</div>` : ''}
                        <div class="taiyaki-progress">たい焼き図鑑 ${found}/${this.items.length}</div>
                    </div>
                    <div class="tap-hint">TAP TO CLOSE</div>
                </div>
            </div>`;
        if (typeof FxManager !== 'undefined') {
            try {
                FxManager.setFocus && FxManager.setFocus(false);
                FxManager.stopFishShadow && FxManager.stopFishShadow();
                FxManager.sound && FxManager.sound('success', { rarity: t.rarity });
                const card = area.querySelector('.result-card');
                if (card && FxManager.confetti && (isNew || linkDone || t.rarity === 'A' || t.rarity === 'S')) FxManager.confetti(card, 24);
            } catch (e) { /* 演出なしでOK */ }
        }
        if (typeof SoundManager !== 'undefined' && SoundManager.stopReel) SoundManager.stopReel();
        UIManager.setupResultOverlayClose(onClose);
        this.renderStatus();
    },

    openOverlay(html) {
        if (typeof WonderManager !== 'undefined') WonderManager.showing = true;
        const ov = document.createElement('div');
        ov.className = 'wonder-overlay taiyaki-overlay';
        ov.innerHTML = `<div class="wonder-card">${html}</div>`;
        ['pointerdown', 'click', 'touchstart'].forEach(ev => ov.addEventListener(ev, e => e.stopPropagation()));
        document.body.appendChild(ov);
        return ov;
    },
    closeOverlay(ov, after) {
        ov.classList.add('closing');
        setTimeout(() => {
            ov.remove();
            if (typeof WonderManager !== 'undefined') { WonderManager.showing = false; WonderManager.flush(); }
            after && after();
        }, 200);
    },

    // 釣り画面のたい焼きボタン
    renderStatus() {
        if (typeof document === 'undefined') return;
        const host = document.querySelector('#fishing-screen .floating-status-left');
        if (!host) return;
        let btn = document.getElementById('taiyaki-status');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'taiyaki-status';
            btn.className = 'status-pill taiyaki-pill';
            btn.addEventListener('click', e => { e.stopPropagation(); this.showPanel(); });
            const mission = host.querySelector('#mission-display');
            host.insertBefore(btn, mission || null);
        }
        const found = this.foundCount();
        if (!found) { btn.style.display = 'none'; return; }
        btn.style.display = '';
        const chain = this.chain ? `<span class="taiyaki-chain-chip">つなぎ中 ${this.chain.body}</span>` : '';
        btn.innerHTML = `<span class="status-icon">${this.img(this.items[0].image, 'taiyaki-pill-icon')}</span>
            <span class="status-value">${found}/${this.items.length}</span>${chain}`;
    },

    showPanel() {
        const found = this.foundCount();
        const chainHtml = this.chain
            ? `<div class="taiyaki-chain-now">${this.linkHtml(this.chain.body, 'taiyaki-link taiyaki-link-small', false)}
                   <div class="taiyaki-chain-label">つなぎ中：頭＋胴${this.chain.body}つ。しっぽを釣ると完成<br>次に胴が釣れる確率 ${Math.round(this.bodyRate() * 100)}%</div></div>`
            : '<div class="wonder-empty">頭を釣るとつなぎはじめられる（胴・しっぽは頭を持っているときだけ釣れる）</div>';
        const bestHtml = this.links
            ? `<div class="taiyaki-best">${this.linkHtml(Math.min(this.bestLink, 12), 'taiyaki-link taiyaki-link-small')}
                   <div class="taiyaki-chain-label">最長 胴${this.bestLink}つ ／ 完成 ${this.links}回</div></div>`
            : '';
        const book = this.items.map(t => {
            const got = this.discovered[t.id];
            return `<div class="wonder-book-cell taiyaki-book-cell${got ? '' : ' unknown'} rarity-${t.rarity}">
                <span class="taiyaki-book-no">${String(t.no).padStart(2, '0')}</span>
                <span class="wonder-book-emoji">${this.img(t.image, 'wonder-book-art taiyaki-book-art')}</span>
                <span class="wonder-book-name">${got ? t.name : '？？？'}</span></div>`;
        }).join('');

        const ov = this.openOverlay(`
            <h2 class="wonder-title">たい焼き図鑑 ${found}/${this.items.length}</h2>
            <div class="wonder-section-title">連結たい焼き</div>
            <div class="wonder-list">${chainHtml}${bestHtml}</div>
            <div class="wonder-section-title">集めたたい焼き</div>
            <div class="wonder-book taiyaki-book">${book}</div>
            <button class="wonder-close-btn">とじる</button>
        `);
        ov.classList.add('panel');
        const close = () => {
            ov.remove();
            if (typeof WonderManager !== 'undefined') { WonderManager.showing = false; WonderManager.flush(); }
        };
        ov.querySelector('.wonder-close-btn').addEventListener('click', close, { once: true });
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
    }
};

if (typeof window !== 'undefined') {
    window.TaiyakiManager = TaiyakiManager;
}
