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
#endif
        public static void Set(string flow, bool mode3D)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            SR_SetPageState(flow, mode3D ? "3d" : "2d");
#endif
        }
    }
}
