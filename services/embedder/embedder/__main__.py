import uvicorn

from embedder.app import create_app
from embedder.config import load_settings

settings = load_settings()
uvicorn.run(create_app(settings), host=settings.host, port=settings.port)
