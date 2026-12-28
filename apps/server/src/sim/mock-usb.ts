import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { buildPack } from '@kidnet/pack-builder';
import type { UsbListing } from '@kidnet/shared';
import { listFolder } from '../usb/files.js';

/**
 * Creates the folder with small samples on first run, each just real enough to pass the importer's
 * checks. An existing folder is never touched.
 */
export async function ensureMockUsbDir(root: string): Promise<void> {
  if (existsSync(root)) return;
  mkdirSync(join(root, 'games'), { recursive: true });
  const samples: Record<string, Buffer> = {
    'vikidia_en_sample.zim': Buffer.concat([Buffer.from('ZIM\x04', 'latin1'), Buffer.alloc(76)]),
    'games/classic.swf': emptyMovie(),
    'games/maze.sb3': storedZip('project.json', JSON.stringify({ targets: [], monitors: [], extensions: [], meta: { semver: '3.0.0' } })),
    'games/cart.tic': codeCart('function TIC() cls(2) print("KidNet", 100, 64) end'),
    'games/micro.wasm': Buffer.from('0061736d01000000', 'hex'),
  };
  for (const [path, content] of Object.entries(samples)) writeFileSync(join(root, path), content);
  await writeSamplePack(root);
}

/** One black frame. */
function emptyMovie(): Buffer {
  const movie = Buffer.from('46575306110000000000' + '0c0100' + '40000000', 'hex');
  movie.writeUInt32LE(movie.length, 4);
  return movie;
}

/** A TIC-80 cartridge with a single code chunk. */
function codeCart(code: string): Buffer {
  const header = Buffer.from([5, 0, 0, 0]);
  header.writeUInt16LE(code.length, 1);
  return Buffer.concat([header, Buffer.from(code)]);
}

/** A ZIP archive with one uncompressed file. */
function storedZip(name: string, text: string): Buffer {
  const data = Buffer.from(text);
  const shared = Buffer.alloc(26);
  shared.writeUInt16LE(20, 0);
  shared.writeUInt32LE(crc32(data), 10);
  shared.writeUInt32LE(data.length, 14);
  shared.writeUInt32LE(data.length, 18);
  shared.writeUInt16LE(name.length, 22);
  const local = Buffer.concat([Buffer.from('504b0304', 'hex'), shared, Buffer.from(name), data]);
  const central = Buffer.concat([Buffer.from('504b01021400', 'hex'), shared, Buffer.alloc(14), Buffer.from(name)]);
  const end = Buffer.alloc(22);
  end.write('504b0506', 'hex');
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}

async function writeSamplePack(root: string): Promise<void> {
  const source = mkdtempSync(join(tmpdir(), 'kidnet-sample-'));
  try {
    const manifest = {
      schemaVersion: 1,
      pack: { slug: 'starter-pack', title: 'Sample USB Pack', version: '1.0.0', license: 'MIT', attribution: 'KidNet' },
      items: [
        {
          slug: 'sample-hello',
          title: 'Hello from USB',
          summary: 'A tiny page that shows a USB pack was installed.',
          wing: 'explore',
          type: 'minisite',
          executionModel: 'client_static',
          inputModes: ['touch', 'mouse'],
          minAge: 4,
          maxAge: 18,
          ageTiers: [1, 2, 3, 4],
          accessLevelDefault: 'guided',
          entryPath: 'hello/index.html',
          licenseSpdx: 'MIT',
          license: 'MIT License',
          attribution: 'KidNet',
        },
      ],
    };
    mkdirSync(join(source, 'hello'));
    writeFileSync(join(source, 'manifest.json'), JSON.stringify(manifest));
    writeFileSync(
      join(source, 'hello', 'index.html'),
      '<!doctype html><html lang="en"><meta charset="utf-8"><title>Hello</title><h1>Hello from a USB pack!</h1></html>\n',
    );
    await buildPack(source, root);
  } finally {
    rmSync(source, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** Lists one folder of the mock USB drive, by the same rules as a real one. */
export async function listMockUsb(root: string, path = ''): Promise<UsbListing> {
  return { path, entries: await listFolder(root, path) };
}
