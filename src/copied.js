// macOS: the pictures that were copied. Says the names of picture files copied in the Finder, one a line; a copied
// picture itself is saved in the folder as PNG and named the same way. osascript -l JavaScript copied.js <folder>
ObjC.import('AppKit');
function run([dir, name]) { // a clipboard of its own, for the tests
  const board = name ? $.NSPasteboard.pasteboardWithName($(name)) : $.NSPasteboard.generalPasteboard, items = board.pasteboardItems.isNil() ? [] : board.pasteboardItems.js;
  const files = [], names = [];
  let other = false;
  for (const item of items) { // files first: the Finder also gives their icons, as pictures
    const url = item.stringForType($('public.file-url'));
    if (url.isNil()) continue;
    const at = $.NSURL.URLWithString(url).filePathURL.path.js;
    if (/\.(png|jpe?g|gif|webp|heic|heif|tiff?|bmp)$/i.test(at)) files.push(at); else other = true;
  }
  if (!files.length && !other) items.forEach((item, i) => {
    let png = item.dataForType($('public.png'));
    if (png.isNil()) {
      const plain = ['public.tiff', 'public.jpeg', 'public.heic'].map((t) => item.dataForType($(t))).find((d) => !d.isNil());
      if (!plain) return;
      const image = $.NSBitmapImageRep.imageRepWithData(plain);
      if (image.isNil()) return;
      png = image.representationUsingTypeProperties(4, $.NSDictionary.dictionary);
    }
    const to = `${dir}/copied-${i}.png`;
    if (png.writeToFileAtomically($(to), true)) names.push(to);
  });
  return [...files, ...names].join('\n');
}
