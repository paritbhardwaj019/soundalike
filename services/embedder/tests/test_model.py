import numpy as np
import pytest

from embedder.audio import prepare
from embedder.model import ClapEmbedder, combine, load_clap
from tests.signals import encode, hat, kick

pytestmark = pytest.mark.model


@pytest.fixture(scope="module")
def clap() -> ClapEmbedder:
    return load_clap(None)


def embed(clap: ClapEmbedder, data: bytes) -> np.ndarray:
    audio = prepare(data)
    return combine(clap.embed_windows(audio.windows), audio.weights)


def test_embeddings_are_512_long_and_normalised(clap: ClapEmbedder) -> None:
    for vector in (clap.embed_text("kick drum"), embed(clap, encode(kick()))):
        assert vector.shape == (512,)
        assert np.linalg.norm(vector) == pytest.approx(1, abs=1e-5)


def test_mp3_stays_close_to_the_original(clap: ClapEmbedder) -> None:
    for sound in (kick(), hat()):
        similarity = embed(clap, encode(sound)) @ embed(clap, encode(sound, container="MP3"))
        print(f"wav vs mp3 cosine {similarity:.4f}")
        assert similarity > 0.85


def test_kick_and_hat_are_further_apart_than_their_variations(clap: ClapEmbedder) -> None:
    kick_a, kick_b = (embed(clap, encode(x)) for x in (kick(), kick(start=160, decay=11)))
    hat_a, hat_b = (embed(clap, encode(x)) for x in (hat(), hat(decay=35, seed=1)))
    across = kick_a @ hat_a
    print(f"kick~kick {kick_a @ kick_b:.4f} hat~hat {hat_a @ hat_b:.4f} kick~hat {across:.4f}")
    assert kick_a @ kick_b > across
    assert hat_a @ hat_b > across


def test_long_audio_embeds_across_windows(clap: ClapEmbedder) -> None:
    vector = embed(clap, encode(np.tile(kick(), 25)))
    assert np.linalg.norm(vector) == pytest.approx(1, abs=1e-5)
