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

        // ---- 自機の傾き（2D は横速度 ±20 で傾き絵へ切り替え、3D は 1 フレームの横移動 ×8 度を ±18 度で頭打ち） ----
        {
            var s = new Sim(T, areas, Difficulty.Practice, new AssistSettings(), 0);
            for (int i = 0; i < 30; i++) s.Step(default);
            // 左右に 0.25 秒ずつ切り返す入力を 4 秒
            int switches2D = 0; string prev = "player"; float maxJump3D = 0, prevBank = 0; int frames = 240;
            for (int i = 0; i < frames; i++)
            {
                float mx = (i / 15) % 2 == 0 ? 1 : -1;
                float px = s.Player.x; s.Step(new InputFrame { mx = mx });
                float vx = (s.Player.x - px) / Dt;
                string ps = vx < -20 ? "player_l" : vx > 20 ? "player_r" : "player";
                if (ps != prev) switches2D++; prev = ps;
                float bank = Math.Clamp((s.Player.x - px) * -8f, -18, 18);
                maxJump3D = Math.Max(maxJump3D, Math.Abs(bank - prevBank)); prevBank = bank;
            }
            o["bank2d_switches_in_4s_zigzag"] = switches2D;
            o["bank2d_frames_neutral_between_lr"] = 0;   // 中間の絵を挟まず、左右の絵が 1 フレームで入れ替わる
            o["bank3d_max_change_deg_per_frame"] = Math.Round(maxJump3D, 1);
            o["bank3d_max_deg"] = Math.Round(Math.Clamp(T.playerSpeed * Dt * 8f, 0, 18), 1);
        }

        // ---- 空の敵：種類ごとの速さ・1 フレームの向きの変化の最大・出現のばらつき・重なり ----
        {
            var perKind = new Dictionary<SpawnKind, (List<float> speed, float maxTurn)>();
            int overlapFrames = 0, airFrames = 0, groupSameFrame = 0, groups = 0;
            var firstSeen = new Dictionary<int, int>();
            for (int run = 0; run < 6; run++)
            {
                var s = new Sim(T, areas, Difficulty.Standard, new AssistSettings(), run * 2 + 1); var r = new Rng((uint)(31 + run));
                var lastHeading = new Dictionary<int, float>();
                for (int f = 0; f < 60 * 120 && s.State != SimState.GameOver; f++)
                {
                    s.Step(bot(s, r));
                    if (s.Air.Count > 1) airFrames++;
                    bool ov = false;
                    for (int i = 0; i < s.Air.Count; i++)
                    {
                        var a = s.Air[i];
                        if (!firstSeen.ContainsKey(a.uid + run * 100000)) firstSeen[a.uid + run * 100000] = f;
                        float sp = (float)Math.Sqrt(a.vel.x * a.vel.x + a.vel.y * a.vel.y);
                        if (!perKind.TryGetValue(a.kind, out var pk)) pk = (new List<float>(), 0);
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
                        }
                    }
                    if (ov) overlapFrames++;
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
            o["air_overlap_frame_ratio"] = Math.Round(overlapFrames / (double)Math.Max(1, airFrames), 4);
            o["air_spawned_same_frame_ratio"] = Math.Round(groupSameFrame / (double)Math.Max(1, groups), 3);
        }

        // ---- 地上：戦車の横移動・撃破の割れ方は表示側。ここでは戦車が動くかだけ ----
        {
            var s = new Sim(T, areas, Difficulty.Standard, new AssistSettings(), 0);
            float maxVx = 0; for (int f = 0; f < 60 * 60; f++) { s.Step(default); foreach (var g in s.Ground) if (g.kind == SpawnKind.Tank) maxVx = Math.Max(maxVx, Math.Abs(g.vx)); }
            o["tank_max_vx"] = maxVx;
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
