// ゲームの進行：固定 60Hz のステップ、イベント → 音・演出・HUD、一時停止・中断・結果・リトライ・操作練習。
// Game2D / Game3D シーンに 1 つ置く（ProjectBuilder が配置）。リトライはシーンを読み直さず、描画と音を片付けてから作り直す。
using System.Collections.Generic;
using SkywardRuins.Core;
using UnityEngine;

namespace SkywardRuins
{
    public class GameRunner : MonoBehaviour
    {
        public ViewMode mode;
        GameDatabase db; GameViewBase view; Hud hud; Sim sim;
        enum Flow { Playing, Paused, Result }
        Flow flow; FrameClock clock; float resultAt = -1; string scoreKey; bool newRecord;
        int tutorialStep; float tutorialT; readonly HashSet<EvType> tutorialSeen = new HashSet<EvType>();
        bool firstStepDone;

        void Start()
        {
            Services.EnsureBooted();
            db = GameDatabase.Instance;
            view = mode == ViewMode.Mode2D ? (GameViewBase)GetComponent<View2D>() : GetComponent<View3D>();
            hud = Hud.Create(UIRoot.Instance.Layer, mode == ViewMode.Mode2D);
            view.Setup(db, hud);
            if (AudioDirector.Instance != null) AudioDirector.Instance.Spatial3D = mode == ViewMode.Mode3D;
            if (InputRouter.Instance != null) InputRouter.Instance.PauseRequested += OnPauseRequested;
            if (XRBridge.Instance != null) { XRBridge.Instance.OnInterrupted += OnXRInterrupted; XRBridge.Instance.OnVRChanged += OnVRChanged; }
            NewGame();
        }

        void OnDestroy()
        {
            if (InputRouter.Instance != null) InputRouter.Instance.MouseCanStart = false;
            if (InputRouter.Instance != null) InputRouter.Instance.PauseRequested -= OnPauseRequested;
            if (XRBridge.Instance != null) { XRBridge.Instance.OnInterrupted -= OnXRInterrupted; XRBridge.Instance.OnVRChanged -= OnVRChanged; }
            if (hud != null) Destroy(hud.gameObject);
            if (UIRoot.Instance != null) UIRoot.Instance.menu.Hide();
        }

        void NewGame()
        {
            view.Clear();
            if (AudioDirector.Instance != null) AudioDirector.Instance.StopAllSfx();
            var s = SaveService.Settings;
            var diff = Session.tutorial ? Difficulty.Practice : Session.difficulty;
            int start = diff == Difficulty.Practice && !Session.tutorial ? Session.startArea : 0;
            sim = new Sim(db.tuning, db.AreaList(), diff, s.Assist, start, (uint)(20260 + start));
            sim.Endless = Session.tutorial;   // 操作練習は残機切れで終わらない（12/10 実ビルドの録画で、練習の途中でゲームオーバーになっていた）
            view.Begin(sim);
            scoreKey = SaveService.ScoreKey(mode, diff, s.Assist);
            hud.SetHigh(diff == Difficulty.Practice ? 0 : SaveService.HighScore(scoreKey));
            clock.Reset(); resultAt = -1; flow = Flow.Playing; newRecord = false; firstStepDone = false;
            PageState.Set("playing", mode == ViewMode.Mode3D);
            tutorialStep = 0; tutorialT = 0; tutorialSeen.Clear();
            UIRoot.Instance.menu.Hide();
            if (InputRouter.Instance != null) InputRouter.Instance.ReleaseAll();
            if (AudioDirector.Instance != null) { AudioDirector.Instance.AreaBgm = () => AreaBgm(sim.AreaIndex); AudioDirector.Instance.PlayJingleThenBgm("jingle_start", AreaBgm(sim.AreaIndex)); }
            hud.Message($"AREA {sim.AreaIndex + 1}", sim.Area.profile.nameJa + (Session.tutorial ? "\n操作練習：移動 → 対空 → 対地 の順にためしてください" : ""), 3f);
        }

        bool VR => XRBridge.Instance != null && XRBridge.Instance.IsVR;

