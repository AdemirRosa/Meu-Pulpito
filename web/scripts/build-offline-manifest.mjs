import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const versions = [
  { id: 'onbv', file: 'onbv.json', books: 66 },
  { id: 'jfaal', file: 'jfaal.json', books: 66 },
  { id: 'ntbbr', file: 'ntbbr.json', books: 66 },
  { id: 'bpm', file: 'bpm.json', books: 66 },
  { id: 'tb1917', file: 'tb1917.json', books: 66 }
];

const dataDirectory = path.resolve(process.cwd(), 'public', 'data');
const files = {};

for (const version of versions) {
  const filePath = path.join(dataDirectory, version.file);
  const contents = await readFile(filePath);
  const parsed = JSON.parse(contents.toString('utf8'));
  if (!Array.isArray(parsed.books) || parsed.books.length !== version.books) {
    throw new Error('A Bíblia ' + version.id.toUpperCase() + ' não passou pela validação de livros.');
  }
  const chapters = parsed.books.reduce((total, book) => total + (Array.isArray(book.chapters) ? book.chapters.length : 0), 0);
  if (chapters !== 1189 || parsed.books.some(book =>
    !Array.isArray(book.chapters) || book.chapters.some(chapter =>
      !Array.isArray(chapter) || chapter.length === 0 ||
      chapter.some(verse => typeof verse !== 'string' || !verse.trim())
    )
  )) {
    throw new Error('A Bíblia ' + version.id.toUpperCase() + ' não passou pela validação dos 1.189 capítulos e versículos.');
  }
  files[version.id] = {
    file: version.file,
    sha256: createHash('sha256').update(contents).digest('hex'),
    size: (await stat(filePath)).size,
    books: parsed.books.length,
    chapters
  };
}

const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  files
};

await mkdir(dataDirectory, { recursive: true });
await writeFile(path.join(dataDirectory, 'offline-manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log('Manifest offline preparado para ' + Object.keys(files).length + ' traduções.');
