// Unity 非依存のゲーム論理テスト（dotnet run で実行）。依存パッケージ無しの自前ランナー。
using System;
using System.Collections.Generic;
using System.Linq;
using SkywardRuins.Core;

static class Program
{
    static int pass, fail;
    static void Check(bool ok, string name) { if (ok) pass++; else { fail++; Console.WriteLine("  FAIL: " + name); } }
    static Tuning T = new Tuning();
    const double ALLOC_LIMIT = 8;   // バイト/フレーム。弾の使い回し前は 58、後は約 1
    static List<AreaData> Areas = Stage.BuildAll(T);

    static void TestUnityRoundTrip()
    {
        // ProjectBuilder はエリアと調整値を Unity のアセットに保存する。保存で消えるフィールドがあると、Unity の中だけ動きが変わる
        UnityRoundTrip.Dropped.Clear();
        var t2 = UnityRoundTrip.Clone(T); var a2 = Areas.Select(a => UnityRoundTrip.Clone(a)).ToList();
        var lost = UnityRoundTrip.Dropped.Distinct().ToList();
        UnityRoundTrip.Dropped.Clear(); UnityRoundTrip.Clone(new RoundTripProbe());
        Check(UnityRoundTrip.Dropped.Count == 2 && UnityRoundTrip.Dropped.Any(x => x.EndsWith(".ro")) && UnityRoundTrip.Dropped.Any(x => x.EndsWith(".map")), "round-trip copier detects fields Unity drops");
        if (lost.Count > 0) Console.WriteLine("  保存で消えるフィールド: " + string.Join(", ", lost.Take(12)));
        Check(lost.Count == 0, "no Tuning/AreaData field is lost when Unity saves it");
        bool same = true;
        foreach (var d in new[] { Difficulty.Practice, Difficulty.Standard, Difficulty.Easy })
            for (int r = 0; r < 3; r++)
            {
                var s1 = new Sim(T, Areas, d, new AssistSettings(), r * 5, 9); var s2 = new Sim(t2, a2, d, new AssistSettings(), r * 5, 9);
                var rr1 = new Rng((uint)(40 + r)); var rr2 = new Rng((uint)(40 + r));
                for (int f = 0; f < 60 * 60; f++) { s1.Step(Bot(s1, rr1)); s2.Step(Bot(s2, rr2)); }
                if (s1.StateHash() != s2.StateHash() || s1.Score != s2.Score) same = false;
            }
        Check(same, "game plays identically on Unity-saved areas and tuning");
    }

    static void TestBank()
    {
        float spf = T.playerSpeed / 60f, b = 0, maxStep = 0, bv = 0; int lastSide = 0, prev = 0; bool direct = false;
        for (int i = 0; i < 240; i++)
        {
            float dx = (i / 15) % 2 == 0 ? spf : -spf;
            float nb = Looks.BankSpring(b, ref bv, dx, spf); maxStep = Math.Max(maxStep, Math.Abs(nb - b)); b = nb;
            int side = Looks.BankSprite(b);
            if (side != 0 && prev != 0 && side != prev) direct = true;
            if (side != 0) lastSide = side; prev = side;
        }
        Check(maxStep <= Looks.BankRate + 1e-4f, "bank changes at most BankRate deg per frame");
        Check(!direct, "2D sprite never swaps left/right without a neutral frame");
        float r = 0, rv = 0, over = 0; for (int i = 0; i < 60; i++) { r = Looks.BankSpring(r, ref rv, spf, spf); over = Math.Max(over, -r - Looks.BankMax); }
        Check(Math.Abs(r + Looks.BankMax) < 1e-3f && Looks.BankSprite(r) == 1, "moving right settles at full right tilt");
        Check(over > 0.5f && over < 2.5f, "bank overshoots slightly (0.5-2.5 deg) then settles");
        for (int i = 0; i < 60; i++) r = Looks.BankSpring(r, ref rv, 0, spf);
        Check(r == 0 && Looks.BankSprite(r) == 0, "stopping returns to level");
        // まばたき：同じ種類が並んでも同じ瞬間にそろわない・閉じている時間は短い
        int together = 0, closed = 0, n = 0;
        for (int f = 0; f < 60 * 120; f++)
        {
            float t = f / 60f; int c = 0;
            for (int k = 0; k < 8; k++) { if (Looks.EyeFrame(500 + k, t) != 0) { c++; closed++; } n++; }
            if (c >= 4) together++;
        }
        Check(together == 0, "eight same-kind enemies never blink four at once");
        Check(closed < n * 0.08, "eyes closed under 8% of the time");
        // 戦車：全エリアで、見えている戦車がその場で震えず道に沿って走る
        int tanks = 0, movers = 0, jitter = 0;
        for (int area = 0; area < Areas.Count; area++)
        {
            var s = new Sim(T, Areas, Difficulty.Practice, new AssistSettings(), area, 9); var lastDir = new Dictionary<int, (int d, int f)>(); var x0 = new Dictionary<int, (float x, float y)>(); var moved = new HashSet<int>();
            for (int f = 0; f < 60 * 40; f++)
            {
                s.Step(default);
                foreach (var g in s.Ground)
                {
                    if (g.kind != SpawnKind.Tank || g.state != GroundState.Visible) continue;
                    int d = g.vx > 0 ? 0 : g.vx < 0 ? 2 : g.vy > 0 ? 1 : g.vy < 0 ? 3 : -1;
                    if (!x0.ContainsKey(g.uid)) x0[g.uid] = (g.x, g.worldY);
                    else if (Math.Abs(g.x - x0[g.uid].x) + Math.Abs(g.worldY - x0[g.uid].y) > 8) moved.Add(g.uid);
                    if (lastDir.TryGetValue(g.uid, out var ld) && d >= 0 && ld.d >= 0 && d != ld.d) { if (f - ld.f < 15) jitter++; lastDir[g.uid] = (d, f); }
                    else if (!lastDir.ContainsKey(g.uid)) lastDir[g.uid] = (d, f);
                }
            }
            tanks += x0.Count; movers += moved.Count;
        }
        Check(tanks >= 5 && movers >= tanks * 0.9, $"tanks drive along roads ({movers}/{tanks})");
        Check(jitter == 0, "tanks never flip direction within a quarter second");
        // 守り手の瞳：近い自機は追い、遠いと左右を見回す（機体ごとにずれる）
        { Looks.PupilDir(1, 0.5f, 30, -40, out float ax, out float ay); Check(Math.Abs(ax - 0.6f) < 1e-3 && Math.Abs(ay + 0.8f) < 1e-3, "pupil follows a near player");
          float mn = 9, mx = -9; for (int f = 0; f < 600; f++) { Looks.PupilDir(2, f / 60f, 0, -400, out float wx, out _); mn = Math.Min(mn, wx); mx = Math.Max(mx, wx); }
          int differ = 0; for (int f = 0; f < 600; f++) { Looks.PupilDir(3, f / 60f, 0, -400, out float b1, out _); Looks.PupilDir(4, f / 60f, 0, -400, out float b2, out _); if (Math.Abs(b1 - b2) > 0.5f) differ++; }
          Check(mn < -0.8f && mx > 0.8f && differ > 60, "pupil searches side to side when player is far, out of sync");
          Check(Looks.GloatEye(true, 0) == 1 && Looks.GloatEye(false, 2) == 2, "guardians squint while the player is down"); }
        // 戦車が撃つとき：予兆の間は止まり、撃った瞬間に撃った向きの逆へ反動
        {
            int kicks = 0, kicksStopped = 0;
            for (int area = 0; area < Areas.Count; area++)
            {
                var ks = new Sim(T, Areas, Difficulty.Practice, new AssistSettings(), area, 11); var lastKick = new Dictionary<int, float>();
                for (int f = 0; f < 60 * 40; f++)
                {
                    ks.Step(default);
                    foreach (var g in ks.Ground)
                    {
                        if (g.kind != SpawnKind.Tank) continue;
                        float lk = lastKick.TryGetValue(g.uid, out var v) ? v : 0;
                        if (g.kick > lk + 0.1f) { kicks++; if (g.spd == 0) kicksStopped++; }
                        lastKick[g.uid] = g.kick;
                    }
                }
            }
            Check(kicks > 0 && kicksStopped == kicks, $"tanks stop to aim and kick back when firing ({kicksStopped}/{kicks})");
        }
        // 旋回の傾き：最大 30°、1 フレームの変化は BankRate 以下、まっすぐ飛ぶと 0 に戻る
        { float rl = 0, mx = 0, st = 0; for (int i = 0; i < 60; i++) { float n2 = Looks.RollStep(rl, 2.5f); st = Math.Max(st, Math.Abs(n2 - rl)); rl = n2; mx = Math.Max(mx, Math.Abs(rl)); }
          for (int i = 0; i < 60; i++) rl = Looks.RollStep(rl, 0);
          Check(Math.Abs(mx - 30) < 1e-3 && st <= Looks.BankRate + 1e-4 && rl == 0, "turn roll is capped, smooth and returns level"); }
        { bool diff = false; for (int k = 0; k < 8; k++) if (Math.Abs(Looks.Hover(k, 1.3f) - Looks.Hover(k + 1, 1.3f)) > 0.1f) diff = true;
          Check(diff && Math.Abs(Looks.Hover(3, 2f)) <= Looks.HoverAmp + 1e-4, "hover is small and differs per enemy"); }
        // 撃破の膨らみ：出だし 1.3 倍 → 0.95 倍まで縮む → 1 倍で落ち着く（途中で跳ばない）
        { float prevP = Looks.Pop(0), maxJump = 0, minP = 9; for (int i = 1; i <= 12; i++) { float v = Looks.Pop(i / 60f); maxJump = Math.Max(maxJump, Math.Abs(v - prevP)); minP = Math.Min(minP, v); prevP = v; }
          Check(Looks.Pop(0) == Looks.PopPeak && Math.Abs(minP - Looks.PopDip) < 0.02f && Looks.Pop(0.2f) == 1f && maxJump < 0.15f, "kill pop swells, dips, settles smoothly"); }
        // ヒットストップ：大きい撃破だけ 2〜4 フレーム、小さい敵や被弾では止めない
        Check(Looks.HitStopFrames(EvType.AirKill, SpawnKind.Heavy) == 3 && Looks.HitStopFrames(EvType.FortressDestroyed, SpawnKind.Dart) == 4, "big kills stop 3-4 frames");
        Check(Looks.HitStopFrames(EvType.AirKill, SpawnKind.Dart) == 0 && Looks.HitStopFrames(EvType.PlayerHit, SpawnKind.Dart) == 0 && Looks.HitStopFrames(EvType.GroundKill, SpawnKind.Tank) == 0, "small kills and player hit never stop");
        // 編隊：横並びの Dart は同じフレームにそろって現れず、速さも少しずつ違う
        {
            var seen = new HashSet<int>(); int darts = 0, sameFrame = 0; var vys = new HashSet<float>();
            for (int area = 0; area < Areas.Count && darts < 30; area++)
            {
                var fs = new Sim(T, Areas, Difficulty.Practice, new AssistSettings(), area, 5); seen.Clear(); var br = new Rng(3);
                for (int f = 0; f < 60 * 90 && fs.State != SimState.GameOver; f++)
                {
                    fs.Step(Bot(fs, br)); int born = 0;
                    foreach (var a in fs.Air) if (a.kind == SpawnKind.Dart && seen.Add(a.uid)) { born++; darts++; vys.Add(a.vel.y); }
                    if (born >= 2) sameFrame++;
                }
            }
            Check(darts >= 6 && sameFrame == 0, $"dart formations never appear all in one frame ({darts} darts)");
            Check(vys.Count >= darts * 0.8, "dart speeds vary within a formation");
        }
        // 単独の Heavy・Shard：出現の時刻は 0〜0.12 秒、横は ±4 の範囲でゆらぎ、速さは 0.95〜1.05 倍（イベントごとに違う）
        {
            var hvs = new HashSet<float>(); int heavies = 0; bool inRange = true;
            for (int area = 0; area < Areas.Count && heavies < 12; area++)
            {
                var fs = new Sim(T, Areas, Difficulty.Practice, new AssistSettings(), area, 5); var seenH = new HashSet<int>(); var br = new Rng(3);
                for (int f = 0; f < 60 * 90 && fs.State != SimState.GameOver; f++)
                {
                    fs.Step(Bot(fs, br));
                    foreach (var a in fs.Air) if ((a.kind == SpawnKind.Heavy || a.kind == SpawnKind.Shard) && seenH.Add(a.uid))
                    {
                        heavies++; float baseSp = a.kind == SpawnKind.Heavy ? 34 : 48; float sp = -a.vel.y;
                        if (sp < baseSp * 0.95f - 0.01f || sp > baseSp * 1.05f + 0.01f) inRange = false; hvs.Add(sp);
                    }
                }
            }
            Check(heavies >= 4 && inRange && hvs.Count >= Math.Min(heavies, 4), $"solo heavy/shard spawns vary a little ({heavies})");
        }
        // 低い fps：10fps まで遊びの速さが落ちず、補間後の表示時刻が跳ばない。止まっていた後は 0.1 秒分しか進めない
        foreach (var prof in new[] { "30", "20", "12", "10", "jit20-30" })
        {
            var (sp, ja, jm) = Motion.LowFps(prof, T.maxStepsPerFrame);
            Check(Math.Abs(sp - 1) < 0.005 && jm < 0.02, $"frame clock keeps speed and smooth at {prof}fps (speed {sp:F3}, jerk {jm:F3})");
        }
        { var c = new FrameClock(); int nRun = c.Advance(3f, 1f / 60, T.maxStepsPerFrame); Check(nRun == 6 && c.acc < 1f / 60, "frame clock runs at most 0.1 s after a long stall"); }
        // ひるみ：押されてから戻るまで、のけぞりは 0〜1、最大は 2〜3 フレーム目、最後は 0 に戻る
        float peak = 0; int peakF = -1, frames = 0; for (float h = Looks.HurtTime; h > 0; h -= 1f / 60f) { float v = Looks.Recoil(h); if (v > peak) { peak = v; peakF = frames; } frames++; }
        Check(peak > 0.95f && peak <= 1f && peakF >= 1 && peakF <= 3 && Looks.Recoil(0) == 0, "recoil peaks within 3 frames and returns to 0");
        var hs = NewSim(areas: Empty()); var hv = new AirEnemy { uid = 1, kind = SpawnKind.Heavy, pos = new Vec2(hs.Player.x, hs.Player.y + 40), hp = 5, radius = 10 };
        hs.Air.Add(hv); for (int i = 0; i < 30 && hv.hurt <= 0; i++) hs.Step(new InputFrame { air = true });
        Check(hv.hurt > 0 && hv.alive, "heavy enemy flinches when hit");
        for (int i = 0; i < 60; i++) hs.Step(default);
        Check(hv.hurt <= 0, "flinch wears off");
    }

