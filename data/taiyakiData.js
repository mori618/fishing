// ========================================
// たい焼き（特別枠）データ
// 処理: js/TaiyakiManager.js　画像: images/taiyaki/ty_XX.webp（元: Googleドライブ「Taiyaki-XX.png」）
// ========================================
//
// - ふしぎな釣果とは別の「特別枠」。1投ごとに TAIYAKI_CONFIG.baseChance で抽選する
// - 全42種を図鑑に集めるのが目標のひとつ。そろうと TaiyakiManager.onComplete() が呼ばれる（中身はあとで決める）
// - 25（頭）・26（胴）・27（しっぽ）はセット。頭を釣ると「つなぎ中」になり、
//   頭を持っている間は何を釣っても必ず胴（30%）かしっぽ（70%）。頭を持っていないと胴・しっぽは釣れない。
//   胴は何個でもつなげられ、しっぽを釣ると「連結たい焼き」が完成して胴の数に応じたごほうびが出る
//
// gifts の書き方は data/wonderItems.js と同じ（WonderManager.applyGifts で処理する）
//   money { casts } / bait { casts } / exp { levels } / ticket { n } / fever { n }
//   buff { buff:{ name, casts, effects:[...] } } / weather { id, casts } / band { id } / boss {} / skill { tiers }

const TAIYAKI_CONFIG = {
    baseChance: 0.04,                                  // 1投あたりたい焼きが釣れる確率
    rarityWeight: { D: 30, C: 20, B: 12, A: 6, S: 2.5 },
    bodyRate: 0.3,                                     // 頭を持っている間に胴が釣れる確率（残りはしっぽ）
    bodyRateMax: 0.9,                                  // スキルで上げても、ここまで
    powerRate: { D: 0.3, C: 0.4, B: 0.55, A: 0.7, S: 0.9 }, // 自分のパワーに対する引きの強さ
    // 連結たい焼き（頭＋胴×n＋しっぽ）のごほうび。n は胴の数
    linkReward(n) {
        const gifts = [
            { type: 'money', casts: 3 + 3 * n },
            { type: 'exp', levels: 0.1 + 0.05 * n }
        ];
        if (n >= 2) gifts.push({ type: 'ticket', n: Math.min(5, Math.floor(n / 2)) });
        if (n >= 4) gifts.push({ type: 'skill', tiers: [1, 1, 2, 3, 4] });
        if (n >= 6) gifts.push({ type: 'fever', n: 5 });
        if (n >= 8) gifts.push({ type: 'buff', buff: { name: 'ながーいたい焼きパワー', casts: 10, effects: [{ type: 'rare_boost', value: 1 }, { type: 'multi_catch_2', value: 0.5 }] } });
        return gifts;
    }
};

