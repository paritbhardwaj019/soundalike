import numpy as np
import pytest

from embedder.audio import prepare, waveform_peaks
from embedder.errors import ServiceError
from embedder.model import combine
from tests.signals import RATE, encode, tone


@pytest.mark.parametrize("container", ["WAV", "MP3", "FLAC", "OGG"])
def test_formats_decode_and_resample(container: str) -> None:
    audio = prepare(encode(tone(1.0), container=container))
    assert abs(audio.duration_ms - 1000) <= 60
    assert abs(len(audio.windows[0]) - 48_000) < 3000
    assert len(audio.peaks) == 96
    assert max(audio.peaks) == 1
    assert min(audio.peaks) >= 0


def test_stereo_is_downmixed() -> None:
    left = tone(1.0)
    audio = prepare(encode(np.stack([left, np.zeros_like(left)], axis=1)))
    assert audio.windows[0].ndim == 1
    assert np.abs(audio.windows[0]).max() == pytest.approx(0.25, abs=0.01)


def test_long_audio_is_windowed_and_weighted() -> None:
    audio = prepare(encode(tone(25.0, 8000), 8000))
    assert [len(window) for window in audio.windows] == [480_000, 480_000, 240_000]
    assert audio.weights == [1.0, 1.0, 0.5]


def test_silent_window_is_skipped() -> None:
    samples = np.concatenate([tone(10.0, 8000), np.zeros(80_000, dtype=np.float32)])
    assert len(prepare(encode(samples, 8000)).windows) == 1


def test_short_tail_barely_moves_the_average() -> None:
    combined = combine(np.array([[1.0, 0.0], [0.0, 1.0]]), [1.0, 0.01])
    assert combined[0] > 0.999
    assert np.linalg.norm(combined) == pytest.approx(1)


def test_peaks_work_with_fewer_samples_than_bars() -> None:
    peaks = waveform_peaks(np.array([0.1, -0.2], dtype=np.float32))
    assert len(peaks) == 96
    assert max(peaks) == 1


def test_exactly_sixty_seconds_is_accepted() -> None:
    assert prepare(encode(tone(60.0, 8000), 8000)).duration_ms == 60_000


def nan_wav() -> bytes:
    samples = tone(0.1)
    samples[5] = np.nan
    return encode(samples, subtype="FLOAT")


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (b"", "empty"),
        (b"not audio at all" * 100, "decoded"),
        (encode(np.zeros(0, dtype=np.float32)), "empty"),
        (encode(np.zeros(RATE, dtype=np.float32)), "silent"),
        (nan_wav(), "non-finite"),
        (encode(tone(60.5, 8000), 8000), "60 seconds"),
        (encode(tone(62.0, 8000), 8000, "FLAC"), "60 seconds"),
        (encode(tone(120.0, 8000), 8000, "MP3"), "60 seconds"),
        (encode(tone(1.0), container="AIFF"), "supported"),
    ],
)
def test_rejections(data: bytes, message: str) -> None:
    with pytest.raises(ServiceError, match=message) as caught:
        prepare(data)
    assert caught.value.status == 422


def test_header_overstating_length_is_bounded_by_the_file() -> None:
    data = bytearray(encode(tone(1.0, 8000), 8000))
    data[40:44] = (2**31).to_bytes(4, "little")
    assert prepare(bytes(data)).duration_ms == 1000