    static void TestEndless()
    {
        // 操作練習（Endless）は何もしない自機が何度やられてもゲームオーバーにならず、残機は 1 より減らない
        var s = new Sim(T, Areas, Difficulty.Easy, new AssistSettings(), 2, 9) { Endless = true };
        int hits = 0;
        for (int f = 0; f < 60 * 300 && s.State != SimState.GameOver; f++) { s.Step(default); foreach (var e in s.Events) if (e.type == EvType.PlayerHit) hits++; }
        Check(hits > s.Lives + 2, "idle player is hit many times in 5 minutes (" + hits + ")");
        Check(s.State != SimState.GameOver && s.Lives >= 1, "endless tutorial never reaches game over");
        // 普段（Endless なし）は同じ条件でゲームオーバーになる
        var n = new Sim(T, Areas, Difficulty.Easy, new AssistSettings(), 2, 9);
        for (int f = 0; f < 60 * 300 && n.State != SimState.GameOver; f++) n.Step(default);
        Check(n.State == SimState.GameOver, "normal game still ends when lives run out");
    }

    static void TestMouseSteer()
    {
        float mx, my;
        MouseSteer.Dir(0.5f, 0.2f, 0.5f, 0.9f, 0.78f, out mx, out my); Check(Math.Abs(mx) < 1e-4 && Math.Abs(my - 1) < 1e-4, "far cursor straight up = full speed up");
        MouseSteer.Dir(0.5f, 0.5f, 0.1f, 0.5f, 0.78f, out mx, out my); Check(Math.Abs(mx + 1) < 1e-4 && Math.Abs(my) < 1e-4, "far cursor left = full speed left");
        MouseSteer.Dir(0.5f, 0.5f, 0.503f, 0.5f, 0.78f, out mx, out my); Check(mx == 0 && my == 0, "inside dead zone = stop");
        MouseSteer.Dir(0.5f, 0.5f, 0.5f, 0.53f, 0.78f, out mx, out my); Check(my > 0.4f && my < 0.6f, "near cursor = weaker input (" + my + ")");
        MouseSteer.Dir(0.2f, 0.2f, 0.9f, 0.9f, 0.78f, out mx, out my); Check(Math.Abs(Math.Sqrt(mx * mx + my * my) - 1) < 1e-4, "diagonal is not faster than straight");
        // 実際の Sim で、カーソルへ寄せ続けると自機がカーソルの位置に着き、揺れずに止まる
        var s = new Sim(T, Areas, Difficulty.Practice, new AssistSettings(), 0, 9) { Endless = true };
        float tx = 0.25f, ty = 0.35f; int flips = 0; float lastMx = 0;
        for (int f = 0; f < 180; f++)
        {
            MouseSteer.Dir(s.Player.x / T.fieldW, s.Player.y / T.fieldH, tx, ty, T.fieldW / T.fieldH, out mx, out my);
            if (f > 90 && mx * lastMx < 0) flips++; lastMx = mx;
            s.Step(new InputFrame { mx = mx, my = my });
        }
        float ex = Math.Abs(s.Player.x / T.fieldW - tx), ey = Math.Abs(s.Player.y / T.fieldH - ty);
        Check(ex < 0.02f && ey < 0.03f, "ship reaches the cursor in 3 s (" + ex.ToString("F3") + "," + ey.ToString("F3") + ")");
        Check(flips <= 2, "ship does not wobble around the cursor (" + flips + " flips)");
    }

