// macOS: writes what the microphone hears to a file until another file appears. osascript -l JavaScript mic.js <wav> <stop> <seconds>
ObjC.import('Foundation');
$.NSBundle.bundleWithPath('/System/Library/Frameworks/AVFoundation.framework').load;
function run([wav, stop, longest]) {
  const allowed = Number($.NSClassFromString('AVCaptureDevice').authorizationStatusForMediaType($('soun')));
  if (allowed === 1 || allowed === 2) { console.log('denied'); return; }
  const how = $.NSMutableDictionary.alloc.init;
  for (const [k, v] of [['AVFormatIDKey', 1819304813], ['AVSampleRateKey', 16000], ['AVNumberOfChannelsKey', 1], ['AVLinearPCMBitDepthKey', 16], ['AVLinearPCMIsFloatKey', 0], ['AVLinearPCMIsBigEndianKey', 0]]) how.setObjectForKey($(v), $(k));
  const mic = $.NSClassFromString('AVAudioRecorder').alloc.initWithURLSettingsError($.NSURL.fileURLWithPath($(wav)), how, null);
  if (!mic || !mic.record) { console.log('no microphone'); return; }
  console.log('listening');
  const until = Date.now() + Number(longest) * 1000;
  while (Date.now() < until && !$.NSFileManager.defaultManager.fileExistsAtPath($(stop))) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05));
  mic.stop;
}