        void Update()
        {
            var input = InputRouter.Instance; var set = SaveService.Settings;
            if (mode == ViewMode.Mode2D) hud.Layout2D(db.tuning.fieldW / db.tuning.fieldH); else hud.LayoutFull();
            float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            if (input != null) input.MouseCanStart = flow == Flow.Playing;   // 一時停止・結果のメニューをクリックしただけではマウス操作にしない
            if (flow == Flow.Playing)
            {
                if (input != null && input.PausePressed()) { Pause("一時停止"); }   // alloc-ok: 出来事（一時停止・結果・撃破など）の時だけ
                else
                {
                    // 10fps まで遊びの速さが落ちない（FrameClock、core-tests の motion で計測）
                    float step = sim.Dt; int steps = clock.Advance(dt, step, db.tuning.maxStepsPerFrame);
                    // マウスで遊ぶとき：自機（ゲーム画面の 0〜1）からカーソルへの向きを移動の入力にする（Core/MouseSteer）
                    if (input != null && input.MouseActive && !VR)
                    {
                        float smx = 0, smy = 0;
                        if (view is View3D v3)
                        {
                            // 3D は論理座標で寄せる（カーソルから空中の面へ光線を飛ばす）。盤面の外を指しているときは止まる
                            float fh = db.tuning.fieldH;
                            if (v3.ScreenToField(input.MousePos, out var fp)) MouseSteer.Dir(sim.Player.x / fh, sim.Player.y / fh, fp.x / fh, fp.y / fh, 1f, out smx, out smy);
                        }
                        else { var sn = view.HudNorm(sim.Player.x, sim.Player.y, true); var cn = hud.ScreenToGameNorm(input.MousePos); MouseSteer.Dir(sn.x, sn.y, cn.x, cn.y, hud.GameAspect, out smx, out smy); }
                        input.SetMouseSteer(new Vector2(smx, smy));
                    }
                    for (int k = 0; k < steps; k++)
                    {
                        // ヒットストップ：大きい撃破の直後は数ステップだけ論理を止める（全部が止まるので避けやすさは変わらない）
                        if (hitStop > 0) { view.Capture(); hitStop--; if (hitStop == 0) hitStopCool = Looks.HitStopCooldown; continue; }   // Capture で前回＝今回にして補間で揺れないようにする
                        if (hitStopCool > 0) hitStopCool--;
                        var f = input != null ? input.ReadGame(VR) : default;
                        view.Capture();
                        sim.Step(f);
                        firstStepDone = true;
                        foreach (var e in sim.Events) HandleEvent(e, f);   // alloc-ok: 出来事（一時停止・結果・撃破など）の時だけ
                        if (Session.tutorial) TutorialTick(f, step);
                    }
                    if (resultAt > 0 && Time.unscaledTime >= resultAt) ShowResult();   // alloc-ok: 出来事（一時停止・結果・撃破など）の時だけ
                }
            }
            view.Render(flow == Flow.Playing ? clock.Alpha(sim.Dt) : 1f, flow == Flow.Playing ? dt : 0f);
            hud.Tick(sim, set, VR, input != null && input.TouchActive && flow == Flow.Playing, Session.tutorial);
            hud.HideCenter(flow != Flow.Playing);
            // 3D は HUD が全面で下段と重なるので、操作説明は始めの 10 秒だけ
            hud.ShowHelp(flow == Flow.Playing && !VR && !(input != null && input.TouchActive) && (mode == ViewMode.Mode2D || sim.Frame < 600) ? (input != null && input.MouseActive ? "マウス: カーソルへ移動  左: 対空  右: 対地" : "Z: 対空  X: 対地  Esc: 一時停止（設定で変更可）") : "");
        }

        int hitStop, hitStopCool;

