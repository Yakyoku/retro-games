// HUD：得点・ハイスコア・残機・エリア・武器状態・警告・得点表示・タッチボタン・VR の補助レーダー。
// 2D ではゲーム画面の外側の余白（横長なら左右、縦長なら上下）に置き、ゲーム画面の可視範囲を変えない。
using System.Collections.Generic;
using SkywardRuins.Core;
using UnityEngine;
using UnityEngine.UI;

namespace SkywardRuins
{
    public class Hud : MonoBehaviour
    {
        RectTransform root, gameRect, touchRoot, radar;
        PixelText score, hiNum;   // 得点・ハイスコアの数字はドット書体（2D のドット絵と揃える）
        Text hi, lives, area, weapons, message, sub, bindHelp;
        Image airBtn, gndBtn, stickBase, stickKnob, airFill, gndFill;
        readonly List<(Text t, float until, Vector2 at)> popups = new List<(Text, float, Vector2)>();
        readonly Stack<Text> popupPool = new Stack<Text>();
        Canvas rootCanvas;
        readonly List<Image> radarDots = new List<Image>();
        Image pauseBtn;
        float msgUntil; int hiScore;
        public RectTransform GameRect => gameRect;
        public RawImage gameImage;   // 2D の描画結果

        public static Hud Create(Transform parent, bool with2DView)
        {
            var rt = UIF.Rect("Hud", parent, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            // メニュー（起動時に作られる）より後ろに置く。後から作ると手前に描かれ、2D では不透明なゲーム画面が
            // 結果・一時停止のメニューを覆い隠していた（12/10 実ビルドの録画 tools/preview/ci/gameover2d-hidden-run48433810254.png）
            rt.SetAsFirstSibling();
            var h = rt.gameObject.AddComponent<Hud>(); h.root = rt; h.Build(with2DView); return h;
        }

        void Build(bool with2D)
        {
            gameRect = UIF.Rect("GameRect", root, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            if (with2D)
            {
                var gi = UIF.Rect("GameImage", gameRect, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
                gameImage = gi.gameObject.AddComponent<RawImage>(); gameImage.raycastTarget = false;
            }
            var top = UIF.Rect("Top", gameRect, new Vector2(0, 1), new Vector2(1, 1), new Vector2(0, -64), new Vector2(0, 0));
            score = Pix(top, 2.6f, UIF.Ink, "Score", 10, 9);   // ドット 2.6：幅 400 の狭い 2D 画面でも 9,999,990 と AREA が重ならない（tools/hud-fit.mjs）
            // HI は SCORE の下に（中央に置くと、狭い 2D 画面で SCORE・AREA と重なった。tools/hud-fit.mjs で確認）
            hi = UIF.Txt(top, "", 20, TextAnchor.UpperLeft, UIF.Accent, "Hi"); Pad(hi, 10, 36);   // 練習・記録なしの日本語の表示
            hiNum = Pix(top, 2.2f, UIF.Accent, "HiNum", 10, 38);
            area = UIF.Txt(top, "", 22, TextAnchor.UpperRight, UIF.Ink, "Area"); Pad(area, 10, 8);
            var bottom = UIF.Rect("Bottom", gameRect, new Vector2(0, 0), new Vector2(1, 0), new Vector2(0, 0), new Vector2(0, 56));
            lives = UIF.Txt(bottom, "", 24, TextAnchor.LowerLeft, UIF.Ink, "Lives"); Pad(lives, 10, 8);
            weapons = UIF.Txt(bottom, "", 20, TextAnchor.LowerRight, UIF.InkDim, "Weapons"); Pad(weapons, 10, 10);
            message = UIF.Txt(gameRect, "", 40, TextAnchor.MiddleCenter, UIF.Accent, "Message");
            message.rectTransform.anchorMin = new Vector2(0, 0.55f); message.rectTransform.anchorMax = new Vector2(1, 0.7f);
            sub = UIF.Txt(gameRect, "", 24, TextAnchor.UpperCenter, UIF.Ink, "Sub");
            sub.rectTransform.anchorMin = new Vector2(0.05f, 0.40f); sub.rectTransform.anchorMax = new Vector2(0.95f, 0.55f);
            // 影（右下だけ）から縁取り（四方）へ：12/12 実ビルドの 3D で SCORE（白）と明るい草地のコントラストが影ありでも明るい所で約 2.2:1 だった（tools/text-contrast.py）
            foreach (var t in new Graphic[] { score, hiNum, hi, area, lives, weapons, message, sub }) { var sh = t.gameObject.AddComponent<Outline>(); sh.effectDistance = new Vector2(2, -2); sh.effectColor = new Color(0, 0, 0, 0.85f); }
            bindHelp = UIF.Txt(root, "", 18, TextAnchor.LowerCenter, UIF.InkDim, "Help"); bindHelp.rectTransform.offsetMin = new Vector2(10, 6); bindHelp.rectTransform.offsetMax = new Vector2(-10, -6);
            { var sh = bindHelp.gameObject.AddComponent<Shadow>(); sh.effectDistance = new Vector2(1, -1); sh.effectColor = new Color(0, 0, 0, 0.8f); }   // 3D では地形の上に出るので影で読みやすく

            // タッチ操作の見た目（判定は InputRouter と同じ TouchLayout を使う）
            touchRoot = UIF.Rect("Touch", root, Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero);
            touchRoot.pivot = Vector2.zero;
            stickBase = Circle(touchRoot, new Color(1, 1, 1, 0.12f)); stickKnob = Circle(touchRoot, new Color(1, 1, 1, 0.35f));
            airBtn = Circle(touchRoot, new Color(0.35f, 0.85f, 1f, 0.30f)); gndBtn = Circle(touchRoot, new Color(1f, 0.65f, 0.25f, 0.30f));
            airFill = Circle(airBtn.transform, new Color(0.35f, 0.85f, 1f, 0.55f)); gndFill = Circle(gndBtn.transform, new Color(1f, 0.65f, 0.25f, 0.55f));
            var la = UIF.Txt(airBtn.transform, "対空", 30, TextAnchor.MiddleCenter, UIF.Ink, "L"); la.gameObject.AddComponent<Shadow>();
            var lg = UIF.Txt(gndBtn.transform, "対地", 30, TextAnchor.MiddleCenter, UIF.Ink, "L"); lg.gameObject.AddComponent<Shadow>();

            // 一時停止のボタン（丸に縦棒 2 本。文字は使わない）。VR 以外の遊んでいる間はいつも出す
            pauseBtn = Circle(root, new Color(1, 1, 1, 0.22f)); pauseBtn.raycastTarget = false;
            for (int i = 0; i < 2; i++) { var bar = UIF.Img(pauseBtn.transform, new Color(1, 1, 1, 0.85f), "Bar"); var br = bar.rectTransform; br.anchorMin = new Vector2(i == 0 ? 0.33f : 0.57f, 0.3f); br.anchorMax = new Vector2(i == 0 ? 0.43f : 0.67f, 0.7f); br.offsetMin = br.offsetMax = Vector2.zero; bar.raycastTarget = false; }

            radar = UIF.Rect("Radar", gameRect, new Vector2(0, 1), new Vector2(1, 1), new Vector2(0, -8), new Vector2(0, 0));
            UIF.Img(radar, new Color(0, 0, 0, 0.35f), "Bar");
            for (int i = 0; i < 16; i++) { var d = UIF.Img(radar, new Color(1f, 0.4f, 0.3f, 0.9f), "Dot"); d.rectTransform.anchorMin = d.rectTransform.anchorMax = new Vector2(0, 0.5f); d.rectTransform.sizeDelta = new Vector2(10, 8); radarDots.Add(d); }
        }

        static Image Circle(Transform p, Color c)
        {
            var im = UIF.Img(p, c, "Circle"); var db = GameDatabase.Instance;
            if (db != null && db.softCircle != null) im.sprite = Sprite.Create(db.softCircle, new Rect(0, 0, db.softCircle.width, db.softCircle.height), new Vector2(0.5f, 0.5f));
            im.rectTransform.anchorMin = im.rectTransform.anchorMax = new Vector2(0.5f, 0.5f);
            return im;
        }
        static PixelText Pix(Transform p, float dot, Color c, string name, float x, float y)
        {
            var rt = UIF.Rect(name, p, Vector2.zero, Vector2.one, new Vector2(x, y), new Vector2(-x, -y));
            var t = rt.gameObject.AddComponent<PixelText>(); t.dot = dot; t.color = c; t.raycastTarget = false; t.material = UIF.OnTop;
            return t;
        }
        static void Pad(Text t, float x, float y) { t.rectTransform.offsetMin = new Vector2(x, y); t.rectTransform.offsetMax = new Vector2(-x, -y); }

        public void SetHigh(int v) { hiScore = v; }

        // 操作説明の下端：2D はゲーム画面の外の帯（6）。3D は画面全体が HUD なので、残機と武器の 2 行（右下は照準の案内で最大 2 行・下から約 58）の上に出す
        // 値が変わった時だけ設定する（毎フレーム 2 回書き換えると、そのたびに文字とキャンバスの作り直しが走っていた）
        void HelpBottom(float y) { var o = new Vector2(10, y); if (bindHelp.rectTransform.offsetMin != o) bindHelp.rectTransform.offsetMin = o; }

        /// <summary>2D のゲーム画面の位置：論理画面の縦横比を保って safe-area 内に最大で置く（余白で画面形状の差を吸収）。</summary>
        public void Layout2D(float aspect)
        {
            var canvas = GetComponentInParent<Canvas>(); if (canvas == null) { TouchLayout.GameBottomPx = -1f; HelpBottom(6f); return; }
            var cr = ((RectTransform)canvas.transform).rect; var safe = Screen.safeArea; float sx = cr.width / Mathf.Max(1, Screen.width), sy = cr.height / Mathf.Max(1, Screen.height);
            float x0 = safe.xMin * sx, y0 = safe.yMin * sy, w = safe.width * sx, h = safe.height * sy;
            bool touch = InputRouter.Instance != null && InputRouter.Instance.TouchActive;
            // 縦持ちのタッチでは下にボタン用の帯を空ける。帯は対空ボタンの上端より上まで取り、指で自機を隠さない（tools/touch-layout.mjs で確認）
            float btnTop = (TouchLayout.AirButton.y + TouchLayout.ButtonRadius + 8f - safe.yMin) * sy;
            float reserve = touch && w < h ? Mathf.Max(h * 0.22f, btnTop) : 0f;
            // 一時停止のボタンを対空のすぐ上（ゲーム画面の外）に置けるよう帯を少し高くする。ゲーム画面が幅で決まり縦に余りがあって、縮まない時だけ（TouchLayout.PauseButton）
            if (touch && w < h)
            {
                float pTop = (TouchLayout.AirButton.y + TouchLayout.Unit * 1.62f + TouchLayout.PauseRadius + 8f - safe.yMin) * sy;
                if (pTop > reserve && h - pTop >= Mathf.Min(w / aspect, h - reserve)) reserve = pTop;
            }
            // キーボード操作では、画面下の操作説明（18px）の帯をゲーム画面の外に空ける（CI の実機撮影で、説明が残機・武器の表示と重なっていた）
            float helpH = touch ? 0f : 26f;
            float gh = h - reserve - helpH, gw = gh * aspect;
            if (gw > w) { gw = w; gh = gw / aspect; }
            float cx = x0 + w / 2;
            if (touch && w >= h)
            {
                // 横持ちのタッチでは、ゲーム画面の右端が爆弾ボタンにかかるなら左へ寄せ、それでもかかるなら縮める
                float right = (TouchLayout.GroundButton.x - TouchLayout.ButtonRadius - 8f) * sx;
                float left = cx - gw / 2;
                if (left + gw > right) { left = Mathf.Max(x0, right - gw); if (left + gw > right) { gw = Mathf.Max(1f, right - left); gh = gw / aspect; } cx = left + gw / 2; }
            }
            gameRect.anchorMin = gameRect.anchorMax = new Vector2(0, 0); gameRect.pivot = new Vector2(0.5f, 0.5f);
            gameRect.sizeDelta = new Vector2(gw, gh);
            float cy = y0 + reserve + helpH + (h - reserve - helpH) / 2;
            gameRect.anchoredPosition = new Vector2(cx, cy);
            TouchLayout.GameBottomPx = touch && w < h ? (cy - gh / 2) / Mathf.Max(0.0001f, sy) : -1f;   // 一時停止のボタンをゲーム画面の下の帯へ置けるか（TouchLayout.PauseButton）
            // 縦長の画面ではゲーム画面が上下中央に来て下に隙間ができるので、操作説明はゲーム画面のすぐ下に付ける（12/10 の撮影で画面の最下端に離れていた）
            HelpBottom(touch ? 6f : Mathf.Max(6f, cy - gh / 2 - helpH + 4f));
        }
        /// <summary>3D / VR では HUD を全面に。</summary>
        public void LayoutFull() { TouchLayout.GameBottomPx = -1f; HelpBottom(66f); gameRect.anchorMin = Vector2.zero; gameRect.anchorMax = Vector2.one; gameRect.offsetMin = gameRect.offsetMax = Vector2.zero; gameRect.sizeDelta = Vector2.zero; gameRect.anchoredPosition = Vector2.zero; }

        /// <summary>画面の画素（左下原点）を、ゲーム画面の 0〜1 に直す（HudNorm と同じ尺度。マウスで自機を寄せるのに使う）。</summary>
        public Vector2 ScreenToGameNorm(Vector2 screen)
        {
            if (rootCanvas == null) rootCanvas = GetComponentInParent<Canvas>();   // alloc-ok: 最初の 1 回だけ探して覚える
            var cam = rootCanvas != null && rootCanvas.renderMode != RenderMode.ScreenSpaceOverlay ? rootCanvas.worldCamera : null;
            RectTransformUtility.ScreenPointToLocalPointInRectangle(gameRect, screen, cam, out var local);
            var r = gameRect.rect; return new Vector2((local.x - r.xMin) / Mathf.Max(1, r.width), (local.y - r.yMin) / Mathf.Max(1, r.height));
        }
        /// <summary>ゲーム画面の幅 ÷ 高さ。</summary>
        public float GameAspect { get { var r = gameRect.rect; return r.height > 1 ? r.width / r.height : 1f; } }
        public bool MessageShowing => Time.unscaledTime <= msgUntil;
        public void Message(string m, string s = "", float seconds = 2.5f) { message.text = m; sub.text = s; msgUntil = Time.unscaledTime + seconds; }

        public void Popup(int pts, Vector2 normPos)
        {
            // 撃破のたびに GameObject を作って壊すと、GC とキャンバスの作り直しで引っかかるので使い回す
            Text t;
            if (popupPool.Count > 0) { t = popupPool.Pop(); t.gameObject.SetActive(true); t.enabled = message.enabled; }
            else
            {
                t = UIF.Txt(gameRect, "", 22, TextAnchor.MiddleCenter, UIF.Ink, "Pop");
                t.gameObject.AddComponent<Shadow>().effectColor = Color.black;
                t.rectTransform.sizeDelta = new Vector2(160, 40);
            }
            bool big = pts >= 1000;
            t.text = pts.ToString(); t.fontSize = big ? 30 : 22; t.color = big ? UIF.Accent : UIF.Ink;
            var rt = t.rectTransform; rt.anchorMin = rt.anchorMax = normPos; rt.SetAsLastSibling();
            popups.Add((t, Time.unscaledTime + 0.9f, normPos));
        }

        int cScore = int.MinValue, cHi = int.MinValue, cArea = int.MinValue, cLives = int.MinValue, cWeapons = -1;
        /// <summary>シーンや表示モードが切り替わったときに HUD の文字を必ず作り直させる。</summary>
        public void InvalidateText() { cScore = cHi = cArea = cLives = int.MinValue; cWeapons = -1; }

        public void Tick(Sim sim, Settings s, bool vr, bool showTouch, bool tutorial)
        {
            if (sim == null) return;
            int hs = Mathf.Max(hiScore, sim.Score);
            // WebGL では毎フレームの文字列生成が GC の引っかかりになるので、表示内容が変わったときだけ作り直す
            if (sim.Score != cScore) { cScore = sim.Score; score.Text = "SCORE " + sim.Score.ToString("N0", System.Globalization.CultureInfo.InvariantCulture); }   // alloc-ok: 値が変わった時だけ
            int hiKey = tutorial ? -1 : (Session.difficulty == Difficulty.Practice ? -2 : hs);
            if (hiKey != cHi) { cHi = hiKey; bool num = !tutorial && hiKey != -2; hi.text = num ? "" : (tutorial ? "操作練習" : "練習（記録なし）"); hiNum.Text = num ? "HI " + hs.ToString("N0", System.Globalization.CultureInfo.InvariantCulture) : ""; }   // alloc-ok: 値が変わった時だけ
            int areaKey = sim.AreaIndex * 1000 + sim.Loop;
            if (areaKey != cArea) { cArea = areaKey; area.text = $"AREA {sim.AreaIndex + 1}/16\n<size=18>{sim.Area.profile.nameJa}" + (sim.Loop > 0 ? $"  周回 {sim.Loop + 1}" : "") + "</size>"; }   // alloc-ok: 値が変わった時だけ
            if (sim.Lives != cLives) { cLives = sim.Lives; lives.text = "残機 " + (sim.Lives <= 3 ? new string('▲', Mathf.Max(0, sim.Lives)) : $"▲×{sim.Lives}"); }   // 4 機以上は ▲×N（右下の小行と重ならない幅）   // alloc-ok: 値が変わった時だけ
            int wKey = (sim.AirCooldown <= 0 ? 1 : 0) | (sim.GroundCooldown <= 0 ? 2 : 0) | (sim.SightHint ? 4 : 0) | (s.autoAir ? 8 : 0) | (s.holdAutoBomb ? 16 : 0);
            if (wKey != cWeapons)
            {
                cWeapons = wKey;
                string air = (wKey & 1) != 0 ? "対空 ●" : "対空 ○", gnd = (wKey & 2) != 0 ? "対地 ●" : "対地 ○";   // alloc-ok: 武器の状態が変わった時だけ
                string assist = (s.autoAir ? "自動連射" : "") + (s.autoAir && s.holdAutoBomb ? " " : "") + (s.holdAutoBomb ? "長押し爆撃" : "");   // alloc-ok: 武器の状態が変わった時だけ
                // 照準反応と支援の表示は上の小さな行に（1 行だと残機と重なった）
                string extra = (sim.SightHint ? "<color=#ffd040>照準反応</color>" : "") + (sim.SightHint && assist.Length > 0 ? " " : "") + (assist.Length > 0 ? "<size=16>" + assist + "</size>" : "");   // alloc-ok: 武器の状態が変わった時だけ
                weapons.text = (sim.SightHint || assist.Length > 0 ? extra + "\n" : "") + air + "  " + gnd;   // alloc-ok: 武器の状態が変わった時だけ
            }
            if (Time.unscaledTime > msgUntil) { message.text = ""; sub.text = ""; }
            for (int i = popups.Count - 1; i >= 0; i--)
            {
                var p = popups[i]; float left = p.until - Time.unscaledTime;
                if (left <= 0) { p.t.gameObject.SetActive(false); popupPool.Push(p.t); popups.RemoveAt(i); continue; }
                p.t.rectTransform.anchorMin = p.t.rectTransform.anchorMax = p.at + new Vector2(0, (0.9f - left) * 0.03f);
                var c = p.t.color; c.a = Mathf.Clamp01(left * 3); p.t.color = c;
            }
            // タッチ UI
            var inp = InputRouter.Instance;
            touchRoot.gameObject.SetActive(showTouch && !vr);
            pauseBtn.gameObject.SetActive(!vr && message.enabled);   // 一時停止・結果の間は HideCenter で message が隠れるので一緒に隠す
            if (!vr && message.enabled)
            {
                if (rootCanvas == null) rootCanvas = GetComponentInParent<Canvas>();   // alloc-ok: 最初の 1 回だけ探して覚える
                float kp = rootCanvas != null ? ((RectTransform)rootCanvas.transform).rect.width / Mathf.Max(1, Screen.width) : 1f;
                Place(pauseBtn, TouchLayout.PauseButton * kp, TouchLayout.PauseRadius * 2 * kp);
            }
            if (showTouch && !vr && inp != null)
            {
                if (rootCanvas == null) rootCanvas = GetComponentInParent<Canvas>();   // alloc-ok: 最初の 1 回だけ探して覚える
                var canvas = rootCanvas; float k = canvas != null ? ((RectTransform)canvas.transform).rect.width / Mathf.Max(1, Screen.width) : 1f;
                float r = TouchLayout.ButtonRadius * k;
                Place(airBtn, TouchLayout.AirButton * k, r * 2); Place(gndBtn, TouchLayout.GroundButton * k, r * 2);
                airFill.rectTransform.sizeDelta = Vector2.one * r * 2 * (inp.TouchAir ? 1f : 0.6f);
                gndFill.rectTransform.sizeDelta = Vector2.one * r * 2 * (inp.TouchGround ? 1f : 0.6f);
                stickBase.gameObject.SetActive(inp.StickHeld); stickKnob.gameObject.SetActive(inp.StickHeld);
                if (inp.StickHeld) { Place(stickBase, inp.StickOrigin * k, TouchLayout.Unit * 1.8f * k); var d = Vector2.ClampMagnitude(inp.StickPos - inp.StickOrigin, TouchLayout.Unit * 0.9f); Place(stickKnob, (inp.StickOrigin + d) * k, TouchLayout.Unit * 0.9f * k); }
            }
            // 補助レーダー：画面上端の外から来る空中敵の横位置
            radar.gameObject.SetActive(vr && s.radar);
            if (vr && s.radar)
            {
                int n = 0;
                foreach (var a in sim.Air) { if (n >= radarDots.Count) break; if (a.pos.y < sim.T.fieldH - 20) continue; var d = radarDots[n++]; d.gameObject.SetActive(true); d.rectTransform.anchorMin = d.rectTransform.anchorMax = new Vector2(Mathf.Clamp01(a.pos.x / sim.T.fieldW), 0.5f); }
                for (; n < radarDots.Count; n++) radarDots[n].gameObject.SetActive(false);
            }
        }
        static void Place(Image im, Vector2 canvasPos, float size) { var rt = im.rectTransform; rt.anchorMin = rt.anchorMax = Vector2.zero; rt.anchoredPosition = canvasPos; rt.sizeDelta = new Vector2(size, size); }

        public void ShowHelp(string s) { bindHelp.text = s; }
        /// <summary>一時停止・結果のメニューを出している間は、画面中央の知らせ（AREA・WARNING など）と得点の表示を隠す
        /// （スマホ縦の 3D の実ビルド撮影で「AREA 1 緑の門」が一時停止のメニューの行に重なっていた）。</summary>
        public void HideCenter(bool hide)
        {
            if (message.enabled == !hide) return;
            message.enabled = !hide; sub.enabled = !hide;
            foreach (var p in popups) p.t.enabled = !hide;
        }
    }
}
