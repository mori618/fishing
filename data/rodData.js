// ========================================
// 竿の特殊効果と「特別な竿」（data/gameData.js の RODS に足す）
// ========================================
// 竿の項目:
//   rank    … 強さの段階 0〜4（木・竹・カーボン・チタン・伝説に相当）。宝箱やボスの報酬段階、スキル枠に使う
//   art     … images/rod/<art>.webp（釣り画面で表示する竿の絵）
//   series  … ショップでの分類
//   effects … 装備中だけ有効になる効果（スキルと同じ効果の型。GameState.getEffectsByType に足される）
//   effectText … ショップに出す説明
// 竿だけの効果の型（js/RodManager.js が処理）:
//   category_lure { category, value } … その系統が value 倍出やすい
//   chest_lure    { chest, value }    … その宝箱が value 倍出やすい（data/chestData.js の id）

const ROD_EFFECTS_BASE = {
    wooden_rod: {
        rank: 0, art: 'rod_wood', series: 'main',
        effects: [{ type: 'xp_boost', value: 0.2 }, { type: 'chest_lure', chest: 'small', value: 2 }],
        effectText: '経験値+20%、小さな宝箱が出やすい'
    },
    bamboo_rod: {
        rank: 1, art: 'rod_bamboo', series: 'main',
        effects: [{ type: 'bait_save', value: 0.1 }, { type: 'category_lure', category: 'plant', value: 1.5 }],
        effectText: '餌が10%で戻る、植物が出やすい'
    },
    carbon_rod: {
        rank: 2, art: 'rod_carbon', series: 'main',
        effects: [{ type: 'gauge_slow', value: 0.1 }, { type: 'wait_time_reduction', value: 0.1 }],
        effectText: 'ゲージ-10%、待ち時間-10%'
    },
    titanium_rod: {
        rank: 3, art: 'rod_titanium', series: 'main',
        effects: [{ type: 'catch_boost', value: 0.05 }, { type: 'chest_lure', chest: 'iron', value: 3 }],
        effectText: '捕獲率+5%、鉄の宝箱が出やすい'
    },
    legendary_rod: {
        rank: 4, art: 'rod_legend', series: 'main',
        effects: [{ type: 'rare_boost', value: 0.2 }, { type: 'treasure_quality', value: 1.2 }, { type: 'chest_lure', chest: 'legendary', value: 2 }],
        effectText: 'レア+20%、宝箱の中身が少し豪華、伝説の宝箱が出やすい'
    }
};

