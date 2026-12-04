// 釣りゲームのメインロジック
// 釣りサイクル、パワー判定、ゲージバトルを管理

const FishingGame = {
    // ========================================
    // ゲーム状態
    // ========================================
    state: 'idle',  // idle, casting, waiting, nibble, hit, gaugeBattle, result
    currentFish: null,
    gaugePosition: 0,
    gaugeDirection: 1,
    gaugeSpeed: 0,
    gaugeAnimationId: null,
    waitTimer: null,
    nibbleTimer: null,
    hitTimer: null,
    isGachaMode: false,
    gachaResults: [],

    // ========================================
    // 初期化
    // ========================================
    init() {
        this.state = 'idle';
        this.currentFish = null;
        this.isGachaMode = false;
        this.battlePhase = 1; // 1 or 2
        console.log('🎣 釣りゲームを初期化しました');

        this.battlePhase = 1; // 1 or 2
        console.log('🎣 釣りゲームを初期化しました');

        // ランダムイベントループは廃止 (釣り終了時に判定)
    },

    // ========================================
    // ガチャ開始
    // ========================================
    startGacha(results) {
        this.isGachaMode = true;
        this.gachaResults = results;
        UIManager.showScreen('fishing');

        // ガチャ用の初期化
        this.state = 'idle';
        this.currentFish = null;

        // 少し待ってから自動キャスト
        setTimeout(() => {
            this.cast();
        }, 500);
    },

    // ========================================
    // 魚の抽選
    // ========================================
    selectFish() {
        if (this.isGachaMode) {
            // ガチャモード時はダミーの「宝箱」のような魚データを返す
            return {
                id: 'gacha_chest',
                name: '謎の宝箱',
                rarity: 'S', // 演出用
                power: 100,
                price: 0,
                icon: 'inventory_2' // 宝箱アイコン
            };
        }

        // ========================================
        // たい焼きのつなぎ中（頭を持っている間）は必ず胴かしっぽ / js/TaiyakiManager.js
        // ========================================
        if (typeof TaiyakiManager !== 'undefined' && TaiyakiManager.chain) {
            return TaiyakiManager.rollLinkPart();
        }

        // ========================================
        // フィーバーモード (太陽) の場合: 宝箱確定
        // ========================================
        if (GameState.fever.isActive && GameState.fever.type === 'sun') {
            console.log('🔥 太陽フィーバー: 宝箱確定！');
            // 宝箱ロジックを再利用するが、100%出現させる
            // ただし、タイプ抽選は通常通り行う
            // 必要あればフィーバー用ボーナスを加算しても良い

            // 種類は js/TreasureManager.js（いろいろな宝箱）
            return TreasureManager.rollChest({ WOOD: 0.6, SILVER: 0.3, GOLD: 0.1 });
        }

        // ========================================
        // ボスの抽選 (天気・時間帯がそろうと現れる / js/BossManager.js)
        // ========================================
        if (typeof BossManager !== 'undefined') {
            const boss = BossManager.rollEncounter();
            if (boss) return boss;
        }

        // ========================================
        // ふしぎな釣果の抽選 (卵・来訪者・お守りなど / js/WonderManager.js)
        // ========================================
        if (typeof WonderManager !== 'undefined') {
            const wonder = WonderManager.rollEncounter();
            if (wonder) return wonder;
        }

        // ========================================
        // たい焼き（特別枠 / js/TaiyakiManager.js）
        // ========================================
        if (typeof TaiyakiManager !== 'undefined') {
            const taiyaki = TaiyakiManager.rollEncounter();
            if (taiyaki) return taiyaki;
        }

        // ========================================
        // 宝箱の抽選 (通常)
        // ========================================
        const treasureChance = GAME_DATA.TREASURE_CONFIG.baseChance + GameState.getTreasureChanceBonus();
        // ... (既存の宝箱ログ削除)

        if (Math.random() < treasureChance) {
            // ... (既存の宝箱処理と同じ)
            // 種類は js/TreasureManager.js（マグネット・時間帯・天気・竿で出やすさが変わる）
            return TreasureManager.rollChest({ ...GAME_DATA.TREASURE_CONFIG.rarityWeights });
        }

        // 使用した餌の数に対応する段階（重みテーブル・相当ランク）
        const baitTier = GameState.getActiveBaitTier();
        const baitRankNames = ['D', 'C', 'B', 'A', 'S'];
        const baitRankName = baitRankNames[baitTier.effectiveRank] || 'D';

        // ========================================
        // 上位魚確定イベント (鳥)
        // ========================================
        if (GameState.highTierGuaranteed) {
            console.log('🦅 鳥イベント効果: 上位魚確定で抽選！');

            // フラグ消費
            GameState.setHighTierGuaranteed(false);

            // 現在の餌（使用数）の相当ランクより一つ上のランクを計算
            const rankOrder = ['D', 'C', 'B', 'A', 'S', 'SS'];
            const currentRankIndex = baitTier.effectiveRank;
            let targetRank = 'S'; // デフォルト

            if (currentRankIndex !== -1 && currentRankIndex < rankOrder.length - 1) {
                targetRank = rankOrder[currentRankIndex + 1];
            } else if (currentRankIndex === rankOrder.length - 1) {
                // 既に最高ランク(SS)の場合はSS維持（またはS以上など）
                // ここではSS維持とする
                targetRank = 'SS';
            } else {
                // 餌ランクが不明(D扱い)ならCへ
                targetRank = 'C';
            }

            console.log(`🦅 ランクアップ: 餌${baitTier.count}個(${baitRankName}相当) -> ${targetRank} 確定`);

            // ターゲットランクの魚を抽出
            const targetPool = GAME_DATA.FISH.filter(f => f.rarity === targetRank);

            if (targetPool.length > 0) {
                // ランダムに選択 (重み考慮)
                let totalHWeight = 0;
                targetPool.forEach(f => totalHWeight += f.weight);
                let r = Math.random() * totalHWeight;

                for (const fish of targetPool) {
                    r -= fish.weight;
                    if (r < 0) {
                        return { ...fish };
                    }
                }
                return { ...targetPool[0] };
            }
        }
        // 使用数ごとの出現ランク重み（スキル補正で書き換えるためコピーを使う）
        let currentWeights = { ...baitTier.weights };

        // ========================================
        // フィーバーモード (月) の場合: 使用数ごとのフィーバー用ランク出現率を適用
        // ========================================
        if (GameState.fever.isActive && GameState.fever.type === 'moon') {
            console.log('🔥 月フィーバー: 使用数ごとの刷新されたランク出現率を適用！');
            currentWeights = { ...baitTier.feverWeights };
        }


        // ========================================
        // 愛好家 (Collector) スキル補正
        // ========================================
        const collectorEffects = GameState.getEffectsByType('rank_collector');
        collectorEffects.forEach(eff => {
            if (currentWeights[eff.targetRarity] !== undefined) {
                currentWeights[eff.targetRarity] *= 10.0; // 出現率10倍
            }
        });

        // 重みに基づいてランクを抽選
        let totalWeight = 0;
        for (const r in currentWeights) {
            totalWeight += currentWeights[r];
        }

        let random = Math.random() * totalWeight;
        let selectedRarity = 'D'; // デフォルト

        for (const r in currentWeights) {
            random -= currentWeights[r];
            if (random < 0) {
                selectedRarity = r;
                break;
            }
        }

        // ========================================
        // 特殊ランクスナイパー (Rank Sniper Fixed) 判定
        // ========================================
        const sniperFixed = GameState.getEffectsByType('rank_sniper_fixed');
        if (sniperFixed.length > 0) {
            selectedRarity = sniperFixed[0].rank;
            console.log(`🎯 特殊ランクスナイパー発動: ${selectedRarity}確定`);
        }

        console.log(`🎲 ランク抽選: 餌=${baitTier.count}個 -> 結果=${selectedRarity} (Weights: ${JSON.stringify(currentWeights)})`);

        // 選択されたランクの魚プールを作成
        const fishPool = GAME_DATA.FISH.filter(f => f.rarity === selectedRarity);

        // 万が一プールが空ならDランクから再抽選 (フェイルセーフ)
        if (fishPool.length === 0) {
            console.warn(`⚠ ランク ${selectedRarity} の魚が見つかりませんでした。Dランクから抽選します。`);
            return GAME_DATA.FISH[0];
        }

        // ========================================
        // ランクスナイパー (Rank Sniper) 判定
        // ========================================
        const penaltyStatus = GameState.getPenaltyStatus();
        if (penaltyStatus.rankSniper) {
            // ランクの強さ定義
            const rankValue = { 'D': 1, 'C': 2, 'B': 3, 'A': 4, 'S': 5, 'SS': 6, 'GOD': 7 };
            const currentRankVal = rankValue[selectedRarity] || 0;
            const targetRankVal = rankValue[penaltyStatus.rankSniper] || 0;

            if (currentRankVal < targetRankVal) {
                console.log(`⛔ Rank Sniper: ${selectedRarity}ランクは対象外 (Min: ${penaltyStatus.rankSniper}) -> 再抽選`);
                // 条件を満たさない場合、プール内から条件を満たす魚を探すか、強制的に対象ランク以上の魚を抽選し直す
                // 簡易実装: 無理やり対象ランクの魚を抽選する
                // もしフィーバーや他の要素でランクが決まっていたとしても、スナイパーはそれを上書きする（強力な制約）

                // 対象ランク以上の魚を全候補から抽出
                const validFish = GAME_DATA.FISH.filter(f => (rankValue[f.rarity] || 0) >= targetRankVal);

                if (validFish.length > 0) {
                    // ランダムに1匹選出
                    const fallbackFish = validFish[Math.floor(Math.random() * validFish.length)];
                    return { ...fallbackFish };
                }
            }
        }

        // 同ランク内での抽選 (個別のweightを考慮)
        // レア魚出現率UPスキルの適用: 頻度が低い(weight < 15)魚の出現率を底上げ
        const rareBonus = GameState.getRareBonus();

        // プールの各魚に重みを適用
        const weightedPool = fishPool.map(f => {
            let effectiveWeight = f.weight;
            // weight < 15 は「あまり釣れない」以下 (頻度プロパティ連携)
            if (rareBonus > 0 && f.weight < 15) {
                // ボーナスを適用 (効果を実感しやすくするため係数を2.0とする)
                // 例: bonus 0.2 (+20%) -> weight * 1.4 
                effectiveWeight = f.weight * (1 + rareBonus * 2.0);
            }

            // 時間帯・天気・いまの狙い目による系統の出やすさ (js/WorldManager.js)
            if (typeof WorldManager !== 'undefined') {
                effectiveWeight *= WorldManager.weightMult(f);
            }

            // 未登録魚ボーナス (New Fish Finder)
            const newFishBonus = GameState.getNewFishBonus();
            const isUnknown = !GameState.encyclopedia[f.id] || GameState.encyclopedia[f.id].count === 0;
            if (newFishBonus > 1.0 && isUnknown) {
                effectiveWeight *= newFishBonus;
                // console.log(`🔍 未登録ボーナス適用: ${f.name} (x${newFishBonus})`);
            }
            return { fish: f, weight: effectiveWeight };
        });

        // 総重量を計算
        let poolTotalWeight = 0;
        weightedPool.forEach(item => poolTotalWeight += item.weight);

        random = Math.random() * poolTotalWeight;
        let selectedFish = weightedPool[0].fish;

        for (const item of weightedPool) {
            random -= item.weight;
            if (random < 0) {
                selectedFish = { ...item.fish }; // コピーを作成
                break;
            }
        }

        // 称号付きの抽選
        let titleChanceMult = GameState.getTitleChanceMultiplier();

        // ユーザー要望の「特定条件下での称号確率アップ」
        if ((baitRankName === 'B' && selectedRarity === 'D') ||
            (baitRankName === 'A' && selectedRarity === 'C') ||
            (baitRankName === 'S' && selectedRarity === 'B')) {
            console.log('✨ 特定条件ボーナス: 称号確率アップ適用！');
            titleChanceMult *= 3.0; // 3倍に設定（調整可能）
        }

        // ========================================
        // フィーバーモード (月) の場合: 称号出現率超アップ
        // ========================================
        if (GameState.fever.isActive && GameState.fever.type === 'moon') {
            console.log('🔥 月フィーバー: 称号出現率超アップ！');
            titleChanceMult *= 5.0; // さらに5倍 (合計最大15倍以上)
        }

        if (Math.random() < GAME_DATA.TITLE_CONFIG.chance * titleChanceMult) {
            selectedFish.hasTitle = true;
            selectedFish.name = `${selectedFish.specialTitle}${selectedFish.name}`;
            selectedFish.price = Math.floor(selectedFish.price * GAME_DATA.TITLE_CONFIG.priceMultiplier);
            // 称号説明文があれば追加
            if (selectedFish.titleDescription) {
                selectedFish.originalDescription = selectedFish.description;
                // selectedFish.description = selectedFish.titleDescription; // 必要なら説明文も置き換え
            }
            console.log(`✨ 称号付き出現！: ${selectedFish.name} (倍率: ${titleChanceMult})`);
        }

        return selectedFish;
    },

    // ========================================
    // キャスト（ウキを投げる）
    // ========================================
    cast() {
        if (this.state !== 'idle') return false;

        // ふしぎな釣果のイベント（孵化など）が残っていれば、先に表示する
        if (typeof WonderManager !== 'undefined' && (WonderManager.showing || WonderManager.queue.length)) {
            WonderManager.flush();
            return false;
        }

        // 餌を消費して使用数を確定（ガチャモードは餌なし扱い）
        // 所持数が選択した使用数に足りない場合は、所持数以下で最大の段階に自動で下げて投げる
        if (this.isGachaMode) {
            GameState.activeBaitCount = 0;
        } else {
            const bait = GameState.commitBait();
            if (bait.short) {
                const wanted = GameState.baitUseCount;
                UIManager.showMessage(bait.used > 0
                    ? `餌が足りないので${bait.used}個で投げます（選択: ${wanted}個）`
                    : `餌がないので餌なしで投げます（選択: ${wanted}個）`, 2500);
            }
            UIManager.updateBaitInfo();
            if (bait.spent > 0) MissionManager.checkMission('use_bait', { count: bait.spent });
        }

        this.state = 'casting';
        UIManager.showCasting();

        // ガチャモードならメッセージ上書き
        if (this.isGachaMode) {
            const area = document.getElementById('fishing-area');
            if (area) area.querySelector('.instruction').textContent = 'ガチャ実行中...';
        }

        // 魚を抽選
        this.currentFish = this.selectFish();
        // 雷雨は引きが強い (js/WorldManager.js)
        if (!this.isGachaMode && typeof WorldManager !== 'undefined') {
            this.currentFish = WorldManager.decorateFish(this.currentFish);
        }
        console.log('🐟 抽選された魚:', this.currentFish.name);

        // 予兆の目: レア魚の気配を事前に知らせ、ヒット受付時間を延長
        this.omenHitBonus = 0;
        if (!this.isGachaMode && this.currentFish.isBoss && typeof BossManager !== 'undefined') {
            UIManager.showMessage(BossManager.omen(this.currentFish), 2400);
            if (UIManager.shakeScreen) UIManager.shakeScreen();
        } else if (!this.isGachaMode) {
            const omen = GameState.getOmenInfo(this.currentFish);
            if (omen) {
                this.omenHitBonus = omen.hitWindowBonus;
                UIManager.showMessage(omen.message, 2000);
            }
        }

        // 待機時間を計算
        let waitTime;
        if (this.isGachaMode) {
            waitTime = 1500; // ガチャは短め
        } else {
            // 餌を使用している場合は時間短縮
            const waitTimeReduction = GameState.getActiveBaitTier().waitTimeReduction || 0;

            const baseWaitTime = GAME_DATA.FISHING_CONFIG.waitTimeMin +
                Math.random() * (GAME_DATA.FISHING_CONFIG.waitTimeMax - GAME_DATA.FISHING_CONFIG.waitTimeMin);

            // 忍耐力スキルの反映
            const patienceReduction = GameState.getWaitTimeReduction();
            waitTime = baseWaitTime * (1 - waitTimeReduction) * (1 - patienceReduction);
        }

        // キャストアニメーション後に待機状態へ（abort/cleanupTimersで取り消せるよう保持する）
        clearTimeout(this.castTimer);
        this.castTimer = setTimeout(() => {
            this.castTimer = null;
            this.state = 'waiting';
            UIManager.showWaiting();

            // 待機後に予兆（ウキ揺れ）が始まる
            this.waitTimer = setTimeout(() => {
                this.nibble();
            }, waitTime);
        }, 500);

        return true;
    },

    // ========================================
    // 予兆（ウキが揺れる）
    // ========================================
    nibble(currentCount = 0, targetCount = null) {
        if (targetCount === null) {
            this.state = 'nibble';

            // ----------------------------------------
            // 波紋のサイズ計算
            // ----------------------------------------
            let rippleScale = 1.0;

            if (this.currentFish) {
                // 宝箱は小さく
                if (this.currentFish.isTreasure) {
                    rippleScale = 0.8;
                }
                // 魚の場合、ランク比較
                else {
                    const rankIndices = { 'D': 0, 'C': 1, 'B': 2, 'A': 3, 'S': 4, 'SS': 5, 'GOD': 6 };
                    const fishRankVal = rankIndices[this.currentFish.rarity] || 0;
                    const baitRankVal = GameState.getActiveBaitTier().effectiveRank; // 使用数に応じた相当ランク（餌なし=D）

                    const rankDiff = fishRankVal - baitRankVal;

                    // ランク差に応じた係数
                    if (rankDiff >= 3) {
                        rippleScale = 2.3;
                    } else if (rankDiff === 2) {
                        rippleScale = 1.8;
                    } else if (rankDiff === 1) {
                        rippleScale = 1.5;
                    } else {
                        rippleScale = 1.0;
                    }
                }
            }

            UIManager.showNibble(rippleScale);

            if (this.isGachaMode) {
                // ガチャは2回固定
                targetCount = 2;
            } else {
                // 揺れ回数を決定
                const fixedCount = GameState.getNibbleFixCount();
                targetCount = fixedCount !== null ? fixedCount :
                    GAME_DATA.FISHING_CONFIG.nibbleCountMin +
                    Math.floor(Math.random() * (GAME_DATA.FISHING_CONFIG.nibbleCountMax - GAME_DATA.FISHING_CONFIG.nibbleCountMin + 1));
            }

            console.log(`🎣 予兆開始: 合計 ${targetCount} 回揺れます (Scale: ${rippleScale})`);
        }

        // ========================================
        // 自動ヒット (Auto Hit) 判定
        // ========================================
        // 予兆中かつ、まだヒットしていないタイミングで判定
        if (!this.isGachaMode && this.state === 'nibble') {
            const autoHitInfo = GameState.hasAutoHit();
            if (autoHitInfo.hasIt) {
                // 毎回判定すると確率が高くなりすぎるので、
                // 「最後の揺れ（＝ヒット直前）」のタイミングでのみ判定するか、
                // あるいは「揺れるたびに低確率で即ヒット」させるか。
                // Lv2: 30%, Lv3: 50% と確率が高いので、
                // 「ウキが沈む（Hit移行）」のタイミングを自動化するのが自然。
                // ここでは `hit()` を呼ぶ直前、つまり `currentCount >= targetCount` になる最後のループで判定する手もあるが、
                // "ウキ沈下時に自動ヒット" という文言からは「プレイヤーが反応しなくても勝手にHit扱いになる」と読める。
                // したがって、nibbleループが終わって hit() が呼ばれた直後に自動で catchSuccess に飛ばすのが良いかもしれない。
                // しかし、釣り味としては「ウキが沈んだ瞬間に自動クリック」が気持ちいい。
                // 
                // 実装方針: `hit()` 内で自動ヒット処理を行う。
            }
        }

        if (currentCount < targetCount) {
            // ウキを1回揺らす
            UIManager.triggerBobberShake(GAME_DATA.FISHING_CONFIG.nibbleShakeDuration);

            // ガチャなら間隔短め
            const interval = this.isGachaMode ? 400 : GAME_DATA.FISHING_CONFIG.nibbleIntervalMin +
                Math.floor(Math.random() * (GAME_DATA.FISHING_CONFIG.nibbleIntervalMax - GAME_DATA.FISHING_CONFIG.nibbleIntervalMin));

            this.nibbleTimer = setTimeout(() => {
                this.nibble(currentCount + 1, targetCount);
            }, interval);
        } else {
            // 全ての揺れが終了後にヒットタイミングへ
            this.hit();
        }
    },

    // ========================================
    // ヒット（ウキが沈む）
    // ========================================
    hit() {
        this.state = 'hit';
        // ミッション/コンボ用: ヒット開始時刻と直前バトル情報を初期化
        this.hitStartedAt = Date.now();
        this.lastReactionMs = null;
        this.lastZone = null;
        this.lastBattle = false;
        UIManager.showHit();

        if (this.isGachaMode) {
            // ガチャは即座に成功
            setTimeout(() => {
                this.catchSuccess();
            }, 500);
            return;
        }

        // ========================================
        // 自動ヒット (Auto Hit) 発動判定
        // ========================================
        const autoHitInfo = GameState.hasAutoHit();
        if (autoHitInfo.hasIt) {
            if (Math.random() < autoHitInfo.chance) {
                console.log('🤖 Auto Hit 発動！');
                UIManager.showMessage('🤖 Auto Hit!', 1000);
                setTimeout(() => {
                    this._autoHitting = true; // 反応速度ミッションの対象外にする
                    this.onClick(); // クリックした扱いにする
                    this._autoHitting = false;
                }, 200); // 少し遅延させて人間味（？）を出す
                // returnはしない（タイマーセット後にクリックでクリアされる流れを維持）
            }
        }

        // ヒット判定可能時間を設定 (レア度とスキルによる倍率を反映)
        const config = GAME_DATA.FISHING_CONFIG;
        const rarityBase = config.hitWindowByRarity[this.currentFish.rarity] || config.hitWindowTime;
        const multiplier = GameState.getHitWindowMultiplier();
        const bossMult = (this.currentFish.isBoss && typeof BossManager !== 'undefined') ? BossManager.config.hitWindowMult : 1;
        const finalHitWindow = rarityBase * multiplier * (1 + (this.omenHitBonus || 0)) * bossMult;

        console.log(`⏱ ヒット窓口: レア度ベース ${rarityBase}ms × 倍率 ${multiplier} = ${finalHitWindow}ms`);

        this.hitTimer = setTimeout(() => {
            console.log('⏰ ヒット窓口終了: 反応が遅かった');
            GameState.registerCatchResult(false);
            MissionManager.checkMission('hit_missed');
            // 時間切れで逃げられた
            this.state = 'idle';
            UIManager.showMissed('反応が遅かった！魚に逃げられた...');

            // 餌の精算（ヒットを逃した＝失敗）
            GameState.settleBait(false);
            UIManager.updateBaitInfo();

            // フィーバー中は失敗でもゲージが溜まる
            if (GameState.fever.isActive) {
                const feverResult = GameState.progressFever(true);
                UIManager.updateFeverVisuals();
                if (feverResult.message === 'end') {
                    UIManager.showMessage('💨 フィーバー終了...', 3000);
                }
            }

            // ========================================
            // 失敗ペナルティ (Timeout)。ボスを見逃したときはなし
            // ========================================
            if (!(this.currentFish && this.currentFish.isBoss)) this.applyFailurePenalty();


            // イベント判定
            this.triggerRandomEvent();

        }, finalHitWindow);
    },

    // ========================================
    // クリック処理（メイン入力）
    // ========================================
    onClick() {
        if (this.isProcessing) return;
        // ガチャ中はクリック無効
        if (this.isGachaMode) return;

        switch (this.state) {
            case 'idle':
                // キャスト開始
                this.cast();
                break;

            case 'casting':
            case 'result':
                // キャスト中・結果表示中は無視
                break;

            case 'waiting':
            case 'nibble':
                // 早すぎるクリック - 失敗扱いにする
                this.cleanupTimers();
                UIManager.updateRodView('early');   // 竿をあおってウキを竿先まで巻き取る
                this.earlyClickFailed();
                break;

            case 'hit':
                // ヒット成功
                // 反応速度を記録（自動ヒットは除外）
                this.lastReactionMs = this._autoHitting ? null : (Date.now() - (this.hitStartedAt || Date.now()));
                if (this.hitTimer) {
                    clearTimeout(this.hitTimer);
                    this.hitTimer = null;
                }

                // バトルが発生するか先に判定
                const playerPower = GameState.getTotalPower();
                const fishPower = this.currentFish ? this.currentFish.power : 0;
                const isForcedBattle = ['A', 'S', 'SS'].includes(this.currentFish.rarity) || !!this.currentFish.isBoss;
                const willBattle = !(playerPower >= fishPower && !isForcedBattle);

                if (willBattle) {
                    // ゲージバトルの場合は即座に開始（以前の挙動）
                    this.checkPower();
                } else {
                    // 即時釣り上げの場合は「合わせ（振り上げ）」を実行して成功へ
                    UIManager.updateRodView('strike');
                    this.checkPower();
                }
                break;

            case 'gaugeBattle':
                // ゲージバトル中のクリック
                this.resolveCatch();
                break;
        }
    },

    // ========================================
    // パワー判定
    // ========================================
    checkPower() {
        if (this.isGachaMode) {
            this.catchSuccess();
            return;
        }

        const playerPower = GameState.getTotalPower();
        const fishPower = this.currentFish ? this.currentFish.power : 0;

        if (!this.currentFish) {
            console.error('❌ currentFish is null in checkPower!');
            this.state = 'idle';
            UIManager.showIdle();
            return;
        }

        console.log(`⚡ パワー判定: プレイヤー ${playerPower} vs 魚 ${fishPower} (${this.currentFish.name})`);

        // Aランク以上は強制的にバトル発生
        const isForcedBattle = ['A', 'S', 'SS'].includes(this.currentFish.rarity) || !!this.currentFish.isBoss;

        if (playerPower >= fishPower && !isForcedBattle) {
            // 即座に釣り上げ成功
            this.catchSuccess();
        } else {
            // ゲージバトルへ移行
            this.battlePhase = 1;
            this.startGaugeBattle(playerPower, fishPower);
        }
    },

    // ========================================
    // ゲージバトル開始
    // ========================================
    startGaugeBattle(playerPower, fishPower) {
        this.state = 'gaugeBattle';

        // パワー差に基づいてゲージ設定を計算
        // 強制バトルの場合、プレイヤーの方が強い(1.0以上)可能性があるため、最大1.0に制限
        const rawRatio = playerPower / fishPower;
        const powerRatio = Math.min(0.99, rawRatio);

        // 速度：パワー差が小さいほど遅い
        const config = GAME_DATA.GAUGE_CONFIG;
        const speedMultiplier = config.speedMultiplierMax -
            (powerRatio * (config.speedMultiplierMax - config.speedMultiplierMin));

        // スキルによる減速
        const slowBonus = GameState.getGaugeSlowBonus();
        // スリル・ゲージ: 速度アップと引き換えに赤ゾーン拡大
        const thrill = GameState.getThrillGauge();
        this.gaugeSpeed = config.baseSpeed * speedMultiplier * (1 - slowBonus) * (1 + thrill.speedUp);

        // 赤ゾーンの幅：パワー差が小さいほど広い
        // 魚より強いときも（最大2倍まで）広がり続けるので、竿を鍛える意味が最後まで残る
        const redRatio = Math.min(2, rawRatio);
        let redZoneWidth = config.redZoneWidthMin +
            (redRatio * (config.redZoneWidthMax - config.redZoneWidthMin));

        // テクニシャンスキルの反映
        const redZoneBonus = GameState.getRedZoneBonus();
        redZoneWidth *= (1 + redZoneBonus + thrill.redUp);
        redZoneWidth = Math.min(redZoneWidth, 40); // 最大幅を制限

        // UIにゲージを表示（ボスはギミック付きのゲージ）
        if (this.currentFish.isBoss && typeof BossManager !== 'undefined') {
            BossManager.onBattleStart(this, redZoneWidth);
        } else {
            UIManager.zoneCenter = 50;
            UIManager.showGaugeBattle(this.currentFish, redZoneWidth);
        }

        // ゲージアニメーション開始
        this.gaugePosition = 0;
        this.gaugeDirection = 1;
        this.gaugeLastTime = null;
        this.gaugeAnimationId = requestAnimationFrame((t) => this.animateGauge(t));
    },

    // ========================================
    // ゲージアニメーション
    // ========================================
    animateGauge(now) {
        // 画面のリフレッシュレート（60Hz/120Hz等）に依存しないよう、
        // 経過時間ベースで移動量を計算する（gaugeSpeed は 60fps 1フレームあたりの移動量）
        if (typeof now !== 'number') now = performance.now();
        const last = this.gaugeLastTime == null ? now - 16.667 : this.gaugeLastTime;
        const dtFrames = Math.min(50, Math.max(0, now - last)) / 16.667;
        this.gaugeLastTime = now;
        this.gaugePosition += this.gaugeSpeed * this.gaugeDirection * dtFrames;

        // 端で反転
        if (this.gaugePosition >= 100) {
            this.gaugePosition = 100;
            this.gaugeDirection = -1;
        } else if (this.gaugePosition <= 0) {
            this.gaugePosition = 0;
            this.gaugeDirection = 1;
        }

        // ボスのギミック（急加速・方向転換・赤ゾーン移動など）
        if (this.currentFish && this.currentFish.isBoss && typeof BossManager !== 'undefined') {
            BossManager.onFrame(this, dtFrames, now);
        }

        // UIを更新
        UIManager.updateGaugePosition(this.gaugePosition);

        // 次のフレーム
        this.gaugeAnimationId = requestAnimationFrame((t) => this.animateGauge(t));
    },

    // ========================================
    // パワー比による捕獲率の補正（0.05〜1）
    // 魚より弱い竿で大物を狙うと、どのゾーンで止めても逃げられやすい
    // ========================================
    getCatchPowerFactor() {
        const playerPower = GameState.getTotalPower();
        const fishPower = this.currentFish ? this.currentFish.power : 1;
        return Math.max(0.05, Math.min(1, playerPower / Math.max(1, fishPower)));
    },

    // ========================================
    // ゲージバトル解決
    // ========================================
    resolveCatch() {
        // 二重クリック防止
        this.isProcessing = true;

        // アニメーション停止
        cancelAnimationFrame(this.gaugeAnimationId);

        // ゾーン判定
        let zone = UIManager.getGaugeZone(this.gaugePosition);

        // 起死回生スキルの反映
        if (zone === 'white') {
            const secondChanceRate = GameState.getSecondChanceRate();
            if (Math.random() < secondChanceRate) {
                zone = 'green';
                console.log('⚡ 起死回生発動！白ゾーンを成功扱いに変更');
            }
        }

        const config = GAME_DATA.GAUGE_CONFIG.zones[zone];
        this.lastZone = zone;
        this.lastBattle = true;

        // 捕獲確率を計算
        let catchRate;

        if (zone === 'red') {
            // ========================================
            // 赤ゲージ停止時の動的成功率計算
            // ========================================
            const rankIndices = { 'D': 0, 'C': 1, 'B': 2, 'A': 3, 'S': 4, 'SS': 5 };

            const fishRank = rankIndices[this.currentFish.rarity] || 0;
            const baitRank = GameState.getActiveBaitTier().effectiveRank;
            const rankDiff = fishRank - baitRank;

            // ランク差によるベース成功率
            let baseRate = 0.9; // 同ランク or 格下
            if (rankDiff === 1) baseRate = 0.8;      // 1つ上
            else if (rankDiff === 2) baseRate = 0.6; // 2つ上
            else if (rankDiff >= 3) baseRate = 0.4;  // 3つ上 (それ以上も一旦40%ベース)

            // パワー差による補正（掛け算。魚の半分のパワーなら半分）
            const powerFactor = this.getCatchPowerFactor();
            catchRate = baseRate * powerFactor;

            // ユーザー要望: パワー差がありすぎても0%にはしない (最低1%保証)
            if (catchRate < 0.01) {
                catchRate = 0.01;
            }

            // ログ出力
            console.log(`📊 キャッチ判定: ランク差${rankDiff}(${baseRate * 100}%) × パワー補正${(powerFactor * 100).toFixed(1)}% = ${(catchRate * 100).toFixed(1)}%`);

            // 赤ゲージ停止のミッション判定
            MissionManager.checkMission('red_gauge_stop');

        } else {
            // 赤以外: 設定値 × パワー比の2乗（弱い竿で大物を狙うと、赤以外ではほぼ逃げられる）
            const pf = this.getCatchPowerFactor();
            catchRate = (config.catchRate.min +
                Math.random() * (config.catchRate.max - config.catchRate.min)) * pf * pf;
        }

        // 達人の針スキル: 赤ゾーンなら確定 (100%)
        if (zone === 'red' && GameState.hasPerfectMaster && GameState.hasPerfectMaster()) {
            catchRate = 1.0;
            console.log('✨ 達人の針発動！赤ゾーン確定');
        }

        // スキルボーナス
        catchRate += GameState.getCatchBonus();
        catchRate = Math.min(1, catchRate);  // 100%が上限

        // ボス: ゾーンごとの固定の捕獲率（＋キャッチ率スキル）。何ラウンドも止める必要がある
        if (this.currentFish.isBoss && typeof BossManager !== 'undefined') {
            catchRate = BossManager.adjustCatchRate(zone, catchRate, GameState.getCatchBonus());
        }

        // SSランクは赤ゲージ必須（それ以外は0%）
        if (this.currentFish.rarity === 'SS' && zone !== 'red') {
            console.log('⛔ SSランク制約: 赤ゲージ以外は失敗');
            catchRate = 0;
        }

        console.log(`🎯 ゾーン: ${zone}, 捕獲率: ${(catchRate * 100).toFixed(1)}%`);

        // 少し停止して見せてから結果を表示
        setTimeout(() => {
            this.isProcessing = false;

            // 実際の決着に合わせて竿を振り上げる
            UIManager.updateRodView('strike');

            const isSuccess = Math.random() < catchRate;

            if (isSuccess) {
                // S, SSランクは2連戦。ボスは決まったラウンド数
                const rounds = this.currentFish.rounds || (['S', 'SS'].includes(this.currentFish.rarity) ? 2 : 1);
                if (this.battlePhase < rounds) {
                    console.log(`⚔️ 連戦発生！ Round ${this.battlePhase + 1} Start`);
                    this.battlePhase++;
                    UIManager.showMessage(this.currentFish.isBoss && typeof BossManager !== 'undefined'
                        ? BossManager.nextRoundMessage(this.currentFish, this.battlePhase)
                        : 'まだまだ！', 1000);

                    // 少し間を置いて2回戦開始
                    setTimeout(() => {
                        this.startGaugeBattle(GameState.getTotalPower(), this.currentFish.power);
                    }, 1000);
                } else {
                    this.catchSuccess();
                }
            } else {
                // 赤ゲージで止めた場合はペナルティ免除 (成功率の壁で逃げられただけなので)
                // それ以外の色で止めて失敗した場合はペナルティ対象
                // ボスに逃げられてもペナルティなし
                const skipPenalty = (zone === 'red') || !!this.currentFish.isBoss;
                if (this.currentFish.isBoss && typeof BossManager !== 'undefined') BossManager.onEscaped(this.currentFish);
                this.catchFailed(skipPenalty);
            }
        }, 1000);
    },

    // ========================================
    // 釣り上げ成功
    // ========================================
    catchSuccess() {
        this.state = 'result';

        if (this.isGachaMode) {
            // ガチャ結果表示へ
            UIManager.showGachaResult(this.gachaResults, () => {
                this.isGachaMode = false;
                this.state = 'idle';
                UIManager.showScreen('shop'); // ショップへ戻る
            });
            return;
        }

        if (!this.currentFish) {
            console.error('❌ currentFish is null in catchSuccess!');
            this.state = 'idle';
            UIManager.showIdle();
            return;
        }

        // 宝箱の場合
        if (this.currentFish.isTreasure) {
            // 餌の精算（成功）
            GameState.settleBait(true);
            UIManager.updateBaitInfo();

            // ========================================
            // フィーバー進行判定
            // ========================================
            const feverResult = GameState.progressFever();
            UIManager.updateFeverVisuals();

            if (feverResult.message === 'start') {
                UIManager.showMessage(`🔥 ${feverResult.type === 'sun' ? 'おたから' : 'おさかな'}フィーバー開始！`, 3000);
            } else if (feverResult.message === 'end') {
                UIManager.showMessage('💨 フィーバー終了...', 3000);
            }

            GameState.totalTreasure++;
            // 宝箱取得のミッション判定
            MissionManager.checkMission('treasure_caught');
            this.processTreasureChest(this.currentFish);
            return;
        }

        // ボス
        if (this.currentFish.isBoss && typeof BossManager !== 'undefined') {
            GameState.settleBait(true);
            UIManager.updateBaitInfo();
            GameState.registerCatchResult(true, { battle: true, zone: this.lastZone || null });
            BossManager.onDefeated(this.currentFish, () => {
                this.state = 'idle';
                UIManager.showIdle();
            });
            return;
        }

        // たい焼き（特別枠）
        if (this.currentFish.isTaiyaki && typeof TaiyakiManager !== 'undefined') {
            GameState.settleBait(true);
            UIManager.updateBaitInfo();
            GameState.registerCatchResult(true, { battle: !!this.lastBattle, zone: this.lastZone || null });
            TaiyakiManager.onCaught(this.currentFish, () => {
                this.state = 'idle';
                UIManager.showIdle();
            });
            return;
        }

        // ふしぎな釣果 (卵・来訪者・お守りなど)
        if (this.currentFish.isWonder && typeof WonderManager !== 'undefined') {
            GameState.settleBait(true);
            UIManager.updateBaitInfo();
            GameState.registerCatchResult(true, { battle: !!this.lastBattle, zone: this.lastZone || null });
            WonderManager.onCaught(this.currentFish, () => {
                this.state = 'idle';
                UIManager.showIdle();
            });
            return;
        }

        // 招き猫・呪いなど: 売値の補正
        if (typeof WonderManager !== 'undefined') {
            this.currentFish = { ...this.currentFish };
            WonderManager.beforeNormalCatch(this.currentFish);
        }
        // 天気・系統シナジー（系統コンボ・つながり釣りなど）の売値
        let worldNotes = [];
        if (typeof WorldManager !== 'undefined') {
            this.currentFish = { ...this.currentFish };
            worldNotes = WorldManager.beforeNormalCatch(this.currentFish);
        }

        // 経験値を獲得 (魚のパワー分)
        if (this.currentFish) {
            const xp = Math.floor(this.currentFish.power);
            GameState.addExp(xp);
            console.log(`🆙 経験値獲得: ${xp} XP`);
        }

        // インベントリに追加 (複数釣り判定)
        let catchCount = 1;

        // 太公望スキル: 常に2倍
        const isMasterAnglerSpecial = GameState.getEffectsByType('master_angler_special').length > 0;
        const multiplier = isMasterAnglerSpecial ? 2 : 1;

        const chance3 = GameState.getMultiCatch3Chance();
        const chance2 = GameState.getMultiCatch2Chance();

        // 優先順位: 3匹 > 2匹
        if (Math.random() < chance3) {
            catchCount = 3;
            console.log('✨ トリプルキャッチ発動！ 3匹ゲット');
        } else if (Math.random() < chance2) {
            catchCount = 2;
            console.log('✨ ダブルキャッチ発動！ 2匹ゲット');
        }

        catchCount *= multiplier;
        if (multiplier > 1) console.log(`✨ 太公望効果適用: 釣果 ${multiplier}倍`);

        for (let i = 0; i < catchCount; i++) {
            GameState.addFish(this.currentFish);
        }

        // 追加の釣果数ボーナス (マルチキャッチ数+1など)
        const extraNum = GameState.getMultiCatchBonusNum();
        if (extraNum > 0 && catchCount > 1) { // 複数釣り発動時のみ有効
            console.log(`✨ マルチキャッチボーナス: +${extraNum}匹`);
            catchCount += extraNum;
            for (let i = 0; i < extraNum; i++) {
                GameState.addFish(this.currentFish);
            }
        }

        // 卵の孵化カウント (釣った匹数ぶん進む)
        if (typeof WonderManager !== 'undefined') WonderManager.onFishCaught(catchCount);

        // 連続成功カウンタ更新 (コンボ / ゾーン突入 / リベンジ)
        GameState.registerCatchResult(true, { battle: !!this.lastBattle, zone: this.lastZone || null });
        if (GameState.getComboSellBonus() > 0 && GameState.comboCount >= 3) {
            worldNotes.unshift(`🔥 ${GameState.comboCount}連続！ 売値+${Math.round(GameState.getComboSellBonus() * 100)}%`);
        }

        if (worldNotes.length) {
            UIManager.showMessage(worldNotes.join('　'), 2200);
        }

        // おまけ釣り: 別種の魚がもう1匹
        const bonusFish = GameState.rollBonusFish(this.currentFish);
        if (bonusFish) {
            GameState.addFish(bonusFish);
            UIManager.showMessage(`🎁 おまけで${bonusFish.name}も釣れた！`, 2500);
        }

        // ========================================
        // 追加ドロップ抽選 (チケット、コイン、スキル)
        // ========================================
        const drops = [];

        // 1. ランク・称号に基づく確定/確率ドロップ
        let dropTicket = 0;
        let dropCoin = 0;
        let dropSkill = false;

        // 称号付き: ガチャチケ10枚、コイン、T2以上スキル (確定セット)
        if (this.currentFish.hasTitle) {
            console.log('👑 称号ボーナス: 豪華セット獲得！');
            dropTicket += 10;
            dropCoin += 1000; // 仮
            dropSkill = true; // T2以上
        }

        // 通常ドロップ判定 (ランクが高いほど確率UP)
        const rankValue = { 'D': 1, 'C': 2, 'B': 3, 'A': 4, 'S': 5, 'SS': 6 };
        const rVal = rankValue[this.currentFish.rarity] || 1;

        // ガチャチケ (ランクS以上でそこそこの確率)
        if (this.currentFish.rarity === 'S' || this.currentFish.rarity === 'SS') {
            if (Math.random() < 0.3) dropTicket += 1;
        }

        // スキル補正による追加ドロップ
        // 太公望スキル: ドロップ獲得量2倍
        const dropMultiplier = isMasterAnglerSpecial ? 2 : 1;

        // Extra Gacha Prob/Num
        let extraGachaProb = 0;
        GameState.getEffectsByType('extra_gacha_prob').forEach(eff => extraGachaProb += eff.value);

        // 手応えスキル: ガチャチケット確定
        if (GameState.getEffectsByType('good_feel').length > 0) extraGachaProb = 1.0;

        if (Math.random() < extraGachaProb) {
            let num = 1;
            GameState.getEffectsByType('extra_gacha_num').forEach(eff => num += eff.value);
            // ... (所持魚数ボーナス等は既存ロジックを期待するが、ここでは簡略化して統合)

            num *= dropMultiplier;
            dropTicket += num;
            console.log(`🎫 ドロップ補正適用: チケット+${num}`);
        }

        // 出張売店スキル判定: 自動売却
        if (GameState.getEffectsByType('mobile_shop').length > 0) {
            console.log('💰 出張売店発動: 自動売却実行');
            setTimeout(() => {
                GameState.sellAllFish();
                if (UIManager.updateStatus) UIManager.updateStatus();
            }, 1500);
        }

        // Extra Coin Prob/Amount
        let extraCoinProb = 0;
        // extra_coin_prob
        GameState.equippedSkills.forEach(id => {
            const s = GAME_DATA.SKILLS.find(sk => sk.id === id);
            if (s && s.effect.type === 'extra_coin_prob') extraCoinProb += s.effect.value;
        });

        if (Math.random() < extraCoinProb) {
            let amount = 100; // ベース
            // extra_coin_amount補正
            let amountMult = 1.0;
            GameState.equippedSkills.forEach(id => {
                const s = GAME_DATA.SKILLS.find(sk => sk.id === id);
                if (s && s.effect.type === 'extra_coin_amount') amountMult += s.effect.value;
            });
            // Count Gacha Coin
            GameState.equippedSkills.forEach(id => {
                const s = GAME_DATA.SKILLS.find(sk => sk.id === id);
                if (s && s.effect.type === 'count_gacha_coin') {
                    const ticketCount = GameState.gachaTickets || 0;
                    amountMult += (ticketCount * s.effect.value);
                }
            });

            // 永遠の熱狂 (Eternal Fever) 報酬倍率
            const feverMult = GameState.getFeverRewardMultiplier();
            dropCoin = Math.floor(dropCoin * amountMult * feverMult);
            console.log(`💰 スキル効果: コイン+${dropCoin} (Fever x${feverMult})`);
        }


        // ドロップ処理実行
        if (dropTicket > 0) {
            // 永遠の熱狂 (Eternal Fever) 報酬倍率
            const feverMult = GameState.getFeverRewardMultiplier();
            const finalTickets = Math.floor(dropTicket * feverMult);
            GameState.gachaTickets += finalTickets;
            drops.push({ type: 'ticket', count: finalTickets, name: 'ガチャチケ' });
        }
        if (dropCoin > 0) {
            GameState.addMoney(dropCoin);
            drops.push({ type: 'money', count: dropCoin, name: `${dropCoin} G` });
        }
        if (dropSkill) {
            // T2以上のスキルをランダムに1つ
            const t2Skills = GAME_DATA.SKILLS.filter(s => s.tier >= 2);
            if (t2Skills.length > 0) {
                const s = t2Skills[Math.floor(Math.random() * t2Skills.length)];
                GameState.addSkill(s.id); // addSkillは未実装なら gainGachaResult 的な処理が必要
                // GameState.skillInventoryに直接追加するか、gainGachaResultを使う
                if (GameState.skillInventory) {
                    GameState.skillInventory[s.id] = (GameState.skillInventory[s.id] || 0) + 1;
                    drops.push({ type: 'skill', count: 1, name: s.name });
                }
            }
        }

        // Drops情報をUIに渡す（必要ならshowCatchSuccessの引数を拡張）
        // if (drops.length > 0) {
        //     // 簡易的にメッセージで表示 (廃止: showCatchSuccessに統合)
        //     // const dropNames = drops.map(d => `${d.name} x${d.count}`).join(', ');
        //     // UIManager.showMessage(`🎁 追加報酬: ${dropNames}`, 3000);
        // }

        // 初心者ミッション判定 + 動的ミッション判定（魚情報付き）
        MissionManager.checkMission('catch_success', {
            baitCount: GameState.getActiveBaitCount(),
            rarity: this.currentFish.rarity,
            frequency: this.currentFish.frequency,
            fishId: this.currentFish.id,
            hasTitle: !!this.currentFish.hasTitle,
            catchCount: catchCount,
            battle: !!this.lastBattle,
            zone: this.lastZone || null,
            reactionMs: this.lastReactionMs
        });

        // 餌の精算（成功: 餌の達人で使った餌が確率で戻る）
        GameState.settleBait(true);
        UIManager.updateBaitInfo();

        // ========================================
        // フィーバー進行判定
        // ========================================
        const feverResult = GameState.progressFever();
        UIManager.updateFeverVisuals();

        if (feverResult.message === 'start') {
            UIManager.showMessage(`🔥 ${feverResult.type === 'sun' ? 'おたから' : 'おさかな'}フィーバー開始！`, 3000);
            // フィーバー開始ミッション判定
            MissionManager.checkMission('fever_start');
        } else if (feverResult.message === 'end') {
            UIManager.showMessage('💨 フィーバー終了...', 3000);
        }

        // UI表示（ユーザーが閉じたらidleに戻る）
        UIManager.showCatchSuccess(this.currentFish, () => {
            this.state = 'idle';
            UIManager.showIdle();
            // イベント判定
            this.triggerRandomEvent();
        }, catchCount, drops); // dropsを渡す

        console.log(`🎉 ${this.currentFish.name}を釣り上げた！ (x${catchCount})`);
    },

    // ========================================
    // 早すぎるクリックで失敗
    // ========================================
    earlyClickFailed() {
        this.state = 'result';
        GameState.registerCatchResult(false);
        MissionManager.checkMission('early_click');

        // 餌の精算（失敗: 使用数の一部が戻る）
        GameState.settleBait(false);
        UIManager.updateBaitInfo();

        // フィーバー中は失敗でもゲージが溜まる
        if (GameState.fever.isActive) {
            const feverResult = GameState.progressFever(true);
            UIManager.updateFeverVisuals();
            if (feverResult.message === 'end') {
                UIManager.showMessage('💨 フィーバー終了...', 3000);
            }
        }

        // ========================================
        // 失敗ペナルティ (Early Click)
        // ========================================
        this.applyFailurePenalty();

        // UI表示（簡易メッセージ）
        UIManager.showMissed('タイミングが早すぎた！');

        console.log('💔 タイミングが早すぎた！');

        // 少し待ってから待機状態に戻る
        setTimeout(() => {
            this.state = 'idle';
            this.currentFish = null;
            UIManager.showIdle();
        }, 1500);
    },

    // ========================================
    // 釣り上げ失敗
    // ========================================
    catchFailed(skipPenalty = false) {
        // すべてのタイマーとアニメーションをクリア
        this.cleanupTimers();

        this.state = 'result';
        GameState.registerCatchResult(false);
        MissionManager.checkMission('catch_failed');

        // 餌の精算（失敗: 使用数の一部が戻る）
        GameState.settleBait(false);
        UIManager.updateBaitInfo();

        // 失敗時は50%でフィーバーゲージ+1（なぐさめ）。フィーバー中は確定で進む
        // ※確定にすると「わざと大物を狙って失敗する」ほどフィーバーが来てしまうため
        const failCharge = GameState.fever.isActive || Math.random() < 0.5;
        const feverResult = failCharge ? GameState.progressFever(true) : { message: 'none' };
        UIManager.updateFeverVisuals();

        if (feverResult.message === 'start') {
            UIManager.showMessage(`🔥 ${feverResult.type === 'sun' ? 'おたから' : 'おさかな'}フィーバー開始！`, 3000);
        }

        // ========================================
        // 失敗ペナルティ (Catch Failed)
        // ========================================
        if (!skipPenalty) {
            this.applyFailurePenalty();
        }

        // UI表示（ユーザーが閉じたらidleに戻る）
        if (this.currentFish) {
            UIManager.showCatchFailed(this.currentFish, () => {
                this.state = 'idle';
                UIManager.showIdle();
            });
            console.log(`💔 ${this.currentFish.name}に逃げられた...`);
        } else {
            UIManager.showMissed('魚に逃げられた...');
            console.log('💔 魚に逃げられた...');
            // showMissedはタイムアウトで戻る
            setTimeout(() => {
                this.state = 'idle';
                UIManager.showIdle();
            }, 1500);
        }
    },

    // ========================================
    // タイマー・アニメーションのクリーンアップ
    // ========================================
    cleanupTimers() {
        clearTimeout(this.castTimer);
        this.castTimer = null;
        clearTimeout(this.waitTimer);
        clearTimeout(this.nibbleTimer);
        clearTimeout(this.hitTimer);
        cancelAnimationFrame(this.gaugeAnimationId);
        this.waitTimer = null;
        this.nibbleTimer = null;
        this.hitTimer = null;
        this.gaugeAnimationId = null;
        this.gaugeAnimationId = null;
        this.isProcessing = false;

        // イベントループは止めない（釣り中もイベントは起きるかもしれないが、
        // 画面切り替え時などに止める必要があるなら別途stopメソッドが必要）
        // 今回はcleanupTimersは「釣りサイクルの一連の流れ」のクリアなので、
        // グローバルなイベントループはここでは止めないでおくが、
        // 念のためプロパティは定義しておく
    },

    // ========================================
    // イベントループ停止（画面遷移時など）
    // ========================================
    stopRandomEventLoop() {
        if (this.eventTimer) {
            clearTimeout(this.eventTimer);
            this.eventTimer = null;
        }
    },

    // ========================================
    // 釣りを中断（ショップ画面に移動など）
    // ========================================
    // ========================================
    // 宝箱の中身決定と処理
    // ========================================
    processTreasureChest(chest) {
        const type = chest.treasureType;
        const lootTable = GAME_DATA.TREASURE_CONFIG.lootTables[type];
        const results = [];

        // 宝箱の種類ごとの傾向（js/TreasureManager.js）。サメ・呪いの外れはここで終わり
        const opened = (typeof TreasureManager !== 'undefined') ? TreasureManager.beforeOpen(chest) : { def: null };
        const def = opened.def;
        const tm = (key) => (typeof TreasureManager !== 'undefined' ? TreasureManager.mult(def, key) : 1);
        if (opened.failed) {
            if (typeof SaveManager !== 'undefined') SaveManager.save(GameState);
            UIManager.showTreasureResult(chest, opened.results, () => {
                this.state = 'idle';
                UIManager.showIdle();
            });
            return opened.results;
        }

        // スキル効果を取得
        let quantityMult = GameState.getTreasureQuantityMultiplier();
        let qualityMult = GameState.getTreasureQualityMultiplier();

        // 太陽フィーバーボーナス
        if (GameState.fever.isActive && GameState.fever.type === 'sun') {
            quantityMult *= 1.5;
            qualityMult *= 2.0; // スキル出現率UP
            console.log('🔥 太陽フィーバー: 報酬量・質 2倍！');
        }

        console.log(`🎁 宝箱開封: ${type}, Quantity x${quantityMult.toFixed(2)}, Quality x${qualityMult.toFixed(2)}`);

        // 永遠の熱狂 (Eternal Fever) 報酬倍率
        const feverMult = GameState.getFeverRewardMultiplier();

        // 竿ランクによる中身の倍率（終盤でも価値があるように）
        const scaleCfg = GAME_DATA.TREASURE_CONFIG.progressScale || {};
        const rodIdx = (typeof RodManager !== 'undefined' ? RodManager.rank() : (GameState.rodRankIndex || 0));
        const moneyScale = scaleCfg.money ? scaleCfg.money[Math.min(rodIdx, scaleCfg.money.length - 1)] : 1;
        const baitScale = scaleCfg.baits ? scaleCfg.baits[Math.min(rodIdx, scaleCfg.baits.length - 1)] : 1;

        // 1. お金 (量と質の両方が乗る)
        const baseMoney = lootTable.money.min + Math.floor(Math.random() * (lootTable.money.max - lootTable.money.min + 1));
        const finalMoney = Math.floor(baseMoney * moneyScale * quantityMult * qualityMult * feverMult * tm('money'));

        GameState.addMoney(finalMoney);
        results.push({ type: 'money', value: finalMoney, name: `${finalMoney.toLocaleString()} G` });

        // 2. 餌（1種類。個数に量ボーナス・質ボーナスが乗る）
        if (lootTable.baits) {
            const baseCount = lootTable.baits.min + Math.floor(Math.random() * (lootTable.baits.max - lootTable.baits.min + 1));
            const finalCount = Math.floor(baseCount * baitScale * quantityMult * (1 + (qualityMult - 1) * 0.5) * tm('bait'));
            if (finalCount > 0) GameState.addBait(finalCount);
            if (finalCount > 0) results.push({ type: 'bait', id: 'bait', count: finalCount, name: GAME_DATA.BAIT_CONFIG.name });
        }

        // 3. スキル (確率)
        if (lootTable.skills && lootTable.skills.length > 0) {
            // 抽選回数 (量ボーナス)
            // quantityMult が 1.5 なら、1回確定 + 50%で2回目
            // ベースは1回抽選
            const baseRolls = 1;
            const effectiveRolls = baseRolls * quantityMult;
            const guaranteedRolls = Math.floor(effectiveRolls);
            const extraChance = effectiveRolls - guaranteedRolls;

            let totalRolls = guaranteedRolls;
            if (Math.random() < extraChance) {
                totalRolls++;
            }

            console.log(`🎁 スキル抽選回数: ${totalRolls}`);

            for (let i = 0; i < totalRolls; i++) {
                // 各ロールごとに独立して抽選
                for (const skillConfig of lootTable.skills) {
                    // 確率 (質ボーナス)
                    const effectiveChance = skillConfig.chance * qualityMult * tm('skill');

                    if (Math.random() < effectiveChance) {
                        // 指定Tierのスキルからランダムに1つ（宝箱の種類で系統・段階が変わる）
                        const availableSkills = (typeof TreasureManager !== 'undefined')
                            ? TreasureManager.skillPool(def, skillConfig.tier)
                            : GAME_DATA.SKILLS.filter(s => s.tier === skillConfig.tier);
                        if (availableSkills.length > 0) {
                            const newSkill = availableSkills[Math.floor(Math.random() * availableSkills.length)];

                            // 既に持っているかチェック
                            GameState.addSkill(newSkill.id);
                            results.push({ type: 'skill', id: newSkill.id, name: newSkill.name });
                        }
                    }
                } // end loop
            } // end loop
        } // end if (lootTable.skills)

        // スロット拡張スキル抽選 (各チェストに応じたTierのものを5%で排出)
        const expansionSkillMap = {
            'WOOD': 'slot_expansion_1',
            'SILVER': 'slot_expansion_2',
            'GOLD': 'slot_expansion_3'
        };

        const expansionSkillId = expansionSkillMap[chest.treasureType];
        if (expansionSkillId) {
            // 5%の確率
            if (Math.random() < 0.05) {
                const skillData = GAME_DATA.SKILLS.find(s => s.id === expansionSkillId);
                if (skillData) {
                    // 既に持っているかチェックはGameState.addSkillで行うが、
                    // スロット拡張は重複所持意味ないので、既に持ってたらスキップするか、
                    // 予備として持たせるか（現状のシステムでは持ってるだけなら無害）
                    console.log(`✨ スロット拡張モジュール当選！: ${skillData.name}`);
                    GameState.addSkill(skillData.id);
                    results.push({ type: 'skill', id: skillData.id, name: `${skillData.name} (Rare!)` });
                }
            }
        }

        // 限定スキル抽選 (宝箱からのみ、低確率1%)
        if (Math.random() < 0.01) {
            const limitedSkillIds = [
                'nibble_fix_1',
                'nibble_fix_2',
                'nibble_fix_3',
                'nibble_fix_4',
                'sun_blessing_1',
                'sun_blessing_2',
                'sun_blessing_3',
                'sun_blessing_4',
                'moon_blessing_1',
                'moon_blessing_2',
                'moon_blessing_3',
                'moon_blessing_4',
                'perfect_master_1',
                'perfect_master_2',
                'perfect_master_3',
                'perfect_master_4'
            ];
            const targetId = limitedSkillIds[Math.floor(Math.random() * limitedSkillIds.length)];
            const skillData = GAME_DATA.SKILLS.find(s => s.id === targetId);

            if (skillData) {
                console.log(`✨ 限定スキル当選！: ${skillData.name}`);
                GameState.addSkill(skillData.id);
                results.push({ type: 'skill', id: skillData.id, name: `${skillData.name} (限定!)` });
            }
        }

        // 伝説の宝箱などはスキル確定
        if (def && def.guaranteedSkill && !results.some(r => r.type === 'skill')) {
            const tiers = (lootTable.skills || []).map(c => c.tier);
            const pool = TreasureManager.skillPool(def, tiers.length ? Math.max(...tiers) : 2);
            if (pool.length) {
                const sk = pool[Math.floor(Math.random() * pool.length)];
                GameState.addSkill(sk.id);
                results.push({ type: 'skill', id: sk.id, name: sk.name });
            }
        }
        // 宝箱ごとの追加の中身（バフ・天気・ボス・手紙…）
        if (typeof TreasureManager !== 'undefined') TreasureManager.extras(def).forEach(r => results.push(r));

        console.log('🎁 宝箱の中身:', results);

        // UI表示
        UIManager.showTreasureResult(chest, results, () => {
            this.state = 'idle';
            UIManager.showIdle();
        });
        return results;
    },

    // ========================================
    // ランダムイベント判定 (釣りが終わるたびに呼ばれる)
    // ========================================
    /*
    startRandomEventLoop() 廃止
    */

    // ========================================
    // イベント発生判定
    // ========================================
    triggerRandomEvent() {
        // 釣り画面以外ではイベントを起こさない
        if (UIManager.currentScreen !== 'fishing') return;

        const rand = Math.random();

        // 基本確率
        const baseBoatChance = 0.05;
        const baseBirdChance = 0.05;

        // スキル補正
        const boatBonus = GameState.getBoatEventBonus();
        const birdBonus = GameState.getBirdEventBonus();

        // 実際の確率
        const boatThreshold = baseBoatChance + boatBonus;
        // 鳥の判定はボートの判定の後に行うため、閾値をずらす
        const birdThreshold = boatThreshold + baseBirdChance + birdBonus;

        console.log(`🎲 イベント抽選: rand=${rand.toFixed(4)} (Boat < ${boatThreshold.toFixed(4)}, Bird < ${birdThreshold.toFixed(4)})`);

        // 確率判定
        if (rand < boatThreshold) {
            // ボートイベント
            console.log('🚢 イベント: 漁船通過');
            UIManager.showBoatEvent();

            // 効果発動
            if (GameState.fever.isActive) {
                // フィーバー中: 継続確定 (6に戻す)
                GameState.fever.value = 6;
                console.log('🔥 漁船効果: フィーバーリセット');
            } else {
                // 通常時: ゲージ+1
                const result = GameState.progressFever(true); // 確定進行
                UIManager.updateFeverVisuals();
                console.log('⚡ 漁船効果: フィーバーチャージ');

                if (result.message === 'start') {
                    UIManager.showMessage(`🔥 ${result.type === 'sun' ? 'おたから' : 'おさかな'}フィーバー開始！`, 3000);
                }
            }

        } else if (rand < birdThreshold) {
            // 鳥イベント
            console.log('🦅 イベント: 海鳥飛来');
            UIManager.showBirdEvent();

            // 効果発動: 次回上位確定
            GameState.setHighTierGuaranteed(true);
            console.log('✨ 海鳥効果: 次回上位確定');
        } else {
            console.log('🍃 イベントなし');
        }
    },

    abort() {
        this.cleanupTimers();
        if (typeof BossManager !== 'undefined' && BossManager.battle) BossManager.endBattle();
        GameState.cancelBait(); // 結果が出る前に中断したら、確定済みの餌は全額戻す
        this.state = 'idle';
        this.currentFish = null;
        this.isGachaMode = false; // ガチャモードも解除
    },

    // ========================================
    // 共通の失敗ペナルティ処理
    // ========================================
    applyFailurePenalty() {
        const penalty = GameState.getPenaltyStatus();

        if (penalty.ultimateRisk) {
            console.log('💀 Ultimate Risk発動: インベントリ全消失');
            GameState.inventory = [];
            UIManager.showMessage('💀 全魚ロスト...', 3000);
            // オートセーブ
            SaveManager.save(GameState);
        }

        if (penalty.highRiskSell) {
            const lossRate = 0.1; // 10%減少と仮定（または固定額）
            const loss = Math.floor(GameState.money * lossRate);
            if (loss > 0) {
                GameState.money -= loss;
                console.log(`💸 High Risk Penalty: -${loss}G`);
                UIManager.showMessage(`💸 ペナルティ: -${loss}G`, 3000);
                // UI更新
                UIManager.updateMoney();
                SaveManager.save(GameState);
            }
        }
    }
};

// グローバルに公開
if (typeof window !== 'undefined') {
    window.FishingGame = FishingGame;
}
