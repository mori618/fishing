// たい焼き（特別枠）のテスト（js/TaiyakiManager.js / data/taiyakiData.js）
describe('Taiyaki (たい焼き)', () => {
    const T = TaiyakiManager;
    const fresh = (skills = []) => {
        if (!WonderManager._wrapped) WonderManager.init();
        if (!T._wrapped) T.init();
        GameState.equippedSkills = skills.slice();
        GameState.customSkills = GameState.customSkills || {};
        WonderManager.reset(false);
        T.reset(false);
    };
    const catchIt = (id) => T.onCaught(T.makeCatch(T.getItem(id)), () => {});

    it('全42種。番号・画像・レア度がそろっていて、頭・胴・しっぽ以外は効果がある', () => {
        expect(GAME_DATA.TAIYAKI_ITEMS.length).toBe(42);
        GAME_DATA.TAIYAKI_ITEMS.forEach((t, i) => {
            expect(t.no).toBe(i + 1);
            expect(/^images\/taiyaki\/ty_\d\d\.webp$/.test(t.image)).toBe(true);
            expect(['D', 'C', 'B', 'A', 'S'].includes(t.rarity)).toBe(true);
            if (!t.part) expect(Array.isArray(t.gifts) && t.gifts.length > 0).toBe(true);
        });
        expect(T.byPart('head').no).toBe(25);
        expect(T.byPart('body').no).toBe(26);
        expect(T.byPart('tail').no).toBe(27);
    });

    it('釣ると図鑑に記録され、効果（お金）が出る', () => {
        fresh();
        const before = GameState.money;
        catchIt('taiyaki_01');
        expect(T.discovered.taiyaki_01).toBe(1);
        expect(T.foundCount()).toBe(1);
        expect(GameState.money > before).toBe(true);
    });

    it('頭→胴→胴→胴→しっぽで連結たい焼き（胴3つ）が完成する', () => {
        fresh();
        catchIt('taiyaki_25');
        expect(T.chain.body).toBe(0);
        catchIt('taiyaki_26'); catchIt('taiyaki_26'); catchIt('taiyaki_26');
        expect(T.chain.body).toBe(3);
        catchIt('taiyaki_27');
        expect(T.chain).toBe(null);
        expect(T.bestLink).toBe(3);
        expect(T.links).toBe(1);
        const reward = GAME_DATA.TAIYAKI_CONFIG.linkReward(3);
        expect(reward.find(g => g.type === 'ticket').n).toBe(1);
        expect(GAME_DATA.TAIYAKI_CONFIG.linkReward(0).some(g => g.type === 'ticket')).toBe(false);
    });

    it('頭がないと胴・しっぽはつながらない', () => {
        fresh();
        catchIt('taiyaki_26');
        catchIt('taiyaki_27');
        expect(T.chain).toBe(null);
        expect(T.links).toBe(0);
        expect(T.foundCount()).toBe(2);
    });

    it('頭を持っている間は胴・しっぽだけ、持っていないと胴・しっぽ以外が釣れる', () => {
        fresh();
        const isLink = t => t.part === 'body' || t.part === 'tail';
        expect(T.pool().some(isLink)).toBe(false);
        expect(T.pool().length).toBe(40);
        T.chain = { body: 0 };
        expect(T.pool().every(isLink)).toBe(true);
        expect(T.pool().length).toBe(2);
        // 実際の抽選でも（確率100%にして）
        T.chain = null;
        const keep = GAME_DATA.TAIYAKI_CONFIG.baseChance;
        GAME_DATA.TAIYAKI_CONFIG.baseChance = 1;
        for (let k = 0; k < 200; k++) expect(isLink(T.getItem(T.rollEncounter().id))).toBe(false);
        T.chain = { body: 0 };
        for (let k = 0; k < 200; k++) expect(isLink(T.getItem(T.rollEncounter().id))).toBe(true);
        GAME_DATA.TAIYAKI_CONFIG.baseChance = keep;
    });

    it('頭を持っている間は、何を釣っても胴かしっぽ（胴30%・しっぽ70%）', () => {
        fresh();
        T.chain = { body: 0 };
        let body = 0;
        const N = 4000;
        for (let k = 0; k < N; k++) {
            const f = FishingGame.selectFish();
            const t = T.getItem(f.id);
            expect(!!t && (t.part === 'body' || t.part === 'tail')).toBe(true);
            if (t.part === 'body') body++;
        }
        expect(Math.abs(body / N - 0.3) < 0.04).toBe(true);
        T.chain = null;
    });

    it('たい焼き名人：頭を持っている間、胴の確率が上がる（上限90%）', () => {
        fresh(['taiyaki_meijin_4']);
        expect(Math.abs(T.bodyRate() - 0.6) < 1e-9).toBe(true);
    });

    it('金のたい焼きの竿：連結のごほうびが胴2つぶん多い', () => {
        fresh();
        const idx = GAME_DATA.RODS.findIndex(r => r.id === 'golden_taiyaki_rod');
        const keep = GameState.rodRankIndex;
        GameState.rodRankIndex = idx;
        if (!RodManager._wrapped) RodManager.init();
        let got = null;
        const orig = GAME_DATA.TAIYAKI_CONFIG.linkReward;
        GAME_DATA.TAIYAKI_CONFIG.linkReward = n => { got = n; return orig(n); };
        catchIt('taiyaki_25'); catchIt('taiyaki_26'); catchIt('taiyaki_27');
        GAME_DATA.TAIYAKI_CONFIG.linkReward = orig;
        GameState.rodRankIndex = keep;
        expect(got).toBe(3);
        expect(T.bestLink).toBe(1);
    });

    it('たい焼きの鼻で出現率が上がる', () => {
        fresh(['taiyaki_nose_4']);
        expect(Math.abs(T.chance() - (GAME_DATA.TAIYAKI_CONFIG.baseChance + 0.06)) < 1e-9).toBe(true);
    });

    it('たい焼きの竿：まだ図鑑にないたい焼きが2倍', () => {
        fresh();
        const idx = GAME_DATA.RODS.findIndex(r => r.id === 'taiyaki_rod');
        expect(idx >= 0).toBe(true);
        const keep = GameState.rodRankIndex;
        GameState.rodRankIndex = idx;
        if (!RodManager._wrapped) RodManager.init();
        const t = T.getItem('taiyaki_02');
        const wNew = T.weightOf(t);
        T.discovered.taiyaki_02 = 1;
        expect(wNew).toBe(T.weightOf(t) * 2);
        GameState.rodRankIndex = keep;
    });

    it('全種そろうと onComplete が1回だけ呼ばれる', () => {
        fresh();
        let called = 0;
        const orig = T.onComplete;
        T.onComplete = (cb) => { called++; cb && cb(); };
        // UIのない環境では結果カードをすぐ閉じる
        GAME_DATA.TAIYAKI_ITEMS.forEach(t => { if (t.id !== 'taiyaki_42') T.discovered[t.id] = 1; });
        const origCard = T.showCatchCard;
        T.showCatchCard = (t, n, l, isNew, link, onClose) => onClose();
        catchIt('taiyaki_42');
        catchIt('taiyaki_42');
        T.showCatchCard = origCard;
        T.onComplete = orig;
        expect(called).toBe(1);
        expect(T.completed).toBe(true);
    });
});
