from pathlib import Path
from setuptools import find_packages, setup

ROOT = Path(__file__).parent
setup(
    name="decidekit",
    version="0.1.0",
    description="Compact, endpoint-agnostic SystemOne decision client and human-confirmed interview state machine",
    long_description=(ROOT / "README.md").read_text(),
    long_description_content_type="text/markdown",
    author="weslien",
    url="https://github.com/weslien/decidekit",
    platforms=["any"],
    license="Apache-2.0",
    python_requires=">=3.9",
    packages=find_packages(where="src"),
    package_dir={"": "src"},
    install_requires=[],
    data_files=[
        ("share/decidekit/skills", ["skills/decidekit/SKILL.md", "skills/decidekit/references/endpoint-contract.md", "skills/decidekit/references/evaluation.md"]),
        ("share/decidekit/examples", ["examples/pipeline_interview.py"]),
        ("share/decidekit", ["AGENTS.md", "NOTICE", "LICENSE"]),
    ],
)
