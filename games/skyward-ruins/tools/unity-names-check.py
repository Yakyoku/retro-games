#!/usr/bin/env python3
"""Unity の約束：MonoBehaviour / ScriptableObject（とその派生）は、クラス名と同じ名前のファイルに置く。
違うと AddComponent は動くが、プレハブ・アセットに保存したとき参照が消える（2026-12-09 の CI で発覚）。
派生の判定は作品内のクラスもたどる（View2D : GameViewBase : MonoBehaviour など）。0 件なら終了コード 0。"""
import re, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / 'unity/SkywardRuins/Assets'
decl = re.compile(r'^\s*(?:public|internal)?\s*(?:sealed\s+|abstract\s+|partial\s+)*class\s+(\w+)\s*(?:<[^>]*>)?\s*:\s*([\w\.]+)', re.M)
base = {'MonoBehaviour', 'ScriptableObject', 'EditorWindow', 'StateMachineBehaviour'}
classes = {}
for f in root.rglob('*.cs'):
    for m in decl.finditer(f.read_text(encoding='utf-8', errors='ignore')):
        classes.setdefault(m.group(1), []).append((f, m.group(2).split('.')[-1]))
def is_unity(c, seen=()):
    for _, b in classes.get(c, []):
        if b in base or (b not in seen and is_unity(b, seen + (c,))): return True
    return False
bad = [(f, c) for c, lst in classes.items() for f, b in lst if (b in base or is_unity(b)) and f.stem != c]
for f, c in bad: print(f'クラス {c} が {f.relative_to(root)} にある（{c}.cs に置く）')
print(f'Unity が保存するクラスのファイル名違い {len(bad)} 件')
sys.exit(1 if bad else 0)
