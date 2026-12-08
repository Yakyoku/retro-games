// VOIDBLOOM — 振動の表（自走 127）。大画面版のゲームパッド（dual-rumble）と Quest 3 のコントローラーで同じ合図を使う。
// 返り値は [強いモーター 0〜1, 弱いモーター 0〜1, ミリ秒]。Quest は 1 つのモーターなので大きい方を使う。
export function hapticFor(e) {
  if (e.t === 'hitstop') return [0.55, 0.35, 70];                       // 大型の敵を倒した瞬間（画面の短い停止と同時）
  if (e.t !== 'sfx') return null;
  switch (e.id) {
    case 'death': return [1, 1, 250];
    case 'bossDown': return [1, 0.8, 700];
    case 'bossRoar': return [0.6, 0.3, 420];
    case 'burst': { const lv = e.lv || 1; return [0.15 + lv * 0.12, 0.25 + lv * 0.1, 60 + lv * 25]; }
    case 'weakOpen': return [0.15, 0.45, 60];
    case 'podAttach': return [0.2, 0.3, 30];
    case 'powerUp': case 'speedUp': case 'bitGet': case 'podGet': return [0, 0.4, 45];
    case 'extend': return [0, 0.55, 140];
    case 'chargeStep3': case 'chargeStep4': case 'chargeStep5': return [0, 0.15, 18];
    case 'chargeFull': return [0.1, 0.3, 30];
  }
  return null;
}
