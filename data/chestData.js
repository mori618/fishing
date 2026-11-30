// ========================================
// 宝箱の種類（js/TreasureManager.js）
// ========================================
// tier   … 中身の土台（TREASURE_CONFIG.lootTables の WOOD / SILVER / GOLD）
// weight … 出やすさ（同じ tier の中で比べる）
// when   … 時間帯・天気で出やすさが変わる { band: {id: 倍率}, weather: {id: 倍率} }
// mult   … 土台の中身の倍率 { money, bait, skill }（skill はスキル抽選の確率）
// gifts  … 追加でもらえるもの（WonderManager.applyGifts の形。money/exp/bait は投数ぶん）
// skillGroups … スキルが出たとき、この系統のスキルから選ぶ
// risk   … 開けるまで中身がわからない箱（{ chance, gifts }: chance で gifts の代わりに外れ）
// 画像は images/chest/<id>_closed.webp / <id>_open.webp

const CHESTS = [
    // ---------- 木（よく出る） ----------
    {
        id: 'small', name: '小さな宝箱', tier: 'WOOD', weight: 28,
        description: '手のひらサイズ。中身はちょっぴりだけど、よく見つかる',
        trend: 'お金と餌が少し',
        mult: { money: 0.6, bait: 0.6, skill: 0.6 }
    },
    {
        id: 'wood', name: '木の宝箱', tier: 'WOOD', weight: 34,
        description: '古びた木製の宝箱。中身は…',
        trend: 'ふつう'
    },
    {
        id: 'iron', name: '鉄の宝箱', tier: 'WOOD', weight: 12,
        description: 'ずっしり重い鉄の箱。餌がぎっしり詰まっている',
        trend: '餌がたくさん',
        mult: { money: 0.5, bait: 3, skill: 0.5 }
    },
    {
        id: 'grass', name: '草の宝箱', tier: 'WOOD', weight: 7,
        when: { band: { morning: 3 }, weather: { rain: 2 } },
        description: '草と花に埋もれた箱。開けると草木の香りが広がる',
        trend: '餌＋しばらく植物と動物が出やすい（朝・雨に出やすい）',
        mult: { bait: 2 },
        gifts: [{ type: 'buff', buff: { name: '草木の香り', emoji: '🌿', casts: 6, effects: [{ type: 'category_lure', category: 'plant', value: 3 }, { type: 'category_lure', category: 'animal', value: 2 }] } }]
    },
    {
        id: 'bottle', name: 'ボトルメール', tier: 'WOOD', weight: 7,
        description: '海を漂ってきた小瓶。だれかの手紙が入っている',
        trend: 'お金は少ないけど、ふしぎな出来事が起きる',
        mult: { money: 0.3, bait: 0.3, skill: 0 },
        gifts: [{ type: 'exp', levels: 0.15 }],
        letters: true
    },
    {
        id: 'fish', name: '魚の宝箱', tier: 'WOOD', weight: 8,
        description: '魚の形の宝箱。ぴちぴち跳ねている',
        trend: 'フィーバーゲージが一気にたまる',
        gifts: [{ type: 'fever', n: 4 }]
    },

    // ---------- 銀（ときどき） ----------
    {
        id: 'silver', name: '銀の宝箱', tier: 'SILVER', weight: 30,
        description: '装飾が施された銀色の宝箱。期待できそう',
        trend: 'ふつう'
    },
    {
        id: 'large', name: '大きな宝箱', tier: 'SILVER', weight: 14,
        description: '両手で抱えるほど大きな宝箱',
        trend: '中身の量が2倍',
        mult: { money: 2, bait: 2, skill: 1.5 }
    },
    {
        id: 'wave', name: '波の宝箱', tier: 'SILVER', weight: 9,
        when: { weather: { rain: 2.5, storm: 3 } },
        description: '波をまとった宝箱。ざぶんと海の生き物があふれ出す',
        trend: 'しばらく海の生き物が出やすく売値アップ（雨・雷雨に出やすい）',
        gifts: [{ type: 'buff', buff: { name: '大漁の波', emoji: '🌊', casts: 8, priceMult: 1.2, effects: [{ type: 'category_lure', category: 'sea', value: 3 }] } }]
    },
    {
        id: 'cloud', name: '雲の宝箱', tier: 'SILVER', weight: 8,
        when: { weather: { sunny: 1.5, cloudy: 2.5 } },
        description: 'ふわふわの雲でできた宝箱。開けると空模様が変わる',
        trend: '珍しい天気を呼ぶ＋ガチャチケット（晴れ・くもりに出やすい）',
        gifts: [{ type: 'ticket', n: 1 }],
        rareWeather: true
    },
    {
        id: 'mechanical', name: '機械の宝箱', tier: 'SILVER', weight: 9,
        description: '歯車じかけの宝箱。カチカチと音がする',
        trend: '強化・技術のスキルが出やすい＋しばらく機械と道具が出やすい',
        mult: { skill: 2 },
        skillGroups: ['強化グループ', '技術グループ', '捕獲グループ'],
        gifts: [{ type: 'buff', buff: { name: '歯車の音', emoji: '⚙️', casts: 6, effects: [{ type: 'category_lure', category: 'machine', value: 3 }, { type: 'category_lure', category: 'tool', value: 2 }] } }]
    },
    {
        id: 'pirate', name: '海賊の宝箱', tier: 'SILVER', weight: 9,
        when: { weather: { fog: 3 }, band: { night: 1.5 } },
        description: 'ドクロの旗がついた海賊の箱。金貨がじゃらじゃら',
        trend: 'お金が3倍＋ガチャチケット（霧・夜に出やすい）',
        mult: { money: 3, bait: 0.5, skill: 0.5 },
        gifts: [{ type: 'ticket', n: 2 }]
    },
    {
        id: 'shark', name: 'サメの宝箱', tier: 'SILVER', weight: 6,
        description: '宝箱…じゃなくてサメ！？ 開けるとかみつかれるかも',
        trend: '半分の確率でかまれて中身なし。当たればお金5倍',
        mult: { money: 5, bait: 2, skill: 2 },
        risk: { chance: 0.5, text: '🦈 ガブッ！ 中身を食べられてしまった…', lose: true }
    },

    // ---------- 金（めずらしい） ----------
    {
        id: 'gold', name: '金の宝箱', tier: 'GOLD', weight: 28,
        description: '眩い輝きを放つ純金の宝箱。最高のお宝が入っているかも！',
        trend: 'ふつう'
    },
    {
        id: 'ruby', name: 'ルビーの宝箱', tier: 'GOLD', weight: 12,
        when: { band: { evening: 2.5 } },
        description: '燃えるように赤いルビーの宝箱',
        trend: 'お金が3倍＋フィーバーゲージ（夕方に出やすい）',
        mult: { money: 3 },
        gifts: [{ type: 'fever', n: 3 }]
    },
    {
        id: 'emerald', name: 'エメラルドの宝箱', tier: 'GOLD', weight: 12,
        when: { band: { morning: 2 }, weather: { sakura: 4 } },
        description: '深い緑のエメラルドの宝箱',
        trend: '経験値がたくさん＋餌（朝・桜吹雪に出やすい）',
        mult: { bait: 2 },
        gifts: [{ type: 'exp', levels: 0.6 }]
    },
    {
        id: 'diamond', name: 'ダイヤの宝箱', tier: 'GOLD', weight: 8,
        when: { weather: { snow: 4 } },
        description: '透きとおるダイヤモンドの宝箱',
        trend: '上位スキルが出やすい（雪に出やすい）',
        mult: { money: 0.8, skill: 2.5 },
        skillTierUp: 1
    },
    {
        id: 'magic', name: '魔法の宝箱', tier: 'GOLD', weight: 9,
        when: { weather: { aurora: 4 }, band: { night: 1.5 } },
        description: '魔法陣が光る宝箱。ふしぎなものが飛び出す',
        trend: 'ふしぎ・天候のスキル＋ふしぎな釣果（オーロラ・夜に出やすい）',
        mult: { skill: 2 },
        skillGroups: ['ふしぎグループ', '天候グループ', '系統グループ'],
        gifts: [{ type: 'buff', buff: { name: '魔法の残り香', emoji: '🔮', casts: 6, effects: [{ type: 'wonder_chance', value: 0.15 }, { type: 'category_lure', category: 'magic', value: 3 }] } }]
    },
    {
        id: 'future', name: '未来の宝箱', tier: 'GOLD', weight: 8,
        when: { weather: { meteor: 4 } },
        description: '光るラインが走る未来の宝箱。時間がゆがんでいる',
        trend: '時間帯が進み、経験値とガチャチケット（流星群に出やすい）',
        gifts: [{ type: 'exp', levels: 0.4 }, { type: 'ticket', n: 2 }],
        skipBand: true
    },
    {
        id: 'demon', name: '魔の宝箱', tier: 'GOLD', weight: 7,
        when: { band: { night: 3 }, weather: { storm: 2 } },
        description: '角の生えた禍々しい宝箱。開けるか、やめるか…',
        trend: '大当たり（お金6倍＋上位スキル）か、呪い（餌を失う）（夜・雷雨に出やすい）',
        mult: { money: 6, skill: 2.5 },
        skillTierUp: 1,
        risk: { chance: 0.35, text: '😈 呪われた！ 餌を少し失った…', curseBait: 0.3 }
    },
    {
        id: 'dragon', name: '竜の宝箱', tier: 'GOLD', weight: 5,
        when: { weather: { storm: 3 } },
        description: '竜のうろこでできた宝箱。竜の怒りを呼ぶかもしれない',
        trend: 'お金4倍＋しばらくパワーアップ。ときどきボスを呼ぶ（雷雨に出やすい）',
        mult: { money: 4, skill: 1.5 },
        gifts: [{ type: 'buff', buff: { name: '竜の血', emoji: '🐉', casts: 8, effects: [{ type: 'power_boost', rate: 0.5 }] } }],
        bossChance: 0.3
    },
    {
        id: 'legendary', name: '伝説の宝箱', tier: 'GOLD', weight: 2,
        description: '王冠と翼の紋章。伝説に語られる宝箱',
        trend: 'すべてが豪華。上位スキル確定',
        mult: { money: 5, bait: 3, skill: 3 },
        skillTierUp: 1,
        guaranteedSkill: true,
        gifts: [{ type: 'ticket', n: 3 }, { type: 'fever', n: 5 }]
    }
];

const CHEST_TIER_LABEL = { WOOD: '木', SILVER: '銀', GOLD: '金' };

if (typeof window !== 'undefined' && window.GAME_DATA) {
    window.GAME_DATA.CHESTS = CHESTS;
    window.GAME_DATA.CHEST_TIER_LABEL = CHEST_TIER_LABEL;
}
