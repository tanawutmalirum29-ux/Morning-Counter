import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { WebmFile, WebmContainer } from '@fix-webm-duration/parser';
import { finalizeRecordingMetadata } from '../src/recording-metadata.js';

const fixture = await readFile(new URL('./fixtures/recording-stream.webm', import.meta.url));
const clusterId = Buffer.from([0x1f, 0x43, 0xb6, 0x75]);
const clusterOffset = fixture.indexOf(clusterId);
const webm = bytes => new Blob([bytes], { type: 'video/webm;codecs=vp9,opus' });
const parse = bytes => {
  const file = new WebmFile(new Uint8Array(bytes));
  const segment = file.getSectionById(0x08538067);
  return { file, segment, info: segment.getSectionById(0x0549a966) };
};
const bytesOf = async blob => Buffer.from(await blob.arrayBuffer());

test('real VP9/Opus fixture gains finite duration while encoded packets stay byte-identical', async () => {
  assert.equal(parse(fixture).info.getSectionById(0x0489), null);
  const fixed = await finalizeRecordingMetadata(webm(fixture), 600);
  const bytes = await bytesOf(fixed), { info } = parse(bytes);
  assert.equal(info.getSectionById(0x0489).getValue(), 600);
  assert.equal(info.getSectionById(0x0ad7b1).getValue(), 1_000_000);
  assert.deepEqual(bytes.subarray(bytes.indexOf(clusterId)), fixture.subarray(clusterOffset));
  assert.equal(fixed.type, 'video/webm;codecs=vp9,opus');
});

test('multiple unknown-sized Chromium clusters are never reserialized or truncated', async () => {
  const cluster = parse(fixture).segment.getSectionById(0x0f43b675).source;
  const unknownCluster = Buffer.concat([clusterId, Buffer.from([1,255,255,255,255,255,255,255]), Buffer.from(cluster)]);
  const original = Buffer.concat([fixture.subarray(0, clusterOffset), unknownCluster, unknownCluster]);
  const fixed = await bytesOf(await finalizeRecordingMetadata(webm(original), 1200));
  assert.equal(parse(fixed).info.getSectionById(0x0489).getValue(), 1200);
  assert.deepEqual(fixed.subarray(fixed.indexOf(clusterId)), original.subarray(clusterOffset));
});

test('a non-millisecond timecode scale is retained and duration uses its original units', async () => {
  const { file, segment, info } = parse(fixture);
  info.getSectionById(0x0ad7b1).setValue(2_000_000);
  info.updateByData(); segment.updateByData(); file.updateByData();
  const original = Buffer.from(file.source);
  const fixed = await bytesOf(await finalizeRecordingMetadata(webm(original), 600));
  const result = parse(fixed).info;
  assert.equal(result.getSectionById(0x0ad7b1).getValue(), 2_000_000);
  assert.equal(result.getSectionById(0x0489).getValue(), 300);
  assert.deepEqual(fixed.subarray(fixed.indexOf(clusterId)), original.subarray(original.indexOf(clusterId)));
});

test('existing positive duration and MP4 containers are returned without modifying their bytes', async () => {
  const fixed = await finalizeRecordingMetadata(webm(fixture), 600);
  assert.equal(await finalizeRecordingMetadata(fixed, 2000), fixed);
  const mp4 = new Blob(['already encoded mp4'], { type: 'video/mp4' });
  assert.equal(await finalizeRecordingMetadata(mp4, 0), mp4);
});

test('indexed or checksummed containers fail safely instead of invalidating byte offsets or checksums', async () => {
  for (const id of [0x014d9b74, 0x3f]) {
    const { file, segment } = parse(fixture);
    const data = new WebmContainer('Unsupported metadata'); data.setData([]);
    segment.data.unshift({ id, data }); segment.updateByData(); file.updateByData();
    await assert.rejects(finalizeRecordingMetadata(webm(file.source), 600), /full remux/);
  }
});

test('malformed, truncated or out-of-range metadata is rejected for the caller to preserve the original file', async () => {
  await assert.rejects(finalizeRecordingMetadata(webm(Buffer.from('not a WebM')), 600), /WebM/);
  await assert.rejects(finalizeRecordingMetadata(webm(fixture.subarray(0, clusterOffset)), 600), /cluster/);
  await assert.rejects(finalizeRecordingMetadata(webm(fixture), 0), /positive/);
  await assert.rejects(finalizeRecordingMetadata(webm(fixture), Infinity), /positive/);
});
