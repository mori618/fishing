// 竿の特殊効果（js/RodManager.js）といろいろな宝箱（js/TreasureManager.js）のテスト
describe('Rods & Chests (竿の特殊効果・宝箱の種類)', () => {
    const setup = (rodId, skills = []) => {
        if (!WorldManager._wrapped) { WonderManager.init(); WorldManager.init(); BossManager.init(); }
        RodManager.init();
        TreasureManager.init();
        GameState.equippedSkills = skills.slice();
        const idx = GAME_DATA.RODS.findIndex(r => r.id === rodId);
        if (!GameState.unlockedRods.includes(idx)) GameState.unlockedRods.push(idx);
        GameState.rodRankIndex = idx;
        WorldManager.reset(false);
        WonderManager.reset(false);
        return idx;
    };
    const withRandom = (vals, fn) => {
        const orig = Math.random; let i = 0;
        Math.random = () => vals[Math.min(i++, vals.length - 1)];
        try { return fn(); } finally { Math.random = orig; }
    };

    it('竿は全部で27本、セーブ番号が変わらないようメインの5本が先頭', () => {
        expect(GAME_DATA.RODS.length).toBe(27);
        expect(GAME_DATA.RODS.slice(0, 5).map(r => r.id).join(',')).toBe('wooden_rod,bamboo_rod,carbon_rod,titanium_rod,legendary_rod');
        expect(GAME_DATA.RODS.every(r => r.effectText && r.effects && r.effects.length > 0)).toBeTruthy();
        expect(GAME_DATA.RODS.every(r => typeof r.rank === 'number' && r.rank >= 0 && r.rank <= 4)).toBeTruthy();
    });

    it('装備中の竿の効果だけがスキルとして効く', () => {
        setup('wooden_rod');
        expect(GameState.getEffectsByType('category_lure').length).toBe(0);
        setup('flame_rod');
        expect(GameState.getEffectsByType('fever_charge').length).toBe(1);
        expect(GameState.getFeverChargeBonus() > 0.29).toBeTruthy();
        setup('wooden_rod');
        expect(GameState.getEffectsByType('fever_charge').length).toBe(0);
    });

    it('系統を寄せる竿：若葉の竿で植物が2.5倍', () => {
        setup('leaf_rod');
        expect(RodManager.categoryMult('plant')).toBe(2.5);
        expect(RodManager.categoryMult('sea')).toBe(1);
        const plant = { id: 'x', name: 'x', categoryKey: 'plant' };
        const base = (() => { setup('wooden_rod'); return WorldManager.weightMult(plant); })();
        setup('leaf_rod');
        expect(Math.abs(WorldManager.weightMult(plant) / base - 2.5) < 1e-9).toBeTruthy();
    });

    it('特別な竿の強さの段階（rank）が宝箱やスキル枠に使われる', () => {
        setup('fire_dragon_rod');
        expect(RodManager.rank()).toBe(4);
        setup('leaf_rod');
        expect(RodManager.rank()).toBe(1);
    });

    it('宝箱は22種類（ガチャ用の謎の箱を除く）、どれにも画像と傾向がある', () => {
        expect(GAME_DATA.CHESTS.length).toBe(22);
        expect(GAME_DATA.CHESTS.every(c => ['WOOD', 'SILVER', 'GOLD'].includes(c.tier) && c.trend)).toBeTruthy();
    });

    it('マグネットで木の段階の宝箱が出なくなる', () => {
        setup('wooden_rod', ['magnet']);
        for (let i = 0; i < 50; i++) {
            const c = TreasureManager.rollChest({ WOOD: 0.7, SILVER: 0.25, GOLD: 0.05 });
            expect(c.treasureType === 'WOOD').toBeFalsy();
        }
    });

    it('竿の chest_lure で狙った宝箱が出やすくなる（船乗りの竿 → 海賊の宝箱）', () => {
        const count = (rod) => {
            setup(rod);
            let n = 0;
            for (let i = 0; i < 2000; i++) if (TreasureManager.rollChest({ WOOD: 0, SILVER: 1, GOLD: 0 }).chestId === 'pirate') n++;
            return n;
        };
        const plain = count('wooden_rod');
        const lured = count('sailor_rod');
        expect(lured > plain * 2).toBeTruthy();
    });

    it('時間帯で出やすさが変わる（夜は魔の宝箱が多い）', () => {
        setup('wooden_rod');
        const demon = TreasureManager.getDef('demon');
        WorldManager.callBand('day');
        const day = TreasureManager.weightOf(demon);
        WorldManager.callBand('night');
        expect(TreasureManager.weightOf(demon)).toBe(day * 3);
    });

    it('サメの宝箱：かまれると中身なし、見つけた記録は残る', () => {
        setup('wooden_rod');
        TreasureManager.found = {};
        const chest = TreasureManager.toFish(TreasureManager.getDef('shark'), 'SILVER');
        const r = withRandom([0.1], () => TreasureManager.beforeOpen(chest));
        expect(r.failed).toBeTruthy();
        expect(chest.isNewChest).toBeTruthy();
        expect(TreasureManager.found.shark).toBe(1);
        const r2 = withRandom([0.9], () => TreasureManager.beforeOpen(chest));
        expect(r2.failed).toBeFalsy();
        expect(chest.isNewChest).toBeFalsy();
    });

    it('魔の宝箱の呪いで餌が3割減る', () => {
        setup('wooden_rod');
        GameState.baitStock = 100;
        const chest = TreasureManager.toFish(TreasureManager.getDef('demon'), 'GOLD');
        withRandom([0.1], () => TreasureManager.beforeOpen(chest));
        expect(GameState.baitStock).toBe(70);
    });

    it('機械の宝箱のスキルは強化・技術・捕獲の系統から選ばれる', () => {
        const pool = TreasureManager.skillPool(TreasureManager.getDef('mechanical'), 2);
        expect(pool.length > 0).toBeTruthy();
        expect(pool.every(s => ['強化グループ', '技術グループ', '捕獲グループ'].includes(s.group))).toBeTruthy();
        const dia = TreasureManager.skillPool(TreasureManager.getDef('diamond'), 2);
        expect(dia.every(s => s.tier === 3)).toBeTruthy();
    });

    it('草の宝箱を開けると植物が出やすくなるバフがつく', () => {
        setup('wooden_rod');
        TreasureManager.extras(TreasureManager.getDef('grass'));
        expect(RodManager.categoryMult('plant')).toBe(3);
    });
});
