// タイトル：作品名・制作注記（常時表示）・モード／難易度／練習エリア・設定・ハイスコア・VR 開始。
// 背景は 3D 盤面でボットが遊ぶデモ（音なし）。VR 中はメニューと注記を立体空間のキャンバスに出す。
using SkywardRuins.Core;
using UnityEngine;
using UnityEngine.UI;

namespace SkywardRuins
{
    public class TitleController : MonoBehaviour
    {
        GameDatabase db; View3D demo; Sim demoSim; float acc; RectTransform titleRoot; Text notice, vrStatus;
        Text logo, sub; RectTransform noteBg, subBg; bool wide, low; RectTransform card; Image cardImg; Text cardName, cardRole, cardLore; int cardIdx = -1; float cardT;
        Rng botRng = new Rng(11);
        static Settings S => SaveService.Settings;
        bool VR => XRBridge.Instance != null && XRBridge.Instance.IsVR;

        void Start()
        {
            Services.EnsureBooted();
            PageState.Set("title", true);
            db = GameDatabase.Instance;
            demo = GetComponent<View3D>();
            if (demo != null) { demo.Attract = true; demo.Setup(db, null); NewDemo(); }
            BuildTitle();
            BuildCard();
            ShowMain();
            if (AudioDirector.Instance != null) { AudioDirector.Instance.Spatial3D = false; AudioDirector.Instance.PlayBgm(null); }
            if (XRBridge.Instance != null) XRBridge.Instance.OnVRChanged += OnVR;
        }
        void OnDestroy()
        {
            if (XRBridge.Instance != null) XRBridge.Instance.OnVRChanged -= OnVR;
            if (titleRoot != null) Destroy(titleRoot.gameObject);
            if (card != null) Destroy(card.gameObject);
            if (vrStatus != null) Destroy(vrStatus.gameObject);   // UIRoot の下へ移しているので、消さないとゲーム中も「VR を開始しています…」が残り、タイトルに戻るたびに増える（偽 WebXR の撮影で発見）
            if (UIRoot.Instance != null) { UIRoot.Instance.menu.Hide(); UIRoot.Instance.menu.SetAnchorY(0.5f); }   // ゲーム中の一時停止メニューは中央に
        }
        void OnVR(bool vr) { vrWaitUntil = 0; if (vr) vrStatus.text = ""; ShowMain(); }

        void NewDemo() { demoSim = new Sim(db.tuning, db.AreaList(), Difficulty.Easy, new AssistSettings { autoAir = true }, 0, 4242); demo.Begin(demoSim); }

