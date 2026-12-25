"""Attach compiled A2UI surfaces to a completed chat frame."""

from __future__ import annotations

from typing import Any

from moreai_python.services.a2ui.compile import compile_reply


def attach_a2ui_complete(full_text: str, content: dict[str, Any]) -> str:
    composed = compile_reply(full_text)
    if composed is None:
        return full_text
    text = composed["text"]
    content["response"] = text
    content["response_text"] = text
    if composed.get("a2ui"):
        content["a2ui"] = composed["a2ui"]
    content["a2ui_parts"] = composed["parts"]
    return text
