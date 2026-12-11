// 入力の集約：キーボード（再割当可）・ゲームパッド・タッチ（複数指）・Quest のコントローラーを 1 つの InputFrame にまとめる。
// 機器の切断・フォーカス喪失・タッチのキャンセル・XR の中断では入力を解除して PauseRequested を出す。
using System;
using System.Collections.Generic;
using SkywardRuins.Core;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.EnhancedTouch;
using ETouch = UnityEngine.InputSystem.EnhancedTouch.Touch;
using TouchPhase = UnityEngine.InputSystem.TouchPhase;

namespace SkywardRuins
{
    public enum MenuKey { None, Up, Down, Left, Right, Confirm, Cancel }

    /// <summary>タッチ操作の配置（safe-area の内側。左に移動、右に対空・対地の独立した大きなボタン）。</summary>
    public static class TouchLayout
    {
        public static Rect Safe => Screen.safeArea;
        // 端末の大きさに合わせたボタン半径。上下限 56〜150 は CSS ピクセル（画素比 2 の iPad 横で、画素のままだと 150 で頭打ちになり CSS で 75 と小さくなっていた。tools/webgl-shots.mjs の touchfit を DSF=2 で撮って確認）
        public static float Unit { get { float k = PageState.PixelRatio; return Mathf.Clamp(Mathf.Min(Safe.width, Safe.height) / 6.5f, 56f * k, 150f * k); } }
        public static Vector2 AirButton => new Vector2(Safe.xMax - Unit * 1.25f, Safe.yMin + Unit * 2.75f);
        public static Vector2 GroundButton => new Vector2(Safe.xMax - Unit * 2.65f, Safe.yMin + Unit * 1.35f);
        public static float ButtonRadius => Unit * 0.95f;
        // 一時停止のボタン：右上の AREA 名の下（タッチとマウスで押す。以前はタッチに一時停止の手段が無く、スマホではタブを切り替えるしかなかった）
        // 上から 2.1U（1.5 だと Pixel 8 縦で HUD の上段にかかった）。ただし背の低い横画面（Safari のツールバーが出ている等）では対空ボタンの
        // 当たり範囲と重ならない高さ（対空の中心から 1.62U 上＝横 0.65U ずれで当たり範囲どうしが離れる）まで上げる（tools/touch-layout.mjs）
        // 2D の縦持ちでは、対空ボタンのすぐ上（同じ 1.62U）がゲーム画面より下の黒い帯に収まるならそこへ置く。
        // 12/11 の実ビルドをスマホ縦（390×844）で撮ると、右上の位置ではゲーム画面の右上にかかり、上から来る敵と AREA 名を隠していた
        public static Vector2 PauseButton
        {
            get
            {
                float low = AirButton.y + Unit * 1.62f;
                if (GameBottomPx > 0 && low + PauseRadius + 4f * PageState.PixelRatio <= GameBottomPx) return new Vector2(Safe.xMax - Unit * 0.6f, low);
                return new Vector2(Safe.xMax - Unit * 0.6f, Mathf.Max(Safe.yMax - Unit * 2.1f, low));
            }
        }
        /// <summary>2D の縦持ちタッチのとき、ゲーム画面の下端（画面の画素、下から）。それ以外は -1（Hud.Layout2D / LayoutFull が毎フレーム入れる）。</summary>
        public static float GameBottomPx = -1f;
        public static float PauseRadius => Unit * 0.42f;
        public static bool OnPause(Vector2 p) => Vector2.Distance(p, PauseButton) < Unit * 0.65f;
        public static bool InMoveZone(Vector2 p) => p.x < Safe.xMin + Safe.width * 0.55f && p.y < Safe.yMin + Safe.height * 0.85f;
    }

