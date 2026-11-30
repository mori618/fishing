// ========================================
// ふしぎな釣果（釣ると何かが起きるもの）データ
// 処理: js/WonderManager.js
// ========================================
//
// kind:
//   'countdown' … 卵・来訪者。unit:'fish'（魚をN匹釣る）/'cast'（N回釣りをする）で数え、0で result が起きる
//                 while: 数えている間だけ効く効果（buff と同じ書式。呪いもこれ）
//   'buff'      … 次のN回の釣りに効く効果
//   'instant'   … 釣った直後に result が起きる
//   'collect'   … need 個集めると result が起きる（宝の地図の切れ端など）
//
// result: { emoji, title, text, gifts }
//       | { outcomes: [{ w, emoji, title, text, gifts }] }   … 重み付きランダム
//       | { choice: { prompt, options: [{ label, emoji, title, text, gifts }] } } … プレイヤーが選ぶ
//
// gifts: [{ type, ... }]
//   money { casts, min }  … 「1投の稼ぎ（最近の釣果の中央値）× casts」。序盤〜終盤で価値がそろう
//   bait  { casts, min }  … 「いまの餌の使用数 × casts」個
//   exp   { levels }      … 次のランクまでの必要経験値 × levels
//   ticket{ n } / fever { n }
//   skill { tier } / { tiers:[竿0,竿1,…] } … そのティアのスキルをランダムに1つ（tiers は竿ランクで変わる）
//   buff  { buff }        … 効果を付与
//   wonder{ id }          … 別のふしぎな釣果をその場で発動（例: 子ガメ→玉手箱）
//   piece { id }          … collect 型の欠片を1つ追加
//   weather { id, casts } … 天気を呼ぶ（js/WorldManager.js。sunny/rain/storm/fog/snow/sakura/aurora/meteor）
//   band  { id }          … 時間帯を変える（morning/day/evening/night）
//   boss  { id? }         … 次の一投でボスが来る（id 省略でランダム / js/BossManager.js）
//
// onCatch: [gifts]        … 釣った瞬間に起きること（どの kind にも付けられる）
//
// buff: { name, emoji, casts, effects:[{type, value}|{type:'power_boost', rate}], priceMult, highTier }
//   effects は既存スキルの効果タイプ（power_boost, catch_boost, wait_time_reduction,
//   title_boost, rare_boost, treasure_boost, multi_catch_2, hit_window_mult, xp_boost, bait_save）
//   power_boost は rate（現在パワーに対する割合）で書く

const WONDER_CONFIG = {
    baseChance: 0.07,          // 1投あたりふしぎな釣果が釣れる確率
    maxCountdowns: 4,          // 同時に育てられる卵・来訪者の数
    rarityWeight: { D: 30, C: 22, B: 15, A: 10, S: 6 },
    // 餌の段階(effectiveRank 0〜4)が1上がるごとの重みの増減。餌を多く使うほどレアなふしぎが出る
    rarityGrowthPerBaitRank: { D: -0.15, C: 0, B: 0.25, A: 0.4, S: 0.6 },
    powerRate: { D: 0.3, C: 0.5, B: 0.7, A: 0.9, S: 1.1 }, // 自分のパワーに対する引きの強さ（Sはゲージバトルになりやすい）
    minIncomePerCast: 30       // プレゼント額の基準（1投の稼ぎ）の下限
};

