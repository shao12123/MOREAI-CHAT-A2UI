import json

from moreai_python.core.agent.system_prompt import SystemPromptBuilder
from moreai_python.services.a2ui.compile import compile_reply
from moreai_python.services.a2ui.compose_request import strip_a2ui_compose_request


def _names(source: str) -> list[str]:
    compiled = compile_reply(source)
    assert compiled is not None
    components = compiled["a2ui"]["messages"][2]["updateComponents"]["components"]
    return [item["component"] for item in components]


def test_model_can_assemble_different_component_sets():
    stats = {
        "fallback": "两项都已完成。",
        "nodes": [
            {"component": "Stat", "label": "打开", "value": "12", "tone": "accent"},
            {"component": "Callout", "title": "结论", "body": "没有落后项。"},
        ],
    }
    regions = {
        "fallback": "北区高于南区。",
        "nodes": [
            {
                "component": "Chart",
                "type": "bar",
                "unit": "万",
                "categories": ["北区", "南区"],
                "series": [{"name": "金额", "values": [12, 9]}],
            },
            {
                "component": "DataTable",
                "columns": [{"key": "region", "label": "地区"}],
                "rows": [{"region": "北区"}, {"region": "南区"}],
            },
        ],
    }
    assert _names(f"```a2ui\n{json.dumps(stats, ensure_ascii=False)}\n```") == ["Stat", "Callout", "Column"]
    assert _names(f"先看结果。\n\n```a2ui\n{json.dumps(regions, ensure_ascii=False)}\n```") == [
        "Chart",
        "DataTable",
        "Column",
    ]
    kept = compile_reply(f"先看结果。\n\n```a2ui\n{json.dumps(stats, ensure_ascii=False)}\n```")
    assert kept is not None
    assert kept["text"] == "先看结果。"


def test_callout_text_inside_a_json_fence_still_renders():
    reply = {
        "fallback": "仅华北区未达标。",
        "nodes": [
            {
                "component": "Column",
                "gap": 16,
                "children": [
                    {"component": "Heading", "level": 2, "text": "本季度各地区销售额与目标对比"},
                    {"component": "Callout", "tone": "warning", "title": "未达标地区：华北", "text": "华北区未达到目标。"},
                    {
                        "component": "Grid",
                        "columns": 3,
                        "children": [{"component": "Stat", "label": "四区总销售额", "value": "1,660 万元"}],
                    },
                ],
            }
        ],
    }
    compiled = compile_reply(f"```json\n{json.dumps(reply, ensure_ascii=False)}\n```")
    assert compiled is not None
    assert compiled["text"] == ""
    assert _names(f"```json\n{json.dumps(reply, ensure_ascii=False)}\n```") == ["Heading", "Callout", "Stat", "Grid", "Column"]


def test_type_field_is_accepted_as_the_component_name():
    reply = {
        "fallback": "华南未达标。",
        "nodes": [
            {
                "type": "Column",
                "gap": 3,
                "children": [
                    {"type": "Heading", "text": "四个地区销售额与目标对比"},
                    {
                        "type": "Chart",
                        "title": "各地区销售额 vs 目标",
                        "unit": "万元",
                        "categories": ["华东", "华北", "华南", "西部"],
                        "series": [{"name": "实际销售额", "values": [520, 410, 340, 295]}],
                    },
                ],
            }
        ],
    }
    assert _names(f"```json\n{json.dumps(reply, ensure_ascii=False)}\n```") == ["Heading", "Chart", "Column"]


def test_layout_components_can_be_nested():
    reply = {
        "fallback": "西南未达标。",
        "nodes": [
            {
                "component": "Row",
                "children": [
                    {
                        "component": "Card",
                        "title": "对比",
                        "children": [
                            {
                                "component": "Chart",
                                "categories": ["华东", "西南"],
                                "series": [{"name": "实际", "values": [1280, 520]}],
                            }
                        ],
                    },
                    {
                        "component": "Tabs",
                        "tabs": [
                            {"label": "进度", "children": [{"component": "Progress", "label": "西南", "value": 80}]},
                            {
                                "label": "名单",
                                "children": [
                                    {"component": "List", "items": [{"title": "西南区", "badge": "未达标"}]}
                                ],
                            },
                        ],
                    },
                ],
            }
        ],
    }
    assert _names(f"```a2ui\n{json.dumps(reply, ensure_ascii=False)}\n```") == [
        "Chart",
        "Card",
        "Progress",
        "List",
        "Tabs",
        "Row",
    ]


