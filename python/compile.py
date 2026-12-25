"""把模型交来的 ```a2ui 组合收成前端能画的 surface。

不认识的组件让整段组合失效，回复保持原文。不补固定版式。
"""

from __future__ import annotations

import json
import re
import urllib.parse
from typing import Any

_FENCE = re.compile(r"```[^\n]*\n([\s\S]*?)```", re.IGNORECASE)
_COMPONENTS = {
    "Column", "Row", "Grid", "Card", "List", "Tabs", "Divider",
    "Heading", "Text", "Stat", "Badge", "Progress", "Chart", "DataTable", "Callout", "Caption",
    "Section", "Accordion", "Quote", "CodeBlock", "Alert", "StatGroup", "KeyValueList",
    "TagList", "Timeline", "ComparisonTable", "RadialProgress", "Rating", "Sparkline", "Gauge",
    "PieChart", "LineChart", "AreaChart", "Image", "ImageGrid",
    "AllocationBar", "Scale",
    "Button", "Choice",
}
_IMAGE_SIZES = {"default", "small", "avatar"}
_MAX_IMAGE_GRID = 12
_LAYOUT_ROOTS = {"Column", "Row", "Grid", "Card", "List", "Tabs", "Section"}
_TONES = {"positive", "negative", "accent", "neutral"}
_ALIGNMENTS = {"start", "center", "end", "stretch"}
_DISTRIBUTIONS = {"start", "center", "end", "spaceBetween"}
_KEY = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,31}$")
_MAX_NODES = 48
_MAX_DEPTH = 6
_MAX_TEXT = 800
_CATALOG_ID = "https://moreai.ai/a2ui/chat/v1"
_SURFACE_ID = "chat-a2ui"


def compile_reply(source: str) -> dict[str, Any] | None:
    parts = _split_parts(source)
    if not parts:
        return None
    surfaces = [part for part in parts if part["kind"] == "a2ui"]
    text = "\n\n".join(part["text"] for part in parts if part["kind"] == "markdown").strip()
    if not surfaces and text == source.strip():
        return None
    result: dict[str, Any] = {"text": text, "parts": parts}
    if surfaces:
        result["a2ui"] = surfaces[0]["a2ui"]
    return result


def _repair_json(payload: str) -> str:
    return re.sub(r",\s*([}\]])", r"\1", payload.strip())


def _parse_composition(payload: str) -> dict | None:
    trimmed = payload.strip()
    if not trimmed.startswith("{"):
        return None
    for candidate in (trimmed, _repair_json(trimmed)):
        try:
            parsed = json.loads(candidate)
        except (ValueError, TypeError):
            continue
        if isinstance(parsed, dict) and (isinstance(parsed.get("nodes"), list) or _component_name(parsed)):
            return parsed
    return None


def _intended_composition(payload: str) -> bool:
    return '"component"' in payload and ('"nodes"' in payload or '"children"' in payload)


def _fallback_sentence(payload: str) -> str | None:
    match = re.search(r'"fallback"\s*:\s*"((?:\\.|[^"\\])*)"', payload)
    if not match:
        return None
    try:
        value = json.loads(f'"{match.group(1)}"')
    except (ValueError, TypeError):
        return None
    return value.strip() if isinstance(value, str) and value.strip() else None


def _take_object(payload: str) -> tuple[str, str] | None:
    start = payload.find("{")
    if start < 0:
        return None
    depth = 0
    in_string = False
    escaped = False
    for index, char in enumerate(payload[start:], start):
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return payload[start:index + 1], payload[index + 1:].removeprefix("```").strip()
    return None


def _hide_composition(payload: str) -> tuple[list[dict[str, Any]], bool]:
    surface = _compile(payload, "")
    if surface is not None:
        return [{"kind": "a2ui", "text": surface["fallback"], "a2ui": surface}], True
    if not _intended_composition(payload):
        return [], False
    sentence = _fallback_sentence(payload)
    return ([{"kind": "markdown", "text": sentence}] if sentence else []), True


def _looks_like_composition(payload: str) -> bool:
    return _parse_composition(payload) is not None


