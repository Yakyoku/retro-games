using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using SkywardRuins.Core;

/// <summary>
/// 「動き」の採点の根拠をとる（dotnet run -c Release -- motion）。ゲーム本体（Core）を自動で動かし、
/// 自機の反応・慣性・傾き絵の切り替え、空の敵の向きの変化・速さ・ばらつき・重なりを数値にして
/// web/motion-metrics.json に書く。表示側（View2D/View3D）の式は同じ計算をここで再現している。
/// </summary>
static class Motion
{
    const float Dt = 1f / 60f;

    /// <summary>描画の間隔の型ごとに FrameClock を 1200 フレーム回し、遊びの速さと表示時刻のむらを返す。</summary>
    public static (double speed, double jerkAvg, double jerkMax) LowFps(string prof, int maxSteps)
    {
        const float step = 1f / 60; var r = new Rng(1); var clock = new FrameClock(); long steps = 0; double real = 0, prevR = -1, jerk = 0, maxJ = 0; int frames = 0;
        for (int f = 0; f < 1200; f++)
        {
            float dt = prof == "jit20-30" ? (r.Range(0, 1) < 0.5f ? 1f / 20 : 1f / 30) : prof == "hitch0.5s" ? (f % 120 == 60 ? 0.5f : 1f / 60) : 1f / int.Parse(prof);
            float d = Math.Min(dt, FrameClock.MaxFrameDt); real += d;
            steps += clock.Advance(dt, step, maxSteps);
            double rt = (steps - 1 + clock.Alpha(step)) * step;
            if (prevR >= 0 && f > 10) { double j = Math.Abs((rt - prevR) - d) / d; jerk += j; maxJ = Math.Max(maxJ, j); frames++; }
            prevR = rt;
        }
        return (steps * step / real, jerk / frames, maxJ);
    }