        void BuildTitle()
        {
            var layer = UIRoot.Instance.Layer;
            titleRoot = UIF.Rect("TitleHeader", layer, new Vector2(0, 0.66f), new Vector2(1, 1), Vector2.zero, Vector2.zero);
            logo = UIF.Txt(titleRoot, "SKYWARD RUINS", 72, TextAnchor.MiddleCenter, new Color(0.95f, 0.96f, 1f), "Logo");
            logo.rectTransform.anchorMin = new Vector2(0, 0.42f); logo.fontStyle = FontStyle.Bold;
            logo.rectTransform.offsetMin = new Vector2(24, 0); logo.rectTransform.offsetMax = new Vector2(-24, 0);   // 左右に余白：スマホ縦（375×667）の実ビルド撮影で、文字の縁取りが画面の端に付いていた（最適サイズは枠の幅で決まる）
            logo.resizeTextForBestFit = true; logo.resizeTextMinSize = 30; logo.resizeTextMaxSize = 72; logo.verticalOverflow = VerticalWrapMode.Truncate;
            var sh = logo.gameObject.AddComponent<Outline>(); sh.effectColor = new Color(0.1f, 0.15f, 0.25f, 0.9f); sh.effectDistance = new Vector2(3, -3);
            // 副題の下に半透明の黒い帯：実ビルドのスマホ縦で、黄色（輝度 0.67）と動く森の背景（中央 0.24・明るい所 0.30）のコントラストが約 2.1〜2.5:1 しかなく、
            // 小さい文字の目安 4.5:1 に届かなかった（tools/text-contrast.py）。合成は Linear なので帯の下の明るさは (1-α) 倍：明るい所 0.30 を 4.5:1 にするには α 0.63 以上 → 0.72（約 5.4:1）
            subBg = UIF.Rect("SubBox", titleRoot, new Vector2(0.03f, 0.21f), new Vector2(0.97f, 0.42f), Vector2.zero, Vector2.zero);
            UIF.Img(subBg, new Color(0, 0, 0, 0.72f), "Bg");
            sub = UIF.Txt(subBg, SubLine, 24, TextAnchor.MiddleCenter, UIF.Accent, "Sub");
            sub.rectTransform.offsetMin = new Vector2(8, 2); sub.rectTransform.offsetMax = new Vector2(-8, -2);
            sub.resizeTextForBestFit = true; sub.resizeTextMinSize = 14; sub.resizeTextMaxSize = 24; sub.verticalOverflow = VerticalWrapMode.Truncate;   // 横長の 2 段組で幅が狭くなっても注記に重ならない
            sub.gameObject.AddComponent<Shadow>().effectColor = Color.black;
            // 制作注記：ゲーム開始前に常時読める位置（作品名の下）。十分な大きさとコントラスト、折り返しで欠けない
            noteBg = UIF.Rect("NoticeBox", titleRoot, new Vector2(0.03f, 0f), new Vector2(0.97f, 0.20f), Vector2.zero, Vector2.zero);
            UIF.Img(noteBg, new Color(0, 0, 0, 0.62f), "Bg");
            notice = UIF.Txt(noteBg, Services.Notice, 26, TextAnchor.MiddleCenter, Color.white, "Notice");
            notice.resizeTextForBestFit = true; notice.resizeTextMinSize = 18; notice.resizeTextMaxSize = 28;
            notice.rectTransform.offsetMin = new Vector2(12, 4); notice.rectTransform.offsetMax = new Vector2(-12, -4);
            vrStatus = UIF.Txt(layer, "", 20, TextAnchor.LowerCenter, UIF.InkDim, "VrStatus");
            { var o = vrStatus.gameObject.AddComponent<Outline>(); o.effectColor = new Color(0, 0, 0, 0.9f); o.effectDistance = new Vector2(2, -2); }   // 地形の上に直接出る（影なしでは明るい草地でコントラスト約 2:1）
            vrStatus.rectTransform.anchorMax = new Vector2(1, 0.06f); vrStatus.transform.SetParent(titleRoot.parent, false);
        }

        // 守り手の紹介（web/bestiary.json と同じ内容。tools/ref-check.py で一致を確認）
        static readonly (string sprite, string name, string role, string lore)[] Cast =
        {
            ("player", "スカイワード", "自機", "遺跡の空へ最後に飛び立った銀の偵察機。空には光弾、地上には爆弾。二つの武器を同時に使える唯一の機体。"),
            ("dart", "ヤジリ", "空・編隊で直進", "遺跡の守り手のなかでいちばん数が多い見張り役。横一列で降りてきて、少しだけ自機のほうへ寄る。"),
            ("arc", "ワカン", "空・旋回", "切れ目のある輪の守り手。輪を回しながら弧を描き、空へ帰っていく。旋回の途中で一度だけ撃つことがある。"),
            ("seeker", "ヒトミ", "空・接近", "眼がいちばん大きい菱形の守り手。じっと見つめて曲がってくるが、曲がれるのは少しの間だけ。"),
            ("crosser", "ヨコギリ", "空・横切り", "画面の横から横切る細長い守り手。真ん中で眼を光らせたら、1 発撃ってくる合図。"),
            ("sniper", "ジュウジ", "空・狙い撃ち", "十字の腕を持つ射手。止まって眼を光らせ、3 方向に撃ったらすぐに上へ逃げる。"),
            ("heavy", "ヤツカド", "空・強化", "八角の装甲に包まれた守り手の隊長。5 発当てないと倒れない。まばたきの間に弾を撃つ。"),
            ("shard", "シャード", "空・壊せない", "古い神殿の扉のかけら。回りながら漂い、光弾をはね返す。よけて進もう。"),
            ("obelisk", "オベリスク", "地中・隠し", "地面の下に眠る石柱。照準が金色に点滅したら、その下を爆撃。2 発目と 3 発目でくずれる。"),
            ("banner", "空の旗", "地上・隠し", "どこかの草むらに隠された旗。爆撃で見つけて近づくと、機体が 1 機増える。"),
            ("core", "遺跡の心臓（大型要塞）", "地上・要塞", "六角の基壇に眠る虹彩のコア。開いた一瞬にだけ爆撃が届く。外周の砲台を先に減らすと楽になる。")
        };
        const float CardSeconds = 4f;
        // メニューは作品名・制作注記（画面の上 34%）の少し下に吊るし、下は「VR の状態」行（下 7%）の上まで
        const float MenuTop = 0.645f, MenuBottom = 0.07f;
        // 2 段組にならない横長（4:3・iPad 横 1180×820 など）は、作品名の帯を上 34%→26% に詰めてメニューを上げる（low）。
        // 1 段組の 0.645 では 4:3・iPad 横でタイトルのメニューが 7 行のうち 3 行ずつしか見えなかった（tools/title-card.mjs）
        const float LowHeaderBottom = 0.74f, LowMenuTop = 0.725f;
        float TopNow => low ? LowMenuTop : MenuTop;
        enum CardMode { Hidden, Full, Side, Strip, Column }
        const float WideHeaderH = 250, MenuW = 700;
        const string SubLine = "空の遺跡 — 対空と対地を撃ち分ける縦スクロール・シューティング", SubWide = "空の遺跡 — 対空と対地を撃ち分ける\n縦スクロール・シューティング";
        // 2 段組のメニューの幅：左の段に 352 を残せる範囲で 584〜700。16:10（キャンバス 960×600）は幅 700 だと左の段が 236 しか残らず
        // 2 段組にならなかった → 1 段組でメニューが 7 行のうち 3 行ずつ・カードも出なかった（実ビルドの撮影）。584 は縦持ちと同じ幅で、行の文字は収まる
        static float WideMenuW(float pw) => Mathf.Clamp(pw - 24 - 352, 584, MenuW);
        CardMode cardMode = (CardMode)(-1); Vector3 cardKey = new Vector3(-1, -1, -1);

