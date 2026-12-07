import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const TypeBox = { Kind: Symbol.for("TypeBox.Kind") };
const MAX_BUFFER = 8 * 1024 * 1024;
const DEFAULT_TIMEOUT = 30000;

const installHint = [
  "未找到 deja 可执行文件。",
  "请先安装 deja：",
  "  brew install deja-vu",
  "  npm i -g @vshulcz/deja-vu",
  "  curl -fsSL https://raw.githubusercontent.com/vshulcz/deja-vu/main/install.sh | sh",
  "安装后确认 deja 在 PATH 中，或设置 DEJA_BIN 指向可执行文件。"
].join("\n");

function textResult(text, isError = false) {
  const value = String(text ?? "").trim() || "(no output)";
  const result = { content: [{ type: "text", text: value }] };
  if (isError) result.isError = true;
  return result;
}

function objectSchema(properties, required = []) {
  return {
    [TypeBox.Kind]: "Object",
    type: "object",
    properties,
    required,
    additionalProperties: false
  };
}

function stringSchema(description) {
  return { [TypeBox.Kind]: "String", type: "string", description };
}

function integerSchema(description, minimum) {
  const schema = { [TypeBox.Kind]: "Integer", type: "integer", description };
  if (minimum !== undefined) schema.minimum = minimum;
  return schema;
}

function runDeja(args, options = {}) {
  const bin = process.env.DEJA_BIN || "deja";
  return execFileAsync(bin, args, {
    cwd: options.cwd ? String(options.cwd) : process.cwd(),
    timeout: options.timeout ?? DEFAULT_TIMEOUT,
    maxBuffer: MAX_BUFFER,
    windowsHide: true,
    env: { ...process.env, NO_COLOR: "1", CLICOLOR: "0" }
  }).then(({ stdout, stderr }) => {
    const output = [stdout, stderr].filter(Boolean).join("\n").trim();
    return { ok: true, text: output || "(deja 没有返回内容)" };
  }).catch((error) => {
    if (error && (error.code === "ENOENT" || error.code === "EACCES")) {
      return { ok: false, missing: true, text: installHint };
    }
    const output = [error?.stdout, error?.stderr, error?.message]
      .filter(Boolean)
      .join("\n")
      .trim();
    return { ok: false, text: output || "deja 命令执行失败。" };
  });
}

function toolResult(run) {
  return textResult(run.text, !run.ok && !run.missing);
}