const WONDER_ITEMS = [
    // ---------------- D ----------------
    {
        id: 'wonder_frog_egg', name: 'カエルの卵', emoji: '🫧', rarity: 'D',
        kind: 'countdown', unit: 'fish', need: 3,
        catchText: 'ぷるぷるの卵。魚を3匹釣るころには孵りそう。',
        result: { emoji: '🐸', title: 'カエルが生まれた！', text: 'ケロッと元気なカエルが飛び出した。お礼に虫をどっさり置いて、ぴょんと跳ねていった。', gifts: [{ type: 'bait', casts: 2, min: 8 }] }
    },
    {
        id: 'wonder_slime_egg', name: 'スライムのたまご', emoji: '🟢', rarity: 'D',
        kind: 'countdown', unit: 'fish', need: 4,
        catchText: '中で何かがぷるぷる動いている。魚を4匹釣ると孵りそう。',
        result: {
            emoji: '🫠', title: 'スライムが生まれた！', text: 'ぷるん！と生まれたスライムが2匹に分裂した。釣果まで分裂しそうな予感…',
            gifts: [{ type: 'buff', buff: { name: 'ぷるぷる分裂', emoji: '🫠', casts: 5, effects: [{ type: 'multi_catch_2', value: 0.5 }] } }]
        }
    },
    {
        id: 'wonder_bottle_mail', name: 'ボトルメール', emoji: '🍾', rarity: 'D',
        kind: 'instant', catchText: 'ビンの中に手紙が入っている。',
        result: {
            outcomes: [
                { w: 3, emoji: '💌', title: '幸運の手紙', text: '「この手紙を拾った人に幸運を」――小銭が一緒に入っていた。', gifts: [{ type: 'money', casts: 2, min: 50 }] },
                { w: 2, emoji: '🗺️', title: '地図の切れ端！', text: '手紙だと思ったら、古い宝の地図の切れ端だった！', gifts: [{ type: 'piece', id: 'wonder_map_piece' }] },
                { w: 2, emoji: '😅', title: '「たすけて…」', text: '…と思ったら子どものいたずら書きだった。読むだけで少し賢くなった気がする。', gifts: [{ type: 'exp', levels: 0.05 }] }
            ]
        }
    },
    {
        id: 'wonder_bait_bag', name: '流れてきた餌袋', emoji: '🎒', rarity: 'D',
        kind: 'instant', catchText: '誰かが落とした餌袋。まだ中身が残っている。',
        result: { emoji: '🪱', title: '餌をゲット！', text: 'ありがたく使わせてもらおう。', gifts: [{ type: 'bait', casts: 3, min: 10 }] }
    },
    {
        id: 'wonder_clover', name: '四つ葉のクローバー', emoji: '🍀', rarity: 'D',
        kind: 'buff', catchText: '水に浮かぶ四つ葉。持っているとヌシに出会えるらしい。',
        buff: { name: 'しあわせの四つ葉', emoji: '🍀', casts: 5, effects: [{ type: 'title_boost', value: 4 }] }
    },

    // ---------------- C ----------------
    {
        id: 'wonder_stray_kitten', name: '迷子の子猫', emoji: '🐈', rarity: 'C',
        kind: 'countdown', unit: 'cast', need: 6,
        catchText: 'ずぶ濡れの子猫を釣り上げてしまった！ しばらく一緒にいてくれるらしい。',
        while: { name: '子猫の応援', emoji: '🐈', effects: [{ type: 'catch_boost', value: 0.1 }] },
        result: { emoji: '🙇', title: '飼い主が迎えに来た！', text: '「うちの子を見ていてくれてありがとう」お礼に小判をもらった。', gifts: [{ type: 'money', casts: 3 }, { type: 'ticket', n: 1 }] }
    },
    {
        id: 'wonder_mystery_egg', name: 'なぞのたまご', emoji: '🥚', rarity: 'C',
        kind: 'countdown', unit: 'fish', need: 6,
        catchText: '何の卵かさっぱりわからない。魚を6匹釣ると孵りそう。',
        result: {
            outcomes: [
                { w: 4, emoji: '🐤', title: 'ひよこが生まれた！', text: 'ピヨピヨ。あなたを親だと思ったのか、餌を分けてくれた。', gifts: [{ type: 'bait', casts: 2, min: 8 }, { type: 'money', casts: 2 }] },
                { w: 3, emoji: '🐊', title: 'ワニが生まれた！？', text: 'びっくりして尻もち。ワニはお詫びに金歯を置いて川へ泳いでいった。', gifts: [{ type: 'money', casts: 5 }] },
                { w: 2, emoji: '🐧', title: 'ペンギンが生まれた！', text: 'ペンギンが氷の上で魚の群れを呼んでくれた。', gifts: [{ type: 'buff', buff: { name: 'ペンギンの合図', emoji: '🐧', casts: 6, effects: [{ type: 'wait_time_reduction', value: 0.5 }] } }] },
                { w: 1, emoji: '🦖', title: '恐竜が生まれた！！', text: '大昔の卵だった！ 恐竜は大きな化石をくわえてきて、どしんどしんと去っていった。', gifts: [{ type: 'money', casts: 10 }, { type: 'ticket', n: 1 }] }
            ]
        }
    },
    {
        id: 'wonder_map_piece', name: '宝の地図の切れ端', emoji: '🗺️', rarity: 'C',
        kind: 'collect', need: 3,
        catchText: '古い地図の切れ端。3枚集めると何かわかりそう。',
        result: {
            emoji: '🧭', title: '宝の地図が完成した！', text: '×印はまさにこの場所！ 次の一投でお宝が釣れる！',
            gifts: [{ type: 'money', casts: 3 }, { type: 'buff', buff: { name: '宝の在りか', emoji: '🧭', casts: 1, effects: [{ type: 'treasure_boost', value: 1 }] } }]
        }
    },
    {
        id: 'wonder_cursed_doll', name: '呪いの人形', emoji: '🪆', rarity: 'C',
        kind: 'countdown', unit: 'cast', need: 5,
        catchText: 'うっ…背筋が寒い。呪いで5回のあいだ売値が半分になってしまう！',
        while: { name: '人形の呪い', emoji: '🪆', priceMult: 0.5, curse: true },
        result: { emoji: '👸', title: '呪いが解けた！', text: '人形は元のお姫様の姿に戻った。「ありがとう」と、お城の宝を分けてくれた。', gifts: [{ type: 'money', casts: 8 }, { type: 'ticket', n: 1 }] }
    },
    {
        id: 'wonder_diary', name: '釣り人の日記', emoji: '📘', rarity: 'C',
        kind: 'instant', catchText: '昔の名人の日記。びっしりとコツが書いてある。',
        result: { emoji: '💡', title: '名人の知恵', text: '読みふけって、釣りの腕が上がった気がする。', gifts: [{ type: 'exp', levels: 0.2 }] }
    },
    {
        id: 'wonder_hourglass', name: '砂時計', emoji: '⏳', rarity: 'C',
        kind: 'buff', catchText: 'さかさまにすると、時間がちょっと早く流れる。',
        buff: { name: 'ときの砂', emoji: '⏳', casts: 8, effects: [{ type: 'wait_time_reduction', value: 0.6 }] }
    },

    // ---------------- B ----------------
    {
        id: 'wonder_turtle_egg', name: 'ウミガメの卵', emoji: '🐢', rarity: 'B',
        kind: 'countdown', unit: 'fish', need: 8,
        catchText: '砂にまみれた卵。魚を8匹釣ると孵りそう。',
        result: { emoji: '🐢', title: '子ガメが生まれた！', text: '子ガメは海へ向かう前に振り返り、恩返しに竜宮城の玉手箱を置いていった。', gifts: [{ type: 'wonder', id: 'wonder_tamatebako' }] }
    },
    {
        id: 'wonder_maneki', name: '招き猫', emoji: '🐱', rarity: 'B',
        kind: 'buff', catchText: '右手を上げた招き猫。商売繁盛まちがいなし！',
        buff: { name: 'まねきねこ', emoji: '🐱', casts: 10, priceMult: 1.5 }
    },
    {
        id: 'wonder_kappa', name: 'カッパ', emoji: '🥒', rarity: 'B',
        kind: 'countdown', unit: 'cast', need: 6,
        catchText: 'カッパが釣れた！ 気に入られたらしく、6回ぶん釣りを手伝ってくれる。',
        while: { name: 'カッパの怪力', emoji: '🥒', effects: [{ type: 'power_boost', rate: 0.3 }] },
        result: { emoji: '👋', title: 'カッパが川へ帰っていった', text: '「キュウリのお礼だ」と、どっさり餌を置いていった。キュウリはあげてないけど…', gifts: [{ type: 'bait', casts: 6, min: 20 }] }
    },
    {
        id: 'wonder_golden_axe', name: '泉の女神', emoji: '🪓', rarity: 'B',
        kind: 'instant', catchText: '水面が光り、女神があらわれた！',
        result: {
            choice: {
                prompt: '「あなたが落としたのは、この金の斧ですか？ それとも銀の斧ですか？」',
                options: [
                    { label: '🥇 金の斧です', emoji: '😠', title: 'うそつき！', text: '女神は怒って泉に帰ってしまった…。', gifts: [] },
                    { label: '🥈 銀の斧です', emoji: '😠', title: 'うそつき！', text: '女神は怒って泉に帰ってしまった…。', gifts: [] },
                    { label: '🪓 ふつうの斧です', emoji: '😇', title: '正直者ですね', text: '「正直なあなたには、金の斧も銀の斧も差し上げましょう」', gifts: [{ type: 'money', casts: 10 }, { type: 'ticket', n: 1 }] }
                ]
            }
        }
    },
    {
        id: 'wonder_scroll', name: '魔法の巻物', emoji: '📜', rarity: 'B',
        kind: 'instant', catchText: '封印された巻物。開くと光があふれ出した！',
        result: { emoji: '✨', title: '技を覚えた！', text: '巻物に書かれた秘伝のスキルを手に入れた。', gifts: [{ type: 'skill', tiers: [1, 1, 2, 2, 3] }] }
    },
    {
        id: 'wonder_tengu_fan', name: '天狗の羽団扇', emoji: '🪶', rarity: 'B',
        kind: 'buff', catchText: 'ひとあおぎすると、大物が寄ってくる風が吹く。',
        buff: { name: '天狗風', emoji: '🪶', casts: 1, highTier: true },
        onCatch: [{ type: 'weather', id: 'sunny', casts: 6 }]
    },
    {
        id: 'wonder_santa_sock', name: 'サンタの靴下', emoji: '🧦', rarity: 'B',
        kind: 'instant', catchText: 'ずっしり重い靴下。季節はずれのプレゼント？',
        result: { emoji: '🎁', title: 'プレゼントがいっぱい！', text: '靴下の中からいろんな物が出てきた。', gifts: [{ type: 'money', casts: 3 }, { type: 'ticket', n: 1 }, { type: 'bait', casts: 2, min: 10 }] }
    },

    // ---------------- A ----------------
    {
        id: 'wonder_fairy', name: '迷子の妖精', emoji: '🧚', rarity: 'A',
        kind: 'countdown', unit: 'cast', need: 8,
        catchText: '羽をぬらした妖精。帰り道が見つかるまで、ヌシの気配を教えてくれる。',
        while: { name: '妖精の導き', emoji: '🧚', effects: [{ type: 'title_boost', value: 3 }] },
        result: {
            emoji: '🌈', title: '妖精が国へ帰っていった', text: '虹の橋を渡りながら、きらきらの粉をふりかけてくれた。',
            gifts: [{ type: 'ticket', n: 2 }, { type: 'buff', buff: { name: '妖精の粉', emoji: '✨', casts: 1, effects: [{ type: 'title_boost', value: 50 }] } }]
        }
    },
    {
        id: 'wonder_cockatrice_egg', name: 'コカトリスの卵', emoji: '🐓', rarity: 'A',
        kind: 'countdown', unit: 'fish', need: 10,
        catchText: 'にらまれると石になるという魔物の卵。魚を10匹釣ると孵りそう。',
        result: {
            emoji: '🗿', title: 'コカトリスが生まれた！', text: 'ひとにらみで周りの魚が石になった！ 石の魚は珍品として高く売れるらしい。',
            gifts: [{ type: 'exp', levels: 0.3 }, { type: 'buff', buff: { name: '石化の魔眼', emoji: '🗿', casts: 6, priceMult: 2.0 } }]
        }
    },
    {
        id: 'wonder_griffon_egg', name: 'グリフォンの卵', emoji: '🦅', rarity: 'A',
        kind: 'countdown', unit: 'fish', need: 10,
        catchText: '羽毛にくるまれた大きな卵。魚を10匹釣ると孵りそう。',
        result: {
            emoji: '🦅', title: 'グリフォンが生まれた！', text: 'グリフォンが背中に乗せて空を飛んでくれた！ 上から大物の影がよく見える。',
            gifts: [{ type: 'ticket', n: 2 }, { type: 'buff', buff: { name: '空からの目', emoji: '🦅', casts: 2, highTier: true } }]
        }
    },
    {
        id: 'wonder_shooting_star', name: '流れ星のかけら', emoji: '🌠', rarity: 'A',
        kind: 'instant', catchText: '空から落ちてきた星のかけら。まだあたたかい。',
        result: { emoji: '🌟', title: '星に願いを', text: '願いごとをしたら、フィーバーゲージがぐんと上がった！', gifts: [{ type: 'fever', n: 3 }, { type: 'money', casts: 2 }] }
    },
    {
        id: 'wonder_omamori', name: '釣り神様のお守り', emoji: '🎐', rarity: 'A',
        kind: 'buff', catchText: '「大漁祈願」と書かれたお守り。',
        buff: { name: '釣り神様の加護', emoji: '🎐', casts: 10, effects: [{ type: 'catch_boost', value: 0.3 }, { type: 'hit_window_mult', value: 1.5 }] }
    },
    {
        id: 'wonder_tamatebako', name: '玉手箱', emoji: '📦', rarity: 'A',
        kind: 'instant', catchText: '竜宮城の玉手箱。開けてはいけない…と言われると開けたくなる。',
        result: {
            outcomes: [
                { w: 6, emoji: '💰', title: '竜宮の宝！', text: '中には金銀サンゴがぎっしり！', gifts: [{ type: 'money', casts: 12 }] },
                { w: 4, emoji: '👴', title: 'もくもく…', text: '煙を浴びておじいさんに！ でも長年の釣りの知恵がいっぺんに身についた。', gifts: [{ type: 'exp', levels: 1.0 }] }
            ]
        }
    },
    {
        id: 'wonder_thunder_drum', name: '雷様の太鼓', emoji: '🥁', rarity: 'A',
        kind: 'buff', catchText: 'ドンドコ叩くと、腕に雷の力が宿る！',
        buff: { name: '雷神の力', emoji: '⚡', casts: 8, effects: [{ type: 'power_boost', rate: 0.6 }] },
        onCatch: [{ type: 'weather', id: 'storm', casts: 6 }]
    },

    // ---------------- S ----------------
    {
        id: 'wonder_dragon_egg', name: '竜の卵', emoji: '🥚', rarity: 'S',
        kind: 'countdown', unit: 'fish', need: 15,
        catchText: 'ほんのりあたたかい、うろこ模様の卵。魚を15匹釣ると孵りそう…！',
        result: {
            emoji: '🐉', title: '竜が生まれた！！', text: '卵にヒビが入り、赤ちゃんドラゴンが生まれた！ しばらくあなたの周りを飛び回ると、竜の鱗を置いて大空へ飛び去っていった。',
            gifts: [{ type: 'money', casts: 20 }, { type: 'ticket', n: 3 }, { type: 'skill', tiers: [1, 2, 2, 3, 3] }]
        }
    },
    {
        id: 'wonder_phoenix_egg', name: '不死鳥の卵', emoji: '🔥', rarity: 'S',
        kind: 'countdown', unit: 'fish', need: 12,
        catchText: '燃えるように赤い卵。魚を12匹釣ると孵りそう。',
        result: {
            emoji: '🐦‍🔥', title: '不死鳥がよみがえった！', text: '炎の中から不死鳥が羽ばたいた！ 祝福の炎が釣り竿に宿る。',
            gifts: [{ type: 'ticket', n: 2 }, { type: 'buff', buff: { name: '不死鳥の加護', emoji: '🔥', casts: 15, effects: [{ type: 'catch_boost', value: 0.5 }, { type: 'power_boost', rate: 0.5 }] } }]
        }
    },
    {
        id: 'wonder_mermaid', name: '人魚', emoji: '🧜‍♀️', rarity: 'S',
        kind: 'countdown', unit: 'cast', need: 10,
        catchText: '人魚が釣れた！？ 気まぐれに10回ぶん歌ってくれるらしい。',
        while: { name: '人魚の歌', emoji: '🎶', effects: [{ type: 'wait_time_reduction', value: 0.5 }, { type: 'rare_boost', value: 0.5 }] },
        result: { emoji: '🫧', title: '人魚が海へ帰っていった', text: '最後の歌を歌いおえると、大粒の真珠をのこして波間に消えた。', gifts: [{ type: 'money', casts: 12 }] }
    },
    {
        id: 'wonder_lamp', name: '魔法のランプ', emoji: '🪔', rarity: 'S',
        kind: 'instant', catchText: 'こすってみると、もくもくと魔人があらわれた！',
        result: {
            choice: {
                prompt: '「ご主人さま、願いをひとつだけ叶えてさしあげましょう」',
                options: [
                    { label: '💰 大金持ちにして', emoji: '💰', title: '願いは叶えられた！', text: '空から金貨が降ってきた！', gifts: [{ type: 'money', casts: 30 }] },
                    { label: '🎫 ガチャを回したい', emoji: '🎫', title: '願いは叶えられた！', text: 'チケットの束がどさっと落ちてきた！', gifts: [{ type: 'ticket', n: 6 }] },
                    { label: '⚡ 最強の技がほしい', emoji: '⚡', title: '願いは叶えられた！', text: '伝説のスキルが頭に流れ込んできた！', gifts: [{ type: 'skill', tiers: [2, 2, 3, 3, 4] }] }
                ]
            }
        }
    },
    {
        id: 'wonder_mallet', name: '打ち出の小槌', emoji: '🔨', rarity: 'S',
        kind: 'buff', catchText: '振れば何でも増える、ふしぎな小槌。',
        buff: { name: '打ち出の小槌', emoji: '🔨', casts: 8, effects: [{ type: 'multi_catch_2', value: 1.0 }] }
    },
    // ---------------- 天気・時間・ボスにかかわるもの ----------------
    {
        id: 'wonder_rain_frog', name: '雨ガエル', emoji: '🐸', rarity: 'D',
        kind: 'instant', catchText: 'ケロケロ…と鳴きはじめると、空に雨雲が集まってきた。',
        result: { emoji: '🌧️', title: '雨が降ってきた！', text: '雨ガエルはうれしそうに跳ねていった。雨の日は魚がよく釣れる。', gifts: [{ type: 'weather', id: 'rain', casts: 6 }, { type: 'bait', casts: 1, min: 5 }] }
    },
    {
        id: 'wonder_teru', name: '迷子のてるてる坊主', emoji: '🌞', rarity: 'C',
        kind: 'instant', catchText: '水にぬれたてるてる坊主。乾かして軒先に吊るしてみよう。',
        result: { emoji: '☀️', title: '晴れた！', text: 'てるてる坊主がにっこり笑うと、雲がさーっと晴れていった。', gifts: [{ type: 'weather', id: 'sunny', casts: 8 }, { type: 'exp', levels: 0.05 }] }
    },
    {
        id: 'wonder_weather_vane', name: '風見鶏', emoji: '🐓', rarity: 'C',
        kind: 'buff', catchText: 'くるくる回る風見鶏。持っていると天気が変わりやすくなる。',
        buff: { name: '風見鶏の気まぐれ', emoji: '🐓', casts: 12, effects: [{ type: 'weather_change', value: -0.6 }, { type: 'after_rain', value: 0.4 }] }
    },
    {
        id: 'wonder_sundial', name: '日時計', emoji: '🕰️', rarity: 'C',
        kind: 'instant', catchText: '古びた日時計。針を好きな時間に動かせるらしい。',
        result: {
            choice: {
                prompt: '日時計の針をどこに合わせる？',
                options: [
                    { label: '🌅 朝にする', emoji: '🌅', title: '朝になった！', text: '東の空が明るくなってきた。', gifts: [{ type: 'band', id: 'morning' }] },
                    { label: '☀️ 昼にする', emoji: '☀️', title: '昼になった！', text: 'お日さまが真上に来た。', gifts: [{ type: 'band', id: 'day' }] },
                    { label: '🌇 夕方にする', emoji: '🌇', title: '夕方になった！', text: '空があかね色に染まった。', gifts: [{ type: 'band', id: 'evening' }] },
                    { label: '🌙 夜にする', emoji: '🌙', title: '夜になった！', text: '星がまたたきはじめた。', gifts: [{ type: 'band', id: 'night' }] }
                ]
            }
        }
    },
    {
        id: 'wonder_snow_globe', name: 'スノードーム', emoji: '🏔️', rarity: 'B',
        kind: 'instant', catchText: 'ふってみると、本物の雪が降りはじめた！',
        result: {
            emoji: '❄️', title: '雪が降ってきた！', text: 'しんしんと雪が積もる。なんだかヌシに会えそうな気がする。',
            gifts: [{ type: 'weather', id: 'snow', casts: 8 }, { type: 'buff', buff: { name: '雪の静けさ', emoji: '❄️', casts: 8, effects: [{ type: 'title_boost', value: 2 }] } }]
        }
    },
    {
        id: 'wonder_compass', name: '系統羅針盤', emoji: '🧲', rarity: 'B',
        kind: 'buff', catchText: '針が「いまの狙い目」の系統を指している。',
        buff: { name: '羅針盤の導き', emoji: '🧲', casts: 10, effects: [{ type: 'focus_category', weightMult: 4, price: 0.3 }] }
    },
    {
        id: 'wonder_boss_bait', name: 'ボスの好物', emoji: '🍖', rarity: 'B',
        kind: 'buff', catchText: 'とてつもなく大きな骨付き肉。においにつられて何か来そう…',
        buff: { name: 'ボスの好物', emoji: '🍖', casts: 10, effects: [{ type: 'boss_lure', value: 5 }] }
    },
    {
        id: 'wonder_rainbow', name: '虹のかけら', emoji: '🌈', rarity: 'A',
        kind: 'instant', catchText: '七色に光るかけら。手にすると空に虹がかかった。',
        result: {
            emoji: '🌈', title: '虹がかかった！', text: 'いろんなものが釣れそうな、ふしぎな予感がする。',
            gifts: [{ type: 'money', casts: 4 }, { type: 'buff', buff: { name: '虹の加護', emoji: '🌈', casts: 10, effects: [{ type: 'rainbow_net', perKind: 0.05 }, { type: 'category_link', mult: 1.5, weight: 2 }] } }]
        }
    },
    {
        id: 'wonder_aurora_shard', name: 'オーロラのかけら', emoji: '💠', rarity: 'A',
        kind: 'instant', catchText: 'ゆらめく光のかけら。空にかざすと…',
        result: { emoji: '🌌', title: 'オーロラが出た！', text: '空いっぱいに光のカーテンが広がった。魔法や宇宙のものが釣れそうだ。', gifts: [{ type: 'weather', id: 'aurora', casts: 6 }] }
    },
    {
        id: 'wonder_conch', name: 'よびだしのほら貝', emoji: '🐚', rarity: 'A',
        kind: 'instant', catchText: 'ブオーと吹くと、水の底から返事が聞こえた…！',
        result: { emoji: '👹', title: '何かが来る…！', text: 'ほら貝の音に応えて、大きな影が近づいてくる。', gifts: [{ type: 'boss' }, { type: 'buff', buff: { name: 'ほら貝の勇気', emoji: '🐚', casts: 1, effects: [{ type: 'catch_boost', value: 0.15 }] } }] }
    },
    {
        id: 'wonder_star_chart', name: '星図のかけら', emoji: '🌌', rarity: 'A',
        kind: 'collect', need: 3,
        catchText: '星座が描かれた古い地図のかけら。3枚そろうと何かが起きそう。',
        result: {
            emoji: '🌠', title: '星図が完成した！', text: '夜空に星図と同じ星座が浮かび、流れ星がいっせいに降りはじめた！ 遠くで巨大な何かが鳴いている…',
            gifts: [{ type: 'band', id: 'night' }, { type: 'weather', id: 'meteor', casts: 8 }, { type: 'boss', id: 'boss_star_whale' }]
        }
    },
    {
        id: 'wonder_weather_god', name: '天気の神様', emoji: '⛅', rarity: 'S',
        kind: 'instant', catchText: '雲に乗った小さな神様が釣れた！「釣ってくれたお礼に、好きな天気にしてやろう」',
        result: {
            choice: {
                prompt: '「どんな天気がよいかな？」',
                options: [
                    { label: '🌸 桜吹雪（ヌシが出やすい）', emoji: '🌸', title: '桜吹雪が舞った！', text: '花びらが水面をうめつくした。', gifts: [{ type: 'weather', id: 'sakura', casts: 12 }] },
                    { label: '🌌 オーロラ（レアが出やすい）', emoji: '🌌', title: 'オーロラが出た！', text: '光のカーテンが空にかかった。', gifts: [{ type: 'weather', id: 'aurora', casts: 12 }] },
                    { label: '🌠 流星群（宇宙・宝箱）', emoji: '🌠', title: '流星群だ！', text: '夜になり、星がつぎつぎに流れはじめた。', gifts: [{ type: 'band', id: 'night' }, { type: 'weather', id: 'meteor', casts: 12 }] },
                    { label: '⛈️ 雷雨（売値アップ）', emoji: '⛈️', title: '雷雨になった！', text: 'ゴロゴロ…空が荒れてきた。', gifts: [{ type: 'weather', id: 'storm', casts: 12 }] }
                ]
            }
        }
    }
];

if (typeof window !== 'undefined' && window.GAME_DATA) {
    window.GAME_DATA.WONDER_CONFIG = WONDER_CONFIG;
    window.GAME_DATA.WONDER_ITEMS = WONDER_ITEMS;
}
