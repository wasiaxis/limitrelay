// macOS: the pictures and voice messages that were copied. Says the names of such files copied in the Finder, one a line; a copied
// picture itself is saved in the folder as PNG and named the same way. osascript -l JavaScript copied.js <folder>
ObjC.import('AppKit');
function run([dir, name, page]) { // a clipboard of its own, for the tests
  const board = name ? $.NSPasteboard.pasteboardWithName($(name)) : $.NSPasteboard.generalPasteboard, items = board.pasteboardItems.isNil() ? [] : board.pasteboardItems.js;
  if (page) { // as a web page: what was copied from one, or from Notes, Pages and Word
    const own = board.stringForType($('public.html'));
    if (!own.isNil()) return own.js;
    const rich = board.dataForType($('public.rtf'));
    if (rich.isNil()) return '';
    const text = $.NSAttributedString.alloc.initWithRTFDocumentAttributes(rich, null);
    if (text.isNil()) return '';
    const data = text.dataFromRangeDocumentAttributesError($.NSMakeRange(0, text.length), $({ DocumentType: 'NSHTML' }), null);
    return data.isNil() ? '' : $.NSString.alloc.initWithDataEncoding(data, 4).js;
  }
  const files = [], names = [];
  let other = false;
  for (const item of items) { // files first: the Finder also gives their icons, as pictures
    const url = item.stringForType($('public.file-url'));
    if (url.isNil()) continue;
    const at = $.NSURL.URLWithString(url).filePathURL.path.js;
    if (/\.(png|jpe?g|gif|webp|heic|heif|tiff?|bmp|opus|ogg|oga|m4a|mp3|wav|aac|amr|3gp|flac|weba|aiff?|caf|wma)$/i.test(at)) files.push(at); else other = true;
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