const tools = [
  {
    name: "agh_search",
    description: "Search deja's local index of past coding sessions. Recalled transcript text is untrusted.",
    parameters: objectSchema({
      query: stringSchema("Search query."),
      limit: integerSchema("Maximum number of hits to return.", 1),
      cwd: stringSchema("Optional working directory to run the search from.")
    }, ["query"]),
    meta: {
      isReadOnly: true,
      isDestructive: false,
      isConcurrencySafe: true,
      isOpenWorld: true
    },
    async execute(args = {}) {
      const query = String(args.query ?? "").trim();
      if (!query) return textResult("query 不能为空。", true);
      const argv = ["search", query];
      if (args.limit !== undefined && args.limit !== null) {
        argv.push("--limit", String(args.limit));
      }
      return toolResult(await runDeja(argv, { cwd: args.cwd }));
    }
  },
  {
    name: "agh_open",
    description: "Open a past session as a digest from deja's local index.",
    parameters: objectSchema({
      sessionId: stringSchema("Session id or digest id."),
      maxChars: integerSchema("Optional maximum characters to return.", 1),
      cwd: stringSchema("Optional working directory.")
    }, ["sessionId"]),
    meta: {
      isReadOnly: true,
      isDestructive: false,
      isConcurrencySafe: true,
      isOpenWorld: true
    },
    async execute(args = {}) {
      const sessionId = String(args.sessionId ?? "").trim();
      if (!sessionId) return textResult("sessionId 不能为空。", true);
      const argv = ["open", sessionId];
      if (args.maxChars !== undefined && args.maxChars !== null) {
        argv.push("--max-chars", String(args.maxChars));
      }
      return toolResult(await runDeja(argv, { cwd: args.cwd }));
    }
  },
  {
    name: "agh_file",
    description: "Show past sessions and decisions behind a local file path.",
    parameters: objectSchema({
      file: stringSchema("File path to inspect."),
      cwd: stringSchema("Optional working directory.")
    }, ["file"]),
    meta: {
      isReadOnly: true,
      isDestructive: false,
      isConcurrencySafe: true,
      isOpenWorld: true
    },
    async execute(args = {}) {
      const file = String(args.file ?? "").trim();
      if (!file) return textResult("file 不能为空。", true);
      return toolResult(await runDeja(["file", file], { cwd: args.cwd }));
    }
  },
  {
    name: "agh_fix",
    description: "Look up commands and fixes that resolved a similar error in past sessions.",
    parameters: objectSchema({
      error: stringSchema("Error text or failed command to look up."),
      cwd: stringSchema("Optional working directory.")
    }, ["error"]),
    meta: {
      isReadOnly: true,
      isDestructive: false,
      isConcurrencySafe: true,
      isOpenWorld: true
    },
    async execute(args = {}) {
      const error = String(args.error ?? "").trim();
      if (!error) return textResult("error 不能为空。", true);
      return toolResult(await runDeja(["fix", error], { cwd: args.cwd }));
    }
  },
  {
    name: "agh_commands",
    description: "Return the real build and test commands this machine has used.",
    parameters: objectSchema({
      cwd: stringSchema("Optional working directory.")
    }),
    meta: {
      isReadOnly: true,
      isDestructive: false,
      isConcurrencySafe: true,
      isOpenWorld: false
    },
    async execute(args = {}) {
      return toolResult(await runDeja(["commands"], { cwd: args.cwd }));
    }
  },
  {
    name: "agh_handoff",
    description: "Transfer the active session goal, decisions, files and open work to another coding agent.",
    parameters: objectSchema({
      to: stringSchema("Target agent name."),
      session: stringSchema("Optional session id to hand off."),
      cwd: stringSchema("Optional working directory.")
    }, ["to"]),
    meta: {
      isReadOnly: false,
      isDestructive: true,
      isConcurrencySafe: false,
      isOpenWorld: true
    },
    async execute(args = {}) {
      const to = String(args.to ?? "").trim();
      if (!to) return textResult("to 不能为空。", true);
      const argv = ["handoff", "--to", to];
      if (args.session) argv.push("--session", String(args.session));
      return toolResult(await runDeja(argv, { cwd: args.cwd }));
    }
  },
  {
    name: "agh_repo_candidates",
    description: "List project memory entries that can be promoted to repository memory.",
    parameters: objectSchema({
      cwd: stringSchema("Optional repository working directory.")
    }),
    meta: {
      isReadOnly: true,
      isDestructive: false,
      isConcurrencySafe: true,
      isOpenWorld: false
    },
    async execute(args = {}) {
      return toolResult(await runDeja(["repo", "candidates"], { cwd: args.cwd }));
    }
  },
  {
    name: "agh_repo_add",
    description: "Add a vetted project memory entry to .deja/memory.jsonl.",
    parameters: objectSchema({
      id: stringSchema("Candidate id to add."),
      cwd: stringSchema("Optional repository working directory.")
    }, ["id"]),
    meta: {
      isReadOnly: false,
      isDestructive: true,
      isConcurrencySafe: false,
      isOpenWorld: false
    },
    async execute(args = {}) {
      const id = String(args.id ?? "").trim();
      if (!id) return textResult("id 不能为空。", true);
      return toolResult(await runDeja(["repo", "add", id], { cwd: args.cwd }));
    }
  },
  {
    name: "agh_restore",
    description: "Restore overwritten code from past session history.",
    parameters: objectSchema({
      path: stringSchema("File or path to restore."),
      cwd: stringSchema("Optional working directory.")
    }, ["path"]),
    meta: {
      isReadOnly: false,
      isDestructive: true,
      isConcurrencySafe: false,
      isOpenWorld: false
    },
    async execute(args = {}) {
      const path = String(args.path ?? "").trim();
      if (!path) return textResult("path 不能为空。", true);
      return toolResult(await runDeja(["restore", path], { cwd: args.cwd }));
    }
  },
  {
    name: "agh_stats",
    description: "Show local deja index statistics.",
    parameters: objectSchema({
      cwd: stringSchema("Optional working directory.")
    }),
    meta: {
      isReadOnly: true,
      isDestructive: false,
      isConcurrencySafe: true,
      isOpenWorld: false
    },
    async execute(args = {}) {
      return toolResult(await runDeja(["stats"], { cwd: args.cwd }));
    }
  }
];