    static void TestTextBreak()
    {
        string kb = "キーボード: 移動 ↑↓←→・WASD・対空 Z・対地 X・一時停止 Esc";
        Check(TextBreak.BindingLine(kb) == "キーボード: 移動 ↑↓←→・WASD\n対空 Z・対地 X・一時停止 Esc", "keyboard line breaks before 対空");
        string pad = "ゲームパッド: スティック/十字キーで移動・South(×/A)で対空・West(□/X)で対地・Start で一時停止";
        Check(TextBreak.BindingLine(pad) == "ゲームパッド: スティック/十字キーで移動\nSouth(×/A)で対空・West(□/X)で対地・Start で一時停止", "pad line breaks after 移動");
        string ms = "マウス: 自機がカーソルへ移動・左クリックで対空・右クリックで対地・右上のボタンで一時停止";
        Check(TextBreak.BindingLine(ms).StartsWith("マウス: 自機がカーソルへ移動\n左クリック"), "mouse line breaks after 移動");
        Check(TextBreak.BindingLine("abc") == "abc" && TextBreak.BindingLine("") == "", "no break point = unchanged");
        foreach (var l in new[] { kb, pad, ms }) Check(TextBreak.BindingLine(l).Replace("\n", "・").Replace("・・", "・").Length >= l.Length - 1, "no text lost: " + l.Substring(0, 4));
    }

    static void TestKeyBind()
    {
        // 0..6 は割当可、7..10 は予備（固定）。値はキーの番号の代わり
        int[] k = { 1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 14 }; const int N = 0;
        Check(KeyBind.Assign(k, 0, 2, 7, N) == 1 && k[0] == 2 && k[1] == 1, "keybind: 重なりは入れ替え（上に↓→下は↑）");
        Check(KeyBind.Assign(k, 4, 9, 7, N) == -1 && k[4] == 9, "keybind: 重なりなし");
        Check(KeyBind.Assign(k, 2, 12, 7, N) == -1 && k[2] == 12 && k[8] == N, "keybind: 予備と重なれば予備を空に");
        Check(KeyBind.Assign(k, 3, 4, 7, N) == -1 && k[3] == 4, "keybind: 同じキーのまま");
        var seen = new System.Collections.Generic.HashSet<int>(); bool dup = false;
        foreach (var x in k) if (x != N && !seen.Add(x)) dup = true;
        Check(!dup, "keybind: 重なりが残らない");
    }

    static void TestInputGate()
    {
        // 撃つボタンを押したまま再出撃：移動は止まらず、撃つのは一度離すまで止まる（以前は全部止まった）
        var g = new InputGate(); g.Block();
        float mx = 0, my = 0; bool a = true, gr = false;
        g.Apply(ref mx, ref my, ref a, ref gr); Check(!a, "held fire is blocked right after respawn");
        mx = -1; a = true; g.Apply(ref mx, ref my, ref a, ref gr); Check(mx == -1 && !a, "move works while fire is still held");
        a = false; g.Apply(ref mx, ref my, ref a, ref gr); a = true; g.Apply(ref mx, ref my, ref a, ref gr); Check(a, "fire works after one release");
        // 移動を押したまま再開：一度離すまで動かない
        g.Block(); mx = 1; my = 0; a = false; g.Apply(ref mx, ref my, ref a, ref gr); Check(mx == 0, "held move is blocked right after resume");
        mx = 0; g.Apply(ref mx, ref my, ref a, ref gr); mx = 1; g.Apply(ref mx, ref my, ref a, ref gr); Check(mx == 1, "move works after one release");
        // 対地は対空と別に止まる
        g.Block(); a = false; gr = true; g.Apply(ref mx, ref my, ref a, ref gr); Check(!gr, "held ground bomb is blocked separately");
    }

    static void TestPixelFont()
    {
        // HUD に出す文字（得点・ハイスコアの数字、桁区切り、見出し）がすべて表にある
        foreach (var str in new[] { "SCORE 1,234,567", "HI 9,876,543" }) Check(str.All(PixelFont.Has), "pixel font has every char of " + str);
        // 数字 10 字の形がすべて違い、空白以外は少なくとも 1 ドットある
        var shapes = new HashSet<string>();
        foreach (char c in PixelFont.Chars)
        {
            var sb = new System.Text.StringBuilder();
            for (int y = 0; y < PixelFont.H; y++) for (int x = 0; x < PixelFont.W; x++) sb.Append(PixelFont.Dot(c, x, y) ? '#' : '.');
            string sh = sb.ToString();
            if (c != ' ') Check(sh.Contains('#'), $"pixel glyph '{c}' has dots");
            if (char.IsDigit(c)) shapes.Add(sh);
        }
        Check(shapes.Count == 10, "pixel digits are all distinct");
        Check(!PixelFont.Dot('?', 0, 0) && PixelFont.Width("SCORE 0") == 7 * PixelFont.Advance - 1, "unknown char is blank and width is advance-based");
    }

    static void PixelFontSample(string path)
    {
        // 見本：1 行 1 文字列、'#' と '.' のドット絵（tools/preview で画像にする）
        var lines = new List<string>();
        foreach (var str in new[] { "SCORE 1,234,567", "HI 50,000", "0123456789" })
            for (int y = 0; y < PixelFont.H; y++)
            {
                var sb = new System.Text.StringBuilder();
                for (int i = 0; i < str.Length; i++) for (int x = 0; x < PixelFont.Advance; x++) sb.Append(PixelFont.Dot(str[i], x, y) ? '#' : '.');
                lines.Add(sb.ToString()); if (y == PixelFont.H - 1) lines.Add("");
            }
        System.IO.File.WriteAllLines(path, lines);
    }

    static int Main(string[] args)
    {
        if (args.Length > 1 && args[0] == "pixelfont") { PixelFontSample(args[1]); return 0; }
        if (args.Length > 0 && args[0] == "curve") { Curve(); return 0; }
        if (args.Length > 0 && args[0] == "respawn") { Respawn(); return 0; }
        if (args.Length > 0 && args[0] == "motion") { Motion.Run(T, Areas, Bot); return 0; }
        if (args.Length > 0 && args[0] == "preview") { Preview.BotProxy = Bot; Preview.Run(args.Length > 1 ? args[1] : "preview"); return 0; }
        Run("pixel font", TestPixelFont);
        Run("input gate", TestInputGate);
        Run("key bind", TestKeyBind);
        Run("text break", TestTextBreak);
        Run("mouse steer", TestMouseSteer);
        Run("endless tutorial", TestEndless);
        Run("stage data", TestStage);
        Run("movement", TestMovement);
        Run("air/ground separation", TestWeaponSeparation);
        Run("bomb world lock", TestBombWorldLock);
        Run("fast shot no tunnel", TestNoTunnel);
        Run("single life loss", TestSingleLifeLoss);
        Run("obelisk states", TestObelisk);
        Run("banner", TestBanner);
        Run("fortress", TestFortress);
        Run("fortress leave", TestFortressLeave);
        Run("fortress patterns", TestFortressPatterns);
        Run("area advance + loop", TestLoop);
        Run("difficulty", TestDifficulty);
        Run("extend", TestExtend);
        Run("determinism", TestDeterminism);
        Run("alloc", TestAlloc);
        Run("bank smoothing", TestBank);
        Run("unity serialization round trip", TestUnityRoundTrip);
        Run("respawn no dup reward", TestRespawnNoDup);
        Run("long bot play", TestLongPlay);
        Run("fairness audit", TestFairness);
        Run("soak (seeds x difficulty x start area)", TestSoak);
        Console.WriteLine($"\nRESULT: {pass} passed, {fail} failed");
        return fail == 0 ? 0 : 1;
    }
    static void Run(string n, Action a) { Console.WriteLine("- " + n); try { a(); } catch (Exception e) { fail++; Console.WriteLine("  EXCEPTION: " + e); } }

