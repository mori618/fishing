// ========================================
// 天気・時間帯・ボスのデータ
// 処理: js/WorldManager.js（時間帯・天気・系統シナジー） / js/BossManager.js（ボス）
// ========================================
//
// 時間帯はゲーム内の時間。1投ごとに進み、castsPerBand 投で次の時間帯へ（朝→昼→夕→夜→朝…）
// 天気は weatherMin〜weatherMax 投ごとに抽選しなおす
//
// categoryWeights: 系統キー → 出やすさの倍率（同じランクの中での出やすさだけを変える。ランクの出やすさは変えない）
//   系統キーは data/catchItems.js の categoryKey。もともとの魚(GAME_DATA.FISH の最初の35種)は 'fish'
// effects: 既存スキルと同じ書式の効果（GameState.getEffectsByType に足される）
// priceMult / powerMult: 釣ったものの売値・引きの強さの倍率

const WORLD_CONFIG = {
    castsPerBand: 6,        // 1つの時間帯が続く投数（6投 × 4 = 24投で1日）
    weatherMin: 4,          // 天気が続く投数（最短）
    weatherMax: 8,          // 天気が続く投数（最長）
    afterRainCasts: 3,      // 「雨上がり」スキル: 天気が変わった直後に効く投数
    focusMinItems: 5,       // 「いまの狙い目」に選ばれる系統の最低種類数
    recentSize: 10          // 「七色の網」で数える直近の釣果数
};

const TIME_BANDS = [
    {
        id: 'morning', name: '朝', emoji: '🌅', icon: 'wb_twilight',
        sky: ['#ffb38a', '#ffe2b8'],          // 空の色（上 → 地平線）
        categoryWeights: { bird: 2, plant: 1.4, veggie: 1.4, insect: 1.5 },
        effects: [{ type: 'wait_time_reduction', value: 0.1 }],
        note: '鳥・植物・野菜が出やすい / 待ち時間-10%'
    },
    {
        id: 'day', name: '昼', emoji: '☀️', icon: 'light_mode',
        sky: ['#5fb8f0', '#b5e3ff'],
        categoryWeights: { vehicle: 1.6, people: 1.5, tool: 1.3, toy: 1.3 },
        effects: [],
        note: '乗り物・人・道具が出やすい'
    },
    {
        id: 'evening', name: '夕', emoji: '🌇', icon: 'wb_twilight',
        sky: ['#6a4c93', '#ff8c5a'],
        categoryWeights: { animal: 1.6, food: 1.5, sweets: 1.4, junk: 1.3 },
        effects: [{ type: 'rare_boost', value: 0.15 }],
        note: '動物・食べ物が出やすい / レア出現率アップ'
    },
    {
        id: 'night', name: '夜', emoji: '🌙', icon: 'dark_mode',
        sky: ['#0b1026', '#28325e'],
        categoryWeights: { yokai: 3, magic: 1.6, space: 2.2, sea: 1.3, treasure: 1.2 },
        effects: [{ type: 'title_boost', value: 1.3 }],
        note: 'お化け・魔法・宇宙が出やすい / ヌシ(称号)が出やすい'
    }
];

