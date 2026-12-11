// 縦並びのメニュー（Unity は MonoBehaviour をクラス名と同じファイル名で保存するため UIKit.cs から分けた）。
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace SkywardRuins
{
    /// <summary>縦並びのメニュー。表示中は毎フレーム文言を更新し、選択行を強調する。</summary>
    public class MenuView : MonoBehaviour
    {
        UIRoot root; RectTransform panel; Text title, header, footer;
        /// <summary>メニューの枠（タイトルの紹介カードが重ならない位置を計算するのに使う）。</summary>
        public RectTransform Panel => panel;
        class Row { public MenuItem item; public Button main, left, right; public Text label; public RectTransform rt; }
        readonly List<Row> rows = new List<Row>();
        MenuPage page; int sel; int maxRows = int.MaxValue; float rowsTop; float topFrac = -1, bottomFrac, widthCap; readonly Stack<(MenuPage, int)> history = new Stack<(MenuPage, int)>();   // widthCap：横の幅の上限（0 なら Width + 40）
        public bool Visible => panel != null && panel.gameObject.activeSelf;
        public MenuPage Page => page;
        const float RowH = 56, RowHTall = 72, RowHCompact = 48, Width = 660;
        float rowH = RowH, rowGap = 8;   // 今の行の高さと行の間（縦長の画面の設定・一時停止などでは高く、送りの要る大きい横長では詰める）

        public void Init(UIRoot r)
        {
            root = r;
            panel = UIF.Rect("Menu", r.screenLayer, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            panel.sizeDelta = new Vector2(Width + 40, 200);
            UIF.Img(panel, UIF.Panel, "Bg");
            title = UIF.Txt(panel, "", 40, TextAnchor.UpperCenter, UIF.Accent, "Title");
            header = UIF.Txt(panel, "", 24, TextAnchor.UpperCenter, UIF.InkDim, "Header");
            footer = UIF.Txt(panel, "", 22, TextAnchor.LowerCenter, UIF.InkDim, "Footer");
            panel.gameObject.SetActive(false);
        }

        float lockUntil;
        bool Locked => Time.unscaledTime < lockUntil;
        public void Show(MenuPage p, bool push = false)
        {
            if (push && page != null) history.Push((page, sel)); else if (!push) history.Clear();
            page = p; sel = 0; lockUntil = Time.unscaledTime + p.lockSeconds; Build(); panel.gameObject.SetActive(true);
        }
        public void Back()
        {
            if (history.Count > 0) { var (p, s) = history.Pop(); page = p; sel = s; Build(); }
            else page?.onCancel?.Invoke();
        }
        public void Hide() { if (panel != null) panel.gameObject.SetActive(false); page = null; history.Clear(); }

        float PanelW => widthCap > 0 ? widthCap : Width + 40;
        void Build()
        {
            foreach (var r in rows) Destroy(r.rt.gameObject);
            rows.Clear();
            var visible = new List<MenuItem>(); foreach (var it in page.items) if (it.visible == null || it.visible()) visible.Add(it);
            float headH = string.IsNullOrEmpty(page.title) ? 20 : 70;
            float headerH = page.header != null ? 120 : 0;
            float footH = page.footer != null ? 90 : 20;
            // 画面に入りきらない項目数なら、入る行数だけ表示して選択に合わせて送る（設定は最大 17 行で、どの画面にも入りきらなかった）
            var parentRect = panel.parent as RectTransform;
            float ph = parentRect != null && parentRect.rect.height > 1 ? parentRect.rect.height : 600f, pw = parentRect != null && parentRect.rect.width > 1 ? parentRect.rect.width : 600f;
            float availH = topFrac >= 0 ? ph * (topFrac - bottomFrac) : ph;   // 上吊りのときは、上端と下限のあいだに収める
            // 縦長の画面（スマホ縦）では行が CSS で約 35px と低く押しにくい（iPhone SE 縦の実ビルド撮影）。
            // 画面の中央に出すメニュー（設定・一時停止・結果など）は、全部の行が入る範囲で最大 72（CSS で約 45px）まで高くする。
            // タイトル（上吊り）は下に守り手紹介のカードを置くので 56 のまま
            rowH = RowH; rowGap = 8;
            if (topFrac < 0 && ph > pw * 1.3f)
            {
                float fixedH = 24 + (string.IsNullOrEmpty(page.title) ? 20 : 70) + (page.header != null ? 120 : 0) + (page.footer != null ? 90 : 20);
                rowH = Mathf.Clamp((ph - fixedH) / Mathf.Max(1, visible.Count) - 8, RowH, RowHTall);
            }
            // 見出しの文（操作の一覧・ハイスコア一覧など）は長さがまちまち。固定 120px だとはみ出して行に重なったので、
            // 実際の折り返し後の高さに合わせる。行を最低 3 行残せる高さまでで、入らなければ文字を 24→16 まで小さくする
            if (page.header != null)
            {
                float textW = Mathf.Min(PanelW, pw - 16f) - 48f;
                float cap = Mathf.Max(120f, availH - 24 - headH - footH - 3 * (rowH + rowGap));
                string ht = page.header() ?? "";
                int size = 24; float need = MeasureText(header, ht, textW, size);
                while (need > cap - 10 && size > 16) { size -= 2; need = MeasureText(header, ht, textW, size); }
                header.fontSize = size;
                headerH = Mathf.Clamp(need + 10, 60f, cap);
            }
            maxRows = Mathf.Max(3, Mathf.FloorToInt((availH - 24 - headH - headerH - footH) / (rowH + rowGap)));
            // 見出しのないページ（タイトル）でも行を送るときは、▲▼ を出す見出しの高さを確保する（行と重ならないように）
            if (headH < 60 && visible.Count > maxRows) { headH = 60; maxRows = Mathf.Max(3, Mathf.FloorToInt((availH - 24 - headH - headerH - footH) / (rowH + rowGap))); }
            // 横長の画面で送りが要るとき（960×600 の設定は 17 行のうち 3 行ずつしか見えなかった）、指で押せる高さ（CSS で 44px 以上）を
            // 保てる大きい画面に限って行を 48・間を 6 に詰め、1 度に見える行を増やす。スマホの横持ちなど小さい画面は詰めない
            // VR は CSS ピクセルが無意味（ワールド空間のキャンバス）なので詰めない
            if (visible.Count > maxRows && rowH <= RowH && !root.InVR)
            {
                var cv = panel.GetComponentInParent<Canvas>();
                float cssPerUnit = (cv != null ? cv.scaleFactor : 1f) / Mathf.Max(0.25f, PageState.PixelRatio);
                int compact = Mathf.Max(3, Mathf.FloorToInt((availH - 24 - headH - headerH - footH) / (RowHCompact + 6)));
                if (RowHCompact * cssPerUnit >= 44f && compact > maxRows) { rowH = RowHCompact; rowGap = 6; maxRows = compact; }
                // 詰めたら全部入った見出しのないページ（タイトル）は、▲▼ 用に広げた見出しを戻す
                if (visible.Count <= maxRows && string.IsNullOrEmpty(page.title)) headH = 20;
            }
            int shown = Mathf.Min(visible.Count, maxRows);
            float h = headH + headerH + shown * (rowH + rowGap) + footH;
            // 縦持ちなど幅が足りない画面では、文字は縮めずにメニューの幅だけ画面に合わせる（行は左右いっぱいに伸びる作り）
            panel.sizeDelta = new Vector2(Mathf.Min(PanelW, pw - 16f), h);
            Place(title.rectTransform, 10, 60); title.text = page.title ?? "";
            rowsTop = headH + headerH;
            Place(header.rectTransform, headH, headerH); header.gameObject.SetActive(page.header != null);
            footer.rectTransform.anchorMin = new Vector2(0, 0); footer.rectTransform.anchorMax = new Vector2(1, 0);
            footer.rectTransform.offsetMin = new Vector2(20, 10); footer.rectTransform.offsetMax = new Vector2(-20, footH);
            footer.gameObject.SetActive(page.footer != null);
            float y = headH + headerH;
            for (int i = 0; i < visible.Count; i++)
            {
                var it = visible[i]; int idx = i;
                var row = new Row { item = it };
                row.rt = UIF.Rect("Row" + i, panel, new Vector2(0, 1), new Vector2(1, 1), new Vector2(20, -(y + rowH)), new Vector2(-20, -y));
                if (it.adjust != null)
                {
                    row.left = UIF.Btn(row.rt, "◀", 30, () => { if (Locked) return; sel = idx; it.adjust(-1); Click(); textAt = -1f; }, "Left"); Anchor(row.left, 0, 0.14f);
                    row.right = UIF.Btn(row.rt, "▶", 30, () => { if (Locked) return; sel = idx; it.adjust(1); Click(); textAt = -1f; }, "Right"); Anchor(row.right, 0.86f, 1);
                    row.main = UIF.Btn(row.rt, "", 28, () => { if (Locked) return; sel = idx; if (it.confirm != null) it.confirm(); else it.adjust(1); Click(); textAt = -1f; }, "Main"); Anchor(row.main, 0.155f, 0.845f);
                }
                else { row.main = UIF.Btn(row.rt, "", 28, () => { if (Locked) return; sel = idx; it.confirm?.Invoke(); Click(); textAt = -1f; }, "Main"); Anchor(row.main, 0, 1); }
                row.label = row.main.GetComponentInChildren<Text>();
                rows.Add(row);
                y += rowH + rowGap;
            }
            laidFirst = -1; textAt = -1f;
            Refresh();
        }
        /// <summary>幅 w・文字サイズ size で折り返したときの文の高さ（uGUI の Text と同じ計算）。</summary>
        static float MeasureText(Text t, string s, float w, int size)
        {
            int keep = t.fontSize; t.fontSize = size;
            var gs = t.GetGenerationSettings(new Vector2(w, 0)); gs.resizeTextForBestFit = false;
            float h = t.cachedTextGeneratorForLayout.GetPreferredHeight(s, gs) / Mathf.Max(t.pixelsPerUnit, 0.01f);
            t.fontSize = keep; return h;
        }
        static void Place(RectTransform rt, float top, float height) { rt.anchorMin = new Vector2(0, 1); rt.anchorMax = new Vector2(1, 1); rt.offsetMin = new Vector2(24, -(top + height)); rt.offsetMax = new Vector2(-24, -top); }
        // 行の中の横の範囲 x0〜x1（0〜1）に置く。縦は行いっぱい。以前は (x0, y0, x1, y1) の 4 つを取り y を使っていなかったため、
        // ◀ を (0, 0, 0, 0.14) と書いて幅 0 になり、設定の ◀ がマウス・タッチで押せなかった（実ビルドの撮影で発見）
        static void Anchor(Button b, float x0, float x1) { var rt = (RectTransform)b.transform; rt.anchorMin = new Vector2(x0, 0); rt.anchorMax = new Vector2(x1, 1); rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero; }
        static void Click() { if (AudioDirector.Instance != null) AudioDirector.Instance.Play("ui_select"); }

        // 表示中のメニューは毎フレーム呼ばれる。行の並べ直しは見える範囲・選択が変わった時だけ、
        // 文言（スコアや設定値を文字列にする関数）は操作した時と 0.25 秒ごとだけ作り直し、WebGL の GC を減らす
        int laidFirst = -1, laidSel = -1, laidRows = -1; float textAt;
        void Refresh(bool texts = true)
        {
            if (page == null) return;
            if (texts)
            {
                // 表示条件（visible）の変わった行があれば作り直す。タイトルで難易度を「練習」にしても「練習エリア」の行が出ず、
                // エリアを選べなかった（実ビルドを録画しようとして発見）。選んでいた項目は作り直した後も選んだまま
                int vis = 0, k = 0; bool same = true;
                foreach (var it in page.items) { if (it.visible == null || it.visible()) { if (k >= rows.Count || rows[k].item != it) same = false; k++; vis++; } }
                if (!same || vis != rows.Count)
                {
                    var keep = sel >= 0 && sel < rows.Count ? rows[sel].item : null;
                    Build();   // alloc-ok: 表示する行が変わった時だけ（難易度の切り替えなど）
                    sel = Mathf.Clamp(sel, 0, Mathf.Max(0, rows.Count - 1));
                    for (int i = 0; i < rows.Count; i++) if (rows[i].item == keep) { sel = i; break; }
                    laidFirst = -1; Refresh(false);
                    return;
                }
                textAt = Time.unscaledTime;
                if (page.header != null) { string h = page.header(); if (header.text != h) header.text = h; }
                if (page.footer != null) { string f = page.footer(); if (footer.text != f) footer.text = f; }
                for (int i = 0; i < rows.Count; i++) { var r = rows[i]; string s = r.item.label(); if (r.label.text != s) r.label.text = s; }
            }
            int first = rows.Count > maxRows ? Mathf.Clamp(sel - maxRows / 2, 0, rows.Count - maxRows) : 0;
            if (first == laidFirst && sel == laidSel && rows.Count == laidRows) return;
            laidFirst = first; laidSel = sel; laidRows = rows.Count;
            if (rows.Count > maxRows) { string t = ((page.title ?? "") + (first > 0 ? "  ▲" : "") + (first + maxRows < rows.Count ? "  ▼" : "")).Trim(); if (title.text != t) title.text = t; }
            for (int i = 0; i < rows.Count; i++)
            {
                bool on = i >= first && i < first + maxRows;
                if (rows[i].rt.gameObject.activeSelf != on) rows[i].rt.gameObject.SetActive(on);
                if (on) { float y = rowsTop + (i - first) * (rowH + rowGap); rows[i].rt.offsetMin = new Vector2(20, -(y + rowH)); rows[i].rt.offsetMax = new Vector2(-20, -y); }
                var r = rows[i];
                var c = i == sel ? UIF.RowSel : UIF.Row;
                r.main.targetGraphic.color = c; r.label.color = i == sel ? new Color(0.08f, 0.08f, 0.1f) : UIF.Ink;
                if (r.left) r.left.targetGraphic.color = c; if (r.right) r.right.targetGraphic.color = c;
            }
        }

        Vector3 screenKey;
        void Update()
        {
            if (!Visible || page == null) return;
            // 画面の大きさ・画素比が変わったら組み直す（同じ縦横比での拡大縮小やブラウザの拡大率の変更では、キャンバスの単位は変わらず
            // 行を詰めるかどうかの判定だけが変わる。一時停止など中央のメニューは以前から画面の変化で組み直していなかった）
            var sk = new Vector3(Screen.width, Screen.height, PageState.PixelRatio);
            if (sk != screenKey) { bool first = screenKey == Vector3.zero; screenKey = sk; if (!first) { Build(); return; } }   // alloc-ok: 画面の大きさが変わった時だけ
            var input = InputRouter.Instance; bool acted = false;
            if (input != null)
            {
                var k = input.ReadMenu(root.InVR); if (Locked) k = MenuKey.None; acted = k != MenuKey.None;
                if (rows.Count > 0)
                {
                    if (k == MenuKey.Up) { sel = (sel + rows.Count - 1) % rows.Count; Move(); }
                    if (k == MenuKey.Down) { sel = (sel + 1) % rows.Count; Move(); }
                    var it = rows[Mathf.Clamp(sel, 0, rows.Count - 1)].item;
                    if (k == MenuKey.Left && it.adjust != null) { it.adjust(-1); Move(); }
                    if (k == MenuKey.Right && it.adjust != null) { it.adjust(1); Move(); }
                    if (k == MenuKey.Confirm) { if (it.confirm != null) it.confirm(); else it.adjust?.Invoke(1); Click(); }
                }
                if (k == MenuKey.Cancel) { Back(); Click(); }   // alloc-ok: 戻る操作の時だけメニューを組み直す
            }
            if (page != null && rows.Count > 0 && page.items != null) Refresh(acted || input == null || input.WaitingRebind || Time.unscaledTime - textAt >= 0.25f);
        }
        static void Move() { if (AudioDirector.Instance != null) AudioDirector.Instance.Play("ui_move"); }

        /// <summary>VR のレイの当たった位置にあるボタン。</summary>
        public Button ButtonAt(Vector3 world)
        {
            foreach (var r in rows)
                if (r.rt.gameObject.activeSelf)
                {
                    // VR では毎フレーム呼ばれるので、配列を作らずに 3 つを順に調べる
                    if (Hit(r.left, world)) return r.left;
                    if (Hit(r.right, world)) return r.right;
                    if (Hit(r.main, world)) return r.main;
                }
            return null;
        }
        static bool Hit(Button b, Vector3 world)
        {
            if (b == null || !b.gameObject.activeInHierarchy) return false;
            var rt = (RectTransform)b.transform; Vector2 lp = rt.InverseTransformPoint(world);
            return rt.rect.Contains(lp);
        }
        public void Hover(Button b) { for (int i = 0; i < rows.Count; i++) if (rows[i].main == b || rows[i].left == b || rows[i].right == b) { if (sel != i) { sel = i; Move(); } } }

        /// <summary>メニューを画面のどこに置くか（タイトルでは下寄せ）。</summary>
        public void SetAnchorY(float y) { topFrac = -1; widthCap = 0; panel.anchorMin = panel.anchorMax = new Vector2(0.5f, y); panel.pivot = new Vector2(0.5f, y); panel.anchoredPosition = Vector2.zero; }
        /// <summary>メニューの上端を画面の高さ top（0〜1）に吊るし、下端が bottom より下に出ないよう行数を絞る（入らない行は ▲▼ で送る）。
        /// タイトルでは作品名と制作注記の下に置き、それらを隠さないために使う。
        /// x は中央からの横のずれ（横長のタイトルでは右の段に寄せる）。</summary>
        public void SetTopAnchor(float top, float bottom, float x = 0, float width = 0) { topFrac = top; widthCap = width; bottomFrac = bottom; panel.anchorMin = panel.anchorMax = new Vector2(0.5f, top); panel.pivot = new Vector2(0.5f, 1f); panel.anchoredPosition = new Vector2(x, 0); if (page != null) Build(); }
    }
}
