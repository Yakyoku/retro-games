// Skyward Ruins — 見た目だけの動きの式（判定には使わない）。2D/3D の描画と core-tests の motion 計測で同じ式を使う。
using System;

namespace SkywardRuins.Core
{
    public static class Looks
    {
        /// <summary>自機の傾きの最大（度）。右へ動くと負（右に傾く）。</summary>
        public const float BankMax = 18f;
        /// <summary>傾きが変わる速さ（度／論理フレーム）。切り返しでも 1 フレームで跳ばず、端から端まで約 0.2 秒。</summary>
        public const float BankRate = 3f;
        /// <summary>2D で傾いた絵に切り替える角度。これより浅いあいだは正面の絵（切り返しの途中に正面の絵が数フレーム挟まる）。</summary>
        public const float BankSpriteAt = 7f;

        /// <summary>1 論理フレームの横移動 dx から、傾きを目標へ一定の角速度で近づける。</summary>
        public static float BankStep(float bank, float dx, float speedPerFrame)
        {
            float target = speedPerFrame > 1e-6f ? -dx / speedPerFrame * BankMax : 0f;
            if (target > BankMax) target = BankMax; else if (target < -BankMax) target = -BankMax;
            float d = target - bank;
            if (d > BankRate) d = BankRate; else if (d < -BankRate) d = -BankRate;
            return bank + d;
        }

        /// <summary>傾きのばね（1 フレームあたり）：引き戻す強さと減衰。少しだけ（最大の約 1 割）行き過ぎてから戻る。</summary>
        public const float BankSpringK = 0.12f, BankSpringC = 0.36f;

        /// <summary>
        /// 傾きをばねで目標へ近づける版（表示で使う）。速さ vel は 1 フレーム最大 BankRate 度に抑えるので跳ばず、
        /// 目標に着くとわずかに行き過ぎて戻る。ほぼ止まったら目標にぴたりと合わせる。
        /// </summary>
        public static float BankSpring(float bank, ref float vel, float dx, float speedPerFrame)
        {
            float target = speedPerFrame > 1e-6f ? -dx / speedPerFrame * BankMax : 0f;
            if (target > BankMax) target = BankMax; else if (target < -BankMax) target = -BankMax;
            float d = target - bank;
            vel += BankSpringK * d - BankSpringC * vel;
            if (vel > BankRate) vel = BankRate; else if (vel < -BankRate) vel = -BankRate;
            bank += vel;
            if (Math.Abs(target - bank) < 0.05f && Math.Abs(vel) < 0.05f) { bank = target; vel = 0; }
            return bank;
        }

        /// <summary>2D の自機の絵：-1=左に傾いた絵、0=正面、1=右に傾いた絵。</summary>
        public static int BankSprite(float bank) => bank > BankSpriteAt ? -1 : bank < -BankSpriteAt ? 1 : 0;

        /// <summary>まばたきの間隔（秒）の範囲と、目を閉じている長さ（秒）の範囲。</summary>
        public const float BlinkGapMin = 2.5f, BlinkGapMax = 6f, BlinkLenMin = 0.1f, BlinkLenMax = 0.15f;

        /// <summary>整数から 0〜1 の決まった値（乱数列を消費しない。同じ入力で同じ値）。</summary>
        public static float Hash01(int uid, uint salt)
        {
            uint h = (uint)uid * 0x9E3779B1u ^ salt; h ^= h >> 15; h *= 0x85EBCA77u; h ^= h >> 13; h *= 0xC2B2AE3Du; h ^= h >> 16;
            return (h >> 8) * (1f / 16777216f);
        }

        /// <summary>
        /// 守り手の眼の絵（0=開く 1=半目 2=閉じる）。機体ごとに平均間隔 2.5〜6 秒（実際の間は 2 秒以上）・長さ 0.1〜0.15 秒・位相をずらし、
        /// 同じ種類でもそろってまばたきしない。間隔は 1 回ごとにも少し揺らす。
        /// </summary>
        public static int EyeFrame(int uid, float t)
        {
            float gap = BlinkGapMin + (BlinkGapMax - BlinkGapMin) * Hash01(uid, 0xA511E9B3u);
            float len = BlinkLenMin + (BlinkLenMax - BlinkLenMin) * Hash01(uid, 0x63D83595u);
            float u = t / gap + Hash01(uid, 0x2545F491u);
            int n = (int)Math.Floor(u);
            float local = (u - n) * gap - 0.2f * gap * Hash01(uid ^ n, 0x1B873593u);   // 回ごとに 0〜2 割ずらす（次のまばたきまで 2 秒以上は空く）
            if (local < 0 || local >= len) return 0;
            float k = local / len;
            return k < 0.3f || k >= 0.7f ? 1 : 2;
        }
    
