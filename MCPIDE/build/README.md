# Build Resources

应用图标资源目录，已通过 `generate_icons.py` 生成。

## 现有图标

- `icon.ico` — Windows 图标（多尺寸）
- `icon.png` — 1024×1024 PNG（Linux / 通用）
- `icon_512.png` — 512×512 PNG（macOS ICNS 转换用）

## 重新生成图标

```bash
python build/generate_icons.py
```

需要 Pillow 依赖：`pip install Pillow`