// weight: 抽選の重み / bands: その時間帯にだけ起きる（省略で全時間帯） / rare: 珍しい天気（気象予報士で出やすくなる）
const WEATHERS = [
    {
        id: 'sunny', name: '晴れ', emoji: '☀️', nightEmoji: '🌙', weight: 34,
        categoryWeights: { plant: 1.5, veggie: 1.4, insect: 2, bird: 1.3 },
        effects: [],
        note: '植物・虫が出やすい'
    },
    {
        id: 'cloudy', name: 'くもり', emoji: '☁️', weight: 18,
        categoryWeights: { junk: 1.6, tool: 1.4, machine: 1.2 },
        effects: [],
        note: 'ガラクタ・道具が出やすい'
    },
    {
        id: 'rain', name: '雨', emoji: '🌧️', weight: 16, bad: true,
        categoryWeights: { fish: 1.6, sea: 1.8, animal: 1.2, nature: 1.4 },
        effects: [{ type: 'wait_time_reduction', value: 0.15 }],
        note: '魚・海の生き物が出やすい / 待ち時間-15%'
    },
    {
        id: 'storm', name: '雷雨', emoji: '⛈️', weight: 7, bad: true,
        categoryWeights: { machine: 2, magic: 1.5, weapon: 1.6, vehicle: 1.3 },
        effects: [],
        priceMult: 1.3, powerMult: 1.2,
        note: '機械・武器が出やすい / 引きが強いが売値+30%'
    },
    {
        id: 'fog', name: '霧', emoji: '🌫️', weight: 8, bad: true,
        bandWeight: { morning: 2, night: 1.5 },
        categoryWeights: { yokai: 3, people: 1.8, ancient: 2.5, treasure: 1.3 },
        effects: [{ type: 'wonder_chance', value: 0.04 }],
        note: 'お化け・人・古代が出やすい / ふしぎな釣果が出やすい'
    },
    {
        id: 'snow', name: '雪', emoji: '❄️', weight: 6, bad: true,
        categoryWeights: { sweets: 2.2, food: 1.6, toy: 1.6 },
        effects: [{ type: 'bait_save', value: 0.15 }],
        note: 'スイーツ・おもちゃが出やすい / 餌が戻りやすい'
    },
    {
        id: 'sakura', name: '桜吹雪', emoji: '🌸', weight: 4, rare: true, bands: ['morning', 'day'],
        categoryWeights: { plant: 2.2, veggie: 1.5, treasure: 1.6 },
        effects: [{ type: 'title_boost', value: 2 }],
        note: '【珍しい】植物・お宝が出やすい / ヌシ(称号)が2倍出やすい'
    },
    {
        id: 'aurora', name: 'オーロラ', emoji: '🌌', weight: 4.5, rare: true, bands: ['evening', 'night'],
        categoryWeights: { magic: 2.2, space: 3, nature: 2 },
        effects: [{ type: 'rare_boost', value: 0.5 }],
        note: '【珍しい】魔法・宇宙が出やすい / レア出現率+50%'
    },
    {
        id: 'meteor', name: '流星群', emoji: '🌠', weight: 4, rare: true, bands: ['night'],
        categoryWeights: { space: 4, treasure: 1.6, magic: 1.5 },
        effects: [{ type: 'treasure_boost', value: 0.05 }, { type: 'wonder_chance', value: 0.03 }],
        note: '【とても珍しい】宇宙が大量に出る / 宝箱・ふしぎが出やすい'
    }
];

// 「つながり釣り」スキル: [前に釣った系統, 次に釣る系統] の順で釣るとボーナス
const CATEGORY_LINKS = [
    ['plant', 'insect', '虫が草を食べに来た'],
    ['insect', 'bird', '鳥が虫をついばみに来た'],
    ['insect', 'fish', '魚が虫に食いついた'],
    ['fish', 'bird', '鳥が魚をねらって来た'],
    ['fish', 'animal', '動物が魚をねらって来た'],
    ['veggie', 'animal', '動物が野菜につられた'],
    ['sea', 'animal', '動物が海の幸につられた'],
    ['fish', 'food', '釣った魚で一品できた'],
    ['veggie', 'food', '野菜で一品できた'],
    ['food', 'people', 'いい匂いに人が集まった'],
    ['sweets', 'people', '甘い香りに人が集まった'],
    ['junk', 'machine', 'ガラクタを直したら動いた'],
    ['machine', 'vehicle', '部品を組んだら乗り物になった'],
    ['tool', 'people', '落とし物の持ち主が来た'],
    ['weapon', 'yokai', '武器に引かれて妖怪が出た'],
    ['magic', 'yokai', '魔力に引かれて妖怪が出た'],
    ['nature', 'plant', '自然の恵みで草花が育った'],
    ['treasure', 'people', 'お宝のうわさで人が来た'],
    ['ancient', 'space', '古代の遺物が星を呼んだ'],
    ['toy', 'people', 'おもちゃの持ち主が来た']
];