        /// <summary>重い敵が弾を受けたときのひるみの長さ（秒）・のけぞる最大の距離（論理単位＝2D の px）・白く光る長さ（秒）。</summary>
        public const float HurtTime = 0.22f, HurtPush = 2f, HurtFlash = 0.06f;

        /// <summary>ひるみの残り時間 hurt から、弾から離れる向きへののけぞり（0〜1）。2 フレームで押され、残りでゆっくり戻る。</summary>
        public static float Recoil(float hurt)
        {
            if (hurt <= 0) return 0;
            float t = 1f - hurt / HurtTime; if (t < 0) t = 0;
            if (t < 0.15f) return t / 0.15f;
            float k = (t - 0.15f) / 0.85f; return (1 - k) * (1 - k);
        }

        /// <summary>ひるみ中の守り手の眼（1=細める）。撃つ前の予兆が優先。</summary>
        public static int HurtEye(float hurt, int normal) => hurt > 0 ? 1 : normal;
    
        /// <summary>
        /// 大きい撃破のときだけ、ゲーム全体（自機・敵・敵弾・スクロール）を数フレーム止める「ヒットストップ」のフレーム数。
        /// 全部が同時に止まるので避けやすさは変わらない。小さい敵では止めない（連続撃破でテンポが落ちないように）。
        /// </summary>
        public static int HitStopFrames(EvType t, SpawnKind k)
        {
            switch (t)
            {
                case EvType.FortressDestroyed: return 4;
                case EvType.AirKill: return k == SpawnKind.Heavy ? 3 : 0;
                case EvType.GroundKill: return k == SpawnKind.Bunker ? 2 : 0;
                case EvType.ObeliskBreak: return 2;
            }
            return 0;
        }
        /// <summary>止まり終わってから次に止まれるまでのフレーム数（大きい撃破が続いても、止まりが重なって重く感じないように）。</summary>
        public const int HitStopCooldown = 12;
    
        /// <summary>
        /// 撃破・爆発の出だしの「膨らみ」：最初のコマで 1.3 倍に膨らみ、0.08 秒で 0.95 倍まで縮んで（つぶれ）、0.14 秒で 1 倍に落ち着く。
        /// </summary>
        public const float PopPeak = 1.3f, PopDip = 0.95f, PopDipAt = 0.08f, PopEnd = 0.14f;
        public static float Pop(float age)
        {
            if (age <= 0) return PopPeak;
            if (age >= PopEnd) return 1f;
            if (age < PopDipAt) { float k = age / PopDipAt; k = 1 - (1 - k) * (1 - k); return PopPeak + (PopDip - PopPeak) * k; }
            float m = (age - PopDipAt) / (PopEnd - PopDipAt); return PopDip + (1 - PopDip) * m;
        }
    
        /// <summary>旋回する敵の横の傾き（度）：旋回の速さ（ラジアン/秒）1 につき 12°、最大 30°。目標へ 1 フレーム最大 BankRate 度で近づける。</summary>
        public const float RollPerTurn = 12f, RollMax = 30f;
        public static float RollStep(float roll, float turnRate)
        {
            float target = -turnRate * RollPerTurn; if (target > RollMax) target = RollMax; else if (target < -RollMax) target = -RollMax;
            float d = target - roll; if (d > BankRate) d = BankRate; else if (d < -BankRate) d = -BankRate;
            return roll + d;
        }

        /// <summary>空に浮かぶものの漂い（見た目だけ、論理単位）：機体ごとに 0.5〜0.8 Hz・振幅 HoverAmp で上下にゆれる。</summary>
        public const float HoverAmp = 0.8f;
        public static float Hover(int uid, float t)
        {
            float hz = 0.5f + 0.3f * Hash01(uid, 0x51ED270Bu), ph = 6.2831853f * Hash01(uid, 0x2C1B3C6Du);
            return HoverAmp * (float)Math.Sin(t * hz * 6.2831853f + ph);
        }
    
        /// <summary>自機がこれより近いと、守り手は驚いて瞳を縮める（見開いて見える）。論理単位。</summary>
        public const float StartleDist = 40f;
        /// <summary>瞳の絵（0=ふだん 1=驚いて縮む）。dist は眼から自機までの距離。</summary>
        public static int PupilFrame(float dist) => dist < StartleDist ? 1 : 0;