def _split_parts(source: str) -> list[dict[str, Any]]:
    if not isinstance(source, str) or not source.strip():
        return []
    parts: list[dict[str, Any]] = []
    cursor = 0
    for match in re.finditer(r"```[^\n]*\n", source):
        if match.start() < cursor:
            continue
        body_start = match.end()
        close = source.find("```", body_start)
        body = source[body_start:] if close < 0 else source[body_start:close]
        taken = _take_object(body)
        payload, rest = (body.strip(), "") if taken is None else taken
        hidden, hide = _hide_composition(payload)
        if not hide:
            continue
        before = source[cursor:match.start()].strip()
        if before:
            parts.append({"kind": "markdown", "text": before})
        parts.extend(hidden)
        if rest:
            parts.append({"kind": "markdown", "text": rest})
        cursor = len(source) if close < 0 else close + 3
        if close < 0:
            break
    after = source[cursor:].strip()
    if not parts:
        bare, hide = _hide_composition(after or source.strip())
        if hide and any(part["kind"] == "a2ui" for part in bare):
            return bare
    if after:
        parts.append({"kind": "markdown", "text": after})
    return parts


def _extract(source: str) -> dict[str, str] | None:
    if not isinstance(source, str) or not source.strip():
        return None
    for match in _FENCE.finditer(source):
        payload = match.group(1).strip()
        if not _looks_like_composition(payload):
            continue
        return {"json": payload, "prose": source.replace(match.group(0), "", 1).strip()}
    bare = source.strip()
    if _looks_like_composition(bare):
        return {"json": bare, "prose": ""}
    return None


def _compile(payload: str, prose: str) -> dict[str, Any] | None:
    parsed = _parse_composition(payload)
    if parsed is None:
        return None
    nodes = parsed.get("nodes")
    if not isinstance(nodes, list):
        nodes = [parsed] if _component_name(parsed) else None
    if not nodes:
        return None
    first = nodes[0] if len(nodes) == 1 and isinstance(nodes[0], dict) else None
    root = first if first and _component_name(first) in _LAYOUT_ROOTS else {
        "component": "Column",
        "gap": 4,
        "children": nodes,
    }
    built: dict[str, Any] = {"components": [], "data": {}}
    state = {"count": 0}
    # 协议只认 id 为 root 的组件当入口。入口下面仍是模型这次交来的组合。
    root_id = _node(root, 0, built, state, "root")
    if not root_id or state["count"] == 0 or state["count"] > _MAX_NODES:
        return None
    fallback = _text(parsed.get("fallback")) or prose or "这块界面没有可单独阅读的文字说明。"
    return {
        "surfaceId": _SURFACE_ID,
        "fallback": fallback,
        "messages": [
            {"version": "1.0", "createSurface": {"surfaceId": _SURFACE_ID, "catalogId": _CATALOG_ID}},
            {"version": "1.0", "updateDataModel": {"surfaceId": _SURFACE_ID, "path": "/", "value": built["data"]}},
            {"version": "1.0", "updateComponents": {"surfaceId": _SURFACE_ID, "components": built["components"]}},
        ],
    }


def _component_name(node: Any) -> str | None:
    if not isinstance(node, dict):
        return None
    component = node.get("component")
    if component in _COMPONENTS:
        return component
    if node.get("type") in _COMPONENTS:
        return node["type"]
    if isinstance(node.get("categories"), list) and isinstance(node.get("series"), list):
        return "Chart"
    columns = node.get("columns")
    if isinstance(columns, list) and columns and isinstance(node.get("rows"), list):
        return "DataTable"
    return None


