import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import path from 'node:path';

const SOURCE_URL = 'https://ebible.org/Scriptures/porbrbsl_usfm.zip';

const SOURCE_PAGE = 'https://ebible.org/Scriptures/details.php?id=porbrbsl';
const LICENSE_URL = SOURCE_PAGE;
const COPYRIGHT = 'Bíblia Portuguesa Mundial (BPM). eBible.org. Tradução em português brasileiro, em domínio público. Fonte: https://ebible.org/Scriptures/details.php?id=porbrbsl';
const LICENSE = 'Domínio público';

const CANONICAL_BOOKS = [
  ['GEN','genesis','Genesis','old'], ['EXO','exodus','Exodus','old'], ['LEV','leviticus','Leviticus','old'],
  ['NUM','numbers','Numbers','old'], ['DEU','deuteronomy','Deuteronomy','old'], ['JOS','joshua','Joshua','old'],
  ['JDG','judges','Judges','old'], ['RUT','ruth','Ruth','old'], ['1SA','1-samuel','1 Samuel','old'],
  ['2SA','2-samuel','2 Samuel','old'], ['1KI','1-kings','1 Kings','old'], ['2KI','2-kings','2 Kings','old'],
  ['1CH','1-chronicles','1 Chronicles','old'], ['2CH','2-chronicles','2 Chronicles','old'], ['EZR','ezra','Ezra','old'],
  ['NEH','nehemiah','Nehemiah','old'], ['EST','esther','Esther','old'], ['JOB','job','Job','old'],
  ['PSA','psalms','Psalms','old'], ['PRO','proverbs','Proverbs','old'], ['ECC','ecclesiastes','Ecclesiastes','old'],
  ['SNG','song-of-solomon','Song of Solomon','old'], ['ISA','isaiah','Isaiah','old'], ['JER','jeremiah','Jeremiah','old'],
  ['LAM','lamentations','Lamentations','old'], ['EZK','ezekiel','Ezekiel','old'], ['DAN','daniel','Daniel','old'],
  ['HOS','hosea','Hosea','old'], ['JOL','joel','Joel','old'], ['AMO','amos','Amos','old'],
  ['OBA','obadiah','Obadiah','old'], ['JON','jonah','Jonah','old'], ['MIC','micah','Micah','old'],
  ['NAM','nahum','Nahum','old'], ['HAB','habakkuk','Habakkuk','old'], ['ZEP','zephaniah','Zephaniah','old'],
  ['HAG','haggai','Haggai','old'], ['ZEC','zechariah','Zechariah','old'], ['MAL','malachi','Malachi','old'],
  ['MAT','matthew','Matthew','new'], ['MRK','mark','Mark','new'], ['LUK','luke','Luke','new'],
  ['JHN','john','John','new'], ['ACT','acts','Acts','new'], ['ROM','romans','Romans','new'],
  ['1CO','1-corinthians','1 Corinthians','new'], ['2CO','2-corinthians','2 Corinthians','new'],
  ['GAL','galatians','Galatians','new'], ['EPH','ephesians','Ephesians','new'],
  ['PHP','philippians','Philippians','new'], ['COL','colossians','Colossians','new'],
  ['1TH','1-thessalonians','1 Thessalonians','new'], ['2TH','2-thessalonians','2 Thessalonians','new'],
  ['1TI','1-timothy','1 Timothy','new'], ['2TI','2-timothy','2 Timothy','new'],
  ['TIT','titus','Titus','new'], ['PHM','philemon','Philemon','new'], ['HEB','hebrews','Hebrews','new'],
  ['JAS','james','James','new'], ['1PE','1-peter','1 Peter','new'], ['2PE','2-peter','2 Peter','new'],
  ['1JN','1-john','1 John','new'], ['2JN','2-john','2 John','new'], ['3JN','3-john','3 John','new'],
  ['JUD','jude','Jude','new'], ['REV','revelation','Revelation','new']
];

const PORTUGUESE_SHORT = {
  GEN:'Gn', EXO:'Êx', LEV:'Lv', NUM:'Nm', DEU:'Dt', JOS:'Js', JDG:'Jz', RUT:'Rt',
  '1SA':'1Sm', '2SA':'2Sm', '1KI':'1Rs', '2KI':'2Rs', '1CH':'1Cr', '2CH':'2Cr',
  EZR:'Ed', NEH:'Ne', EST:'Et', JOB:'Jó', PSA:'Sl', PRO:'Pv', ECC:'Ec', SNG:'Ct',
  ISA:'Is', JER:'Jr', LAM:'Lm', EZK:'Ez', DAN:'Dn', HOS:'Os', JOL:'Jl', AMO:'Am',
  OBA:'Ob', JON:'Jn', MIC:'Mq', NAM:'Na', HAB:'Hc', ZEP:'Sf', HAG:'Ag', ZEC:'Zc',
  MAL:'Ml', MAT:'Mt', MRK:'Mc', LUK:'Lc', JHN:'Jo', ACT:'At', ROM:'Rm', '1CO':'1Co',
  '2CO':'2Co', GAL:'Gl', EPH:'Ef', PHP:'Fp', COL:'Cl', '1TH':'1Ts', '2TH':'2Ts',
  '1TI':'1Tm', '2TI':'2Tm', TIT:'Tt', PHM:'Fm', HEB:'Hb', JAS:'Tg', '1PE':'1Pe',
  '2PE':'2Pe', '1JN':'1Jo', '2JN':'2Jo', '3JN':'3Jo', JUD:'Jd', REV:'Ap'
};

