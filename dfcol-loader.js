// Minimal, dependency-free DFCOL v1 parser for the standalone preview page.
//
// Layout mirrors the repository's DFCOL v1 integrity checks (dfcol.py):
//   header 64 bytes : "<8s10IQII"
//   triangle mesh   : "<III" vertexCount, triangleCount, flags, then
//                     vertexCount * 3 float32, then triangleCount * 3 indices
//                     (uint16 when flags & 0x02, otherwise uint32)
//   height field    : "<IIfffB3x" rows, columns, heightScale, rowScale,
//                     columnScale, flags, then rows * columns float32 samples
//   box             : 12 bytes, three float32 half extents
//   convex mesh     : "<III" vertexCount, flatIndexCount, polygonCount, then
//                     vertexCount * 3 float32, then flatIndexCount uint8 indices
//   actor           : 92 bytes, quaternion @0 (4f), position @16 (3f),
//                     type @28 (u8), scale @32 (3f), geometryId @88 (u32)
//
// The parser only reads little-endian DFCOL bytes. It does not remap the
// coordinate system; callers get the raw DFCOL-space geometry.

export const DFCOL_MAGIC = 'DFCOL\r\n\x1a';
export const DFCOL_VERSION = 1;
export const DFCOL_HEADER_SIZE = 64;
export const DFCOL_ACTOR_SIZE = 92;

export const GEOMETRY_TYPE = {
  TRIANGLE: 0,
  HEIGHT_FIELD: 1,
  BOX: 2,
  CONVEX: 3,
};

export const GEOMETRY_TYPE_NAMES = ['triangle', 'height_field', 'box', 'convex'];

function now() {
  return typeof performance !== 'undefined' && performance.now
    ? performance.now()
    : Date.now();
}

function nextSlice() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function decodeMagic(dataView) {
  let text = '';
  for (let i = 0; i < 8; i += 1) text += String.fromCharCode(dataView.getUint8(i));
  return text;
}

function copyFloat32(buffer, start, byteLength) {
  const end = start + byteLength;
  if (start < 0 || end > buffer.byteLength) {
    throw new RangeError(`float32 slice ${start}..${end} is outside the buffer`);
  }
  return new Float32Array(buffer.slice(start, end));
}

function copyUint16(buffer, start, byteLength) {
  const end = start + byteLength;
  if (start < 0 || end > buffer.byteLength) {
    throw new RangeError(`uint16 slice ${start}..${end} is outside the buffer`);
  }
  return new Uint16Array(buffer.slice(start, end));
}

function copyUint32(buffer, start, byteLength) {
  const end = start + byteLength;
  if (start < 0 || end > buffer.byteLength) {
    throw new RangeError(`uint32 slice ${start}..${end} is outside the buffer`);
  }
  return new Uint32Array(buffer.slice(start, end));
}

function copyUint8(buffer, start, byteLength) {
  const end = start + byteLength;
  if (start < 0 || end > buffer.byteLength) {
    throw new RangeError(`uint8 slice ${start}..${end} is outside the buffer`);
  }
  return new Uint8Array(buffer.slice(start, end));
}

// Build a column-major Matrix4 (as a 16-float array) from a DFCOL actor record.
function composeActorMatrix(qx, qy, qz, qw, px, py, pz, sx, sy, sz, out) {
  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;
  const r11 = 1 - (yy + zz);
  const r12 = xy - wz;
  const r13 = xz + wy;
  const r21 = xy + wz;
  const r22 = 1 - (xx + zz);
  const r23 = yz - wx;
  const r31 = xz - wy;
  const r32 = yz + wx;
  const r33 = 1 - (xx + yy);

  out[0] = r11 * sx;
  out[1] = r21 * sx;
  out[2] = r31 * sx;
  out[3] = 0;
  out[4] = r12 * sy;
  out[5] = r22 * sy;
  out[6] = r32 * sy;
  out[7] = 0;
  out[8] = r13 * sz;
  out[9] = r23 * sz;
  out[10] = r33 * sz;
  out[11] = 0;
  out[12] = px;
  out[13] = py;
  out[14] = pz;
  out[15] = 1;
  return out;
}

/**
 * Parse an ArrayBuffer containing a DFCOL v1 file.
 *
 * @param {ArrayBuffer} buffer
 * @param {{onProgress?: (fraction: number, message: string) => void,
 *          yieldEveryMs?: number}} [options]
 * @returns {Promise<object>}
 */
