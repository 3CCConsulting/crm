"""Build the neutral CRM template package from this repo (CRM-005).

Usage:  python3 tools/build_template.py
Output: dist/crm-template/  (the files a buyer uploads)
        dist/crm-template-<commit>.zip

The template is built from the same app files as the live CRM, so it never drifts.
It swaps in the neutral config, drops CCC's logo and fonts, and refuses to build if
any CCC-specific text is left in the package.
"""
import pathlib, re, shutil, subprocess, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "crm-template"
APP_FILES = ["index.html", "app.js", "google.js", "sample-data.js"]
FORBIDDEN = re.compile(r"\bccc\b|cornett|3ccconsulting|\btack\b|ccc-logo|assets/", re.I)


def commit():
    try:
        return subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "--short", "HEAD"], text=True).strip()
    except Exception:
        return "local"


def build():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    for f in APP_FILES:
        shutil.copy2(ROOT / f, OUT / f)
    # Styles without CCC's brand fonts (the neutral theme uses system fonts).
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    css = "".join(l for l in css.splitlines(keepends=True) if not l.lstrip().startswith("@font-face"))
    (OUT / "styles.css").write_text(css, encoding="utf-8")
    # Neutral config becomes the buyer's config.js.
    cfg = (ROOT / "config.example.js").read_text(encoding="utf-8")
    cfg = re.sub(r"\A(//[^\n]*\n)+", "// Your CRM settings. Edit the name, colors, stages and lists below.\n"
                                      "// Paste your Google OAuth Client ID into google.clientId (see SETUP.md, Part 3).\n", cfg)
    (OUT / "config.js").write_text(cfg, encoding="utf-8")
    for f in ["README.md", "SETUP.md"]:
        shutil.copy2(ROOT / "template" / f, OUT / f)

    problems = []
    for p in sorted(OUT.rglob("*")):
        if p.is_file():
            for n, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
                m = FORBIDDEN.search(line)
                if m:
                    problems.append(f"{p.name}:{n}: '{m.group(0)}' in: {line.strip()[:100]}")
    if problems:
        print("Template build stopped. CCC-specific text found:\n  " + "\n  ".join(problems))
        sys.exit(1)

    z = ROOT / "dist" / f"crm-template-{commit()}.zip"
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
        for p in sorted(OUT.iterdir()):
            zf.write(p, f"crm-template/{p.name}")
    print(f"Built {OUT.relative_to(ROOT)} ({len(list(OUT.iterdir()))} files) and {z.relative_to(ROOT)}")


if __name__ == "__main__":
    build()