    public class InputRouter : MonoBehaviour
    {
        public static InputRouter Instance { get; private set; }
        public event Action<string> PauseRequested;    // 理由つき
        public bool TouchActive { get; private set; }  // 最後の入力がタッチなら true（タッチ UI を出す）
        public bool UsingGamepad { get; private set; }
        /// <summary>マウスで遊んでいる（遊んでいる間に一時停止のボタン以外をクリックすると true。移動キー・パッド・タッチで false）。</summary>
        public bool MouseActive { get; private set; }
        /// <summary>マウスの位置（画面の画素、左下原点）。GameRunner がゲーム画面の座標に直して SetMouseSteer で返す。</summary>
        public Vector2 MousePos => Mouse.current != null ? Mouse.current.position.ReadValue() : Vector2.zero;
        Vector2 mouseSteer; float lastTouchAt = -10f;
        /// <summary>遊んでいる間だけ true（GameRunner が毎フレーム設定）。メニューをクリックしただけではマウス操作にしない。</summary>
        public bool MouseCanStart { get { return canStart; } set { canStart = value; if (!value) pauseTap = false; } }   // 遊んでいない間の押下（タイトルで同じ位置を押した等）を持ち越して、始めた瞬間に一時停止しない
        bool canStart;
        /// <summary>自機をカーソルへ寄せる移動の入力（Core/MouseSteer で計算した値）。</summary>
        public void SetMouseSteer(Vector2 v) { mouseSteer = v; }

        // タッチの状態（HUD がスティックの位置を描くのに使う）
        public Vector2 StickOrigin { get; private set; }
        public Vector2 StickPos { get; private set; }
        public bool StickHeld { get; private set; }
        public bool TouchAir { get; private set; }
        public bool TouchGround { get; private set; }

        readonly Dictionary<int, int> fingerRole = new Dictionary<int, int>(); // touchId → 0 移動 1 対空 2 対地
        bool pauseTap;    // 一時停止のボタンが押された（PausePressed で 1 回だけ返す）
        InputGate gate;   // 再開・再出撃の直後は、移動・対空・対地をそれぞれ一度離すまで無視する（Core/InputGate）
        float lastNavTime; MenuKey lastNav;
        Key[] keys = new Key[11];
        public bool WaitingRebind => rebindIndex >= 0;
        int rebindIndex = -1; Action<string> rebindDone; int rebindEndFrame = -1;

        void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            EnhancedTouchSupport.Enable();
            LoadKeys();
            InputSystem.onDeviceChange += OnDeviceChange;
            Application.focusChanged += OnFocus;
        }

        void OnDestroy()
        {
            InputSystem.onDeviceChange -= OnDeviceChange;
            Application.focusChanged -= OnFocus;
            if (Instance == this) Instance = null;
        }

        public void LoadKeys()
        {
            var names = SaveService.Settings.keys; var def = Settings.KeyDefaults();
            for (int i = 0; i < keys.Length; i++)
            {
                if (!Enum.TryParse(i < names.Length ? names[i] : def[i], out Key k)) Enum.TryParse(def[i], out k);
                keys[i] = k;
            }
        }

        public static readonly string[] KeyActionNames = { "上", "下", "左", "右", "対空", "対地", "一時停止", "上(2)", "下(2)", "左(2)", "右(2)" };
        public string KeyName(int i) => KeyLabel(keys[i]);
        /// <summary>画面に出すキー名。Input System の名前（UpArrow・Escape・Digit1 など）を、矢印や短い名前にする。</summary>
        public static string KeyLabel(Key k)
        {
            switch (k)
            {
                case Key.UpArrow: return "↑"; case Key.DownArrow: return "↓"; case Key.LeftArrow: return "←"; case Key.RightArrow: return "→";
                case Key.Escape: return "Esc"; case Key.Enter: return "Enter"; case Key.Space: return "Space"; case Key.Backspace: return "BS";
                case Key.LeftShift: return "左Shift"; case Key.RightShift: return "右Shift"; case Key.LeftCtrl: return "左Ctrl"; case Key.RightCtrl: return "右Ctrl";
                case Key.LeftAlt: return "左Alt"; case Key.RightAlt: return "右Alt"; case Key.None: return "なし";
            }
            string n = k.ToString();
            if (n.StartsWith("Digit")) return n.Substring(5);
            if (n.StartsWith("Numpad")) return "テンキー" + n.Substring(6);
            return n;
        }

        /// <summary>キーの再割当：次に押されたキーを i 番目の操作に割り当てる。</summary>
        public void BeginRebind(int i, Action<string> done) { rebindIndex = i; rebindDone = done; gate.Block(); }

        void OnDeviceChange(InputDevice d, InputDeviceChange c)
        {
            if (c == InputDeviceChange.Removed || c == InputDeviceChange.Disconnected)
            {
                ReleaseAll();
                PauseRequested?.Invoke(d is Gamepad ? "ゲームパッドが切断されました" : "入力機器が切断されました");
            }
        }
        void OnFocus(bool focus) { if (!focus) { ReleaseAll(); PauseRequested?.Invoke("ウィンドウのフォーカスが外れました"); } }