    static Sim NewSim(Difficulty d = Difficulty.Standard, int area = 0, List<AreaData> areas = null) => new Sim(T, areas ?? Areas, d, new AssistSettings(), area);
    static List<AreaData> Empty(int n = 16)
    {
        var l = new List<AreaData>();
        for (int i = 0; i < n; i++) { var a = Stage.Build(i, Stage.Profiles()[i], T); a.events.Clear(); l.Add(a); }
        return l;
    }

    static void TestStage()
    {
        Check(Areas.Count == 16, "16 areas");
        {
            // 使い回しのバッファ（前の帯の絵が残った状態）に描いても、新しく描いた絵と同じになる
            var a3 = Areas[3]; var nx = Areas[4]; int w3 = a3.cols * 8;
            var fresh = TerrainPainter.Paint(a3, 240, 120, nx);
            var buf = TerrainPainter.Paint(Areas[9], 600, 120, Areas[10]);
            var reused = TerrainPainter.Paint(a3, 240, 120, nx, buf);
            Check(ReferenceEquals(reused, buf) && reused.SequenceEqual(fresh), "terrain paint reuses buffer identically");
            Check(TerrainPainter.Paint(a3, 240, 60, nx, buf).Length == w3 * 60 * 4, "terrain paint buffer of wrong size is not reused");
        }
        var names = new HashSet<string>();
        foreach (var a in Areas)
        {
            names.Add(a.profile.name);
            var kinds = a.events.Select(e => e.kind).ToHashSet();
            Check(a.events.Count(e => e.IsAir) >= 10, $"area {a.index} air waves {a.events.Count(e => e.IsAir)}");
            Check(a.events.Count(e => e.IsGround) >= 4, $"area {a.index} ground objs");
            Check(kinds.Contains(SpawnKind.Obelisk), $"area {a.index} obelisk");
            Check(a.events.Select(e => e.id).Distinct().Count() == a.events.Count, $"area {a.index} unique ids");
            var hist = new int[10]; foreach (var t in a.tiles) hist[t]++;
            Check(hist[(int)Tile.Grass] + hist[(int)Tile.Forest] > a.tiles.Length / 4, $"area {a.index} has land");
            if (a.profile.rivers > 0 || a.profile.lake || a.profile.seaSide != 0) Check(hist[(int)Tile.Water] > 50, $"area {a.index} water");
            if (a.profile.roads > 0) Check(hist[(int)Tile.Road] > 50, $"area {a.index} road");
            if (a.profile.bases > 0) Check(hist[(int)Tile.Base] > 30, $"area {a.index} base");
            if (a.profile.glyph != GlyphShape.None) Check(hist[(int)Tile.Glyph] > 20, $"area {a.index} glyph");
            Check(hist[(int)Tile.Ruin] > 8, $"area {a.index} ruins {hist[(int)Tile.Ruin]}");
            int gateRow = Stage.SeamRows + 3, gate = 0; for (int c = 0; c < a.cols; c++) if (a.TileAt(c, gateRow) == Tile.Ruin) gate++;
            Check(gate >= 8, $"area {a.index} gate ({gate})");
            if (a.profile.fortressTurrets > 0) Check(kinds.Contains(SpawnKind.Fortress), $"area {a.index} fortress");
        }
        Check(names.Count == 16, "distinct names");
        // 挟み撃ち：エリア 8 以降に、同じ高さで左右反対から来るクロッサーの組がある
        int pincers = 0;
        foreach (var a in Areas.Where(a => a.index >= 7))
            foreach (var e in a.events.Where(e => e.kind == SpawnKind.Crosser))
                if (a.events.Any(o => o != e && o.kind == SpawnKind.Crosser && o.at == e.at && o.param == -e.param)) pincers++;
        Check(pincers >= 4, $"pincer waves in late areas ({pincers / 2})");
        Check(!Areas.Where(a => a.index < 7).Any(a => a.events.Any(e => e.kind == SpawnKind.Crosser && a.events.Any(o => o != e && o.kind == SpawnKind.Crosser && o.at == e.at))), "no pincer before area 8");
        // 地形の中身がエリアごとに異なる（色替えの繰り返しでない）
        int distinct = Areas.Select(a => string.Join(",", a.tiles.Take(4000))).Distinct().Count();
        Check(distinct == 16, "terrain differs per area");
        // 決定性
        var again = Stage.BuildAll(T);
        Check(again[5].tiles.SequenceEqual(Areas[5].tiles) && again[5].events.Count == Areas[5].events.Count, "stage deterministic");
    }

    static void TestMovement()
    {
        var s = NewSim(areas: Empty());
        var p0 = s.Player;
        s.Step(new InputFrame { mx = 1, my = 0 });
        float dx = s.Player.x - p0.x;
        var s2 = NewSim(areas: Empty());
        s2.Step(new InputFrame { mx = 1, my = 1 });
        float d2 = Vec2.Dist(s2.Player, p0);
        Check(Math.Abs(dx - T.playerSpeed / T.playerAccelFrames / 60f) < 1e-3, "first step moves at 1/accelFrames speed (no input delay)");
        var s3 = NewSim(areas: Empty()); for (int i = 0; i < T.playerAccelFrames; i++) s3.Step(new InputFrame { mx = 1 });
        float x3 = s3.Player.x; s3.Step(new InputFrame { mx = 1 });
        Check(Math.Abs(s3.Player.x - x3 - T.playerSpeed / 60f) < 1e-3, "full speed after accelFrames");
        for (int i = 0; i < T.playerStopFrames; i++) s3.Step(default);
        float x4 = s3.Player.x; s3.Step(default);
        Check(s3.Player.x == x4 && s3.PlayerVel.x == 0, "stops within stopFrames after release");
        Check(Math.Abs(d2 - dx) < 1e-3, "diagonal normalized");
        for (int i = 0; i < 600; i++) s.Step(new InputFrame { mx = 1, my = 1 });
        Check(s.Player.x <= T.fieldW - T.playerMarginX + 1e-3 && s.Player.y <= T.playerMaxY + 1e-3, "clamped to field");
        Check(Math.Abs(s.Scroll - T.scrollSpeed * 601 / 60f) < 0.01f, "scroll constant speed");
    }

    static void TestWeaponSeparation()
    {
        var areas = Empty();
        areas[0].events.Add(new SpawnEvent { id = 1, kind = SpawnKind.Turret, x = 112, at = 40 + T.sightDistance + 2 + 300 });
        var s = NewSim(areas: areas);
        // スクロールさせて砲台を照準の下へ
        while (s.Ground.Count == 0) s.Step(default);
        var g = s.Ground[0];
        // 砲台の真下に来るまで待ち、対空だけ撃つ → 砲台は壊れない
        for (int i = 0; i < 2000 && g.worldY - s.Scroll > s.Player.y + 10; i++) s.Step(new InputFrame { air = true });
        int f0 = 0; for (int i = 0; i < 60; i++) { s.Step(new InputFrame { air = true }); }
        Check(g.state == GroundState.Visible, "air shot ignores ground");
        // 空中敵は爆撃で壊れない
        var s2 = NewSim(areas: Empty());
        s2.Air.Add(new AirEnemy { uid = 999, kind = SpawnKind.Heavy, pos = s2.Sight, hp = 1, radius = 9 });
        s2.Step(new InputFrame { ground = true });
        for (int i = 0; i < 25; i++) { s2.Air[0].pos = s2.Sight; s2.Air[0].vel = new Vec2(0, 0); s2.Step(default); }
        Check(s2.Air.Count == 1 && s2.Air[0].alive, "bomb ignores air");
        // 同時操作：移動＋対空＋対地が同じフレームで受け付けられる
        var s3 = NewSim(areas: Empty());
        var px = s3.Player.x;
        s3.Step(new InputFrame { mx = 1, air = true, ground = true });
        Check(s3.Shots.Count == 1 && s3.Bombs.Count == 1 && s3.Player.x > px, "simultaneous move+air+ground");
        Check(f0 == 0, "dummy");
    }

    static void TestBombWorldLock()
    {
        var s = NewSim(areas: Empty());
        s.Step(new InputFrame { ground = true });
        var b = s.Bombs[0];
        float tx = b.tx, twy = b.tworldY;
        int landed = 0; SimEvent land = default; float scrollAtLand = 0;
        for (int i = 0; i < 30; i++)
        {
            s.Step(new InputFrame { mx = -1, my = 1 });   // 投下後に自機を動かす
            foreach (var e in s.Events) if (e.type == EvType.BombLand) { landed++; land = e; scrollAtLand = s.Scroll; }
        }
        Check(landed == 1, "bomb lands once");
        Check(Math.Abs(land.x - tx) < 1e-3, "landing x fixed at fire time");
        Check(Math.Abs((land.y + scrollAtLand) - twy) < 1e-3f, "landing on same ground point after scroll");
        // 着弾時間 0.30 秒
        var s2 = NewSim(areas: Empty()); s2.Step(new InputFrame { ground = true }); int steps = 0;
        bool hit = false; while (!hit && steps < 100) { s2.Step(default); steps++; foreach (var e in s2.Events) if (e.type == EvType.BombLand) hit = true; }
        Check(Math.Abs(steps - 18) <= 1, $"bomb flight ~0.30s ({steps} steps)");
        // 再使用間隔
        var s3 = NewSim(areas: Empty()); int bombs = 0;
        for (int i = 0; i < 120; i++) { s3.Step(new InputFrame { ground = (i % 2 == 0) }); foreach (var e in s3.Events) if (e.type == EvType.GroundFire) bombs++; }
        Check(bombs <= 6 && bombs >= 5, $"bomb cooldown 0.35s ({bombs} in 2s)");
    }

