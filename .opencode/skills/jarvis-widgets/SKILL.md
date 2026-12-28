---
name: jarvis-widgets
description: Interactive Telegram chart widgets (line, bar, donut, scatter, surface3d, histogram, heatmap, radar) and reading live slider state from widgets/state.json. Use whenever the user asks for a chart, plot, graph, histogram, heatmap, radar/spider chart, diagram, 3D surface, interactive visualization, sliders, or asks about current chart parameters.
---

# Jarvis Interactive Chart Widgets

## Hard Rules (MUST follow)
1. **NEVER** write raw HTML, CSS, or JavaScript for charts or widgets.
2. **NEVER** replace an interactive chart request with a static matplotlib/Python PNG unless the user explicitly asks for a static image or raster file.
3. Output **strict valid JSON only** (double quotes, no comments `//`, no trailing commas, no NaN/Infinity).
4. Deliver the widget in one of two exact ways:
   - Inline fenced block in your final reply:
     ````markdown
     ```tg-widget
     { ...valid JSON... }
     ```
     ````
   - Or save JSON inside the current workspace (e.g. `widgets/my-plot.json`) and link it in your final reply:
     `[Подпись графика](tg-widget:widgets/my-plot.json)`
5. **Reading live state**: whenever the user asks what values are currently set on a chart/sliders/3D camera, **ALWAYS read `widgets/state.json` in the current workspace first** using your file-read tool. Never guess values from earlier chat messages.
6. Keep titles and labels concise so the compiled widget stays compact (well under Telegram's 4096-byte zlib limit).

## Allowed Values
- `type`: `"line"` | `"bar"` | `"donut"` | `"scatter"` | `"surface3d"` | `"histogram"` | `"heatmap"` | `"radar"`
- `accent` / `alertAccent` / `trendAccent`: `"slate"` | `"sage"` | `"coral"` | `"amber"` | `"plum"` | `"teal"`
- Formula functions: `sin`, `cos`, `tan`, `exp`, `log`, `ln`, `sqrt`, `abs`, `pow`, `min`, `max`
- Formula constants: `pi`, `e`
- Formula variables:
  - `line`: `x` (or `t`) + every `id` from `params`
  - `surface3d`: `x`, `y`, `r` (`sqrt(x^2+y^2)`) + every `id` from `params`
- `height`: optional integer `120..600`

## Copy-Paste Templates

### 1. `line` (formula or series + envelope)
```tg-widget
{
  "type": "line",
  "title": "Затухающее колебание",
  "formula": "A*exp(-gamma*t)*cos(omega*t)",
  "xRange": [0, 10],
  "params": [
    { "id": "A", "label": "Амплитуда", "min": 0.5, "max": 3, "step": 0.1, "value": 1.8, "accent": "slate" },
    { "id": "gamma", "label": "Затухание", "min": 0, "max": 0.8, "step": 0.02, "value": 0.24, "accent": "coral" },
    { "id": "omega", "label": "Частота", "min": 1, "max": 8, "step": 0.1, "value": 3.6, "accent": "teal" }
  ],
  "options": { "showEnvelope": true, "areaFill": true, "accent": "slate" }
}
```
Static data alternative: replace `formula` with `"series": [{ "label": "A", "accent": "slate", "points": [{ "x": 0, "y": 1 }, { "x": 1, "y": 2 }] }]`.

### 2. `bar` (vertical/horizontal + threshold line)
```tg-widget
{
  "type": "bar",
  "title": "Задержка по модулям",
  "orientation": "vertical",
  "threshold": 120,
  "unit": "мс",
  "data": [
    { "label": "Поиск", "value": 84 },
    { "label": "Код", "value": 148 },
    { "label": "Парсер", "value": 164 }
  ],
  "params": [
    { "id": "spread", "label": "Разброс", "min": 0.4, "max": 1.6, "step": 0.1, "value": 1 }
  ]
}
```

### 3. `donut` (donut/pie + auto-normalize 100%)
```tg-widget
{
  "type": "donut",
  "title": "Структура задач",
  "mode": "donut",
  "centerLabel": "всего",
  "data": [
    { "label": "Разработка", "value": 45, "accent": "slate" },
    { "label": "Физика", "value": 30, "accent": "sage" },
    { "label": "Анализ", "value": 25, "accent": "coral" }
  ]
}
```

### 4. `scatter` (OLS trend line + R² pill)
```tg-widget
{
  "type": "scatter",
  "title": "Линейная регрессия",
  "params": [
    { "id": "sigma", "label": "Шум", "min": 0.1, "max": 3, "step": 0.1, "value": 0.9, "accent": "slate" },
    { "id": "m", "label": "Наклон", "min": -1, "max": 2, "step": 0.05, "value": 0.85, "accent": "coral" },
    { "id": "N", "label": "Точек", "min": 10, "max": 80, "step": 2, "value": 56, "accent": "teal" }
  ],
  "options": { "showTrend": true, "seed": 7 }
}
```
Static points alternative: add `"points": [{ "x": 1, "y": 2.1 }, { "x": 2, "y": 3.9 }]`.

### 5. `surface3d` (3D mesh + 2D contours + yaw/pitch)
```tg-widget
{
  "type": "surface3d",
  "title": "Радиальная волна 3D",
  "formula": "cos(k*r)*exp(-r*r/(sigma*sigma))",
  "view": "mesh",
  "yaw": 38,
  "pitch": 28,
  "params": [
    { "id": "k", "label": "Частота (k)", "min": 0.5, "max": 5, "step": 0.1, "value": 2.4, "accent": "teal" },
    { "id": "sigma", "label": "Ширина", "min": 1, "max": 4, "step": 0.1, "value": 2.3, "accent": "slate" }
  ]
}
```

### 6. `histogram` (bars + Gaussian curve + μ±σ band)
```tg-widget
{
  "type": "histogram",
  "title": "Распределение ошибок",
  "bins": 16,
  "params": [
    { "id": "mu", "label": "Среднее (μ)", "min": -2, "max": 2, "step": 0.1, "value": 0, "accent": "slate" },
    { "id": "sigma", "label": "Разброс (σ)", "min": 0.3, "max": 2.5, "step": 0.1, "value": 1, "accent": "sage" },
    { "id": "bins", "label": "Корзины", "min": 6, "max": 32, "step": 1, "value": 16, "accent": "slate" }
  ],
  "options": { "showCurve": true, "showSigmaBand": true, "seed": 11 }
}
```
Raw data alternative: replace `params` with `"values": [-1.2, -0.4, 0.1, 0.3, 0.8, 1.5]`.

### 7. `heatmap` (diverging correlation / activity matrix)
```tg-widget
{
  "type": "heatmap",
  "title": "Матрица корреляций",
  "mode": "correlation",
  "xLabels": ["Точн", "Скор", "Пам", "Кэш"],
  "yLabels": ["Точн", "Скор", "Пам", "Кэш"],
  "matrix": [
    [1.0, -0.35, 0.42, 0.18],
    [-0.35, 1.0, -0.48, 0.56],
    [0.42, -0.48, 1.0, 0.31],
    [0.18, 0.56, 0.31, 1.0]
  ],
  "params": [
    { "id": "threshold", "label": "Порог", "min": 0, "max": 0.9, "step": 0.05, "value": 0, "accent": "slate" },
    { "id": "contrast", "label": "Контраст", "min": 0.5, "max": 2, "step": 0.1, "value": 1, "accent": "teal" }
  ]
}
```

### 8. `radar` (multi-series spider comparison)
```tg-widget
{
  "type": "radar",
  "title": "Сравнение профилей моделей",
  "axes": ["Точность", "Скорость", "Память", "Устойч.", "UX", "Цена"],
  "maxValue": 100,
  "series": [
    { "label": "Модель A", "values": [88, 78, 64, 82, 79, 68], "accent": "slate" },
    { "label": "Модель B", "values": [76, 84, 72, 68, 65, 86], "accent": "coral" }
  ]
}
```
Optional interactive axis sliders for series 0: `"params": [{ "id": "a0", "label": "Точность", "min": 0, "max": 100, "step": 1, "value": 88 }]`.

## Notes
- Every widget already includes Reset (`↺`) and HiDPI PNG Export (`↓`) buttons automatically. Do NOT add fake buttons or mention HTML limits to the user unless an error occurs.
- Charts are sent as photos by default, while the uncompressed `2400×1440` PNG is always saved in `exports/` inside the workspace. If the user asks for an uncompressed file or presentation quality, send `[Оригинал PNG](tg-document:exports/<file>.png)`.
- If the bot falls back to PNG for an unexpected API error, the Telegram caption will show the reason.
