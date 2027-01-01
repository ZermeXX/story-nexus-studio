"""Local Nexus Studio checks. No package installation or remote services."""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[3]
SKILLS = (
    "graphify", "systematic-debugging", "data-visualization",
    "geospatial-and-cartographic-visualization",
    "vercel-react-best-practices", "frontend-testing-debugging",
)
SOURCES = (
    "src/components/HyperFramesPanel.tsx",
    "src/utils/hyperframesRecipe.ts",
    "src/utils/nexusMap.ts",
    "src/utils/nexusInfographic.ts",
    "src/utils/nexusMotion.ts",
)
TESTS = {
    "map": "tests/nexus-map.test.ts",
    "infographic": "tests/nexus-infographic.test.ts",
    "recipe": "tests/hyperframes-recipe.test.ts",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=["status", "graph", *TESTS, *SKILLS, "browser"])
    task = parser.parse_args().task
    if task in SKILLS:
        skill = Path.home() / ".agents" / "skills" / task / "SKILL.md"
        if not skill.is_file():
            parser.error(f"Missing local skill: {task}")
        print(skill.read_text(encoding="utf-8"))
        return 0
    if task == "browser":
        return subprocess.run([sys.executable, "tests/browser-ui-isolation.py"], cwd=ROOT).returncode
    if task == "status":
        missing = False
        for name in SKILLS:
            path = Path.home() / ".agents" / "skills" / name / "SKILL.md"
            present = path.is_file()
            print(name, path if present else "MISSING")
            missing |= not present
        return int(missing)
    if task == "graph":
        if not shutil.which("graphify"):
            parser.error("Graphify CLI unavailable")
        with tempfile.TemporaryDirectory() as tmp:
            for source in SOURCES:
                path = (ROOT / source).resolve()
                if not path.is_relative_to(ROOT):
                    parser.error("Source outside repository")
                target = Path(tmp) / source
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(path, target)
            result = subprocess.run(["graphify", "update", "."], cwd=tmp)
            report = Path(tmp) / "graphify-out" / "GRAPH_REPORT.md"
            if result.returncode or not report.is_file():
                return result.returncode or 1
            print(report.read_text(encoding="utf-8"))
        return 0
    test = TESTS[task]
    if not (ROOT / test).is_file():
        parser.error("Test unavailable: " + test)
    if not shutil.which("bun"):
        parser.error("Bun unavailable")
    return subprocess.run(["bun", "test", test], cwd=ROOT).returncode


if __name__ == "__main__":
    sys.exit(main())