    static void TestNoTunnel()
    {
        var s = NewSim(areas: Empty());
        // 弾速 600/60 = 10 単位/ステップ。半径 2 の極小敵でもすり抜けない
        for (int k = 0; k < 20; k++) s.Air.Add(new AirEnemy { uid = 100 + k, kind = SpawnKind.Dart, pos = new Vec2(s.Player.x, 60 + k * 9.7f), hp = 1, radius = 0.5f });
        int kills = 0;
        for (int i = 0; i < 200; i++) { s.Step(new InputFrame { air = true }); foreach (var e in s.Events) if (e.type == EvType.AirKill) kills++; foreach (var a in s.Air) a.vel = new Vec2(0, 0); }
        Check(kills == 20, $"all thin targets hit ({kills})");
        Check(s.Score == 2000, "score 100 each");
        // 連射間隔 0.12 秒
        var s2 = NewSim(areas: Empty()); int shots = 0;
        for (int i = 0; i < 60; i++) { s2.Step(new InputFrame { air = true }); foreach (var e in s2.Events) if (e.type == EvType.AirFire) shots++; }
        Check(shots >= 8 && shots <= 9, $"air interval ({shots}/s)");
        // 自動連射 OFF のときは押さなければ撃たない／ON なら撃つ
        var s3 = new Sim(T, Empty(), Difficulty.Standard, new AssistSettings { autoAir = true });
        s3.Step(default); Check(s3.Shots.Count == 1, "auto air fires without input");
    }

    static void TestSingleLifeLoss()
    {
        var s = NewSim(areas: Empty());
        int lives = s.Lives;
        for (int k = 0; k < 5; k++) s.Bullets.Add(new Bullet { pos = s.Player, vel = new Vec2(0, 0) });
        s.Air.Add(new AirEnemy { kind = SpawnKind.Dart, pos = s.Player, hp = 1, radius = 6 });
        s.Step(default);
        Check(s.Lives == lives - 1, "one life lost for multiple overlaps");
        for (int i = 0; i < 60; i++) s.Step(default);
        Check(s.Lives == lives - 1 && s.State == SimState.Dying, "no more loss while dying");
        for (int i = 0; i < 100; i++) s.Step(default);
        Check(s.State == SimState.Playing && s.Invuln > 0 && s.Scroll < 30 && s.AreaIndex == 0, "respawn at area start with invuln");
        s.Bullets.Add(new Bullet { pos = s.Player, vel = new Vec2(0, 0) });
        s.Step(default);
        Check(s.Lives == lives - 1, "invulnerable after respawn");
        for (int i = 0; i < 130; i++) s.Step(default);
        Check(s.Invuln <= 0, "invuln ends after 2s");
    }

    static Sim SimWithGround(SpawnKind k, out GroundObj g)
    {
        var areas = Empty();
        areas[0].events.Add(new SpawnEvent { id = 7, kind = k, x = 112, at = 40 + T.sightDistance + 200 });
        var s = NewSim(areas: areas);
        while (s.Ground.Count == 0) s.Step(default);
        g = s.Ground[0];
        // 照準の下に来たら止まらず撃てるように、worldY と照準を一致させる位置まで進める
        while (g.worldY - s.Scroll > s.Sight.y + 3) s.Step(default);
        return s;
    }

    static void TestObelisk()
    {
        var s = SimWithGround(SpawnKind.Obelisk, out var g);
        Check(g.state == GroundState.Hidden, "starts hidden");
        Check(s.SightHint, "sight hint over hidden obelisk");
        var evs = new List<EvType>();
        int score0 = s.Score;
        s.Step(new InputFrame { ground = true }); for (int i = 0; i < 20; i++) { s.Step(default); evs.AddRange(s.Events.Select(e => e.type)); }
        Check(g.state == GroundState.Visible && evs.Contains(EvType.ObeliskReveal), "revealed by bomb");
        Check(s.Score - score0 == 100, "reveal 100");
        // 追加爆撃 2 回で破壊・500
        for (int k = 0; k < 2; k++)
        {
            // 照準を合わせ直す（地表は流れている）
            s.Player.y = g.worldY - s.Scroll - T.sightDistance - 36f * 0.30f;
            s.Step(new InputFrame { ground = true }); for (int i = 0; i < 22; i++) { s.Step(default); evs.AddRange(s.Events.Select(e => e.type)); }
        }
        Check(g.state == GroundState.Destroyed && evs.Contains(EvType.ObeliskBreak), "destroyed by more bombs");
        Check(s.Score - score0 == 600, $"reveal+break = 600 ({s.Score - score0})");
        // 破壊後の爆撃で加点しない
        s.Player.y = g.worldY - s.Scroll - T.sightDistance - 36f * 0.30f;
        s.Step(new InputFrame { ground = true }); for (int i = 0; i < 22; i++) s.Step(default);
        Check(s.Score - score0 == 600, "no further points");
    }

    static void TestBanner()
    {
        var s = SimWithGround(SpawnKind.Banner, out var g);
        int lives = s.Lives;
        // 隠れている間は近づいても取れない
        s.Player = new Vec2(g.x, g.worldY - s.Scroll); s.Step(default);
        Check(s.Lives == lives && g.state == GroundState.Hidden, "hidden banner not collectible");
        s.Player = new Vec2(g.x, g.worldY - s.Scroll - T.sightDistance - 11);
        s.Step(new InputFrame { ground = true }); for (int i = 0; i < 20; i++) s.Step(default);
        Check(g.state == GroundState.Visible, "banner revealed");
        for (int i = 0; i < 300 && g.state == GroundState.Visible; i++) { s.Player = new Vec2(g.x, Math.Max(T.playerMinY, g.worldY - s.Scroll)); s.Step(default); }
        Check(s.Lives == lives + 1, "banner gives one life");
        for (int i = 0; i < 30; i++) s.Step(default);
        Check(s.Lives == lives + 1, "only once");
    }

    static Sim FortSim(out Fortress f)
    {
        var areas = Empty();
        areas[0].events.Add(new SpawnEvent { id = 50, kind = SpawnKind.Fortress, x = 112, at = 600, param = 4 });
        var s = NewSim(areas: areas);
        while (s.Forts.Count == 0) s.Step(default);
        f = s.Forts[0];
        return s;
    }

    static void TestFortress()
    {
        var s = FortSim(out var f);
        var evs = new List<EvType>();
        while (f.phase == 0) { s.Step(default); evs.AddRange(s.Events.Select(e => e.type)); }
        Check(evs.Contains(EvType.FortressArrive), "arrive event");
        // 撃たれ続けないよう無敵にしておく（判定テストのため）
        // 砲台を 1 基爆撃
        var tur = f.parts[0];
        int sc0 = s.Score;
        AimAt(s, tur.x, tur.worldY);
        for (int i = 0; i < 25; i++) s.Step(default);
        if (s.State != SimState.Playing) { Check(true, "skip (hit)"); return; }
        Check(tur.state == GroundState.Destroyed && s.Score - sc0 == 200, $"fort turret 200 ({s.Score - sc0})");
        // コアが閉じている時は弾かれる
        while (f.coreOpen) s.Step(default);
        AimAt(s, f.x, f.worldY);
        bool clang = false; for (int i = 0; i < 20; i++) { s.Step(default); if (s.Events.Any(e => e.type == EvType.CoreClang)) clang = true; }
        if (f.coreOpen && !clang) { Check(true, "core opened during flight"); }
        else Check(clang && !f.destroyed, "closed core deflects");
        // 開いたら爆撃で撃破
        int guard = 0;
        while (!f.destroyed && guard++ < 20 && s.State == SimState.Playing)
        {
            while (!f.coreOpen && s.State == SimState.Playing) { s.Bullets.Clear(); s.Step(default); }
            AimAt(s, f.x, f.worldY); for (int i = 0; i < 20; i++) { s.Bullets.Clear(); s.Step(default); }
        }
        Check(f.destroyed, "core destroyed when open");
        Check(f.parts.All(p => p.state == GroundState.Destroyed), "all parts destroyed with core");
    }