        /// <summary>押しっぱなし状態を解除する（再開直後に勝手に動いたり撃ったりしない）。</summary>
        public void ReleaseAll() { fingerRole.Clear(); StickHeld = TouchAir = TouchGround = false; gate.Block(); }

        void Update()
        {
            // タブが隠れた（アプリの切り替え・別のタブ）ときも止める。フォーカスの喪失（blur）が来ない隠れ方があり、実ビルドで
            // visibilitychange だけを起こすと遊びが続いて残機が減った（12/11）。止めるかどうかは GameRunner が遊んでいる間だけ判断する
            if (PageState.TakeHidden() && (UIRoot.Instance == null || !UIRoot.Instance.InVR)) { ReleaseAll(); PauseRequested?.Invoke("ほかのタブやアプリに切り替わりました"); }
            if (rebindIndex >= 0 && Keyboard.current != null)
            {
                foreach (var kc in Keyboard.current.allKeys)
                {
                    if (kc == null || !kc.wasPressedThisFrame) continue;
                    // Esc は割当をやめる（元のキーのまま）。同じキーを使うほかの操作とは入れ替える（Core/KeyBind）
                    if (kc.keyCode != Key.Escape)
                    {
                        var ints = new int[keys.Length]; for (int j = 0; j < keys.Length; j++) ints[j] = (int)keys[j];   // alloc-ok: キーを割り当てた瞬間だけ
                        KeyBind.Assign(ints, rebindIndex, (int)kc.keyCode, 7, (int)Key.None);
                        for (int j = 0; j < keys.Length; j++) { keys[j] = (Key)ints[j]; if (j < SaveService.Settings.keys.Length) SaveService.Settings.keys[j] = keys[j].ToString(); }   // alloc-ok: キーを割り当てた瞬間だけ
                        SaveService.SaveSettings();
                    }
                    // 割り当てたキーが同じフレームでメニューの決定（Z・Enter・Space）として読まれ、割当が勝手にもう一度始まっていた → このフレームはメニュー入力を読まない
                    rebindEndFrame = Time.frameCount;
                    var cb = rebindDone; rebindIndex = -1; rebindDone = null; cb?.Invoke(kc.keyCode.ToString());   // alloc-ok: キーを割り当てた瞬間だけ
                    break;
                }
            }
            UpdateTouch();
        }

        readonly HashSet<int> touchSeen = new HashSet<int>(); readonly List<int> touchGone = new List<int>();
        void UpdateTouch()
        {
            var touches = ETouch.activeTouches;
            if (touches.Count > 0) { TouchActive = true; MouseActive = false; lastTouchAt = Time.unscaledTime; }
            bool air = false, ground = false, stick = false;
            var seen = touchSeen; seen.Clear();   // 毎フレーム作らず使い回す
            foreach (var t in touches)
            {
                int id = t.touchId; seen.Add(id);
                Vector2 p = t.screenPosition;
                if (t.phase == TouchPhase.Canceled) { fingerRole.Remove(id); continue; }  // キャンセルは解除
                if (t.phase == TouchPhase.Ended) { fingerRole.Remove(id); continue; }
                if (!fingerRole.TryGetValue(id, out int role))
                {
                    if (t.phase != TouchPhase.Began) continue;
                    // 2 つのボタンの当たり範囲は少し重なるので、両方に入ったら近い方を採る
                    float da = Vector2.Distance(p, TouchLayout.AirButton), dg = Vector2.Distance(p, TouchLayout.GroundButton), hr = TouchLayout.ButtonRadius * 1.15f;
                    if (da < hr && (da <= dg || dg >= hr)) role = 1;
                    else if (dg < hr) role = 2;
                    // 一時停止は対空・爆弾のボタンより後に調べる（背の低い横画面では当たり範囲が対空ボタンにかかり、撃とうとして止まることがあった）
                    else if (MouseCanStart && TouchLayout.OnPause(p)) { pauseTap = true; fingerRole[id] = 3; continue; }   // 指を離すまで他の役にしない
                    else if (TouchLayout.InMoveZone(p)) { role = 0; StickOrigin = p; }
                    else continue;
                    fingerRole[id] = role;
                }
                if (role == 0) { stick = true; StickPos = p; }
                if (role == 1) air = true;
                if (role == 2) ground = true;
            }
            // 消えた指（ブラウザ側のキャンセル等）を掃除
            var gone = touchGone; gone.Clear(); foreach (var k in fingerRole.Keys) if (!seen.Contains(k)) gone.Add(k); foreach (var k in gone) fingerRole.Remove(k);
            StickHeld = stick; TouchAir = air; TouchGround = ground;
            var ms = Mouse.current;
            if (ms != null && ms.leftButton.wasPressedThisFrame && MouseCanStart && TouchLayout.OnPause(ms.position.ReadValue())) pauseTap = true;
            // タッチの端末はタップからマウスのクリックも作るので、直前（0.6 秒）にタッチがあればマウスとは見なさない
            else if (ms != null && (ms.leftButton.wasPressedThisFrame || ms.rightButton.wasPressedThisFrame) && MouseCanStart && Time.unscaledTime - lastTouchAt > 0.6f) { MouseActive = true; TouchActive = false; UsingGamepad = false; }
        }

