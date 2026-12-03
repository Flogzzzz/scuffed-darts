const { spawnSync } = require("node:child_process");
const { existsSync, readFileSync, unlinkSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const normalize = (value) => value.replace(/[\\/]+/g, "\\").toLowerCase();
const projectPath = normalize(root);

function runningProcesses() {
  const query = `
    $ErrorActionPreference = 'Stop'
    @(Get-CimInstance Win32_Process -Filter "Name = 'cmd.exe' OR Name = 'node.exe' OR Name = 'pnpm.exe'") |
      Where-Object { $_.CreationDate } |
      ForEach-Object {
        [pscustomobject]@{
          id = $_.ProcessId; parent = $_.ParentProcessId; name = $_.Name
          command = $_.CommandLine; started = $_.CreationDate.ToFileTimeUtc().ToString()
        }
      } | ConvertTo-Json -Compress
  `;
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) throw new Error(result.stderr?.trim() || "Windows-Prozesse konnten nicht gelesen werden.");
  const rows = result.stdout.trim() ? JSON.parse(result.stdout) : [];
  return new Map([rows].flat().map((process) => [process.id, process]));
}

function serviceFor(process) {
  if (process.name !== "node.exe") return null;
  const command = normalize(process.command ?? "");
  if (command.includes(`${projectPath}\\apps\\web\\node_modules\\`) && command.includes("\\vite\\bin\\vite.js")) {
    return "web";
  }
  const watcher = command.includes(`${projectPath}\\apps\\server\\node_modules\\`) &&
    command.includes("\\tsx\\dist\\cli.mjs") && command.includes(" watch src\\index.ts");
  const worker = command.includes(`${projectPath}\\node_modules\\.pnpm\\tsx@`) &&
    command.includes("\\tsx\\dist\\loader.mjs") && command.endsWith(" src\\index.ts");
  return watcher || worker ? "server" : null;
}

function launcherShell(process, service) {
  const command = process.command ?? "";
  const title = service === "web" ? "Frontend" : "Backend";
  return process.name === "cmd.exe" &&
    (command.includes(`title Scuffed Darts - ${title} && call pnpm.cmd --filter ${service} dev`) ||
      /\/k\s+"?pnpm\.cmd --filter /.test(command) && command.includes(`pnpm.cmd --filter ${service} dev`));
}

function stopTargets(processes, service) {
  const record = path.join(root, "data", `${service}.launcher.pid`);
  const targets = new Map();
  if (existsSync(record)) {
    const [id, started] = readFileSync(record, "utf8").trim().split(/\s+/);
    const shell = processes.get(Number(id));
    // CIM rundet die Startzeit auf Mikrosekunden.
    if (shell && /^\d+$/.test(started) && BigInt(shell.started) / 10n === BigInt(started) / 10n && launcherShell(shell, service)) {
      targets.set(shell.id, shell);
    }
  }

  for (const process of processes.values()) {
    if (serviceFor(process) !== service) continue;
    let target = process;
    let child = process;
    let parent = processes.get(child.parent);
    // A newer process with the same PID cannot be an ancestor.
    while (parent && BigInt(parent.started) <= BigInt(child.started)) {
      if (launcherShell(parent, service) || serviceFor(parent) === service) target = parent;
      child = parent;
      parent = processes.get(child.parent);
    }
    targets.set(target.id, target);
  }

  // If a tracked launcher is already selected, it also closes its descendants.
  for (const process of targets.values()) {
    let child = process;
    let parent = processes.get(child.parent);
    while (parent && BigInt(parent.started) <= BigInt(child.started)) {
      if (targets.has(parent.id)) {
        targets.delete(process.id);
        break;
      }
      child = parent;
      parent = processes.get(child.parent);
    }
  }
  return { record, targets };
}

try {
  const processes = runningProcesses();
  for (const [service, label] of [["web", "Frontend"], ["server", "Backend"]]) {
    const { record, targets } = stopTargets(processes, service);
    let failed = false;
    for (const target of targets.values()) {
      const current = runningProcesses().get(target.id);
      if (current?.started !== target.started) continue;
      const result = spawnSync("taskkill.exe", ["/PID", String(target.id), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
      if (result.status !== 0 && runningProcesses().get(target.id)?.started === target.started) {
        console.error(`${label}: Prozess ${target.id} konnte nicht beendet werden.`);
        failed = true;
      }
    }
    if (failed) {
      process.exitCode = 1;
    } else {
      if (existsSync(record)) unlinkSync(record);
      console.log(`${label}: ${targets.size ? "beendet" : "bereits gestoppt"}.`);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