function unzip(buffer) {
  let end = -1;
  const min = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('O arquivo de origem não contém um diretório ZIP válido.');
  const count = buffer.readUInt16LE(end + 10);
  let cursor = buffer.readUInt32LE(end + 16);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Diretório ZIP inválido.');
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
    else throw new Error('Método de compactação ZIP não suportado: ' + method);
    entries.set(name, content.toString('utf8').replace(/^\uFEFF/, ''));
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function parseUsfm(text) {
  const parts = text.split(/\\([A-Za-z0-9]+\*?)/);
  const chapters = new Map();
  const headingMarkers = new Set(['s1','s2','s3','d','sp','qa','lh','lf','mt1','mt2','mt3','ms1','mr','r']);
  let chapter = null;
  let verse = null;
  let verseText = [];
  let inNote = false;
  let inHeading = false;
  let pending = null;

  function flushVerse() {
    if (chapter !== null && verse !== null) {
      const value = verseText.join('').replace(/\s+/g, ' ').trim();
      if (!value) { chapters.get(chapter)[verse] = ''; verse = null; verseText = []; return; }
      chapters.get(chapter)[verse] = value;
    }
    verse = null;
    verseText = [];
  }

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (i % 2 === 0) {
      if (!part) continue;
      if (pending === 'chapter') {
        const match = part.match(/^\s*(\d+)\s*/);
        if (!match) throw new Error('Número de capítulo inválido.');
        chapter = Number(match[1]);
        chapters.set(chapter, {});
        pending = null;
        continue;
      }
      if (pending === 'verse') {
        const match = part.match(/^\s*(\d+)([a-z]?)\s*/);
        if (!match) throw new Error('Número de versículo inválido.');
        verse = Number(match[1]);
        const remainder = part.slice(match[0].length);
        if (remainder && !inNote && !inHeading) verseText.push(remainder);
        pending = null;
        continue;
      }
      if (inNote || inHeading) continue;
      if (verse !== null) verseText.push(part);
      continue;
    }

    const marker = part;
    if (marker === 'f' || marker === 'x') { inNote = true; continue; }
    if (marker === 'f*' || marker === 'x*') { inNote = false; continue; }
    if (marker === 'c') { flushVerse(); pending = 'chapter'; inHeading = false; continue; }
    if (marker === 'v') { flushVerse(); pending = 'verse'; inHeading = false; continue; }
    if (headingMarkers.has(marker)) {
      if (verse !== null) flushVerse();
      inHeading = true;
    }
  }

  flushVerse();
  return [...chapters.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([number, verses]) => {
      const keys = Object.keys(verses).map(Number).sort((a, b) => a - b);
      if (keys.length === 0 || keys.some((value, index) => value !== index + 1)) {
        throw new Error('Numeração de versículos inesperada no capítulo ' + number + '.');
      }
      return keys.map(key => verses[key]);
    });
}

const response = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(60000) });
if (!response.ok) throw new Error('Não foi possível baixar a fonte oficial bpm: HTTP ' + response.status);
const archive = Buffer.from(await response.arrayBuffer());
const archiveSha = createHash('sha256').update(archive).digest('hex');

const files = unzip(archive);
// A licença e os créditos são declarados na página oficial da tradução.


const selectedBooks = CANONICAL_BOOKS.filter(([, , , testament]) => true);
const books = selectedBooks.map(([code, slug, nameEn, testament]) => {
  const filename = files.has(code + '.usfm') ? code + '.usfm' : [...files.keys()].find(name => name.endsWith('porbrbsl.usfm') && name.includes('-' + code)) || [...files.keys()].find(name => name.endsWith('/' + code + '.usfm'));
  if (!filename) throw new Error('Livro ausente na fonte bpm: ' + code);
  const usfm = files.get(filename);
  const id = usfm.match(/\\id\s+([A-Z0-9]{3})/);
  const name = usfm.match(/\\h\s+([^\r\n]+)/) || usfm.match(/\\mt1\s+([^\r\n]+)/);
  const short = PORTUGUESE_SHORT[code];
  if (!id || id[1] !== code || !name || !short) throw new Error('Cabeçalho USFM inválido para ' + code);
  return {
    code,
    slug,
    name: name[1].trim(),
    nameEn,
    short,
    testament,
    chapters: parseUsfm(usfm)
  };
});

const chapterCount = books.reduce((sum, book) => sum + book.chapters.length, 0);
const verseCount = books.reduce((sum, book) => sum + book.chapters.reduce((n, chapter) => n + chapter.length, 0), 0);
if (books.length !== 66 || chapterCount !== 1189 || verseCount < 30000) {
  throw new Error('Validação incompleta da NTB-BR: ' + books.length + ' livros, ' + chapterCount + ' capítulos e ' + verseCount + ' versículos.');
}

const data = {
  version: 'bpm',
  title: 'Bíblia Portuguesa Mundial',
  copyright: COPYRIGHT,
  license: LICENSE,
  licenseUrl: LICENSE_URL,
  sourceUrl: SOURCE_PAGE,
  sourceArchiveSha256: archiveSha,
  books
};

const outputDirectory = path.resolve(process.cwd(), 'public', 'data');
await mkdir(outputDirectory, { recursive: true });
await writeFile(path.join(outputDirectory, 'bpm.json'), JSON.stringify(data), 'utf8');
console.log('BPM preparada: ' + books.length + ' livros, ' + chapterCount + ' capítulos e ' + verseCount + ' versículos.');
