# Contributing

Bug reports, ideas and pull requests are welcome.

## Setup

```sh
git clone https://github.com/PixelJonas/devland-mcp.git
cd devland-mcp
npm install      # also builds dist/
```

## Commands

```sh
npm run dev      # run from source
npm run verify   # typecheck + tests
npm run build    # build dist/index.js
```

To use your local build in an MCP client, use `node` as the command and the absolute path to `dist/index.js` as the argument. To try it without an AI client, use the [MCP Inspector](https://github.com/modelcontextprotocol/inspector):

```sh
npx @modelcontextprotocol/inspector node dist/index.js
```

## Releasing

Bump `version` in `package.json`, commit, then push a matching tag:

```sh
git tag v0.3.0 && git push origin v0.3.0
```

The release workflow tests, builds and publishes to npm.
