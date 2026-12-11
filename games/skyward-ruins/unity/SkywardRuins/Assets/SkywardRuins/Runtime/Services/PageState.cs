// ゲームの状態をページ（<html data-sr-flow>）に知らせる。WebGL のビルドだけで働き、ほかでは何もしない。
// 状態が変わった時だけ呼ぶ（毎フレームは呼ばない）。
#if UNITY_WEBGL && !UNITY_EDITOR
using System.Runtime.InteropServices;
#endif

namespace SkywardRuins
{
    public static class PageState
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void SR_SetPageState(string flow, string mode);
        [DllImport("__Internal")] static extern float SR_PixelRatio();
        [DllImport("__Internal")] static extern int SR_TakeHidden();
#endif
        static float ratio = 1f; static int ratioW = -1;
        /// <summary>画面の画素 ÷ CSS ピクセル（WebGL 以外は 1）。画面の幅が変わった時だけ問い合わせ直す。</summary>
        public static float PixelRatio
        {
            get
            {
#if UNITY_WEBGL && !UNITY_EDITOR
                if (UnityEngine.Screen.width != ratioW) { ratioW = UnityEngine.Screen.width; float r = SR_PixelRatio(); ratio = r > 0.25f && r < 8f ? r : 1f; }
#endif
                return ratio;
            }
        }
        /// <summary>前回の問い合わせ以降にタブが隠れたか（WebGL 以外は常に false）。毎フレーム呼んでよい（数を返すだけで物を作らない）。</summary>
        public static bool TakeHidden()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            return SR_TakeHidden() != 0;
#else
            return false;
#endif
        }
        public static void Set(string flow, bool mode3D)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            SR_SetPageState(flow, mode3D ? "3d" : "2d");
#endif
        }
    }
}
