// Skyward Ruins — 再開・再出撃の直後に、押しっぱなしの入力で勝手に動いたり撃ったりしないための関所。InputRouter と core-tests で同じ式を使う。
namespace SkywardRuins.Core
{
    /// <summary>
    /// 移動・対空・対地を別々に止め、それぞれ一度離すまで無視する。
    /// 以前は「全部を離すまで全部を無視」だったので、撃つボタンを押したまま再出撃すると自機が動かせなかった
    /// （12/10 実ビルドの録画で、Z を押し続けた自機が中央から動かず 3 機とも同じ位置でやられた）。
    /// </summary>
    public struct InputGate
    {
        public bool move, air, ground;

        /// <summary>3 つとも止める（再開・再出撃・キーの再割当の時）。</summary>
        public void Block() { move = air = ground = true; }

        /// <summary>止めている入力は、離されたら通す。通した後の値を返す。</summary>
        public void Apply(ref float mx, ref float my, ref bool a, ref bool g)
        {
            if (move && (mx < 0 ? -mx : mx) < 0.05f && (my < 0 ? -my : my) < 0.05f) move = false;
            if (air && !a) air = false;
            if (ground && !g) ground = false;
            if (move) { mx = 0; my = 0; }
            if (air) a = false;
            if (ground) g = false;
        }
    }
}
