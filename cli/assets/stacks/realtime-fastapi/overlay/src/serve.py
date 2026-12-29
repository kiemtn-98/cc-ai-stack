"""Production entry point: the port comes from PORT."""

import logging
import os
import sys

import uvicorn

from app.config import ConfigError, get_settings
from app.logs import setup_logging

if __name__ == "__main__":
    try:
        port = get_settings().port
    except ConfigError as error:
        setup_logging(os.environ.get("LOG_FORMAT", ""))
        logging.getLogger("config").error("%s", error)
        sys.exit(1)
    # The application configures the logs; its own access log replaces uvicorn's.
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=port,
        log_config=None,
        access_log=False,
        # Should a stream stay open after the signal, it is not waited for: Docker kills after 10 s.
        timeout_graceful_shutdown=8,
    )