        bool K(int i) => Keyboard.current != null && keys[i] != Key.None && Keyboard.current[keys[i]].isPressed;
        bool KDown(int i) => Keyboard.current != null && keys[i] != Key.None && Keyboard.current[keys[i]].wasPressedThisFrame;

        /// <summary>ゲーム入力（1 フレーム分）。vr=true のときは Quest のコントローラーも読む。</summary>
        public InputFrame ReadGame(bool vr)
        {
            var f = new InputFrame();
            float mx = 0, my = 0;
            if (K(0) || K(7)) my += 1; if (K(1) || K(8)) my -= 1; if (K(3) || K(10)) mx += 1; if (K(2) || K(9)) mx -= 1;
            if (mx != 0 || my != 0) MouseActive = false;   // 移動キーを押したらキーボードに戻る
            bool air = K(4), ground = K(5);
            bool mouse = MouseActive && !vr && Mouse.current != null;   // VR では止まったままの古い値で動かない
            if (mouse) { air |= Mouse.current.leftButton.isPressed; ground |= Mouse.current.rightButton.isPressed; }
            var gp = Gamepad.current;
            if (gp != null)
            {
                Vector2 s = gp.leftStick.ReadValue(); if (s.magnitude < 0.2f) s = Vector2.zero;
                Vector2 dp = gp.dpad.ReadValue();
                if (s != Vector2.zero || dp != Vector2.zero || gp.buttonSouth.isPressed || gp.buttonWest.isPressed) { UsingGamepad = true; TouchActive = false; MouseActive = false; }
                mx += s.x + dp.x; my += s.y + dp.y;
                bool south = gp.buttonSouth.isPressed, west = gp.buttonWest.isPressed;
                if (SaveService.Settings.swapPadButtons) { air |= west; ground |= south; } else { air |= south; ground |= west; }
                air |= gp.rightTrigger.isPressed; ground |= gp.leftTrigger.isPressed;
            }
            if (StickHeld)
            {
                Vector2 d = (StickPos - StickOrigin) / (TouchLayout.Unit * 0.9f);
                if (d.magnitude > 1f) d.Normalize();
                if (d.magnitude < 0.12f) d = Vector2.zero;
                mx += d.x; my += d.y;
            }
            air |= TouchAir; ground |= TouchGround;
            if (vr && XRBridge.Instance != null)
            {
                bool lh = SaveService.Settings.leftHanded;
                var moveHand = lh ? XRBridge.Instance.Right : XRBridge.Instance.Left;   // 標準：左スティックで移動
                var airHand = lh ? XRBridge.Instance.Left : XRBridge.Instance.Right;    // 標準：右トリガーで対空
                var gndHand = lh ? XRBridge.Instance.Right : XRBridge.Instance.Left;    // 標準：左トリガーで対地
                Vector2 s = moveHand.stick; if (s.magnitude < 0.15f) s = Vector2.zero;
                mx += s.x; my += s.y;
                air |= airHand.trigger; ground |= gndHand.trigger;
            }
            gate.Apply(ref mx, ref my, ref air, ref ground);
            // カーソルへ寄せる分は「押しっぱなし」ではないので関所の後で足す（前に足すと、カーソルを自機にぴったり重ねない限り
            // 再出撃・再開の後に動けなかった）
            if (mouse) { mx += mouseSteer.x; my += mouseSteer.y; }
            f.mx = Mathf.Clamp(mx, -1, 1); f.my = Mathf.Clamp(my, -1, 1); f.air = air; f.ground = ground;
            return f;
        }

