// macOS: saves the picture that was copied, if one was, as PNG. osascript -l JavaScript copied.js <file>
ObjC.import('AppKit');
function run([to]) {
  const board = $.NSPasteboard.generalPasteboard;
  let png = board.dataForType($('public.png'));
  if (png.isNil()) {
    const tiff = board.dataForType($('public.tiff'));
    if (tiff.isNil()) return;
    png = $.NSBitmapImageRep.imageRepWithData(tiff).representationUsingTypeProperties(4, $.NSDictionary.dictionary);
  }
  png.writeToFileAtomically($(to), true);
}