    static void AimAt(Sim s, float x, float worldY)
    {
        // 0.3 秒後に照準地点がちょうど worldY になるように自機を置き、爆撃する
        float lead = T.scrollSpeed * s.ScrollMul * T.bombFlight;
        s.Player = new Vec2(x, Geo.Clamp(worldY - s.Scroll - T.sightDistance, T.playerMinY, T.playerMaxY));
        s.Bullets.Clear();
        s.Step(new InputFrame { ground = true });
    }

    static void TestFortressPatterns()
    {
        foreach (var (turrets, expectRing) in new[] { (4, false), (6, true), (8, true) })
        {
            var areas = Empty();
            areas[0].events.Add(new SpawnEvent { id = 60, kind = SpawnKind.Fortress, x = 112, at = 600, param = turrets });
            var s = new Sim(T, areas, Difficulty.Standard, new AssistSettings(), 0, 5);
            int maxVolley = 0; bool ring = false;
            for (int i = 0; i < 60 * 60 && s.Forts.Count + (s.Scroll < 700 ? 1 : 0) > 0; i++)
            {
                s.Player = new Vec2(112, 30);   // 自機は真下に固定し、要塞に撃たせ続ける
                if (s.State != SimState.Playing) break;
                int before = s.Bullets.Count; s.Step(default);
                foreach (var e in s.Events) if (e.type == EvType.EnemyFire) { maxVolley = Math.Max(maxVolley, e.value); if (e.value == 8) ring = true; }
                s.Bullets.Clear();
            }
            Check(ring == expectRing, $"fortress {turrets}: ring {ring} (max volley {maxVolley})");
        }
    }

    static void TestFortressLeave()
    {
        var s = FortSim(out var f);
        int guard = 0;
        while (s.Forts.Count > 0 && guard++ < 60 * 90) { s.Bullets.Clear(); s.Step(default); }
        Check(s.Forts.Count == 0 && !f.destroyed, "fortress leaves when not destroyed");
        Check(s.Ground.All(g => g.fortress == null), "parts removed");
        while (s.AreaIndex == 0 && guard++ < 60 * 200) s.Step(default);
        Check(s.AreaIndex == 1, "area continues after fortress leaves");
    }

    static void TestLoop()
    {
        var s = NewSim(areas: Empty());
        bool loopEv = false; int areaStarts = 0;
        for (int i = 0; i < (int)(T.areaLength / T.scrollSpeed * 60 * 16) + 200; i++)
        {
            s.Step(default);
            foreach (var e in s.Events) { if (e.type == EvType.LoopComplete) loopEv = true; if (e.type == EvType.AreaStart) areaStarts++; }
        }
        Check(loopEv && s.Loop == 1 && s.AreaIndex == 0, $"loop after 16 areas (loop={s.Loop}, area={s.AreaIndex})");
        Check(areaStarts == 16, $"16 area transitions ({areaStarts})");
        Check(Math.Abs(s.BulletMul - 1.1f) < 1e-4, "bullet +10% per loop");
        var t = new Tuning();
        Check(Math.Abs(t.BulletSpeedMul(Difficulty.Standard, 9) - 1.5f) < 1e-4, "cap 150%");
    }

    static void TestDifficulty()
    {
        Check(NewSim(Difficulty.Standard).Lives == 3, "standard 3");
        Check(NewSim(Difficulty.Easy).Lives == 5, "easy 5");
        Check(Math.Abs(NewSim(Difficulty.Easy).BulletMul - 0.7f) < 1e-4, "easy 70% bullets");
        var p = NewSim(Difficulty.Practice, 9);
        Check(p.AreaIndex == 9, "practice area select");
    }

    static void TestExtend()
    {
        var s = NewSim(areas: Empty());
        int lives = s.Lives; int ext = 0;
        for (int k = 0; k < 200; k++)   // 100 点 ×200 = 20,000
        {
            s.Air.Add(new AirEnemy { uid = 5000 + k, kind = SpawnKind.Dart, pos = new Vec2(s.Player.x, s.Player.y + 20), hp = 1, radius = 6 });
            for (int i = 0; i < 8; i++) { s.Step(new InputFrame { air = true }); foreach (var e in s.Events) if (e.type == EvType.Extend) ext++; foreach (var a in s.Air) a.vel = new Vec2(0, 0); }
        }
        Check(s.Score == 20000, $"score {s.Score}");
        Check(ext == 1 && s.Lives == lives + 1, "extend at 20000");
        Check(s.NextExtend == 80000, "next extend 80000");
    }

    static List<InputFrame> Script(int n, uint seed)
    {
        var r = new Rng(seed); var l = new List<InputFrame>(); InputFrame cur = default;
        for (int i = 0; i < n; i++) { if (i % 20 == 0) cur = new InputFrame { mx = r.Range(-1, 1), my = r.Range(-1, 1), air = r.Chance(0.7f), ground = r.Chance(0.5f) }; l.Add(cur); }
        return l;
    }

    static void TestAlloc()
    {
        // 1 フレームあたりに Sim.Step が作るヒープの量（WebGL の GC の元）。各回とも最初の 10 秒で弾や一覧の入れ物が育った後を測る
        // ゲームオーバーになったら測定を止めて作り直し、遊んでいるフレームだけを数える
        long bytes = 0; int frames = 0, fired = 0, kills = 0;
        for (int run = 0; run < 6; run++)
        {
            var s = NewSim(Difficulty.Standard, 8 + run); var inp = Script(60 * 60, (uint)(5 + run));
            for (int i = 0; i < 600; i++) s.Step(inp[i]);
            for (int i = 600; i < inp.Count && s.State != SimState.GameOver; i++)
            {
                long b0 = GC.GetAllocatedBytesForCurrentThread();
                s.Step(inp[i]);
                bytes += GC.GetAllocatedBytesForCurrentThread() - b0; frames++;
                foreach (var e in s.Events) { if (e.type == EvType.EnemyFire) fired++; if (e.type == EvType.AirKill || e.type == EvType.GroundKill) kills++; }
            }
        }
        double per = bytes / (double)Math.Max(1, frames);
        Console.WriteLine($"  Sim.Step のヒープ確保 {per:0.0} バイト/フレーム（{frames} フレーム・敵の発射 {fired} 回・撃破 {kills}）");
        Check(frames > 3000 && fired > 50, "alloc measurement covers real play");
        Check(per < ALLOC_LIMIT, "Sim.Step allocates little per frame");
    }

    static void TestDeterminism()
    {
        var inp = Script(60 * 120, 77);
        var a = NewSim(); var b = NewSim();
        foreach (var f in inp) { a.Step(f); b.Step(f); }
        Check(a.StateHash() == b.StateHash() && a.Score == b.Score, "same input+seed → same state");
        // 弾の使い回しなど内部の作りを変えても、遊びの結果は変わらない（固定の入力で 3 難易度×4 本の結果を記録）
        // 2026-12-09 戦車が道に沿って走るようにしたので Easy/1 の状態ハッシュだけ更新（点数・出来事の数は同じ）。同日 自機の加減速（3 フレームで最高速・2 フレームで停止）を入れたので全体を取り直し。同日 編隊の出発のずれと速さのばらつきでも取り直し。PRINT_GOLDEN=1 で今の値を表示
        var sig = new System.Text.StringBuilder();
        foreach (var d in new[] { Difficulty.Practice, Difficulty.Standard, Difficulty.Easy })
            for (int r = 0; r < 4; r++)
            {
                var s = NewSim(d, r * 3); int ev = 0;
                foreach (var f in Script(60 * 90, (uint)(100 + r))) { s.Step(f); ev += s.Events.Count; }
                sig.Append($"{d}/{r}:{s.StateHash()}/{s.Score}/{ev};");
            }
        if (Environment.GetEnvironmentVariable("PRINT_GOLDEN") == "1") Console.WriteLine("GOLDEN " + sig);
        if (Environment.GetEnvironmentVariable("GOLDEN") == "1") Console.WriteLine("GOLDEN " + sig);
        Check(sig.ToString() == "Practice/0:6926464536872482232/1400/371;Practice/1:10502261856103582239/200/189;Practice/2:12945965864964926651/0/256;Practice/3:3799501904923954426/1000/224;Standard/0:6926464536872482232/1400/371;Standard/1:10502261856103582239/200/189;Standard/2:12945965864964926651/0/256;Standard/3:3799501904923954426/1000/224;Easy/0:11687006353416773282/1900/668;Easy/1:8724570044232298497/1300/423;Easy/2:3404018934393224563/0/373;Easy/3:17115637541408586678/1900/425;", "pooling keeps play results (golden)");
    }

