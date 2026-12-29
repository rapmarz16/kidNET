import { copyFile, open, writeFile, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { BYO_LICENSE } from '@kidnet/shared';
import { buildViewer, offlineText } from './geo.js';
import { checkLicense } from './license.js';
import type { BuildResult } from './pack.js';

const HEADER_BYTES = 127;
const MAX_METADATA = 4 * 1024 * 1024;
const compression = ['unknown', 'none', 'gzip', 'brotli', 'zstd'] as const;
const tileTypes = ['unknown', 'mvt', 'png', 'jpeg', 'webp', 'avif'] as const;

/** Pass a complete archive, or just its first 127 bytes with the actual file size. */
export function parsePmtilesHeader(input: Uint8Array, fileSize = input.byteLength) {
  if (input.byteLength < HEADER_BYTES || !Number.isSafeInteger(fileSize) || fileSize < input.byteLength) {
    throw new Error('Truncated or invalid PMTiles archive size');
  }
  const bytes = Buffer.from(input.buffer, input.byteOffset, HEADER_BYTES);
  if (bytes.toString('latin1', 0, 7) !== 'PMTiles') throw new Error('Invalid PMTiles magic bytes');
  if (bytes[7] !== 3) throw new Error('Expected PMTiles version 3');
  const uint64 = (at: number) => {
    const n = Number(bytes.readBigUInt64LE(at));
    if (!Number.isSafeInteger(n)) throw new Error(`PMTiles integer at byte ${at} exceeds safe precision`);
    return n;
  };
  const spans: [number, number][] = [];
  function section(at: number) {
    const offset = uint64(at);
    const length = uint64(at + 8);
    if (offset > fileSize - length || (length && offset < HEADER_BYTES)) {
      throw new Error(`PMTiles offset or length at byte ${at} is outside the file`);
    }
    if (length && spans.some(([start, end]) => offset < end && offset + length > start)) {
      throw new Error('Overlapping PMTiles sections');
    }
    if (length) spans.push([offset, offset + length]);
    return { offset, length };
  }
  const root = section(8);
  const json = section(24);
  const leaf = section(40);
  const tile = section(56);
  if (!root.length) throw new Error('Missing PMTiles root directory');
  const clustered = bytes.readUInt8(96);
  const internalCompression = compression[bytes.readUInt8(97)];
  const tileCompression = compression[bytes.readUInt8(98)];
  const tileType = tileTypes[bytes.readUInt8(99)];
  if (clustered > 1 || !internalCompression || !tileCompression || !tileType || tileType === 'unknown') {
    throw new Error('Invalid PMTiles clustered flag, compression or tile type');
  }
  const minZoom = bytes.readUInt8(100);
  const maxZoom = bytes.readUInt8(101);
  const centerZoom = bytes.readUInt8(118);
  if (minZoom > maxZoom || maxZoom > 31 || centerZoom > 31) throw new Error('Invalid PMTiles zoom range');
  function coordinate(at: number, limit: number) {
    const degrees = bytes.readInt32LE(at) / 1e7;
    if (Math.abs(degrees) > limit) throw new Error('PMTiles coordinate out of range');
    return degrees;
  }
  const minLon = coordinate(102, 180), minLat = coordinate(106, 90);
  const maxLon = coordinate(110, 180), maxLat = coordinate(114, 90);
  if (minLat > maxLat || minLon > maxLon) throw new Error('Invalid PMTiles bounds');
  return {
    specVersion: 3, rootDirectoryOffset: root.offset, rootDirectoryLength: root.length,
    jsonMetadataOffset: json.offset, jsonMetadataLength: json.length,
    leafDirectoryOffset: leaf.offset, leafDirectoryLength: leaf.length,
    tileDataOffset: tile.offset, tileDataLength: tile.length,
    numAddressedTiles: uint64(72), numTileEntries: uint64(80), numTileContents: uint64(88),
    clustered: Boolean(clustered), internalCompression, tileCompression, tileType,
    minZoom, maxZoom, minLon, minLat, maxLon, maxLat, centerZoom,
    centerLon: coordinate(119, 180), centerLat: coordinate(123, 90),
  };
}

export type PmtilesHeader = ReturnType<typeof parsePmtilesHeader>;

async function readBlock(file: FileHandle, offset: number, length: number) {
  const bytes = Buffer.alloc(length);
  for (let i = 0; i < length;) {
    const { bytesRead } = await file.read(bytes, i, length - i, offset + i);
    if (!bytesRead) throw new Error('Truncated PMTiles file');
    i += bytesRead;
  }
  return bytes;
}

async function readMetadata(file: FileHandle, header: PmtilesHeader) {
  const { jsonMetadataLength, jsonMetadataOffset, internalCompression } = header;
  if (!jsonMetadataLength) return {};
  if (jsonMetadataLength > MAX_METADATA) throw new Error('PMTiles metadata exceeds 4 MiB');
  const bytes = await readBlock(file, jsonMetadataOffset, jsonMetadataLength);
  if (!['none', 'gzip'].includes(internalCompression)) throw new Error('Metadata must be uncompressed or gzip');
  let metadata: unknown;
  try {
    const data = internalCompression === 'gzip' ? gunzipSync(bytes, { maxOutputLength: MAX_METADATA }) : bytes;
    metadata = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
    if (!metadata || Array.isArray(metadata) || typeof metadata !== 'object') throw new Error();
  } catch (error) {
    throw new Error('Invalid or oversized PMTiles JSON metadata', { cause: error });
  }
  // Do not silently edit credits in the original archive or transfer remote references.
  if (!offlineText.safeParse(JSON.stringify(metadata)).success) {
    throw new Error('External URLs in PMTiles metadata must be removed at the source');
  }
  return metadata;
}

export interface PmtilesPackOptions {
  outDir: string;
  slug: string;
  title: string;
  licenseSpdx?: string;
  attribution?: string;
}

export async function wrapPmtilesPack(pmtilesPath: string, options: PmtilesPackOptions): Promise<BuildResult> {
  const licenseSpdx = options.licenseSpdx ?? BYO_LICENSE;
  const problem = checkLicense(licenseSpdx);
  if (problem) throw new Error(problem.message);
  const attribution = options.attribution ?? 'Local atlas supplied by this household.';
  return buildViewer({
    slug: options.slug, title: options.title, outDir: options.outDir, type: 'atlas',
    summary: 'Zoom into an offline map and explore its coverage, coordinates and layers.',
    licenseSpdx, license: licenseSpdx, attribution, body: atlasBody, script: atlasScript,
  }, async (dir) => {
    const path = join(dir, 'tiles.pmtiles');
    await copyFile(pmtilesPath, path);
    const file = await open(path, 'r');
    try {
      const header = parsePmtilesHeader(await readBlock(file, 0, HEADER_BYTES), (await file.stat()).size);
      const metadata = await readMetadata(file, header);
      await writeFile(join(dir, 'pmtiles-meta.json'), JSON.stringify({ header, metadata, attribution }));
    } finally {
      await file.close();
    }
  });
}

const atlasBody = `
<section><div class="tools"><button id="plus" aria-label="Zoom in">＋</button><button id="minus" aria-label="Zoom out">−</button>
<button id="fit" class="primary">Fit bounds</button><label><input type="checkbox" checked id="grid"> Tile grid</label>
<strong id="position"></strong></div>
<canvas width="1200" height="620" id="atlas" aria-label="Atlas. Drag to pan."></canvas>
<p id="note" role="status"></p></section>
<article><h2 id="summary"></h2><p id="bounds"></p><p id="layers"></p><small id="credit"></small></article>`;

const atlasScript = String.raw`
const canvas = $('atlas'), ctx = canvas.getContext('2d');
let header, centerX, centerY, zoom, generation = 0, frame;
const rad = Math.PI/180;
const projectX = lon => (lon+180)/360;
const projectY = lat => clamp((1-Math.asinh(Math.tan(clamp(lat,-85.051129,85.051129)*rad))/Math.PI)/2,0,1);
const latitude = y => Math.atan(Math.sinh(Math.PI*(1-2*y)))/rad;
const worldSize = () => 256 * 2**zoom;

// Keep the tile ID exact at high zooms. Rotate each Hilbert quadrant before descending.
function tileId(z,x,y) {
  let id = (4n**BigInt(z)-1n)/3n;
  for (let side=2**(z-1); side>=1; side/=2) {
    const rx = x & side ? 1 : 0, ry = y & side ? 1 : 0;
    id += BigInt(side)**2n * BigInt((3*rx)^ry);
    if (!ry) {
      if (rx) { x=side-1-x; y=side-1-y; }
      [x,y]=[y,x];
    }
  }
  return id;
}
function decodeDirectory(bytes) {
  let at=0;
  function varint() {
    let n=0n;
    for (let shift=0n; shift<64n; shift+=7n) {
      const byte=bytes[at++];
      if (byte===undefined || (shift===63n && byte>1)) break;
      n |= BigInt(byte & 127) << shift;
      if (byte<128) return n;
    }
    throw new Error('Invalid PMTiles directory varint');
  }
  const count=Number(varint());
  if (count>250000 || count*4>bytes.length-at) throw new Error('Invalid directory size');
  let id=0n;
  const entries=Array.from({length:count}, () => ({id:id+=varint()}));
  for (const e of entries) e.run=varint();
  for (const e of entries) e.length=Number(varint());
  let end=0;
  for (const e of entries) {
    const encoded=Number(varint());
    e.offset=encoded===0 ? end : encoded-1;
    end=e.offset+e.length;
    if (!Number.isSafeInteger(end) || !e.length) throw new Error('Invalid directory extent');
  }
  return entries;
}
const limit = 16*1024*1024;
let smallArchive;
async function range(start, length, compression) {
  if (length>limit) throw new Error('Map block exceeds the viewer memory limit');
  const end=start+length-1;
  let stream;
  if (!smallArchive) {
    const response=await fetch('./tiles.pmtiles',{headers:{Range:'bytes='+start+'-'+end}});
    if (response.status===206 && response.headers.get('Content-Range')?.startsWith('bytes '+start+'-'+end+'/')) {
      stream=response.body;
    } else if (response.status===200 && Number(response.headers.get('Content-Length'))<=limit) {
      // The development simulator may serve a whole file. Cache only small, bounded archives.
      smallArchive=new Blob([await boundedBytes(response.body)]);
    } else {
      await response.body?.cancel();
      throw new Error('This local server must support byte ranges to open the atlas.');
    }
  }
  if (smallArchive) stream=smallArchive.slice(start,end+1).stream();
  if (compression==='gzip') {
    if (typeof DecompressionStream==='undefined') throw new Error('This browser cannot open gzip tiles. Use an uncompressed atlas.');
    stream=stream.pipeThrough(new DecompressionStream('gzip'));
  } else if (compression!=='none') throw new Error('Use an atlas with uncompressed or gzip tiles.');
  const bytes=await boundedBytes(stream);
  if (compression==='none' && bytes.length!==length) throw new Error('Incomplete tile range');
  return bytes;
}
async function boundedBytes(stream) {
  const reader=stream.getReader(), chunks=[];
  let size=0;
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.length;
    if (size>limit) { await reader.cancel(); throw new Error('Decoded map block exceeds 16 MiB'); }
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);
  let pos=0;
  for (const chunk of chunks) { bytes.set(chunk,pos); pos+=chunk.length; }
  return bytes;
}
function cached(cache,key,capacity,load) {
  if (!cache.has(key)) {
    if (cache.size>=capacity) cache.delete(cache.keys().next().value);
    const promise=load();
    cache.set(key,promise);
    promise.catch(() => { if (cache.get(key)===promise) cache.delete(key); });
  }
  return cache.get(key);
}
const directories=new Map(), images=new Map();
async function tile(id) {
  let offset=header.rootDirectoryOffset, length=header.rootDirectoryLength;
  for (let depth=0; depth<4; depth++) {
    const entries=await cached(directories,offset+':'+length,12,async () =>
      decodeDirectory(await range(offset,length,header.internalCompression)));
    let lo=0,hi=entries.length;
    while (lo<hi) {
      const mid=(lo+hi)>>1;
      if (entries[mid].id<=id) lo=mid+1; else hi=mid;
    }
    const e=entries[lo-1];
    if (!e || (e.run && id>=e.id+e.run)) return null;
    length=e.length;
    if (e.run===0n) {
      if (e.offset+length>header.leafDirectoryLength) throw new Error('Invalid leaf range');
      offset=header.leafDirectoryOffset+e.offset;
    } else {
      if (e.offset+length>header.tileDataLength) throw new Error('Invalid tile range');
      const data=await range(header.tileDataOffset+e.offset,length,header.tileCompression);
      return createImageBitmap(new Blob([data],{type:'image/'+header.tileType}));
    }
  }
  throw new Error('Too many directory levels');
}

function maxViewZoom() {
  return header.tileType==='mvt' ? Math.max(2,header.maxZoom) : header.maxZoom;
}
function fit() {
  const dx=projectX(header.maxLon)-projectX(header.minLon);
  const dy=projectY(header.minLat)-projectY(header.maxLat);
  centerX=projectX(header.minLon)+dx/2;
  centerY=projectY(header.maxLat)+dy/2;
  const scale=.9*Math.min(canvas.width/dx,canvas.height/dy)/256;
  zoom=clamp(Math.floor(Math.log2(scale)),0,maxViewZoom());
  draw();
}
function position(x,y) {
  $('position').textContent='Zoom '+zoom+' · '+latitude(y).toFixed(5)+'° lat · '+(x*360-180).toFixed(5)+'° lon';
}
function draw() {
  const current=++generation;
  const w=canvas.width, h=canvas.height, size=worldSize();
  const left=Math.round(w/2-centerX*size), top=Math.round(h/2-centerY*size);
  const x=left+projectX(header.minLon)*size, y=top+projectY(header.maxLat)*size;
  const dx=left+projectX(header.maxLon)*size-x, dy=top+projectY(header.minLat)*size-y;
  position(centerX,centerY);
  ctx.fillStyle='#113650';
  ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#20506b';
  ctx.fillRect(left,top,size,size);
  ctx.fillStyle='#207a77';
  ctx.fillRect(x,y,dx,dy);
  ctx.strokeStyle='#ffdf89';
  ctx.lineWidth=3;
  ctx.strokeRect(x,y,dx,dy);
  const vector=header.tileType==='mvt';
  const raster=!vector && zoom>=header.minZoom && zoom<=header.maxZoom;
  $('note').textContent=vector ? 'Vector coverage · Gold outlines the archive bounds. Drag to pan or tap for coordinates.'
    : raster ? 'Drag to pan. Tap for coordinates.' : 'Coverage overview · Tiles start at zoom '+header.minZoom+'.';
  $('plus').disabled=zoom>=maxViewZoom();
  $('minus').disabled=zoom<=0;
  $('error').textContent='';
  function grid(tx,ty,i,j) {
    if (!$('grid').checked) return;
    ctx.lineWidth=1;
    ctx.strokeStyle='rgba(255,255,255,.5)';
    ctx.strokeRect(tx+.5,ty+.5,255,255);
    ctx.font='16px system-ui';
    const label=zoom+' / '+i+' / '+j;
    ctx.fillStyle='rgba(14,38,56,.8)';
    ctx.fillRect(tx+6,ty+6,ctx.measureText(label).width+16,26);
    ctx.fillStyle='white';
    ctx.fillText(label,tx+14,ty+25);
  }
  for (let i=Math.max(0,Math.floor(-left/256)); i<2**zoom && left+i*256<w; i++) {
    for (let j=Math.max(0,Math.floor(-top/256)); j<2**zoom && top+j*256<h; j++) {
      const tx=left+i*256, ty=top+j*256;
      grid(tx,ty,i,j);
      if (!raster || tx>x+dx || tx+256<x || ty>y+dy || ty+256<y) continue;
      const id=tileId(zoom,i,j);
      cached(images,id,64,() => tile(id)).then(bitmap => {
        if (current!==generation || !bitmap) return;
        ctx.drawImage(bitmap,tx,ty,256,256);
        grid(tx,ty,i,j);
      }).catch(e => { if (current===generation) fail(e); });
    }
  }
  if (vector || !raster) {
    ctx.font='bold 18px system-ui';
    ctx.fillStyle='#ffe6a3';
    ctx.fillText('NW · '+header.maxLat+'°, '+header.minLon+'°',x+10,y+52);
    ctx.textAlign='right';
    ctx.fillText('SE · '+header.minLat+'°, '+header.maxLon+'°',x+dx-10,y+dy-12);
    ctx.textAlign='left';
  }
}
function zoomBy(amount) {
  zoom=clamp(zoom+amount,0,maxViewZoom());
  draw();
}
fetch('./pmtiles-meta.json').then(r => { if (!r.ok) throw new Error('Could not load atlas metadata.'); return r.json(); }).then(data => {
  header=data.header;
  const meta=data.metadata;
  const layers=Array.isArray(meta.vector_layers) ? meta.vector_layers : [];
  $('summary').textContent=(typeof meta.name==='string' ? meta.name+' · ' : '')+
    header.tileType.toUpperCase()+' · Zoom '+header.minZoom+'–'+header.maxZoom+
    ' · '+header.numAddressedTiles.toLocaleString()+' tiles';
  $('bounds').textContent='Latitude '+header.minLat+' to '+header.maxLat+' · Longitude '+
    header.minLon+' to '+header.maxLon+' · '+header.tileCompression+' compression';
  $('layers').textContent=layers.length ? 'Layers · '+layers.filter(l => typeof l?.id==='string')
    .map(l => l.id+' ('+(l.minzoom??header.minZoom)+'–'+(l.maxzoom??header.maxZoom)+')').join(', ') :
    (typeof meta.description==='string' ? meta.description : '');
  $('credit').textContent=[data.attribution,typeof meta.attribution==='string' && meta.attribution].filter(Boolean).join(' · ');
  $('fit').onclick=fit;
  $('grid').onchange=draw;
  $('plus').onclick=() => zoomBy(1);
  $('minus').onclick=() => zoomBy(-1);
  gestures(canvas,(dx,dy) => {
    centerX=clamp(centerX-dx/worldSize(),0,1);
    centerY=clamp(centerY-dy/worldSize(),0,1);
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(draw);
  },zoomBy,(x,y) => position(clamp(centerX+(x-canvas.width/2)/worldSize(),0,1),
    clamp(centerY+(y-canvas.height/2)/worldSize(),0,1)));
  fit();
}).catch(fail);
`;