// ========================================
// ボス
// ========================================
// weather / time: この天気・時間帯のときに出やすい（どちらか一方で出現候補、両方そろうと出やすさ3倍）
// gimmicks: ゲージバトルのしかけ（js/BossManager.js）
//   teleport … ラウンドごとに赤ゾーンの位置が変わる
//   moving   … 赤ゾーンがゆっくり左右に動く
//   reverse  … ゲージが急に向きを変える
//   burst    … ときどきゲージが急加速する
//   blink    … ゲージの針がときどき消える
//   shrink   … ラウンドごとに赤ゾーンが狭くなる
//   thunder  … 雷でゲージが一瞬止まり、画面が光る
// rounds: 何回ゲージを止めれば釣れるか / powerRate: 自分のパワーに対する強さ
// reward: { casts: 1投の稼ぎ×何投ぶんのお金, tickets, skillTiers: 竿ランクごとのスキルのティア }
const BOSS_CONFIG = {
    minRank: 3,          // このランクから出現
    baseChance: 0.008,   // 条件がそろったときの1投あたりの出現率（両方そろうと3倍）
    cooldown: 12,        // 一度出たら、この投数は出ない
    hitWindowMult: 2.2,  // ボスはヒット受付が長い（見逃し防止）
    catchRate: { red: 0.85, green: 0.45, white: 0 }
};

