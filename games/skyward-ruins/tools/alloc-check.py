#!/usr/bin/env python3
"""毎フレーム動く処理の中で、ヒープに物を作る書き方（WebGL で GC の引っかかりの元）を探す。

対象: Update / LateUpdate / FixedUpdate / Hud.Tick / View の Draw / Core の Sim.Step と、そこから同じファイルの中で呼ぶメソッド（2 段まで）。
探す書き方: new List/Dictionary/配列・new GameObject・Instantiate・GetComponent・LINQ・文字列の組み立て
（$"..." や + "..."・ToString）・ラムダ（=>）・yield の列挙子を回す foreach。

意図して残す行（値が変わった時だけ作る、まれな場面だけ通る など）は行末に `// alloc-ok: 理由` を書く。
残った件数が 0 なら成功（終了コード 0）。Unity が無くても回せる。
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent / "unity/SkywardRuins/Assets/SkywardRuins"
DIRS = ["Runtime", "Core"]   # Core の Sim.Step も 1 フレームに 1 回以上呼ばれる
ENTRY = re.compile(r"\b(?:void\s+(Update|LateUpdate|FixedUpdate)\s*\(\s*\)|void\s+(Tick)\s*\(|override\s+void\s+(Draw)\s*\(|public\s+void\s+(Step)\s*\(InputFrame)")
PATTERNS = [
    (r"\bnew\s+(List|Dictionary|HashSet|Queue|Stack)<", "コレクションを new"),
    (r"\bnew\s+[A-Za-z_][\w.]*\s*\[|\bnew\s*\[\s*\]", "配列を new"),
    (r"\bnew\s+GameObject\b|\bInstantiate\s*\(", "GameObject を作る"),
    (r"\bGetComponent(InChildren|InParent)?\s*<", "GetComponent"),
    (r"\.(Where|Select|OrderBy|Any|ToList|ToArray|Count)\s*\(", "LINQ"),
    (r"\$\"|\"\s*\+|\+\s*\"|\.ToString\s*\(|string\.(Format|Join|Concat)\s*\(", "文字列を組み立て"),
    (r"=>", "ラムダ（クロージャ）"),
]

def strip_comments(line):
    # 文字列の中の // は無視して、行末コメントを外す
    out, q = [], False
    i = 0
    while i < len(line):
        c = line[i]
        if c == '"' and (i == 0 or line[i - 1] != '\\'): q = not q
        if not q and line.startswith("//", i): break
        out.append(c); i += 1
    return "".join(out)

def body_range(lines, start):
    """start 行から始まるメソッドの { } の範囲（行番号）。式本体 => の 1 行メソッドはその行だけ。"""
    depth, opened = 0, False
    for j in range(start, len(lines)):
        code = strip_comments(lines[j])
        if not opened and "=>" in code and "{" not in code.split("=>")[0] and j == start and ";" in code:
            return start, start
        for c in code:
            if c == "{": depth += 1; opened = True
            elif c == "}": depth -= 1
        if opened and depth <= 0: return start, j
    return start, len(lines) - 1

def methods(lines):
    """メソッド名 → 宣言行。"""
    out = {}
    decl = re.compile(r"^\s*(?:(?:public|private|protected|internal|static|override|virtual|readonly)\s+)*[\w<>\[\],.()\s]+?\s+(\w+)\s*\([^;]*\)\s*(\{|=>|$)")
    for i, l in enumerate(lines):
        m = decl.match(strip_comments(l))
        if m and m.group(1) not in ("if", "for", "foreach", "while", "switch", "return", "new", "using", "catch", "lock"):
            out.setdefault(m.group(1), i)
    return out

def yield_methods(lines, ms):
    names = set()
    for name, i in ms.items():
        a, b = body_range(lines, i)
        if any(re.search(r"\byield\s+return\b", strip_comments(lines[k])) for k in range(a, b + 1)): names.add(name)
    return names

def scan(path):
    lines = path.read_text(encoding="utf-8").split("\n")
    ms = methods(lines); yields = yield_methods(lines, ms); decl_lines = set(ms.values())
    todo = [(i, next(g for g in m.groups() if g), 0) for i, l in enumerate(lines) for m in [ENTRY.search(strip_comments(l))] if m]
    seen, found = set(), []
    while todo:
        start, name, depth = todo.pop()
        if start in seen: continue
        seen.add(start)
        a, b = body_range(lines, start)
        for k in range(a + (0 if a == b else 1), b + 1):
            raw = lines[k]; code = strip_comments(raw)
            if "alloc-ok" in raw: continue   # 意図して残す行（そこから呼ぶメソッドもたどらない）
            is_decl = k in decl_lines   # 式本体のメソッド宣言（=> 1 行）はラムダではない
            for pat, why in PATTERNS:
                if is_decl and why.startswith("ラムダ"): continue
                if re.search(pat, code): found.append((k + 1, name, why, raw.strip()))
            for y in yields:
                if re.search(r"foreach\s*\(.*\bin\s+[\w.]*\b" + y + r"\s*\(", code): found.append((k + 1, name, "yield の列挙子", raw.strip()))
            if depth < 2:
                for call in re.findall(r"\b([A-Z]\w*)\s*\(", code):
                    if call in ms and ms[call] not in seen and call != name: todo.append((ms[call], call, depth + 1))
    return found

def main():
    total = 0
    for p in sorted(q for d in DIRS for q in (ROOT / d).rglob("*.cs")):
        f = scan(p)
        for line, fn, why, src in sorted(set(f)):
            total += 1
            print(f"{p.relative_to(ROOT)}:{line}  [{fn}] {why}: {src[:110]}")
    print(f"毎フレームの処理で物を作る書き方 {total} 件（意図して残す行は // alloc-ok: 理由）")
    return 1 if total else 0

if __name__ == "__main__":
    sys.exit(main())
