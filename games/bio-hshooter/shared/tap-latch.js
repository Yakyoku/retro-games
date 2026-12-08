// VOIDBLOOM — 短い押下の取りこぼしを防ぐ（自走 124）。
// 論理は 60Hz の tick ごとに「今押しているか」を見て、押した瞬間（前の tick と比べて）で撃つ。
// ところが tick が進まないフレーム（ヒットストップ中・120Hz 以上の画面の 2 フレームに 1 回・フレームが速いとき）の間に
// 押して離した短い押下は、どの tick にも「押している」と映らず消えていた。
// feed() で毎フレームの入力を覚え、次に進む最初の tick にだけ「押していた」を渡す。次の tick は実際の状態（離した）になるので、
// 押した瞬間と離した瞬間の両方が 1 tick ずつ遅れて必ず論理に届く。
export class TapLatch {
  constructor(keys = ['fire', 'pod']) { this.keys = keys; this.seen = {}; }
  feed(inp) { for (const k of this.keys) if (inp[k]) this.seen[k] = true; }
  forStep(inp) {
    let o = inp;
    for (const k of this.keys) if (this.seen[k] && !inp[k]) { if (o === inp) o = { ...inp }; o[k] = true; }
    this.seen = {};
    return o;
  }
  clear() { this.seen = {}; }
}
