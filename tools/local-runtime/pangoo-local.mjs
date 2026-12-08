import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { randomBytes, createHash, createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import net from "node:net";
import { superviseService } from "./local-service-supervisor.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const directory = path.join(root, ".scratch/pangoo-local-runtime");
fs.mkdirSync(directory, { recursive: true });
const settingsFile = path.join(directory, "settings.json");
if (!fs.existsSync(settingsFile)) fs.writeFileSync(settingsFile, JSON.stringify({ database: "crm_ingcho_preview_pangoo_20261021", appPort: 3300, apiPort: 3301, cookiePrefix: "crm-pangoo-local", buildDirectory: ".next-pangoo-local-20261024", authSecret: randomBytes(48).toString("hex") }, null, 2), { mode: 0o600 });
const settings = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
const currentApi = settings.database === "crm_pangoo_3300_current_20261125";
if ((!currentApi && settings.database !== "crm_ingcho_preview_pangoo_20261021") || settings.appPort !== 3300 || settings.apiPort !== 3301 || settings.cookiePrefix !== "crm-pangoo-local" || ![".next-pangoo-local-20261024", ".next-pangoo-mail-pilot-20261027"].includes(settings.buildDirectory)) throw new Error("Unexpected Pangoo runtime settings");
const values = parseEnv(fs.readFileSync(path.join(root, ".env"), "utf8"));
const database = new URL(values.DATABASE_URL);
if (database.hostname !== "127.0.0.1" || database.port !== "55440") throw new Error("Only the existing local database server is allowed");
database.pathname = `/${settings.database}`;
const environment = { ...process.env, ...values, DATABASE_URL: database.href, API_URL: "http://localhost:3301", NEXT_PUBLIC_API_URL: "http://localhost:3301", BETTER_AUTH_URL: "http://localhost:3301", APP_URL: "http://localhost:3300,http://127.0.0.1:3300", AUTH_COOKIE_PREFIX: settings.cookiePrefix, AUTH_COOKIE_DOMAIN: "", BETTER_AUTH_SECRET: settings.authSecret, AGENT_URL: "http://127.0.0.1:9", AGENT_BRIDGE_SECRET: "", AGENT_BACKGROUND_TASKS_ENABLED: "false", MAIL_SENDING_ENABLED: "false", MAIL_SEND_QUEUE_ENABLED: "false", MAIL_AUTO_SYNC_ENABLED: "false", CUSTOMER_EXPORT_QUEUE_ENABLED: "false", CUSTOMER_NOTIFICATION_SMTP_HOST: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", BLOB_READ_WRITE_TOKEN: "", REDIS_URL: "", APP_BUILD_DIR: settings.buildDirectory, NEXT_TELEMETRY_DISABLED: "1", NODE_OPTIONS: "--max-old-space-size=4096" };
environment.PDF_EDITOR_CJK_FONT_PATH = path.join(directory, "fonts", "NotoSansSC[wght].ttf");
environment.PDF_EDITOR_CJK_SERIF_FONT_PATH ??= path.join(directory, "fonts", "NotoSerifSC[wght].ttf");
environment.PDF_EDITOR_LATIN_SANS_FONT_PATH ??= path.join(directory, "fonts", "Arimo[wght].ttf");
environment.PDF_EDITOR_LATIN_SERIF_FONT_PATH ??= path.join(directory, "fonts", "Tinos-Regular.ttf");
environment.PDF_EDITOR_LATIN_SERIF_BOLD_FONT_PATH ??= path.join(directory, "fonts", "Tinos-Bold.ttf");
const officeCandidate = "C:\\Program Files\\LibreOffice\\program\\soffice.com";
if (!environment.PDF_OFFICE_CONVERTER_PATH && fs.existsSync(officeCandidate)) environment.PDF_OFFICE_CONVERTER_PATH = officeCandidate;
const docxPythonCandidate = path.join(directory, "pdf2docx-venv", "Scripts", "python.exe");
if (!environment.PDF_DOCX_CONVERTER_PYTHON_PATH && fs.existsSync(docxPythonCandidate)) environment.PDF_DOCX_CONVERTER_PYTHON_PATH = docxPythonCandidate;
const qpdfRoot = path.join(directory, "qpdf");
if (!environment.PDF_QPDF_PATH && fs.existsSync(qpdfRoot)) {
  const qpdfDir = fs.readdirSync(qpdfRoot).find((name) => fs.existsSync(path.join(qpdfRoot, name, "bin", "qpdf.exe")));
  if (qpdfDir) environment.PDF_QPDF_PATH = path.join(qpdfRoot, qpdfDir, "bin", "qpdf.exe");
}
for (const [key, folder] of Object.entries({ MAIL_IMPORT_STORAGE_DIR: "mail-imports", CUSTOMER_DOCUMENT_STORAGE_DIR: "customer-documents", CUSTOMER_EXPORT_STORAGE_DIR: "customer-exports", PDF_TOOL_STORAGE_DIR: "pdf-tools" })) {
  environment[key] = path.join(directory, folder);
  fs.mkdirSync(environment[key], { recursive: true });
}
const require = createRequire(path.join(root, "packages/db/package.json"));
const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");
async function inspect() {
  const client = new Client({ connectionString: database.href });
  await client.connect();
  try {
    const workspace = (await client.query("SELECT name,slug FROM organization WHERE id='workspace'")).rows[0];
    if (workspace?.slug !== "pangoo") throw new Error("Pangoo workspace required");
    const counts = (await client.query('SELECT (SELECT count(*) FROM company)::int AS companies,(SELECT count(*) FROM contact)::int AS contacts,(SELECT count(*) FROM "emailMessage")::int AS messages')).rows[0];
    return { workspace, counts };
  } finally { await client.end(); }
}
const sha = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const command = process.argv[2] ?? "status";
if (command === "inspect") console.log(JSON.stringify(await inspect()));
else if (command === "build") {
  await inspect();
  const nextEnv = path.join(root, "apps/app/next-env.d.ts");
  const before = fs.readFileSync(nextEnv);
  const envHash = sha(path.join(root, ".env"));
  const log = fs.openSync(path.join(directory, "build.log"), "w");
  let code;
  try {
    const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "build"], { cwd: path.join(root, "apps/app"), env: { ...environment, NODE_ENV: "production", DATABASE_URL: "postgresql://build:build@127.0.0.1:1/build_only" }, windowsHide: true, stdio: ["ignore", log, log] });
    code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
  } finally { fs.closeSync(log); fs.writeFileSync(nextEnv, before); }
  if (code !== 0 || envHash !== sha(path.join(root, ".env"))) throw new Error("Pangoo build failed; see build.log");
  const receipt = { buildId: fs.readFileSync(path.join(root, "apps/app", settings.buildDirectory, "BUILD_ID"), "utf8").trim(), apiPort: settings.apiPort, cookiePrefix: settings.cookiePrefix, envHash, builtAt: new Date().toISOString() };
  fs.writeFileSync(path.join(directory, "build.json"), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt));
} else if (command === "supervise") {
  await inspect();
  const agentEnabled = currentApi && settings.agentEnabled === true;
  const agentPort = 20122;
  const agentDirectory = path.join(root, ".pi-runtime/agent-pangoo-3300");
  const agentBridge = agentEnabled ? {
    AGENT_URL: `http://127.0.0.1:${agentPort}`,
    AGENT_BRIDGE_SECRET: createHmac("sha256", settings.authSecret).update("pangoo-local-agent-bridge").digest("hex"),
  } : {};
  const built = JSON.parse(fs.readFileSync(path.join(directory, "build.json"), "utf8"));
  if (built.apiPort !== settings.apiPort || built.cookiePrefix !== settings.cookiePrefix || built.buildId !== fs.readFileSync(path.join(root, "apps/app", settings.buildDirectory, "BUILD_ID"), "utf8").trim()) throw new Error("Build identity mismatch");
  for (const port of [settings.appPort, settings.apiPort, ...(agentEnabled ? [agentPort] : [])]) {
    await new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once("error", () => reject(new Error(`Port ${port} is occupied`)));
      server.listen(port, "127.0.0.1", () => server.close(resolve));
    });
  }
  const state = { pid: process.pid, startedAt: new Date().toISOString(), database: settings.database, services: {} };
  const services = [];
  const start = (name, executable, args, cwd, extra) => services.push(superviseService({ name, executable, args, cwd, env: { ...environment, ...extra }, logPath: path.join(directory, `${name}.log`), onState(value) { state.services[name] = value; fs.writeFileSync(path.join(directory, "supervisor.json"), JSON.stringify(state, null, 2)); } }));
  const apiEntry = currentApi ? "pangoo-current-api.ts" : "pangoo-api.ts";
  if (agentEnabled) {
    const source = path.join(root, "apps/agent");
    fs.mkdirSync(agentDirectory, { recursive: true });
    for (const name of ["agent", "node_modules"]) {
      const link = path.join(agentDirectory, name);
      if (!fs.existsSync(link)) fs.symlinkSync(path.join(source, name), link, "junction");
    }
    for (const name of ["package.json", "tsconfig.json"]) fs.copyFileSync(path.join(source, name), path.join(agentDirectory, name));
    start("agent", process.execPath, ["node_modules/eve/bin/eve.js", "dev", "--host", "127.0.0.1", "--port", String(agentPort), "--no-ui"], agentDirectory, { ...agentBridge, PORT: String(agentPort), NITRO_PRESET: "node-server", PDF_LAYOUT_MODEL_DIR: path.join(source, ".models") });
  }
  const mailSync = currentApi ? { MAIL_AUTO_SYNC_ENABLED: "true", MAIL_DRAFT_SYNC_ENABLED: "false" } : {};
  start("api", "C:/Users/Chen/AppData/Roaming/npm/node_modules/bun/bin/bun.exe", [path.join(root, "tools/local-runtime", apiEntry)], path.join(root, "apps/api"), { ...agentBridge, ...mailSync, NODE_ENV: currentApi ? "production" : "test", PORT: "3301", PGOPTIONS: "-c jit=off" });
  start("app", process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3300"], path.join(root, "apps/app"), { ...agentBridge, NODE_ENV: "production" });
  if (settings.autoDistributionWorker === true) start("mail-auto-distribution", "C:/Users/Chen/AppData/Roaming/npm/node_modules/bun/bin/bun.exe", ["scripts/mail-auto-distribution-worker.ts", "--run"], path.join(root, "apps/api"), { NODE_ENV: "test" });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, async () => { await Promise.all(services.map(service => service.stop())); process.exit(0); });
} else if (command === "status") {
  console.log(JSON.stringify({ url: "http://localhost:3300/pangoo", database: settings.database, ...(await inspect()) }));
} else throw new Error("Use inspect, build, supervise or status");