        /// <summary>自機がこれより遠いと、守り手は見失って瞳をきょろきょろ泳がせる（論理単位）。</summary>
        public const float LookLostDist = 150f;
        /// <summary>
        /// 守り手の瞳の向き（単位円の中、-1〜1）。自機が近ければ自機の方向、遠ければ機体ごとにずれた周期で左右を見回す
        /// （0.6 秒ほど止まって見てから、すばやく反対へ目を動かす）。
        /// </summary>
        public static void PupilDir(int uid, float t, float dx, float dy, out float ox, out float oy)
        {
            float m = (float)Math.Sqrt(dx * dx + dy * dy);
            float tx = 0, ty = 0; if (m > 0.01f) { tx = dx / m; ty = dy / m; }
            // 見失う境目の前後 ±LookBlend は、自機を追う向きと見回す向きを混ぜる（境目をまたいでも瞳・体の向きが跳ばない）
            float w = (m - (LookLostDist - LookBlend)) / (2 * LookBlend);
            if (w <= 0) { ox = tx; oy = ty; return; }
            if (w > 1) w = 1;
            float period = 1.6f + 0.8f * Hash01(uid, 0x3A8F05C5u), u = t / period + Hash01(uid, 0x68E31DA4u);
            float ph = u - (float)Math.Floor(u);
            float side = ((int)Math.Floor(u) & 1) == 0 ? 1f : -1f;
            float k = ph < 0.15f ? ph / 0.15f : 1f;              // 見回しの目の動きは速く、あとは止まって見る
            float lx = side * (2 * k - 1) * 0.9f, ly = -0.35f;    // やや下（地上・自機のいる側）を左右に
            ox = tx + (lx - tx) * w; oy = ty + (ly - ty) * w;
        }
        public const float LookBlend = 20f;

        /// <summary>地上の硬い物（掩体・オベリスク）が爆弾を受けた瞬間の長さ（秒）。Sim の hitFlash と同じ。</summary>
        public const float SquashTime = 0.15f;
        /// <summary>爆弾を受けた硬い地上物のつぶれ：受けた瞬間に高さ 0.8 倍へつぶれ、半ばで少し伸び返って（約 1.04 倍）元に戻る。
        /// 横は体積を保つ向き（1/√高さ）に広がる。hitFlash は SquashTime から 0 へ減る残り時間。</summary>
        public static void Squash(float hitFlash, out float wide, out float tall)
        {
            if (hitFlash <= 0) { wide = tall = 1; return; }
            float u = 1f - Math.Min(1f, hitFlash / SquashTime);
            tall = 1f - 0.2f * (1 - u) * (1 - u) * (float)Math.Cos(u * Math.PI * 2);
            wide = 1f / (float)Math.Sqrt(tall);
        }

        /// <summary>地上物の「時計」：レーダーの回転・旗のはためきを物ごとに速さ 0.8〜1.2 倍・位相をずらす（全部そろって動くと機械的に見える）。
        /// 戻り値は t の代わりに使う時刻（秒）。</summary>
        public static float OwnClock(int uid, float t) => t * (0.8f + 0.4f * Hash01(uid, 0x1B873593u)) + 7f * Hash01(uid, 0x85EBCA6Bu);

        /// <summary>コックピット視点のカメラが自機を追う速さ（1/秒）と、これより離れたら追わずに飛ぶ距離（復活・やり直しの瞬間移動）。</summary>
        public const float CamFollowRate = 10f, CamSnapDist = 40f;
        /// <summary>カメラの追従：目標へ指数的に近づく（フレームの長さが変わっても同じ速さ）。離れすぎていたらその場へ飛ぶ。</summary>
        public static float Follow(float cur, float target, float dt, float rate = CamFollowRate, float snap = CamSnapDist)
        {
            if (float.IsNaN(cur) || Math.Abs(target - cur) > snap) return target;
            return cur + (target - cur) * (1f - (float)Math.Exp(-rate * dt));
        }

        /// <summary>3D で眼のある守り手が体ごと向ける角度（度）。瞳の向き（PupilDir）の左右に合わせて最大 FaceYawMax 度。
        /// 3D は瞳が小さく見えないので、体の向きで「自機を見ている／見回している」を伝える（2D は瞳を描く）。</summary>
        public const float FaceYawMax = 18f;
        public static float FaceYaw(int uid, float t, float dx, float dy)
        {
            PupilDir(uid, t, dx, dy, out float ox, out _);
            return ox * FaceYawMax;
        }

        /// <summary>自機がやられている間（State=Dying）の守り手の眼：細めて笑う（1=半目）。撃つ前の予兆が優先。</summary>
        public static int GloatEye(bool playerDown, int normal) => playerDown ? 1 : normal;
    
        /// <summary>空の敵を撃ち落としたとき、割れた体と破片が弾から離れる向き（画面の上・盤面の奥）へ流れる速さ（論理単位/秒）。</summary>
        public const float KillPush = 18f;
    }
}
