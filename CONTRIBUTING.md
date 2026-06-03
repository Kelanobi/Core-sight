# Contributing

Thanks for taking an interest in Core Insight.

## Local Setup

```powershell
npm install
npm run tauri:dev
```

For preview-only UI work:

```powershell
python -m pip install psutil
python server.py
```

## Guidelines

- Keep the app observe-only unless a future process action is explicitly designed with warnings and confirmation.
- Prefer app-level grouping over noisy raw process lists.
- Use plain language for user-facing explanations.
- Keep UI labels short and avoid explaining obvious controls in the interface.
- Treat Task Manager parity as a backend goal, not a preview guarantee.
