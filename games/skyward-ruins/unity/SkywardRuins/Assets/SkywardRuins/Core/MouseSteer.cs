// Skyward Ruins — マウスで遊ぶとき、自機をカーソルへ寄せる入力の式。GameRunner と core-tests で同じ式を使う。
using System;

namespace SkywardRuins.Core
{
    /// <summary>
    /// 自機とカーソルの位置（どちらもゲーム画面の 0〜1）から、移動の入力（-1〜1）を作る。
    /// 遠いほど速く（Ramp より遠ければ全速）、近づくと弱めて行き過ぎて揺れないようにする。DeadZone 以内は止まる。
    /// </summary>
    public static class MouseSteer
    {
        /// <summary>止まる範囲（ゲーム画面の高さに対する割合）。</summary>
        public const float DeadZone = 0.008f;
        /// <summary>これより遠ければ全速。近いほど入力を弱める（自機の加減速 3 フレームでも行き過ぎない長さ）。</summary>
        public const float Ramp = 0.06f;

        /// <param name="aspect">ゲーム画面の幅 ÷ 高さ（横の距離を縦と同じ尺度にそろえる）</param>
        public static void Dir(float shipX, float shipY, float curX, float curY, float aspect, out float mx, out float my)
        {
            float dx = (curX - shipX) * aspect, dy = curY - shipY;
            float d = (float)Math.Sqrt(dx * dx + dy * dy);
            if (d <= DeadZone) { mx = 0; my = 0; return; }
            float k = 1f / Math.Max(d, Ramp);   // 遠ければ単位ベクトル（全速）、近ければ距離に比例して弱く
            mx = dx * k; my = dy * k;
        }
    }
}