const TAIYAKI_ITEMS = [
    { no: 1, name: 'たい焼き', rarity: 'D', text: '焼きたての、ふつうのたい焼き。ふつうがいちばんおいしい。',
      gifts: [{ type: 'money', casts: 1 }] },
    { no: 2, name: 'にっこりたい焼き', rarity: 'D', text: '目が合うとにっこり。なんだか釣りがうまくいきそう。',
      gifts: [{ type: 'buff', buff: { name: 'にっこり', casts: 3, effects: [{ type: 'catch_boost', value: 0.1 }] } }] },
    { no: 3, name: 'びっくりたい焼き', rarity: 'C', text: '釣られてびっくり。その声で魚たちも大さわぎ。',
      gifts: [{ type: 'fever', n: 2 }] },
    { no: 4, name: 'ごきげんたい焼き', rarity: 'C', text: '鼻歌まじりのたい焼き。めずらしい魚を連れてくる。',
      gifts: [{ type: 'buff', buff: { name: 'ごきげん', casts: 3, effects: [{ type: 'rare_boost', value: 0.3 }] } }] },
    { no: 5, name: 'しょんぼりたい焼き', rarity: 'D', text: '冷めてしまってしょんぼり。はげましたら少し賢くなった。',
      gifts: [{ type: 'exp', levels: 0.05 }] },
    { no: 6, name: 'ほかほかたい焼き', rarity: 'C', text: '湯気が立つほどあつあつ。まわりの空まで晴れてきた。',
      gifts: [{ type: 'weather', id: 'sunny', casts: 6 }, { type: 'money', casts: 1 }] },
    { no: 7, name: 'ハートのたい焼き', rarity: 'B', text: '目がハートになっている。ヌシにひとめぼれされるかも。',
      gifts: [{ type: 'buff', buff: { name: 'ときめき', casts: 4, effects: [{ type: 'title_boost', value: 4 }] } }] },
    { no: 8, name: 'ラブラブたい焼き', rarity: 'A', text: 'ハートがあふれて止まらない。釣果もふたりぶん。',
      gifts: [{ type: 'buff', buff: { name: 'ラブラブ', casts: 4, effects: [{ type: 'multi_catch_2', value: 0.6 }] } }] },
    { no: 9, name: 'うるうるたい焼き', rarity: 'D', text: '目をうるませてこちらを見ている。餌を分けてくれた。',
      gifts: [{ type: 'bait', casts: 2, min: 5 }] },
    { no: 10, name: 'ぎょっとたい焼き', rarity: 'C', text: 'ぎょっとして固まった。アタリがよく見える。',
      gifts: [{ type: 'buff', buff: { name: 'ぎょっと', casts: 5, effects: [{ type: 'hit_window_mult', value: 1.5 }] } }] },
    { no: 11, name: 'ウインクたい焼き', rarity: 'C', text: 'パチッとウインク。お宝のありかを知っているらしい。',
      gifts: [{ type: 'buff', buff: { name: 'ウインク', casts: 3, effects: [{ type: 'treasure_boost', value: 0.1 }] } }] },
    { no: 12, name: 'ふりむきたい焼き', rarity: 'C', text: 'うしろをふりむいて仲間を呼んでいる。',
      gifts: [{ type: 'buff', buff: { name: 'たい焼きの仲間', casts: 5, effects: [{ type: 'taiyaki_chance', value: 0.1 }] } }] },
    { no: 13, name: 'おねむたい焼き', rarity: 'C', text: 'すやすや眠っている。つられてあたりも夜になった。',
      gifts: [{ type: 'band', id: 'night' }] },
    { no: 14, name: 'ずぶぬれたい焼き', rarity: 'D', text: 'すっかりふやけてぶるぶる。雨雲を連れてきた。',
      gifts: [{ type: 'weather', id: 'rain', casts: 6 }] },
    { no: 15, name: '大泣きたい焼き', rarity: 'B', text: 'わんわん泣いて、空まで大荒れになった。',
      gifts: [{ type: 'weather', id: 'storm', casts: 5 }, { type: 'money', casts: 1 }] },
    { no: 16, name: 'あんこもれたい焼き', rarity: 'C', text: '口からあんこがもれている。あんこは高く売れた。',
      gifts: [{ type: 'money', casts: 2 }] },
    { no: 17, name: 'おでこあんこたい焼き', rarity: 'C', text: 'おでこからあんこがはみ出している。もったいないので売った。',
      gifts: [{ type: 'money', casts: 2 }] },
    { no: 18, name: 'おなかあんこたい焼き', rarity: 'D', text: 'おなかからあんこがとろり。',
      gifts: [{ type: 'money', casts: 1.5 }] },
    { no: 19, name: 'せなかあんこたい焼き', rarity: 'C', text: 'せなかからあんこが飛び出した。',
      gifts: [{ type: 'money', casts: 2 }] },
    { no: 20, name: 'しっぽまであんこたい焼き', rarity: 'B', text: 'しっぽの先までぎっしりあんこ。高級品だ。',
      gifts: [{ type: 'money', casts: 4 }] },
    { no: 21, name: 'かじられたい焼き', rarity: 'B', text: '頭からひとくちかじられている。だれが食べたのか考えると賢くなる。',
      gifts: [{ type: 'exp', levels: 0.1 }] },
    { no: 22, name: 'しっぽだけたい焼き', rarity: 'C', text: '頭はもう食べられたあと。しっぽは魚の餌にちょうどいい。',
      gifts: [{ type: 'bait', casts: 3, min: 6 }] },
    { no: 23, name: 'こげこげたい焼き', rarity: 'B', text: '焼きすぎて真っ黒。こげくさくて売値は下がるが、熱気でフィーバーが近づく。',
      gifts: [{ type: 'fever', n: 4 }, { type: 'buff', buff: { name: 'こげくさい', casts: 3, priceMult: 0.8, effects: [] } }] },
    { no: 24, name: 'はてなの抹茶たい焼き', rarity: 'B', text: '「？」を浮かべた抹茶味。ふしぎなものが寄ってくる。',
      gifts: [{ type: 'buff', buff: { name: 'はてな', casts: 5, effects: [{ type: 'wonder_chance', value: 0.1 }] } }] },

    // ---- セット（頭・胴・しっぽ） ----
    { no: 25, name: 'たい焼きの頭', rarity: 'C', part: 'head', text: '頭だけのたい焼き。これを持っている間は、何を釣っても胴かしっぽになる。' },
    { no: 26, name: 'たい焼きの胴', rarity: 'C', part: 'body', text: 'まんなかだけのたい焼き。何個でもつなげられる。' },
    { no: 27, name: 'たい焼きのしっぽ', rarity: 'B', part: 'tail', text: 'しっぽだけのたい焼き。頭につなげると完成する。' },

    { no: 28, name: 'のけぞりたい焼き', rarity: 'B', text: 'ぐいっとのけぞって力こぶ。パワーを分けてくれた。',
      gifts: [{ type: 'buff', buff: { name: 'のけぞりパワー', casts: 4, effects: [{ type: 'power_boost', rate: 0.3 }] } }] },
    { no: 29, name: 'キラリ抹茶たい焼き', rarity: 'A', text: 'キラリと光る抹茶味。レアなものばかり寄ってくる。',
      gifts: [{ type: 'buff', buff: { name: 'キラリ', casts: 3, effects: [{ type: 'rare_boost', value: 1 }] } }] },
    { no: 30, name: 'ワル抹茶たい焼き', rarity: 'A', text: 'サングラスの抹茶味。ボスに顔がきくらしい。',
      gifts: [{ type: 'boss' }, { type: 'money', casts: 2 }] },
    { no: 31, name: 'よだれ抹茶たい焼き', rarity: 'C', text: 'よだれをたらした抹茶味。おなかがすいて餌を探してきた。',
      gifts: [{ type: 'bait', casts: 3, min: 6 }] },
    { no: 32, name: 'さくらおねむたい焼き', rarity: 'B', text: 'さくら色でうとうと。桜がふぶいてきた。',
      gifts: [{ type: 'weather', id: 'sakura', casts: 6 }] },
    { no: 33, name: 'てれてれさくらたい焼き', rarity: 'B', text: 'ほっぺを赤くしててれている。見ているだけで経験値が増える。',
      gifts: [{ type: 'buff', buff: { name: 'てれてれ', casts: 5, effects: [{ type: 'xp_boost', value: 1 }] } }] },
    { no: 34, name: 'ぽかんたい焼き', rarity: 'D', text: 'ぽかんと口をあけている。魚がすぐ食いついてくる。',
      gifts: [{ type: 'buff', buff: { name: 'ぽかん', casts: 4, effects: [{ type: 'wait_time_reduction', value: 0.3 }] } }] },
    { no: 35, name: 'あせだくたい焼き', rarity: 'B', text: 'あせだくであんこまでもれている。がんばり屋なので餌も節約してくれる。',
      gifts: [{ type: 'money', casts: 3 }, { type: 'buff', buff: { name: 'がんばり', casts: 3, effects: [{ type: 'bait_save', value: 0.5 }] } }] },
    { no: 36, name: 'ひとやすみたい焼き', rarity: 'A', text: 'お茶をすすってひとやすみ。しばらく餌が減らない。',
      gifts: [{ type: 'buff', buff: { name: 'ひとやすみ', casts: 5, effects: [{ type: 'bait_save', value: 1 }] } }] },
    { no: 37, name: 'あるくたい焼き', rarity: 'A', text: '足が生えてすたすた歩く。魚を追いこんでくれる。',
      gifts: [{ type: 'buff', buff: { name: 'すたすた', casts: 6, effects: [{ type: 'wait_time_reduction', value: 0.6 }] } }] },
    { no: 38, name: 'よつあしたい焼き', rarity: 'S', text: '四本足でかけまわる伝説のたい焼き。めったに釣れない。',
      gifts: [{ type: 'ticket', n: 1 }, { type: 'skill', tiers: [1, 2, 2, 3, 4] }, { type: 'fever', n: 3 }] },
    { no: 39, name: 'まるのたい焼き', rarity: 'B', text: '「まる」の札をかかげている。正解！ しばらく釣りが成功しやすい。',
      gifts: [{ type: 'buff', buff: { name: 'まる', casts: 4, effects: [{ type: 'catch_boost', value: 0.3 }] } }] },
    { no: 40, name: 'プラスのたい焼き', rarity: 'A', text: '「プラス」の札をかかげている。釣果がひとつ増える。',
      gifts: [{ type: 'buff', buff: { name: 'プラス', casts: 3, effects: [{ type: 'multi_catch_2', value: 1 }] } }] },
    { no: 41, name: 'まっぷたつたい焼き', rarity: 'A', text: 'まっぷたつに割れてほかほか。ごほうびもふたつ。',
      gifts: [{ type: 'money', casts: 3 }, { type: 'exp', levels: 0.1 }] },
    { no: 42, name: 'とろけたい焼き', rarity: 'S', text: 'あんこの上でとろけている。空にオーロラがかかった。',
      gifts: [{ type: 'weather', id: 'aurora', casts: 6 }, { type: 'money', casts: 5 }] }
];

TAIYAKI_ITEMS.forEach(t => {
    const nn = String(t.no).padStart(2, '0');
    t.id = `taiyaki_${nn}`;
    t.image = `images/taiyaki/ty_${nn}.webp`;
});

if (typeof window !== 'undefined' && window.GAME_DATA) {
    window.GAME_DATA.TAIYAKI_CONFIG = TAIYAKI_CONFIG;
    window.GAME_DATA.TAIYAKI_ITEMS = TAIYAKI_ITEMS;
}