    public static void Run(Tuning T, List<AreaData> areas, Func<Sim, Rng, InputFrame> bot)
    {
        var o = new SortedDictionary<string, object>();

        // ---- 自機：入力から動き出しまで・最高速までの時間・止まるまでの時間 ----
        {
            var s = new Sim(T, areas, Difficulty.Practice, new AssistSettings(), 0);
            for (int i = 0; i < 30; i++) s.Step(default);
            float x0 = s.Player.x; int startFrame = -1; var v = new List<float>();
            for (int i = 0; i < 30; i++)
            {
                float px = s.Player.x; s.Step(new InputFrame { mx = 1 }); float vx = (s.Player.x - px) / Dt; v.Add(vx);
                if (startFrame < 0 && s.Player.x != px) startFrame = i + 1;
            }
            int toMax = v.FindIndex(x => x >= T.playerSpeed * 0.99f) + 1;
            var stop = new List<float>(); int stopFrames = 0;
            for (int i = 0; i < 30; i++) { float px = s.Player.x; s.Step(default); float vx = (s.Player.x - px) / Dt; stop.Add(vx); if (Math.Abs(vx) > 1) stopFrames = i + 1; }
            o["player_input_to_move_frames"] = startFrame;
            o["player_frames_to_full_speed"] = toMax;
            o["player_frames_to_stop"] = stopFrames;
            o["player_speed_curve_first6"] = v.Take(6).Select(x => Math.Round(x, 1)).ToArray();
            o["player_speed_units_per_s"] = T.playerSpeed;
        }

        // ---- ひるみ（Looks.Recoil）：重い敵が弾を受けたときののけぞり ----
        {
            int frames = 0, peakF = 0; float peak = 0;
            for (float h = Looks.HurtTime; h > 0; h -= Dt) { float v = Looks.Recoil(h); if (v > peak) { peak = v; peakF = frames; } frames++; }
            o["hurt_push_px"] = Looks.HurtPush; o["hurt_frames"] = frames; o["hurt_peak_frame"] = peakF + 1;
            o["hurt_flash_frames"] = (int)Math.Round(Looks.HurtFlash / Dt); o["hurt_eye"] = "squint";
            {   // 3D の体の向き（Looks.FaceYaw）：自機が近い（距離 80 で周りを回る）とき自機の側を向く割合と、1 フレームの変化の最大
                int near = 0, nearOk = 0; float maxStep = 0;
                for (int uid = 1; uid <= 6; uid++)
                {
                    float last = float.NaN;
                    for (int f = 0; f < 60 * 20; f++)
                    {
                        float t = f * Dt; bool isNear = (f / 300) % 2 == 0;   // 5 秒ごとに近い・遠いを切り替える（1 秒かけて距離が変わる＝自機が離れていく）
                        float ramp = Math.Min(1f, (f % 300) / 60f), from = isNear ? 220 : 80, to = isNear ? 80 : 220;
                        float ang = t * 1.1f + uid, dist = from + (to - from) * ramp;
                        float dx = (float)Math.Cos(ang) * dist, dy = (float)Math.Sin(ang) * dist;
                        float y = Looks.FaceYaw(uid, t, dx, dy);
                        if (!float.IsNaN(last)) maxStep = Math.Max(maxStep, Math.Abs(y - last));
                        last = y;
                        if (isNear && ramp >= 1 && Math.Abs(dx) > 20) { near++; if (Math.Sign(y) == Math.Sign(dx)) nearOk++; }
                    }
                }
                o["face_yaw_max_deg"] = Looks.FaceYawMax;
                o["face_yaw_near_toward_ratio"] = Math.Round(nearOk / (double)Math.Max(1, near), 3);
                o["face_yaw_max_change_deg_per_frame"] = Math.Round(maxStep, 2);
            }
            {   // 硬い地上物のつぶれ（Looks.Squash）：最小の高さ・伸び返りの最大・元に戻るまでのフレーム
                float minH = 1, maxH = 1; int fr = 0;
                for (float hf = Looks.SquashTime; hf > 0; hf -= Dt) { Looks.Squash(hf, out _, out float hh); minH = Math.Min(minH, hh); maxH = Math.Max(maxH, hh); fr++; }
                o["squash_min_height"] = Math.Round(minH, 3); o["squash_overshoot_height"] = Math.Round(maxH, 3); o["squash_frames"] = fr;
            }
            {   // 地上物の時計（Looks.OwnClock）：レーダー 8 基の皿の向き（60°/秒×自分の時計）が、半数以上 20° 以内にそろうフレームの割合（10 分）
                int same = 0, rframes = 60 * 600; float rmin = 9, rmax = 0;
                for (int uid = 1; uid <= 8; uid++) { float r = Looks.OwnClock(uid, 1f) - Looks.OwnClock(uid, 0f); rmin = Math.Min(rmin, r); rmax = Math.Max(rmax, r); }
                var ang = new float[8];
                for (int f = 0; f < rframes; f += 6)
                {
                    float t = f * Dt;
                    for (int k = 0; k < 8; k++) ang[k] = (Looks.OwnClock(k + 1, t) * 60f) % 360f;
                    int best = 0;
                    for (int ia = 0; ia < 8; ia++) { int c = 0; for (int ib = 0; ib < 8; ib++) { float d = Math.Abs(ang[ia] - ang[ib]); d = Math.Min(d, 360 - d); if (d <= 20) c++; } best = Math.Max(best, c); }
                    if (best >= 4) same++;
                }
                o["ground_clock_speed_range"] = new[] { Math.Round(rmin, 2), Math.Round(rmax, 2) };
                o["radar8_half_aligned_ratio"] = Math.Round(same / (double)(rframes / 6), 4);
            }
        }

        // ---- ヒットストップ（Looks.HitStopFrames と GameRunner の止め方を再現）：ボット 6 本で回数と止まっていた割合 ----
        {
            int stops = 0, stopped = 0, frames = 0, hitStop = 0, cool = 0;
            for (int run = 0; run < 6; run++)
            {
                var s = new Sim(T, areas, Difficulty.Standard, new AssistSettings(), run * 2, (uint)(60 + run)); var r = new Rng((uint)(70 + run));
                for (int f = 0; f < 60 * 180 && s.State != SimState.GameOver; f++)
                {
                    frames++;
                    if (hitStop > 0) { hitStop--; stopped++; if (hitStop == 0) cool = Looks.HitStopCooldown; continue; }
                    if (cool > 0) cool--;
                    s.Step(bot(s, r));
                    foreach (var e in s.Events) if (cool == 0) { int h = Looks.HitStopFrames(e.type, e.kind); if (h > hitStop) { if (hitStop == 0) stops++; hitStop = h; } }
                }
            }
            o["hitstop_per_min"] = Math.Round(stops / (frames / 3600.0), 2);
            o["hitstop_time_ratio"] = Math.Round(stopped / (double)frames, 4);
        }

        // ---- 旋回の傾き（AirEnemy.roll）と漂い（Looks.Hover） ----
        {
            float maxRoll = 0, maxRollStep = 0; var lastRoll = new Dictionary<int, float>(); int rolled = 0, turners = 0; var seenT = new HashSet<int>(); var rolledSet = new HashSet<int>();
            for (int run = 0; run < areas.Count; run++)   // 撃たずに見る（撃ち落とすと旋回の前に消えるため）
            {
                var s = new Sim(T, areas, Difficulty.Practice, new AssistSettings(), run, (uint)(500 + run)); lastRoll.Clear();
                for (int f = 0; f < 60 * 60 && s.State != SimState.GameOver; f++)
                {
                    s.Step(default);
                    foreach (var a in s.Air)
                    {
                        if (a.kind != SpawnKind.Arc && a.kind != SpawnKind.Seeker) continue;
                        int key = a.uid + run * 100000; if (seenT.Add(key)) turners++;
                        maxRoll = Math.Max(maxRoll, Math.Abs(a.roll)); if (Math.Abs(a.roll) > 5 && rolledSet.Add(key)) rolled++;
                        if (lastRoll.TryGetValue(a.uid, out var lr)) maxRollStep = Math.Max(maxRollStep, Math.Abs(a.roll - lr));
                        lastRoll[a.uid] = a.roll;
                    }
                }
            }
            o["turn_roll_max_deg"] = Math.Round(maxRoll, 1);
            o["turn_roll_max_change_deg_per_frame"] = Math.Round(maxRollStep, 1);
            o["turn_roll_enemies_rolled_ratio"] = Math.Round(rolled / (double)Math.Max(1, turners), 3);
            float hmin = 9, hmax = -9; for (int f = 0; f < 600; f++) { float h = Looks.Hover(7, f * Dt); hmin = Math.Min(hmin, h); hmax = Math.Max(hmax, h); }
            o["hover_amp_units"] = Looks.HoverAmp; o["hover_hz_range"] = new[] { 0.5, 0.8 };
        }

        // ---- 編隊の追従：Dart が 2 機以上いるフレームで、横の速さの差（最大−最小）の平均。0 なら全機が平行に動いている ----
        {
            double sum = 0; int cnt = 0;
            for (int area = 0; area < areas.Count; area++)
            {
                var s = new Sim(T, areas, Difficulty.Practice, new AssistSettings(), area, 5); var br = new Rng(3);
                for (int f = 0; f < 60 * 90 && s.State != SimState.GameOver; f++)
                {
                    s.Step(bot(s, br)); float mn = 999, mx = -999; int c = 0;
                    foreach (var a in s.Air) if (a.kind == SpawnKind.Dart && a.pos.y < 200) { mn = Math.Min(mn, a.vel.x); mx = Math.Max(mx, a.vel.x); c++; }
                    if (c >= 2) { sum += mx - mn; cnt++; }
                }
            }
            o["dart_formation_vx_spread_avg"] = Math.Round(sum / Math.Max(1, cnt), 2); o["dart_formation_frames"] = cnt;
        }

        // ---- 避けやすさ：ボット 24 本（Standard・各エリア始まり・3 分）の被弾回数（加減速で避けにくくなっていないか） ----
        {
            int deaths = 0; double minutes = 0;
            for (int run = 0; run < 24; run++)
            {
                var s = new Sim(T, areas, Difficulty.Standard, new AssistSettings(), run % areas.Count, (uint)(900 + run)); var r = new Rng((uint)(400 + run));
                int f = 0; for (; f < 60 * 180 && s.State != SimState.GameOver; f++) { s.Step(bot(s, r)); foreach (var e in s.Events) if (e.type == EvType.PlayerHit) deaths++; }
                minutes += f / 3600.0;
            }
            o["bot_hits_per_10min"] = Math.Round(deaths / minutes * 10, 2);
        }

        // ---- 自機の傾き（Looks.BankSpring：ばねで目標へ、1 フレーム最大 BankRate 度。2D は Looks.BankSprite で絵を選ぶ） ----
        {
            var s = new Sim(T, areas, Difficulty.Practice, new AssistSettings(), 0);
            for (int i = 0; i < 30; i++) s.Step(default);
            // 左右に 0.25 秒ずつ切り返す入力を 4 秒
            int switches2D = 0, prevSide = 0, lastSide = 0, neutralRun = 0, minNeutral = int.MaxValue, directLR = 0;
            float maxJump3D = 0, bank = 0, maxBank = 0, bvel = 0; int frames = 240, toFull = -1;
            for (int i = 0; i < frames; i++)
            {
                float mx = (i / 15) % 2 == 0 ? 1 : -1;
                float px = s.Player.x; s.Step(new InputFrame { mx = mx });
                float nb = Looks.BankSpring(bank, ref bvel, s.Player.x - px, T.playerSpeed * Dt);
                maxJump3D = Math.Max(maxJump3D, Math.Abs(nb - bank)); bank = nb; maxBank = Math.Max(maxBank, Math.Abs(bank));
                if (toFull < 0 && Math.Abs(bank) >= Looks.BankMax - 1e-3f) toFull = i + 1;
                int side = Looks.BankSprite(bank);
                if (side != prevSide) switches2D++;
                if (side == 0) neutralRun++;
                else
                {
                    if (lastSide != 0 && side != lastSide) { if (prevSide != 0) directLR++; else minNeutral = Math.Min(minNeutral, neutralRun); }
                    lastSide = side; neutralRun = 0;
                }
                prevSide = side;
            }
            o["bank2d_switches_in_4s_zigzag"] = switches2D;
            o["bank2d_frames_neutral_between_lr"] = minNeutral == int.MaxValue ? 0 : minNeutral;   // 左右の絵が入れ替わるとき間に挟まる正面の絵（最少フレーム数）
            o["bank2d_direct_lr_swaps"] = directLR;                                                 // 正面を挟まず左右が入れ替わった回数（0 が目標）
            o["bank3d_max_change_deg_per_frame"] = Math.Round(maxJump3D, 1);
            o["bank3d_max_deg"] = Math.Round(maxBank, 1);
            o["bank3d_frames_to_full_tilt"] = toFull;
            // 止まった状態から右へ 1 秒動かしたときの行き過ぎ（最大を超えた分）と、落ち着くまでのフレーム数
            { float b = 0, v = 0, over = 0; int settle = 0; for (int i = 0; i < 90; i++) { b = Looks.BankSpring(b, ref v, T.playerSpeed * Dt, T.playerSpeed * Dt); over = Math.Max(over, -b - Looks.BankMax); if (b != -Looks.BankMax) settle = i + 1; }
              o["bank_overshoot_deg"] = Math.Round(over, 2); o["bank_frames_to_settle"] = settle; }
        }

        // ---- 空の敵：種類ごとの速さ・1 フレームの向きの変化の最大・出現のばらつき・重なり ----
        {
            var perKind = new Dictionary<SpawnKind, (List<float> speed, float maxTurn)>();
            int overlapFrames = 0, touchFrames = 0, airFrames = 0, groupSameFrame = 0, groups = 0;
            var firstSeen = new Dictionary<int, int>();
            var radiusOf = new Dictionary<SpawnKind, float>();
            for (int run = 0; run < 6; run++)
            {
                var s = new Sim(T, areas, Difficulty.Standard, new AssistSettings(), run * 2 + 1); var r = new Rng((uint)(31 + run));
                var lastHeading = new Dictionary<int, float>();
                for (int f = 0; f < 60 * 120 && s.State != SimState.GameOver; f++)
                {
                    s.Step(bot(s, r));
                    if (s.Air.Count > 1) airFrames++;
                    bool ov = false, tc = false;
                    for (int i = 0; i < s.Air.Count; i++)
                    {
                        var a = s.Air[i];
                        if (!firstSeen.ContainsKey(a.uid + run * 100000)) firstSeen[a.uid + run * 100000] = f;
                        float sp = (float)Math.Sqrt(a.vel.x * a.vel.x + a.vel.y * a.vel.y);
                        if (!perKind.TryGetValue(a.kind, out var pk)) pk = (new List<float>(), 0);
                        radiusOf[a.kind] = a.radius;
                        if (sp > 0.5f)
                        {
                            pk.speed.Add(sp);
                            float h = (float)Math.Atan2(a.vel.y, a.vel.x);
                            if (lastHeading.TryGetValue(a.uid, out var lh))
                            {
                                float d = Math.Abs(h - lh); if (d > Math.PI) d = (float)(2 * Math.PI) - d;
                                pk.maxTurn = Math.Max(pk.maxTurn, d * 57.2958f);
                            }
                            lastHeading[a.uid] = h;
                        }
                        perKind[a.kind] = pk;
                        for (int j = i + 1; j < s.Air.Count; j++)
                        {
                            var b = s.Air[j]; float dx = a.pos.x - b.pos.x, dy = a.pos.y - b.pos.y;
                            if (dx * dx + dy * dy < (a.radius + b.radius) * (a.radius + b.radius) * 0.5f) ov = true;
                            if (dx * dx + dy * dy < (a.radius + b.radius) * (a.radius + b.radius)) tc = true;
                        }
                    }
                    if (ov) overlapFrames++;
                    if (tc) touchFrames++;
                }
            }
            // 同じ出現イベントの編隊（同じ種類で 1 フレーム内に複数）がそろって出た割合
            var byFrame = firstSeen.GroupBy(kv => kv.Value).Where(g => g.Count() > 1).ToList();
            groups = firstSeen.Count; groupSameFrame = byFrame.Sum(g => g.Count());
            o["air_kinds"] = perKind.ToDictionary(kv => kv.Key.ToString(), kv => (object)new Dictionary<string, object>
            {
                ["speed_min"] = Math.Round(kv.Value.speed.DefaultIfEmpty(0).Min(), 1),
                ["speed_max"] = Math.Round(kv.Value.speed.DefaultIfEmpty(0).Max(), 1),
                ["max_turn_deg_per_frame"] = Math.Round(kv.Value.maxTurn, 1),
            });
            {   // コックピット視点のカメラ（Looks.Follow）：自動プレイの自機の x を 60fps で追い、急な速さの変化（ガクつき）が自機より小さいか
                var s2 = new Sim(T, areas, Difficulty.Standard, new AssistSettings(), 5); var r2 = new Rng(77u);
                float cam = float.NaN, pPrev = float.NaN, cPrev = float.NaN, pv = 0, cv = 0; double lagSum = 0; float lagMax = 0, pJerk = 0, cJerk = 0; int cn = 0;
                for (int f = 0; f < 60 * 120 && s2.State != SimState.GameOver; f++)
                {
                    s2.Step(bot(s2, r2));
                    if (s2.State != SimState.Playing) { cam = float.NaN; pPrev = cPrev = float.NaN; continue; }
                    float px = s2.Player.x; cam = Looks.Follow(cam, px, Dt);
                    if (!float.IsNaN(pPrev))
                    {
                        float nv = px - pPrev, ncv = cam - cPrev;
                        if (cn > 0) { pJerk = Math.Max(pJerk, Math.Abs(nv - pv)); cJerk = Math.Max(cJerk, Math.Abs(ncv - cv)); }
                        pv = nv; cv = ncv; cn++;
                        float lag = Math.Abs(px - cam); lagSum += lag; lagMax = Math.Max(lagMax, lag);
                    }
                    pPrev = px; cPrev = cam;
                }
                o["cockpit_cam_follow_rate"] = Looks.CamFollowRate;
                o["cockpit_cam_max_speed_change_px_per_frame"] = Math.Round(cJerk, 3);
                o["cockpit_player_max_speed_change_px_per_frame"] = Math.Round(pJerk, 3);
                o["cockpit_cam_lag_px_avg"] = Math.Round(lagSum / Math.Max(1, cn), 2);
                o["cockpit_cam_lag_px_max"] = Math.Round(lagMax, 2);
            }
            // 大きさと速さの表：当たりの直径を機体の大きさとみなし、速さの中央値 ÷ 直径 ＝ 1 秒に自分の何倍進むか。
            // 自機は機体の長さ 18・速さ T.playerSpeed、戦車は直径 12・最高 12/秒（Sim.DriveTank）。
            var sizeSpeed = new Dictionary<string, object>();
            sizeSpeed["Player"] = new Dictionary<string, object> { ["size"] = 18, ["speed_median"] = T.playerSpeed, ["lengths_per_s"] = Math.Round(T.playerSpeed / 18.0, 2) };
            var med = new List<(float r, float v)>();
            foreach (var kv in perKind)
            {
                var sp = kv.Value.speed.OrderBy(x => x).ToList(); if (sp.Count == 0) continue;
                float m = sp[sp.Count / 2], r = radiusOf[kv.Key]; med.Add((r, m));
                sizeSpeed[kv.Key.ToString()] = new Dictionary<string, object> { ["size"] = 2 * r, ["speed_median"] = Math.Round(m, 1), ["lengths_per_s"] = Math.Round(m / (2 * r), 2) };
            }
            sizeSpeed["Tank"] = new Dictionary<string, object> { ["size"] = 12, ["speed_median"] = 12, ["lengths_per_s"] = 1.0 };
            o["size_speed"] = sizeSpeed;
            // 大きい種類ほど遅いか：大きさの違う 2 種類の組のうち、大きい方が遅い組の割合（1 なら完全に一貫）
            int pairs = 0, ok = 0;
            for (int i = 0; i < med.Count; i++) for (int j = 0; j < med.Count; j++) if (med[i].r > med[j].r) { pairs++; if (med[i].v < med[j].v) ok++; }
            o["size_slower_pair_ratio"] = Math.Round(ok / (double)Math.Max(1, pairs), 3);
            o["player_faster_than_all_air"] = med.All(x => x.v < T.playerSpeed);
            o["air_overlap_frame_ratio"] = Math.Round(overlapFrames / (double)Math.Max(1, airFrames), 4);
            // 触れている（中心の距離が半径の和より近い）フレームの割合：重なり（0.71 倍）より緩い見方
            o["air_touch_frame_ratio"] = Math.Round(touchFrames / (double)Math.Max(1, airFrames), 4);
            o["air_spawned_same_frame_ratio"] = Math.Round(groupSameFrame / (double)Math.Max(1, groups), 3);
        }

        // ---- 地上：戦車の横移動（全エリアから 1 本ずつ、画面に見えている間の道のり・速さ・車体の向きの変化・向きの反転・止まっている割合） ----
        {
            int tanks = 0, moved = 0, flips = 0, visFrames = 0, stillFrames = 0, jitter = 0, starts = 0, softStarts = 0; float maxVx = 0, maxRange = 0, maxHdStep = 0;
            static int Dir(GroundObj g) => g.vx > 0 ? 0 : g.vx < 0 ? 2 : g.vy > 0 ? 1 : g.vy < 0 ? 3 : -1;
            for (int area = 0; area < areas.Count; area++)
            {
                var s = new Sim(T, areas, Difficulty.Practice, new AssistSettings(), area, (uint)(77 + area)); var r = new Rng((uint)(5 + area));
                var minX = new Dictionary<int, float>(); var maxX = new Dictionary<int, float>(); var lastX = new Dictionary<int, float>(); var lastY = new Dictionary<int, float>(); var lastHd = new Dictionary<int, float>(); var lastSign = new Dictionary<int, int>(); var lastFlipF = new Dictionary<int, int>(); var prevSpd = new Dictionary<int, float>(); var tpath = new Dictionary<int, float>();
                for (int f = 0; f < 60 * 90 && s.State != SimState.GameOver; f++)
                {
                    s.Step(bot(s, r));
                    foreach (var g in s.Ground)
                    {
                        if (g.kind != SpawnKind.Tank || g.state != GroundState.Visible) continue;
                        visFrames++;
                        if (!minX.ContainsKey(g.uid)) { minX[g.uid] = maxX[g.uid] = lastX[g.uid] = g.x; lastY[g.uid] = g.worldY; lastHd[g.uid] = g.hd; lastSign[g.uid] = Dir(g); lastFlipF[g.uid] = -999; continue; }
                        float dx = g.x - lastX[g.uid], dyw = g.worldY - lastY[g.uid]; lastX[g.uid] = g.x; lastY[g.uid] = g.worldY;
                        float dh = Math.Abs(g.hd - lastHd[g.uid]); if (dh > 180) dh = 360 - dh; maxHdStep = Math.Max(maxHdStep, dh); lastHd[g.uid] = g.hd;
                        float spd = (float)Math.Sqrt(dx * dx + dyw * dyw) / Dt; maxVx = Math.Max(maxVx, spd);
                        if (spd > 0.01f && prevSpd.TryGetValue(g.uid, out var ps) && ps < 0.01f) { starts++; if (spd < 12 * 0.5f) softStarts++; }
                        prevSpd[g.uid] = spd; float pathLen = (float)Math.Sqrt(dx * dx + dyw * dyw); tpath[g.uid] = (tpath.TryGetValue(g.uid, out var pl) ? pl : 0) + pathLen;
                        if (spd < 0.01f) stillFrames++;
                        minX[g.uid] = Math.Min(minX[g.uid], g.x); maxX[g.uid] = Math.Max(maxX[g.uid], g.x);
                        int sg = Dir(g); if (sg >= 0 && sg != lastSign[g.uid]) { flips++; if (f - lastFlipF[g.uid] < 30) jitter++; lastFlipF[g.uid] = f; lastSign[g.uid] = sg; }
                    }
                }
                foreach (var kv in tpath) { tanks++; maxRange = Math.Max(maxRange, kv.Value); if (kv.Value > 4) moved++; }
            }
            var trace = Environment.GetEnvironmentVariable("MOTION_TRACE");   // 確認用：エリア 1 の道と戦車の軌跡を書き出す
            if (!string.IsNullOrEmpty(trace))
            {
                var tb = new StringBuilder(); var ta = areas[1]; var ts = new Sim(T, areas, Difficulty.Practice, new AssistSettings(), 1, 78); var tr = new Rng(6);
                for (int f = 0; f < 60 * 90 && ts.State != SimState.GameOver; f++) { ts.Step(bot(ts, tr)); foreach (var g in ts.Ground) if (g.kind == SpawnKind.Tank && g.state == GroundState.Visible) tb.Append($"T {g.uid} {g.x:0.0} {g.worldY:0.0} {g.hd:0}\n"); }
                for (int y = 0; y < 3240 / 8; y++) for (int x = 0; x < (int)(T.fieldW / 8); x++) { var tl = ta.TileAtWorld(x * 8 + 4, y * 8 + 4); if (tl == Tile.Road || tl == Tile.Bridge || tl == Tile.Base) tb.Append($"R {x} {y}\n"); }
                File.WriteAllText(trace, tb.ToString());
            }
            o["tank_count_seen"] = tanks;
            o["tank_moved_over_4_ratio"] = Math.Round(moved / (double)Math.Max(1, tanks), 3);
            o["tank_max_vx"] = Math.Round(maxVx, 1);
            o["tank_max_path"] = Math.Round(maxRange, 1);
            o["tank_heading_max_change_deg_per_frame"] = Math.Round(maxHdStep, 1);
            o["tank_starts"] = starts; o["tank_soft_start_ratio"] = Math.Round(softStarts / (double)Math.Max(1, starts), 3);   // 止まった後、1 フレーム目が最高速の半分未満（加速して出る）
            o["tank_still_frame_ratio"] = Math.Round(stillFrames / (double)Math.Max(1, visFrames), 3);
            o["tank_direction_flips"] = flips;
            o["tank_flips_within_half_second"] = jitter;   // 0.5 秒以内に向きを変え直した回数（行き場が無く震えている）
        }

        // ---- まばたき（Looks.EyeFrame）：40 機を 10 分ぶん 60Hz で見て、間隔・長さ・同時に閉じる割合 ----
        {
            var gaps = new List<float>(); var lens = new List<float>(); int closedFrames = 0, pairFrames = 0, frames = 60 * 600;
            const int N = 40; var lastStart = new float[N]; var inBlink = new bool[N]; var startAt = new float[N];
            for (int k = 0; k < N; k++) lastStart[k] = -1;
            int sameKindTogether = 0, blinkStarts = 0;
            for (int f = 0; f < frames; f++)
            {
                float t = f * Dt; int closed = 0;
                for (int k = 0; k < N; k++)
                {
                    bool b = Looks.EyeFrame(1000 + k * 7, t) != 0;
                    if (b && !inBlink[k]) { if (lastStart[k] >= 0) gaps.Add(t - lastStart[k]); lastStart[k] = t; startAt[k] = t; blinkStarts++; }
                    if (!b && inBlink[k]) lens.Add(t - startAt[k]);
                    inBlink[k] = b; if (b) closed++;
                }
                closedFrames += closed; if (closed >= 2) pairFrames++;
                // 同じ種類の 6 機（uid が並ぶ編隊）が同じフレームで閉じ始めた回数
                for (int k = 0; k < 6; k++) if (Looks.EyeFrame(2000 + k, t) != 0 && Looks.EyeFrame(2000 + k, t - Dt) == 0)
                    for (int m = k + 1; m < 6; m++) if (Looks.EyeFrame(2000 + m, t) != 0 && Looks.EyeFrame(2000 + m, t - Dt) == 0) sameKindTogether++;
            }
            gaps.Sort(); lens.Sort();
            o["blink_gap_s_min"] = Math.Round(gaps[0], 2);
            o["blink_gap_s_median"] = Math.Round(gaps[gaps.Count / 2], 2);
            o["blink_gap_s_max"] = Math.Round(gaps[^1], 2);
            o["blink_len_s_min"] = Math.Round(lens[0], 3);
            o["blink_len_s_max"] = Math.Round(lens[^1], 3);
            o["blink_closed_ratio"] = Math.Round((double)closedFrames / (frames * N), 4);
            o["blink_formation6_same_frame_starts_10min"] = sameKindTogether;
        }

        // ---- 低い fps：描画 1 フレームごとに論理を何回進めるか（FrameClock）。遊びの速さと、補間後の表示時刻の進み方のむら ----
        {
            var fps = new Dictionary<string, object>();
            foreach (var prof in new[] { "60", "45", "30", "20", "15", "12", "10", "jit20-30", "hitch0.5s" })
            {
                var (speed, jerkAvg, jerkMax) = LowFps(prof, T.maxStepsPerFrame);
                fps[prof] = new Dictionary<string, object> { ["speed"] = Math.Round(speed, 3), ["jerk_avg"] = Math.Round(jerkAvg, 3), ["jerk_max"] = Math.Round(jerkMax, 3) };
            }
            o["lowfps_frameclock"] = fps;
            o["lowfps_note"] = "speed＝論理の時間÷実時間（1 フレーム 0.1 秒で切った後）。jerk＝補間後の表示時刻の進みと実時間のずれの割合。旧方式（上限 5 回・溢れたら端数を捨てる）は 10fps で speed 0.833・jerk 0.167";
        }

        var sb = new StringBuilder("{\n");
        int n = 0;
        foreach (var kv in o) sb.Append($"  \"{kv.Key}\": {Json(kv.Value)}{(++n < o.Count ? "," : "")}\n");
        sb.Append("}\n");
        var path = Path.Combine(AppContext.BaseDirectory, "../../../../web/motion-metrics.json");
        File.WriteAllText(Path.GetFullPath(path), sb.ToString());
        Console.WriteLine(sb.ToString());
    }

    static string Json(object v) => v switch
    {
        string s => "\"" + s + "\"",
        float f => f.ToString(System.Globalization.CultureInfo.InvariantCulture),
        double d => d.ToString(System.Globalization.CultureInfo.InvariantCulture),
        int i => i.ToString(),
        float[] a => "[" + string.Join(", ", a.Select(x => Json(x))) + "]",
        double[] a => "[" + string.Join(", ", a.Select(x => Json(x))) + "]",
        Dictionary<string, object> d => "{" + string.Join(", ", d.Select(kv => $"\"{kv.Key}\": {Json(kv.Value)}")) + "}",
        _ => "\"" + v + "\"",
    };
}
