const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = ~0;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
  return (~crc) >>> 0;
}

function toDosTime(d) {
  return (d.getHours() << 11) | (d.getMinutes() << 5) | (Math.floor(d.getSeconds() / 2));
}

function toDosDate(d) {
  return ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
}

function createZip(fileName, textContent) {
  const enc = new TextEncoder();
  const name = enc.encode(fileName);
  const data = enc.encode(textContent);
  const crc = crc32(data);
  const now = new Date();

  const local = new Uint8Array(30 + name.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(10, toDosTime(now), true);
  lv.setUint16(12, toDosDate(now), true);
  lv.setUint32(14, crc, true);
  lv.setUint32(18, data.length, true);
  lv.setUint32(22, data.length, true);
  lv.setUint16(26, name.length, true);
  local.set(name, 30);

  const centralOffset = local.length + data.length;
  const central = new Uint8Array(46 + name.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(10, 0, true);
  cv.setUint16(12, toDosTime(now), true);
  cv.setUint16(14, toDosDate(now), true);
  cv.setUint32(16, crc, true);
  cv.setUint32(20, data.length, true);
  cv.setUint32(24, data.length, true);
  cv.setUint16(28, name.length, true);
  cv.setUint32(42, 0, true);
  central.set(name, 46);

  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, central.length, true);
  ev.setUint32(16, centralOffset, true);

  const out = new Uint8Array(local.length + data.length + central.length + end.length);
  out.set(local, 0);
  out.set(data, local.length);
  out.set(central, local.length + data.length);
  out.set(end, local.length + data.length + central.length);
  return out;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function readZipEntryAt(bytes, offset) {
  if (offset + 30 > bytes.length) return null;
  if (bytes[offset] !== 0x50 || bytes[offset + 1] !== 0x4b) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset);
  if (view.getUint16(8, true) !== 0) throw new Error('Поддерживается только ZIP без сжатия');

  const crc = view.getUint32(14, true);
  const size = view.getUint32(18, true);
  const nameLen = view.getUint16(26, true);
  const extraLen = view.getUint16(28, true);
  const dataStart = offset + 30 + nameLen + extraLen;
  if (dataStart + size > bytes.length) throw new Error('Повреждённый ZIP-архив');

  const fileName = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLen));
  const data = bytes.subarray(dataStart, dataStart + size);
  if (crc32(data) !== crc) throw new Error('CRC ZIP не совпадает');

  return { fileName, text: new TextDecoder().decode(data), nextOffset: dataStart + size };
}

function readZipHarEntry(bytes) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let offset = 0;
  let foundZip = false;

  while (offset + 30 <= bytes.length) {
    if (bytes[offset] !== 0x50 || bytes[offset + 1] !== 0x4b || bytes[offset + 2] !== 0x03) break;
    foundZip = true;
    const entry = readZipEntryAt(bytes, offset);
    if (!entry) break;
    if (entry.fileName.toLowerCase().endsWith('.har')) {
      return { fileName: entry.fileName, text: entry.text };
    }
    offset = entry.nextOffset;
  }

  if (!foundZip) throw new Error('Не ZIP-архив');
  throw new Error('В ZIP нет HAR-файла (.har)');
}