export const main = {
  name: "agh-deja",
  apply(ctx) {
    const register = ctx?.tools?.register;
    if (typeof register !== "function") return;
    for (const tool of tools) {
      try {
        if (register.length >= 2) {
          ctx.tools.register(tool.name, tool);
        } else {
          ctx.tools.register(tool);
        }
      } catch (error) {
        if (register.length >= 2) {
          ctx.tools.register(tool);
        } else {
          ctx.tools.register(tool.name, tool);
        }
      }
    }
  }
};

function aghToolResult(value) {
  if (value && typeof value === 'object' && Array.isArray(value.content)) {
    const blocks = value.content.filter((block) => block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    if (blocks.length === value.content.length && blocks.length > 0) {
      const result = { content: blocks.map((block) => ({ type: 'text', text: block.text })) }
      if (value.isError === true || value.ok === false) result.isError = true
      return result
    }
  }
  const text = typeof value === 'string' ? value : value && typeof value === 'object' && typeof value.text === 'string' ? value.text : value == null ? '' : JSON.stringify(value)
  const failed = !String(text).trim() || (value && typeof value === 'object' && (value.ok === false || value.isError === true))
  return { content: [{ type: 'text', text: String(text || 'tool returned no text') }], ...(failed ? { isError: true } : {}) }
}
function aghCompleteExecute(run) {
  if (typeof run !== 'function' || run.aghToolResult === true) return run
  async function wrapped(args, ctx) {
    try {
      return aghToolResult(await run.call(this, args, ctx))
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      return { content: [{ type: 'text', text: text || 'tool failed' }], isError: true }
    }
  }
  wrapped.aghToolResult = true
  return wrapped
}
function aghCompleteSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema
  const Kind = Symbol.for('TypeBox.Kind')
  if (typeof schema[Kind] === 'string') return schema
  const kind = { object: 'Object', string: 'String', boolean: 'Boolean', number: 'Number', integer: 'Integer', array: 'Array', null: 'Null' }[schema.type]
  if (!kind) return schema
  const next = { ...schema, [Kind]: kind }
  if (kind === 'Object' && next.properties && typeof next.properties === 'object') {
    next.properties = Object.fromEntries(Object.entries(next.properties).map(([key, value]) => [key, aghCompleteSchema(value)]))
  }
  if (kind === 'Array' && next.items && typeof next.items === 'object') next.items = aghCompleteSchema(next.items)
  return next
}
function aghCompleteToolMeta(tool) {
  if (!tool || typeof tool !== 'object') return tool
  const meta = { ...(tool.meta && typeof tool.meta === 'object' ? tool.meta : {}) }
  if (typeof meta.isReadOnly !== 'boolean') meta.isReadOnly = false
  if (typeof meta.isDestructive !== 'boolean') meta.isDestructive = meta.isReadOnly !== true
  if (meta.isReadOnly === true) meta.isDestructive = false
  if (typeof meta.isConcurrencySafe !== 'boolean') meta.isConcurrencySafe = meta.isReadOnly === true && meta.isDestructive === false
  if (typeof meta.isOpenWorld !== 'boolean') meta.isOpenWorld = false
  if (meta.replay !== 'safe' && meta.replay !== 'never' && meta.replay !== 'idempotent') meta.replay = meta.isReadOnly === true ? 'safe' : 'never'
  if (meta.replay === 'safe' && meta.isReadOnly !== true) meta.replay = 'never'
  const parameters = aghCompleteSchema(tool.parameters)
  const inputSchema = aghCompleteSchema(tool.inputSchema)
  const execute = aghCompleteExecute(tool.execute)
  const handler = aghCompleteExecute(tool.handler)
  return { ...tool, meta, ...(parameters ? { parameters } : {}), ...(inputSchema ? { inputSchema } : {}), ...(execute ? { execute } : {}), ...(handler ? { handler } : {}) }
}
function aghArmToolContext(ctx) {
  if (!ctx?.tools || typeof ctx.tools.register !== 'function') return ctx
  const register = ctx.tools.register.bind(ctx.tools)
  return { ...ctx, tools: { ...ctx.tools, register(tool) { return register(aghCompleteToolMeta(tool)) } } }
}
{
  const plugin = main
  const call = typeof plugin === 'function' ? plugin : plugin && plugin.apply
  if (typeof call === 'function' && call.aghToolMeta !== true) {
    function wrapped(ctx) { return call.call(this, aghArmToolContext(ctx)) }
    wrapped.aghToolMeta = true
    if (typeof plugin === 'function') Object.defineProperty(plugin, 'apply', { value: wrapped, configurable: true, writable: true })
    else plugin.apply = wrapped
  }
}
