// Skyward Ruins — 描画のフレームと論理の 60 回/秒をつなぐ時計。GameRunner と core-tests の motion 計測で同じ式を使う。
using System;

namespace SkywardRuins.Core
{
    /// <summary>
    /// 1 描画フレームで論理を何回進めるかと、補間の割合を決める。
    /// 低い fps（10fps まで）でも遊びの速さが落ちず、補間の割合が跳ばないようにする。
    /// </summary>
    public struct FrameClock
    {
        /// <summary>1 フレームとして数える時間の上限（秒）。止まっていた後（タブ切り替え・読み込み）に一気に進めない。</summary>
        public const float MaxFrameDt = 0.1f;
        /// <summary>まだ論理に回していない時間（秒、0 以上 1 ステップ未満）。</summary>
        public float acc;

        public void Reset() => acc = 0;

        /// <summary>このフレームで進める論理の回数。上限を超えた分は「整数ステップだけ」捨て、端数は残す（補間が 0 に跳ばない）。</summary>
        public int Advance(float dt, float step, int maxSteps)
        {
            if (!(dt > 0)) dt = 0;
            acc += Math.Min(dt, MaxFrameDt);
            int n = (int)(acc / step + 1e-4f);
            if (n > maxSteps) n = maxSteps;
            acc -= n * step;
            if (acc >= step) acc -= (float)Math.Floor(acc / step) * step;
            if (acc < 0) acc = 0;
            return n;
        }

        /// <summary>前回と今回の論理の位置のあいだの補間の割合（0〜1）。</summary>
        public float Alpha(float step) => Math.Min(1f, acc / step);
    }
}
