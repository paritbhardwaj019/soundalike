import json
import random
import re
import sys
import zipfile
from pathlib import Path

import numpy as np

from embedder.audio import prepare
from embedder.errors import ServiceError
from embedder.model import combine, load_clap

DOWNLOADS = Path(__file__).resolve().parents[3] / "data" / "downloads"
PATTERNS = {
    "kick": "kick",
    "snare": "snare",
    "clap": "clap",
    "hat": r"hi[-_ ]?hat|hat(?![a-z])",
    "tom": r"(?<![a-z])tom(?![a-z])",
    "cymbal": r"cymbal|crash|(?<![a-z])ride(?![a-z])",
}
QUERIES = {
    "kick": ["kick drum", "kick"],
    "snare": ["snare drum", "snare"],
    "clap": ["hand clap", "clap"],
    "hat": ["hi-hat", "hihat"],
    "tom": ["tom drum", "tom"],
    "cymbal": ["cymbal", "crash cymbal"],
}
TEMPLATES = ["{}", "the sound of {}", "This is a {} sound."]
PER_CATEGORY = 24
TOP = 5


def category_of(name: str) -> str | None:
    found = [category for category, pattern in PATTERNS.items() if re.search(pattern, name)]
    return found[0] if len(found) == 1 else None


def main() -> None:
    licenses = json.loads((DOWNLOADS / "licenses.json").read_text())
    clap = load_clap(None, *sys.argv[1:3])
    with zipfile.ZipFile(DOWNLOADS / "one_shot_percussive_sounds.zip") as archive:
        entries = {
            Path(entry).stem: entry for entry in archive.namelist() if entry.endswith(".wav")
        }
        candidates: dict[str, list[str]] = {category: [] for category in PATTERNS}
        for sound_id, info in sorted(licenses.items()):
            category = category_of(info["name"].lower())
            if category and "publicdomain/zero" in info["license"] and sound_id in entries:
                candidates[category].append(entries[sound_id])
        labels: list[str] = []
        vectors: list[np.ndarray] = []
        for category, names in candidates.items():
            random.Random(0).shuffle(names)
            for entry in names:
                if labels.count(category) == PER_CATEGORY:
                    break
                try:
                    audio = prepare(archive.read(entry))
                except ServiceError as error:
                    print(f"skipped {entry}: {error.message}", file=sys.stderr)
                    continue
                vectors.append(combine(clap.embed_windows(audio.windows), audio.weights))
                labels.append(category)
    matrix = np.stack(vectors)
    truth = np.array(labels)
    print({category: labels.count(category) for category in PATTERNS})

    similarity = matrix @ matrix.T
    np.fill_diagonal(similarity, -np.inf)
    same = truth[np.argsort(-similarity, axis=1)[:, :TOP]] == truth[:, None]
    print(f"nearest {TOP} same category: {same.mean():.3f}")
    for category in PATTERNS:
        print(f"  {category}: {same[truth == category].mean():.3f}")

    for template in TEMPLATES:
        scores = {}
        for category, queries in QUERIES.items():
            for query in queries:
                order = np.argsort(-(matrix @ clap.embed_text(query, template)))[:TOP]
                scores[query] = float((truth[order] == category).mean())
        print(f"template {template!r}: mean P@{TOP} {np.mean(list(scores.values())):.3f} {scores}")


main()