const BOSSES = [
    {
        id: 'boss_great_tree', name: '森の大樹精', emoji: '🌳', category: 'plant',
        weather: ['sunny', 'sakura'], time: ['morning'],
        gimmicks: ['teleport'], rounds: 3, powerRate: 1.2,
        hint: '晴れた朝、森の香りがする',
        appear: '水底から巨大な根がうねり出した！',
        defeat: '大樹精は満足そうに葉をゆらし、黄金の実を落としていった。',
        reward: { casts: 18, tickets: 2, skillTiers: [1, 2, 2, 3, 3] }
    },
    {
        id: 'boss_iron_octopus', name: '鋼鉄の大ダコ', emoji: '🤖', category: 'machine',
        weather: ['storm'], time: ['day'],
        gimmicks: ['burst'], rounds: 3, powerRate: 1.3,
        hint: '雷が鳴ると、機械の音がする',
        appear: 'ガシャン！ 8本のアームが水面を叩いた！',
        defeat: '大ダコはプシューと止まった。中から高価な部品がざくざく出てきた。',
        reward: { casts: 22, tickets: 3, skillTiers: [2, 2, 3, 3, 4] }
    },
    {
        id: 'boss_great_ghost', name: '大怨霊', emoji: '👻', category: 'yokai',
        weather: ['fog'], time: ['night'],
        gimmicks: ['blink'], rounds: 2, powerRate: 1.25,
        hint: '霧の夜、だれかに見られている',
        appear: 'ひんやり…霧の向こうから巨大な顔がのぞきこむ！',
        defeat: '「…釣られるとは思わなかった」怨霊は成仏し、古い小判を残していった。',
        reward: { casts: 20, tickets: 3, skillTiers: [1, 2, 3, 3, 4] }
    },
    {
        id: 'boss_kraken', name: '海の魔王クラーケン', emoji: '🐙', category: 'sea',
        weather: ['rain', 'storm'], time: ['evening', 'night'],
        gimmicks: ['reverse'], rounds: 3, powerRate: 1.35,
        hint: '雨の夕暮れ、海が大きくうねる',
        appear: '海が盛り上がった！ 巨大な触手が竿に絡みつく！',
        defeat: 'クラーケンは墨を吐いて深海へ帰った。沈没船の財宝が浮かんできた。',
        reward: { casts: 25, tickets: 3, skillTiers: [2, 2, 3, 3, 4] }
    },
    {
        id: 'boss_star_whale', name: '星喰いクジラ', emoji: '🐋', category: 'space',
        weather: ['meteor', 'aurora'], time: ['night'],
        gimmicks: ['moving'], rounds: 3, powerRate: 1.4,
        hint: '星が降る夜、空を泳ぐ影がある',
        appear: '星空ごと飲みこむような、とてつもない影が泳いできた！',
        defeat: 'クジラは潮といっしょに流れ星を吹き上げた。星のかけらがあたりに降りそそぐ。',
        reward: { casts: 30, tickets: 5, skillTiers: [2, 3, 3, 4, 4] }
    },
    {
        id: 'boss_grimoire', name: '大魔導書', emoji: '📖', category: 'magic',
        weather: ['aurora', 'fog'], time: ['evening', 'night'],
        gimmicks: ['moving', 'reverse'], rounds: 2, powerRate: 1.3,
        hint: 'オーロラの下で、ページをめくる音がする',
        appear: '水中から本が浮かび上がり、勝手にページがめくれ始めた！',
        defeat: '魔導書はぱたんと閉じ、1ページだけ破れて手の中に残った。',
        reward: { casts: 22, tickets: 3, skillTiers: [2, 2, 3, 4, 4] }
    },
    {
        id: 'boss_ancient_dragon', name: '古代竜', emoji: '🦖', category: 'ancient',
        weather: ['storm', 'fog'], time: [],
        gimmicks: ['shrink'], rounds: 4, powerRate: 1.5,
        hint: '荒れた天気の日、大昔の咆哮が聞こえる',
        appear: 'グオオオ…！ 何万年も眠っていた竜が目をさました！',
        defeat: '古代竜は満足げにひと吠えすると、太古の宝石を吐き出して眠りについた。',
        reward: { casts: 30, tickets: 4, skillTiers: [2, 3, 3, 4, 4] }
    },
    {
        id: 'boss_thunder_eagle', name: '雷鳴の大鷲', emoji: '🦅', category: 'bird',
        weather: ['storm'], time: ['morning'],
        gimmicks: ['burst', 'thunder'], rounds: 2, powerRate: 1.3,
        hint: '朝の雷雨、空を裂く鳴き声',
        appear: '稲妻とともに大鷲が急降下！ 糸をくわえて舞い上がった！',
        defeat: '大鷲は誇らしげに羽ばたき、雷をまとった羽根を一枚落としていった。',
        reward: { casts: 20, tickets: 3, skillTiers: [1, 2, 3, 3, 4] }
    },
    {
        id: 'boss_legend_angler', name: '伝説の釣り人', emoji: '🎣', category: 'people',
        weather: ['cloudy'], time: ['day', 'evening'],
        gimmicks: ['teleport', 'shrink'], rounds: 3, powerRate: 1.35,
        hint: 'くもりの日中、だれかの竿がしなっている',
        appear: '「ほう、わしの糸と絡むとはな」伝説の釣り人との綱引きが始まった！',
        defeat: '「見事じゃ」伝説の釣り人は笑って、秘伝の書をくれた。',
        reward: { casts: 18, tickets: 3, skillTiers: [2, 3, 3, 4, 4] }
    },
    {
        id: 'boss_yuki_onna', name: '雪女', emoji: '❄️', category: 'yokai',
        weather: ['snow'], time: ['night', 'evening'],
        gimmicks: ['blink', 'reverse'], rounds: 2, powerRate: 1.3,
        hint: '雪の夜、白い着物の影',
        appear: '吹雪の中から白い影がすうっと現れ、糸がみるみる凍っていく！',
        defeat: '雪女は「あたたかい人…」とつぶやき、氷の宝玉を置いて消えた。',
        reward: { casts: 22, tickets: 3, skillTiers: [1, 2, 3, 3, 4] }
    },
    {
        id: 'boss_ghost_ship', name: '幽霊船', emoji: '🏴‍☠️', category: 'treasure',
        weather: ['fog', 'storm'], time: ['night'],
        gimmicks: ['thunder', 'moving'], rounds: 3, powerRate: 1.4,
        hint: '荒れた夜の霧、ドクロの旗',
        appear: 'ボロボロの帆を張った船が、霧の中から音もなく現れた！',
        defeat: '幽霊船は崩れ落ち、船倉の金貨が山ほど引き上がった！',
        reward: { casts: 35, tickets: 4, skillTiers: [2, 3, 3, 4, 4] }
    }
];

if (typeof window !== 'undefined' && window.GAME_DATA) {
    window.GAME_DATA.WORLD_CONFIG = WORLD_CONFIG;
    window.GAME_DATA.TIME_BANDS = TIME_BANDS;
    window.GAME_DATA.WEATHERS = WEATHERS;
    window.GAME_DATA.CATEGORY_LINKS = CATEGORY_LINKS;
    window.GAME_DATA.BOSS_CONFIG = BOSS_CONFIG;
    window.GAME_DATA.BOSSES = BOSSES;
}