        void HandleEvent(in SimEvent e, InputFrame f)
        {
            view.OnEvent(e);
            if (hitStopCool == 0) { int hs = Looks.HitStopFrames(e.type, e.kind); if (hs > hitStop) hitStop = hs; }
            var audio = AudioDirector.Instance;
            bool air = e.type == EvType.AirKill || e.type == EvType.AirFire || e.type == EvType.HeavyHit || e.type == EvType.ShardBlock || e.type == EvType.PlayerHit || e.type == EvType.EnemyFire;
            if (audio != null) audio.PlayEvent(e, view.WorldPos(e.x, e.y, air));
            if (Session.tutorial) tutorialSeen.Add(e.type);
            switch (e.type)
            {
                case EvType.Score: hud.Popup(e.value, view.HudNorm(e.x, e.y, false)); break;
                case EvType.AreaStart: if (firstStepDone && sim.Frame > 2 && sim.Forts.Count == 0 && audio != null) audio.PlayBgm(AreaBgm(e.value)); if (firstStepDone && sim.Frame > 2) hud.Message($"AREA {e.value + 1}", db.areas[e.value].data.profile.nameJa, 2.5f); break;
                case EvType.LoopComplete: hud.Message($"{e.value} 周達成", "次の周回へ。敵の弾が少し速くなります", 3.5f); break;
                case EvType.FortressWarn: hud.Message("WARNING", "大型要塞 接近 — コアが開いた瞬間に対地攻撃", 3f); break;
                case EvType.FortressDestroyed: hud.Message("要塞撃破", "+" + e.value.ToString("N0"), 2.5f); break;
                case EvType.Extend: hud.Message("1UP", "残機が増えました", 2f); break;
                case EvType.BannerGet: hud.Message("1UP", "隠された旗を回収", 2f); break;
                case EvType.ObeliskReveal: hud.Message("", "地中から石柱が現れた — さらに爆撃で破壊", 2f); break;
                case EvType.PlayerHit:
                    if (XRBridge.Instance != null) { XRBridge.Instance.Pulse(true, 0.9f, 220); XRBridge.Instance.Pulse(false, 0.9f, 220); }
                    break;
                case EvType.Respawn: hud.Message("", "再出撃", 1.5f); if (InputRouter.Instance != null) InputRouter.Instance.ReleaseAll(); break;
                case EvType.GameOver: resultAt = Time.unscaledTime + 2.0f; break;
                case EvType.AirFire: if (VR && XRBridge.Instance != null) XRBridge.Instance.Pulse(!SaveService.Settings.leftHanded, 0.15f, 12); break;
                case EvType.GroundFire: if (VR && XRBridge.Instance != null) XRBridge.Instance.Pulse(SaveService.Settings.leftHanded, 0.3f, 25); break;
            }
        }

        /// <summary>エリアの地形で曲を選ぶ：水の多いエリア → 水辺、砂地が多いか 14 以降 → 砂丘・終盤、それ以外 → 通常。</summary>
        string AreaBgm(int area)
        {
            var p = db.areas[area].data.profile;
            if (p.desert >= 0.35f || area >= 13) return "bgm_dunes";   // 砂地の多いエリアと終盤（14〜16）
            if (p.lake || p.seaSide != 0 || p.rivers >= 2) return "bgm_water";
            return "bgm_play";
        }

        // ---- 一時停止・中断 ----
        void OnPauseRequested(string why) { if (flow == Flow.Playing) Pause(why); }
        void OnXRInterrupted() { if (flow == Flow.Playing) Pause("VR が中断されました"); }
        void OnVRChanged(bool vr)
        {
            if (mode == ViewMode.Mode2D && vr) { Pause("VR は 3D モードで遊べます"); }
        }

        void Pause(string reason)
        {
            flow = Flow.Paused;
            PageState.Set("paused", mode == ViewMode.Mode3D);
            if (AudioDirector.Instance != null) AudioDirector.Instance.PauseBgm(true);
            if (InputRouter.Instance != null) InputRouter.Instance.ReleaseAll();
            // 理由が見出しと同じ「一時停止」のときは繰り返さない（実ビルドの撮影で 2 行続いていた）
            var p = new MenuPage { title = "一時停止", header = () => (reason == "一時停止" ? "" : reason + "\n") + (InputRouter.Instance != null ? InputRouter.Instance.ActiveBindingSummary(VR) + "\n<size=18>ほかの操作方法は「設定 → 操作の割当」</size>" : ""), onCancel = Resume };
            p.Add(new MenuItem(() => "再開する", Resume));
            p.Add(new MenuItem(() => "設定", () => UIRoot.Instance.menu.Show(SettingsMenu.Build(VR, mode == ViewMode.Mode3D), true)));
            p.Add(new MenuItem(() => "視点: " + (SaveService.Settings.view3D == 0 ? "斜め見下ろし" : "コックピット"), null, d => { SaveService.Settings.view3D = 1 - SaveService.Settings.view3D; SaveService.SaveSettings(); }, () => mode == ViewMode.Mode3D));
            p.Add(new MenuItem(() => "視点リセット（今の向きを正面に）", () => Services.Instance.RecenterVR(), null, () => VR));
            p.Add(new MenuItem(() => "VR を終了する", () => XRBridge.Instance.ToggleVR(), null, () => VR));
            p.Add(new MenuItem(() => "最初からやり直す", NewGame));
            p.Add(new MenuItem(() => "タイトルへ戻る", ToTitle));
            UIRoot.Instance.menu.Show(p);
        }