        // 1 回の押下を「一時停止」と「メニュー操作」の両方に使わない。実ビルドで一時停止中に Esc を押すと、メニューが「戻る＝再開」にし、
        // 同じフレームで GameRunner が同じ Esc を一時停止キーとして読んでまた止まっていた（パッドの Start も同じ）。どちらが先に更新されても効くようにフレームで覚える
        int menuFrame = -1, pauseFrame = -1;

        public bool PausePressed()
        {
            if (rebindIndex >= 0 || Time.frameCount == menuFrame) return false;
            bool hit = false;
            if (pauseTap) { pauseTap = false; hit = true; }
            else if (KDown(6)) hit = true;
            else { var gp = Gamepad.current; if (gp != null && gp.startButton.wasPressedThisFrame) hit = true; }
            if (hit) pauseFrame = Time.frameCount;
            return hit;
        }

        /// <summary>メニュー操作（キーボード・ゲームパッド・VR スティック）。押しっぱなしは 0.18 秒ごとにくり返す。</summary>
        public MenuKey ReadMenu(bool vr)
        {
            if (Time.frameCount == pauseFrame) return MenuKey.None;
            var k = ReadMenuRaw(vr);
            if (k != MenuKey.None) menuFrame = Time.frameCount;
            return k;
        }

        MenuKey ReadMenuRaw(bool vr)
        {
            if (rebindIndex >= 0 || Time.frameCount <= rebindEndFrame) return MenuKey.None;
            var kb = Keyboard.current; var gp = Gamepad.current;
            if (kb != null)
            {
                if (KDown(4) || kb.enterKey.wasPressedThisFrame || kb.spaceKey.wasPressedThisFrame) return MenuKey.Confirm;
                if (KDown(5) || KDown(6) || kb.backspaceKey.wasPressedThisFrame) return MenuKey.Cancel;
            }
            if (gp != null)
            {
                if (gp.buttonSouth.wasPressedThisFrame || gp.startButton.wasPressedThisFrame) return MenuKey.Confirm;
                if (gp.buttonEast.wasPressedThisFrame) return MenuKey.Cancel;
            }
            Vector2 d = Vector2.zero;
            if (kb != null) { if (K(0) || K(7)) d.y += 1; if (K(1) || K(8)) d.y -= 1; if (K(3) || K(10)) d.x += 1; if (K(2) || K(9)) d.x -= 1; }
            if (gp != null) { d += gp.leftStick.ReadValue() + gp.dpad.ReadValue(); }
            if (vr && XRBridge.Instance != null) { d += XRBridge.Instance.Left.stick + XRBridge.Instance.Right.stick; if (XRBridge.Instance.Left.b || XRBridge.Instance.Right.b) return Edge(MenuKey.Cancel); }
            MenuKey k = MenuKey.None;
            if (d.y > 0.6f) k = MenuKey.Up; else if (d.y < -0.6f) k = MenuKey.Down; else if (d.x > 0.6f) k = MenuKey.Right; else if (d.x < -0.6f) k = MenuKey.Left;
            return Repeat(k);
        }

        MenuKey Edge(MenuKey k) { if (lastNav == k) return MenuKey.None; lastNav = k; lastNavTime = Time.unscaledTime; return k; }
        MenuKey Repeat(MenuKey k)
        {
            if (k == MenuKey.None) { lastNav = MenuKey.None; return MenuKey.None; }
            float now = Time.unscaledTime;
            if (k != lastNav) { lastNav = k; lastNavTime = now + 0.25f; return k; }
            if (now >= lastNavTime) { lastNavTime = now + 0.18f; return k; }
            return MenuKey.None;
        }

