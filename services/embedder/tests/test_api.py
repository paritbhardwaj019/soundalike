import threading
import time
from collections.abc import Iterator, Sequence

import numpy as np
import pytest
from fastapi.testclient import TestClient

from embedder.app import create_app
from embedder.config import MAX_AUDIO_BYTES, MAX_PENDING_REQUESTS, Settings, load_settings
from tests.signals import encode, tone

SETTINGS = Settings(secret="s3cret", device=None, host="127.0.0.1", port=8100)
AUTH = {"authorization": "Bearer s3cret"}


class FakeModel:
    def __init__(self) -> None:
        self.gate = threading.Event()
        self.gate.set()

    def embed_text(self, text: str) -> np.ndarray:
        self.gate.wait(5)
        if text == "boom":
            raise RuntimeError("secret internals")
        return np.eye(512)[0]

    def embed_windows(self, windows: Sequence[np.ndarray]) -> np.ndarray:
        return np.ones((len(windows), 512))


def wait_until_ready(client: TestClient) -> None:
    for _ in range(100):
        if client.get("/health").status_code == 200:
            return
        time.sleep(0.01)
    raise AssertionError("never became ready")


@pytest.fixture
def model() -> FakeModel:
    return FakeModel()


@pytest.fixture
def client(model: FakeModel) -> Iterator[TestClient]:
    app = create_app(SETTINGS, lambda _: model)
    with TestClient(app, raise_server_exceptions=False) as test_client:
        wait_until_ready(test_client)
        yield test_client


def test_secret_is_required() -> None:
    with pytest.raises(RuntimeError):
        load_settings({})


def test_health_is_503_until_loaded() -> None:
    release = threading.Event()

    def load(_: str | None) -> FakeModel:
        release.wait(5)
        return FakeModel()

    with TestClient(create_app(SETTINGS, load)) as client:
        assert client.get("/health").status_code == 503
        response = client.post("/embed/text", json={"text": "kick"}, headers=AUTH)
        assert response.status_code == 503
        release.set()
        wait_until_ready(client)


@pytest.mark.parametrize("path", ["/embed/text", "/embed/audio"])
@pytest.mark.parametrize("header", [None, "Bearer wrong", "s3cret", "Bearer s3crét"])
def test_auth(client: TestClient, path: str, header: str | None) -> None:
    headers = {} if header is None else {"authorization": header.encode("latin-1")}
    response = client.post(path, content=b"x", headers=headers)
    assert response.status_code == 401
    assert response.json()["error"]["message"]


def test_text(client: TestClient) -> None:
    body = client.post("/embed/text", json={"text": "kick drum"}, headers=AUTH).json()
    assert len(body["embedding"]) == 512
    assert body["model"] == "laion/larger_clap_music_and_speech"


@pytest.mark.parametrize(
    "content",
    [b"", b"nope", b"{}", b'{"text":"   "}', b'{"text":5}', b'{"text":"%s"}' % (b"a" * 201)],
)
def test_bad_text(client: TestClient, content: bytes) -> None:
    response = client.post("/embed/text", content=content, headers=AUTH)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"


def test_oversize_text(client: TestClient) -> None:
    response = client.post("/embed/text", content=b"a" * 9000, headers=AUTH)
    assert response.status_code == 413


def test_audio(client: TestClient) -> None:
    body = client.post("/embed/audio", content=encode(tone(0.5)), headers=AUTH).json()
    assert len(body["embedding"]) == 512
    assert np.linalg.norm(body["embedding"]) == pytest.approx(1)
    assert body["durationMs"] == 500
    assert len(body["peaks"]) == 96


@pytest.mark.parametrize(
    "content", [b"", b"junk" * 50, encode(np.zeros(4000)), encode(tone(61, 8000), 8000)]
)
def test_bad_audio(client: TestClient, content: bytes) -> None:
    response = client.post("/embed/audio", content=content, headers=AUTH)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "unsupported_audio"


def test_declared_oversize(client: TestClient) -> None:
    response = client.post("/embed/audio", content=bytes(MAX_AUDIO_BYTES + 1), headers=AUTH)
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


def test_streamed_oversize_without_content_length(client: TestClient) -> None:
    chunks = (bytes(1024 * 1024) for _ in range(11))
    response = client.post("/embed/audio", content=chunks, headers=AUTH)
    assert response.status_code == 413


def test_unexpected_errors_are_opaque(client: TestClient) -> None:
    response = client.post("/embed/text", json={"text": "boom"}, headers=AUTH)
    assert response.status_code == 500
    assert response.json() == {"error": {"code": "internal", "message": "Embedding failed"}}


def test_unknown_route(client: TestClient) -> None:
    assert client.get("/nope").json()["error"]["code"] == "not_found"


def test_queue_is_bounded_and_health_stays_responsive(client: TestClient, model: FakeModel) -> None:
    model.gate.clear()
    statuses: list[int] = []

    def call() -> None:
        response = client.post("/embed/text", json={"text": "kick"}, headers=AUTH)
        statuses.append(response.status_code)

    threads = [threading.Thread(target=call) for _ in range(MAX_PENDING_REQUESTS + 3)]
    for thread in threads:
        thread.start()
    for _ in range(300):
        if len(statuses) == 3:
            break
        time.sleep(0.01)
    assert statuses == [503, 503, 503]
    assert client.get("/health").status_code == 200
    model.gate.set()
    for thread in threads:
        thread.join(5)
    assert statuses.count(200) == MAX_PENDING_REQUESTS
