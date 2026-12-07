import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import path from 'node:path';

const SOURCE_COMMIT = 'df9c98ae79293ca5acd9f4290c446432dfba35ba';
const SOURCE_URL = 'https://raw.githubusercontent.com/nehemiaharchives/bbl/' + SOURCE_COMMIT + '/resources/bblpacks/tb.zip';
const EXPECTED_GIT_BLOB_SHA = 'affea115326dc8e07be270d737b801a4305f50cb';
const SOURCE_PAGE = 'https://arc.dbs.org/data/scripture/PORTB1/index.html';
const LICENSE_URL = SOURCE_PAGE;
const COPYRIGHT = 'Tradução Brasileira (1917). Public Domain. Fonte: Digital Bible Society, registro PORTB1; pacote de texto com metadados de 1917 e Public Domain.';
const LICENSE = 'Domínio público';

const BOOKS = [
  ['GEN','genesis','Gênesis','Genesis','Gn','old'], ['EXO','exodus','Êxodo','Exodus','Êx','old'],
  ['LEV','leviticus','Levítico','Leviticus','Lv','old'], ['NUM','numbers','Números','Numbers','Nm','old'],
  ['DEU','deuteronomy','Deuteronômio','Deuteronomy','Dt','old'], ['JOS','joshua','Josué','Joshua','Js','old'],
  ['JDG','judges','Juízes','Judges','Jz','old'], ['RUT','ruth','Rute','Ruth','Rt','old'],
  ['1SA','1-samuel','1 Samuel','1 Samuel','1Sm','old'], ['2SA','2-samuel','2 Samuel','2 Samuel','2Sm','old'],
  ['1KI','1-kings','1 Reis','1 Kings','1Rs','old'], ['2KI','2-kings','2 Reis','2 Kings','2Rs','old'],
  ['1CH','1-chronicles','1 Crônicas','1 Chronicles','1Cr','old'], ['2CH','2-chronicles','2 Crônicas','2 Chronicles','2Cr','old'],
  ['EZR','ezra','Esdras','Ezra','Ed','old'], ['NEH','nehemiah','Neemias','Nehemiah','Ne','old'],
  ['EST','esther','Ester','Esther','Et','old'], ['JOB','job','Jó','Job','Jó','old'],
  ['PSA','psalms','Salmos','Psalms','Sl','old'], ['PRO','proverbs','Provérbios','Proverbs','Pv','old'],
  ['ECC','ecclesiastes','Eclesiastes','Ecclesiastes','Ec','old'], ['SNG','song-of-solomon','Cântico dos Cânticos','Song of Solomon','Ct','old'],
  ['ISA','isaiah','Isaías','Isaiah','Is','old'], ['JER','jeremiah','Jeremias','Jeremiah','Jr','old'],
  ['LAM','lamentations','Lamentações','Lamentations','Lm','old'], ['EZK','ezekiel','Ezequiel','Ezekiel','Ez','old'],
  ['DAN','daniel','Daniel','Daniel','Dn','old'], ['HOS','hosea','Oséias','Hosea','Os','old'],
  ['JOL','joel','Joel','Joel','Jl','old'], ['AMO','amos','Amós','Amos','Am','old'],
  ['OBA','obadiah','Obadias','Obadiah','Ob','old'], ['JON','jonah','Jonas','Jonah','Jn','old'],
  ['MIC','micah','Miquéias','Micah','Mq','old'], ['NAM','nahum','Naum','Nahum','Na','old'],
  ['HAB','habakkuk','Habacuque','Habakkuk','Hc','old'], ['ZEP','zephaniah','Sofonias','Zephaniah','Sf','old'],
  ['HAG','haggai','Ageu','Haggai','Ag','old'], ['ZEC','zechariah','Zacarias','Zechariah','Zc','old'],
  ['MAL','malachi','Malaquias','Malachi','Ml','old'], ['MAT','matthew','Mateus','Matthew','Mt','new'],
  ['MRK','mark','Marcos','Mark','Mc','new'], ['LUK','luke','Lucas','Luke','Lc','new'],
  ['JHN','john','João','John','Jo','new'], ['ACT','acts','Atos','Acts','At','new'],
  ['ROM','romans','Romanos','Romans','Rm','new'], ['1CO','1-corinthians','1 Coríntios','1 Corinthians','1Co','new'],
  ['2CO','2-corinthians','2 Coríntios','2 Corinthians','2Co','new'], ['GAL','galatians','Gálatas','Galatians','Gl','new'],
  ['EPH','ephesians','Efésios','Ephesians','Ef','new'], ['PHP','philippians','Filipenses','Philippians','Fp','new'],
  ['COL','colossians','Colossenses','Colossians','Cl','new'], ['1TH','1-thessalonians','1 Tessalonicenses','1 Thessalonians','1Ts','new'],
  ['2TH','2-thessalonians','2 Tessalonicenses','2 Thessalonians','2Ts','new'], ['1TI','1-timothy','1 Timóteo','1 Timothy','1Tm','new'],
  ['2TI','2-timothy','2 Timóteo','2 Timothy','2Tm','new'], ['TIT','titus','Tito','Titus','Tt','new'],
  ['PHM','philemon','Filemom','Philemon','Fm','new'], ['HEB','hebrews','Hebreus','Hebrews','Hb','new'],
  ['JAS','james','Tiago','James','Tg','new'], ['1PE','1-peter','1 Pedro','1 Peter','1Pe','new'],
  ['2PE','2-peter','2 Pedro','2 Peter','2Pe','new'], ['1JN','1-john','1 João','1 John','1Jo','new'],
  ['2JN','2-john','2 João','2 John','2Jo','new'], ['3JN','3-john','3 João','3 John','3Jo','new'],
  ['JUD','jude','Judas','Jude','Jd','new'], ['REV','revelation','Apocalipse','Revelation','Ap','new']
];