        void BuildCard()
        {
            // 画面の空きに合わせて形を変える：横に広い→左に縦長カード（説明つき）／16:9→左に小さいカード（絵と名前）／縦長→メニューの下に横長の帯
            card = UIF.Rect("GuardianCard", UIRoot.Instance.Layer, Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero);
            UIF.Img(card, new Color(0.03f, 0.06f, 0.12f, 0.72f), "Bg");
            var ir = UIF.Rect("Pic", card, Vector2.zero, Vector2.zero, Vector2.zero, Vector2.zero);
            cardImg = ir.gameObject.AddComponent<Image>(); cardImg.preserveAspect = true; cardImg.material = UIF.OnTop;
            cardName = UIF.Txt(card, "", 28, TextAnchor.UpperCenter, UIF.Accent, "Name");
            cardName.gameObject.AddComponent<Shadow>().effectColor = Color.black;
            cardRole = UIF.Txt(card, "", 18, TextAnchor.UpperCenter, UIF.InkDim, "Role");
            cardLore = UIF.Txt(card, "", 19, TextAnchor.UpperLeft, UIF.Ink, "Lore");
            cardLore.verticalOverflow = VerticalWrapMode.Truncate; cardLore.resizeTextForBestFit = true; cardLore.resizeTextMinSize = 14; cardLore.resizeTextMaxSize = 19;
            foreach (var g in card.GetComponentsInChildren<Graphic>()) g.raycastTarget = false;
        }

        // 親（左下原点）の中での矩形を、上端からの距離で置く
        static void Place(RectTransform r, float x, float top, float w, float h, float parentH)
        { r.anchorMin = r.anchorMax = new Vector2(0, 1); r.pivot = new Vector2(0, 1); r.anchoredPosition = new Vector2(x, -top); r.sizeDelta = new Vector2(w, h); }

