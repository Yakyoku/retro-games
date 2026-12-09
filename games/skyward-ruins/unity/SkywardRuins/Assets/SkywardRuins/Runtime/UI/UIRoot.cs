// UI の土台：画面用キャンバスと VR 用キャンバスを持つ（Unity は MonoBehaviour をクラス名と同じファイル名で保存するため UIKit.cs から分けた）。
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace SkywardRuins
{
    public class UIRoot : MonoBehaviour
    {
        public Canvas screenCanvas, worldCanvas;   // ProjectBuilder が作る（world は VR 用、通常は非表示）
        public RectTransform screenLayer, worldLayer;
        public MenuView menu;
        public Transform vrAnchor;                  // VR のメニュー・HUD を置く位置（リグの子）
        public LineRenderer rayL, rayR;
        public bool InVR { get; private set; }
        RectTransform movable;                       // メニューなど、VR と画面で付け替えるもの

        public static UIRoot Instance { get; private set; }

        void Awake()
        {
            Instance = this;
            menu = gameObject.AddComponent<MenuView>();
            menu.Init(this);
            SetVR(false);
        }
        void Start() { if (XRBridge.Instance != null) XRBridge.Instance.OnVRChanged += SetVR; }   // XRBridge の Awake 後に購読
        void OnDestroy() { if (XRBridge.Instance != null) XRBridge.Instance.OnVRChanged -= SetVR; }

        /// <summary>VR の開始/終了で、メニューと HUD を立体空間のキャンバスへ付け替える。</summary>
        public void SetVR(bool vr)
        {
            InVR = vr;
            worldCanvas.gameObject.SetActive(vr);
            var layer = vr ? worldLayer : screenLayer;
            foreach (Transform child in new List<Transform>(Children(vr ? screenLayer : worldLayer))) child.SetParent(layer, false);
            if (vr) UIF.ApplyOnTop(worldLayer);   // 盤面に隠れないよう、付け替えた UI をすべて手前に描く
            if (rayL) rayL.enabled = vr; if (rayR) rayR.enabled = vr;
        }
        static IEnumerable<Transform> Children(Transform t) { foreach (Transform c in t) yield return c; }
        public RectTransform Layer => InVR ? worldLayer : screenLayer;

        void LateUpdate() { if (InVR) UpdatePointers(); }

        // ---- VR のレイ：コントローラーの向きに光線を出し、キャンバス面との交点でボタンを選ぶ ----
        void UpdatePointers()
        {
            var xr = XRBridge.Instance; if (xr == null) return;
            Ray(xr.Left, rayL); Ray(xr.Right, rayR);
        }
        void Ray(XRHand h, LineRenderer lr)
        {
            if (lr == null) return;
            if (!h.active || h.pose == null) { lr.enabled = false; return; }
            lr.enabled = true;
            var origin = h.pose.position; var dir = h.pose.forward;
            var plane = new Plane(-worldCanvas.transform.forward, worldCanvas.transform.position);
            float dist = 3f;
            if (plane.Raycast(new UnityEngine.Ray(origin, dir), out float d) && d < 6f)
            {
                dist = d; var hit = origin + dir * d;
                var b = menu.ButtonAt(hit);
                if (b != null) { menu.Hover(b); if (h.triggerDown) { b.onClick.Invoke(); XRBridge.Instance.Pulse(h.pose == XRBridge.Instance.rightHand, 0.3f, 25); } }
            }
            lr.SetPosition(0, origin); lr.SetPosition(1, origin + dir * dist);
        }
    }
}