export async function parseDFCOL(buffer, options = {}) {
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const yieldEveryMs = options.yieldEveryMs == null ? 8 : options.yieldEveryMs;

  if (!(buffer instanceof ArrayBuffer)) throw new TypeError('parseDFCOL expects an ArrayBuffer');
  if (buffer.byteLength < DFCOL_HEADER_SIZE) {
    throw new Error(`DFCOL header needs ${DFCOL_HEADER_SIZE} bytes`);
  }

  const dataView = new DataView(buffer);

  const magic = decodeMagic(dataView);
  if (magic !== DFCOL_MAGIC) throw new Error('invalid DFCOL magic');
  const version = dataView.getUint32(8, true);
  if (version !== DFCOL_VERSION) throw new Error(`unsupported DFCOL version ${version}`);
  const headerSize = dataView.getUint32(12, true);
  if (headerSize !== DFCOL_HEADER_SIZE) throw new Error(`invalid DFCOL header size ${headerSize}`);
  const endianTag = dataView.getUint32(16, true);
  if (endianTag !== 0x01020304) throw new Error('invalid DFCOL endian tag');
  const flags = dataView.getUint32(20, true);
  const triangleCount = dataView.getUint32(24, true);
  const heightCount = dataView.getUint32(28, true);
  const boxCount = dataView.getUint32(32, true);
  const convexCount = dataView.getUint32(36, true);
  const actorCount = dataView.getUint32(40, true);
  const payloadBytes = Number(dataView.getBigUint64(48, true));
  const payloadCrc32 = dataView.getUint32(56, true);
  const headerCrc32 = dataView.getUint32(60, true);

  const payloadEnd = DFCOL_HEADER_SIZE + payloadBytes;
  if (payloadEnd !== buffer.byteLength) {
    throw new Error(`declared size ${payloadEnd} does not match buffer size ${buffer.byteLength}`);
  }

  onProgress(0.01, `DFCOL v${version} 头读取完成`);

  let cursor = DFCOL_HEADER_SIZE;
  let lastYield = now();

  async function maybeYield(fraction, message) {
    if (now() - lastYield < yieldEveryMs) return;
    onProgress(fraction, message);
    await nextSlice();
    lastYield = now();
  }

  // --- triangle meshes -------------------------------------------------------
  const triangleMeshes = [];
  let triangleVertexTotal = 0;
  let trianglePrimitiveTotal = 0;
  for (let meshIndex = 0; meshIndex < triangleCount; meshIndex += 1) {
    if (cursor + 12 > payloadEnd) throw new Error(`triangle mesh ${meshIndex} header is outside the payload`);
    const vertexCount = dataView.getUint32(cursor, true);
    const primitiveCount = dataView.getUint32(cursor + 4, true);
    const meshFlags = dataView.getUint32(cursor + 8, true);
    cursor += 12;

    if (vertexCount < 3 || primitiveCount < 1) throw new Error(`triangle mesh ${meshIndex} has invalid counts`);
    const vertexBytes = vertexCount * 12;
    const indexSize = meshFlags & 0x02 ? 2 : 4;
    const indexCount = primitiveCount * 3;
    const indexBytes = indexCount * indexSize;
    if (cursor + vertexBytes + indexBytes > payloadEnd) throw new Error(`triangle mesh ${meshIndex} exceeds the payload`);

    const vertices = copyFloat32(buffer, cursor, vertexBytes);
    cursor += vertexBytes;
    const indices = indexSize === 2
      ? copyUint16(buffer, cursor, indexBytes)
      : copyUint32(buffer, cursor, indexBytes);
    cursor += indexBytes;

    triangleMeshes.push({
      id: meshIndex,
      vertexCount,
      triangleCount: primitiveCount,
      flags: meshFlags,
      indexSize,
      vertices,
      indices,
    });
    triangleVertexTotal += vertexCount;
    trianglePrimitiveTotal += primitiveCount;

    await maybeYield(
      0.02 + 0.38 * ((meshIndex + 1) / Math.max(1, triangleCount)),
      `三角网格 ${meshIndex + 1}/${triangleCount}`,
    );
  }

  // --- height fields ---------------------------------------------------------
  const heightFields = [];
  let heightSampleTotal = 0;
  for (let fieldIndex = 0; fieldIndex < heightCount; fieldIndex += 1) {
    if (cursor + 24 > payloadEnd) throw new Error(`height field ${fieldIndex} header is outside the payload`);
    const rows = dataView.getUint32(cursor, true);
    const columns = dataView.getUint32(cursor + 4, true);
    const heightScale = dataView.getFloat32(cursor + 8, true);
    const rowScale = dataView.getFloat32(cursor + 12, true);
    const columnScale = dataView.getFloat32(cursor + 16, true);
    const fieldFlags = dataView.getUint8(cursor + 20);
    cursor += 24;

    if (rows < 2 || columns < 2) throw new Error(`height field ${fieldIndex} has invalid dimensions`);
    const sampleCount = rows * columns;
    const sampleBytes = sampleCount * 4;
    if (cursor + sampleBytes > payloadEnd) throw new Error(`height field ${fieldIndex} exceeds the payload`);
    /* 每样本 4 字节是 PhysX PxHeightFieldSample：int16 高度 + uint8 材质索引 + uint8 标志。
       按 float32 读会得到 ~1e-41 的反规格化数（实测 Brakkesh 两个几何均如此）。 */
    const heights = new Int16Array(sampleCount);
    const materials = new Uint8Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      const base = cursor + i * 4;
      heights[i] = dataView.getInt16(base, true);
      materials[i] = dataView.getUint8(base + 2);
    }
    cursor += sampleBytes;

    heightFields.push({
      id: fieldIndex,
      rows,
      columns,
      heightScale,
      rowScale,
      columnScale,
      flags: fieldFlags,
      samples: heights,
      materials,
    });
    heightSampleTotal += sampleCount;

    await maybeYield(
      0.40 + 0.10 * ((fieldIndex + 1) / Math.max(1, heightCount)),
      `高度场 ${fieldIndex + 1}/${heightCount}`,
    );
  }

  // --- boxes -----------------------------------------------------------------
  const boxBytes = boxCount * 12;
  if (cursor + boxBytes > payloadEnd) throw new Error('box section exceeds the payload');
  const boxes = [];
  for (let boxIndex = 0; boxIndex < boxCount; boxIndex += 1) {
    boxes.push({
      id: boxIndex,
      halfExtents: [
        dataView.getFloat32(cursor + boxIndex * 12, true),
        dataView.getFloat32(cursor + boxIndex * 12 + 4, true),
        dataView.getFloat32(cursor + boxIndex * 12 + 8, true),
      ],
    });
  }
  cursor += boxBytes;
  onProgress(0.51, `盒体 ${boxCount} 个读取完成`);

  // --- convex meshes ---------------------------------------------------------
  const convexMeshes = [];
  let convexVertexTotal = 0;
  let convexIndexTotal = 0;
  for (let convexIndex = 0; convexIndex < convexCount; convexIndex += 1) {
    if (cursor + 12 > payloadEnd) throw new Error(`convex mesh ${convexIndex} header is outside the payload`);
    const vertexCount = dataView.getUint32(cursor, true);
    const flatIndexCount = dataView.getUint32(cursor + 4, true);
    const polygonCount = dataView.getUint32(cursor + 8, true);
    cursor += 12;

    if (vertexCount < 4 || flatIndexCount < polygonCount * 3) throw new Error(`convex mesh ${convexIndex} has invalid counts`);
    const vertexBytes = vertexCount * 12;
    if (cursor + vertexBytes + flatIndexCount > payloadEnd) throw new Error(`convex mesh ${convexIndex} exceeds the payload`);
    const vertices = copyFloat32(buffer, cursor, vertexBytes);
    cursor += vertexBytes;
    const byteIndices = copyUint8(buffer, cursor, flatIndexCount);
    cursor += flatIndexCount;

    convexMeshes.push({ id: convexIndex, vertexCount, flatIndexCount, polygonCount, vertices, byteIndices });
    convexVertexTotal += vertexCount;
    convexIndexTotal += flatIndexCount;

    await maybeYield(
      0.52 + 0.12 * ((convexIndex + 1) / Math.max(1, convexCount)),
      `凸体 ${convexIndex + 1}/${convexCount}`,
    );
  }

  // --- actors ----------------------------------------------------------------
  const actorBytes = actorCount * DFCOL_ACTOR_SIZE;
  if (cursor + actorBytes !== payloadEnd) throw new Error('actor section does not end at the declared payload end');

  const geometryLimits = [triangleCount, heightCount, boxCount, convexCount];
  const groupsByType = new Map();
  const actorCountsByType = [0, 0, 0, 0];
  const actorSkippedByType = [0, 0, 0, 0];
  let actorTotal = 0;
  let actorNonFinite = 0;

  function groupFor(type, geometryId) {
    const key = `${type}:${geometryId}`;
    let group = groupsByType.get(key);
    if (!group) {
      group = { type, geometryId, matrices: [], count: 0 };
      groupsByType.set(key, group);
    }
    return group;
  }

  for (let actorIndex = 0; actorIndex < actorCount; actorIndex += 1) {
    const base = cursor + actorIndex * DFCOL_ACTOR_SIZE;
    const qx = dataView.getFloat32(base, true);
    const qy = dataView.getFloat32(base + 4, true);
    const qz = dataView.getFloat32(base + 8, true);
    const qw = dataView.getFloat32(base + 12, true);
    const px = dataView.getFloat32(base + 16, true);
    const py = dataView.getFloat32(base + 20, true);
    const pz = dataView.getFloat32(base + 24, true);
    const type = dataView.getUint8(base + 28);
    const sx = dataView.getFloat32(base + 32, true);
    const sy = dataView.getFloat32(base + 36, true);
    const sz = dataView.getFloat32(base + 40, true);
    const geometryId = dataView.getUint32(base + 88, true);

    actorTotal += 1;
    if (
      !Number.isFinite(qx) || !Number.isFinite(qy) || !Number.isFinite(qz) ||
      !Number.isFinite(qw) || !Number.isFinite(px) || !Number.isFinite(py) ||
      !Number.isFinite(pz) || !Number.isFinite(sx) || !Number.isFinite(sy) ||
      !Number.isFinite(sz)
    ) {
      actorNonFinite += 1;
      continue;
    }
    if (type >= 4 || geometryId >= geometryLimits[type]) {
      actorSkippedByType[type < 4 ? type : 0] += 1;
      continue;
    }
    actorCountsByType[type] += 1;

    const group = groupFor(type, geometryId);
    const matrix = new Float32Array(16);
    composeActorMatrix(qx, qy, qz, qw, px, py, pz, sx, sy, sz, matrix);
    group.matrices.push(matrix);
    group.count += 1;

    if (actorIndex % 2048 === 0) {
      await maybeYield(
        0.64 + 0.31 * (actorIndex / Math.max(1, actorCount)),
        `Actor ${actorIndex}/${actorCount}`,
      );
    }
  }

  const groupCountsByType = [0, 0, 0, 0];
  for (const group of groupsByType.values()) groupCountsByType[group.type] += 1;

  const stats = {
    version,
    flags,
    payloadBytes,
    payloadCrc32,
    headerCrc32,
    triangleMeshes: triangleCount,
    triangleVertices: triangleVertexTotal,
    trianglePrimitives: trianglePrimitiveTotal,
    heightFields: heightCount,
    heightSamples: heightSampleTotal,
    boxes: boxCount,
    convexMeshes: convexCount,
    convexVertices: convexVertexTotal,
    convexFlatIndices: convexIndexTotal,
    actors: actorTotal,
    actorsByType: actorCountsByType.map((count, type) => ({ type, name: GEOMETRY_TYPE_NAMES[type], count })),
    skippedActors: actorSkippedByType.reduce((a, b) => a + b, 0),
    skippedByType: actorSkippedByType,
    nonFiniteActors: actorNonFinite,
    instancedGroups: groupCountsByType.map((count, type) => ({ type, name: GEOMETRY_TYPE_NAMES[type], count })),
  };

  onProgress(0.98, `Actor 已分为 ${groupsByType.size} 个实例组`);
  await nextSlice();
  onProgress(1.0, '解析完成');

  return {
    header: { magic, version, headerSize, endianTag, flags, payloadBytes, payloadCrc32, headerCrc32 },
    triangleMeshes,
    heightFields,
    boxes,
    convexMeshes,
    actors: {
      total: actorTotal,
      countsByType: actorCountsByType,
      skippedByType: actorSkippedByType,
      nonFinite: actorNonFinite,
      groups: Array.from(groupsByType.values()),
    },
    stats,
  };
}
