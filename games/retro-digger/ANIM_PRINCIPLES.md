# アニメーション 12 原則の点検表（自走 166 回目・2026-12-11）

主人公・プクモ・ボイラン・岩の 4 者について、12 原則それぞれを「どの関数で実現しているか」で突き合わせた。
関数はすべて `shared/rules.js`（2D・3D 共通）。tests/principles.test.js が、表の関数が実在し 2D か 3D の描画で使われていることを点検する。

| 原則 | 主人公 | プクモ | ボイラン | 岩 |
|---|---|---|---|---|
| 1 つぶれと伸び | responsePose（止まりの縮み）・pumpStroke（送気で縮む） | hopPose・hopFootSquash・wallSqueezeSides | heavyStep・fireAttackPose | rockFallStretch・rockLandPose・rockLoosePose |
| 2 予備動作 | pumpStroke（引き）・responsePose（踏み出し） | hopPose（しゃがみ） | fireAttackPose（溜め） | rockLoosePose（持ち上がってためる）※166 回目で追加 |
| 3 演出（見せ方） | heroIdle（敵が近いと身構える） | lookEase（主人公を見る） | fireFace・angerEase（怒りの表情） | rockLoosePose（揺れが強まる）・落ちる道筋の表示 |
| 4 ストレートアヘッドとポーズトゥポーズ | 対象外（手続き的な動きでコマを描かない） | 対象外 | 対象外 | 対象外 |
| 5 フォロースルーと重なり | responsePose（のめりと揺り戻し） | makeSway・swayStep（アンテナ） | smokeLag・smokeVert（煙） | rockLandPose（揺れ戻し） |
| 6 スローインとスローアウト | blendTo・jogBob | blendTo・ghostEase | angerEase・blendTo | camKick・shake2d（着地の画面） |
| 7 弧 | pumpStroke（ノズルの弧） | hopPose（放物線） | fireGait（足の運び） | 対象外（真下に落ちる） |
| 8 副次動作 | heroIdle（とんとん・持ち直し）・ホースと手 | chaserMouth・flail | flail・smokeLag | landDust・spawnCount（粉・破片） |
| 9 タイミング | jogBob（歩幅と頭の上下） | hopRateStep（速さで跳ねの間隔が変わる） | heavyStep（1 歩 0.45 秒、プクモより遅い） | rockLoosePose（揺れが速くなる）・重力 9.8m/s² |
| 10 誇張 | pumpStroke（1.15 まで行き過ぎ） | popPose（破裂前のふくらみ） | fireAttackPose（吐いた反動） | rockLoosePose・camKick |
| 11 立体感のある絵 | motionTrack（向きの変わり目） | motionTrack・spreadOffsets | motionTrack | rockPose3d（3D でも同じ量） |
| 12 魅力 | deathFace・heroIdle | waitIdle・blinkOpen | waitIdle（あくび）・fireFace | （表情なし）割れ目と崩れ |

空いていた所: 岩の予備動作（一定の揺れのまま落ちていた）→ rockLoosePose で埋めた。弧は岩に、ストレートアヘッドは全員に当てはまらない（対象外）。
