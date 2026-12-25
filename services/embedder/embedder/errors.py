class ServiceError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def unsupported_audio(message: str) -> ServiceError:
    return ServiceError(422, "unsupported_audio", message)
