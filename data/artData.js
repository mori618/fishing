// ========================================
// 生成した絵（images/）を各データに結びつける
// 絵文字やアイコン文字のかわりに、ここで決めた画像を表示する（js/ArtManager.js）
// ========================================
(function attachArt() {
    const G = (typeof window !== 'undefined') ? window.GAME_DATA : null;
    if (!G) return;

    // 魚（自動で描いていたSVGのかわりにイラスト）
    (G.FISH || []).forEach(f => {
        if (/^fish_[a-z]+\d+$/.test(f.id)) f.image = `images/fish/${f.id}.webp`;
    });

    // ボス
    (G.BOSSES || []).forEach(b => { b.image = `images/boss/${b.id}.webp`; });

    // ふしぎアイテムと、そこから生まれる・現れるもの
    const BORN = {
        wonder_frog_egg: 'frog', wonder_slime_egg: 'slime', wonder_stray_kitten: 'kitten',
        wonder_turtle_egg: 'turtle', wonder_kappa: 'kappa', wonder_fairy: 'fairy',
        wonder_cockatrice_egg: 'cockatrice', wonder_griffon_egg: 'griffon', wonder_dragon_egg: 'dragon',
        wonder_phoenix_egg: 'phoenix', wonder_mermaid: 'mermaid', wonder_rainbow: 'rainbow',
        wonder_aurora_shard: 'aurora', wonder_teru: 'teru', wonder_rain_frog: 'raincloud',
        wonder_snow_globe: 'snow'
    };
    (G.WONDER_ITEMS || []).forEach(w => {
        w.image = `images/wonder/${w.id}.webp`;
        w.resultImage = BORN[w.id] ? `images/wonder/born_${BORN[w.id]}.webp` : w.image;
    });

    // 系統（釣れる物の14系統）
    Object.values(G.CATCH_CATEGORIES || {}).forEach(c => { c.image = `images/icon/cat_${c.key}.webp`; });

    // 時間帯・天気（images/ui/icon_w_*.webp）
    (G.TIME_BANDS || []).forEach(b => { b.image = `images/ui/icon_w_${b.id}.webp`; });
    (G.WEATHERS || []).forEach(w => { w.image = `images/ui/icon_w_${w.id}.webp`; });

    // スキルの系統アイコン（白い線）とレア度の丸枠
    G.SKILL_GROUP_ICONS = {
        '強化グループ': 'power', '商売グループ': 'trade', '捕獲グループ': 'catch', '探索グループ': 'search',
        '特殊効果グループ': 'effect', '技術グループ': 'tech', '便利グループ': 'util', '宝物グループ': 'treasure',
        '成長グループ': 'growth', '収集ボーナス': 'collect', '特殊スキル': 'special', '系統グループ': 'category',
        '天候グループ': 'weather', 'ふしぎグループ': 'wonder', 'たい焼きグループ': 'taiyaki'
    };
    G.SKILL_TIER_FRAME = ['D', 'C', 'B', 'A', 'S'];   // tier 0〜4 → images/icon/frame_<x>.webp

    // 船・燃料・着せ替え
    (G.SHIPS || []).forEach((s, i) => { s.image = `images/port/ship_${Math.min(3, i + 1)}.webp`; });
    (G.FUELS || []).forEach((s, i) => { s.image = `images/port/fuel_${Math.min(3, i + 1)}.webp`; });
    (G.SKINS || []).forEach(s => {
        const key = s.id === 'skin_default' || !s.id ? 'skin_default' : s.id;
        s.image = `images/skin/${key}.webp`;
    });
})();
