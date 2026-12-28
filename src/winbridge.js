// Starts src/bridge.cs through Windows PowerShell. Nothing to install: both come with Windows 10 (1809) and newer.
import { release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { which } from './core.js';

const source = fileURLToPath(new URL('./bridge.cs', import.meta.url));

export const powershellExe = () => (process.platform === 'win32' && Number(release().split('.')[2]) >= 17763 ? which('powershell') : null);

// one argument of a Windows command line
const quote = (a) => `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;

/** npm installs most CLIs as .cmd files, which only cmd can run. */
export const commandLine = (exe, args) => (/\.(cmd|bat)$/i.test(exe)
  ? `cmd.exe /d /s /c ""${exe}" ${args.map((a) => `"${String(a).replace(/"/g, '""')}"`).join(' ')}"`
  : [exe, ...args].map(quote).join(' '));

/** The arguments for powershell.exe. `bar` is [program, ...arguments] that prints the panel. */
export function bridgeArgs({ rows, request, bar, dir = '', inside }, exe, args) {
  const b64 = (t) => Buffer.from(String(t)).toString('base64');
  const given = [rows, request, bar[0], [...bar.slice(1), '--plain'].map(quote).join(' '), commandLine(exe, args), dir, ...(inside ? [inside[0], inside.slice(1).map(quote).join(' ')] : [])].map((v) => `'${b64(v)}'`);
  // compiled from the source text, so no script file runs and the execution policy stays as it is
  const script = `$ErrorActionPreference = 'Stop'; Add-Type -TypeDefinition ([IO.File]::ReadAllText('${source.replace(/'/g, "''")}')); exit [LimitRelay.Bridge]::Run([string[]]@(${given.join(',')}))`;
  // passed as readable text: antivirus tools rightly distrust encoded PowerShell
  return ['-NoProfile', '-NonInteractive', '-Command', script];
}
