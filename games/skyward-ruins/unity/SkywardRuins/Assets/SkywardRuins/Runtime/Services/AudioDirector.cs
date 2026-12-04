// 音の再生をまとめる。AudioSource を事前に確保して使い回し、同じ音の重複・発音数・優先度・音量を管理する。
// Web 版の Unity では AudioMixer と DSP エフェクトに依存しない（音量は各 AudioSource で掛け合わせる）。
using System.Collections.Generic;
using SkywardRuins.Core;
using UnityEngine;

namespace SkywardRuins
{
    public class AudioDirector : MonoBehaviour
    {
        public static AudioDirector Instance { get; private set; }

        const int Voices2D = 14, Voices3D = 8, MaxTotal = 12;
        class Voice { public AudioSource src; public AudioEntry entry; public float startedAt; }
        readonly List<Voice> voices2D = new List<Voice>(), voices3D = new List<Voice>();
        AudioSource bgmA, bgmB; AudioSource bgmCur; string bgmName; float bgmFade = 1f;
        readonly Dictionary<string, float> lastPlayed = new Dictionary<string, float>();
        readonly Dictionary<EvType, AudioEventEntry> eventMap = new Dictionary<EvType, AudioEventEntry>();
        readonly Dictionary<(EvType, SpawnKind), AudioEventEntry> kindMap = new Dictionary<(EvType, SpawnKind), AudioEventEntry>();
        GameDatabase db;
        public bool Spatial3D { get; set; }
        /// <summary>今のエリアの曲名（GameRunner が設定）。</summary>
        public System.Func<string> AreaBgm;      // VR/3D では敵・爆発を空間音響で鳴らす

        void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            db = GameDatabase.Instance;
            for (int i = 0; i < Voices2D; i++) voices2D.Add(new Voice { src = NewSource("sfx2d_" + i, 0f) });
            for (int i = 0; i < Voices3D; i++) voices3D.Add(new Voice { src = NewSource("sfx3d_" + i, 1f) });
            bgmA = NewSource("bgmA", 0f); bgmB = NewSource("bgmB", 0f);
            bgmA.loop = bgmB.loop = true; bgmA.priority = bgmB.priority = 0;
            if (db != null && db.audioEvents != null) foreach (var e in db.audioEvents)
            {
                if (!string.IsNullOrEmpty(e.kind) && System.Enum.TryParse(e.kind, out SpawnKind k)) kindMap[(e.ev, k)] = e; else eventMap[e.ev] = e;
            }
        }

        AudioSource NewSource(string n, float spatial)
        {
            var go = new GameObject(n); go.transform.SetParent(transform, false);
            var s = go.AddComponent<AudioSource>(); s.playOnAwake = false; s.spatialBlend = spatial;
            s.rolloffMode = AudioRolloffMode.Linear; s.minDistance = 0.5f; s.maxDistance = 30f; s.dopplerLevel = 0f;
            return s;
        }

        static Settings S => SaveService.Settings;
        float SfxVol => S.mute ? 0f : S.master * S.sfx;
        float BgmVol => S.mute ? 0f : S.master * S.bgm;

        /// <summary>音を鳴らす。worldPos を渡すと 3D 発音（Spatial3D のときだけ）。重要音（優先度 9 以上）は常に 2D で聞きやすく。</summary>
        public void Play(string cue, Vector3? worldPos = null, float gainMul = 1f)
        {
            if (db == null || string.IsNullOrEmpty(cue)) return;
            var e = db.Audio(cue); if (e == null || e.clip == null) return;
            float now = Time.unscaledTime;
            if (lastPlayed.TryGetValue(cue, out var t) && now - t < e.cooldown) return;   // 同じイベントの重複発音を防ぐ
            bool spatial = Spatial3D && worldPos.HasValue && e.spatial && e.priority < 9;
            var pool = spatial ? voices3D : voices2D;
            int sameCount = 0, active = 0;
            foreach (var v in voices2D) if (v.src.isPlaying) { active++; if (v.entry == e) sameCount++; }
            foreach (var v in voices3D) if (v.src.isPlaying) { active++; if (v.entry == e) sameCount++; }
            Voice pick = null;
            if (sameCount >= e.maxVoices)
            {
                // 同じ音の最も古い発音を止めて差し替える
                foreach (var v in pool) if (v.src.isPlaying && v.entry == e && (pick == null || v.startedAt < pick.startedAt)) pick = v;
                if (pick == null) return;
            }
            if (pick == null) foreach (var v in pool) if (!v.src.isPlaying) { pick = v; break; }
            if (pick == null || active >= MaxTotal)
            {
                // 空きがなければ、優先度の低い音から奪う（自分より低いものだけ）
                Voice low = null;
                foreach (var v in pool) if (v.entry != null && v.entry.priority <= e.priority && (low == null || v.entry.priority < low.entry.priority || (v.entry.priority == low.entry.priority && v.startedAt < low.startedAt))) low = v;
                if (low == null) return;
                pick = low;
            }
            lastPlayed[cue] = now;
            var src = pick.src; src.Stop(); src.clip = e.clip; src.loop = false;
            // 同時発音が多いほど段階的に下げて音割れを防ぐ（tools/mix-sim.py で全音量 100% でも振幅 1.0 を超えないことを確認した値）
            float duck = Duck(active);
            // 同時に鳴っている効果音の音量の合計に上限を設け、新しい音は残りの分だけ使う（最低 12%）
            float gsum = 0; foreach (var v in voices2D) if (v.src.isPlaying && v != pick) gsum += v.src.volume; foreach (var v in voices3D) if (v.src.isPlaying && v != pick) gsum += v.src.volume;
            float vol = Mathf.Clamp01(e.gain * gainMul * SfxVol * duck);
            vol = Mathf.Min(vol, Mathf.Max(0.12f * SfxVol, GainBudget - gsum));
            src.volume = vol;
            if (e.priority >= 9) bgmDuckUntil = Time.unscaledTime + 1.2f;   // 被弾・要塞撃破などの直後は曲を一時的に下げる
            src.priority = 128 - e.priority * 10;
            if (spatial) src.transform.position = worldPos.Value;
            pick.entry = e; pick.startedAt = now;
            src.pitch = e.pitchJitter > 0 ? 1f + Random.Range(-e.pitchJitter, e.pitchJitter) : 1f;   // 見た目と無関係の揺らぎ（ゲームの乱数とは別）
            src.Play();
        }