def _node(
    node: Any,
    depth: int,
    built: dict[str, Any],
    state: dict[str, int],
    component_id: str | None = None,
    parent: str | None = None,
) -> str | None:
    if not isinstance(node, dict) or depth > _MAX_DEPTH:
        return None
    name = _component_name(node)
    if name not in _COMPONENTS:
        return None
    state["count"] += 1
    if state["count"] > _MAX_NODES:
        return None
    if component_id is None:
        component_id = f"{name.lower()}_{state['count']}"
    if name in {"Column", "Grid", "Row"}:
        return _container(name, component_id, node, depth, built, state)
    if name == "Card":
        return _card(component_id, node, depth, built, state, parent)
    if name == "List":
        return _list(component_id, node, depth, built, state)
    if name == "Tabs":
        return _tabs(component_id, node, depth, built, state)
    if name == "Divider":
        built["components"].append({"id": component_id, "component": "Divider"})
        return component_id
    if name == "Text":
        return _text_block(component_id, node, built)
    if name == "Badge":
        return _badge(component_id, node, built)
    if name == "Progress":
        return _progress(component_id, node, built)
    if name == "Heading":
        return _heading(component_id, node, built)
    if name == "Stat":
        return _stat(component_id, node, built)
    if name == "Chart":
        return _chart(component_id, node, built)
    if name == "DataTable":
        return _table(component_id, node, built)
    if name == "Callout":
        return _callout(component_id, node, built)
    if name == "Caption":
        return _caption(component_id, node, built)
    if name in {"PieChart", "LineChart", "AreaChart"}:
        return _named_chart(name, component_id, node, built)
    if name == "Section":
        return _section(component_id, node, depth, built, state)
    return _leaf(name, component_id, node, built)


def _container(name: str, component_id: str, node: dict, depth: int, built: dict[str, Any], state: dict[str, int]) -> str | None:
    children = node.get("children")
    if not isinstance(children, list) or not children:
        return None
    child_ids: list[str] = []
    for child in children:
        child_id = _node(child, depth + 1, built, state, parent=name)
        if child_id:
            child_ids.append(child_id)
    if not child_ids:
        return None
    if name == "Grid" and node.get("columns") not in {1, 2, 3, 4}:
        return None
    component: dict[str, Any] = {"id": component_id, "component": name, "gap": _gap(node.get("gap")), "children": child_ids}
    if name == "Grid":
        component["columns"] = node["columns"]
    else:
        alignment = node.get("alignment")
        distribution = node.get("distribution")
        if alignment in _ALIGNMENTS:
            component["alignment"] = alignment
        if distribution in _DISTRIBUTIONS:
            component["distribution"] = distribution
    built["components"].append(component)
    return component_id


def _child_ids(
    source: list,
    depth: int,
    built: dict[str, Any],
    state: dict[str, int],
    parent: str | None = None,
) -> list[str]:
    child_ids: list[str] = []
    for child in source:
        child_id = _node(child, depth + 1, built, state, parent=parent)
        if child_id:
            child_ids.append(child_id)
    return child_ids


def _card(
    component_id: str,
    node: dict,
    depth: int,
    built: dict[str, Any],
    state: dict[str, int],
    parent: str | None = None,
) -> str | None:
    source = node.get("children")
    if not isinstance(source, list):
        source = [node["child"]] if node.get("child") else None
    if not isinstance(source, list):
        return None
    if parent not in {"Row", "Grid"}:
        title = _text(node.get("title"))
        if title:
            return _section(component_id, {"title": title, "children": source}, depth, built, state)
        return _container("Column", component_id, {"children": source, "gap": 3}, depth, built, state)
    child_ids = _child_ids(source, depth, built, state, "Card")
    if not child_ids:
        return None
    component: dict[str, Any] = {"id": component_id, "component": "Card", "children": child_ids}
    title = _text(node.get("title"))
    if title:
        built["data"][component_id] = {"title": title}
        component["title"] = _path(component_id, "title")
    built["components"].append(component)
    return component_id


def _list(component_id: str, node: dict, depth: int, built: dict[str, Any], state: dict[str, int]) -> str | None:
    children = node.get("children")
    nested = isinstance(children, list) and any(isinstance(child, dict) and _component_name(child) for child in children)
    if nested:
        child_ids = _child_ids(children, depth, built, state, "List")
        if not child_ids:
            return None
        built["components"].append({"id": component_id, "component": "List", "children": child_ids})
        return component_id
    source = node.get("items")
    if not isinstance(source, list) or not source or len(source) > 12:
        return None
    items = []
    for item in source:
        if not isinstance(item, dict):
            return None
        title = _text(item.get("title"))
        if not title:
            return None
        row = {"title": title}
        detail = _text(item.get("detail"))
        badge = _text(item.get("badge"))
        if detail:
            row["detail"] = detail
        if badge:
            row["badge"] = badge
        if item.get("tone") in _TONES:
            row["tone"] = item["tone"]
        items.append(row)
    built["data"][component_id] = {"items": items}
    built["components"].append({"id": component_id, "component": "List", "items": _path(component_id, "items")})
    return component_id