        void Resume()
        {
            UIRoot.Instance.menu.Hide();
            if (AudioDirector.Instance != null) AudioDirector.Instance.PauseBgm(false);
            if (InputRouter.Instance != null) InputRouter.Instance.ReleaseAll();   // 押しっぱなしで突然動かない
            clock.Reset(); flow = Flow.Playing;
            PageState.Set("playing", mode == ViewMode.Mode3D);
        }

        void ToTitle() { if (AudioDirector.Instance != null) AudioDirector.Instance.PlayBgm(null); Services.LoadScene("Title"); }

        // ---- 結果 ----
        void ShowResult()
        {
            resultAt = -1; flow = Flow.Result;
            PageState.Set("result", mode == ViewMode.Mode3D);
            bool record = sim.Diff != Difficulty.Practice && !Session.tutorial;
            if (record) newRecord = SaveService.Submit(scoreKey, sim.Score);
            int best = record ? SaveService.HighScore(scoreKey) : 0;
            var p = new MenuPage
            {
                title = Session.tutorial ? "操作練習 おわり" : "GAME OVER",
                header = () => $"SCORE {sim.Score:N0}\n到達: AREA {sim.AreaIndex + 1}" + (sim.Loop > 0 ? $"（{sim.Loop + 1} 周目）" : "") +
                               (record ? (best > 0 ? $"\nハイスコア {best:N0}" + (newRecord ? "  <color=#ffd040>記録更新！</color>" : "") : "") : "\n（練習の得点は記録しません）") +
                               (SaveService.LastSaveFailed ? "\n※ この端末では記録を保存できませんでした" : ""),
                onCancel = ToTitle,
                lockSeconds = 1.0f,   // 撃つキーを連打したまま結果が出ても、得点を読む前に「リトライ」が選ばれないように
            };
            p.Add(new MenuItem(() => sim.Diff == Difficulty.Practice && !Session.tutorial ? $"同じエリア（{Session.startArea + 1}）に再挑戦" : "リトライ", NewGame));
            p.Add(new MenuItem(() => "タイトルへ戻る", ToTitle));
            UIRoot.Instance.menu.Show(p);
        }

        // ---- 操作練習（短いチュートリアル） ----
        int tutorialDevice = -1;
        void ShowTutorialStep()
        {
            var ir = InputRouter.Instance;
            tutorialDevice = ir != null ? ir.DeviceKind(VR) : -1;
            string text = tutorialStep < 3 ? (ir != null ? ir.TutorialStep(tutorialStep, VR) : "") : "照準が金色に点滅したら、その下に何かが埋まっている";
            hud.Message("操作練習 " + (tutorialStep + 1) + "/4", text, 99f);
        }
        void TutorialTick(InputFrame f, float dt)
        {
            tutorialT += dt;
            const int StepCount = 4;
            bool done = tutorialStep == 0 ? (Mathf.Abs(f.mx) + Mathf.Abs(f.my) > 0.5f && tutorialT > 1.5f)
                      : tutorialStep == 1 ? tutorialSeen.Contains(EvType.AirKill)
                      : tutorialStep == 2 ? tutorialSeen.Contains(EvType.GroundKill) || tutorialSeen.Contains(EvType.ObeliskReveal)
                      : tutorialT > 8f;
            if (tutorialT < 0.02f || done)
            {
                if (done) { tutorialStep++; tutorialT = 0; }
                if (tutorialStep >= StepCount) { resultAt = Time.unscaledTime + 0.5f; Session.tutorial = true; return; }
                ShowTutorialStep();   // alloc-ok: 練習の段階や入力機器が変わった時だけ
            }
            // 途中で操作方法が変わったら（キーボード→タッチなど）、その操作の言葉で出し直す
            else if (InputRouter.Instance != null && InputRouter.Instance.DeviceKind(VR) != tutorialDevice) ShowTutorialStep();   // alloc-ok: 練習の段階や入力機器が変わった時だけ
            // 「AREA 1」「再出撃」などの知らせで練習の文が上書きされたら、知らせが消えた時に出し直す（以前は消えたままだった）
            else if (!hud.MessageShowing) ShowTutorialStep();   // alloc-ok: 知らせが消えた時だけ
            if (tutorialSeen.Contains(EvType.PlayerHit)) tutorialSeen.Remove(EvType.PlayerHit);
        }
    }
}