        public const float GainBudget = 1.1f; float bgmDuckUntil;
        public static float Duck(int active) => active > 9 ? 0.55f : active > 6 ? 0.7f : active > 3 ? 0.85f : 1f;

        public void PlayEvent(in SimEvent ev, Vector3? worldPos)
        {
            if (!kindMap.TryGetValue((ev.type, ev.kind), out var m) && !eventMap.TryGetValue(ev.type, out m)) return;
            if (!string.IsNullOrEmpty(m.cue)) Play(m.cue, worldPos);
            if (string.IsNullOrEmpty(m.bgm)) return;
            if (m.bgm == "@area") PlayBgm(AreaBgm != null ? AreaBgm() : "bgm_play");   // そのエリアの曲へ戻す
            else PlayBgm(m.bgm == "-" ? null : m.bgm);
        }

        /// <summary>曲を切り替える。同じ曲なら何もしない（モード切替・リトライで二重に鳴らない）。null で停止。
        /// ループ曲どうしの切替（エリアの変わり目）は、今の曲の小節の頭まで待ってから短く重ねて切り替える（最大 1 小節）。</summary>
        public void PlayBgm(string name, bool restart = false)
        {
            if (name == bgmName && !restart && bgmCur != null && bgmCur.isPlaying) return;
            if (name == pendingBgm && !restart) return;
            var cur = bgmCur; var curE = cur != null && db != null ? db.Audio(bgmName) : null; var nextE = !string.IsNullOrEmpty(name) && db != null ? db.Audio(name) : null;
            if (!restart && cur != null && cur.isPlaying && curE != null && curE.loop && curE.bpm > 0 && nextE != null && nextE.loop)
            {
                float bar = 240f / curE.bpm, wait = bar - (cur.time % bar);
                if (wait > 0.05f) { pendingBgm = name; if (switchCo != null) StopCoroutine(switchCo); switchCo = StartCoroutine(SwitchAfter(wait, name)); return; }
            }
            SwitchNow(name, 0.4f);
        }
        string pendingBgm; Coroutine switchCo;
        System.Collections.IEnumerator SwitchAfter(float wait, string name)
        {
            yield return new WaitForSecondsRealtime(wait);
            if (pendingBgm == name) SwitchNow(name, 0.15f);
        }
        void SwitchNow(string name, float fade)
        {
            pendingBgm = null;
            var next = bgmCur == bgmA ? bgmB : bgmA;
            if (bgmCur != null) { var old = bgmCur; StartCoroutine(FadeOut(old, fade)); }
            bgmName = name; bgmCur = null;
            if (string.IsNullOrEmpty(name)) return;
            var e = db != null ? db.Audio(name) : null; if (e == null || e.clip == null) return;
            next.Stop(); next.clip = e.clip; next.loop = e.loop; next.volume = e.gain * BgmVol; next.pitch = 1f; next.Play();
            bgmCur = next; bgmFade = 1f;
        }

        public void PlayJingleThenBgm(string jingle, string bgm)
        {
            PlayBgm(null);
            var e = db != null ? db.Audio(jingle) : null;
            Play(jingle);
            if (!string.IsNullOrEmpty(bgm)) StartCoroutine(After(e != null && e.clip != null ? e.clip.length : 0f, () => PlayBgm(bgm)));
        }
        System.Collections.IEnumerator After(float s, System.Action a) { yield return new WaitForSecondsRealtime(s); a(); }

        System.Collections.IEnumerator FadeOut(AudioSource s, float len = 0.4f)
        {
            float v0 = s.volume;
            for (float t = 0; t < len; t += Time.unscaledDeltaTime) { s.volume = v0 * (1 - t / len); yield return null; }
            s.Stop();
        }

        public void PauseBgm(bool paused) { if (bgmCur == null) return; if (paused) bgmCur.Pause(); else bgmCur.UnPause(); }

        public void StopAllSfx() { foreach (var v in voices2D) v.src.Stop(); foreach (var v in voices3D) v.src.Stop(); }

        /// <summary>設定画面で音量を変えたとき、鳴っている曲にもすぐ反映する。</summary>
        public void ApplyVolumes()
        {
            if (bgmCur != null && db != null) { var e = db.Audio(bgmName); if (e != null) bgmCur.volume = e.gain * BgmVol * bgmFade; }
        }

        public string CurrentBgm => bgmName;

        void Update()
        {
            // 重要音の直後 1.2 秒は曲を 55% → 100% へ戻す
            if (bgmCur == null || db == null) return;
            var e = db.Audio(bgmName); if (e == null) return;
            float left = bgmDuckUntil - Time.unscaledTime;
            float k = left > 0 ? 0.55f + 0.45f * (1f - left / 1.2f) : 1f;
            bgmCur.volume = e.gain * BgmVol * k;
        }
    }
}