// 同じ段階のメインの竿より少し弱く、そのぶん効果が強い
const SPECIAL_RODS = [
    // ---------- 自然の竿（序盤〜中盤） ----------
    {
        id: 'leaf_rod', name: '若葉の竿', rank: 1, art: 'rod_leaf', series: 'nature',
        basePower: 24, starPowerBonus: 5, price: 8000, upgradeCosts: [4000, 6000, 8000, 12000, 15000],
        description: 'つるが巻きついた若葉の竿。草木がよく寄ってくる',
        effects: [{ type: 'bait_save', value: 0.25 }, { type: 'category_lure', category: 'plant', value: 2.5 }, { type: 'chest_lure', chest: 'grass', value: 4 }],
        effectText: '餌が25%で戻る、植物が2.5倍、草の宝箱が出やすい'
    },
    {
        id: 'flame_rod', name: '炎の竿', rank: 1, art: 'rod_fire', series: 'nature',
        basePower: 26, starPowerBonus: 5, price: 9000, upgradeCosts: [4000, 6000, 8000, 12000, 15000],
        description: 'ほんのり温かい炎の竿。焼けたいい匂いがする',
        effects: [{ type: 'fever_charge', value: 0.3 }, { type: 'category_lure', category: 'food', value: 2.5 }],
        effectText: 'フィーバーゲージ+30%、食べ物が2.5倍'
    },
    {
        id: 'sailor_rod', name: '船乗りの竿', rank: 1, art: 'rod_sailor', series: 'nature',
        basePower: 24, starPowerBonus: 5, price: 12000, upgradeCosts: [4000, 6000, 8000, 12000, 15000],
        description: '舵輪と帆のついた船乗りの竿。沈没船のお宝に縁がある',
        effects: [{ type: 'treasure_boost', value: 0.03 }, { type: 'category_lure', category: 'vehicle', value: 2.5 }, { type: 'chest_lure', chest: 'pirate', value: 4 }],
        effectText: '宝箱+3%、乗り物が2.5倍、海賊の宝箱が出やすい'
    },
    {
        id: 'wave_rod', name: '波の竿', rank: 2, art: 'rod_wave', series: 'nature',
        basePower: 50, starPowerBonus: 8, price: 60000, upgradeCosts: [40000, 60000, 100000, 150000, 200000],
        description: '波しぶきの竿。荒れた海ほど調子がいい',
        effects: [{ type: 'bad_weather_price', value: 0.25 }, { type: 'category_lure', category: 'sea', value: 2.5 }, { type: 'chest_lure', chest: 'wave', value: 4 }],
        effectText: '悪天候で売値+25%、海の生き物が2.5倍、波の宝箱が出やすい'
    },
    {
        id: 'cloud_rod', name: '雲の竿', rank: 2, art: 'rod_cloud', series: 'nature',
        basePower: 48, starPowerBonus: 8, price: 70000, upgradeCosts: [40000, 60000, 100000, 150000, 200000],
        description: 'ふわふわの雲の竿。空の機嫌が変わりやすくなる',
        effects: [{ type: 'rare_weather_boost', value: 1 }, { type: 'weather_change', value: -0.3 }, { type: 'chest_lure', chest: 'cloud', value: 4 }],
        effectText: '珍しい天気が2倍、天気が変わりやすい、雲の宝箱が出やすい'
    },

    // ---------- 幻想の竿（中盤〜終盤） ----------
    {
        id: 'gear_rod', name: '歯車の竿', rank: 2, art: 'rod_gear', series: 'fantasy',
        basePower: 50, starPowerBonus: 8, price: 80000, upgradeCosts: [40000, 60000, 100000, 150000, 200000],
        description: '歯車じかけの竿。リールの巻きがとても軽い',
        effects: [{ type: 'gauge_slow', value: 0.25 }, { type: 'category_lure', category: 'machine', value: 2.5 }, { type: 'chest_lure', chest: 'mechanical', value: 4 }],
        effectText: 'ゲージ-25%、機械が2.5倍、機械の宝箱が出やすい'
    },
    {
        id: 'paladin_rod', name: '聖騎士の竿', rank: 2, art: 'rod_paladin', series: 'fantasy',
        basePower: 52, starPowerBonus: 8, price: 90000, upgradeCosts: [40000, 60000, 100000, 150000, 200000],
        description: '盾の紋章の竿。失敗しかけても持ちこたえる',
        effects: [{ type: 'second_chance', value: 0.3 }, { type: 'red_zone_boost', value: 0.3 }, { type: 'category_lure', category: 'weapon', value: 2 }],
        effectText: '白ゾーン失敗の30%を成功に、赤ゾーン+30%、武器が2倍'
    },
    {
        id: 'magic_rod', name: '魔法の竿', rank: 3, art: 'rod_magic', series: 'fantasy',
        basePower: 90, starPowerBonus: 14, price: 700000, upgradeCosts: [500000, 600000, 900000, 1300000, 1800000],
        description: '星の宝玉の竿。ふしぎなものを呼び寄せる',
        effects: [{ type: 'wonder_chance', value: 0.05 }, { type: 'category_lure', category: 'magic', value: 2.5 }, { type: 'chest_lure', chest: 'magic', value: 4 }],
        effectText: 'ふしぎな釣果+5%、魔法が2.5倍、魔法の宝箱が出やすい'
    },
    {
        id: 'star_rod', name: '星屑の竿', rank: 3, art: 'rod_star', series: 'fantasy',
        basePower: 88, starPowerBonus: 14, price: 750000, upgradeCosts: [500000, 600000, 900000, 1300000, 1800000],
        description: 'きらめく星屑の竿。釣るたびに腕が上がる',
        effects: [{ type: 'xp_boost', value: 0.6 }, { type: 'category_lure', category: 'nature', value: 2 }, { type: 'chest_lure', chest: 'future', value: 3 }],
        effectText: '経験値+60%、自然現象が2倍、未来の宝箱が出やすい'
    },
    {
        id: 'demon_rod', name: '魔王の竿', rank: 3, art: 'rod_demon', series: 'fantasy',
        basePower: 110, starPowerBonus: 15, price: 900000, upgradeCosts: [500000, 600000, 900000, 1300000, 1800000],
        description: 'こうもりの翼の竿。ボスを挑発してしまう',
        effects: [{ type: 'boss_lure', value: 1.5 }, { type: 'catch_boost', value: 0.08 }, { type: 'chest_lure', chest: 'demon', value: 4 }],
        effectText: 'ボス+150%、捕獲率+8%、魔の宝箱が出やすい'
    },

    // ---------- 竜の竿（最終盤） ----------
    {
        id: 'fire_dragon_rod', name: '炎竜の竿', rank: 4, art: 'rod_dragon_fire', series: 'dragon',
        basePower: 190, starPowerBonus: 24, price: 6000000, upgradeCosts: [3000000, 4500000, 5500000, 6500000, 7500000],
        description: '炎竜が巻きついた竿。力ずくで引き寄せる',
        effects: [{ type: 'power_boost', value: 60 }, { type: 'fever_charge', value: 0.5 }, { type: 'chest_lure', chest: 'dragon', value: 5 }],
        effectText: 'パワー+60、フィーバーゲージ+50%、竜の宝箱が出やすい'
    },
    {
        id: 'ice_dragon_rod', name: '氷竜の竿', rank: 4, art: 'rod_dragon_ice', series: 'dragon',
        basePower: 170, starPowerBonus: 22, price: 6000000, upgradeCosts: [3000000, 4500000, 5500000, 6500000, 7500000],
        description: '氷竜の竿。時間が止まったように落ち着いて釣れる',
        effects: [{ type: 'gauge_slow', value: 0.35 }, { type: 'hit_window_mult', value: 2 }, { type: 'category_lure', category: 'sea', value: 2 }, { type: 'chest_lure', chest: 'diamond', value: 4 }],
        effectText: 'ゲージ-35%、HIT受付2倍、海の生き物が2倍、ダイヤの宝箱が出やすい'
    },
    {
        id: 'dark_dragon_rod', name: '闇竜の竿', rank: 4, art: 'rod_dragon_dark', series: 'dragon',
        basePower: 180, starPowerBonus: 23, price: 7000000, upgradeCosts: [3000000, 4500000, 5500000, 6500000, 7500000],
        description: '闇竜の竿。レアなものと強敵ばかりが寄ってくる',
        effects: [{ type: 'rare_boost', value: 0.8 }, { type: 'boss_lure', value: 2 }, { type: 'chest_lure', chest: 'demon', value: 3 }],
        effectText: 'レア+80%、ボス+200%、魔の宝箱が出やすい'
    },
    {
        id: 'holy_dragon_rod', name: '聖竜の竿', rank: 4, art: 'rod_dragon_holy', series: 'dragon',
        basePower: 175, starPowerBonus: 22, price: 8000000, upgradeCosts: [3000000, 4500000, 5500000, 6500000, 7500000],
        description: '光の竜の竿。お宝の気配に敏感',
        effects: [{ type: 'treasure_boost', value: 0.06 }, { type: 'treasure_quality', value: 1.8 }, { type: 'chest_lure', chest: 'legendary', value: 4 }],
        effectText: '宝箱+6%、中身がとても豪華、伝説の宝箱が出やすい'
    },
    {
        id: 'flower_dragon_rod', name: '花竜の竿', rank: 4, art: 'rod_dragon_flower', series: 'dragon',
        basePower: 175, starPowerBonus: 22, price: 7000000, upgradeCosts: [3000000, 4500000, 5500000, 6500000, 7500000],
        description: '花をまとった竜の竿。季節外れの桜を呼ぶ',
        effects: [{ type: 'bait_save', value: 0.5 }, { type: 'rare_weather_boost', value: 2 }, { type: 'category_lure', category: 'plant', value: 2 }, { type: 'chest_lure', chest: 'emerald', value: 4 }],
        effectText: '餌が50%で戻る、珍しい天気が3倍、植物が2倍、エメラルドの宝箱が出やすい'
    }
];

