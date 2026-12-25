import asyncio
import hmac
import logging
from collections.abc import AsyncIterator, Callable
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.exceptions import HTTPException

from embedder.audio import prepare
from embedder.config import (
    MAX_AUDIO_BYTES,
    MAX_PENDING_REQUESTS,
    MAX_TEXT_BODY_BYTES,
    MAX_TEXT_CHARS,
    MODEL_ID,
    Settings,
)
from embedder.errors import ServiceError
from embedder.model import Embedder, combine, load_clap

logger = logging.getLogger("uvicorn.error")


class TextRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    text: str = Field(min_length=1, max_length=MAX_TEXT_CHARS)


def error_response(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


async def read_limited(request: Request, limit: int) -> bytes:
    too_large = ServiceError(413, "file_too_large", f"Request body exceeds {limit} bytes")
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > limit:
        raise too_large
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > limit:
            raise too_large
    return bytes(body)


def create_app(settings: Settings, load: Callable[[str | None], Embedder] = load_clap) -> FastAPI:
    worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="clap")
    model: Embedder | None = None
    pending = 0

    def load_model() -> None:
        nonlocal model
        model = load(settings.device)
        logger.info("Model ready on %s", getattr(model, "device", "unknown"))

    def log_load_failure(task: asyncio.Future[None]) -> None:
        if not task.cancelled() and (error := task.exception()):
            logger.error("Model failed to load", exc_info=error)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        loading = asyncio.get_running_loop().run_in_executor(worker, load_model)
        loading.add_done_callback(log_load_failure)
        yield
        worker.shutdown(cancel_futures=True)

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    @asynccontextmanager
    async def admitted(request: Request) -> AsyncIterator[Embedder]:
        nonlocal pending
        expected = f"Bearer {settings.secret}".encode()
        given = request.headers.get("authorization", "").encode("latin-1")
        if not hmac.compare_digest(given, expected):
            raise ServiceError(401, "invalid_request", "Missing or wrong bearer secret")
        if model is None:
            raise ServiceError(503, "embedder_unavailable", "Model is not ready")
        if pending >= MAX_PENDING_REQUESTS:
            raise ServiceError(503, "embedder_unavailable", "Too many requests in progress")
        pending += 1
        try:
            yield model
        finally:
            pending -= 1

    async def in_worker[T](work: Callable[[], T]) -> T:
        return await asyncio.get_running_loop().run_in_executor(worker, work)

    @app.get("/health")
    async def health() -> JSONResponse:
        if model is None:
            return error_response(503, "embedder_unavailable", "Model is not ready")
        return JSONResponse({"status": "ok"})

    @app.post("/embed/text")
    async def embed_text(request: Request) -> JSONResponse:
        async with admitted(request) as clap:
            body = await read_limited(request, MAX_TEXT_BODY_BYTES)
            try:
                text = TextRequest.model_validate_json(body).text
            except ValidationError as error:
                message = f'Body must be {{"text": string}} of 1 to {MAX_TEXT_CHARS} characters'
                raise ServiceError(422, "invalid_request", message) from error
            vector = await in_worker(lambda: clap.embed_text(text))
            return JSONResponse({"embedding": vector.tolist(), "model": MODEL_ID})

    @app.post("/embed/audio")
    async def embed_audio(request: Request) -> JSONResponse:
        async with admitted(request) as clap:
            body = await read_limited(request, MAX_AUDIO_BYTES)

            def work() -> dict[str, object]:
                audio = prepare(body)
                vector = combine(clap.embed_windows(audio.windows), audio.weights)
                return {
                    "embedding": vector.tolist(),
                    "model": MODEL_ID,
                    "durationMs": audio.duration_ms,
                    "peaks": audio.peaks,
                }

            return JSONResponse(await in_worker(work))

    @app.exception_handler(ServiceError)
    async def service_error(_: Request, error: ServiceError) -> JSONResponse:
        return error_response(error.status, error.code, error.message)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, error: HTTPException) -> JSONResponse:
        code = "not_found" if error.status_code == 404 else "invalid_request"
        return error_response(error.status_code, code, str(error.detail))

    @app.exception_handler(Exception)
    async def unexpected(_: Request, __: Exception) -> JSONResponse:
        return error_response(500, "internal", "Embedding failed")

    return app
