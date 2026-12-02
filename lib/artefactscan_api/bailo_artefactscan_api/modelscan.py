"""Utilities for interacting with ModelScan configuration and artefact validation."""

from __future__ import annotations

from collections.abc import Callable
from copy import deepcopy
from io import BytesIO
from pathlib import Path
from pickle import UnpicklingError
from pickletools import genops
from typing import Any

from modelscan.middlewares.format_via_extension import FormatViaExtensionMiddleware
from modelscan.model import Model
from modelscan.settings import DEFAULT_SETTINGS

UPSTREAM_FORMAT_MIDDLEWARE = "modelscan.middlewares.FormatViaExtensionMiddleware"
CASE_INSENSITIVE_FORMAT_MIDDLEWARE = "bailo_artefactscan_api.modelscan.CaseInsensitiveFormatViaExtensionMiddleware"


class CaseInsensitiveFormatViaExtensionMiddleware(FormatViaExtensionMiddleware):
    """Assign model formats by file extension, ignoring case (e.g. `model.PKL` or zip member `DATA.PKL`)."""

    def __call__(self, model: Model, call_next: Callable[[Model], None]) -> None:
        extension = model.get_source().suffix.casefold()
        formats = [
            model_format
            for model_format, extensions in self._settings["formats"].items()
            if extension in {ext.casefold() for ext in extensions}
        ]
        if formats:
            model.set_context("formats", (model.get_context("formats") or []) + formats)

        call_next(model)


def build_default_modelscan_settings() -> dict[str, Any]:
    """Build ModelScan's default settings with the format middleware swapped for a case-insensitive one.

    :return: ModelScan settings dict
    """
    settings = deepcopy(DEFAULT_SETTINGS)
    middlewares = settings["middlewares"]
    middlewares[CASE_INSENSITIVE_FORMAT_MIDDLEWARE] = middlewares.pop(UPSTREAM_FORMAT_MIDDLEWARE)
    return settings


def extract_supported_file_types(settings: dict[str, Any]) -> set[str]:
    """
    Extract all supported file extensions from:
    - supported_zip_extensions
    - scanners[*].supported_extensions
    - middlewares[*].formats[*]

    :param settings: modelscan settings config dict to parse
    :return: set of file extensions (lowercase, including leading dot) that modelscan will run on
    """
    supported: set[str] = set()

    # Top-level zip extensions
    supported.update(settings.get("supported_zip_extensions", []))

    # Extensions from each scanner
    scanners = settings.get("scanners", {})
    if isinstance(scanners, dict):
        for scanner in scanners.values():
            if not isinstance(scanner, dict):
                continue
            supported.update(scanner.get("supported_extensions", []))

    # Extensions from each middleware's format map
    middlewares = settings.get("middlewares", {})
    if isinstance(middlewares, dict):
        for middleware in middlewares.values():
            if not isinstance(middleware, dict):
                continue

            formats = middleware.get("formats", {})
            if not isinstance(formats, dict):
                continue

            for extensions in formats.values():
                if not isinstance(extensions, (list, set, tuple)):
                    continue
                supported.update(extensions)

    # Normalise all extensions to lowercase before returning
    return {ext.casefold() for ext in supported}


def is_valid_pickle(file_path: Path, max_bytes: int = 2 * 1024 * 1024) -> bool:
    """Safely checks if a given file is a valid Pickle file.

    :param file_path: file path to be scanned
    :param max_bytes: maximum number of bytes to read in, defaults to 2*1024*1024
    :return: whether the read bytes are a Pickle file (or not)
    """
    with open(file_path, "rb") as f:
        data = f.read(max_bytes)

    if not data:
        return False

    try:
        # Attempt to iterate through all opcodes
        ops = list(genops(BytesIO(data)))
        return bool(ops)
    except (ValueError, UnpicklingError):
        return False
