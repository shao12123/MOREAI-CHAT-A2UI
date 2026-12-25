"""Strip a leftover client catalog appendix from the user prompt.

The catalog now lives in the server system prompt. Older clients still append
``[a2ui-compose]``; that block must not be saved, titled, or sent to the model.
"""

from __future__ import annotations

import re

_COMPOSE_BLOCK = re.compile(r"\n*\[a2ui-compose\][\s\S]*?\[/a2ui-compose\]\s*", re.IGNORECASE)


def strip_a2ui_compose_request(text: str) -> str:
    if not isinstance(text, str) or "[a2ui-compose]" not in text.lower():
        return text if isinstance(text, str) else ""
    return _COMPOSE_BLOCK.sub("", text).strip()