def test_lone_card_is_unwrapped():
    titled = {
        "fallback": "先看气温。",
        "nodes": [
            {
                "component": "Card",
                "title": "北京近期气温走势",
                "children": [{"component": "Text", "text": "最高温在 0 到 3 度。"}],
            }
        ],
    }
    assert _names(f"```a2ui\n{json.dumps(titled, ensure_ascii=False)}\n```") == ["Text", "Section"]
    plain = {
        "fallback": "先看结论。",
        "nodes": [
            {
                "component": "Card",
                "children": [{"component": "Callout", "title": "结论", "text": "先看结构。"}],
            }
        ],
    }
    assert _names(f"```a2ui\n{json.dumps(plain, ensure_ascii=False)}\n```") == ["Callout", "Column"]


def test_pie_and_added_blocks_compile():
    reply = {
        "fallback": "华东占一半。",
        "nodes": [
            {
                "component": "PieChart",
                "title": "地区占比",
                "donut": True,
                "slices": [
                    {"label": "华东", "value": 50},
                    {"label": "华南", "value": 30},
                ],
            },
            {
                "component": "LineChart",
                "categories": ["一月", "二月"],
                "series": [{"name": "销售额", "values": [10, 12]}],
            },
            {"component": "Gauge", "label": "达成", "value": 80, "max": 100},
        ],
    }
    compiled = compile_reply(f"```a2ui\n{json.dumps(reply, ensure_ascii=False)}\n```")
    assert compiled is not None
    components = compiled["a2ui"]["messages"][2]["updateComponents"]["components"]
    assert [item["component"] for item in components] == ["Chart", "Chart", "Gauge", "Column"]
    assert components[0]["type"] == "pie"
    assert components[0]["donut"] is True
    assert components[1]["type"] == "line"


def test_markdown_and_surfaces_keep_write_order():
    reply = """先看占比。

```a2ui
{"fallback":"华东占一半。","nodes":[{"component":"PieChart","slices":[{"label":"华东","value":50},{"label":"华南","value":50}]}]}
```

再看趋势。

```a2ui
{"fallback":"四月最高。","nodes":[{"component":"LineChart","categories":["一月","二月"],"series":[{"name":"访问","values":[12,18]}]}]}
```

结论在最后。
"""
    compiled = compile_reply(reply)
    assert compiled is not None
    assert [part["kind"] for part in compiled["parts"]] == ["markdown", "a2ui", "markdown", "a2ui", "markdown"]
    assert "先看占比" in compiled["parts"][0]["text"]
    assert "结论在最后" in compiled["text"]
    assert compiled["parts"][1]["a2ui"]["messages"][2]["updateComponents"]["components"][0]["type"] == "pie"
    assert compiled["parts"][3]["a2ui"]["messages"][2]["updateComponents"]["components"][0]["type"] == "line"


def test_images_keep_real_urls():
    reply = {
        "fallback": "两张实拍。",
        "nodes": [
            {"component": "Image", "url": "https://example.com/one.jpg", "caption": "正面"},
            {
                "component": "ImageGrid",
                "columns": 2,
                "items": [
                    {"url": "https://example.com/two.jpg", "alt": "侧面"},
                    {"url": "javascript:alert(1)"},
                ],
            },
        ],
    }
    compiled = compile_reply(f"```a2ui\n{json.dumps(reply, ensure_ascii=False)}\n```")
    assert compiled is not None
    components = compiled["a2ui"]["messages"][2]["updateComponents"]["components"]
    assert [item["component"] for item in components] == ["Image", "Column"]
    assert "javascript:" not in json.dumps(compiled["a2ui"])


def test_image_size_allocation_scale_and_eleven_image_grid():
    reply = {
        "fallback": "先看图和占比。",
        "nodes": [
            {"component": "Image", "url": "https://example.com/logo.jpg", "alt": "标志", "size": "avatar"},
            {"component": "Image", "url": "https://example.com/thumb.jpg", "alt": "缩略图", "size": "small"},
            {
                "component": "ImageGrid",
                "columns": 3,
                "items": [{"url": f"https://example.com/{index}.jpg"} for index in range(1, 12)],
            },
            {
                "component": "AllocationBar",
                "title": "持仓",
                "items": [{"label": "股票", "value": 60}, {"label": "债券", "value": 40}],
            },
            {"component": "Scale", "title": "情绪", "steps": 5, "startLabel": "低落", "endLabel": "高涨"},
        ],
    }
    compiled = compile_reply(f"```a2ui\n{json.dumps(reply, ensure_ascii=False)}\n```")
    assert compiled is not None
    components = compiled["a2ui"]["messages"][2]["updateComponents"]["components"]
    assert [item["component"] for item in components] == [
        "Image",
        "Image",
        "ImageGrid",
        "AllocationBar",
        "Scale",
        "Column",
    ]
    assert components[0]["size"] == "avatar"
    assert components[1]["size"] == "small"
    data = compiled["a2ui"]["messages"][1]["updateDataModel"]["value"]
    grid = next(item for item in components if item["component"] == "ImageGrid")
    bar = next(item for item in components if item["component"] == "AllocationBar")
    scale = next(item for item in components if item["component"] == "Scale")
    assert len(data[grid["id"]]["items"]) == 11
    assert data[bar["id"]]["items"][0]["label"] == "股票"
    assert data[scale["id"]]["startLabel"] == "低落"
    too_many = {
        "fallback": "图太多。",
        "nodes": [
            {
                "component": "ImageGrid",
                "items": [{"url": f"https://example.com/{index}.jpg"} for index in range(1, 14)],
            }
        ],
    }
    dropped = compile_reply(f"```a2ui\n{json.dumps(too_many, ensure_ascii=False)}\n```")
    assert dropped is None or "ImageGrid" not in json.dumps(dropped.get("a2ui") or {})


