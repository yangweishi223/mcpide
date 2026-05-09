# Task Bridge Cursor Extension

Cursor / VS Code control panel for the local MCP Task Bridge backend.

## Features

- Activity Bar panel with backend and MCP status
- Start / stop / restart local backend inside the IDE
- Automatic MCP registration against Cursor when the backend becomes healthy
- Queue, heartbeat, session, and recent task overview
- Packaged backend runtime bundled into the extension

## Development

```bash
cd cursor-extension
npm install
npm run build
```

`npm run build` will:

1. Prepare the bundled Python backend runtime
2. Install and build `webview-src`
3. Copy the built webview bundle into `webview-dist`
4. Compile the extension host code

Then launch the extension in a VS Code / Cursor extension host.

## Package

```bash
cd cursor-extension
npm run package:vsix
```

The packaged extension is written to:

`cursor-extension/task-bridge-cursor-0.1.0.vsix`