// 追加の竿（画像 images/rod/<art>.webp がそろっているものだけ使う。js/RodManager.js が確認）
const EXTRA_RODS = [
    {
        id: 'lucky_cat_rod', name: '招き猫の竿', rank: 2, art: 'rod_lucky_cat', series: 'fun',
        basePower: 46, starPowerBonus: 8, price: 120000, upgradeCosts: [40000, 60000, 100000, 150000, 200000],
        description: '小判と鈴の竿。お金がお金を呼ぶ',
        effects: [{ type: 'price_boost', value: 0.3 }, { type: 'chest_lure', chest: 'ruby', value: 4 }],
        effectText: '売値+30%、ルビーの宝箱が出やすい'
    },
    {
        id: 'clock_rod', name: '時計の竿', rank: 2, art: 'rod_clock', series: 'fun',
        basePower: 46, starPowerBonus: 8, price: 100000, upgradeCosts: [40000, 60000, 100000, 150000, 200000],
        description: '歯車と砂時計の竿。時間の流れが速くなる',
        effects: [{ type: 'time_speed', value: -0.5 }, { type: 'weather_change', value: -0.4 }, { type: 'wait_time_reduction', value: 0.3 }],
        effectText: '時間帯と天気がどんどん変わる、待ち時間-30%'
    },
    {
        id: 'rainbow_rod', name: '虹の竿', rank: 3, art: 'rod_rainbow', series: 'fun',
        basePower: 86, starPowerBonus: 14, price: 800000, upgradeCosts: [500000, 600000, 900000, 1300000, 1800000],
        description: '七色の竿。いろんな系統を釣るほど高く売れる',
        effects: [{ type: 'rainbow_net', perKind: 0.05 }, { type: 'rare_weather_boost', value: 1 }],
        effectText: '直近10回の系統の数×5%売値アップ、珍しい天気が2倍'
    },
    {
        id: 'bone_rod', name: '骨の竿', rank: 1, art: 'rod_bone', series: 'fun',
        basePower: 22, starPowerBonus: 5, price: 15000, upgradeCosts: [4000, 6000, 8000, 12000, 15000],
        description: 'ドクロとキャンドルの竿。がらくたと幽霊に好かれる',
        effects: [{ type: 'category_lure', category: 'junk', value: 3 }, { type: 'price_boost', value: 0.15 }, { type: 'wonder_chance', value: 0.03 }, { type: 'chest_lure', chest: 'shark', value: 3 }],
        effectText: 'がらくたが3倍、売値+15%、ふしぎな釣果+3%、サメの宝箱が出やすい'
    },
    {
        id: 'chest_rod', name: '宝箱の竿', rank: 3, art: 'rod_chest', series: 'fun',
        basePower: 84, starPowerBonus: 14, price: 1000000, upgradeCosts: [500000, 600000, 900000, 1300000, 1800000],
        description: 'グリップに小さな宝箱がついた竿。宝箱ばかり釣れる',
        effects: [{ type: 'treasure_boost', value: 0.1 }, { type: 'treasure_quantity', value: 0.5 }, { type: 'chest_lure', chest: 'large', value: 3 }],
        effectText: '宝箱+10%、中身の量+50%、大きな宝箱が出やすい'
    },
    // ---------- たい焼き（js/TaiyakiManager.js） ----------
    {
        id: 'taiyaki_rod', name: 'たい焼きの竿', rank: 2, art: 'rod_taiyaki', series: 'fun',
        basePower: 46, starPowerBonus: 8, price: 150000, upgradeCosts: [40000, 60000, 100000, 150000, 200000],
        description: 'たい焼きがしがみついた竿。たい焼きの匂いがして仲間が寄ってくる',
        effects: [{ type: 'taiyaki_chance', value: 0.04 }, { type: 'taiyaki_new_lure', value: 2 }, { type: 'category_lure', category: 'food', value: 1.5 }],
        effectText: 'たい焼き+4%、まだ図鑑にないたい焼きが2倍、食べ物が1.5倍'
    },
    {
        id: 'golden_taiyaki_rod', name: '金のたい焼きの竿', rank: 4, art: 'rod_taiyaki_gold', series: 'fun',
        basePower: 170, starPowerBonus: 22, price: 7500000, upgradeCosts: [3000000, 4500000, 5500000, 6500000, 7500000],
        description: '金色のながーいたい焼きが巻きついた竿。つないだたい焼きが金色に輝く',
        effects: [{ type: 'taiyaki_chance', value: 0.06 }, { type: 'taiyaki_link_bonus', value: 2 }, { type: 'taiyaki_gift', value: 0.5 }],
        effectText: 'たい焼き+6%、連結たい焼きのごほうびが胴2つぶん多い、たい焼きのプレゼント+50%'
    }
];

const ROD_SERIES = [
    { id: 'main', name: 'メインの竿' },
    { id: 'nature', name: '自然の竿' },
    { id: 'fantasy', name: '幻想の竿' },
    { id: 'fun', name: 'ふしぎな竿' },
    { id: 'dragon', name: '竜の竿' }
];

(function registerRods() {
    const G = (typeof window !== 'undefined' && window.GAME_DATA) ? window.GAME_DATA : null;
    if (!G || !Array.isArray(G.RODS)) return;
    G.RODS.forEach(rod => Object.assign(rod, ROD_EFFECTS_BASE[rod.id] || {}));
    // 並び順はセーブ（竿の番号）を変えないよう、末尾に足す
    SPECIAL_RODS.concat(EXTRA_RODS).forEach(rod => {
        if (!G.RODS.some(r => r.id === rod.id)) G.RODS.push(rod);
    });
    G.ROD_SERIES = ROD_SERIES;
})();