def test_temperature_json_fence_is_not_left_in_the_reply():
    chart = {
        "fallback": "北京这几天最高温在 0 到 3 度。",
        "nodes": [
            {
                "component": "Card",
                "title": "北京近期气温走势",
                "children": [
                    {
                        "component": "LineChart",
                        "categories": ["12/18", "12/19", "12/20"],
                        "series": [{"name": "最高温", "values": ["0℃", "1℃", "3℃"]}],
                    }
                ],
            }
        ],
    }
    compiled = compile_reply(f"先看气温。\n\n```json\n{json.dumps(chart, ensure_ascii=False)}\n```")
    assert compiled is not None
    assert compiled["text"] == "先看气温。"
    assert compiled["parts"][1]["a2ui"]["messages"][2]["updateComponents"]["components"][0]["type"] == "line"
    broken = (
        '结论在图表前面。\n\n```json\n'
        '{"fallback":"只保留这句结论。","nodes":[{"component":"Grid","columns":9,'
        '"children":[{"component":"Text","text":"不会出现"}],},]}\n```'
    )
    hidden = compile_reply(broken)
    assert hidden is not None
    assert "只保留这句结论" in hidden["text"]
    assert "```" not in hidden["text"]
    assert '"component"' not in hidden["text"]


def test_unknown_component_is_skipped():
    broken = {"nodes": [{"component": "Stat", "label": "打开", "value": "1"}, {"component": "Pie", "type": "pie"}]}
    assert _names(f"```a2ui\n{json.dumps(broken)}\n```") == ["Stat", "Column"]


def test_chat_prompt_tells_the_model_to_choose_components():
    prompt = SystemPromptBuilder(workspace_dir="/tmp", tool_names=["read"]).build_stable_prefix()
    assert "```a2ui" in prompt
    assert "不同问题必须是不同组合" in prompt
    assert "DataTable" in prompt
    assert "Tabs" in prompt
    assert "不要编一份报表" in prompt
    assert "PieChart" in prompt
    assert "ImageGrid" in prompt
    assert "AllocationBar" in prompt
    assert "Scale" in prompt
    assert "Button" in prompt
    assert "Choice" in prompt
    assert "只画柱状图" not in prompt
    suffix = SystemPromptBuilder(workspace_dir="/tmp", tool_names=["read"]).build_dynamic_suffix()
    assert "文字和界面穿插" in suffix
    assert "必须用 Image 或 ImageGrid" in suffix
    assert "Choice 或 Button" in suffix
    workbench = SystemPromptBuilder(
        workspace_dir="/tmp",
        tool_names=["read"],
        system_profile="workbench",
    )
    assert "```a2ui" not in workbench.build_stable_prefix()
    assert "```a2ui" not in workbench.build_dynamic_suffix()


def test_button_and_choice_compile_to_followup_text():
    reply = {
        "fallback": "先选一个约束。",
        "nodes": [
            {
                "component": "Choice",
                "title": "风险偏好",
                "options": [
                    {"label": "稳健", "send": "按稳健偏好继续"},
                    "进取",
                ],
            },
            {"component": "Button", "label": "生成方案", "send": "生成我的投资方案"},
        ],
    }
    compiled = compile_reply(f"```a2ui\n{json.dumps(reply, ensure_ascii=False)}\n```")
    assert compiled is not None
    components = compiled["a2ui"]["messages"][2]["updateComponents"]["components"]
    assert [item["component"] for item in components] == ["Choice", "Button", "Column"]
    data = compiled["a2ui"]["messages"][1]["updateDataModel"]["value"]
    choice = next(item for item in components if item["component"] == "Choice")
    button = next(item for item in components if item["component"] == "Button")
    assert data[choice["id"]]["options"][0]["send"] == "按稳健偏好继续"
    assert data[choice["id"]]["options"][1]["send"] == "进取"
    assert data[button["id"]]["send"] == "生成我的投资方案"


def test_client_catalog_appendix_is_stripped_from_the_user_prompt():
    prompt = "帮我看三个项目的进度\n\n[a2ui-compose]\nDataTable\n[/a2ui-compose]"
    assert strip_a2ui_compose_request(prompt) == "帮我看三个项目的进度"
    assert strip_a2ui_compose_request("普通问题") == "普通问题"
