# MOREAI-CHAT-A2UI

MoreAI 对话里的 A2UI 组件标本和实现快照。

打开 `index.html` 可以按组件查看当前对话目录：布局、文字、数据、媒体，以及本地未上线的 Button / Choice。

## 目录

- `index.html`：组件标本页
- `catalog.json`：当前对话目录
- `source/`：前端 A2UI 渲染与编译
- `python/`：后端编译、补全和测试

## 本地查看

```bash
python3 -m http.server 8765
```

然后打开 http://127.0.0.1:8765/
