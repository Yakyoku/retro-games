// キーの再割当の決まり（UnityEngine 非依存。InputRouter と core-tests で同じ式を使う）。
// 実ビルドで「上」に ↓ を割り当てると「下」も ↓ のままになり、上下が打ち消し合ってメニューを上下に動かせなくなった（12/11）。
namespace SkywardRuins.Core
{
    public static class KeyBind
    {
        /// <summary>keys[i] に key を割り当てる。ほかの操作が同じキーなら入れ替える（その操作には i の元のキーを渡す）。
        /// 割当を変えられない予備のキー（index ≥ fixedFrom、WASD）と重なったら、予備の方を空（none）にする。
        /// 戻り値は入れ替えた相手の番号（無ければ -1）。</summary>
        public static int Assign(int[] keys, int i, int key, int fixedFrom, int none)
        {
            int old = keys[i], other = -1;
            for (int j = 0; j < keys.Length; j++)
            {
                if (j == i || keys[j] != key) continue;
                if (j < fixedFrom) { keys[j] = old; other = j; }
                else keys[j] = none;
            }
            keys[i] = key;
            return other;
        }
    }
}