        void LayoutCard(CardMode m, float pw, float ph, float room, float freeBelow, float menuBottom, float menuH)
        {
            card.gameObject.SetActive(m != CardMode.Hidden);
            if (m == CardMode.Hidden) return;
            card.anchorMin = card.anchorMax = Vector2.zero; card.pivot = Vector2.zero;
            float w, h, topY = ph * TopNow;   // 横のカードはメニューの上端にそろえる（作品名・制作注記にかからない）
            if (m == CardMode.Full) { w = 300; h = 330; card.anchoredPosition = new Vector2((room - w) * 0.5f, topY - h); }
            else if (m == CardMode.Side) { w = Mathf.Min(170, room - 12); h = 200; card.anchoredPosition = new Vector2((room - w) * 0.5f, topY - h); }
            else if (m == CardMode.Strip) { w = Mathf.Min(660, pw - 32); h = Mathf.Min(150, freeBelow - 12); card.anchoredPosition = new Vector2((pw - w) * 0.5f, menuBottom - 6 - h); }
            else { float colW = pw - WideMenuW(pw) - 24; w = Mathf.Min(300, colW - 16); h = Mathf.Min(330, ph - WideHeaderH - 24 - ph * MenuBottom); card.anchoredPosition = new Vector2(8 + (colW - w) * 0.5f, ph - WideHeaderH - 16 - h); }
            card.sizeDelta = new Vector2(w, h);
            var pic = (RectTransform)cardImg.transform;
            bool lore = m == CardMode.Full || m == CardMode.Strip || (m == CardMode.Column && h >= 250);
            cardLore.gameObject.SetActive(lore);
            if (m == CardMode.Strip)
            {
                float s = Mathf.Min(96, h - 24);
                Place(pic, 14, (h - s) * 0.5f, s, s, h);
                float tx = 14 + s + 14, tw = w - tx - 12;
                cardName.alignment = TextAnchor.UpperLeft; cardRole.alignment = TextAnchor.UpperLeft;
                Place((RectTransform)cardName.transform, tx, 10, tw * 0.5f, 36, h);
                Place((RectTransform)cardRole.transform, tx + tw * 0.5f, 16, tw * 0.5f, 26, h);
                Place((RectTransform)cardLore.transform, tx, 48, tw, h - 56, h);
            }
            else
            {
                float s = m == CardMode.Side ? 88 : 96;
                Place(pic, (w - s) * 0.5f, 12, s, s, h);
                cardName.alignment = TextAnchor.UpperCenter; cardRole.alignment = TextAnchor.UpperCenter;
                Place((RectTransform)cardName.transform, 6, s + 18, w - 12, 36, h);
                Place((RectTransform)cardRole.transform, 6, s + 54, w - 12, 44, h);
                if (lore) Place((RectTransform)cardLore.transform, 16, s + 86, w - 32, h - s - 96, h);
            }
        }

        void TickCard(float dt)
        {
            if (card == null || UIRoot.Instance == null) return;
            var parent = (RectTransform)card.parent;
            float pw = parent.rect.width, ph = parent.rect.height;
            var panel = UIRoot.Instance.menu.Panel;
            float menuW = panel != null ? panel.rect.width : Mathf.Min(700, pw - 16), menuH = panel != null ? panel.rect.height : 0;
            // 横長（16:9 など）は 2 段組：左に作品名・制作注記・守り手紹介、右にメニューを縦いっぱいに
            bool w2 = !VR && pw >= ph * 1.45f && pw - WideMenuW(pw) - 24 >= 330;
            // low：ほぼ正方形（縦横比 1.05 未満）は注記が 2 行に折れて詰めた帯からはみ出すので詰めない
            if (w2 != wide || new Vector2(pw, ph) != new Vector2(cardKey.x, cardKey.y)) { wide = w2; low = !VR && !w2 && pw >= ph * 1.05f; ApplyHeader(pw); ApplyMenuAnchor(); menuH = panel != null ? panel.rect.height : 0; }
            float room = (pw - menuW) * 0.5f;
            float menuBottom = ph * TopNow - menuH;               // メニューの下端（親の下から）。メニューは上端を MenuTop に吊るす
            float freeBelow = menuBottom - ph * MenuBottom;         // 下の「VR の状態」行のぶんを空ける
            var m = wide ? (ph - WideHeaderH - 24 - ph * MenuBottom >= 200 ? CardMode.Column : CardMode.Hidden)
                  : room >= 324 && ph * (TopNow - MenuBottom) >= 330 ? CardMode.Full : room >= 150 && ph * (TopNow - MenuBottom) >= 210 ? CardMode.Side : freeBelow >= 110 ? CardMode.Strip : CardMode.Hidden;
            // 位置の設定はキャンバスの作り直しを招くので、画面やメニューの大きさが変わったときだけ
            var key = new Vector3(pw, ph, menuH);
            if (m != cardMode || key != cardKey) { LayoutCard(m, pw, ph, room, freeBelow, menuBottom, menuH); cardMode = m; cardKey = key; }
            if (m == CardMode.Hidden) return;
            cardT -= dt;
            if (cardIdx < 0 || cardT <= 0)
            {
                cardIdx = (cardIdx + 1) % Cast.Length; cardT = CardSeconds;
                var c = Cast[cardIdx];
                cardName.text = c.name; cardRole.text = c.role; cardLore.text = c.lore;
            }
            var ss = db.Sprite(Cast[cardIdx].sprite);
            if (ss != null && ss.frames.Length > 0) { int f = (int)(Time.unscaledTime * Mathf.Max(ss.fps, 1)) % ss.frames.Length; if (cardImg.sprite != ss.frames[f]) cardImg.sprite = ss.frames[f]; if (!cardImg.enabled) cardImg.enabled = true; }
            else if (cardImg.enabled) cardImg.enabled = false;
        }

