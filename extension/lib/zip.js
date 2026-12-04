/**
 * Zero-dependency, spec-compliant PKZIP archive builder (UTF-8 filenames, CRC-32, STORE).
 * PDFs are already internally Flate-compressed, so STORE is fast, memory-safe, and
 * 100% compatible with Windows Explorer, macOS Archive Utility, and Linux unzip.
 */
(function (root) {
  "use strict";

  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function dosDateTime(date) {
    const d = date instanceof Date ? date : new Date();
    const year = Math.max(1980, d.getFullYear()) - 1980;
    const month = d.getMonth() + 1;
    const day = d.getDate();
    const hours = d.getHours();
    const mins = d.getMinutes();
    const secs = Math.floor(d.getSeconds() / 2);
    const dosTime = ((hours & 0x1f) << 11) | ((mins & 0x3f) << 5) | (secs & 0x1f);
    const dosDate = ((year & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
    return { dosTime, dosDate };
  }

  /**
   * Build a ZIP archive Uint8Array from an array of { name: string, data: Uint8Array | string, date?: Date }.
   */
  function createZip(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name);
      const dataBytes = typeof entry.data === "string"
        ? encoder.encode(entry.data)
        : (entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data));
      const crc = crc32(dataBytes);
      const { dosTime, dosDate } = dosDateTime(entry.date);

      // Local File Header (30 bytes + filename)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);      // Local file header signature
      lv.setUint16(4, 20, true);              // Version needed to extract (2.0)
      lv.setUint16(6, 0x0800, true);          // General purpose bit flag (UTF-8)
      lv.setUint16(8, 0, true);               // Compression method: 0 = STORE
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);              // Extra field length
      localHeader.set(nameBytes, 30);

      // Central Directory File Header (46 bytes + filename)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);      // Central directory signature
      cv.setUint16(4, 20, true);              // Version made by
      cv.setUint16(6, 20, true);              // Version needed to extract
      cv.setUint16(8, 0x0800, true);          // UTF-8 flag
      cv.setUint16(10, 0, true);              // Compression: STORE
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);              // Extra field length
      cv.setUint16(32, 0, true);              // File comment length
      cv.setUint16(34, 0, true);              // Disk number start
      cv.setUint16(36, 0, true);              // Internal file attributes
      cv.setUint32(38, 0, true);              // External file attributes
      cv.setUint32(42, offset, true);         // Relative offset of local header
      centralHeader.set(nameBytes, 46);

      localParts.push(localHeader, dataBytes);
      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
    }

    const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);        // End of central directory signature
    ev.setUint16(4, 0, true);                 // Disk number
    ev.setUint16(6, 0, true);                 // Disk with central dir
    ev.setUint16(8, entries.length, true);    // Entries on this disk
    ev.setUint16(10, entries.length, true);   // Total entries
    ev.setUint32(12, centralSize, true);      // Size of central directory
    ev.setUint32(16, offset, true);           // Offset of central directory
    ev.setUint16(20, 0, true);                // Comment length

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const part of localParts) {
      out.set(part, pos);
      pos += part.length;
    }
    for (const part of centralParts) {
      out.set(part, pos);
      pos += part.length;
    }
    out.set(eocd, pos);
    return out;
  }

  const api = { createZip, crc32 };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PortalZipBuilder = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
