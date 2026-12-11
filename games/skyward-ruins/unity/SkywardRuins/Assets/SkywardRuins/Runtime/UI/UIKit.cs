// UI の土台：画面用キャンバス（2D/通常 3D）と立体空間用キャンバス（VR）を持ち、同じメニューをどちらにも出す。
// メニューはマウス・タッチ（uGUI のボタン）、キーボード・ゲームパッド（選択移動）、VR（コントローラーのレイとトリガー）で操作できる。
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace SkywardRuins
{
    public static class UIF
    {
        public static readonly Color Panel = new Color(0.06f, 0.08f, 0.11f, 0.86f);
        public static readonly Color Row = new Color(0.16f, 0.19f, 0.25f, 0.95f);
        public static readonly Color RowSel = new Color(0.86f, 0.70f, 0.28f, 1f);
        public static readonly Color Ink = new Color(0.95f, 0.96f, 0.98f, 1f);
        public static readonly Color InkDim = new Color(0.72f, 0.76f, 0.82f, 1f);
        public static readonly Color Accent = new Color(1f, 0.82f, 0.35f, 1f);

        public static RectTransform Rect(string name, Transform parent, Vector2 anchorMin, Vector2 anchorMax, Vector2 offMin, Vector2 offMax)
        {
            var go = new GameObject(name, typeof(RectTransform)); go.layer = parent != null ? parent.gameObject.layer : 5;
            var rt = (RectTransform)go.transform; rt.SetParent(parent, false);
            rt.anchorMin = anchorMin; rt.anchorMax = anchorMax; rt.offsetMin = offMin; rt.offsetMax = offMax;
            return rt;
        }
        // VR では UI を立体空間のキャンバス（World Space）に置く。World Space の UI は奥行きの判定（LEqual）で描かれるため、
        // 45° 起こした卓上盤面（奥の端が高さ約 1.62m・奥行き 1.62m）より後ろのキャンバス下 2/3 が盤面に隠れていた（tools/vr-hud.mjs）。
        // UI は常に手前に描く（unity_GUIZTestMode = Always）。画面のキャンバスでは元々手前なので見た目は変わらない
        static Material onTop;
        public static Material OnTop
        {
            get
            {
                if (onTop == null) { onTop = new Material(Canvas.GetDefaultCanvasMaterial()) { name = "UI_OnTop" }; onTop.SetInt("unity_GUIZTestMode", (int)UnityEngine.Rendering.CompareFunction.Always); }
                return onTop;
            }
        }
        /// <summary>独自の素材を持たない UI 部品に OnTop を付ける（VR に付け替えた時や、AddComponent で作った部品用）。</summary>
        public static void ApplyOnTop(Transform root)
        {
            foreach (var g in root.GetComponentsInChildren<Graphic>(true)) if (g.material == null || g.material == g.defaultMaterial) g.material = OnTop;
        }
        public static Image Img(Transform parent, Color c, string name = "Image")
        {
            var rt = Rect(name, parent, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            var im = rt.gameObject.AddComponent<Image>(); im.color = c; im.raycastTarget = false;
            var db = GameDatabase.Instance; im.material = db != null && db.uiMaterial != null ? db.uiMaterial : OnTop;
            return im;
        }
        public static Text Txt(Transform parent, string s, int size, TextAnchor anchor, Color c, string name = "Text")
        {
            var rt = Rect(name, parent, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            var t = rt.gameObject.AddComponent<Text>();
            var db = GameDatabase.Instance; t.font = db != null ? db.font : null;
            t.text = s; t.fontSize = size; t.alignment = anchor; t.color = c; t.raycastTarget = false; t.material = OnTop;
            t.horizontalOverflow = HorizontalWrapMode.Wrap; t.verticalOverflow = VerticalWrapMode.Overflow;
            t.supportRichText = true; t.lineSpacing = 1.05f;
            return t;
        }
        public static Button Btn(Transform parent, string label, int size, Action onClick, string name = "Button")
        {
            var im = Img(parent, Row, name); im.raycastTarget = true;
            var b = im.gameObject.AddComponent<Button>(); b.targetGraphic = im; b.transition = Selectable.Transition.None;
            var nav = b.navigation; nav.mode = Navigation.Mode.None; b.navigation = nav;   // 選択移動は MenuView が行う
            b.onClick.AddListener(() => onClick?.Invoke());
            var t = Txt(im.transform, label, size, TextAnchor.MiddleCenter, Ink, "Label"); t.rectTransform.offsetMin = new Vector2(12, 0); t.rectTransform.offsetMax = new Vector2(-12, 0);
            // 長い行（「難易度  やさしい（5 機・敵弾 70%）」など）はボタンからはみ出したので、入りきらない時だけ 18 まで縮める（tools/menu-rows.mjs）
            t.resizeTextForBestFit = true; t.resizeTextMinSize = Mathf.Min(18, size); t.resizeTextMaxSize = size; t.verticalOverflow = VerticalWrapMode.Truncate;
            return b;
        }
    }

    /// <summary>メニュー項目。adjust があれば左右（◀ ▶）で値を変える。</summary>
    public class MenuItem
    {
        public Func<string> label; public Action confirm; public Action<int> adjust; public Func<bool> visible;
        public MenuItem(Func<string> label, Action confirm = null, Action<int> adjust = null, Func<bool> visible = null) { this.label = label; this.confirm = confirm; this.adjust = adjust; this.visible = visible; }
    }
    public class MenuPage
    {
        public string title; public Func<string> header; public Func<string> footer; public List<MenuItem> items = new List<MenuItem>(); public Action onCancel;
        /// <summary>出してから操作を受け付けない秒数。結果の画面は撃つキー（Z・パッドの South・左クリック）を連打したまま出ると、
        /// 決定と同じキーなので出た瞬間に「リトライ」が選ばれ、得点も記録更新も見えなかった（実ビルドの 3D 録画で発見）</summary>
        public float lockSeconds;
        public MenuPage Add(MenuItem i) { items.Add(i); return this; }
    }

}