        void ApplyHeader(float pw)
        {
            if (titleRoot == null) return;
            if (wide)
            {
                titleRoot.anchorMin = titleRoot.anchorMax = new Vector2(0, 1); titleRoot.pivot = new Vector2(0, 1);
                titleRoot.anchoredPosition = new Vector2(8, -8); titleRoot.sizeDelta = new Vector2(pw - WideMenuW(pw) - 24 - 8, WideHeaderH);
            }
            else
            {
                titleRoot.anchorMin = new Vector2(0, low ? LowHeaderBottom : 0.66f); titleRoot.anchorMax = Vector2.one; titleRoot.pivot = new Vector2(0.5f, 0.5f);
                titleRoot.offsetMin = titleRoot.offsetMax = Vector2.zero;
            }
            // 2 段組の左の段は 16:10 で幅 344 しかなく、実ビルド（run 48803104600）で副題が最小 14 でも収まらず「…シュー」で切れ、
            // 制作注記は 3 行目に「た。」だけが出ていた → 2 段組では作品名の帯を縮めて副題・注記の帯を高くし、決めた位置で 2 行に折る（tools/title-wrap.py で幅を確認）
            float logoB = wide ? 0.52f : 0.42f, subB = wide ? 0.30f : 0.21f, noteT = wide ? 0.29f : 0.20f;
            logo.rectTransform.anchorMin = new Vector2(0, logoB);
            subBg.anchorMin = new Vector2(0.03f, subB); subBg.anchorMax = new Vector2(0.97f, logoB - 0.01f);
            sub.text = wide ? SubWide : SubLine;
            noteBg.anchorMin = new Vector2(0.03f, wide ? 0.02f : 0f); noteBg.anchorMax = new Vector2(0.97f, noteT);
            notice.text = wide ? Services.NoticeTwoLines : Services.Notice; notice.resizeTextMinSize = wide ? 15 : 18;
        }

        void ApplyMenuAnchor()
        {
            var menu = UIRoot.Instance.menu; var parent = menu.Panel != null ? menu.Panel.parent as RectTransform : null;
            float pw = parent != null ? parent.rect.width : 600;
            if (wide) { float mw = WideMenuW(pw); menu.SetTopAnchor(0.985f, MenuBottom, pw * 0.5f - 8 - mw * 0.5f, mw); }
            else menu.SetTopAnchor(TopNow, MenuBottom);
        }

        static readonly string[] DiffNames = { "標準（3 機）", "やさしい（5 機・敵弾 70%）", "練習（エリア選択・記録なし）" };

        void ShowMain()
        {
            var menu = UIRoot.Instance.menu;
            ApplyMenuAnchor();
            var p = new MenuPage { title = "" };
            p.Add(new MenuItem(() => "2D アーケードで遊ぶ", () => StartGame(ViewMode.Mode2D, false), null, () => !VR));
            p.Add(new MenuItem(() => VR ? "VR で遊ぶ（3D）" : "3D で遊ぶ", () => StartGame(ViewMode.Mode3D, false)));
            p.Add(new MenuItem(() => "難易度  " + DiffNames[S.difficulty], () => Cycle(1), Cycle));
            p.Add(new MenuItem(() => $"練習エリア  {S.practiceArea + 1}：{db.areas[S.practiceArea].data.profile.nameJa}", null, d => { S.practiceArea = (S.practiceArea + d + 16) % 16; SaveService.SaveSettings(); }, () => S.difficulty == 2));
            p.Add(new MenuItem(() => "操作練習（短い）", () => StartGame(S.lastMode == 1 || VR ? ViewMode.Mode3D : ViewMode.Mode2D, true)));
            p.Add(new MenuItem(() => "VR を開始（Quest のブラウザ等）", EnterVR, null, () => !VR));
            p.Add(new MenuItem(() => "設定", () => menu.Show(SettingsMenu.Build(VR, true), true)));
            p.Add(new MenuItem(() => "ハイスコア", () => menu.Show(Scores(), true)));
            menu.Show(p);
        }

        void Cycle(int d) { S.difficulty = (S.difficulty + d + 3) % 3; SaveService.SaveSettings(); }

