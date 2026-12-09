// 1 エリアぶんのデータ（Unity は ScriptableObject をクラス名と同じファイル名で保存するため GameDatabase.cs から分けた）。
using SkywardRuins.Core;
using UnityEngine;

namespace SkywardRuins
{
    [CreateAssetMenu(menuName = "Skyward Ruins/Area")]
    public class AreaAsset : ScriptableObject
    {
        public AreaData data;
    }
}
