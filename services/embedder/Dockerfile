FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv

FROM python:3.13-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f AS build
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_NO_CACHE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN set -eu; \
    skipped="$(grep -oE '^name = "(torch|triton|nvidia-[^"]+|cuda-[^"]+)"' uv.lock | cut -d'"' -f2 | sed 's/^/--no-emit-package /')"; \
    torch="$(grep -A1 '^name = "torch"$' uv.lock | sed -n 's/^version = "\(.*\)"$/\1/p' | head -n1)"; \
    uv export --frozen --no-dev --no-emit-project $skipped -o requirements.txt; \
    uv venv /opt/venv; \
    uv pip install --python /opt/venv --no-deps --index-url https://download.pytorch.org/whl/cpu "torch==$torch"; \
    uv pip install --python /opt/venv --no-deps --require-hashes -r requirements.txt; \
    uv pip check --python /opt/venv

FROM build AS test
COPY embedder embedder
COPY tests tests
RUN uv export --frozen --only-group dev --no-emit-project -o dev.txt \
    && uv pip install --python /opt/venv --no-deps --require-hashes -r dev.txt \
    && /opt/venv/bin/ruff check \
    && /opt/venv/bin/ruff format --check \
    && /opt/venv/bin/python -m pytest

FROM build AS model
COPY embedder/__init__.py embedder/config.py embedder/
ENV HF_HOME=/opt/hf
RUN /opt/venv/bin/python -c "from huggingface_hub import snapshot_download; from embedder.config import MODEL_ID, MODEL_REVISION; snapshot_download(MODEL_ID, revision=MODEL_REVISION)"

FROM python:3.13-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f
ENV PATH=/opt/venv/bin:$PATH \
    HF_HOME=/opt/hf \
    HF_HUB_OFFLINE=1 \
    PYTHONUNBUFFERED=1 \
    TOKENIZERS_PARALLELISM=false \
    OMP_NUM_THREADS=2 \
    EMBEDDER_HOST=0.0.0.0 \
    EMBEDDER_PORT=8100
WORKDIR /app
COPY --from=build /opt/venv /opt/venv
COPY --from=model /opt/hf /opt/hf
COPY embedder embedder
RUN useradd --system --uid 10001 --create-home app
USER 10001
EXPOSE 8100
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
    CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen(f\"http://127.0.0.1:{os.environ['EMBEDDER_PORT']}/health\", timeout=4)"]
CMD ["python", "-m", "embedder"]