        void EnterVR()
        {
            if (XRBridge.Instance == null || !XRBridge.Instance.ToggleVR())
                vrStatus.text = "VR を開始できません：" + (XRBridge.Instance != null ? XRBridge.Instance.LastError : "XR 未初期化") + "（通常の 3D で遊べます）";
            else { vrStatus.text = "VR を開始しています…"; vrWaitUntil = Time.unscaledTime + VrWaitSec; }
        }

        // WebXR Export は requestSession が断られても Unity に知らせない（ループを再開するだけ）ので、
        // 一定時間たっても VR にならなければ「始まらなかった」と案内する（ヘッドレスの偽 WebXR で、案内が「開始しています…」のまま残るのを確認）
        const float VrWaitSec = 6f; float vrWaitUntil;
        void CheckVrWait()
        {
            if (vrWaitUntil <= 0 || VR || Time.unscaledTime < vrWaitUntil) return;
            vrWaitUntil = 0;
            vrStatus.text = "VR が始まりませんでした（ブラウザが断った等）。もう一度選ぶか、3D で遊べます";
        }

        MenuPage Scores()
        {
            var p = new MenuPage { title = "ハイスコア", onCancel = () => UIRoot.Instance.menu.Back() };
            p.header = () =>
            {
                var sb = new System.Text.StringBuilder();
                foreach (var (k, s) in SaveService.AllScores()) if (s > 0) sb.AppendLine($"{Label(k)}  {s:N0}");   // 以前のビルドが保存した 0 点は出さない
                return sb.Length == 0 ? "まだ記録がありません" : sb.ToString();
            };
            p.Add(new MenuItem(() => "もどる", () => UIRoot.Instance.menu.Back()));
            return p;
        }
        static string Label(string key)
        {
            var parts = key.Split('/');
            string d = parts.Length > 1 ? (parts[1] == "Standard" ? "標準" : parts[1] == "Easy" ? "やさしい" : parts[1]) : "";
            string a = parts.Length > 2 && parts[2] != "--" ? "（支援 " + parts[2].Replace("-", "") + "）" : "";
            return parts[0] + " " + d + a;
        }

        void StartGame(ViewMode m, bool tutorial)
        {
            Session.mode = m; Session.tutorial = tutorial; Session.difficulty = (Difficulty)S.difficulty; Session.startArea = S.practiceArea;
            S.lastMode = (int)m; SaveService.SaveSettings();
            Services.LoadScene(m == ViewMode.Mode2D ? "Game2D" : "Game3D");
        }

        void Update()
        {
            CheckVrWait();
            float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            TickCard(dt);
            if (demo == null || demoSim == null) return; acc += dt; int n = 0;
            while (acc >= demoSim.Dt && n < 4)
            {
                demo.Capture(); demoSim.Bullets.Clear(); demoSim.Step(Bot()); foreach (var e in demoSim.Events) demo.OnEvent(e);
                acc -= demoSim.Dt; n++;
                if (demoSim.State != SimState.Playing || demoSim.AreaIndex > 0) NewDemo();
            }
            if (n >= 4) acc = 0;
            demo.Render(acc / demoSim.Dt, dt);
            if (titleRoot != null && titleRoot.parent != UIRoot.Instance.Layer) { titleRoot.SetParent(UIRoot.Instance.Layer, false); vrStatus.transform.SetParent(UIRoot.Instance.Layer, false); if (card != null) card.SetParent(UIRoot.Instance.Layer, false); }
        }

        InputFrame Bot()
        {
            // デモ用：近い空中敵の下へ寄り、地上目標が照準に入ったら爆撃
            float tx = demoSim.Player.x; float best = 999;
            foreach (var a in demoSim.Air) if (a.kind != SpawnKind.Shard && a.pos.y > demoSim.Player.y && a.pos.y < best) { best = a.pos.y; tx = a.pos.x; }
            float mx = Mathf.Clamp((tx - demoSim.Player.x) / 20f, -1, 1) + Mathf.Sin(Time.time * 0.7f) * 0.2f;
            float my = Mathf.Clamp((50 - demoSim.Player.y) / 30f, -1, 1);
            foreach (var a in demoSim.Air) { var d = new Vector2(demoSim.Player.x - a.pos.x, demoSim.Player.y - a.pos.y); if (d.magnitude < 30) { mx += Mathf.Sign(d.x) * 0.8f; } }
            return new InputFrame { mx = Mathf.Clamp(mx, -1, 1), my = my, air = true, ground = (demoSim.SightLock || demoSim.SightHint) && demoSim.Frame % 6 < 3 };
        }
    }
}
