using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;

/// <summary>
/// Unity のシリアライズ（アセット・プレハブへの保存）を真似て複製する。Unity が残すのは
/// public（または [SerializeField]）で static・readonly・const でないフィールドだけ。型は基本型・enum・string・
/// [Serializable] のクラス・それらの配列と List。[Serializable] のクラスが null だと読み込み後は空の新しいもの、
/// 配列・List が null だと空になる。プロパティ・Dictionary・private フィールドは消える。
/// エディタの ProjectBuilder が保存したエリアと調整値で、ゲームが同じに動くかを確かめるのに使う。
/// </summary>
static class UnityRoundTrip
{
    public static List<string> Dropped = new List<string>();   // 保存されず消えるフィールド（参考）

    public static T Clone<T>(T src) => (T)CloneValue(typeof(T), src, typeof(T).Name);

    static bool IsPrimitive(Type t) => t.IsPrimitive || t.IsEnum || t == typeof(string);

    static object CloneValue(Type t, object v, string path)
    {
        if (IsPrimitive(t)) return v ?? (t == typeof(string) ? "" : Activator.CreateInstance(t));
        if (t.IsArray)
        {
            var et = t.GetElementType(); var src = v as Array; int n = src?.Length ?? 0;
            var arr = Array.CreateInstance(et, n); for (int i = 0; i < n; i++) arr.SetValue(CloneValue(et, src.GetValue(i), path + "[]"), i);
            return arr;
        }
        if (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(List<>))
        {
            var et = t.GetGenericArguments()[0]; var list = (IList)Activator.CreateInstance(t);
            if (v is IList src) foreach (var x in src) list.Add(CloneValue(et, x, path + "[]"));
            return list;
        }
        if (t.GetCustomAttribute<SerializableAttribute>() != null && (t.IsClass || t.IsValueType))
        {
            var dst = Activator.CreateInstance(t, true);
            foreach (var f in t.GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic))
            {
                bool kept = (f.IsPublic || f.GetCustomAttributes().Any(a => a.GetType().Name == "SerializeField")) && !f.IsInitOnly && !f.IsLiteral
                            && f.GetCustomAttribute<NonSerializedAttribute>() == null && Supported(f.FieldType);
                if (!kept) { if (!f.Name.Contains("k__BackingField")) Dropped.Add(path + "." + f.Name); continue; }
                f.SetValue(dst, CloneValue(f.FieldType, v == null ? null : f.GetValue(v), path + "." + f.Name));
            }
            return dst;
        }
        Dropped.Add(path + " (" + t.Name + ")"); return null;
    }

    static bool Supported(Type t)
    {
        if (IsPrimitive(t)) return true;
        if (t.IsArray) return t.GetArrayRank() == 1 && Supported(t.GetElementType()) && !t.GetElementType().IsArray;
        if (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(List<>)) { var e = t.GetGenericArguments()[0]; return Supported(e) && !e.IsArray && !(e.IsGenericType); }
        return t.GetCustomAttribute<SerializableAttribute>() != null && !t.IsGenericType && !typeof(Delegate).IsAssignableFrom(t);
    }
}
