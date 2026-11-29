"""Bump ?v= on every reference to the given asset file names: python tests/bump.py site.css home.js"""
import pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
names = sys.argv[1:]
for path in [*root.glob("*.html"), *root.glob("*/index.html"), *root.glob("assets/**/*.html"), *root.glob("assets/*.js")]:
    text = path.read_text(encoding="utf8")
    new = text
    for name in names:
        new = re.sub(rf"({re.escape(name)}\?v=)(\d+)", lambda m: m.group(1) + str(int(m.group(2)) + 1), new)
    if new != text:
        path.write_text(new, encoding="utf8", newline="\n")
        print("updated", path.relative_to(root))