function unzip(buffer) {
  let end = -1;
  const min = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('O pacote TB não contém um diretório ZIP válido.');
  const count = buffer.readUInt16LE(end + 10);
  let cursor = buffer.readUInt32LE(end + 16);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Diretório ZIP da TB inválido.');
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    let content;
    if (method === 0) content = compressed;
    else if (method === 8) content = inflateRawSync(compressed);
    else throw new Error('Método ZIP não suportado no pacote TB: ' + method);
    entries.set(name, content.toString('utf8').replace(/^\uFEFF/, ''));
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function parseChapter(text, bookCode, chapterNumber) {
  const verses = [];
  let currentVerse = 0;
  let currentText = '';
  for (const rawLine of text.replace(/\r/g, '').split('\n')) {
    if (!rawLine.trim()) continue;
    const match = rawLine.match(/^\s*(\d+)([a-z]?)\s+(.+)$/i);
    if (match) {
      const number = Number(match[1]);
      const part = match[3].trim();
      if (number === currentVerse) {
        currentText = (currentText + ' ' + part).trim();
        verses[number - 1] = currentText;
        continue;
      }
      if (number !== verses.length + 1) {
        throw new Error('Numeração inesperada na TB em ' + bookCode + ' ' + chapterNumber + ', versículo ' + number + '.');
      }
      if (currentVerse > 0) verses[currentVerse - 1] = currentText.trim();
      currentVerse = number;
      currentText = part;
      verses.push('');
      continue;
    }
    if (currentVerse > 0) {
      currentText = (currentText + ' ' + rawLine.trim()).trim();
      verses[currentVerse - 1] = currentText;
    } else {
      throw new Error('Texto sem número de versículo na TB em ' + bookCode + ' ' + chapterNumber + '.');
    }
  }
  if (currentVerse > 0) verses[currentVerse - 1] = currentText.trim();
  if (verses.length === 0 || verses.some(verse => !verse)) {
    throw new Error('Capítulo vazio ou incompleto na TB: ' + bookCode + ' ' + chapterNumber + '.');
  }
  return verses;
}

const response = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(60000) });
if (!response.ok) throw new Error('Não foi possível baixar o pacote da Tradução Brasileira: HTTP ' + response.status);
const archive = Buffer.from(await response.arrayBuffer());
const gitBlobSha = createHash('sha1')
  .update(Buffer.concat([Buffer.from('blob ' + archive.length + '\0'), archive]))
  .digest('hex');
if (gitBlobSha !== EXPECTED_GIT_BLOB_SHA) {
  throw new Error('O pacote TB mudou em relação ao arquivo conferido; interrompendo a compilação para revisão.');
}

const files = unzip(archive);
const manifestText = files.get('tb.0.manifest.json');
if (!manifestText) throw new Error('O pacote TB não contém seu manifesto.');
const sourceManifest = JSON.parse(manifestText);
if (sourceManifest.year !== 1917 ||
    sourceManifest.nativeName !== 'Tradução Brasileira' ||
    sourceManifest.copyright !== 'Public Domain') {
  throw new Error('O manifesto da TB não confirma a edição de 1917 em domínio público.');
}

let chapterCount = 0;
let verseCount = 0;
const books = BOOKS.map(([code, slug, name, nameEn, short, testament], index) => {
  const bookNumber = index + 1;
  const chapters = [];
  for (let chapterNumber = 1; ; chapterNumber += 1) {
    const chapterFile = 'tb.' + bookNumber + '.' + chapterNumber + '.txt';
    if (!files.has(chapterFile)) break;
    const verses = parseChapter(files.get(chapterFile), code, chapterNumber);
    chapters.push(verses);
    verseCount += verses.length;
  }
  const unexpectedLaterChapter = [...files.keys()].some(file => {
    const match = file.match(new RegExp('^tb\\.' + bookNumber + '\\.(\\d+)\\.txt$'));
    return match && Number(match[1]) > chapters.length;
  });
  if (chapters.length === 0 || unexpectedLaterChapter) {
    throw new Error('A TB não contém uma sequência completa de capítulos para ' + code + '.');
  }
  chapterCount += chapters.length;
  return { code, slug, name, nameEn, short, testament, chapters };
});

if (books.length !== 66 ||
    books.filter(book => book.testament === 'old').length !== 39 ||
    books.filter(book => book.testament === 'new').length !== 27 ||
    chapterCount !== 1189) {
  throw new Error('Validação incompleta da TB: ' + books.length + ' livros, ' + chapterCount + ' capítulos.');
}

const data = {
  version: 'tb1917',
  title: 'Tradução Brasileira (1917)',
  copyright: COPYRIGHT,
  license: LICENSE,
  licenseUrl: LICENSE_URL,
  sourceUrl: SOURCE_PAGE,
  sourceCommit: SOURCE_COMMIT,
  sourceSha256: createHash('sha256').update(archive).digest('hex'),
  note: 'Texto histórico de 1917. A atribuição e o estado de domínio público foram conferidos no manifesto do pacote e no registro PORTB1 da Digital Bible Society.',
  books
};

const outputDirectory = path.resolve(process.cwd(), 'public', 'data');
await mkdir(outputDirectory, { recursive: true });
await writeFile(path.join(outputDirectory, 'tb1917.json'), JSON.stringify(data), 'utf8');
console.log('TB 1917 preparada: ' + books.length + ' livros, ' + chapterCount + ' capítulos e ' + verseCount + ' versículos.');
