import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const maxFiles = 20_000;
const maxFileBytes = 25 * 1024 * 1024;
let fileCount = 0;
let totalBytes = 0;

async function checkDirectory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await checkDirectory(path);
      continue;
    }
    if (!entry.isFile()) {
      throw new Error(`Unsupported deployment entry: ${path}`);
    }

    const { size } = await stat(path);
    if (size > maxFileBytes) {
      throw new Error(`${path} is ${size} bytes and exceeds the 25 MiB asset limit.`);
    }

    fileCount += 1;
    totalBytes += size;
    if (fileCount > maxFiles) {
      throw new Error(`Build exceeds the ${maxFiles} file limit.`);
    }
  }
}

try {
  await checkDirectory(process.argv[2] ?? 'dist');
  if (fileCount === 0) {
    throw new Error('Build directory contains no files.');
  }
  console.log(`Cloudflare Pages limits passed: ${fileCount} files, ${totalBytes} bytes.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
