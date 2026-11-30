// 天気・ゲーム内時間・系統シナジー・ボス・新しいふしぎな釣果のテスト
// （js/WorldManager.js / js/BossManager.js / js/WonderManager.js）
describe('World (天気・時間帯・系統シナジー・ボス)', () => {
    const W = WorldManager;
    const fresh = (skills = []) => {
        // 1回だけ初期化（GameState をラップする。ほかのテストに影響しないよう、ここで）
        if (!WorldManager._wrapped) {
            WonderManager.init();
            WorldManager.init();
            BossManager.init();
        }
        GameState.equippedSkills = skills.slice();
        GameState.customSkills = GameState.customSkills || {};
        W.reset(false);
        BossManager.reset(false);
        WonderManager.reset(false);
    };
    const fishOf = (key, price = 100) => ({ id: 'test_' + key, name: key, price, power: 10, rarity: 'D', categoryKey: key === 'fish' ? undefined : key });
    const seq = vals => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };

    it('6投ごとに時間帯が 朝→昼→夕→夜→朝 と進み、朝に戻ると日付が進む', () => {
        fresh();
        expect(W.getBand().id).toBe('morning');
        for (let i = 0; i < 6; i++) W.tickCast();
        expect(W.getBand().id).toBe('day');
        for (let i = 0; i < 18; i++) W.tickCast();
        expect(W.getBand().id).toBe('morning');
        expect(W.day).toBe(2);
    });

    it('settleBait（1投の精算）で時間が進む', () => {
        fresh();
        GameState.activeBaitCount = null;
        GameState.settleBait(true);
        expect(W.bandCast).toBe(1);
    });

    it('時の釣り人はゲーム内の時間帯を見る', () => {
        fresh();
        GameState._debugHour = null;
        W.callBand('night');
        expect(GameState.getTimeBand()).toBe('night');
        // 時刻を渡したときは従来どおり
        expect(GameState.getTimeBand(8)).toBe('morning');
    });

    it('夜更かし: 時間帯が夜に固定される / 時よ止まれ: 進まない', () => {
        fresh(['time_lock_night']);
        W.tickCast();
        expect(W.getBand().id).toBe('night');
        for (let i = 0; i < 30; i++) W.tickCast();
        expect(W.getBand().id).toBe('night');
        fresh(['time_lock_freeze']);
        for (let i = 0; i < 30; i++) W.tickCast();
        expect(W.getBand().id).toBe('morning');
        expect(W.bandCast).toBe(0);
    });

    it('時の早回し・のんびり釣りで時間帯の長さが変わる', () => {
        fresh(['time_fast_4']);
        expect(W.getBandLength()).toBe(2);
        fresh(['time_slow_2']);
        expect(W.getBandLength()).toBe(12);
    });

    it('てるてる坊主: ずっと晴れ（珍しい天気も来ない）', () => {
        fresh(['weather_lock_sunny']);
        W.weatherId = 'rain';
        for (let i = 0; i < 40; i++) {
            W.tickCast();
            expect(W.weatherId).toBe('sunny');
        }
    });

    it('珍しい天気は決まった時間帯にしか起きない（流星群は夜だけ）', () => {
        fresh();
        const ids = b => W.weatherPool(b).map(p => p.w.id);
        expect(ids('night')).toContain('meteor');
        expect(ids('morning').indexOf('meteor')).toBe(-1);
        expect(ids('day').indexOf('aurora')).toBe(-1);
    });

    it('気象予報士で珍しい天気の重みが上がり、天気の巫女で珍しい天気だけになる', () => {
        fresh();
        const sakura = () => W.weatherPool('day').find(p => p.w.id === 'sakura').weight;
        const base = sakura();
        fresh(['weather_forecaster_4']);
        expect(sakura()).toBe(base * 9);
        fresh(['weather_shrine']);
        expect(W.weatherPool('night').every(p => p.w.rare)).toBeTruthy();
    });

    it('移り気な空で天気が短く、天候安定で長く続く', () => {
        fresh(['fickle_sky_4']);
        const short = W.rollDuration(() => 0.99);
        fresh(['stable_sky_4']);
        const long = W.rollDuration(() => 0.99);
        expect(long).toBeGreaterThan(short * 5);
    });

    it('呼んだ天気は決まった投数だけ続き、そのあと戻る', () => {
        fresh();
        W.callWeather('aurora', 2);
        expect(W.weatherId).toBe('aurora');
        W.tickCast();
        expect(W.weatherId).toBe('aurora');
        W.tickCast();
        expect(W.forced).toBe(null);
    });

    it('時間帯×天気で系統の出やすさが掛け算される（夜の霧は魔法・妖怪×4.84）', () => {
        fresh();
        W.callBand('night');
        W.callWeather('fog', 5);
        expect(Math.round(W.weightMult(fishOf('magic')) * 100)).toBe(484);
        expect(W.weightMult(fishOf('weapon'))).toBe(1);
        // 宝箱・ふしぎ・ボスは対象外
        expect(W.weightMult({ isTreasure: true })).toBe(1);
    });

    it('雨は待ち時間が短くなる（既存のスキル効果として足される）', () => {
        fresh();
        W.callBand('day');
        const before = GameState.getWaitTimeReduction();
        W.callWeather('rain', 5);
        expect(Math.round((GameState.getWaitTimeReduction() - before) * 100)).toBe(15);
    });

    it('雷雨は引きが強く、売値+30%', () => {
        fresh();
        W.callWeather('storm', 5);
        const f = W.decorateFish(fishOf('machine'));
        expect(f.power).toBe(12);
        const g = fishOf('machine');
        W.beforeNormalCatch(g);
        expect(g.price).toBe(130);
    });

    it('雨天決行: 悪天候のときだけ売値アップ', () => {
        fresh(['bad_weather_price_2']);
        W.callWeather('sunny', 5);
        const a = fishOf('plant'); W.beforeNormalCatch(a);
        expect(a.price).toBe(100);
        W.callWeather('fog', 5);
        const b = fishOf('plant'); W.beforeNormalCatch(b);
        expect(b.price).toBe(130);
    });

    it('系統コンボ: 直近10回（今回を含む）の同じ系統の数で売値が上がる', () => {
        fresh(['category_combo_1']);   // 1つにつき+7%
        const prices = ['plant', 'plant', 'plant', 'bird', 'plant'].map(k => { const f = fishOf(k); W.beforeNormalCatch(f); return f.price; });
        expect(prices).toEqual([107, 114, 121, 107, 128]);
    });

    it('万物の釣り人: ちがう系統も半分として数える', () => {
        fresh(['category_combo_1', 'category_master']);
        const prices = ['plant', 'bird', 'machine', 'sea', 'tool'].map(k => { const f = fishOf(k); W.beforeNormalCatch(f); return f.price; });
        expect(prices).toEqual([107, 107, 114, 114, 121]);
    });

    it('つながり釣り: 植物→いきもの の順で売値が倍率アップ', () => {
        fresh(['category_link_1']);
        W.callWeather('cloudy', 9);
        W.beforeNormalCatch(fishOf('plant'));
        // 直前が植物なので、いきものが寄ってくる
        expect(W.weightMult(fishOf('animal')) >= 2.2).toBeTruthy();
        const bug = fishOf('animal');
        const notes = W.beforeNormalCatch(bug);
        expect(bug.price).toBe(200);
        expect(notes.join('').indexOf('動物が草を食べに来た') >= 0).toBeTruthy();
        // 逆順はつながらない
        const p = fishOf('plant'); W.beforeNormalCatch(p);
        expect(p.price).toBe(100);
    });

    it('七色の網: 直近の系統の種類数で売値アップ', () => {
        fresh(['rainbow_net_1']);
        ['plant', 'bird', 'machine'].forEach(k => W.beforeNormalCatch(fishOf(k)));
        const f = fishOf('sea');
        W.beforeNormalCatch(f);
        expect(f.price).toBe(108); // 4系統 × 2%
    });

    it('いまの狙い目: 狙い目の系統が出やすく高く売れる', () => {
        fresh(['focus_category_2']);
        W.callBand('day'); W.callWeather('fog', 5);
        W.focusKey = 'machine';
        expect(W.weightMult(fishOf('machine'))).toBe(3);
        const f = fishOf('machine');
        W.beforeNormalCatch(f);
        expect(f.price).toBe(135);
        expect(W.focusCandidates().indexOf('machine') >= 0).toBeTruthy();
        // まとめた系統はどれも候補になる（14系統＋魚）
        expect(W.focusCandidates().length).toBe(15);
    });

    it('雨上がり: 天気が変わった直後の3投だけレアが出やすい', () => {
        fresh(['after_rain_1']);
        W.callBand('day');
        W.changeWeather('rain');
        expect(GameState.getRareBonus() >= 0.3).toBeTruthy();
        W.weatherAge = 3;
        expect(GameState.getRareBonus() < 0.3).toBeTruthy();
    });

    it('セーブして読み込むと時間帯・天気・コンボが戻る', () => {
        fresh();
        W.callBand('evening'); W.callWeather('snow', 4); W.lastCat = 'bird'; W.catStreak = 3;
        W.save();
        W.reset(false);
        W.load();
        expect(W.getBand().id).toBe('evening');
        expect(W.weatherId).toBe('snow');
        expect(W.catStreak).toBe(3);
    });

    // ---------- ボス ----------
    it('ボスはランク3未満では出ない', () => {
        fresh();
        GameState.rank = 1;
        W.callBand('day'); W.callWeather('storm', 5);
        expect(BossManager.rollEncounter(() => 0)).toBe(null);
    });

    it('天気と時間帯がそろうとボスが出る（雷雨の昼は鋼鉄の大ダコが最有力）', () => {
        fresh();
        GameState.rank = 5;
        W.callBand('day'); W.callWeather('storm', 5);
        const cands = BossManager.candidates();
        const best = cands.reduce((a, b) => (b.weight > a.weight ? b : a));
        expect(best.boss.id).toBe('boss_iron_octopus');
        expect(best.weight).toBe(3);
        const boss = BossManager.rollEncounter(seq([0, 0]));
        expect(boss.isBoss).toBeTruthy();
        expect(boss.rounds > 1).toBeTruthy();
        // 一度出ると、しばらく出ない
        expect(BossManager.rollEncounter(() => 0)).toBe(null);
    });

    it('ボス寄せスキルで出現率が上がる', () => {
        fresh();
        const base = BossManager.getChance();
        fresh(['boss_lure_4']);
        expect(Math.round(BossManager.getChance() / base)).toBe(5);
    });

    it('ボスの捕獲率はゾーンで決まり、赤ゾーン以外の白は0', () => {
        fresh();
        expect(BossManager.adjustCatchRate('red', 0.1)).toBe(0.85);
        expect(BossManager.adjustCatchRate('white', 0.9)).toBe(0);
        expect(BossManager.adjustCatchRate('green', 0.1, 0.2)).toBe(0.65);
    });

    it('縮むボスはラウンドごとに赤ゾーンが狭くなる', () => {
        fresh();
        GameState.rank = 5;
        const dragon = BossManager.makeCatch(BossManager.getItem('boss_ancient_dragon'));
        const game = { currentFish: dragon, battlePhase: 1 };
        const w1 = BossManager.onBattleStart(game, 20);
        game.battlePhase = 3;
        const w3 = BossManager.onBattleStart(game, 20);
        expect(w1 > w3).toBeTruthy();
        BossManager.endBattle();
    });

    it('ボスを釣るとお金・チケット・スキルがもらえ、図鑑に載る', () => {
        fresh();
        GameState.rank = 5;
        const money = GameState.money, tickets = GameState.gachaTickets;
        const b = BossManager.makeCatch(BossManager.getItem('boss_kraken'));
        BossManager.onDefeated(b, () => {});
        expect(GameState.money > money).toBeTruthy();
        expect(GameState.gachaTickets - tickets).toBe(6); // 初回は2倍
        expect(BossManager.record.boss_kraken.caught).toBe(1);
    });

    it('全ボスの天気・時間帯の指定が存在するものを指している', () => {
        const ws = GAME_DATA.WEATHERS.map(w => w.id);
        const bs = GAME_DATA.TIME_BANDS.map(b => b.id);
        const bad = GAME_DATA.BOSSES.filter(b => b.weather.some(w => ws.indexOf(w) < 0) || b.time.some(t => bs.indexOf(t) < 0));
        expect(bad.length).toBe(0);
    });

    // ---------- スキル・ふしぎな釣果 ----------
    it('新しいスキルのIDが重複せず、合成レシピの行き先が存在する', () => {
        const ids = GAME_DATA.SKILLS.map(s => s.id);
        expect(new Set(ids).size).toBe(ids.length);
        ['summoner', 'weather_shrine', 'category_master'].forEach(id => expect(ids).toContain(id));
        const missing = Object.values(GAME_DATA.SPECIAL_RECIPES).filter(id => ids.indexOf(id) < 0);
        expect(missing.length).toBe(0);
    });

    it('孵化促進でカウントダウンが短くなる', () => {
        fresh(['hatch_boost_4']);
        const egg = WonderManager.getItem('wonder_dragon_egg');
        WonderManager.onCaught(WonderManager.makeCatch(egg), () => {});
        const a = WonderManager.active.find(x => x.id === 'wonder_dragon_egg');
        expect(a.need).toBe(8); // 15 × 0.5
    });

    it('呪い返し: 呪いの間は売値が上がる', () => {
        fresh();
        WonderManager.onCaught(WonderManager.makeCatch(WonderManager.getItem('wonder_cursed_doll')), () => {});
        expect(WonderManager.getPriceMult()).toBe(0.5);
        GameState.equippedSkills = ['curse_eater_1'];
        expect(WonderManager.getPriceMult()).toBe(1.2);
    });

    it('欠片集め: 必要数が減る（最低2枚）', () => {
        fresh(['piece_finder_4']);
        expect(WonderManager.pieceNeed(WonderManager.getItem('wonder_map_piece'))).toBe(2);
    });

    it('大家族: 同時に育てられる数が増える', () => {
        fresh(['big_family_4']);
        expect(WonderManager.maxCountdowns()).toBe(GAME_DATA.WONDER_CONFIG.maxCountdowns + 3);
    });

    it('ふしぎ探知・霧でふしぎな釣果の出現率が上がる', () => {
        fresh(['wonder_seeker_2']);
        W.callWeather('fog', 5);
        expect(Math.round(WonderManager.sumEffect('wonder_chance') * 100)).toBe(8);
    });

    it('雷様の太鼓を釣ると雷雨になる / 星図がそろうと夜の流星群とボスが来る', () => {
        fresh();
        W.callWeather('sunny', 1);
        WonderManager.onCaught(WonderManager.makeCatch(WonderManager.getItem('wonder_thunder_drum')), () => {});
        expect(W.weatherId).toBe('storm');
        const chart = WonderManager.getItem('wonder_star_chart');
        WonderManager.applyGifts(chart.result.gifts);
        expect(W.getBand().id).toBe('night');
        expect(W.weatherId).toBe('meteor');
        expect(BossManager._forceNext).toBe('boss_star_whale');
    });

    it('selectFish に天気の出やすさが効く（夜の霧は魔法・妖怪が増える）', () => {
        fresh();
        GameState.rank = 1;
        GameState.baitStock = 100; GameState.baitUseCount = 0; GameState.activeBaitCount = null;
        GameState.fever = { isActive: false, value: 0, type: 'sun' };
        const count = () => {
            let n = 0;
            const orig = Math.random;
            let s = 7;
            Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
            try {
                for (let i = 0; i < 3000; i++) {
                    const f = FishingGame.selectFish();
                    if (f.categoryKey === 'magic') n++;
                }
            } finally { Math.random = orig; }
            return n;
        };
        W.callBand('day'); W.callWeather('sunny', 99);
        const sunny = count();
        W.callBand('night'); W.callWeather('fog', 99);
        const fog = count();
        console.log(`魔法・妖怪: 昼の晴れ ${sunny} / 夜の霧 ${fog}`);
        expect(fog > sunny * 2.5).toBeTruthy();
    });
});
