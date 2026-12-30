// A picture of a document's page, so that a PDF, a slide or a design can be seen on a phone that has no program for it.
// Drawn by what the computer already has: PDFKit and Quick Look on a Mac, poppler on Linux.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { which } from './core.js';

const run = (exe, args) => new Promise((ok, no) => { execFile(exe, args, { timeout: 15000, windowsHide: true }, (e, out) => (e ? no(e) : ok(String(out)))); });
const PDF = `function run([file, page, out]) { ObjC.import('PDFKit'); ObjC.import('AppKit');
  const d = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(file)); if (d.isNil() || d.isLocked) return '0';
  const n = Number(d.pageCount), p = d.pageAtIndex(Math.max(0, Math.min(n, Number(page)) - 1)), pic = p.thumbnailOfSizeForBox($.NSMakeSize(1300, 1900), 1);
  $.NSBitmapImageRep.imageRepWithData(pic.TIFFRepresentation).representationUsingTypeProperties(3, $({})).writeToFileAtomically(out, true); return String(n); }`;

/** One page as a JPEG, and how many there are. */
export async function look(file, page = 1) {
  const no = () => Object.assign(new Error('There is no preview of this file. Save it to open it in its own app.'), { code: 404 });
  const dir = mkdtempSync(path.join(tmpdir(), 'limitrelay-look-')), out = path.join(dir, 'page.jpg'), at = Math.max(1, Math.floor(Number(page)) || 1), pdf = /\.pdf$/i.test(file);
  let pages = 1;
  try {
    if (process.platform === 'darwin' && pdf) pages = Number((await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', PDF, file, String(at), out])).trim());
    else if (process.platform === 'darwin') {
      await run('/usr/bin/qlmanage', ['-t', '-s', '1400', '-o', dir, file]);
      const made = readdirSync(dir).find((f) => f.endsWith('.png')); if (!made) throw no();
      await run('/usr/bin/sips', ['-s', 'format', 'jpeg', path.join(dir, made), '--out', out]);
    } else if (pdf && which('pdftoppm') && which('pdfinfo')) {
      pages = Number(/^Pages:\s+(\d+)/m.exec(await run(which('pdfinfo'), [file]))?.[1]);
      await run(which('pdftoppm'), ['-jpeg', '-scale-to', '1700', '-f', String(at), '-l', String(at), '-singlefile', file, out.slice(0, -4)]);
    }
    if (!pages || !existsSync(out)) throw no();
    return { data: readFileSync(out), pages };
  } catch { throw no(); } finally { rmSync(dir, { recursive: true, force: true }); }
}