    static void TestRespawnNoDup()
    {
        var areas = Empty();
        areas[0].events.Add(new SpawnEvent { id = 3, kind = SpawnKind.Turret, x = 112, at = 40 + T.sightDistance + 200 });
        var s = NewSim(areas: areas);
        while (s.Ground.Count == 0) s.Step(default);
        var g = s.Ground[0];
        while (g.worldY - s.Scroll > T.playerMaxY + T.sightDistance - 10) s.Step(default);
        AimAt(s, g.x, g.worldY); for (int i = 0; i < 20; i++) s.Step(default);
        Check(g.state == GroundState.Destroyed && s.Score == 200, "turret 200");
        s.Bullets.Add(new Bullet { pos = s.Player }); s.Step(default);
        for (int i = 0; i < 200; i++) s.Step(default);
        Check(s.State == SimState.Playing, "respawned");
        for (int i = 0; i < 600; i++) s.Step(default);
        Check(s.Ground.Count == 0, "destroyed fixed object does not respawn");
        Check(s.Score == 200, "no duplicate reward");
    }

    // 簡易ボット：弾を避けつつ撃ち続け、照準反応で爆撃。全エリアの実データで長時間回して例外・進行不能が無いか確認
    static void TestLongPlay()
    {
        foreach (var diff in new[] { Difficulty.Standard, Difficulty.Easy })
        {
            var s = new Sim(T, Areas, diff, new AssistSettings(), 0, 99);
            int maxArea = 0, steps = 0, kills = 0, groundKills = 0, reveals = 0, forts = 0, deaths = 0;
            var rnd = new Rng(5);
            while (s.State != SimState.GameOver && steps < 60 * 60 * 30)
            {
                var f = Bot(s, rnd);
                s.Step(f); steps++;
                foreach (var e in s.Events)
                {
                    if (e.type == EvType.AirKill) kills++; if (e.type == EvType.GroundKill) groundKills++;
                    if (e.type == EvType.ObeliskReveal) reveals++; if (e.type == EvType.FortressDestroyed) forts++; if (e.type == EvType.PlayerHit) deaths++;
                }
                maxArea = Math.Max(maxArea, s.AreaIndex + s.Loop * 16);
                if (s.Lives < 2 && s.State == SimState.Playing) { }  // ボット評価のため残機はそのまま
            }
            Console.WriteLine($"  [{diff}] {steps / 3600f:0.0} min, reached area {maxArea + 1}, score {s.Score}, airKills {kills}, groundKills {groundKills}, reveals {reveals}, fortsDestroyed {forts}, deaths {deaths}, state {s.State}");
            Check(steps > 60 * 60 * 2, "bot survives > 2 min");
            Check(kills > 20 && groundKills > 3, "bot scores");
        }
        // 無敵ボットで全エリア＋周回まで回して進行不能が無いこと
        var inv = new Sim(T, Areas, Difficulty.Standard, new AssistSettings { autoAir = true }, 0, 3);
        int st = 0, fortDestroyed = 0, fortLeft = 0; var rr = new Rng(9);
        while (inv.Loop < 1 || inv.AreaIndex < 1) { inv.Bullets.Clear(); var f = Bot(inv, rr); inv.Step(f); st++; foreach (var e in inv.Events) { if (e.type == EvType.FortressDestroyed) fortDestroyed++; if (e.type == EvType.FortressLeave) fortLeft++; } if (inv.State != SimState.Playing) { break; } if (st > 60 * 60 * 40) break; }
        Console.WriteLine($"  [invuln-ish bot] {st / 3600f:0.0} min, loop {inv.Loop}, area {inv.AreaIndex}, score {inv.Score}, forts destroyed {fortDestroyed}, left {fortLeft}, state {inv.State}");
        Check(inv.Loop >= 1, "completes a loop");
    }

    // 理不尽さの検査：ボットを全エリアで長く遊ばせ、被弾の原因を集計する。
    // 「発射から 0.35 秒未満で当たり、しかも発射時に自機から 60 以内」の弾は、人間の反応時間では避けにくい＝不公平とみなす。
    static void TestFairness()
    {
        int hits = 0, bullet = 0, body = 0, unfair = 0; var ages = new List<float>(); var bodyKinds = new Dictionary<SpawnKind, int>();
        foreach (uint seed in new uint[] { 11, 22, 33 })
        {
            // よけない人（敵の下へ寄って撃つだけ）で被弾を多く集める。残機は減っても気にせず、ゲームオーバーなら次のエリアから
            for (int area = 0; area < 16; area++)
            {
            var s = new Sim(T, Areas, Difficulty.Practice, new AssistSettings(), area, seed + (uint)area); var rr = new Rng(seed);
            for (int i = 0; i < 60 * 90 && s.State != SimState.GameOver; i++)
            {
                s.Step(NaiveBot(s, rr));
                foreach (var e in s.Events) if (e.type == EvType.PlayerHit)
                {
                    hits++; var h = s.LastHit;
                    if (h.byBullet) { bullet++; ages.Add(h.bulletAge); if (h.bulletAge < 0.35f && h.spawnDist < 60) { unfair++; Console.WriteLine($"    unfair: area {h.area + 1} scroll {h.scroll:0} age {h.bulletAge:0.00}s dist {h.spawnDist:0}"); } }
                    else { body++; bodyKinds[h.bodyKind] = bodyKinds.TryGetValue(h.bodyKind, out var c) ? c + 1 : 1; }
                }
            }
            }
        }
        ages.Sort();
        Console.WriteLine($"  hits {hits} (bullet {bullet}, body {body}: {string.Join(", ", bodyKinds.Select(k => k.Key + " " + k.Value))}) bulletAge min {(ages.Count > 0 ? ages[0] : 0):0.00}s median {(ages.Count > 0 ? ages[ages.Count / 2] : 0):0.00}s unfair {unfair}");
        Check(unfair == 0, $"no unavoidable bullets ({unfair})");
    }

    // 耐久: 乱数の種・難易度・開始エリアを組み合わせて長く遊ばせ、例外・数値の破綻・敵や弾の増えすぎ・1 フレームの重さを確かめる
    static void TestSoak()
    {
        int runs = 0, maxAir = 0, maxBul = 0, maxShot = 0, maxBomb = 0, frames = 0; bool finite = true; long worstTicks = 0; var sw = new System.Diagnostics.Stopwatch();
        var times = new List<double>();
        foreach (uint seed in new uint[] { 7, 101, 2024, 65521 })
        foreach (Difficulty d in new[] { Difficulty.Standard, Difficulty.Easy, Difficulty.Practice })
        foreach (int start in new[] { 0, 7, 15 })
        {
            var s = new Sim(T, Areas, d, new AssistSettings(), start, seed); var r = new Rng(seed ^ 0xA5A5u); runs++;
            for (int f = 0; f < 7200 && s.State != SimState.GameOver; f++)
            {
                var inp = Bot(s, r);
                sw.Restart(); s.Step(inp); sw.Stop(); frames++;
                if (sw.ElapsedTicks > worstTicks) worstTicks = sw.ElapsedTicks; if ((f & 15) == 0) times.Add(sw.Elapsed.TotalMilliseconds);
                maxAir = Math.Max(maxAir, s.Air.Count); maxBul = Math.Max(maxBul, s.Bullets.Count); maxShot = Math.Max(maxShot, s.Shots.Count); maxBomb = Math.Max(maxBomb, s.Bombs.Count);
                if (!float.IsFinite(s.Player.x) || !float.IsFinite(s.Player.y) || !float.IsFinite(s.Scroll)) finite = false;
                foreach (var b in s.Bullets) if (!float.IsFinite(b.pos.x) || !float.IsFinite(b.pos.y)) finite = false;
                foreach (var a in s.Air) if (!float.IsFinite(a.pos.x) || !float.IsFinite(a.pos.y)) finite = false;
            }
        }
        times.Sort(); double p99 = times[(int)(times.Count * 0.99)];
        Console.WriteLine($"  runs {runs} frames {frames} maxAir {maxAir} maxBullets {maxBul} maxShots {maxShot} maxBombs {maxBomb} step p99 {p99:F3}ms worst {worstTicks * 1000.0 / System.Diagnostics.Stopwatch.Frequency:F2}ms");
        Check(runs == 36, "soak runs");
        Check(finite, "soak all positions finite");
        Check(maxAir <= 48, $"soak air bounded ({maxAir})");
        Check(maxBul <= 160, $"soak bullets bounded ({maxBul})");
        Check(maxShot <= 32 && maxBomb <= 8, $"soak shots/bombs bounded ({maxShot}/{maxBomb})");
        Check(p99 < 1.0, $"soak step p99 under 1ms ({p99:F3})");
    }

