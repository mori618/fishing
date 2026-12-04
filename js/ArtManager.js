// ========================================
// ArtManager - 生成した絵の表示と、画面から絵文字をなくす処理
// ========================================
// - Art.img(src, cls) / Art.of(obj, cls) … <img> のHTMLを返す
// - 画面に出た文字の中の絵文字を見張り、対応する絵があれば小さな画像に、なければ消す
//   （ボス・ふしぎアイテム・系統・時間帯・天気の絵文字は data/artData.js の絵に置きかわる）

const Art = {
    map: null,          // 絵文字 → 画像パス
    EMOJI_RE: /(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍(?:\p{Extended_Pictographic}|♀|♂)️?|\p{Emoji_Modifier})*️?/gu,
    TEST_RE: /\p{Extended_Pictographic}/u,

    img(src, cls = 'art-img', alt = '') {
        return src ? `<img class="${cls}" src="${src}" alt="${alt}" draggable="false">` : '';
    },
    of(obj, cls = 'art-img') {
        return obj && obj.image ? this.img(obj.image, cls, obj.name || '') : '';
    },

    // スキルのアイコン：レア度の色の丸に、系統の白いアイコン
    skillIcon(skill, cls = '') {
        const G = (typeof GAME_DATA !== 'undefined') ? GAME_DATA : {};
        const sk = typeof skill === 'string' ? (G.SKILLS || []).find(x => x.id === skill) : skill;
        if (!sk) return '';
        const g = (G.SKILL_GROUP_ICONS || {})[sk.group] || 'special';
        let r = sk.rarity;
        if (!r || !/^[DCBAS]$/.test(r)) {
            const t = Math.max(0, Math.min(4, Number(sk.tier) || 0));
            r = ['D', 'C', 'B', 'A', 'S'][t];
        }
        return `<span class="skill-badge skill-badge-${r} ${cls}"><img class="skill-badge-icon" src="images/icon/sk_${g}.webp" alt=""><img class="skill-badge-frame" src="images/icon/frame_${r}.webp" alt=""></span>`;
    },

    buildMap() {
        const m = {};
        const add = (emoji, src) => { if (emoji && src && !m[emoji]) m[emoji] = src; };
        const G = (typeof GAME_DATA !== 'undefined') ? GAME_DATA : {};
        (G.TIME_BANDS || []).forEach(b => add(b.emoji, b.image));
        (G.WEATHERS || []).forEach(w => { add(w.emoji, w.image); add(w.nightEmoji, 'images/ui/icon_w_night.webp'); });
        Object.values(G.CATCH_CATEGORIES || {}).forEach(c => add(c.emoji, c.image));
        (G.BOSSES || []).forEach(b => add(b.emoji, b.image));
        (G.WONDER_ITEMS || []).forEach(w => {
            add(w.emoji, w.image);
            if (w.result) add(w.result.emoji, w.resultImage);
        });
        // よく出るその他の絵文字
        const icon = n => `images/icon/${n}.webp`;
        add('🎁', 'images/chest/wood_closed.webp');
        add('💰', icon('ms_sell'));
        add('🪙', 'images/ui/icon_coin.webp');
        add('🎣', 'images/ui/icon_hook.webp');
        add('🐟', 'images/ui/icon_fish.webp');
        add('🎟️', 'images/ui/icon_ticket.webp');
        add('🪱', icon('bait_1'));
        add('👑', icon('medal_SS'));
        add('🏆', 'images/book/trophy.webp');
        add('📖', 'images/book/cover.webp');
        add('✨', icon('fever_sun'));
        add('🔥', icon('fever_sun'));
        add('🌙', icon('fever_moon'));
        add('❗', icon('hit_mark'));
        add('⚠️', icon('hit_mark'));
        add('🏴‍☠️', icon('ms_boss'));
        add('💀', icon('ms_boss'));
        add('🐚', icon('ms_gacha'));
        add('🥮', 'images/taiyaki/ty_01.webp'); // たい焼きの一時効果（js/TaiyakiManager.js）
        this.map = m;
    },

    // 文字の中の絵文字を、画像か空に置きかえたHTML
    replace(text) {
        if (!this.map) this.buildMap();
        const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        let out = '';
        let last = 0;
        text.replace(this.EMOJI_RE, (m, off) => {
            out += esc(text.slice(last, off));
            const key = m.replace(/️/g, '');
            const src = this.map[m] || this.map[key] || this.map[key + '️'];
            if (src) out += this.img(src, 'em-img');
            last = off + m.length;
            return m;
        });
        out += esc(text.slice(last));
        return out.replace(/^\s+/, (s) => (last ? s : s));
    },

    cleanNode(root) {
        if (!root || typeof document === 'undefined') return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode: (n) => {
                if (!n.nodeValue || !this.TEST_RE.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
                const p = n.parentNode;
                if (!p || p.namespaceURI === 'http://www.w3.org/2000/svg') return NodeFilter.FILTER_REJECT;
                if (/^(SCRIPT|STYLE|TEXTAREA|INPUT|OPTION|TITLE)$/.test(p.nodeName)) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        const list = [];
        while (walker.nextNode()) list.push(walker.currentNode);
        list.forEach(n => {
            const html = this.replace(n.nodeValue);
            const span = document.createElement('span');
            span.className = 'em-wrap';
            span.innerHTML = html;
            // 前後の余分な空白をつめる（絵文字を消したあとの「 名前」など）
            if (!span.querySelector('img')) {
                const t = span.textContent.replace(/^\s+/, '');
                n.nodeValue = t;
                return;
            }
            n.parentNode.replaceChild(span, n);
        });
    },

    init() {
        if (typeof document === 'undefined' || this._observer) return;
        this.buildMap();
        this.cleanNode(document.body);
        let pending = new Set();
        let scheduled = false;
        const flush = () => {
            scheduled = false;
            const nodes = pending;
            pending = new Set();
            nodes.forEach(n => {
                if (!n.isConnected) return;
                if (n.nodeType === 3) { if (n.parentNode) this.cleanNode(n.parentNode); } else this.cleanNode(n);
            });
        };
        this._observer = new MutationObserver(muts => {
            muts.forEach(m => {
                if (m.type === 'characterData') pending.add(m.target);
                m.addedNodes && m.addedNodes.forEach(n => pending.add(n));
            });
            if (!scheduled) { scheduled = true; Promise.resolve().then(flush); }
        });
        this._observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
};

if (typeof window !== 'undefined') window.Art = Art;
