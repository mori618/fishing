// ========================================
// RodManager - 竿ごとの特殊効果（data/rodData.js）
// ========================================
// - 装備中の竿の effects を GameState.getEffectsByType に足す（スキルと同じ効果として効く）
// - category_lure（その系統が出やすい）を WorldManager.weightMult に掛ける
// - 竿の強さの段階 rank を返す（特別な竿を足しても、宝箱やボスの段階は 0〜4 のまま）

const RodManager = {
    _wrapped: false,

    // 装備中の竿
    current() {
        if (typeof GameState === 'undefined') return null;
        const rods = (GAME_DATA && GAME_DATA.RODS) || [];
        return rods[GameState.rodRankIndex] || rods[0] || null;
    },

    // 強さの段階（0〜4）。rank が無い竿は番号のまま
    rank(rod = this.current()) {
        if (!rod) return 0;
        if (typeof rod.rank === 'number') return rod.rank;
        const idx = (GAME_DATA.RODS || []).indexOf(rod);
        return Math.max(0, Math.min(4, idx));
    },

    effects(type) {
        const rod = this.current();
        if (!rod || !Array.isArray(rod.effects)) return [];
        return rod.effects.filter(e => e.type === type).map(e => Object.assign({ fromRod: true }, e));
    },

    // 系統の出やすさ（竿＋一時効果の category_lure）
    categoryMult(key) {
        if (!key || typeof GameState === 'undefined') return 1;
        let m = 1;
        GameState.getEffectsByType('category_lure').forEach(e => {
            if (e.category === key) m *= (e.value || 1);
        });
        return m;
    },

    init() {
        if (this._wrapped || typeof GameState === 'undefined') return;
        this._wrapped = true;
        const self = this;

        const origEffects = GameState.getEffectsByType.bind(GameState);
        GameState.getEffectsByType = function (type) {
            const list = origEffects(type);
            self.effects(type).forEach(e => list.push(e));
            return list;
        };

        if (typeof WorldManager !== 'undefined' && WorldManager.weightMult) {
            const origWeight = WorldManager.weightMult.bind(WorldManager);
            WorldManager.weightMult = function (fish) {
                const base = origWeight(fish);
                const key = WorldManager.getCategoryKey ? WorldManager.getCategoryKey(fish) : null;
                return base * self.categoryMult(key);
            };
        }
    },

    // ショップ用：効果の一覧（説明が無ければ型から作る）
    effectText(rod) {
        return rod && rod.effectText ? rod.effectText : '';
    }
};

if (typeof window !== 'undefined') window.RodManager = RodManager;