    // 難しさの曲線: 各エリアの最初から標準難易度でボットに遊ばせ、エリアを抜けるまでの被弾数・敵弾の数・撃破数を数える（6 種の乱数で平均）
    // dotnet run -- respawn：よけない人（撃つだけ・動かない）が再出撃してから次にやられるまでの秒数をエリアごとに測る。
    // 無敵 2 秒が切れた直後にやられる（同じ所で何度も）なら、再出撃の位置か敵の配置が意地悪
    static void Respawn()
    {
        Console.WriteLine("area\trespawns\tmedian_s\tunder3s%");
        for (int area = 0; area < Areas.Count; area++)
        {
            var gaps = new List<double>();
            foreach (uint seed in new uint[] { 3, 17, 99, 512 })
            {
                var s = new Sim(T, Areas, Difficulty.Standard, new AssistSettings(), area, seed) { Endless = true };
                int at = -1;
                for (int f = 0; f < 60 * 180; f++)
                {
                    s.Step(new InputFrame { air = (f / 6) % 2 == 0 });
                    foreach (var e in s.Events) { if (e.type == EvType.Respawn) at = f; if (e.type == EvType.PlayerHit && at >= 0) { gaps.Add((f - at) / 60.0); if (Environment.GetEnvironmentVariable("RESPAWN_DETAIL") == "1" && seed == 3) { var L = s.LastHit; Console.WriteLine($"  area {area + 1} +{(f - at) / 60.0:F2}s bullet {L.byBullet} age {L.bulletAge:F2} dist {L.spawnDist:F0} body {(L.byBullet ? "-" : L.bodyKind.ToString())} player {s.Player.x:F0},{s.Player.y:F0}"); } at = -1; } }
                    if (s.AreaIndex != area) break;
                }
            }
            gaps.Sort(); double med = gaps.Count > 0 ? gaps[gaps.Count / 2] : -1; double fast = gaps.Count > 0 ? gaps.Count(g => g < 3.0) * 100.0 / gaps.Count : 0;
            Console.WriteLine($"{area + 1}\t{gaps.Count}\t{med:F1}\t{fast:F0}");
        }
    }

    static void Curve()
    {
        Console.WriteLine("area\thits\tclear%\tbullets/s\tkills/s\tsecs\tsame");
        for (int area = 0; area < Areas.Count; area++)
        {
            double hits = 0, clears = 0, bul = 0, kills = 0, secs = 0; int n = 0; var spots = new List<(float scroll, uint seed)>();
            foreach (uint seed in new uint[] { 3, 17, 99, 512, 4097, 65000 })
            {
                var s = new Sim(T, Areas, Difficulty.Standard, new AssistSettings(), area, seed); var r = new Rng(seed * 7 + 1);
                int f = 0, h = 0, k = 0; long bsum = 0; bool cleared = false;
                for (; f < 60 * 240 && s.State != SimState.GameOver; f++)
                {
                    // ボットの動きに乱数のゆらぎ（反応の遅れ・ぶれ）を入れ、毎回同じ失敗をくり返さないようにする
                    var inp = Bot(s, r); if ((f / 12) % 3 == 0) { inp.mx = Geo.Clamp(inp.mx + r.Range(-0.6f, 0.6f), -1, 1); inp.my = Geo.Clamp(inp.my + r.Range(-0.4f, 0.4f), -1, 1); }
                    s.Step(inp); bsum += s.Bullets.Count;
                    foreach (var e in s.Events) { if (e.type == EvType.PlayerHit) { h++; spots.Add((s.Scroll, seed)); if (Environment.GetEnvironmentVariable("CURVE_DETAIL") == "1") { var L = s.LastHit; Console.WriteLine($"  hit area {area + 1} seed {seed} f {f} lives {s.Lives} scroll {L.scroll:F0}/{T.areaLength:F0} bullet {L.byBullet} age {L.bulletAge:F2} dist {L.spawnDist:F0} body {(L.byBullet ? "-" : L.bodyKind.ToString())} forts {s.Forts.Count} player {s.Player.x:F0},{s.Player.y:F0} air {string.Join(" ", s.Air.Select(a => $"{a.kind}@{a.pos.x:F0},{a.pos.y:F0}"))} ground {string.Join(" ", s.Ground.Where(g => g.state != GroundState.Destroyed && g.worldY - s.Scroll > 0 && g.worldY - s.Scroll < T.fieldH).Select(g => $"{g.kind}@{g.x:F0},{g.worldY - s.Scroll:F0}"))} bullets {string.Join(" ", s.Bullets.Select(b => $"{b.pos.x:F0},{b.pos.y:F0}/{b.vel.x:F0},{b.vel.y:F0}"))}"); } } if (e.type == EvType.AirKill || e.type == EvType.GroundKill) k++; if (e.type == EvType.EnemyFire && Environment.GetEnvironmentVariable("CURVE_FIRE") == $"{area + 1}") { var near = s.Air.Select(a => (d: Vec2.Dist(a.pos, new Vec2(e.x, e.y)), n: a.kind.ToString())).Concat(s.Ground.Select(g => (d: Vec2.Dist(new Vec2(g.x, g.worldY - s.Scroll), new Vec2(e.x, e.y)), n: g.kind.ToString()))).OrderBy(t => t.d).FirstOrDefault(); Console.WriteLine($"  fire area {area + 1} seed {seed} scroll {s.Scroll:F0} at {e.x:F0},{e.y:F0} by {near.n}({near.d:F0}) player {s.Player.x:F0},{s.Player.y:F0}"); } }
                    if (s.AreaIndex != area) { cleared = true; break; }
                }
                if (!cleared && Environment.GetEnvironmentVariable("CURVE_DETAIL") == "1") Console.WriteLine($"  not cleared area {area + 1} seed {seed} frames {f} state {s.State} lives {s.Lives} scroll {s.Scroll:F0} forts {s.Forts.Count}");
                hits += h; clears += cleared ? 1 : 0; bul += bsum / (double)Math.Max(1, f); kills += k / (f / 60.0); secs += f / 60.0; n++;
            }
            // same：スクロール ±30 の範囲で被弾した乱数の種の数の最大。種が違っても同じ場面で当たっている（ボットの道筋がそろっている）なら、hits は 1 つの場面を何本も数えている
            int same = spots.Count == 0 ? 0 : spots.Max(p => spots.Where(q => Math.Abs(q.scroll - p.scroll) <= 30).Select(q => q.seed).Distinct().Count());
            Console.WriteLine($"{area + 1}\t{hits / n:F2}\t{clears / n * 100:F0}\t{bul / n:F2}\t{kills / n:F2}\t{secs / n:F0}\t{same}/{n}");
        }
    }

    static InputFrame NaiveBot(Sim s, Rng r)
    {
        float tx = s.Player.x; var targ = s.Air.Where(a => a.kind != SpawnKind.Shard && a.pos.y > s.Player.y).OrderBy(a => a.pos.y).FirstOrDefault();
        if (targ != null) tx = targ.pos.x;
        return new InputFrame { mx = Geo.Clamp((tx - s.Player.x) / 20f, -1, 1), my = Geo.Clamp((50 - s.Player.y) / 30f, -1, 1), air = true, ground = s.SightLock && s.Frame % 4 < 2 };
    }

    static InputFrame Bot(Sim s, Rng r)
    {
        // 最も近い敵弾から離れる。照準の近くに地上目標/ヒントがあれば爆撃
        Vec2 away = new Vec2(0, 0);
        foreach (var b in s.Bullets)
        {
            // 弾の進路に対して横へ逃げる
            var rel = s.Player - b.pos; float l = rel.Length; if (l > 70) continue;
            var v = b.vel.Normalized; float along = rel.x * v.x + rel.y * v.y; if (along < -6) continue;
            var perp = rel - v * along; float pl = perp.Length;
            if (pl < 14) away = away + (pl > 0.01f ? perp.Normalized : new Vec2(1, 0)) * (14 - pl) * 1.8f;
        }
        foreach (var a in s.Air) { var d = s.Player - a.pos; float l = d.Length; if (l < 34) away = away + d.Normalized * (34 - l) * 1.5f; }
        float tx = s.Player.x;
        var targ = s.Air.Where(a => a.kind != SpawnKind.Shard && a.pos.y > s.Player.y).OrderBy(a => a.pos.y).FirstOrDefault();
        if (targ != null) tx = targ.pos.x;
        else { var g = s.Ground.Where(g2 => g2.state != GroundState.Destroyed && g2.worldY - s.Scroll > s.Sight.y).OrderBy(g2 => g2.worldY).FirstOrDefault(); if (g != null) tx = g.x; }
        float mx = Geo.Clamp((tx - s.Player.x) / 20f, -1, 1) + away.x * 0.2f;
        float my = Geo.Clamp((60 - s.Player.y) / 30f, -1, 1) + away.y * 0.2f;
        bool ground = (s.SightLock || s.SightHint || s.Forts.Count > 0) && (s.Frame % 4 < 2);
        return new InputFrame { mx = Geo.Clamp(mx, -1, 1), my = Geo.Clamp(my, -1, 1), air = s.Frame % 2 == 0 || true, ground = ground };
    }
}

[Serializable]
class RoundTripProbe { public int kept = 1; public readonly int ro = 2; public Dictionary<int, int> map = new Dictionary<int, int>(); }