        /// <summary>現在の割当の表示文字列（実際に読んでいる入力をそのまま書く）。</summary>
        public string BindingSummary(bool vr)
        {
            string kb = $"キーボード: 移動 {KeyName(0)}{KeyName(1)}{KeyName(2)}{KeyName(3)}・{KeyName(7)}{KeyName(9)}{KeyName(8)}{KeyName(10)}・対空 {KeyName(4)}・対地 {KeyName(5)}・一時停止 {KeyName(6)}";
            string pad = SaveService.Settings.swapPadButtons ? "ゲームパッド: スティック/十字キーで移動・West(□/X)で対空・South(×/A)で対地・Start で一時停止"
                                                             : "ゲームパッド: スティック/十字キーで移動・South(×/A)で対空・West(□/X)で対地・Start で一時停止";
            string mouse = "マウス: 自機がカーソルへ移動・左クリックで対空・右クリックで対地・右上のボタンで一時停止";
            string touch = "タッチ: 画面左で移動・右下の大きなボタン（上=対空 / 下=対地）";
            string xr = SaveService.Settings.leftHanded ? "Quest: 右スティックで移動・左トリガーで対空・右トリガーで対地" : "Quest: 左スティックで移動・右トリガーで対空・左トリガーで対地";
            if (vr && XRBridge.Instance != null) xr += "（" + XRBridge.Instance.ProfileText() + "）";
            return kb + "\n" + pad + "\n" + touch + "\n" + xr + "\n" + mouse;
        }

        /// <summary>操作練習の手順（0: 移動 1: 対空 2: 対地）を、今使っている操作方法の言葉で返す。キーの割当・パッドの入れ替え・利き手も反映。</summary>
        public string TutorialStep(int step, bool vr)
        {
            var st = SaveService.Settings;
            if (vr)
            {
                string move = st.leftHanded ? "右スティック" : "左スティック", airT = st.leftHanded ? "左トリガー" : "右トリガー", gndT = st.leftHanded ? "右トリガー" : "左トリガー";
                return step == 0 ? move + "で移動してみよう" : step == 1 ? airT + "（対空）で空の敵を撃とう" : gndT + "（対地）で照準の下の地上物を爆撃しよう";
            }
            if (MouseActive)
                return step == 0 ? "マウスを動かすと自機がカーソルへ向かうよ" : step == 1 ? "左クリック（対空）で空の敵を撃とう" : "右クリック（対地）で照準の下の地上物を爆撃しよう";
            if (TouchActive)
                return step == 0 ? "画面の左側をなぞって移動してみよう" : step == 1 ? "右下の上のボタン（対空）で空の敵を撃とう" : "右下の下のボタン（対地）で照準の下の地上物を爆撃しよう";
            if (UsingGamepad)
            {
                string air = st.swapPadButtons ? "West（□/X）" : "South（×/A）", gnd = st.swapPadButtons ? "South（×/A）" : "West（□/X）";
                return step == 0 ? "スティックか十字キーで移動してみよう" : step == 1 ? air + "ボタン（対空）で空の敵を撃とう" : gnd + "ボタン（対地）で照準の下の地上物を爆撃しよう";
            }
            return step == 0 ? $"{KeyName(0)}{KeyName(1)}{KeyName(2)}{KeyName(3)} か {KeyName(7)}{KeyName(9)}{KeyName(8)}{KeyName(10)} で移動してみよう"
                 : step == 1 ? $"{KeyName(4)}キー（対空）で空の敵を撃とう" : $"{KeyName(5)}キー（対地）で照準の下の地上物を爆撃しよう";   // キー名の後ろに空白を置くと、狭い 2D 画面で「X」だけが 1 行目に残った
        }
        /// <summary>今の操作方法を表す番号（操作練習の文を出し直す判断に使う）。</summary>
        public int DeviceKind(bool vr) => vr ? 3 : TouchActive ? 2 : UsingGamepad ? 1 : MouseActive ? 4 : 0;

        /// <summary>今使っている操作方法の 1 行だけ（一時停止の見出し用。全部は「設定 → 操作の割当」）。</summary>
        public string ActiveBindingSummary(bool vr)
        {
            var lines = BindingSummary(vr).Split('\n');   // 0: キーボード 1: ゲームパッド 2: タッチ 3: Quest 4: マウス
            return TextBreak.BindingLine(vr ? lines[3] : TouchActive ? lines[2] : UsingGamepad ? lines[1] : MouseActive ? lines[4] : lines[0]);   // 意味の切れ目で 2 行に
        }
    }
}
