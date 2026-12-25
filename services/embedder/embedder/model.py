from collections.abc import Sequence
from typing import Protocol

import numpy as np
import torch
from transformers import ClapModel, ClapProcessor

from embedder.config import MODEL_ID, MODEL_REVISION, SAMPLE_RATE

TEXT_TEMPLATE = "the sound of {}"


class Embedder(Protocol):
    def embed_text(self, text: str) -> np.ndarray: ...

    def embed_windows(self, windows: Sequence[np.ndarray]) -> np.ndarray: ...


def normalise(vectors: np.ndarray) -> np.ndarray:
    return vectors / np.linalg.norm(vectors, axis=-1, keepdims=True)


def combine(vectors: np.ndarray, weights: Sequence[float]) -> np.ndarray:
    return normalise(np.average(normalise(vectors), axis=0, weights=weights))


def pick_device(override: str | None) -> str:
    if override:
        return override
    if torch.backends.mps.is_available():
        return "mps"
    return "cuda" if torch.cuda.is_available() else "cpu"


class ClapEmbedder:
    def __init__(self, device: str) -> None:
        self.device = device
        self.processor = ClapProcessor.from_pretrained(MODEL_ID, revision=MODEL_REVISION)
        self.model = ClapModel.from_pretrained(MODEL_ID, revision=MODEL_REVISION).to(device).eval()

    def embed_text(self, text: str, template: str = TEXT_TEMPLATE) -> np.ndarray:
        inputs = self.processor(
            text=[template.format(text)], return_tensors="pt", truncation=True
        ).to(self.device)
        with torch.inference_mode():
            output = self.model.get_text_features(**inputs)
        return normalise(output.pooler_output.cpu().numpy())[0]

    def embed_windows(self, windows: Sequence[np.ndarray]) -> np.ndarray:
        inputs = self.processor(
            audio=list(windows), sampling_rate=SAMPLE_RATE, return_tensors="pt"
        ).to(self.device)
        with torch.inference_mode():
            output = self.model.get_audio_features(**inputs)
        return output.pooler_output.cpu().numpy()


def load_clap(device: str | None) -> ClapEmbedder:
    embedder = ClapEmbedder(pick_device(device))
    embedder.embed_text("warm up")
    embedder.embed_windows([np.full(SAMPLE_RATE, 0.1, dtype=np.float32)])
    return embedder