def _tabs(component_id: str, node: dict, depth: int, built: dict[str, Any], state: dict[str, int]) -> str | None:
    source = node.get("tabs")
    if not isinstance(source, list) or not source or len(source) > 4:
        return None
    tabs = []
    for tab in source:
        if not isinstance(tab, dict):
            return None
        label = _text(tab.get("label")) or _text(tab.get("title"))
        children = tab.get("children")
        if not isinstance(children, list):
            children = [tab["child"]] if tab.get("child") else None
        if not label or not isinstance(children, list):
            return None
        child_ids = _child_ids(children, depth, built, state, "Tabs")
        if not child_ids:
            return None
        tabs.append({"label": label, "children": child_ids})
    built["components"].append({"id": component_id, "component": "Tabs", "tabs": tabs})
    return component_id


def _text_block(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    body = _text(node.get("text"))
    if not body:
        return None
    component: dict[str, Any] = {"id": component_id, "component": "Text", "text": _path(component_id, "text")}
    if node.get("variant") in {"body", "caption"}:
        component["variant"] = node["variant"]
    built["data"][component_id] = {"text": body}
    built["components"].append(component)
    return component_id


def _badge(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    label = _text(node.get("text"))
    if not label:
        return None
    component: dict[str, Any] = {"id": component_id, "component": "Badge", "text": _path(component_id, "text")}
    if node.get("tone") in _TONES:
        component["tone"] = node["tone"]
    built["data"][component_id] = {"text": label}
    built["components"].append(component)
    return component_id


def _progress(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    label = _text(node.get("label"))
    raw = node.get("value")
    value = raw if isinstance(raw, (int, float)) and not isinstance(raw, bool) else None
    if value is None and isinstance(raw, str):
        try:
            value = float(raw)
        except ValueError:
            value = None
    if not label or value is None:
        return None
    data: dict[str, Any] = {"label": label, "value": value}
    component: dict[str, Any] = {
        "id": component_id,
        "component": "Progress",
        "label": _path(component_id, "label"),
        "value": _path(component_id, "value"),
    }
    maximum = node.get("max")
    caption = _text(node.get("caption"))
    if isinstance(maximum, (int, float)) and not isinstance(maximum, bool) and maximum > 0:
        data["max"] = maximum
        component["max"] = _path(component_id, "max")
    if caption:
        data["caption"] = caption
        component["caption"] = _path(component_id, "caption")
    if node.get("tone") in _TONES:
        component["tone"] = node["tone"]
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _heading(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    heading = _text(node.get("text"))
    if not heading:
        return None
    data = {"text": heading}
    component: dict[str, Any] = {"id": component_id, "component": "Heading", "text": _path(component_id, "text")}
    for key in ("eyebrow", "subtitle"):
        value = _text(node.get(key))
        if value:
            data[key] = value
            component[key] = _path(component_id, key)
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _stat(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    label = _text(node.get("label"))
    value = _text(node.get("value"))
    if not label or not value:
        return None
    data = {"label": label, "value": value}
    component: dict[str, Any] = {
        "id": component_id,
        "component": "Stat",
        "label": _path(component_id, "label"),
        "value": _path(component_id, "value"),
    }
    for key in ("delta", "caption"):
        item = _text(node.get(key))
        if item:
            data[key] = item
            component[key] = _path(component_id, key)
    if node.get("tone") in _TONES:
        component["tone"] = node["tone"]
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _chart(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    categories = node.get("categories")
    series = node.get("series")
    kind = node.get("chartType") or node.get("variant") or node.get("type")
    if kind not in {"bar", "line", "area", "pie"}:
        kind = "bar"
    if not isinstance(categories, list) or not isinstance(series, list):
        return None
    labels = [_text(item) for item in categories]
    if not labels or len(labels) > 12 or any(item is None for item in labels):
        return None
    cleaned = []
    for item in series:
        if not isinstance(item, dict) or not isinstance(item.get("values"), list):
            return None
        name = _text(item.get("name"))
        values = item["values"]
        numbers = [_number(point) for point in values]
        if not name or len(values) != len(labels) or any(point is None for point in numbers):
            return None
        cleaned.append({"name": name, "values": numbers})
    if not cleaned or len(cleaned) > 4:
        return None
    data: dict[str, Any] = {"categories": labels, "series": cleaned}
    component: dict[str, Any] = {
        "id": component_id,
        "component": "Chart",
        "type": kind,
        **({"donut": True} if kind == "pie" and node.get("donut") is True else {}),
        "categories": _path(component_id, "categories"),
        "series": _path(component_id, "series"),
    }
    for key in ("title", "subtitle", "unit"):
        value = _text(node.get(key))
        if value:
            data[key] = value
            component[key] = _path(component_id, key)
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _table(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    columns = node.get("columns")
    rows = node.get("rows")
    if not isinstance(columns, list) or not isinstance(rows, list) or len(rows) > 20:
        return None
    cleaned_columns = []
    for item in columns:
        if not isinstance(item, dict):
            return None
        key = _text(item.get("key"))
        label = _text(item.get("label"))
        if not key or not label or not _KEY.match(key):
            return None
        cleaned_columns.append({"key": key, "label": label})
    if not cleaned_columns or len(cleaned_columns) > 8:
        return None
    cleaned_rows = []
    for item in rows:
        if not isinstance(item, dict):
            return None
        row = {}
        for column in cleaned_columns:
            cell = _text(item.get(column["key"]))
            if not cell:
                return None
            row[column["key"]] = cell
        cleaned_rows.append(row)
    data: dict[str, Any] = {"columns": cleaned_columns, "rows": cleaned_rows}
    component: dict[str, Any] = {
        "id": component_id,
        "component": "DataTable",
        "columns": _path(component_id, "columns"),
        "rows": _path(component_id, "rows"),
    }
    title = _text(node.get("title"))
    if title:
        data["title"] = title
        component["title"] = _path(component_id, "title")
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _callout(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    title = _text(node.get("title"))
    body = _text(node.get("body")) or _text(node.get("text")) or _text(node.get("content"))
    if not title or not body:
        return None
    built["data"][component_id] = {"title": title, "body": body}
    built["components"].append({
        "id": component_id,
        "component": "Callout",
        "title": _path(component_id, "title"),
        "body": _path(component_id, "body"),
    })
    return component_id


def _caption(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    caption = _text(node.get("text"))
    if not caption:
        return None
    built["data"][component_id] = {"text": caption}
    built["components"].append({"id": component_id, "component": "Caption", "text": _path(component_id, "text")})
    return component_id


def _text(value: Any) -> str | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        value = str(value)
    if not isinstance(value, str):
        return None
    trimmed = value.strip()
    if not trimmed or len(trimmed) > _MAX_TEXT:
        return None
    return trimmed


def _gap(value: Any) -> int:
    return value if value in {1, 2, 3, 4} else 4


def _path(component_id: str, key: str) -> dict[str, str]:
    return {"@path": f"/{component_id}/{key}"}


def _number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        cleaned = re.sub(r"℃|°C|°|%|％|,", "", value.strip())
        try:
            return float(cleaned) if cleaned else None
        except ValueError:
            return None
    return None


def _named_chart(name: str, component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    kind = {"PieChart": "pie", "AreaChart": "area"}.get(name, "line")
    slices = node.get("slices")
    if name == "PieChart" and isinstance(slices, list):
        labels = []
        values = []
        for item in slices:
            if not isinstance(item, dict):
                return None
            label = _text(item.get("label")) or _text(item.get("name"))
            value = _number(item.get("value"))
            if not label or value is None:
                return None
            labels.append(label)
            values.append(value)
        if not labels or len(labels) > 8:
            return None
        data: dict[str, Any] = {"categories": labels, "series": [{"name": _text(node.get("title")) or "占比", "values": values}]}
        component: dict[str, Any] = {
            "id": component_id,
            "component": "Chart",
            "type": "pie",
            "categories": _path(component_id, "categories"),
            "series": _path(component_id, "series"),
        }
        if node.get("donut") is True:
            component["donut"] = True
        title = _text(node.get("title"))
        unit = _text(node.get("unit"))
        if title:
            data["title"] = title
            component["title"] = _path(component_id, "title")
        if unit:
            data["unit"] = unit
            component["unit"] = _path(component_id, "unit")
        built["data"][component_id] = data
        built["components"].append(component)
        return component_id
    return _chart(component_id, {**node, "type": kind}, built)


def _section(component_id: str, node: dict, depth: int, built: dict[str, Any], state: dict[str, int]) -> str | None:
    title = _text(node.get("title"))
    children = node.get("children")
    if not title or not isinstance(children, list):
        return None
    child_ids = _child_ids(children, depth, built, state, "Section")
    if not child_ids:
        return None
    data = {"title": title}
    component: dict[str, Any] = {"id": component_id, "component": "Section", "title": _path(component_id, "title"), "children": child_ids}
    for key in ("eyebrow", "description"):
        value = _text(node.get(key))
        if value:
            data[key] = value
            component[key] = _path(component_id, key)
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _leaf(name: str, component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    if name == "Quote":
        return _bind(component_id, "Quote", node, "text", ("attribution",), built)
    if name == "CodeBlock":
        return _bind(component_id, "CodeBlock", node, "code", ("language",), built)
    if name == "Alert":
        title = _text(node.get("title"))
        body = _text(node.get("text"))
        if not title or not body:
            return None
        component = {"id": component_id, "component": "Alert", "title": _path(component_id, "title"), "text": _path(component_id, "text")}
        if node.get("tone") in _TONES:
            component["tone"] = node["tone"]
        built["data"][component_id] = {"title": title, "text": body}
        built["components"].append(component)
        return component_id
    if name in {"RadialProgress", "Gauge"}:
        return _meter(name, component_id, node, built)
    if name == "Rating":
        return _rating(component_id, node, built)
    if name == "Sparkline":
        return _sparkline(component_id, node, built)
    if name == "Image":
        return _image(component_id, node, built)
    if name == "ImageGrid":
        return _image_grid(component_id, node, built)
    if name == "AllocationBar":
        return _allocation_bar(component_id, node, built)
    if name == "Scale":
        return _scale(component_id, node, built)
    if name == "Button":
        return _button(component_id, node, built)
    if name == "Choice":
        return _choice(component_id, node, built)
    if name == "TagList":
        return _tags(component_id, node, built)
    if name == "ComparisonTable":
        return _comparison(component_id, node, built)
    if name in {"Accordion", "StatGroup", "KeyValueList", "Timeline"}:
        return _items(name, component_id, node, built)
    return None


def _bind(component_id: str, component_name: str, node: dict, required: str, optional: tuple[str, ...], built: dict[str, Any]) -> str | None:
    value = _text(node.get(required))
    if not value:
        return None
    data = {required: value}
    component: dict[str, Any] = {"id": component_id, "component": component_name, required: _path(component_id, required)}
    for key in optional:
        extra = _text(node.get(key))
        if extra:
            data[key] = extra
            component[key] = _path(component_id, key)
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _meter(name: str, component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    label = _text(node.get("label"))
    value = _number(node.get("value"))
    if not label or value is None:
        return None
    data: dict[str, Any] = {"label": label, "value": value}
    component: dict[str, Any] = {
        "id": component_id,
        "component": name,
        "label": _path(component_id, "label"),
        "value": _path(component_id, "value"),
    }
    caption = _text(node.get("caption"))
    if caption:
        data["caption"] = caption
        component["caption"] = _path(component_id, "caption")
    if name == "Gauge":
        for key in ("min", "max"):
            number = _number(node.get(key))
            if number is not None:
                data[key] = number
                component[key] = _path(component_id, key)
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _rating(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    label = _text(node.get("label"))
    value = _number(node.get("value"))
    if not label or value is None or value < 0 or value > 5:
        return None
    data: dict[str, Any] = {"label": label, "value": value}
    component: dict[str, Any] = {
        "id": component_id,
        "component": "Rating",
        "label": _path(component_id, "label"),
        "value": _path(component_id, "value"),
    }
    count = _number(node.get("count"))
    if count is not None and count >= 0:
        data["count"] = count
        component["count"] = _path(component_id, "count")
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _sparkline(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    label = _text(node.get("label"))
    values = node.get("values")
    if not label or not isinstance(values, list) or len(values) < 2 or len(values) > 24:
        return None
    cleaned = []
    for point in values:
        number = _number(point)
        if number is None:
            return None
        cleaned.append(number)
    data: dict[str, Any] = {"label": label, "values": cleaned}
    component: dict[str, Any] = {
        "id": component_id,
        "component": "Sparkline",
        "label": _path(component_id, "label"),
        "values": _path(component_id, "values"),
    }
    latest = _text(node.get("value"))
    if latest:
        data["value"] = latest
        component["value"] = _path(component_id, "value")
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _image_url(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    trimmed = value.strip()
    if not trimmed or len(trimmed) > 2000:
        return None
    if trimmed.startswith("/") and not trimmed.startswith("//"):
        return trimmed
    parsed = urllib.parse.urlparse(trimmed)
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        return trimmed
    return None


def _image(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    url = _image_url(node.get("url"))
    if not url:
        return None
    data = {"url": url}
    component: dict[str, Any] = {"id": component_id, "component": "Image", "url": _path(component_id, "url")}
    for key in ("alt", "caption"):
        extra = _text(node.get(key))
        if extra:
            data[key] = extra
            component[key] = _path(component_id, key)
    size = node.get("size")
    if isinstance(size, str) and size in _IMAGE_SIZES and size != "default":
        component["size"] = size
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _image_grid(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    items = node.get("items")
    if not isinstance(items, list) or not items or len(items) > _MAX_IMAGE_GRID:
        return None
    cleaned = []
    for item in items:
        if not isinstance(item, dict):
            return None
        url = _image_url(item.get("url"))
        if not url:
            return None
        row = {"url": url}
        for key in ("alt", "caption"):
            extra = _text(item.get(key))
            if extra:
                row[key] = extra
        cleaned.append(row)
    component: dict[str, Any] = {"id": component_id, "component": "ImageGrid", "items": _path(component_id, "items")}
    if node.get("columns") in {2, 3, 4}:
        component["columns"] = node["columns"]
    built["data"][component_id] = {"items": cleaned}
    built["components"].append(component)
    return component_id


def _allocation_bar(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    items = node.get("items")
    if not isinstance(items, list) or not items or len(items) > 8:
        return None
    cleaned = []
    for item in items:
        if not isinstance(item, dict):
            return None
        label = _text(item.get("label"))
        value = _number(item.get("value"))
        if not label or value is None or value <= 0:
            return None
        cleaned.append({"label": label, "value": value})
    data: dict[str, Any] = {"items": cleaned}
    component: dict[str, Any] = {
        "id": component_id,
        "component": "AllocationBar",
        "items": _path(component_id, "items"),
    }
    title = _text(node.get("title"))
    if title:
        data["title"] = title
        component["title"] = _path(component_id, "title")
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _scale(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    data: dict[str, Any] = {}
    component: dict[str, Any] = {"id": component_id, "component": "Scale"}
    title = _text(node.get("title"))
    if title:
        data["title"] = title
        component["title"] = _path(component_id, "title")
    if "steps" in node and node.get("steps") is not None:
        steps = _number(node.get("steps"))
        if steps is None:
            return None
        rounded = int(round(steps))
        if rounded < 3 or rounded > 7:
            return None
        data["steps"] = rounded
        component["steps"] = _path(component_id, "steps")
    for key in ("startLabel", "endLabel", "startCaption", "endCaption"):
        extra = _text(node.get(key))
        if extra:
            data[key] = extra
            component[key] = _path(component_id, key)
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _send_text(node: dict, fallback: str) -> str:
    send = _text(node.get("send"))
    return send or fallback


def _button(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    label = _text(node.get("label"))
    if not label:
        return None
    data = {"label": label, "send": _send_text(node, label)}
    built["data"][component_id] = data
    built["components"].append({
        "id": component_id,
        "component": "Button",
        "label": _path(component_id, "label"),
        "send": _path(component_id, "send"),
    })
    return component_id


def _choice(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    raw = node.get("options")
    if not isinstance(raw, list) or not raw or len(raw) > 8:
        return None
    options: list[dict[str, str]] = []
    for item in raw:
        if isinstance(item, str):
            label = _text(item)
            if not label:
                return None
            options.append({"label": label, "send": label})
            continue
        if not isinstance(item, dict):
            return None
        label = _text(item.get("label"))
        if not label:
            return None
        options.append({"label": label, "send": _send_text(item, label)})
    data: dict[str, Any] = {"options": options}
    component: dict[str, Any] = {
        "id": component_id,
        "component": "Choice",
        "options": _path(component_id, "options"),
    }
    title = _text(node.get("title"))
    if title:
        data["title"] = title
        component["title"] = _path(component_id, "title")
    built["data"][component_id] = data
    built["components"].append(component)
    return component_id


def _tags(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    tags = node.get("tags")
    if not isinstance(tags, list) or not tags or len(tags) > 16:
        return None
    cleaned = []
    for item in tags:
        tag = _text(item)
        if not tag:
            return None
        cleaned.append(tag)
    built["data"][component_id] = {"tags": cleaned}
    built["components"].append({"id": component_id, "component": "TagList", "tags": _path(component_id, "tags")})
    return component_id


def _comparison(component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    options = node.get("options")
    rows = node.get("rows")
    if not isinstance(options, list) or len(options) < 2 or len(options) > 4:
        return None
    if not isinstance(rows, list) or not rows or len(rows) > 8:
        return None
    cleaned_options = []
    for item in options:
        option = _text(item)
        if not option:
            return None
        cleaned_options.append(option)
    cleaned_rows = []
    for item in rows:
        if not isinstance(item, dict) or not isinstance(item.get("values"), list):
            return None
        if len(item["values"]) != len(cleaned_options):
            return None
        feature = _text(item.get("feature"))
        if not feature:
            return None
        values = []
        for cell in item["values"]:
            text = _text(cell)
            if not text:
                return None
            values.append(text)
        cleaned_rows.append({"feature": feature, "values": values})
    component: dict[str, Any] = {
        "id": component_id,
        "component": "ComparisonTable",
        "options": _path(component_id, "options"),
        "rows": _path(component_id, "rows"),
    }
    highlight = _number(node.get("highlight"))
    if highlight is not None and 0 <= highlight < len(cleaned_options):
        component["highlight"] = highlight
    built["data"][component_id] = {"options": cleaned_options, "rows": cleaned_rows}
    built["components"].append(component)
    return component_id


def _items(name: str, component_id: str, node: dict, built: dict[str, Any]) -> str | None:
    source = node.get("items")
    limit = 4 if name == "StatGroup" else 8 if name in {"Timeline", "Accordion"} else 12
    if not isinstance(source, list) or not source or len(source) > limit:
        return None
    items = []
    for item in source:
        if not isinstance(item, dict):
            return None
        if name == "Accordion":
            title = _text(item.get("title"))
            body = _text(item.get("text"))
            if not title or not body:
                return None
            items.append({"title": title, "text": body})
            continue
        if name == "StatGroup":
            label = _text(item.get("label"))
            value = _text(item.get("value"))
            if not label or not value:
                return None
            row = {"label": label, "value": value}
            delta = _text(item.get("delta"))
            if delta:
                row["delta"] = delta
            items.append(row)
            continue
        if name == "Timeline":
            title = _text(item.get("title"))
            if not title:
                return None
            row = {"title": title}
            for key in ("time", "detail"):
                extra = _text(item.get(key))
                if extra:
                    row[key] = extra
            items.append(row)
            continue
        label = _text(item.get("label"))
        value = _text(item.get("value"))
        if not label or not value:
            return None
        items.append({"label": label, "value": value})
    built["data"][component_id] = {"items": items}
    built["components"].append({"id": component_id, "component": name, "items": _path(component_id, "items")})
    return component_id
