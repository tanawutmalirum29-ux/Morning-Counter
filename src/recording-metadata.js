import { fixParsedWebmDuration } from '@fix-webm-duration/fix';
import { WebmFile } from '@fix-webm-duration/parser';

// Read element boundaries only. Stop at the first Cluster; its unknown-size
// marker and every encoded packet must remain exactly as the recorder wrote it.
function readElement(bytes, offset) {
  const start = offset;
  function vint(isId) {
    const first = bytes[offset++];
    if (!first) throw new Error('Invalid WebM element header');
    let width = 1, marker = 0x80;
    while (!(first & marker)) { width++; marker >>= 1; }
    if (width > (isId ? 4 : 8) || offset + width - 1 > bytes.length) throw new Error('Incomplete WebM element header');
    let value = isId ? first : first & (marker - 1);
    let unknown = !isId && value === marker - 1;
    for (let i = 1; i < width; i++) {
      const byte = bytes[offset++];
      value = value * 256 + byte; unknown = unknown && byte === 0xff;
    }
    if (!unknown && !Number.isSafeInteger(value)) throw new Error('WebM element size exceeds the supported range');
    return unknown ? null : value;
  }
  const id = vint(true), size = vint(false);
  return { id, start, payload: offset, end: size === null ? null : offset + size };
}

function headerBoundary(bytes) {
  const ebml = readElement(bytes, 0);
  if (ebml.id !== 0x1a45dfa3 || ebml.end === null || ebml.end >= bytes.length) throw new Error('Recording is not a complete WebM stream');
  let offset = ebml.end, segment;
  while (offset < bytes.length) {
    const element = readElement(bytes, offset);
    if (element.id === 0x18538067) { segment = element; break; }
    if (element.end === null || element.end > bytes.length) throw new Error('WebM segment was not found within the metadata limit');
    offset = element.end;
  }
  if (!segment) throw new Error('WebM segment was not found');
  offset = segment.payload;
  while (offset < bytes.length) {
    const element = readElement(bytes, offset);
    if (element.id === 0x1f43b675) return element.start;
    if (element.end === null || element.end > bytes.length) throw new Error('WebM metadata exceeds the supported limit');
    offset = element.end;
  }
  throw new Error('WebM media cluster was not found within the metadata limit');
}

/**
 * MediaRecorder streams can omit Segment.Info.Duration. Finalize the local
 * WebM container after recording; encoded audio/video are not transcoded.
 * Use the maintained parser with Blob.arrayBuffer so this also works in tests
 * and workers, without the package's browser-only FileReader convenience API.
 */
export async function finalizeRecordingMetadata(blob, durationMs) {
  if (!/^video\/webm(?:;|$)/i.test(blob.type)) return blob;
  if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error('Recording duration must be positive');
  // Inspect only a bounded metadata prefix. Chromium writes unknown-sized
  // Clusters; reserializing those media bytes can invalidate later clusters.
  const prefix = new Uint8Array(await blob.slice(0, 1024 * 1024).arrayBuffer());
  const clusterOffset = headerBoundary(prefix);
  const header = new WebmFile(prefix.subarray(0, clusterOffset));
  const headerSegment = header.getSectionById(0x08538067);
  const headerInfo = headerSegment?.getSectionById(0x0549a966);
  const scale = headerInfo?.getSectionById(0x0ad7b1);
  const duration = headerInfo?.getSectionById(0x0489);
  const docType = header.getSectionById(0x0a45dfa3)?.getSectionById(0x0282)?.getValue();
  if (docType !== 'webm' || !headerSegment || !headerInfo || !scale) throw new Error('WebM recording metadata is incomplete');
  if (Number.isFinite(duration?.getValue()) && duration.getValue() > 0) return blob;
  if (!headerSegment.isInfinite || headerSegment.getSectionById(0x014d9b74) || headerSegment.getSectionById(0x0c53bb6b)) {
    throw new Error('Indexed WebM metadata requires a full remux; preserving the original recording');
  }
  if (headerSegment.getSectionById(0x3f) || headerInfo.getSectionById(0x3f)) {
    throw new Error('Checksummed WebM metadata requires a full remux; preserving the original recording');
  }
  const nanosecondsPerTick = scale.getValue();
  if (!Number.isFinite(nanosecondsPerTick) || nanosecondsPerTick <= 0) throw new Error('WebM timecode scale is invalid');
  // Segment may remain open-ended, even after Duration becomes known.
  headerSegment.isInfinite = true;
  const durationTicks = durationMs * 1_000_000 / nanosecondsPerTick;
  if (!fixParsedWebmDuration(header, durationTicks, { logger: false })) throw new Error('WebM duration could not be finalized');
  // Upstream defaults to millisecond timecodes. Preserve a recorder's actual
  // scale, so adding metadata never changes the existing packet timestamps.
  if (nanosecondsPerTick !== 1_000_000) {
    headerInfo.getSectionById(0x0ad7b1).setValue(nanosecondsPerTick);
    headerInfo.updateByData(); headerSegment.updateByData(); header.updateByData();
  }
  return new Blob([header.toBlob(blob.type), blob.slice(clusterOffset)], { type: blob.type });
}
