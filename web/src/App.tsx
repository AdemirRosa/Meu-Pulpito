import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode, TouchEvent as ReactTouchEvent } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import QRCode from 'qrcode';
import { User as SupabaseUser } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import {
  ArrowLeft, BookMarked, BookOpen, CalendarDays, CheckCircle2, ChevronLeft,
  ChevronRight, Clock3, Download, FileText, Home, Library, Lightbulb,
  MonitorPlay, NotebookPen, Pause, Play, Plus, Presentation, RotateCcw,
  Search, Settings, Trash2, Upload, X, Star, Copy, GraduationCap, Sparkles, Cloud, LogOut, Mail, LockKeyhole, RefreshCw, Printer, MessageCircle, Sun, Moon, Wifi, Eye, EyeOff
} from 'lucide-react';

const ADMIN_EMAIL = 'ade1000r2010@gmail.com';
// Configured per Vercel environment: production and test projects have different Auth UUIDs.
const ADMIN_USER_ID = import.meta.env.VITE_ADMIN_USER_ID || '';
const OFFLINE_ACCESS_GRACE_MS = 24 * 60 * 60 * 1000;

function hasValidOfflineApproval(userId: string): boolean {
  const key = 'meu-pulpito-offline-approved-at-v2-' + userId;
  const validatedAt = Number(localStorage.getItem(key));
  const age = Date.now() - validatedAt;
  return Number.isFinite(validatedAt) && age >= 0 && age <= OFFLINE_ACCESS_GRACE_MS;
}

type AccessRequest = { id: number; full_name: string; email: string; phone: string; device: string; message: string; status: 'pending' | 'approved' | 'rejected' | 'suspended' | 'deleted'; created_at: string; reviewed_at?: string | null; trial_ends_at?: string | null; trial_days_granted?: number | null };
type CommercialPayment = { payment_id: number; access_request_id: number; customer_name: string; customer_email: string; plan_type: 'monthly' | 'annual' | 'lifetime'; amount: number; payment_method: string; status: 'pending' | 'confirmed' | 'cancelled'; notes: string | null; created_at: string; confirmed_at: string | null };
type CommercialSummary = { confirmed_revenue: number; confirmed_count: number; pending_count: number; cancelled_count: number; monthly_confirmed_count: number; annual_confirmed_count: number; lifetime_confirmed_count: number };
type CommercialReportRow = CommercialPayment & { report_date: string };

type Page = 'home' | 'dashboard' | 'messages' | 'editor' | 'bible' | 'favorites' | 'artstudio' | 'studies' | 'agenda' | 'notes' | 'history' | 'settings' | 'preach' | 'slides' | 'exports';
type Topic = { id: string; title: string; verse: string; explanation: string; application: string; illustration: string };
type Message = {
  id: string; title: string; reference: string; date: string; category: string; folder?: string;
  introduction: string; topics: Topic[]; conclusion: string; notes: string; updatedAt: string;
};
type ProjectorPresentation = {
  mode: 'preach' | 'slides';
  messageTitle: string;
  reference: string;
  referenceVersion: string;
  referenceVisible: boolean;
  referenceText: string;
  referenceVerseIndex: number;
  referenceVerseTotal: number;
  referenceLoading: boolean;
  referenceError: string;
  title: string;
  text: string;
  index: number;
  total: number;
  fontSize: number;
};
type AgendaEvent = { id: string; title: string; date: string; time: string; place: string; messageId: string };
type PreachingRecord = { id: string; messageId: string; title: string; reference: string; date: string; place: string; notes: string };
type Note = { id: string; title: string; content: string; updatedAt: string };
type SavedVerse = { id: string; reference: string; text: string; note: string; version?: string; category?: string };
type BibleBook = { name: Record<string, string>; slug: Record<string, string>; abbrev: Record<string, string>; chapters: number; testament: 'old' | 'new' };
type BiblePassageData = { version: string; book: string; bookName: string; chapter: number; verse: number; verseEnd: number; text: string; verses?: string[] };
type BiblePassageMeta = { reference?: string; copyright?: string; shortName?: string; versionNotice?: { requested: string; served: string; message: string } };
type BibleFavorite = { id: string; reference: string; text: string; version: string; versionName: string; copyright: string; folder?: string };
type BibleTextSearchResult = { book: { name: string; abbrev: { pt: string; en: string }; testament: string }; chapter: number; number: number; text: string };
type LocalBibleBook = { code: string; slug: string; name: string; nameEn: string; short: string; testament: 'old' | 'new'; chapters: string[][] };
type LocalBibleData = { version: string; title: string; copyright: string; license: string; licenseUrl: string; sourceUrl: string; sourceArchiveSha256?: string; sourceCommit?: string; sourceSha256?: string; note?: string; books: LocalBibleBook[] };
function validateOfflineBiblePayload(payload: unknown, expected: { id: string; books: number; chapters: number }): asserts payload is LocalBibleData {
  const data = payload as LocalBibleData | null;
  if (!data || data.version !== expected.id || !Array.isArray(data.books) || data.books.length !== expected.books) {
    throw new Error('O arquivo não passou pela validação da tradução e da quantidade de livros.');
  }
  let chapters = 0;
  for (const book of data.books) {
    if (!Array.isArray(book.chapters) || book.chapters.length === 0 ||
        book.chapters.some(chapter => !Array.isArray(chapter) || chapter.length === 0 ||
          chapter.some(verse => typeof verse !== 'string'))) {
      throw new Error('O arquivo contém livro, capítulo ou versículo vazio/inválido.');
    }
    chapters += book.chapters.length;
  }
  if (chapters !== expected.chapters ||
      data.books.filter(book => book.testament === 'old').length !== 39 ||
      data.books.filter(book => book.testament === 'new').length !== 27) {
    throw new Error('O arquivo não passou pela validação dos dois testamentos e dos 1.189 capítulos.');
  }
}
function buildLocalBibleBookCatalog(data: LocalBibleData): BibleBook[] {
  return data.books.map(book => ({
    name: { 'pt-br': book.name, en: book.nameEn },
    slug: { en: book.slug, 'pt-br': book.slug },
    abbrev: { pt: book.short, en: book.code },
    chapters: book.chapters.length,
    testament: book.testament
  }));
}
type BackupVersion = { id: number; created_at: string; snapshot_reason: string; payload: Record<string, unknown> };

function getBackupVersionTitles(payload: Record<string, unknown>): string[] {
  const messageTitles = Array.isArray(payload.messages)
    ? payload.messages.map(item => (item as { title?: unknown })?.title).filter((title): title is string => typeof title === 'string' && title.trim().length > 0)
    : [];
  const studyTitles = Array.isArray(payload.studies)
    ? payload.studies.map(item => {
        const study = item as { title?: unknown; theme?: unknown };
        return typeof study.title === 'string' && study.title.trim()
          ? study.title
          : typeof study.theme === 'string' ? study.theme : '';
      }).filter((title): title is string => title.trim().length > 0)
    : [];
  return Array.from(new Set([...messageTitles, ...studyTitles].map(title => title.trim())));
}
type StudyRecord = {
  id: string; title: string; theme: string; reference: string; method: string; audience: string;
  objective: string; context: string; observations: string; interpretation: string;
  application: string; conclusion: string; aiResponse: string; updatedAt: string;
};

const KEYS = { messages: 'meu-pulpito-messages-v1', events: 'meu-pulpito-events-v1', notes: 'meu-pulpito-notes-v1', verses: 'meu-pulpito-verses-v1', favorites: 'meu-pulpito-bible-favorites-v1', studies: 'meu-pulpito-studies-v1' };
const BIBLE_API = 'https://api.midvash.com/v1';
async function getBibleSha256(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Este navegador não oferece verificação criptográfica segura.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function formatBibleStorageSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return value.toFixed(value >= 10 ? 1 : 2).replace('.', ',') + ' ' + units[unit];
}

const OFFLINE_BIBLE_CACHE = 'meu-pulpito-biblias-offline-v1';
const OFFLINE_BIBLE_FILES = [
  { id: 'onbv', label: 'ONBV', title: 'Open Nova Bíblia Viva', file: 'onbv.json', books: 66, chapters: 1189 },
  { id: 'jfaal', label: 'JFAAL', title: 'João Ferreira de Almeida Atualizada Livre', file: 'jfaal.json', books: 66, chapters: 1189 },
  { id: 'ntbbr', label: 'NTB-BR', title: 'Nova Tradução BibliaTodo', file: 'ntbbr.json', books: 66, chapters: 1189 },
  { id: 'bpm', label: 'BPM', title: 'Bíblia Portuguesa Mundial', file: 'bpm.json', books: 66, chapters: 1189 },
  { id: 'tb1917', label: 'TB 1917', title: 'Tradução Brasileira (1917)', file: 'tb1917.json', books: 66, chapters: 1189 }
] as const;

async function fetchBibleAsset(path: string, init?: RequestInit): Promise<Response> {
  const url = new URL(path, window.location.origin).toString();
  try {
    const response = await fetch(url, init);
    if (response.ok && 'caches' in window) {
      const cache = await caches.open(OFFLINE_BIBLE_CACHE);
      await cache.put(url, response.clone());
    }
    return response;
  } catch (error) {
    if ('caches' in window) {
      const cache = await caches.open(OFFLINE_BIBLE_CACHE);
      const cached = await cache.match(url);
      if (cached) return cached;
    }
    throw error;
  }
}
const OPEN_BIBLE_VERSIONS: Array<{ id: string; label: string; short: string; testament: string; books: number; chapters: number; license: string; source: string; description: string }> = [
  { id: 'alm1911', label: 'Almeida 1911', short: 'ALM1911', testament: 'both', books: 66, chapters: 1189, license: 'Domínio público', source: 'https://api.midvash.com/v1/versions/alm1911', description: 'Edição histórica de João Ferreira de Almeida, com grafia da época.' },
  { id: 'almeida-livre', label: 'Bíblia Livre (Almeida 1819)', short: 'BL', testament: 'both', books: 66, chapters: 1189, license: 'CC BY 4.0 Brasil', source: 'https://api.midvash.com/v1/versions/almeida-livre', description: 'Atualizada a partir da tradução de 1819; exige atribuição.' },
  { id: 'bpm', label: 'Bíblia Portuguesa Mundial', short: 'BPM', testament: 'both', books: 66, chapters: 1189, license: 'Domínio público', source: 'https://ebible.org/Scriptures/details.php?id=porbrbsl', description: 'Tradução em português brasileiro ainda em revisão; texto de domínio público.' },
  { id: 'jfaal', label: 'João Ferreira de Almeida Atualizada Livre', short: 'JFAAL', testament: 'both', books: 66, chapters: 1189, license: 'CC BY 3.0 Brasil', source: 'https://github.com/BibliaJFAAL/JFAAL', description: 'Texto atualizado a partir da Almeida 1911; a documentação informa uso de IA na atualização.' },
  { id: 'nva', label: 'Bíblia Nova Versão de Acesso Livre', short: 'NVA', testament: 'both', books: 66, chapters: 1189, license: 'CC BY-SA 4.0', source: 'https://api.midvash.com/v1/versions/nva', description: 'Tradução baseada na Unlocked Literal Bible.' },
  { id: 'onbv', label: 'Biblica® Open Nova Bíblia Viva 2007', short: 'ONBV', testament: 'both', books: 66, chapters: 1189, license: 'CC BY-SA 4.0', source: 'https://open.bible/bibles/biblica-open-nova-b%C3%ADblia-viva-2007', description: 'Edição aberta da Biblica, distinta da edição comercial NBV.' },
  { id: 'ntbbr', label: 'Nova Tradução BibliaTodo', short: 'NTB-BR', testament: 'both', books: 66, chapters: 1189, license: 'Licença gratuita de uso e distribuição', source: 'https://www.bibliatodo.org/pt/ntb-br/', description: 'Bíblia completa em português brasileiro; preservar a redação e incluir a atribuição oficial da BibliaTodo Bible Society.' },
  { id: 'tb1917', label: 'Tradução Brasileira (1917)', short: 'TB 1917', testament: 'both', books: 66, chapters: 1189, license: 'Domínio público', source: 'https://arc.dbs.org/data/scripture/PORTB1/index.html', description: 'Edição histórica de 1917; registro da Digital Bible Society informa cânon protestante completo e domínio público.' }
];
const DAILY_VERSES = [
  { reference: 'Salmos 119:105', text: 'Lâmpada para os meus pés é tua palavra, e luz para o meu caminho.' },
  { reference: 'Salmos 23:1', text: 'O SENHOR é o meu pastor; nada me faltará.' },
  { reference: 'Provérbios 3:5', text: 'Confia no SENHOR de todo o teu coração, e não te estribes no teu próprio entendimento.' },
  { reference: 'Mateus 11:28', text: 'Vinde a mim, todos os que estais cansados e oprimidos, e eu vos aliviarei.' },
  { reference: 'Salmos 46:1', text: 'Deus é o nosso refúgio e fortaleza, socorro bem presente na angústia.' },
  { reference: 'Isaías 41:10', text: 'Não temas, porque eu sou contigo; não te assombres, porque eu sou teu Deus; eu te fortaleço, e te ajudo, e te sustento com a destra da minha justiça.' },
  { reference: '2 Timóteo 1:7', text: 'Porque Deus não nos deu o espírito de temor, mas de fortaleza, e de amor, e de moderação.' }
] as const;

function getLocalDateKey(date = new Date()) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

function getDailyVerseForDate(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const dayOfYear = Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 0)) / 86400000);
  return DAILY_VERSES[(dayOfYear - 1) % DAILY_VERSES.length];
}

const PENDING_BIBLE_VERSIONS: Array<{ id: string; label: string; short: string; books: number; coverage: string; license: string; source: string; status: string; description: string }> = [];
const BIBLE_VERSION_KEY = 'meu-pulpito-bible-version-v1';
const BIBLE_VERSIONS = [
  {
    id: 'ARC', name: 'Almeida Revista e Corrigida', owner: 'Sociedade Bíblica do Brasil',
    status: 'Licença de uso integral necessária',
    access: 'A API.Bible cataloga edições ARC da SBB sob licença Standard. A integração depende de um plano e de acesso autorizados, além da confirmação da edição exata (por exemplo, ARC 1995/2009 ou ARC 1969).',
    permissionUrl: 'https://www.api.bible/bibles', permissionLabel: 'Consultar licenças na API.Bible',
    contactUrl: 'https://www.sbb.org.br/fale-conosco', contactLabel: 'Falar com a SBB'
  },
  {
    id: 'KJA', name: 'King James Atualizada', owner: 'Sociedade Bíblica Ibero-Americana / Abba Press',
    status: 'Direitos reservados — autorização para uso integral necessária',
    access: 'A KJA é uma edição protegida. A Sociedade Bíblica Ibero-Americana e a Abba Press informam que a versão foi cedida para aplicativos específicos; essa autorização não se estende automaticamente ao Meu Púlpito. A integração e o uso offline dependem de autorização expressa.',
    permissionUrl: 'https://www.abbapress.com.br/', permissionLabel: 'Consultar a Abba Press',
    contactUrl: 'https://bibliajfa.com.br/kja', contactLabel: 'Consultar informações da KJA'
  },
  {
    id: 'KJF', name: 'King James Fiel 1611 (português)', owner: 'BV Books / BV Films',
    status: 'Direitos reservados — autorização para uso integral necessária',
    access: 'A edição King James Fiel em português é protegida. O site da versão informa que os direitos da edição em português estão reservados à BV Books. A inclusão no leitor e o armazenamento offline dependem de autorização escrita do titular.',
    permissionUrl: 'https://www.bkjfiel.com.br/faq-perguntas-frequentes/', permissionLabel: 'Consultar direitos da KJF',
    contactUrl: 'https://www.bvbooks.com.br/', contactLabel: 'Consultar BV Books'
  },
  {
    id: 'NTLH', name: 'Nova Tradução na Linguagem de Hoje', owner: 'Sociedade Bíblica do Brasil',
    status: 'Direitos reservados — autorização para uso integral necessária',
    access: 'A NTLH é uma tradução protegida por direitos autorais da Sociedade Bíblica do Brasil (© 2000). Ela fica catalogada no Meu Púlpito, mas não será copiada, armazenada para leitura offline nem ativada no leitor até obtermos autorização expressa que cubra o aplicativo, o armazenamento local e o uso offline.',
    permissionUrl: 'https://www.sbb.org.br/fale-conosco', permissionLabel: 'Solicitar autorização à SBB',
    contactUrl: 'https://www.bible.com/pt/versions/211', contactLabel: 'Consultar NTLH no Bible.com'
  },
  {
    id: 'ARA', name: 'Almeida Revista e Atualizada', owner: 'Sociedade Bíblica do Brasil',
    status: 'Licença de uso integral necessária',
    access: 'A API.Bible cataloga a ARA da SBB sob licença Standard. A integração depende de um plano e de acesso autorizados; o texto completo não será copiado de repositórios de terceiros.',
    permissionUrl: 'https://www.api.bible/bibles', permissionLabel: 'Consultar licenças na API.Bible',
    contactUrl: 'https://www.sbb.org.br/fale-conosco', contactLabel: 'Falar com a SBB'
  },
  {
    id: 'NVI', name: 'Nova Versão Internacional', owner: 'Biblica, Inc.',
    status: 'Autorização específica da Biblica',
    access: 'A NVI é protegida. A Biblica informa que licenças para a Bíblia completa ou Novo Testamento só são concedidas a entidades legais registradas, não a indivíduos. A política também exige licença expressa para qualquer uso de conteúdo Biblica conectado a IA. Como o Meu Púlpito tem assistente de IA, a autorização precisa tratar desse recurso; a versão integral não será ativada sem confirmação escrita.',
    permissionUrl: 'https://www.biblica.com/permission-request-form/', permissionLabel: 'Solicitar autorização à Biblica',
    contactUrl: 'https://www.biblica.com/permissions/', contactLabel: 'Ver regras de licenciamento'
  },
  {
    id: 'NBV', name: 'Nova Bíblia Viva comercial (NBV)', owner: 'Biblica, Inc.',
    status: 'Licença comercial não confirmada',
    access: 'A edição aberta ONBV 2007 já está integrada separadamente no leitor. Ela não confirma nem substitui autorização para a edição comercial identificada como NBV.',
    permissionUrl: 'https://open.bible/bibles/biblica-open-nova-b%C3%ADblia-viva-2007', permissionLabel: 'Ver licença oficial no Open.Bible',
    contactUrl: 'https://ebible.org/find/details.php?id=poronbv', contactLabel: 'Consultar texto, downloads e termos completos'
  },
  {
    id: 'ACF', name: 'Almeida Corrigida Fiel', owner: 'Sociedade Bíblica Trinitariana do Brasil',
    status: 'Autorização para texto integral necessária',
    access: 'A SBTB permite citações de até 1.100 versículos, desde que não formem um livro completo nem 50% ou mais da obra em que aparecem. Um leitor com a Bíblia completa exige autorização escrita específica.',
    permissionUrl: 'https://biblias.com.br/direitos-autorais', permissionLabel: 'Consultar direitos da ACF',
    contactUrl: 'mailto:direitos.autorais@biblias.com.br', contactLabel: 'Enviar pedido à SBTB'
  },
  {
    id: 'NVT', name: 'Nova Versão Transformadora', owner: 'Editora Mundo Cristão / Tyndale',
    status: 'Licença de uso integral necessária',
    access: 'A NVT é protegida. A editora permite citações de até 500 versículos sem autorização escrita, sob condições que excluem um livro completo ou 25% ou mais da obra. A API.Bible também cataloga a NVT sob licença Standard, sujeita ao plano e aos termos aplicáveis.',
    permissionUrl: 'https://www.api.bible/bibles', permissionLabel: 'Consultar licenças na API.Bible',
    contactUrl: 'https://www.mundocristao.com.br/contato/', contactLabel: 'Falar com a Mundo Cristão'
  }
] as const;
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => new Date().toISOString().slice(0, 10);
const DRAFT_RECOVERY_KEY = 'meu-pulpito-editor-draft-recovery-v1';
const CLOUD_PENDING_SYNC_KEY = 'meu-pulpito-cloud-pending-sync-v1';
function loadData<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; }
  catch { return fallback; }
}
function blankTopic(): Topic {
  return { id: makeId(), title: '', verse: '', explanation: '', application: '', illustration: '' };
}
function blankMessage(): Message {
  return { id: makeId(), title: '', reference: '', date: today(), category: 'Sermão', introduction: '', topics: [blankTopic()], conclusion: '', notes: '', updatedAt: new Date().toISOString() };
}
function formatDate(value: string) {
  if (!value) return 'Sem data';
  return new Date(value + 'T12:00:00').toLocaleDateString('pt-BR');
}
function Button({ children, onClick, variant = 'primary', className = '', type = 'button', disabled = false }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; className?: string; type?: 'button' | 'submit'; disabled?: boolean;
}) {
  return <button type={type} disabled={disabled} className={'button button-' + variant + ' ' + className} onClick={onClick}>{children}</button>;
}

const navItems: { id: Page; label: string; icon: ReactNode }[] = [
  { id: 'home', label: 'Início', icon: <Home size={19} /> },
  { id: 'settings', label: 'Configurações', icon: <Settings size={19} /> },
  { id: 'exports', label: 'Exportações', icon: <Download size={19} /> },
  { id: 'dashboard', label: 'Painel do Pregador', icon: <Library size={19} /> },
  { id: 'messages', label: 'Minhas mensagens', icon: <FileText size={19} /> },
  { id: 'bible', label: 'Bíblia e referências', icon: <BookOpen size={19} /> },
  { id: 'notes', label: 'Anotações', icon: <NotebookPen size={19} /> },
  { id: 'favorites', label: 'Versículos favoritos', icon: <Star size={19} /> },
  { id: 'artstudio', label: 'Artes para pregação', icon: <Sparkles size={19} /> },
  { id: 'studies', label: 'Estudos bíblicos', icon: <GraduationCap size={19} /> },
  { id: 'agenda', label: 'Agenda', icon: <CalendarDays size={19} /> },
  { id: 'history', label: 'Histórico de pregações', icon: <BookMarked size={19} /> },

];

export default function App() {
  const [page, setPage] = useState<Page>(() => {
    const resumablePages: Page[] = ['home', 'dashboard', 'messages', 'bible', 'favorites', 'artstudio', 'studies', 'agenda', 'notes', 'history', 'settings', 'exports'];
    try {
      const savedPage = sessionStorage.getItem('meu-pulpito-last-page-v1') as Page | null;
      return savedPage && resumablePages.includes(savedPage) ? savedPage : 'home';
    } catch {
      return 'home';
    }
  });
  const [appTheme, setAppTheme] = useState<'dark' | 'light'>(() => localStorage.getItem('meu-pulpito-theme-v1') === 'light' ? 'light' : 'dark');
  const [preachAccent, setPreachAccent] = useState<'red' | 'gold'>(() => localStorage.getItem('meu-pulpito-preach-accent-v1') === 'gold' ? 'gold' : 'red');
  const [preachVibration, setPreachVibration] = useState(() => localStorage.getItem('meu-pulpito-preach-vibration-v1') !== 'false');
  const [preachVisualAlerts, setPreachVisualAlerts] = useState(() => localStorage.getItem('meu-pulpito-preach-visual-alerts-v1') !== 'false');
  const [preachPulseOnly, setPreachPulseOnly] = useState(() => localStorage.getItem('meu-pulpito-preach-pulse-only-v1') === 'true');
  const [clockNow, setClockNow] = useState(() => new Date());
  const [firedTimerAlerts, setFiredTimerAlerts] = useState<number[]>([]);
  const [authUser, setAuthUser] = useState<SupabaseUser | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [profileNameNotice, setProfileNameNotice] = useState('');
  const [profileNameError, setProfileNameError] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authError, setAuthError] = useState('');
  const [accessName, setAccessName] = useState('');
  const [accessEmail, setAccessEmail] = useState('');
  const [accessPhone, setAccessPhone] = useState('');
  const [accessDevice, setAccessDevice] = useState('');
  const [accessMessage, setAccessMessage] = useState("Olá! Tenho interesse em adquirir o Meu Púlpito. Gostaria de receber informações sobre valores, acesso e funcionamento.");
  const [accessSending, setAccessSending] = useState(false);
  const [accessNotice, setAccessNotice] = useState('');
  const [accessError, setAccessError] = useState('');
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [accessLoading, setAccessLoading] = useState(false);
  const [trialHistory, setTrialHistory] = useState<Array<{ log_id: number; customer_name: string; customer_email: string; days_added: number; previous_trial_ends_at: string | null; new_trial_ends_at: string; changed_at: string; administrator_email: string }>>([]);
  const [trialHistoryLoading, setTrialHistoryLoading] = useState(false);
  const [commercialSettingsLoading, setCommercialSettingsLoading] = useState(false);
  const [commercialPayments, setCommercialPayments] = useState<CommercialPayment[]>([]);
  const [commercialSummary, setCommercialSummary] = useState<CommercialSummary | null>(null);
  const [commercialReportRows, setCommercialReportRows] = useState<CommercialReportRow[]>([]);
  const [commercialAnnualRows, setCommercialAnnualRows] = useState<CommercialReportRow[]>([]);
  const [commercialReportLoading, setCommercialReportLoading] = useState(false);
  const [commercialReportError, setCommercialReportError] = useState('');
  const [commercialReportNotice, setCommercialReportNotice] = useState('');
  const [commercialReportYear, setCommercialReportYear] = useState(String(new Date().getFullYear()));
  const [commercialReportMonth, setCommercialReportMonth] = useState('all');
  const [commercialPaymentsLoading, setCommercialPaymentsLoading] = useState(false);
  const [commercialPaymentsSaving, setCommercialPaymentsSaving] = useState(false);
  const [commercialPaymentsError, setCommercialPaymentsError] = useState('');
  const [commercialPaymentsNotice, setCommercialPaymentsNotice] = useState('');
  const [paymentRequestId, setPaymentRequestId] = useState('');
  const [paymentPlan, setPaymentPlan] = useState<'monthly' | 'annual' | 'lifetime'>('monthly');
  const [paymentAmount, setPaymentAmount] = useState('29.90');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [commercialSettingsSaving, setCommercialSettingsSaving] = useState(false);
  const [commercialSettingsNotice, setCommercialSettingsNotice] = useState('');
  const [commercialSettingsError, setCommercialSettingsError] = useState('');
  const [monthlyPrice, setMonthlyPrice] = useState('');
  const [annualPrice, setAnnualPrice] = useState('');
  const [lifetimePrice, setLifetimePrice] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [pixKeyType, setPixKeyType] = useState('');
  const [pixReceiverName, setPixReceiverName] = useState('');
  const [accessApprovalStatus, setAccessApprovalStatus] = useState<'checking' | 'approved' | 'pending' | 'rejected' | 'suspended' | 'deleted' | 'missing' | 'error'>('checking');
  const [syncReady, setSyncReady] = useState(false);
  const [networkOnline, setNetworkOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
  const [cloudRetryTick, setCloudRetryTick] = useState(0);
  const [cloudStatus, setCloudStatus] = useState('Entre na sua conta para ativar a sincronização.');
  const [cloudError, setCloudError] = useState('');
  const [remoteCloudPayload, setRemoteCloudPayload] = useState<Record<string, unknown> | null>(null);
  const [backupHistory, setBackupHistory] = useState<BackupVersion[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [restoringBackupId, setRestoringBackupId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>(() => loadData(KEYS.messages, []));
  const [messageFolders, setMessageFolders] = useState<string[]>(() => loadData('meu-pulpito-message-folders-v1', ['Geral', 'Pregações', 'Estudos', 'Cultos especiais']));
  const [activeMessageFolder, setActiveMessageFolder] = useState('Todas');
  const [newMessageFolder, setNewMessageFolder] = useState('');
  const [events, setEvents] = useState<AgendaEvent[]>(() => loadData(KEYS.events, []));
  const [preachingHistory, setPreachingHistory] = useState<PreachingRecord[]>(() => loadData('meu-pulpito-preaching-history-v1', []));
  const [historyDate, setHistoryDate] = useState(today());
  const [historyPlace, setHistoryPlace] = useState('');
  const [historyNotes, setHistoryNotes] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [dashboardYear, setDashboardYear] = useState(String(new Date().getFullYear()));
  const [notes, setNotes] = useState<Note[]>(() => loadData(KEYS.notes, []));
  const [verses, setVerses] = useState<SavedVerse[]>(() => loadData(KEYS.verses, []));
  const [notebookCategoryFilter, setNotebookCategoryFilter] = useState('Todas');
  const [selectedBibleVersion, setSelectedBibleVersion] = useState<string>(() => localStorage.getItem(BIBLE_VERSION_KEY) || 'ARC');
  const [readerVersion, setReaderVersion] = useState<string>(() => {
    const saved = loadData('meu-pulpito-reader-version-v1', 'almeida-livre');
    return OPEN_BIBLE_VERSIONS.some(version => version.id === saved) ? saved : 'almeida-livre';
  });
  const [readerNightMode, setReaderNightMode] = useState(() => loadData('meu-pulpito-reader-night-v1', false));
  const [readerFontSize, setReaderFontSize] = useState(() => loadData('meu-pulpito-reader-font-v1', 18));
  const readerTouchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastReaderTapRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const [offlineBibleCached, setOfflineBibleCached] = useState<string[]>([]);
  const [offlineBibleProgress, setOfflineBibleProgress] = useState<string | null>(null);
  const [offlineBibleProgressInfo, setOfflineBibleProgressInfo] = useState<{ id: string; loaded: number; total: number } | null>(null);
  const [offlineBibleSizes, setOfflineBibleSizes] = useState<Record<string, number>>({});
  const [offlineBibleStorage, setOfflineBibleStorage] = useState<{ usage?: number; quota?: number } | null>(null);
  const [offlineBibleUpdates, setOfflineBibleUpdates] = useState<Record<string, boolean>>({});
  const [offlineBibleRemoteFiles, setOfflineBibleRemoteFiles] = useState<Record<string, { sha256: string; size: number; books: number; chapters: number }>>({});
  const [offlineBibleChecking, setOfflineBibleChecking] = useState(false);
  const [offlineBibleCheckedAt, setOfflineBibleCheckedAt] = useState<string | null>(null);
  const [offlineBibleRemoveConfirm, setOfflineBibleRemoveConfirm] = useState<string | null>(null);
  const [offlineBibleOnline, setOfflineBibleOnline] = useState(() => navigator.onLine);
  const [offlineBibleMessage, setOfflineBibleMessage] = useState('');
  const [onbvData, setOnbvData] = useState<LocalBibleData | null>(null);
  const [onbvLoading, setOnbvLoading] = useState(false);
  const [onbvError, setOnbvError] = useState('');
  const [jfaalData, setJfaalData] = useState<LocalBibleData | null>(null);
  const [jfaalLoading, setJfaalLoading] = useState(false);
  const [jfaalError, setJfaalError] = useState('');
  const [ntbbrData, setNtbbrData] = useState<LocalBibleData | null>(null);
  const [ntbbrLoading, setNtbbrLoading] = useState(false);
  const [ntbbrError, setNtbbrError] = useState('');
  const [bpmData, setBpmData] = useState<LocalBibleData | null>(null);
  const [bpmLoading, setBpmLoading] = useState(false);
  const [bpmError, setBpmError] = useState('');
  const [tbData, setTbData] = useState<LocalBibleData | null>(null);
  const [tbLoading, setTbLoading] = useState(false);
  const [tbError, setTbError] = useState('');
  const [bibleBooks, setBibleBooks] = useState<BibleBook[]>([]);
  const [booksLoaded, setBooksLoaded] = useState(false);
  const [booksLoading, setBooksLoading] = useState(false);
  const [booksError, setBooksError] = useState('');
  const [selectedBookSlug, setSelectedBookSlug] = useState(() => loadData('meu-pulpito-reader-position-v1', { book: 'genesis', chapter: 1 }).book || 'genesis');
  const [selectedChapter, setSelectedChapter] = useState(() => Math.max(1, Number(loadData('meu-pulpito-reader-position-v1', { book: 'genesis', chapter: 1 }).chapter) || 1));
  const [chapterData, setChapterData] = useState<BiblePassageData | null>(null);
  const [chapterMeta, setChapterMeta] = useState<BiblePassageMeta | null>(null);
  const [chapterLoading, setChapterLoading] = useState(false);
  const [chapterError, setChapterError] = useState('');
  const [chapterRefresh, setChapterRefresh] = useState(0);
  const [chapterSearch, setChapterSearch] = useState('');
  const [referenceInput, setReferenceInput] = useState('');
  const [referenceError, setReferenceError] = useState('');
  const [focusVerseStart, setFocusVerseStart] = useState<number | null>(null);
  const [focusVerseEnd, setFocusVerseEnd] = useState<number | null>(null);
  const [currentReadingVerse, setCurrentReadingVerse] = useState(1);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareVersion, setCompareVersion] = useState('onbv');
  const [compareData, setCompareData] = useState<BiblePassageData | null>(null);
  const [compareMeta, setCompareMeta] = useState<BiblePassageMeta | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState('');
  const [favoriteVerses, setFavoriteVerses] = useState<BibleFavorite[]>(() => loadData(KEYS.favorites, []));
  const [pendingFavoriteReference, setPendingFavoriteReference] = useState<string | null>(null);
  const [favoriteFolders, setFavoriteFolders] = useState<string[]>(() => loadData('meu-pulpito-favorite-folders-v1', ['Geral', 'Pregações', 'Fé', 'Família', 'Oração', 'Salvação']));
  const [activeFavoriteFolder, setActiveFavoriteFolder] = useState('Todas');
  const [newFavoriteFolder, setNewFavoriteFolder] = useState('');
  const [shareFavoriteId, setShareFavoriteId] = useState('');
  const [shareChurchName, setShareChurchName] = useState('');
  const [shareTheme, setShareTheme] = useState('preto-dourado');
  const [shareImageData, setShareImageData] = useState('');
  const [shareImageError, setShareImageError] = useState('');
  const [artTitle, setArtTitle] = useState('Uma palavra para o seu coração');
  const [artSubtitle, setArtSubtitle] = useState('');
  const [artReference, setArtReference] = useState('');
  const [artBibleVersion, setArtBibleVersion] = useState<string>(() => loadData('meu-pulpito-art-bible-version-v1', 'almeida-livre'));
  const [artReferenceStatus, setArtReferenceStatus] = useState('');
  const [artVerseText, setArtVerseText] = useState('');
  const [artFooter, setArtFooter] = useState('');
  const [artTheme, setArtTheme] = useState('oliva');
  const [artBackgroundImage, setArtBackgroundImage] = useState('');
  const [artLogoImage, setArtLogoImage] = useState('');
  const [artPreview, setArtPreview] = useState('');
  const [artMessageId, setArtMessageId] = useState('');
  const [artGenerating, setArtGenerating] = useState(false);
  const [wholeBibleSearchQuery, setWholeBibleSearchQuery] = useState('');
  const [wholeBibleSearchVersion, setWholeBibleSearchVersion] = useState<string>('almeida-livre');
  const [wholeBibleSearchCopyright, setWholeBibleSearchCopyright] = useState('');
  const [wholeBibleSearchResults, setWholeBibleSearchResults] = useState<BibleTextSearchResult[]>([]);
  const [wholeBibleSearchTotal, setWholeBibleSearchTotal] = useState(0);
  const [wholeBibleSearchLoading, setWholeBibleSearchLoading] = useState(false);
  const [wholeBibleSearchDone, setWholeBibleSearchDone] = useState(false);
  const [wholeBibleSearchError, setWholeBibleSearchError] = useState('');
  const [wholeBibleVisibleCount, setWholeBibleVisibleCount] = useState(40);
  const [savedStudies, setSavedStudies] = useState<StudyRecord[]>(() => loadData(KEYS.studies, []));
  const [activeStudyId, setActiveStudyId] = useState('');
  const [studySearch, setStudySearch] = useState('');
  const [studyThemeFilter, setStudyThemeFilter] = useState('Todos');
  const [studyBookFilter, setStudyBookFilter] = useState('Todos');
  const [studyTitle, setStudyTitle] = useState('');
  const [studyTheme, setStudyTheme] = useState('');
  const [studyReference, setStudyReference] = useState('');
  const [studyMethod, setStudyMethod] = useState('Expositivo');
  const [studyAudience, setStudyAudience] = useState('Igreja');
  const [studyObjective, setStudyObjective] = useState('');
  const [studyContext, setStudyContext] = useState('');
  const [studyObservations, setStudyObservations] = useState('');
  const [studyInterpretation, setStudyInterpretation] = useState('');
  const [studyApplication, setStudyApplication] = useState('');
  const [studyConclusion, setStudyConclusion] = useState('');
  const [studyAiResponse, setStudyAiResponse] = useState('');
  const [studyPromptPreview, setStudyPromptPreview] = useState('');
  const [draft, setDraft] = useState<Message | null>(null);
  const [recoveredDraft, setRecoveredDraft] = useState<Message | null>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_RECOVERY_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw) as Partial<Message>;
      return typeof saved.id === 'string' && Array.isArray(saved.topics) ? saved as Message : null;
    } catch { return null; }
  });
  const [draftSaveStatus, setDraftSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const draftRecoverySkipSaveRef = useRef(false);
  const [draftVerseText, setDraftVerseText] = useState('');
  const [draftVerseStatus, setDraftVerseStatus] = useState('');
  const [draftVerseLoading, setDraftVerseLoading] = useState(false);
  const [draftVerseLoadedReference, setDraftVerseLoadedReference] = useState('');
  const [activeMessageId, setActiveMessageId] = useState('');
  const [search, setSearch] = useState('');
  const [duration, setDuration] = useState(30);
  const [secondsLeft, setSecondsLeft] = useState(30 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [preachReferenceVisible, setPreachReferenceVisible] = useState(false);
  const [preachReferenceText, setPreachReferenceText] = useState('');
  const [preachReferenceVerseIndex, setPreachReferenceVerseIndex] = useState(0);
  const [preachReferenceLabel, setPreachReferenceLabel] = useState('');
  const [preachReferenceSourceId, setPreachReferenceSourceId] = useState('main');
  const [preachReferenceLoading, setPreachReferenceLoading] = useState(false);
  const [preachReferenceError, setPreachReferenceError] = useState('');
  const preachReferenceRequestRef = useRef(0);
  const previousPreachSectionIndexRef = useRef(0);
  const [preachFontSize, setPreachFontSize] = useState(30);
  const [preachFocusMode, setPreachFocusMode] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [projectorRoomCode, setProjectorRoomCode] = useState('');
  const [projectorRoomStatus, setProjectorRoomStatus] = useState<'idle' | 'connecting' | 'waiting' | 'connected' | 'reconnecting' | 'error'>('idle');
  const [projectorCopyNotice, setProjectorCopyNotice] = useState('');
  const [projectorDisplayData, setProjectorDisplayData] = useState<ProjectorPresentation | null>(null);
  const [projectorDisplayStatus, setProjectorDisplayStatus] = useState<'connecting' | 'waiting' | 'connected' | 'reconnecting' | 'ended' | 'error'>('connecting');
  const [projectorLocalMode, setProjectorLocalMode] = useState(false);
  const [projectorLocalRole, setProjectorLocalRole] = useState<'controller' | 'display' | null>(null);
  const [projectorLocalStatus, setProjectorLocalStatus] = useState<'idle' | 'preparing' | 'scanning' | 'waiting-answer' | 'connecting' | 'connected' | 'reconnecting' | 'error'>('idle');
  const [projectorLocalOfferQr, setProjectorLocalOfferQr] = useState('');
  const [projectorLocalAnswerQr, setProjectorLocalAnswerQr] = useState('');
  const [projectorLocalError, setProjectorLocalError] = useState('');
  const [projectorQrScanPurpose, setProjectorQrScanPurpose] = useState<'offer' | 'answer' | null>(null);
  const projectorQrVideoRef = useRef<HTMLVideoElement | null>(null);
  const projectorLocalPeerRef = useRef<RTCPeerConnection | null>(null);
  const projectorLocalDataChannelRef = useRef<RTCDataChannel | null>(null);
  const projectorChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const projectorPayloadRef = useRef<ProjectorPresentation | null>(null);
  const projectorDisplayCodeFromUrl = useMemo(() => {
    const raw = new URLSearchParams(window.location.search).get('projector') || '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }, []);
  const [projectorDisplayCode, setProjectorDisplayCode] = useState(projectorDisplayCodeFromUrl);
  const [projectorCodeInput, setProjectorCodeInput] = useState(projectorDisplayCodeFromUrl);
  const [projectorCodeError, setProjectorCodeError] = useState('');
  const projectorDisplayMode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const isDedicatedProjectorPath = window.location.pathname.replace(/\/+$/, '').endsWith('/projetor');
    return params.has('data-show') || params.has('projector') || isDedicatedProjectorPath;
  }, []);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(today());
  const [eventTime, setEventTime] = useState('');
  const [eventPlace, setEventPlace] = useState('');
  const [eventMessageId, setEventMessageId] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [verseRef, setVerseRef] = useState('');
  const [verseText, setVerseText] = useState('');
  const [verseNote, setVerseNote] = useState('');
  const [dailyVerseDateKey, setDailyVerseDateKey] = useState(() => getLocalDateKey());
  const cloudSyncPayload = useMemo(() => ({ messages, events, notes, verses, favoriteVerses, favoriteFolders, studies: savedStudies }), [messages, events, notes, verses, favoriteVerses, favoriteFolders, savedStudies]);
  const cloudSyncPayloadJson = useMemo(() => JSON.stringify(cloudSyncPayload), [cloudSyncPayload]);
  const previousCloudPayloadJsonRef = useRef<string | null>(null);
  const lastSyncedCloudPayloadJsonRef = useRef<string | null>(null);
  const cloudSyncPayloadJsonRef = useRef(cloudSyncPayloadJson);
  cloudSyncPayloadJsonRef.current = cloudSyncPayloadJson;
  const syncReadyRef = useRef(syncReady);
  syncReadyRef.current = syncReady;

  useEffect(() => { localStorage.setItem('meu-pulpito-theme-v1', appTheme); }, [appTheme]);
  useEffect(() => {
    if (authUser?.id === ADMIN_USER_ID) void loadCommercialPayments();
  }, [authUser?.id]);

  useEffect(() => {
    const refreshDailyVerseDate = () => setDailyVerseDateKey(getLocalDateKey());
    const interval = window.setInterval(refreshDailyVerseDate, 60000);
    window.addEventListener('focus', refreshDailyVerseDate);
    document.addEventListener('visibilitychange', refreshDailyVerseDate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshDailyVerseDate);
      document.removeEventListener('visibilitychange', refreshDailyVerseDate);
    };
  }, []);

  useEffect(() => {
    const purpose = projectorQrScanPurpose;
    const video = projectorQrVideoRef.current;
    if (!purpose || !video) return;
    const reader = new BrowserQRCodeReader();
    let cancelled = false;
    let controls: { stop: () => void } | null = null;
    reader.decodeFromVideoDevice(undefined, video, result => {
      if (!result || cancelled) return;
      cancelled = true;
      controls?.stop();
      setProjectorQrScanPurpose(null);
      const scanned = result.getText();
      if (purpose === 'offer') void acceptLocalProjectorOffer(scanned);
      else void acceptLocalProjectorAnswer(scanned);
    }).then(nextControls => {
      controls = nextControls;
      if (cancelled) nextControls.stop();
    }).catch(error => {
      if (!cancelled) {
        setProjectorLocalError(error instanceof Error ? error.message : 'Não foi possível acessar a câmera. Verifique a permissão do navegador.');
        setProjectorQrScanPurpose(null);
      }
    });
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [projectorQrScanPurpose]);
  useEffect(() => {
    if (projectorDisplayMode) enterProjectorFullscreen();
  }, [projectorDisplayMode, projectorDisplayCode]);
  useEffect(() => {
    // Evita que o tablet ou a tela do Data Show apaguem durante uma apresentação.
    const keepScreenAwake = page === 'preach' || page === 'slides' || projectorDisplayMode;
    if (!keepScreenAwake) return;

    const wakeLockApi = (navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{
          release: () => Promise<void>;
          addEventListener: (type: 'release', listener: () => void) => void;
        }>;
      };
    }).wakeLock;
    if (!wakeLockApi) return;

    let active = true;
    let requesting = false;
    let wakeLock: Awaited<ReturnType<typeof wakeLockApi.request>> | null = null;

    const requestWakeLock = async () => {
      if (!active || requesting || wakeLock || document.visibilityState !== 'visible') return;
      requesting = true;
      try {
        const nextWakeLock = await wakeLockApi.request('screen');
        if (!active || document.visibilityState !== 'visible') {
          await nextWakeLock.release().catch(() => {});
          return;
        }
        wakeLock = nextWakeLock;
        nextWakeLock.addEventListener('release', () => {
          if (wakeLock === nextWakeLock) wakeLock = null;
          if (active && document.visibilityState === 'visible') void requestWakeLock();
        });
      } catch {
        // O navegador pode negar o bloqueio; tentamos novamente ao voltar ao app.
      } finally {
        requesting = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void requestWakeLock();
      } else if (wakeLock) {
        const currentWakeLock = wakeLock;
        wakeLock = null;
        void currentWakeLock.release().catch(() => {});
      }
    };

    void requestWakeLock();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      const currentWakeLock = wakeLock;
      wakeLock = null;
      if (currentWakeLock) void currentWakeLock.release().catch(() => {});
    };
  }, [page, projectorDisplayMode]);
  useEffect(() => {
    const resumablePages: Page[] = ['home', 'dashboard', 'messages', 'bible', 'favorites', 'artstudio', 'studies', 'agenda', 'notes', 'history', 'settings', 'exports'];
    if (!resumablePages.includes(page)) return;
    try { sessionStorage.setItem('meu-pulpito-last-page-v1', page); } catch { /* armazenamento de sessão indisponível */ }
  }, [page]);
  useEffect(() => { localStorage.setItem('meu-pulpito-preach-accent-v1', preachAccent); }, [preachAccent]);
  useEffect(() => { localStorage.setItem('meu-pulpito-preach-vibration-v1', String(preachVibration)); }, [preachVibration]);
  useEffect(() => { localStorage.setItem('meu-pulpito-preach-visual-alerts-v1', String(preachVisualAlerts)); }, [preachVisualAlerts]);
  useEffect(() => { localStorage.setItem('meu-pulpito-preach-pulse-only-v1', String(preachPulseOnly)); }, [preachPulseOnly]);
  useEffect(() => { const clock = window.setInterval(() => setClockNow(new Date()), 1000); return () => window.clearInterval(clock); }, []);
  useEffect(() => {
    if (!preachVibration || ![300, 120, 60, 0].includes(secondsLeft)) return;
    if (secondsLeft !== 0 && !timerRunning) return;
    if (firedTimerAlerts.includes(secondsLeft)) return;
    setFiredTimerAlerts(previous => [...previous, secondsLeft]);
    if ('vibrate' in navigator) navigator.vibrate(secondsLeft === 0 ? [250, 120, 250, 120, 400] : [180, 100, 180]);
  }, [secondsLeft, timerRunning, preachVibration, firedTimerAlerts]);
  useEffect(() => { localStorage.setItem(KEYS.messages, JSON.stringify(messages)); }, [messages]);
  useEffect(() => {
    if (page !== 'editor' || !draft) return;
    const hasContent = Boolean(
      draft.title.trim() || draft.reference.trim() || draft.introduction.trim() || draft.conclusion.trim() || draft.notes.trim() ||
      draft.topics.some(topic => topic.title.trim() || topic.verse.trim() || topic.explanation.trim() || topic.application.trim() || topic.illustration.trim())
    );
    const savedMessage = messages.find(item => item.id === draft.id);
    const unchangedSavedMessage = Boolean(savedMessage && JSON.stringify(savedMessage) === JSON.stringify(draft));
    const shouldPersist = hasContent && !unchangedSavedMessage;
    if (shouldPersist) setDraftSaveStatus('saving');
    else setDraftSaveStatus('idle');

    const persist = (updateStatus: boolean) => {
      if (!shouldPersist) return;
      try {
        localStorage.setItem(DRAFT_RECOVERY_KEY, JSON.stringify(draft));
        if (updateStatus) setDraftSaveStatus('saved');
      } catch {
        if (updateStatus) setDraftSaveStatus('error');
      }
    };
    const timer = shouldPersist ? window.setTimeout(() => persist(true), 650) : null;
    const handlePageHide = () => {
      if (timer !== null) window.clearTimeout(timer);
      persist(false);
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('pagehide', handlePageHide);
      if (draftRecoverySkipSaveRef.current) {
        draftRecoverySkipSaveRef.current = false;
        return;
      }
      persist(false);
    };
  }, [page, draft, messages]);
  useEffect(() => {
    if (page === 'editor') return;
    try {
      const raw = localStorage.getItem(DRAFT_RECOVERY_KEY);
      if (!raw) { setRecoveredDraft(null); return; }
      const saved = JSON.parse(raw) as Partial<Message>;
      setRecoveredDraft(typeof saved.id === 'string' && Array.isArray(saved.topics) ? saved as Message : null);
    } catch { setRecoveredDraft(null); }
  }, [page]);
  useEffect(() => { localStorage.setItem('meu-pulpito-message-folders-v1', JSON.stringify(messageFolders)); }, [messageFolders]);
  useEffect(() => { localStorage.setItem(KEYS.events, JSON.stringify(events)); }, [events]);
  useEffect(() => { localStorage.setItem('meu-pulpito-preaching-history-v1', JSON.stringify(preachingHistory)); }, [preachingHistory]);
  useEffect(() => { localStorage.setItem(KEYS.notes, JSON.stringify(notes)); }, [notes]);
  useEffect(() => { localStorage.setItem(KEYS.verses, JSON.stringify(verses)); }, [verses]);
  useEffect(() => { localStorage.setItem(BIBLE_VERSION_KEY, selectedBibleVersion); }, [selectedBibleVersion]);
  useEffect(() => { localStorage.setItem('meu-pulpito-reader-version-v1', JSON.stringify(readerVersion)); }, [readerVersion]);
  useEffect(() => {
    localStorage.setItem('meu-pulpito-reader-position-v1', JSON.stringify({
      book: selectedBookSlug,
      chapter: selectedChapter,
      version: readerVersion,
      updatedAt: new Date().toISOString()
    }));
  }, [selectedBookSlug, selectedChapter, readerVersion]);
  useEffect(() => { localStorage.setItem('meu-pulpito-reader-night-v1', JSON.stringify(readerNightMode)); }, [readerNightMode]);
  useEffect(() => { localStorage.setItem('meu-pulpito-reader-font-v1', JSON.stringify(readerFontSize)); }, [readerFontSize]);
  useEffect(() => {
    if (page !== 'bible' || chapterLoading || !chapterData) return;
    const verseElements = Array.from(document.querySelectorAll<HTMLElement>('[id^="bible-verse-"]'));
    if (!verseElements.length) return;

    const getReadingLine = () => {
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const defaultLine = Math.min(viewportHeight * 0.34, 260);
      const stickyHeader = document.querySelector<HTMLElement>('.reader-sticky-reference');
      const headerBottom = stickyHeader?.getBoundingClientRect().bottom ?? -1;
      // Só usa o cabeçalho como referência quando ele está realmente visível.
      // Evita que a posição inicial do cabeçalho fora da tela desloque a linha de leitura no celular.
      if (headerBottom >= 0 && headerBottom <= viewportHeight * 0.45) {
        return Math.max(headerBottom + 12, defaultLine);
      }
      return defaultLine;
    };

    // Leitura síncrona: não depende de requestAnimationFrame, que pode ser
    // adiado/cancelado em navegadores móveis durante rolagem e economia de energia.
    const updateCurrentVerse = () => {
      const line = getReadingLine();
      let current = verseElements[0];
      for (const element of verseElements) {
        if (element.getBoundingClientRect().top <= line) current = element;
        else break;
      }
      const verseNumber = Number(current.id.slice('bible-verse-'.length));
      if (Number.isInteger(verseNumber) && verseNumber > 0) {
        setCurrentReadingVerse(previous => previous === verseNumber ? previous : verseNumber);
      }
    };

    const scrollTargets: EventTarget[] = [window, document, document.documentElement, document.body];
    let ancestor = verseElements[0].parentElement;
    while (ancestor) {
      scrollTargets.push(ancestor);
      ancestor = ancestor.parentElement;
    }
    const uniqueTargets = Array.from(new Set(scrollTargets));
    uniqueTargets.forEach(target => target.addEventListener('scroll', updateCurrentVerse, { passive: true }));
    document.addEventListener('touchmove', updateCurrentVerse, { passive: true, capture: true });
    document.addEventListener('touchend', updateCurrentVerse, { passive: true, capture: true });
    window.addEventListener('resize', updateCurrentVerse);
    window.visualViewport?.addEventListener('scroll', updateCurrentVerse);
    window.visualViewport?.addEventListener('resize', updateCurrentVerse);

    let verseObserver: IntersectionObserver | null = null;
    const observeVerses = () => {
      verseObserver?.disconnect();
      if (!('IntersectionObserver' in window)) return;
      const line = Math.round(getReadingLine());
      const bottomInset = Math.max(0, window.innerHeight - line - 3);
      verseObserver = new IntersectionObserver(updateCurrentVerse, {
        root: null,
        rootMargin: '-' + line + 'px 0px -' + bottomInset + 'px 0px',
        threshold: 0
      });
      verseElements.forEach(element => verseObserver?.observe(element));
    };
    observeVerses();
    window.addEventListener('resize', observeVerses);
    updateCurrentVerse();
    const mobilePositionPoll = window.setInterval(updateCurrentVerse, 160);

    return () => {
      window.clearInterval(mobilePositionPoll);
      verseObserver?.disconnect();
      uniqueTargets.forEach(target => target.removeEventListener('scroll', updateCurrentVerse));
      document.removeEventListener('touchmove', updateCurrentVerse, true);
      document.removeEventListener('touchend', updateCurrentVerse, true);
      window.removeEventListener('resize', updateCurrentVerse);
      window.removeEventListener('resize', observeVerses);
      window.visualViewport?.removeEventListener('scroll', updateCurrentVerse);
      window.visualViewport?.removeEventListener('resize', updateCurrentVerse);
    };
  }, [page, chapterLoading, chapterData, chapterSearch, compareEnabled, compareData]);
  useEffect(() => {
    if (page !== 'bible' || chapterLoading || !chapterData || focusVerseStart === null) return;
    if (chapterData.chapter !== selectedChapter) return;
    const expectedBook = bibleBooks.find(book => book.slug.en === selectedBookSlug)?.name['pt-br']
      || bibleBooks.find(book => book.slug.en === selectedBookSlug)?.name.en;
    if (expectedBook && normalizeBibleSearchText(chapterData.bookName) !== normalizeBibleSearchText(expectedBook)) return;
    const target = document.getElementById('bible-verse-' + focusVerseStart);
    if (!target) return;
    const frame = window.requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setCurrentReadingVerse(focusVerseStart);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [page, chapterLoading, chapterData, focusVerseStart, selectedChapter, selectedBookSlug]);
  useEffect(() => { localStorage.setItem(KEYS.favorites, JSON.stringify(favoriteVerses)); }, [favoriteVerses]);
  useEffect(() => { localStorage.setItem('meu-pulpito-favorite-folders-v1', JSON.stringify(favoriteFolders)); }, [favoriteFolders]);
  useEffect(() => { localStorage.setItem(KEYS.studies, JSON.stringify(savedStudies)); }, [savedStudies]);
  useEffect(() => {
    const updateNetworkStatus = () => {
      const online = navigator.onLine;
      setNetworkOnline(online);
      if (online) setCloudRetryTick(current => current + 1);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') updateNetworkStatus();
    };
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    window.addEventListener('focus', updateNetworkStatus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    updateNetworkStatus();
    return () => {
      window.removeEventListener('online', updateNetworkStatus);
      window.removeEventListener('offline', updateNetworkStatus);
      window.removeEventListener('focus', updateNetworkStatus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setAuthUser(session?.user ?? null);
      if (_event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      setSyncReady(false);
      setCloudError('');
      setCloudStatus(session?.user ? 'Conectando sua biblioteca...' : 'Entre na sua conta para ativar a sincronização.');
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) setAuthError(error.message);
      setAuthUser(data.session?.user ?? null);
      setAuthLoading(false);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);


  useEffect(() => {
    if (!authUser) { setDisplayName(''); return; }
    const metadata = authUser.user_metadata || {};
    const metadataName = [metadata.full_name, metadata.name, metadata.display_name].find(value => typeof value === 'string' && value.trim());
    const localName = localStorage.getItem('meu-pulpito-display-name-' + authUser.id) || '';
    setDisplayName(typeof metadataName === 'string' ? metadataName : localName);
  }, [authUser?.id, authUser?.email]);

  useEffect(() => {
    let active = true;
    async function checkAccess() {
      if (!authUser) { setAccessApprovalStatus('missing'); return; }
      if (authUser.id === ADMIN_USER_ID) { setAccessApprovalStatus('approved'); return; }
      setAccessApprovalStatus('checking');
      const offlineApprovalKey = 'meu-pulpito-offline-approved-at-v2-' + authUser.id;
      const { data, error } = await supabase.rpc('get_my_access_decision');
      if (!active) return;
      if (error) {
        // Sem internet, a última validação aprovada vale por no máximo 24 horas.
        const offlineAccessAllowed = hasValidOfflineApproval(authUser.id);
        if (!offlineAccessAllowed) localStorage.removeItem(offlineApprovalKey);
        setAccessApprovalStatus(offlineAccessAllowed ? 'approved' : 'error');
        return;
      }
      const decision = Array.isArray(data) ? data[0] : data;
      const metadataName = [authUser.user_metadata?.full_name, authUser.user_metadata?.name, authUser.user_metadata?.display_name].find(value => typeof value === 'string' && value.trim());
      if (decision?.full_name && !metadataName) {
        setDisplayName(decision.full_name);
        localStorage.setItem('meu-pulpito-display-name-' + authUser.id, decision.full_name);
      }
      const nextStatus = decision?.status === 'approved' ? 'approved' : decision?.status === 'rejected' ? 'rejected' : decision?.status === 'suspended' ? 'suspended' : decision?.status === 'deleted' ? 'deleted' : decision?.status === 'pending' ? 'pending' : 'missing';
      if (nextStatus === 'approved') localStorage.setItem(offlineApprovalKey, String(Date.now()));
      else localStorage.removeItem(offlineApprovalKey);
      setAccessApprovalStatus(nextStatus);
    }
    void checkAccess();
    return () => { active = false; };
  }, [authUser?.id, authUser?.email]);

  useEffect(() => {
    if (authUser?.id === ADMIN_USER_ID) void loadAccessRequests();
  }, [authUser?.id]);

  // Revalida o prazo enquanto o usuário mantém o aplicativo aberto.
  // A decisão do servidor já converte testes/assinaturas vencidos em "suspended".
  useEffect(() => {
    if (!authUser || authUser.id === ADMIN_USER_ID) return;
    let active = true;
    const refreshAccessDecision = async () => {
      const { data, error } = await supabase.rpc('get_my_access_decision');
      if (!active) return;
      const offlineApprovalKey = 'meu-pulpito-offline-approved-at-v2-' + authUser.id;
      if (error) {
        // Não prolonga a tolerância offline: ela termina 24 horas após a última validação.
        if (!hasValidOfflineApproval(authUser.id)) {
          localStorage.removeItem(offlineApprovalKey);
          setAccessApprovalStatus('error');
        }
        return;
      }
      const decision = Array.isArray(data) ? data[0] : data;
      const nextStatus = decision?.status === 'approved' ? 'approved'
        : decision?.status === 'rejected' ? 'rejected'
        : decision?.status === 'suspended' ? 'suspended'
        : decision?.status === 'deleted' ? 'deleted'
        : decision?.status === 'pending' ? 'pending' : 'missing';
      if (nextStatus === 'approved') localStorage.setItem(offlineApprovalKey, String(Date.now()));
      else localStorage.removeItem(offlineApprovalKey);
      setAccessApprovalStatus(nextStatus);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshAccessDecision();
    };
    const intervalId = window.setInterval(() => void refreshAccessDecision(), 60_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [authUser?.id]);

  async function refreshBackupHistory() {
    if (!authUser) return;
    setHistoryLoading(true);
    setHistoryError('');
    const { data, error } = await supabase
      .from('user_backup_history')
      .select('id, created_at, snapshot_reason, payload')
      .eq('user_id', authUser.id)
      .order('created_at', { ascending: false })
      .limit(30);
    setHistoryLoading(false);
    if (error) {
      setHistoryError(error.message);
      return;
    }
    setBackupHistory((data || []) as BackupVersion[]);
  }

  async function restoreBackupVersion(version: BackupVersion) {
    if (!authUser) return;
    const confirmed = window.confirm('Restaurar esta versão? O conteúdo atual será preservado no histórico antes da restauração.');
    if (!confirmed) return;
    setRestoringBackupId(version.id);
    setCloudError('');
    setSyncReady(false);
    const payload = version.payload;
    const { error: snapshotError } = await supabase.rpc('create_backup_snapshot_before_restore', {
      p_payload: cloudSyncPayload
    });
    if (snapshotError) {
      setCloudError(snapshotError.message);
      setCloudStatus('Não foi possível preservar a versão atual. A restauração foi cancelada e seus dados não foram alterados.');
      setRestoringBackupId(null);
      return;
    }
    const { error } = await supabase.from('user_backups').upsert(
      { user_id: authUser.id, payload },
      { onConflict: 'user_id' }
    );
    if (error) {
      setCloudError(error.message);
      setCloudStatus('A versão atual foi preservada no histórico, mas não foi possível concluir a restauração.');
      setRestoringBackupId(null);
      return;
    }
    if (Array.isArray(payload.messages)) setMessages(payload.messages as Message[]);
    if (Array.isArray(payload.events)) setEvents(payload.events as AgendaEvent[]);
    if (Array.isArray(payload.notes)) setNotes(payload.notes as Note[]);
    if (Array.isArray(payload.verses)) setVerses(payload.verses as SavedVerse[]);
    if (Array.isArray(payload.favoriteVerses)) setFavoriteVerses(payload.favoriteVerses as BibleFavorite[]);
    if (Array.isArray(payload.favoriteFolders)) setFavoriteFolders(payload.favoriteFolders as string[]);
    if (Array.isArray(payload.studies)) setSavedStudies(payload.studies as StudyRecord[]);
    lastSyncedCloudPayloadJsonRef.current = JSON.stringify(normalizeCloudPayload(payload));
    setRemoteCloudPayload(null);
    setSyncReady(true);
    setCloudStatus('Versão anterior restaurada e sincronizada.');
    setRestoringBackupId(null);
    await refreshBackupHistory();
  }

  useEffect(() => {
    if (!authUser) { setSyncReady(false); return; }
    if (syncReadyRef.current && !localStorage.getItem(CLOUD_PENDING_SYNC_KEY)) return;
    if (!networkOnline) {
      setSyncReady(false);
      setCloudStatus('Sem internet. A biblioteca permanece salva neste aparelho; a nuvem será consultada quando a conexão voltar.');
      return;
    }
    let active = true;
    async function loadCloudBackup() {
      setCloudStatus('Buscando seus dados na nuvem...');
      setCloudError('');
      const pendingRaw = localStorage.getItem(CLOUD_PENDING_SYNC_KEY);
      if (pendingRaw) {
        try {
          const pendingPayload = JSON.parse(pendingRaw) as Record<string, unknown>;
          if (!pendingPayload || typeof pendingPayload !== 'object' || Array.isArray(pendingPayload)) throw new Error('Fila de sincronização inválida.');
          setCloudStatus('Enviando alterações que aguardavam conexão...');
          const { error: pendingError } = await supabase.from('user_backups').upsert(
            { user_id: authUser!.id, payload: pendingPayload },
            { onConflict: 'user_id' }
          );
          if (!active) return;
          if (pendingError) {
            setCloudError(pendingError.message);
            setCloudStatus('Não foi possível enviar as alterações pendentes. Elas continuam guardadas neste aparelho.');
            return;
          }
          localStorage.removeItem(CLOUD_PENDING_SYNC_KEY);
          lastSyncedCloudPayloadJsonRef.current = JSON.stringify(pendingPayload);
          setCloudStatus('Alterações que aguardavam conexão foram sincronizadas.');
          const { error: snapshotError } = await supabase.rpc('create_daily_user_backup_snapshot');
          if (snapshotError) setHistoryError('Backup diário: ' + snapshotError.message);
          await refreshBackupHistory();
          if (active) setSyncReady(true);
          return;
        } catch (error) {
          setCloudError(error instanceof Error ? error.message : 'Não foi possível ler as alterações pendentes.');
          setCloudStatus('A fila de sincronização precisa ser verificada. Seus dados locais continuam guardados.');
          return;
        }
      }
      const { data, error } = await supabase
        .from('user_backups')
        .select('payload')
        .eq('user_id', authUser!.id)
        .maybeSingle();
      if (!active) return;
      if (error) {
        setCloudError(error.message);
        setCloudStatus('Não foi possível acessar a nuvem. Verifique a configuração do banco.');
        return;
      }
      if (data?.payload && typeof data.payload === 'object') {
        const cloud = data.payload as Record<string, unknown>;
        lastSyncedCloudPayloadJsonRef.current = JSON.stringify(normalizeCloudPayload(cloud));
        if (Array.isArray(cloud.messages)) setMessages(cloud.messages as Message[]);
        if (Array.isArray(cloud.events)) setEvents(cloud.events as AgendaEvent[]);
        if (Array.isArray(cloud.notes)) setNotes(cloud.notes as Note[]);
        if (Array.isArray(cloud.verses)) setVerses(cloud.verses as SavedVerse[]);
        if (Array.isArray(cloud.favoriteVerses)) setFavoriteVerses(cloud.favoriteVerses as BibleFavorite[]);
        if (Array.isArray(cloud.favoriteFolders)) setFavoriteFolders(cloud.favoriteFolders as string[]);
        if (Array.isArray(cloud.studies)) setSavedStudies(cloud.studies as StudyRecord[]);
        setCloudStatus('Biblioteca recuperada da nuvem.');
      } else {
        const initialPayload = {
          messages, events, notes, verses, favoriteVerses, favoriteFolders, studies: savedStudies
        };
        const { error: saveError } = await supabase.from('user_backups').upsert(
          { user_id: authUser!.id, payload: initialPayload },
          { onConflict: 'user_id' }
        );
        if (!active) return;
        if (saveError) {
          setCloudError(saveError.message);
          setCloudStatus('Não foi possível criar seu primeiro backup na nuvem.');
          return;
        }
        lastSyncedCloudPayloadJsonRef.current = JSON.stringify(initialPayload);
        setCloudStatus('Seus dados deste dispositivo foram enviados para a nuvem.');
      }
      if (active) {
        const { error: snapshotError } = await supabase.rpc('create_daily_user_backup_snapshot');
        if (snapshotError) setHistoryError('Backup diário: ' + snapshotError.message);
        await refreshBackupHistory();
        setSyncReady(true);
      }
    }
    void loadCloudBackup();
    return () => { active = false; };
  }, [authUser?.id, networkOnline, cloudRetryTick]);

  useEffect(() => {
    if (!authUser || !syncReady) return;
    if (remoteCloudPayload) {
      setCloudStatus('Há alterações de outro dispositivo. Escolha qual versão deseja manter antes de continuar a sincronização.');
      return;
    }
    if (!networkOnline) {
      setCloudStatus('Sem internet. Alterações guardadas neste aparelho e aguardando conexão para sincronizar.');
      return;
    }
    const timer = window.setTimeout(async () => {
      setCloudStatus('Sincronizando alterações...');
      const payload = { messages, events, notes, verses, favoriteVerses, favoriteFolders, studies: savedStudies };
      const { error } = await supabase.from('user_backups').upsert(
        { user_id: authUser.id, payload },
        { onConflict: 'user_id' }
      );
      if (error) {
        try { localStorage.setItem(CLOUD_PENDING_SYNC_KEY, JSON.stringify(payload)); } catch { /* o armazenamento local principal continua ativo */ }
        setCloudError(error.message);
        setCloudStatus('Falha na sincronização. Suas alterações ficaram guardadas e serão reenviadas quando a conexão voltar.');
      } else {
        try { localStorage.removeItem(CLOUD_PENDING_SYNC_KEY); } catch { /* a sincronização já foi concluída */ }
        lastSyncedCloudPayloadJsonRef.current = JSON.stringify(payload);
        setCloudError('');
        setCloudStatus('Tudo sincronizado com a nuvem.');
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authUser?.id, syncReady, networkOnline, messages, events, notes, verses, favoriteVerses, favoriteFolders, savedStudies, remoteCloudPayload]);

  useEffect(() => {
    const previous = previousCloudPayloadJsonRef.current;
    previousCloudPayloadJsonRef.current = cloudSyncPayloadJson;
    if (!authUser || networkOnline || previous === null || previous === cloudSyncPayloadJson) return;
    try {
      localStorage.setItem(CLOUD_PENDING_SYNC_KEY, cloudSyncPayloadJson);
      setCloudStatus('Sem internet. Alterações guardadas neste aparelho e aguardando conexão para sincronizar.');
      setCloudError('');
    } catch {
      setCloudError('O armazenamento deste aparelho está cheio. Libere espaço para proteger as alterações pendentes.');
    }
  }, [authUser?.id, networkOnline, cloudSyncPayloadJson]);

  useEffect(() => {
    if (!authUser || !syncReady || !networkOnline) return;
    let active = true;
    const receiveRemotePayload = (value: unknown) => {
      if (!active || !value || typeof value !== 'object' || Array.isArray(value)) return;
      const normalized = normalizeCloudPayload(value as Record<string, unknown>);
      const remoteJson = JSON.stringify(normalized);
      const localJson = cloudSyncPayloadJsonRef.current;
      if (remoteJson === localJson) {
        lastSyncedCloudPayloadJsonRef.current = remoteJson;
        return;
      }
      const hasPendingLocalChanges = Boolean(localStorage.getItem(CLOUD_PENDING_SYNC_KEY));
      const localIsClean = !hasPendingLocalChanges && lastSyncedCloudPayloadJsonRef.current !== null && localJson === lastSyncedCloudPayloadJsonRef.current;
      if (localIsClean) {
        lastSyncedCloudPayloadJsonRef.current = remoteJson;
        applyCloudPayload(normalized);
        setRemoteCloudPayload(null);
        setCloudError('');
        setCloudStatus('Biblioteca atualizada automaticamente a partir de outro dispositivo.');
      } else {
        setRemoteCloudPayload(normalized);
        setCloudStatus('Outro dispositivo atualizou a biblioteca. Escolha qual versão deseja manter.');
      }
    };
    const checkRemoteBackup = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      const { data, error } = await supabase.from('user_backups').select('payload').eq('user_id', authUser.id).maybeSingle();
      if (!active || error || !data?.payload) return;
      receiveRemotePayload(data.payload);
    };
    const channel = supabase.channel('meu-pulpito-library-live-' + authUser.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_backups', filter: 'user_id=eq.' + authUser.id }, event => {
        const row = (event as unknown as { new?: { payload?: unknown } }).new;
        if (row?.payload) receiveRemotePayload(row.payload);
      })
      .subscribe(status => {
        if (!active) return;
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setCloudStatus('A atualização instantânea está indisponível. O aplicativo continuará verificando a nuvem automaticamente.');
        }
      });
    const poll = window.setInterval(() => { void checkRemoteBackup(); }, 12000);
    return () => {
      active = false;
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [authUser?.id, syncReady, networkOnline]);

  useEffect(() => {
    localStorage.setItem('meu-pulpito-art-bible-version-v1', JSON.stringify(artBibleVersion));
  }, [artBibleVersion]);

  useEffect(() => {
    const raw = artReference.trim().replace(/\s+/g, ' ');
    if (!raw) { setArtReferenceStatus(''); return; }
    const plain = raw.match(/^(.+?)\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/);
    const query = plain ? plain[1] + ' ' + plain[2] + ':' + plain[3] + (plain[4] ? '-' + plain[4] : '') : raw;
    const timer = window.setTimeout(async () => {
      setArtReferenceStatus('Buscando passagem bíblica...');
      try {
        const parsedResponse = await fetch(BIBLE_API + '/parse?q=' + encodeURIComponent(query) + '&version=' + encodeURIComponent(artBibleVersion) + '&locale=pt-br');
        const parsedPayload = await parsedResponse.json();
        if (!parsedResponse.ok) throw new Error(parsedPayload?.error?.message || 'Referência não encontrada.');
        const parsed = parsedPayload.data;
        const passageResponse = await fetch(BIBLE_API + '/' + encodeURIComponent(artBibleVersion) + '/' + encodeURIComponent(parsed.book_slug) + '/' + parsed.chapter + '?locale=pt-br');
        const passagePayload = await passageResponse.json();
        if (!passageResponse.ok) throw new Error(passagePayload?.error?.message || 'Não foi possível carregar o texto bíblico.');
        const verses: string[] = passagePayload.data?.verses || [];
        const start = parsed.verse_start ?? 1;
        const end = parsed.verse_end ?? parsed.verse_start ?? verses.length;
        const text = verses.slice(start - 1, end).filter(Boolean).join(' ');
        if (!text) throw new Error('Não encontrei o texto dos versículos solicitados.');
        // Preserve o que a pessoa digitou no campo. A busca automática não deve
        // reescrever a referência enquanto ela está editando ou inserindo espaços.
        setArtVerseText(text);
        setArtPreview('');
        setArtReferenceStatus('Texto carregado na tradução selecionada.');
      } catch (error) {
        setArtReferenceStatus(error instanceof Error ? error.message : 'Não foi possível localizar essa referência.');
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [artReference, artBibleVersion]);
  useEffect(() => {
    const needsOnbv = page === 'bible' && (
      readerVersion === 'onbv' ||
      (compareEnabled && compareVersion === 'onbv') ||
      wholeBibleSearchVersion === 'onbv'
    );
    if (!needsOnbv || onbvData) return;
    const controller = new AbortController();
    setOnbvLoading(true);
    setOnbvError('');
    fetchBibleAsset(import.meta.env.BASE_URL + 'data/onbv.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar o arquivo local da ONBV.');
        const payload = await response.json();
        if (!Array.isArray(payload.books) || payload.books.length !== 66) {
          throw new Error('O arquivo ONBV não passou pela validação dos 66 livros.');
        }
        return payload as LocalBibleData;
      })
      .then(payload => setOnbvData(payload))
      .catch(error => {
        if (error.name !== 'AbortError') setOnbvError(error.message || 'Não foi possível carregar a ONBV.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setOnbvLoading(false);
      });
    return () => controller.abort();
  }, [page, readerVersion, compareEnabled, compareVersion, wholeBibleSearchVersion, onbvData]);

  useEffect(() => {
    const needsJfaal = page === 'bible' && (
      readerVersion === 'jfaal' ||
      (compareEnabled && compareVersion === 'jfaal') ||
      wholeBibleSearchVersion === 'jfaal'
    );
    if (!needsJfaal || jfaalData) return;
    const controller = new AbortController();
    setJfaalLoading(true);
    setJfaalError('');
    fetchBibleAsset(import.meta.env.BASE_URL + 'data/jfaal.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar o arquivo local da JFAAL.');
        const payload = await response.json();
        if (!Array.isArray(payload.books) || payload.books.length !== 66) {
          throw new Error('O arquivo JFAAL não passou pela validação dos 66 livros.');
        }
        return payload as LocalBibleData;
      })
      .then(payload => setJfaalData(payload))
      .catch(error => {
        if (error.name !== 'AbortError') setJfaalError(error.message || 'Não foi possível carregar a JFAAL.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setJfaalLoading(false);
      });
    return () => controller.abort();
  }, [page, readerVersion, compareEnabled, compareVersion, wholeBibleSearchVersion, jfaalData]);

  useEffect(() => {
    const needsNtbbr = page === 'bible' && (
      readerVersion === 'ntbbr' ||
      (compareEnabled && compareVersion === 'ntbbr') ||
      wholeBibleSearchVersion === 'ntbbr'
    );
    if (!needsNtbbr || ntbbrData) return;
    const controller = new AbortController();
    setNtbbrLoading(true);
    setNtbbrError('');
    fetchBibleAsset(import.meta.env.BASE_URL + 'data/ntbbr.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar o arquivo local da NTB-BR.');
        const payload = await response.json();
        if (!Array.isArray(payload.books) || payload.books.length !== 66) {
          throw new Error('O arquivo NTB-BR não passou pela validação dos 66 livros.');
        }
        return payload as LocalBibleData;
      })
      .then(payload => setNtbbrData(payload))
      .catch(error => {
        if (error.name !== 'AbortError') setNtbbrError(error.message || 'Não foi possível carregar a NTB-BR.');
      })
      .finally(() => { if (!controller.signal.aborted) setNtbbrLoading(false); });
    return () => controller.abort();
  }, [page, readerVersion, compareEnabled, compareVersion, wholeBibleSearchVersion, ntbbrData]);

  useEffect(() => {
    const needsBpm = page === 'bible' && (readerVersion === 'bpm' || (compareEnabled && compareVersion === 'bpm') || wholeBibleSearchVersion === 'bpm');
    if (!needsBpm || bpmData) return;
    const controller = new AbortController();
    setBpmLoading(true); setBpmError('');
    fetchBibleAsset(import.meta.env.BASE_URL + 'data/bpm.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar a Bíblia Portuguesa Mundial.');
        const payload = await response.json();
        if (!Array.isArray(payload.books) || payload.books.length !== 66) throw new Error('A BPM não passou pela validação dos 66 livros.');
        return payload as LocalBibleData;
      })
      .then(payload => setBpmData(payload))
      .catch(error => { if (error.name !== 'AbortError') setBpmError(error.message || 'Erro ao carregar a BPM.'); })
      .finally(() => { if (!controller.signal.aborted) setBpmLoading(false); });
    return () => controller.abort();
  }, [page, readerVersion, compareEnabled, compareVersion, wholeBibleSearchVersion, bpmData]);

  useEffect(() => {
    const needsTb = page === 'bible' && (readerVersion === 'tb1917' || (compareEnabled && compareVersion === 'tb1917') || wholeBibleSearchVersion === 'tb1917');
    if (!needsTb || tbData) return;
    const controller = new AbortController();
    setTbLoading(true);
    setTbError('');
    fetchBibleAsset(import.meta.env.BASE_URL + 'data/tb1917.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar a Tradução Brasileira de 1917.');
        const payload = await response.json();
        if (!Array.isArray(payload.books) || payload.books.length !== 66) {
          throw new Error('A TB 1917 não passou pela validação dos 66 livros.');
        }
        const chapterCount = payload.books.reduce((total: number, book: LocalBibleBook) => total + book.chapters.length, 0);
        if (chapterCount !== 1189 || payload.books.filter((book: LocalBibleBook) => book.testament === 'old').length !== 39 ||
            payload.books.filter((book: LocalBibleBook) => book.testament === 'new').length !== 27) {
          throw new Error('A TB 1917 não passou pela validação de cobertura dos dois testamentos.');
        }
        return payload as LocalBibleData;
      })
      .then(payload => setTbData(payload))
      .catch(error => {
        if (error.name !== 'AbortError') setTbError(error.message || 'Erro ao carregar a TB 1917.');
      })
      .finally(() => { if (!controller.signal.aborted) setTbLoading(false); });
    return () => controller.abort();
  }, [page, readerVersion, compareEnabled, compareVersion, wholeBibleSearchVersion, tbData]);

  useEffect(() => {
    if (page !== 'bible' || booksLoaded) return;
    const isLocalReader = OFFLINE_BIBLE_FILES.some(version => version.id === readerVersion);
    const controller = new AbortController();
    setBooksLoading(true);
    setBooksError('');
    fetchBibleAsset(BIBLE_API + '/books', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar a lista de livros.');
        return response.json();
      })
      .then(payload => {
        const books = Array.isArray(payload.data) ? payload.data as BibleBook[] : [];
        if (!books.length) throw new Error('A lista de livros recebida está vazia.');
        setBibleBooks(books);
        const savedBook = books.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug);
        const genesis = books.find(book => book.slug.en === 'genesis') ?? books[0];
        if (!savedBook && genesis) {
          setSelectedBookSlug(genesis.slug.en || genesis.slug['pt-br']);
          setSelectedChapter(1);
        }
      })
      .catch(error => {
        if (error.name !== 'AbortError' && !isLocalReader) {
          setBooksError('Não foi possível conectar à biblioteca bíblica. Verifique sua internet e tente novamente.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setBooksLoading(false);
          if (!isLocalReader) setBooksLoaded(true);
        }
      });
    return () => controller.abort();
  }, [page, booksLoaded, readerVersion]);

  useEffect(() => {
    if (page !== 'bible' || booksLoaded) return;
    const isLocalReader = OFFLINE_BIBLE_FILES.some(version => version.id === readerVersion);
    if (!isLocalReader) return;
    const localData = readerVersion === 'onbv' ? onbvData
      : readerVersion === 'jfaal' ? jfaalData
      : readerVersion === 'ntbbr' ? ntbbrData
      : readerVersion === 'bpm' ? bpmData
      : tbData;
    const localError = readerVersion === 'onbv' ? onbvError
      : readerVersion === 'jfaal' ? jfaalError
      : readerVersion === 'ntbbr' ? ntbbrError
      : readerVersion === 'bpm' ? bpmError
      : tbError;
    if (localData) {
      const books = buildLocalBibleBookCatalog(localData);
      setBibleBooks(books);
      const savedBook = books.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug);
      const genesis = books.find(book => book.slug.en === 'genesis') ?? books[0];
      if (!savedBook && genesis) {
        setSelectedBookSlug(genesis.slug.en || genesis.slug['pt-br']);
        setSelectedChapter(1);
      }
      setBooksError('');
      setBooksLoading(false);
      setBooksLoaded(true);
      return;
    }
    if (localError) {
      setBooksError('Não foi possível abrir o catálogo offline desta tradução. Conecte-se à internet ou baixe a Bíblia no painel acima.');
      setBooksLoading(false);
      setBooksLoaded(true);
    }
  }, [page, booksLoaded, readerVersion, selectedBookSlug, onbvData, onbvError, jfaalData, jfaalError, ntbbrData, ntbbrError, bpmData, bpmError, tbData, tbError]);

  useEffect(() => {
    if (page !== 'bible' || !booksLoaded || !selectedBookSlug) return;
    const currentBookForVersion = bibleBooks.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug) ?? null;
    const readerVersionInfo = OPEN_BIBLE_VERSIONS.find(version => version.id === readerVersion);
    if (readerVersionInfo?.testament === 'new' && currentBookForVersion?.testament === 'old') return;
    const controller = new AbortController();
    setChapterLoading(true);
    setChapterError('');
    setChapterData(null);
    setChapterMeta(null);
    if (readerVersion === 'onbv' || readerVersion === 'jfaal' || readerVersion === 'ntbbr' || readerVersion === 'bpm' || readerVersion === 'tb1917') {
      const localData = readerVersion === 'onbv' ? onbvData : readerVersion === 'jfaal' ? jfaalData : readerVersion === 'ntbbr' ? ntbbrData : readerVersion === 'bpm' ? bpmData : tbData;
      const localError = readerVersion === 'onbv' ? onbvError : readerVersion === 'jfaal' ? jfaalError : readerVersion === 'ntbbr' ? ntbbrError : readerVersion === 'bpm' ? bpmError : tbError;
      const localShortName = readerVersion === 'onbv' ? 'ONBV' : readerVersion === 'jfaal' ? 'JFAAL' : readerVersion === 'ntbbr' ? 'NTB-BR' : readerVersion === 'bpm' ? 'BPM' : 'TB 1917';
      setChapterLoading(true);
      if (localError) {
        setChapterError(localError);
        setChapterLoading(false);
        return;
      }
      if (!localData) return;
      const currentBook = bibleBooks.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug) ?? null;
      const selectedNamePt = currentBook?.name['pt-br'] || '';
      const selectedNameEn = currentBook?.name.en || '';
      const selectedAbbrevPt = currentBook?.abbrev.pt || '';
      const selectedAbbrevEn = currentBook?.abbrev.en || '';
      const normalizeBook = (value: string) => normalizeBibleSearchText(value).replace(/[^a-z0-9]/g, '');
      // Prioriza slug e nomes completos. "Jo" e "Jó" não são identificadores seguros.
      const localBook = localData.books.find(book => book.slug === selectedBookSlug)
        || localData.books.find(book =>
          normalizeBook(book.name) === normalizeBook(selectedNamePt) ||
          normalizeBook(book.nameEn) === normalizeBook(selectedNameEn)
        )
        || localData.books.find(book => normalizeBook(book.short) === normalizeBook(selectedAbbrevPt))
        || localData.books.find(book => normalizeBook(book.code) === normalizeBook(selectedAbbrevEn));
      const verses = localBook?.chapters[selectedChapter - 1];
      if (!localBook || !verses) {
        setChapterError('Não encontrei esse livro ou capítulo no arquivo local da ' + localShortName + '.');
        setChapterLoading(false);
        return;
      }
      setChapterData({
        version: readerVersion,
        book: localBook.code,
        bookName: localBook.name,
        chapter: selectedChapter,
        verse: 1,
        verseEnd: verses.length,
        text: verses.join(' '),
        verses
      });
      setChapterMeta({ reference: localBook.name + ' ' + selectedChapter, copyright: localData.copyright, shortName: localShortName });
      setChapterLoading(false);
      return;
    }
    const url = BIBLE_API + '/' + encodeURIComponent(readerVersion) + '/' + encodeURIComponent(selectedBookSlug) + '/' + selectedChapter + '?locale=pt-br';
    fetch(url, { signal: controller.signal })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error?.message || 'Não foi possível carregar este capítulo.');
        return payload;
      })
      .then(payload => {
        setChapterData(payload.data as BiblePassageData);
        setChapterMeta(payload.meta ?? null);
      })
      .catch(error => {
        if (error.name !== 'AbortError') setChapterError(error.message || 'Erro ao carregar o capítulo.');
      })
      .finally(() => { if (!controller.signal.aborted) setChapterLoading(false); });
    return () => controller.abort();
  }, [page, booksLoaded, readerVersion, selectedBookSlug, selectedChapter, chapterRefresh, onbvData, onbvError, jfaalData, jfaalError, ntbbrData, ntbbrError, bpmData, bpmError, tbData, tbError, bibleBooks]);

  useEffect(() => {
    const currentCompareVersion = OPEN_BIBLE_VERSIONS.find(version => version.id === compareVersion);
    const currentSelectedBook = bibleBooks.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug);
    const isOldTestamentBook = currentSelectedBook?.testament === 'old';
    const compareIsUnavailableForBook = isOldTestamentBook && currentCompareVersion?.testament === 'new';
    if (compareVersion === readerVersion || compareIsUnavailableForBook) {
      const alternative = OPEN_BIBLE_VERSIONS.find(version =>
        version.id !== readerVersion &&
        (!isOldTestamentBook || version.testament !== 'new')
      );
      if (alternative) setCompareVersion(alternative.id);
    }
  }, [readerVersion, compareVersion, bibleBooks, selectedBookSlug]);

  useEffect(() => {
    if (page !== 'bible' || !compareEnabled || !booksLoaded || !selectedBookSlug) {
      setCompareData(null);
      setCompareMeta(null);
      return;
    }
    if (compareVersion === readerVersion) {
      setCompareError('Escolha uma tradução diferente da principal.');
      setCompareData(null);
      return;
    }
    const compareVersionInfo = OPEN_BIBLE_VERSIONS.find(version => version.id === compareVersion);
    const currentBookForCompare = bibleBooks.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug) ?? null;
    if (compareVersionInfo?.testament === 'new' && currentBookForCompare?.testament === 'old') {
      setCompareError('Esta tradução contém somente o Novo Testamento. Escolha um livro do Novo Testamento para comparar.');
      setCompareData(null);
      return;
    }
    if (compareVersion === 'onbv' || compareVersion === 'jfaal' || compareVersion === 'ntbbr' || compareVersion === 'bpm' || compareVersion === 'tb1917') {
      const localData = compareVersion === 'onbv' ? onbvData : compareVersion === 'jfaal' ? jfaalData : compareVersion === 'ntbbr' ? ntbbrData : compareVersion === 'bpm' ? bpmData : tbData;
      const localError = compareVersion === 'onbv' ? onbvError : compareVersion === 'jfaal' ? jfaalError : compareVersion === 'ntbbr' ? ntbbrError : compareVersion === 'bpm' ? bpmError : tbError;
      const localShortName = compareVersion === 'onbv' ? 'ONBV' : compareVersion === 'jfaal' ? 'JFAAL' : compareVersion === 'ntbbr' ? 'NTB-BR' : compareVersion === 'bpm' ? 'BPM' : 'TB 1917';
      setCompareLoading(true);
      setCompareError('');
      if (localError) {
        setCompareError(localError);
        setCompareLoading(false);
        setCompareData(null);
        return;
      }
      if (!localData) return;
      const currentBook = currentBookForCompare;
      const selectedNamePt = currentBook?.name['pt-br'] || '';
      const selectedNameEn = currentBook?.name.en || '';
      const selectedAbbrevPt = currentBook?.abbrev.pt || '';
      const selectedAbbrevEn = currentBook?.abbrev.en || '';
      const normalizeBook = (value: string) => normalizeBibleSearchText(value).replace(/[^a-z0-9]/g, '');
      // Prioriza slug e nomes completos. "Jo" e "Jó" não são identificadores seguros.
      const localBook = localData.books.find(book => book.slug === selectedBookSlug)
        || localData.books.find(book =>
          normalizeBook(book.name) === normalizeBook(selectedNamePt) ||
          normalizeBook(book.nameEn) === normalizeBook(selectedNameEn)
        )
        || localData.books.find(book => normalizeBook(book.short) === normalizeBook(selectedAbbrevPt))
        || localData.books.find(book => normalizeBook(book.code) === normalizeBook(selectedAbbrevEn));
      const verses = localBook?.chapters[selectedChapter - 1];
      if (!localBook || !verses) {
        setCompareError('Não encontrei esse livro ou capítulo na ' + localShortName + '.');
        setCompareLoading(false);
        setCompareData(null);
        return;
      }
      setCompareData({
        version: compareVersion,
        book: localBook.code,
        bookName: localBook.name,
        chapter: selectedChapter,
        verse: 1,
        verseEnd: verses.length,
        text: verses.join(' '),
        verses
      });
      setCompareMeta({ reference: localBook.name + ' ' + selectedChapter, copyright: localData.copyright, shortName: localShortName });
      setCompareLoading(false);
      return;
    }
    const controller = new AbortController();
    setCompareLoading(true);
    setCompareError('');
    const url = BIBLE_API + '/' + encodeURIComponent(compareVersion) + '/' + encodeURIComponent(selectedBookSlug) + '/' + selectedChapter + '?locale=pt-br';
    fetch(url, { signal: controller.signal })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error?.message || 'Não foi possível carregar a segunda tradução.');
        return payload;
      })
      .then(payload => {
        setCompareData(payload.data as BiblePassageData);
        setCompareMeta(payload.meta ?? null);
      })
      .catch(error => {
        if (error.name !== 'AbortError') setCompareError(error.message || 'Erro ao comparar as traduções.');
      })
      .finally(() => { if (!controller.signal.aborted) setCompareLoading(false); });
    return () => controller.abort();
  }, [page, compareEnabled, booksLoaded, compareVersion, readerVersion, selectedBookSlug, selectedChapter, onbvData, onbvError, jfaalData, jfaalError, ntbbrData, ntbbrError, bpmData, bpmError, tbData, tbError, bibleBooks]);

  const shouldPulsePreachBorder = page === 'preach'
    && (preachVisualAlerts || preachPulseOnly)
    && timerRunning
    && secondsLeft > 0
    && secondsLeft <= 300;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('meu-pulpito-preach-border', page === 'preach');
    root.classList.toggle('meu-pulpito-preach-border-alert', shouldPulsePreachBorder);
    return () => {
      root.classList.remove('meu-pulpito-preach-border');
      root.classList.remove('meu-pulpito-preach-border-alert');
    };
  }, [page, shouldPulsePreachBorder]);

  useEffect(() => {
    if (!timerRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft(value => {
        if (value <= 1) { setTimerRunning(false); return 0; }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [timerRunning]);

  useEffect(() => {
    if (page !== 'preach' && page !== 'slides') return;
    const message = messages.find(item => item.id === activeMessageId);
    const topicCount = message?.topics.length ?? 0;
    const sectionCount = topicCount + 2;
    const slideCount = topicCount + 3;
    function handlePresentationKeys(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName))) return;
      if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault();
        if (page === 'slides') setSlideIndex(value => Math.min(Math.max(0, slideCount - 1), value + 1));
        else setSectionIndex(value => Math.min(Math.max(0, sectionCount - 1), value + 1));
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        if (page === 'slides') setSlideIndex(value => Math.max(0, value - 1));
        else setSectionIndex(value => Math.max(0, value - 1));
      } else if (page === 'preach' && event.code === 'Space') {
        event.preventDefault();
        setTimerRunning(value => value ? false : secondsLeft > 0);
      } else if (event.key === 'Home') {
        event.preventDefault();
        if (page === 'slides') setSlideIndex(0);
        else setSectionIndex(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        if (page === 'slides') setSlideIndex(Math.max(0, slideCount - 1));
        else setSectionIndex(Math.max(0, sectionCount - 1));
      }
    }
    window.addEventListener('keydown', handlePresentationKeys);
    return () => window.removeEventListener('keydown', handlePresentationKeys);
  }, [page, activeMessageId, messages, secondsLeft]);

  const activeMessage = messages.find(item => item.id === activeMessageId) ?? null;
  const filteredMessages = useMemo(() => messages.filter(item => {
    if (activeMessageFolder !== 'Todas' && (item.folder || 'Geral') !== activeMessageFolder) return false;
    const q = search.toLocaleLowerCase('pt-BR');
    return item.title.toLocaleLowerCase('pt-BR').includes(q) || item.reference.toLocaleLowerCase('pt-BR').includes(q);
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [messages, search, activeMessageFolder]);
  const upcomingEvents = useMemo(() => [...events].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), [events]);
  const studyThemes = useMemo(() => [...new Set(savedStudies.map(item => item.theme.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')), [savedStudies]);
  const studyBooks = useMemo(() => [...new Set(savedStudies.map(item => item.reference.trim().slice(0, item.reference.trim().lastIndexOf(' ')) || item.reference.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')), [savedStudies]);
  const filteredStudies = useMemo(() => savedStudies.filter(item => {
    const q = studySearch.trim().toLocaleLowerCase('pt-BR');
    const book = item.reference.trim().slice(0, item.reference.trim().lastIndexOf(' ')) || item.reference.trim();
    const matchesSearch = !q || [item.title, item.theme, item.reference, item.method].some(value => value.toLocaleLowerCase('pt-BR').includes(q));
    return matchesSearch && (studyThemeFilter === 'Todos' || item.theme === studyThemeFilter) && (studyBookFilter === 'Todos' || book === studyBookFilter);
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [savedStudies, studySearch, studyThemeFilter, studyBookFilter]);
  const isAdmin = authUser?.id === ADMIN_USER_ID;
  const selectedBibleInfo = BIBLE_VERSIONS.find(version => version.id === selectedBibleVersion) ?? BIBLE_VERSIONS[0];
  const readerVersionInfo = OPEN_BIBLE_VERSIONS.find(version => version.id === readerVersion) ?? OPEN_BIBLE_VERSIONS[0];
  const visibleBibleBooks = useMemo(() => readerVersionInfo.testament === 'new' ? bibleBooks.filter(book => book.testament === 'new') : bibleBooks, [bibleBooks, readerVersion]);
  const selectedBook = visibleBibleBooks.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug) ?? null;
  useEffect(() => {
    if (page !== 'bible' || !booksLoaded || visibleBibleBooks.length === 0) return;
    const selectedIsAvailable = visibleBibleBooks.some(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug);
    if (!selectedIsAvailable) {
      const firstAvailableBook = visibleBibleBooks[0];
      setSelectedBookSlug(firstAvailableBook.slug.en || firstAvailableBook.slug['pt-br']);
      setSelectedChapter(1);
      setFocusVerseStart(null);
      setFocusVerseEnd(null);
    }
  }, [page, booksLoaded, visibleBibleBooks, selectedBookSlug]);
  const chapterVerseItems = useMemo(() => {
    const all = chapterData?.verses ?? [];
    const firstVerse = chapterData?.verse ?? 1;
    const query = chapterSearch.trim().toLocaleLowerCase('pt-BR');
    return all.map((text, index) => ({ number: firstVerse + index, text }))
      .filter(item => !query || item.text.toLocaleLowerCase('pt-BR').includes(query));
  }, [chapterData, chapterSearch]);
  const dailyVerse = getDailyVerseForDate(dailyVerseDateKey);
  const accountName = displayName.trim() || 'Pregador';
  const accountInitials = accountName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'MP';
  const pageTitle: Record<Page, string> = {
    home: 'Painel inicial', dashboard: 'Painel do Pregador', messages: 'Minhas mensagens', editor: draft?.id && messages.some(m => m.id === draft.id) ? 'Editar mensagem' : 'Nova mensagem',
    bible: 'Bíblia e referências', favorites: 'Versículos favoritos', artstudio: 'Artes para pregação', studies: 'Estudos bíblicos', agenda: 'Agenda de pregações', history: 'Histórico de pregações', notes: 'Minhas anotações', settings: 'Configurações',
    preach: 'Modo pregação', slides: 'Apresentação', exports: 'Exportações e compartilhamento'
  };

  function openDailyVerseInReader() {
    setReferenceError('');
    setReferenceInput(dailyVerse.reference);
    setPendingFavoriteReference(dailyVerse.reference);
    setPage('bible');
  }

  function navigateToPage(nextPage: Page) {
    if (nextPage !== 'preach' && nextPage !== 'slides') stopProjectorSession();
    setPage(nextPage);
    if (nextPage === 'home') {
      window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    }
  }

  function openNewMessage() { setDraft(blankMessage()); setPage('editor'); }
  function openEditor(item: Message) { setDraft({ ...item, topics: item.topics.map(topic => ({ ...topic })) }); setPage('editor'); }
  function saveDraft() {
    if (!draft || !draft.title.trim()) return;
    draftRecoverySkipSaveRef.current = true;
    try { localStorage.removeItem(DRAFT_RECOVERY_KEY); } catch { /* a mensagem continua sendo salva na biblioteca */ }
    setRecoveredDraft(null);
    setDraftSaveStatus('idle');
    const saved = { ...draft, updatedAt: new Date().toISOString() };
    setMessages(current => current.some(item => item.id === saved.id) ? current.map(item => item.id === saved.id ? saved : item) : [saved, ...current]);
    setDraft(null);
    setPage('messages');
  }
  function updateDraft(patch: Partial<Message>) { setDraft(current => current ? { ...current, ...patch } : current); }
  function updateTopic(id: string, patch: Partial<Topic>) {
    setDraft(current => current ? { ...current, topics: current.topics.map(topic => topic.id === id ? { ...topic, ...patch } : topic) } : current);
  }
  function deleteMessage(id: string) {
    if (!window.confirm('Deseja excluir esta mensagem?')) return;
    setMessages(current => current.filter(item => item.id !== id));
    setEvents(current => current.map(event => event.messageId === id ? { ...event, messageId: '' } : event));
  }
  function beginPreaching(id: string) {
    const item = messages.find(message => message.id === id);
    if (!item) return;
    preachReferenceRequestRef.current += 1;
    previousPreachSectionIndexRef.current = 0;
    setActiveMessageId(id); setSectionIndex(0); setPreachReferenceVisible(false); setPreachReferenceText('');
    setPreachReferenceLabel(item.reference || ''); setPreachReferenceSourceId('main');
    setPreachReferenceLoading(false); setPreachReferenceError(''); setDuration(30); setSecondsLeft(30 * 60); setTimerRunning(false); setPage('preach');
  }
  function beginSlides(id: string) { setActiveMessageId(id); setSlideIndex(0); setPage('slides'); }
  function resetTimer(nextDuration = duration) { setTimerRunning(false); setDuration(nextDuration); setSecondsLeft(nextDuration * 60); setFiredTimerAlerts([]); }

  async function loadPreachReferenceText(referenceToLoad: string, versionToLoad = readerVersion) {
    if (!referenceToLoad.trim()) return;
    const requestId = ++preachReferenceRequestRef.current;
    setPreachReferenceLoading(true);
    setPreachReferenceError('');
    try {
      const pasted = referenceToLoad.trim().replace(/\s+/g, ' ');
      const referenceOnly = pasted.split(/\s+[—–]\s+/)[0].trim().replace(/[–—]/g, '-');
      const normalizedReference = referenceOnly.replace(
        /^(.+?)\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/,
        (_match, book, chapter, start, end) => book + ' ' + chapter + ':' + start + (end ? '-' + end : '')
      );
      const parsed = normalizedReference.match(/^(.+?)\s+(\d+)(?::(\d+)(?:-(\d+))?)?$/);
      if (!parsed) {
        // O campo do tópico também aceita o próprio texto do versículo, não apenas a referência.
        if (!/\d+\s*[:.,]\s*\d+/.test(referenceOnly)) {
          if (requestId === preachReferenceRequestRef.current) setPreachReferenceText(referenceToLoad.trim());
          return;
        }
        throw new Error('Não consegui identificar a referência. Use, por exemplo, João 3:16 ou Marcos 4:35-41.');
      }
      const [, bookQuery, chapterText, verseStartText, verseEndText] = parsed;
      const normalizeBook = (value: string) => normalizeBibleSearchText(value).replace(/[^a-z0-9]/g, '');
      const normalizedQuery = normalizeBook(bookQuery);
      const aliases: Record<string, string[]> = {
        joao: ['john'], salmos: ['psalms'], proverbios: ['proverbs'],
        apocalipse: ['revelation'], exodo: ['exodus']
      };
      const aliasSlugs = aliases[normalizedQuery] || [];
      const chapter = Number(chapterText);
      const verseStart = verseStartText ? Number(verseStartText) : null;
      const verseEnd = verseEndText ? Number(verseEndText) : verseStart;
      if (!Number.isInteger(chapter) || chapter < 1) throw new Error('Informe um capítulo bíblico válido.');
      if (verseStart !== null && (!Number.isInteger(verseStart) || verseStart < 1)) throw new Error('Informe um versículo inicial válido.');
      if (verseEnd !== null && (!Number.isInteger(verseEnd) || verseEnd < (verseStart ?? 1))) throw new Error('O intervalo de versículos informado não é válido.');

      const localVersion = OFFLINE_BIBLE_FILES.find(version => version.id === versionToLoad);
      let verseLines: string[] = [];
      if (localVersion) {
        const existingLocalData = versionToLoad === 'onbv' ? onbvData
          : versionToLoad === 'jfaal' ? jfaalData
          : versionToLoad === 'ntbbr' ? ntbbrData
          : versionToLoad === 'bpm' ? bpmData
          : versionToLoad === 'tb1917' ? tbData : null;
        let localData = existingLocalData;
        if (!localData) {
          const response = await fetchBibleAsset(import.meta.env.BASE_URL + 'data/' + localVersion.file);
          if (!response.ok) throw new Error('Não foi possível carregar a tradução bíblica selecionada.');
          localData = await response.json() as LocalBibleData;
        }
        const localBook = localData.books.find(book =>
          [book.name, book.nameEn, book.slug, book.short, book.code].some(alias => {
            const normalized = normalizeBook(alias);
            return normalized === normalizedQuery || aliasSlugs.includes(normalized);
          })
        );
        if (!localBook) throw new Error('Não encontrei esse livro na tradução selecionada.');
        const verses = localBook.chapters[chapter - 1];
        if (!verses?.length) throw new Error('Não encontrei esse capítulo na tradução selecionada.');
        const start = verseStart ?? 1;
        const end = verseEnd ?? verses.length;
        if (start < 1 || end < start || end > verses.length) throw new Error('A referência ultrapassa os versículos disponíveis neste capítulo.');
        verseLines = verses.slice(start - 1, end).map((text, index) => (start + index) + '. ' + text);
      } else {
        const responseBooks = bibleBooks.length
          ? bibleBooks
          : await fetchBibleAsset(BIBLE_API + '/books').then(async response => {
              if (!response.ok) throw new Error('Não foi possível carregar a lista de livros bíblicos.');
              const payload = await response.json();
              const loadedBooks = Array.isArray(payload.data) ? payload.data as BibleBook[] : [];
              if (!loadedBooks.length) throw new Error('A lista de livros bíblicos está vazia.');
              setBibleBooks(loadedBooks);
              setBooksLoaded(true);
              return loadedBooks;
            });
        const book = responseBooks.find(item =>
          [...Object.values(item.name), ...Object.values(item.slug), ...Object.values(item.abbrev)]
            .some(alias => normalizeBook(alias) === normalizedQuery)
        ) || responseBooks.find(item =>
          aliasSlugs.includes(item.slug.en) || aliasSlugs.includes(item.slug['pt-br'])
        );
        if (!book) throw new Error('Não encontrei esse livro na tradução selecionada.');
        if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) throw new Error('O capítulo informado não existe neste livro.');
        const versionInfo = OPEN_BIBLE_VERSIONS.find(version => version.id === versionToLoad);
        if (versionInfo?.testament === 'new' && book.testament === 'old') throw new Error('A tradução selecionada contém somente o Novo Testamento.');
        const response = await fetchBibleAsset(BIBLE_API + '/' + encodeURIComponent(versionToLoad) + '/' +
          encodeURIComponent(book.slug.en || book.slug['pt-br']) + '/' + chapter + '?locale=pt-br');
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error?.message || 'Não foi possível carregar o texto bíblico.');
        const data = payload.data as BiblePassageData;
        const verses = data.verses || [];
        const firstVerse = data.verse || 1;
        const start = verseStart ?? firstVerse;
        const end = verseEnd ?? (verses.length ? firstVerse + verses.length - 1 : data.verseEnd);
        if (verses.length) {
          verseLines = verses.map((text, index) => ({ number: firstVerse + index, text }))
            .filter(item => item.number >= start && item.number <= end)
            .map(item => item.number + '. ' + item.text);
        } else if (data.text) {
          verseLines = [data.text];
        }
      }
      if (!verseLines.length) throw new Error('O texto completo desta referência não está disponível na tradução selecionada.');
      if (requestId === preachReferenceRequestRef.current) setPreachReferenceText(verseLines.join('\n'));
    } catch (error) {
      if (requestId === preachReferenceRequestRef.current) {
        setPreachReferenceText('');
        setPreachReferenceError(error instanceof Error ? error.message : 'Não foi possível carregar o texto bíblico.');
      }
    } finally {
      if (requestId === preachReferenceRequestRef.current) setPreachReferenceLoading(false);
    }
  }

  async function togglePreachReference(referenceToLoad: string, sourceId: string) {
    if (preachReferenceVisible && preachReferenceSourceId === sourceId) {
      preachReferenceRequestRef.current += 1;
      setPreachReferenceVisible(false);
      setPreachReferenceLoading(false);
      return;
    }
    setPreachReferenceVisible(true);
    setPreachReferenceLabel(referenceToLoad);
    setPreachReferenceVerseIndex(0);
    setPreachReferenceSourceId(sourceId);
    setPreachReferenceText('');
    setPreachReferenceError('');
    await loadPreachReferenceText(referenceToLoad);
  }

  function changePreachReferenceVersion(versionId: string) {
    if (versionId === readerVersion || !OPEN_BIBLE_VERSIONS.some(version => version.id === versionId)) return;
    setReaderVersion(versionId);
    setPreachReferenceVerseIndex(0);
    setPreachReferenceText('');
    if (preachReferenceVisible && preachReferenceLabel.trim()) {
      void loadPreachReferenceText(preachReferenceLabel, versionId);
    }
  }


  async function submitAccessRequest() {
    if (accessName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accessEmail.trim()) || accessPhone.replace(/\D/g, '').length < 10) {
      setAccessError('Informe seu nome, um e-mail válido e um celular/WhatsApp com DDD.');
      return;
    }
    setAccessSending(true); setAccessError(''); setAccessNotice('');
    const { error } = await supabase.from('access_requests').insert({
      full_name: accessName.trim(), email: accessEmail.trim().toLowerCase(), phone: accessPhone.replace(/\D/g, ''),
      device: accessDevice.trim() || 'Não informado', message: accessMessage.trim(), status: 'pending'
    });
    setAccessSending(false);
    if (error) { console.error('Meu Púlpito access request insert failed:', error); setAccessError('Não foi possível enviar a solicitação: ' + error.message + (error.code ? ' (código ' + error.code + ')' : '')); return; }
    setAccessNotice('Solicitação enviada! O administrador analisará seu pedido.');
    setAccessName(''); setAccessEmail(''); setAccessPhone(''); setAccessDevice(''); setAccessMessage("Olá! Tenho interesse em adquirir o Meu Púlpito. Gostaria de receber informações sobre valores, acesso e funcionamento.");
  }

  async function loadAccessRequests() {
    if (authUser?.id !== ADMIN_USER_ID) return;
    setAccessLoading(true);
    const { data, error } = await supabase.from('access_requests').select('*').neq('status', 'deleted').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
    setAccessLoading(false);
    if (error) { setAccessError('Não foi possível carregar os pedidos. Confira a configuração do banco.'); return; }
    setAccessRequests((data || []) as AccessRequest[]);
  }

  async function loadTrialHistory() {
    if (authUser?.id !== ADMIN_USER_ID) return;
    setTrialHistoryLoading(true);
    const { data, error } = await supabase.rpc('admin_list_trial_extensions');
    setTrialHistoryLoading(false);
    if (error) { setAccessError('Falha ao consultar o histórico comercial: ' + error.message + (error.code ? ' (código ' + error.code + ')' : '')); return; }
    setTrialHistory((data || []) as typeof trialHistory);
  }

  async function loadCommercialSettings() {
    if (authUser?.id !== ADMIN_USER_ID) return;
    setCommercialSettingsLoading(true);
    setCommercialSettingsError('');
    const { data, error } = await supabase.rpc('admin_get_commercial_settings');
    setCommercialSettingsLoading(false);
    if (error) {
      setCommercialSettingsError('Não foi possível carregar as configurações comerciais: ' + error.message);
      setCommercialSettingsNotice('');
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      setCommercialSettingsNotice('A conexão funcionou, mas ainda não há configurações salvas. Preencha os campos e clique em “Salvar configurações comerciais”.');
      return;
    }
    setMonthlyPrice(row.monthly_price == null ? '' : String(row.monthly_price));
    setAnnualPrice(row.annual_price == null ? '' : String(row.annual_price));
    setLifetimePrice(row.lifetime_price == null ? '' : String(row.lifetime_price));
    const selectedPlanPrice = paymentPlan === 'monthly' ? row.monthly_price : paymentPlan === 'annual' ? row.annual_price : row.lifetime_price;
    setPaymentAmount(selectedPlanPrice == null ? '' : String(selectedPlanPrice));
    setPixKey(row.pix_key || '');
    setPixKeyType(row.pix_key_type || '');
    setPixReceiverName(row.pix_receiver_name || '');
    const hasSavedValues = row.monthly_price != null || row.annual_price != null || row.lifetime_price != null || Boolean(row.pix_key || row.pix_receiver_name);
    setCommercialSettingsNotice(hasSavedValues
      ? 'Configurações comerciais carregadas com sucesso.'
      : 'A conexão funcionou, mas ainda não há preços ou chave PIX cadastrados. Preencha os campos e clique em “Salvar configurações comerciais”.');
  }

  async function saveCommercialSettings() {
    if (authUser?.id !== ADMIN_USER_ID) return;
    const parsePrice = (value: string) => {
      if (!value.trim()) return null;
      const parsed = Number(value.replace(',', '.'));
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : NaN;
    };
    const monthly = parsePrice(monthlyPrice), annual = parsePrice(annualPrice), lifetime = parsePrice(lifetimePrice);
    if ([monthly, annual, lifetime].some(value => typeof value === 'number' && (!Number.isFinite(value) || value > 999999))) {
      setCommercialSettingsError('Informe valores válidos entre R$ 0,00 e R$ 999.999,00.'); return;
    }
    setCommercialSettingsSaving(true); setCommercialSettingsError(''); setCommercialSettingsNotice('');
    const { error } = await supabase.rpc('admin_save_commercial_settings', {
      p_monthly_price: monthly, p_annual_price: annual, p_lifetime_price: lifetime,
      p_pix_key: pixKey, p_pix_key_type: pixKeyType, p_pix_receiver_name: pixReceiverName
    });
    setCommercialSettingsSaving(false);
    if (error) { setCommercialSettingsError('Não foi possível salvar. Confira se a migração 010 foi executada. ' + error.message); return; }
    setCommercialSettingsNotice('Configurações comerciais salvas com segurança.');
  }

  async function loadCommercialPayments() {
    if (authUser?.id !== ADMIN_USER_ID) return;
    // Also refresh plan prices so the selected plan always fills the amount field.
    await loadCommercialSettings();
    setCommercialPaymentsLoading(true); setCommercialPaymentsError(''); setCommercialPaymentsNotice('');
    const [{ data, error }, { data: summaryData, error: summaryError }] = await Promise.all([
      supabase.rpc('admin_list_commercial_payments'),
      supabase.rpc('admin_get_commercial_summary')
    ]);
    setCommercialPaymentsLoading(false);
    if (error) { setCommercialPaymentsError('Não foi possível carregar pagamentos. Confira a migração 012. ' + error.message); return; }
    if (summaryError) { setCommercialPaymentsError('Não foi possível carregar o resumo financeiro. Execute a migração 013 no Supabase de testes. ' + summaryError.message); return; }
    setCommercialPayments((data || []) as CommercialPayment[]);
    const summary = Array.isArray(summaryData) ? summaryData[0] : summaryData;
    setCommercialSummary(summary ? summary as CommercialSummary : null);
    setCommercialPaymentsNotice('Resumo financeiro e registros atualizados.');
  }

  async function loadCommercialReport() {
    if (authUser?.id !== ADMIN_USER_ID) return;
    setCommercialReportLoading(true); setCommercialReportError(''); setCommercialReportNotice('');
    const [detailResult, annualResult] = await Promise.all([
      supabase.rpc('admin_commercial_report', {
        p_year: commercialReportYear === 'all' ? null : Number(commercialReportYear),
        p_month: commercialReportMonth === 'all' ? null : Number(commercialReportMonth)
      }),
      supabase.rpc('admin_commercial_report', {
        p_year: commercialReportYear === 'all' ? null : Number(commercialReportYear),
        p_month: null
      })
    ]);
    setCommercialReportLoading(false);
    const reportError = detailResult.error ?? annualResult.error;
    if (reportError) {
      setCommercialReportError('Não foi possível gerar o relatório. Confira a migração 014 no Supabase de testes. ' + reportError.message);
      return;
    }
    setCommercialReportRows((detailResult.data || []) as CommercialReportRow[]);
    setCommercialAnnualRows((annualResult.data || []) as CommercialReportRow[]);
    setCommercialReportNotice('Relatório atualizado com ' + (detailResult.data || []).length + ' registro(s).');
  }

  function exportCommercialReportCsv() {
    const headers = ['Data','Cliente','E-mail','Plano','Valor','Meio','Situação','Observação'];
    const rows = commercialReportRows.map(item => [
      new Date(item.report_date + 'T12:00:00').toLocaleDateString('pt-BR'), item.customer_name, item.customer_email,
      item.plan_type === 'monthly' ? 'Mensal' : item.plan_type === 'annual' ? 'Anual' : 'Vitalício',
      Number(item.amount).toFixed(2).replace('.', ','), item.payment_method,
      item.status === 'confirmed' ? 'Confirmado' : item.status === 'pending' ? 'Pendente' : 'Cancelado', item.notes || ''
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(value => '"' + String(value).replace(/"/g, '""') + '"').join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = 'relatorio-financeiro-meu-pulpito.csv';
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  }

  function printCommercialReport() {
    const popup = window.open('', '_blank', 'width=1000,height=750');
    if (!popup) { setCommercialReportError('O navegador bloqueou a janela do relatório. Permita pop-ups para imprimir em PDF.'); return; }
    const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => char === '&' ? '&amp;' : char === '<' ? '&lt;' : char === '>' ? '&gt;' : char === '"' ? '&quot;' : '&#39;');
    const rows = commercialReportRows.map(item => '<tr><td>' + escapeHtml(new Date(item.report_date + 'T12:00:00').toLocaleDateString('pt-BR')) + '</td><td>' + escapeHtml(item.customer_name) + '<br><small>' + escapeHtml(item.customer_email) + '</small></td><td>' + (item.plan_type === 'monthly' ? 'Mensal' : item.plan_type === 'annual' ? 'Anual' : 'Vitalício') + '</td><td>R$ ' + Number(item.amount).toLocaleString('pt-BR',{minimumFractionDigits:2}) + '</td><td>' + (item.status === 'confirmed' ? 'Confirmado' : item.status === 'pending' ? 'Pendente' : 'Cancelado') + '</td><td>' + escapeHtml(item.notes || '') + '</td></tr>').join('');
    const received = commercialReportRows.filter(item => item.status === 'confirmed').reduce((sum,item) => sum + Number(item.amount), 0);
    popup.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório financeiro - MEU PÚLPITO</title><style>body{font:14px Arial,sans-serif;color:#222;padding:28px}h1{margin-bottom:4px}p{color:#555}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{border:1px solid #ccc;padding:8px;text-align:left}th{background:#eee}.total{font-size:18px;font-weight:bold;margin-top:20px}@media print{button{display:none}}</style></head><body><h1>MEU PÚLPITO — Relatório financeiro</h1><p>Período: ' + escapeHtml(commercialReportMonth === 'all' ? 'Ano inteiro' : String(commercialReportMonth).padStart(2,'0')) + '/' + escapeHtml(commercialReportYear) + ' · Gerado em ' + escapeHtml(new Date().toLocaleString('pt-BR')) + '</p><div class="total">Total recebido: R$ ' + received.toLocaleString('pt-BR',{minimumFractionDigits:2}) + '</div><p>Registros: ' + commercialReportRows.length + ' · Confirmados: ' + commercialReportRows.filter(item => item.status === 'confirmed').length + ' · Pendentes: ' + commercialReportRows.filter(item => item.status === 'pending').length + ' · Cancelados: ' + commercialReportRows.filter(item => item.status === 'cancelled').length + '</p><table><thead><tr><th>Data</th><th>Cliente</th><th>Plano</th><th>Valor</th><th>Situação</th><th>Observação</th></tr></thead><tbody>' + (rows || '<tr><td colspan="6">Nenhum registro no período.</td></tr>') + '</tbody></table><p style="margin-top:28px">MEU PÚLPITO · Relatório administrativo</p><script>window.onload=()=>window.print();</script></body></html>');
    popup.document.close();
  }

  async function createCommercialPayment() {
    if (authUser?.id !== ADMIN_USER_ID) return;
    const amount = Number(paymentAmount.replace(',', '.'));
    if (!paymentRequestId || !Number.isFinite(amount) || amount <= 0) {
      setCommercialPaymentsError('Selecione um cliente e informe um valor válido.');
      return;
    }
    setCommercialPaymentsSaving(true); setCommercialPaymentsError(''); setCommercialPaymentsNotice('');
    const { error } = await supabase.rpc('admin_create_commercial_payment', {
      p_access_request_id: Number(paymentRequestId), p_plan_type: paymentPlan,
      p_amount: amount, p_notes: paymentNotes
    });
    setCommercialPaymentsSaving(false);
    if (error) { setCommercialPaymentsError('Não foi possível registrar o pagamento: ' + error.message); return; }
    setPaymentNotes('');
    setCommercialPaymentsNotice('Pagamento registrado como pendente. Confirme somente depois de verificar o recebimento no banco.');
    await loadCommercialPayments();
  }

  async function confirmCommercialPayment(payment: CommercialPayment) {
    if (authUser?.id !== ADMIN_USER_ID || payment.status !== 'pending') return;
    if (!window.confirm('Confirma que recebeu R$ ' + Number(payment.amount).toLocaleString('pt-BR', {minimumFractionDigits:2}) + ' de ' + payment.customer_name + ' via PIX? O acesso será atualizado conforme o plano.')) return;
    setCommercialPaymentsError(''); setCommercialPaymentsNotice('');
    const { error } = await supabase.rpc('admin_confirm_commercial_payment', { p_payment_id: payment.payment_id });
    if (error) { setCommercialPaymentsError('Não foi possível confirmar o pagamento: ' + error.message); return; }
    setCommercialPaymentsNotice('Pagamento confirmado e acesso atualizado.');
    await Promise.all([loadCommercialPayments(), loadAccessRequests()]);
  }

  async function reviewAccessRequest(id: number, status: 'approved' | 'rejected' | 'suspended') {
    if (authUser?.id !== ADMIN_USER_ID) return;
    setAccessError('');
    const { data, error } = await supabase.rpc('admin_review_access_request', { target_request_id: id, new_status: status });
    if (error || !data) { await loadAccessRequests(); setAccessError('Não foi possível atualizar esta solicitação. Confira se a migração comercial foi executada no banco de testes.'); return; }
    await loadAccessRequests();
  }

  async function extendTrial(request: AccessRequest, days: number) {
    if (authUser?.id !== ADMIN_USER_ID || days < 1 || days > 365) return;
    setAccessError('');
    const { error } = await supabase.rpc('admin_extend_trial', { target_request_id: request.id, days_to_add: days });
    if (error) { setAccessError('Não foi possível prorrogar o período. Confira se as migrações comerciais foram executadas no banco de testes.'); return; }
    await loadAccessRequests();
  }

  async function excludeAccessRequest(request: AccessRequest) {
    if (authUser?.id !== ADMIN_USER_ID || request.email.trim().toLowerCase() === ADMIN_EMAIL) return;
    if (!window.confirm(`Remover o acesso de ${request.full_name} (${request.email})? Os dados e backups serão preservados.`)) return;
    setAccessError('');
    const { data, error } = await supabase.rpc('exclude_user_access', { target_request_id: request.id });
    if (error || !data) { setAccessError('Não foi possível remover o acesso. Atualize a lista e tente novamente.'); return; }
    await loadAccessRequests();
  }

  async function signUpWithEmail() {
    if (!accessName.trim()) {
      setAuthError('Informe seu nome completo no campo acima antes de criar a conta.');
      return;
    }
    if (!authEmail.trim() || authPassword.length < 8) {
      setAuthError('Informe um e-mail válido e uma senha com pelo menos 8 caracteres.');
      return;
    }
    setAuthBusy(true); setAuthError(''); setAuthNotice('');
    const { data, error } = await supabase.auth.signUp({
      email: authEmail.trim(),
      password: authPassword,
      options: { data: { full_name: accessName.trim() }, emailRedirectTo: window.location.origin + import.meta.env.BASE_URL }
    });
    setAuthBusy(false);
    if (error) { setAuthError(error.message); return; }
    if (data.session) {
      setDisplayName(accessName.trim());
      setAuthNotice('Conta criada! Sua biblioteca será sincronizada.');
    } else {
      setAuthNotice('Cadastro iniciado! Confira seu e-mail para confirmar a conta e depois entre no Meu Púlpito.');
    }
  }

  async function saveDisplayName() {
    if (!authUser) return;
    const name = displayName.trim();
    if (name.length < 2) { setProfileNameError('Digite seu nome para exibi-lo no aplicativo.'); return; }
    setProfileNameError('');
    setProfileNameNotice('Salvando nome...');
    const { error } = await supabase.auth.updateUser({ data: { full_name: name } });
    if (error) { setProfileNameNotice(''); setProfileNameError('Não foi possível salvar o nome: ' + error.message); return; }
    localStorage.setItem('meu-pulpito-display-name-' + authUser.id, name);
    setDisplayName(name);
    setProfileNameNotice('Nome atualizado com sucesso.');
  }

  async function signInWithEmail() {
    if (!authEmail.trim() || !authPassword) {
      setAuthError('Informe seu e-mail e sua senha.');
      return;
    }
    setAuthBusy(true); setAuthError(''); setAuthNotice('');
    const { error } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
    setAuthBusy(false);
    if (error) setAuthError(error.message);
    else setAuthNotice('Login realizado. Preparando sua biblioteca...');
  }

  async function resendSignupConfirmation() {
    if (!authEmail.trim()) {
      setAuthError('Digite o e-mail usado no cadastro.');
      return;
    }
    setAuthBusy(true); setAuthError(''); setAuthNotice('');
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: authEmail.trim(),
      options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL }
    });
    setAuthBusy(false);
    if (error) setAuthError(error.message);
    else setAuthNotice('Se houver um cadastro pendente para esse e-mail, enviaremos uma nova confirmação. Verifique também o spam.');
  }

  async function sendPasswordReset() {
    if (!authEmail.trim()) {
      setAuthError('Digite seu e-mail para receber o link de recuperação.');
      return;
    }
    setAuthBusy(true); setAuthError(''); setAuthNotice('');
    const { error } = await supabase.auth.resetPasswordForEmail(authEmail.trim(), {
      redirectTo: window.location.origin + window.location.pathname
    });
    setAuthBusy(false);
    if (error) setAuthError(error.message);
    else setAuthNotice('Se o endereço estiver cadastrado, você receberá um link para redefinir a senha. Por segurança, o link terá validade de 1 hora; se expirar, solicite outro. Verifique também a caixa de spam.');
  }


  async function saveNewPassword() {
    if (newPassword.length < 8) { setAuthError('A nova senha precisa ter pelo menos 8 caracteres.'); return; }
    setAuthBusy(true); setAuthError(''); setAuthNotice('');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setAuthBusy(false);
    if (error) { setAuthError(error.message); return; }
    setNewPassword(''); setRecoveryMode(false);
    setAuthNotice('Senha alterada com sucesso! Agora você já pode entrar com a nova senha.');
  }

  async function signOutCloud() {
    setAuthBusy(true);
    const { error } = await supabase.auth.signOut();
    setAuthBusy(false);
    if (error) setAuthError(error.message);
    else { setAuthNotice('Você saiu da conta. Seus dados locais permanecem neste dispositivo.'); setSyncReady(false); }
  }

  function exportBackup() {
    const data = { app: 'Meu Púlpito', version: 1, exportedAt: new Date().toISOString(), messages, events, notes, verses, favoriteVerses, favoriteFolders, studies: savedStudies };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'meu-pulpito-backup.json'; link.click();
    URL.revokeObjectURL(url);
  }

  function buildMessagePdf(items: Message[]) {
    const sourceLines: string[] = [];
    items.forEach((item, index) => {
      if (index) sourceLines.push('', '', '------------------------------------------------------------', '');
      sourceLines.push(item.title || 'Mensagem sem título', item.reference || 'Sem referência bíblica', '');
      sourceLines.push('INTRODUÇÃO', item.introduction || '', '');
      item.topics.forEach((topic, i) => {
        sourceLines.push('TÓPICO ' + (i + 1) + ': ' + (topic.title || ''), topic.verse || '', topic.explanation || '');
        if (topic.application) sourceLines.push('Aplicação: ' + topic.application);
        if (topic.illustration) sourceLines.push('Ilustração: ' + topic.illustration);
        sourceLines.push('');
      });
      sourceLines.push('CONCLUSÃO', item.conclusion || '');
      if (item.notes?.trim()) sourceLines.push('', 'NOTAS PARTICULARES', item.notes);
    });
    const wrapped: string[] = [];
    sourceLines.forEach(line => {
      const words = line.split(/\s+/);
      let current = '';
      words.forEach(word => {
        if (!word) return;
        if (current && (current + ' ' + word).length > 88) {
          wrapped.push(current); current = word;
        } else current = current ? current + ' ' + word : word;
      });
      wrapped.push(current);
    });
    const pages: string[][] = [];
    for (let i = 0; i < wrapped.length; i += 48) pages.push(wrapped.slice(i, i + 48));
    if (!pages.length) pages.push(['Meu Púlpito']);
    const pdfEscape = (value: string) => {
      let result = '';
      for (const char of value) {
        const code = char.codePointAt(0) || 63;
        let byte = code;
        if (code > 255) {
          const cp1252: Record<number, number> = {8364:128,8218:130,402:131,8222:132,8230:133,8224:134,8225:135,710:136,8240:137,352:138,8249:139,338:140,381:142,8216:145,8217:146,8220:147,8221:148,8226:149,8211:150,8212:151,732:152,8482:153,353:154,8250:155,339:156,382:158,376:159};
          byte = cp1252[code] || 63;
        }
        if (byte === 40 || byte === 41 || byte === 92) result += '\\' + String.fromCharCode(byte);
        else if (byte < 32 || byte > 126) result += '\\' + byte.toString(8).padStart(3, '0');
        else result += String.fromCharCode(byte);
      }
      return result;
    };
    const objects: string[] = [];
    const pageIds = pages.map((_, i) => 4 + i * 2);
    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[2] = '<< /Type /Pages /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>';
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    pages.forEach((lines, i) => {
      const pageId = 4 + i * 2;
      const contentId = pageId + 1;
      const commands = ['BT', '/F1 10 Tf', '50 790 Td', '14 TL'];
      lines.forEach(line => commands.push('(' + pdfEscape(line) + ') Tj', 'T*'));
      commands.push('ET');
      const stream = commands.join('\n');
      objects[pageId] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + contentId + ' 0 R >>';
      objects[contentId] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
    });
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 1; i < objects.length; i++) {
      offsets[i] = pdf.length;
      pdf += i + ' 0 obj\n' + objects[i] + '\nendobj\n';
    }
    const xref = pdf.length;
    pdf += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n';
    for (let i = 1; i < objects.length; i++) pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    pdf += 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    return new Blob([new TextEncoder().encode(pdf)], { type: 'application/pdf' });
  }
  function downloadMessagePdf(item: Message) {
    const blob = buildMessagePdf([item]);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = (item.title || 'mensagem').replace(/[^a-z0-9]+/gi, '-') + '.pdf'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  async function shareMessagePdfWhatsApp(item: Message) {
    const blob = buildMessagePdf([item]);
    const file = new File([blob], (item.title || 'mensagem') + '.pdf', { type: 'application/pdf' });
    const text = 'Mensagem: ' + (item.title || 'Mensagem') + (item.reference ? ' — ' + item.reference : '');
    try {
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: item.title || 'Meu Púlpito', text });
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
    downloadMessagePdf(item);
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
    window.alert('O PDF foi baixado. No WhatsApp, abra a conversa e anexe o arquivo PDF baixado.');
  }
  function downloadAllMessagesPdf() {
    if (!messages.length) { window.alert('Ainda não há mensagens para exportar.'); return; }
    const blob = buildMessagePdf(messages);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'meu-pulpito-biblioteca.pdf'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  async function shareAllMessagesPdfWhatsApp() {
    if (!messages.length) { window.alert('Ainda não há mensagens para compartilhar.'); return; }
    const blob = buildMessagePdf(messages);
    const file = new File([blob], 'meu-pulpito-biblioteca.pdf', { type: 'application/pdf' });
    try {
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Biblioteca Meu Púlpito', text: 'Biblioteca de mensagens do Meu Púlpito' });
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
    downloadAllMessagesPdf();
    window.open('https://wa.me/?text=' + encodeURIComponent('Minha biblioteca de mensagens do Meu Púlpito está em PDF.'), '_blank', 'noopener,noreferrer');
    window.alert('O PDF da biblioteca foi baixado. No WhatsApp, abra a conversa e anexe o arquivo PDF baixado.');
  }

  function exportMessageFile(item: Message) {
    const data = { app: 'Meu Púlpito', kind: 'message', version: 1, exportedAt: new Date().toISOString(), message: item };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/vnd.meupulpito.message+json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = (item.title || 'pregacao').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/^-|-$/g, '').toLowerCase() + '.meupulpito.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function importMessageFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const candidate = data?.kind === 'message' ? data.message : data?.message;
      if (data?.app !== 'Meu Púlpito' || !candidate || typeof candidate.title !== 'string' || !Array.isArray(candidate.topics)) {
        throw new Error('Arquivo de pregação inválido.');
      }
      const imported: Message = {
        id: makeId(),
        title: candidate.title,
        reference: typeof candidate.reference === 'string' ? candidate.reference : '',
        date: typeof candidate.date === 'string' ? candidate.date : today(),
        category: typeof candidate.category === 'string' ? candidate.category : 'Sermão',
        folder: typeof candidate.folder === 'string' ? candidate.folder : 'Geral',
        introduction: typeof candidate.introduction === 'string' ? candidate.introduction : '',
        topics: candidate.topics.map((topic: Partial<Topic>) => ({
          id: makeId(),
          title: typeof topic.title === 'string' ? topic.title : '',
          verse: typeof topic.verse === 'string' ? topic.verse : '',
          explanation: typeof topic.explanation === 'string' ? topic.explanation : '',
          application: typeof topic.application === 'string' ? topic.application : '',
          illustration: typeof topic.illustration === 'string' ? topic.illustration : ''
        })),
        conclusion: typeof candidate.conclusion === 'string' ? candidate.conclusion : '',
        notes: typeof candidate.notes === 'string' ? candidate.notes : '',
        updatedAt: new Date().toISOString()
      };
      if (!imported.topics.length) imported.topics = [blankTopic()];
      setMessages(current => [imported, ...current]);
      setMessageFolders(current => current.includes(imported.folder || 'Geral') ? current : [...current, imported.folder || 'Geral']);
      setActiveMessageFolder('Todas');
      setActiveMessageId('');
      setPage('messages');
      window.alert('Pregação importada para sua biblioteca com sucesso!');
    } catch {
      window.alert('Não foi possível importar. Escolha um arquivo de pregação exportado pelo Meu Púlpito.');
    }
    event.target.value = '';
  }

  function exportMessageWord(item: Message) {
    const esc = (v: string) => v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const body = '<h1>'+esc(item.title)+'</h1><p><b>'+esc(item.reference)+'</b></p><h2>Introdução</h2><p>'+esc(item.introduction)+'</p>' + item.topics.map((t,i)=>'<h2>Tópico '+(i+1)+': '+esc(t.title)+'</h2><p><b>'+esc(t.verse)+'</b></p><p>'+esc(t.explanation)+'</p><h3>Aplicação</h3><p>'+esc(t.application)+'</p><h3>Ilustração</h3><p>'+esc(t.illustration)+'</p>').join('') + '<h2>Conclusão</h2><p>'+esc(item.conclusion)+'</p><h2>Notas particulares</h2><p>'+esc(item.notes)+'</p>';
    const url=URL.createObjectURL(new Blob(['<!doctype html><html><head><meta charset="utf-8"></head><body>'+body+'</body></html>'],{type:'application/msword'}));
    const a=document.createElement('a');a.href=url;a.download=(item.title||'mensagem')+'.doc';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function printMessage(item: Message) {
    const esc=(v: string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const content=[item.title,item.reference,'INTRODUÇÃO',item.introduction,...item.topics.flatMap((t,i)=>['TÓPICO '+(i+1)+' — '+t.title,t.verse,t.explanation,'Aplicação: '+t.application,'Ilustração: '+t.illustration]),'CONCLUSÃO',item.conclusion,'NOTAS PARTICULARES',item.notes].filter(Boolean).join(String.fromCharCode(10,10));
    const w=window.open('','_blank');if(!w){window.alert('Permita janelas pop-up para imprimir.');return;}
    w.document.write('<html><head><meta charset="utf-8"><style>body{font:12pt Arial;white-space:pre-wrap;line-height:1.5;margin:18mm}@page{size:A4;margin:18mm}</style></head><body>'+esc(content)+'<script>window.onload=()=>window.print()<\\/script></body></html>');w.document.close();
  }
  function shareMessageWhatsApp(item: Message) {
    const content=[item.title,item.reference,'',item.introduction,...item.topics.flatMap((t,i)=>['','Tópico '+(i+1)+' — '+t.title,t.verse,t.explanation,t.application,t.illustration]),'',item.conclusion].filter(Boolean).join(String.fromCharCode(10));
    window.open('https://wa.me/?text='+encodeURIComponent(content),'_blank','noopener,noreferrer');
  }
  function printAllMessages() {
    if(!messages.length){window.alert('Ainda não há mensagens para imprimir.');return;}
    const w=window.open('','_blank');if(!w){window.alert('Permita janelas pop-up para imprimir.');return;}
    const esc=(v: string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const body=messages.map(item=>'<section><h1>'+esc(item.title)+'</h1><p>'+esc(item.reference)+'</p><pre>'+esc([item.introduction,...item.topics.map(t=>t.title+' '+t.verse+' '+t.explanation+' '+t.application),item.conclusion,item.notes].filter(Boolean).join(' | '))+'</pre></section>').join('');
    w.document.write('<html><head><meta charset="utf-8"><style>body{font:12pt Arial;margin:18mm}pre{white-space:pre-wrap;font:inherit}section{page-break-after:always}@page{size:A4;margin:18mm}</style></head><body>'+body+'<script>window.onload=()=>window.print()<\\/script></body></html>');w.document.close();
  }
  function renderExports() {
    return <div className="page-stack"><section className="welcome-strip"><div className="welcome-strip-icon"><Download size={28}/></div><div><h3>Exportar e compartilhar</h3><p>Exporte mensagens em Word, imprima em A4 ou envie pelo WhatsApp.</p></div></section><section className="panel form-panel"><h3>Biblioteca completa · {messages.length} mensagens</h3><div className="settings-actions"><Button onClick={downloadAllMessagesPdf} disabled={!messages.length}><Download size={16}/> Baixar biblioteca em PDF</Button><Button variant="secondary" onClick={shareAllMessagesPdfWhatsApp} disabled={!messages.length}><MessageCircle size={16}/> Enviar PDF pelo WhatsApp</Button><Button variant="secondary" onClick={printAllMessages} disabled={!messages.length}><Printer size={16}/> Imprimir biblioteca</Button></div><p className="muted">Na janela de impressão, escolha Salvar como PDF para criar um único arquivo.</p></section><section className="panel form-panel"><h3>Transferir pregação entre aparelhos</h3><p className="muted">Importe um arquivo de pregação do Meu Púlpito. A mensagem será adicionada à biblioteca sem apagar as que já existem.</p><label className="button button-secondary file-button"><Upload size={16}/> Importar pregação<input type="file" accept=".json,.meupulpito.json,application/json" onChange={importMessageFile}/></label></section><section className="panel form-panel"><h3>Mensagens individuais</h3>{messages.map(item=><div className="backup-history-item" key={item.id}><div className="backup-history-info"><strong>{item.title||'Mensagem sem título'}</strong><small>{item.reference}</small></div><div className="settings-actions"><Button variant="secondary" onClick={()=>exportMessageWord(item)}>Word</Button><Button variant="secondary" onClick={()=>downloadMessagePdf(item)}><Download size={14}/> Baixar PDF</Button><Button variant="secondary" onClick={()=>shareMessagePdfWhatsApp(item)}><MessageCircle size={14}/> WhatsApp PDF</Button><Button variant="secondary" onClick={()=>printMessage(item)}>Imprimir</Button></div></div>)}</section></div>;
  }
  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.messages)) throw new Error('Arquivo inválido');
      setMessages(data.messages); setEvents(Array.isArray(data.events) ? data.events : []);
      setNotes(Array.isArray(data.notes) ? data.notes : []); setVerses(Array.isArray(data.verses) ? data.verses : []); setFavoriteVerses(Array.isArray(data.favoriteVerses) ? data.favoriteVerses : []); setFavoriteFolders(Array.isArray(data.favoriteFolders) && data.favoriteFolders.length ? data.favoriteFolders : ['Geral', 'Pregações', 'Fé', 'Família', 'Oração', 'Salvação']); setSavedStudies(Array.isArray(data.studies) ? data.studies : []);
      window.alert('Backup restaurado com sucesso.');
    } catch { window.alert('Não foi possível ler esse backup.'); }
    event.target.value = '';
  }
  function addEvent() {
    if (!eventTitle.trim() || !eventDate) return;
    setEvents(current => [...current, { id: makeId(), title: eventTitle.trim(), date: eventDate, time: eventTime, place: eventPlace, messageId: eventMessageId }]);
    setEventTitle(''); setEventTime(''); setEventPlace(''); setEventMessageId('');
  }
  function addNote() {
    if (!noteTitle.trim() && !noteContent.trim()) return;
    setNotes(current => [{ id: makeId(), title: noteTitle.trim() || 'Anotação sem título', content: noteContent, updatedAt: new Date().toISOString() }, ...current]);
    setNoteTitle(''); setNoteContent('');
  }
  async function goToBibleReference(value = referenceInput) {
    // Aceita referência copiada junto com o texto do versículo
    // (ex.: "João 3:16 — Porque Deus amou..."), usando só a referência.
    const pastedText = value.trim().replace(/\s+/g, ' ');
    const referenceOnly = pastedText.split(/\s+[—–]\s+/)[0].trim();
    const rawQuery = referenceOnly.replace(/[–—]/g, '-');
    if (!rawQuery) {
      setReferenceError('Digite uma referência, como João 3:16 ou Mateus 6:5-15.');
      return;
    }
    const plainReference = rawQuery.match(/^(.+?)\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/);
    const query = plainReference
      ? plainReference[1] + ' ' + plainReference[2] + ':' + plainReference[3] + (plainReference[4] ? '-' + plainReference[4] : '')
      : rawQuery;
    const parsed = query.match(/^(.+?)\s+(\d+)(?::(\d+)(?:-(\d+))?)?$/);
    if (!parsed) {
      setReferenceError('Use o formato Livro capítulo:versículo, por exemplo João 3:16.');
      return;
    }
    const [, bookQuery, chapterText, verseStartText, verseEndText] = parsed;
    const normalizeBook = (text: string) => normalizeBibleSearchText(text).replace(/[^a-z0-9]/g, '');
    const normalizedBookQuery = normalizeBook(bookQuery);
    const explicitBookAliases: Record<string, string[]> = {
      joao: ['john'],
      jo: ['job'],
      salmos: ['psalms'],
      proverbios: ['proverbs'],
      apocalipse: ['revelation'],
      genesis: ['genesis'],
      exodo: ['exodus']
    };
    const aliasSlugs = explicitBookAliases[normalizedBookQuery] || [];
    const matchingBook = bibleBooks.find(book =>
      [...Object.values(book.name), ...Object.values(book.slug), ...Object.values(book.abbrev)]
        .some(alias => normalizeBook(alias) === normalizedBookQuery)
    ) || bibleBooks.find(book => aliasSlugs.includes(book.slug.en) || aliasSlugs.includes(book.slug['pt-br']));
    if (!matchingBook) {
      setReferenceError('Não encontrei o livro "' + bookQuery + '" na tradução selecionada. Confira a escrita do nome.');
      return;
    }
    if (readerVersionInfo.testament === 'new' && matchingBook.testament === 'old') {
      setReferenceError('A tradução ' + readerVersionInfo.short + ' contém somente o Novo Testamento. Escolha um livro do Novo Testamento.');
      return;
    }
    const chapter = Number(chapterText);
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > matchingBook.chapters) {
      setReferenceError(matchingBook.name['pt-br'] + ' possui ' + matchingBook.chapters + ' capítulo(s).');
      return;
    }
    const verseStart = verseStartText ? Number(verseStartText) : null;
    const verseEnd = verseEndText ? Number(verseEndText) : verseStart;
    if (verseStart !== null && (!Number.isInteger(verseStart) || verseStart < 1)) {
      setReferenceError('Informe um número de versículo válido.');
      return;
    }
    if (verseEnd !== null && (!Number.isInteger(verseEnd) || verseEnd < (verseStart ?? 1))) {
      setReferenceError('O intervalo de versículos informado não é válido.');
      return;
    }
    const localData = readerVersion === 'onbv' ? onbvData
      : readerVersion === 'jfaal' ? jfaalData
      : readerVersion === 'ntbbr' ? ntbbrData
      : readerVersion === 'bpm' ? bpmData
      : readerVersion === 'tb1917' ? tbData
      : null;
    if (localData && verseStart !== null) {
      const normalizeBook = (text: string) => normalizeBibleSearchText(text).replace(/[^a-z0-9]/g, '');
      const localBook = localData.books.find(book =>
        book.slug === matchingBook.slug.en || book.slug === matchingBook.slug['pt-br']
      ) || localData.books.find(book =>
        normalizeBook(book.name) === normalizeBook(matchingBook.name['pt-br'] || '') ||
        normalizeBook(book.nameEn) === normalizeBook(matchingBook.name.en || '')
      ) || localData.books.find(book =>
        normalizeBook(book.code) === normalizeBook(matchingBook.abbrev.en || '')
      );
      const chapterVerses = localBook?.chapters[chapter - 1];
      if (!chapterVerses?.length) {
        setReferenceError('Não foi possível validar esse capítulo no arquivo da tradução selecionada.');
        return;
      }
      if (verseStart > chapterVerses.length || (verseEnd !== null && verseEnd > chapterVerses.length)) {
        setReferenceError('Esse capítulo possui ' + chapterVerses.length + ' versículo(s). A referência informada ultrapassa esse limite.');
        return;
      }
    }
    setReferenceError('');
    setSelectedBookSlug(matchingBook.slug.en || matchingBook.slug['pt-br']);
    setSelectedChapter(chapter);
    setFocusVerseStart(verseStart);
    setFocusVerseEnd(verseEnd);
    setCurrentReadingVerse(verseStart ?? 1);
    setReferenceInput(query);
    setChapterSearch('');
  }
  useEffect(() => {
    if (page !== 'bible' || !pendingFavoriteReference || !booksLoaded || bibleBooks.length === 0) return;
    const reference = pendingFavoriteReference;
    setPendingFavoriteReference(null);
    void goToBibleReference(reference);
  }, [page, pendingFavoriteReference, booksLoaded, bibleBooks, readerVersion]);

  function openFavoriteInReader(item: BibleFavorite) {
    setReferenceError('');
    setReferenceInput(item.reference);
    setReaderVersion(item.version);
    setBibleBooks([]);
    setBooksLoaded(false);
    setBooksLoading(false);
    setBooksError('');
    setPendingFavoriteReference(item.reference);
    setPage('bible');
  }

  function resetReaderViewportZoom() {
    const viewport = window.visualViewport;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta || (viewport && viewport.scale <= 1.02)) return;

    // Restaura o enquadramento padrão ao receber dois toques rápidos.
    // O zoom por pinça continua disponível para acessibilidade.
    const originalContent = meta.getAttribute('content') || 'width=device-width, initial-scale=1.0, viewport-fit=cover';
    const baseParts = originalContent.split(',').map(part => part.trim()).filter(Boolean)
      .filter(part => !/^(initial-scale|minimum-scale|maximum-scale|user-scalable)\s*=/i.test(part));
    const fitContent = [...baseParts, 'initial-scale=1.0', 'minimum-scale=1.0', 'maximum-scale=1.0', 'user-scalable=yes'].join(', ');
    meta.setAttribute('content', fitContent);
    void document.documentElement.offsetWidth;

    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        meta.setAttribute('content', originalContent);
        void document.documentElement.offsetWidth;
        window.dispatchEvent(new Event('resize'));
      }, 160);
    });
  }

  function handleReaderTouchStart(event: ReactTouchEvent<HTMLElement>) {
    if (event.touches.length !== 1) {
      readerTouchStartRef.current = null;
      lastReaderTapRef.current = null;
      return;
    }
    const target = event.target;
    if (target instanceof Element && target.closest('button, a, input, select, textarea, label, [role="button"]')) {
      readerTouchStartRef.current = null;
      lastReaderTapRef.current = null;
      return;
    }
    const touch = event.touches[0];
    readerTouchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  }

  function handleReaderTouchEnd(event: ReactTouchEvent<HTMLElement>) {
    // Uma sequência com mais de um dedo é pinça, nunca deve ser confundida
    // com o gesto de dois toques.
    if (event.touches.length !== 0) {
      readerTouchStartRef.current = null;
      lastReaderTapRef.current = null;
      return;
    }
    const start = readerTouchStartRef.current;
    readerTouchStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const elapsed = Date.now() - start.time;
    const movement = Math.hypot(touch.clientX - start.x, touch.clientY - start.y);
    if (elapsed > 450 || movement > 18) {
      lastReaderTapRef.current = null;
      return;
    }
    const target = event.target;
    if (target instanceof Element && target.closest('button, a, input, select, textarea, label, [role="button"]')) {
      lastReaderTapRef.current = null;
      return;
    }
    const now = Date.now();
    const previousTap = lastReaderTapRef.current;
    if (previousTap && now - previousTap.time <= 380
      && Math.hypot(touch.clientX - previousTap.x, touch.clientY - previousTap.y) <= 46) {
      lastReaderTapRef.current = null;
      if ((window.visualViewport?.scale ?? 1) > 1.02) {
        if (event.cancelable) event.preventDefault();
        resetReaderViewportZoom();
      }
      return;
    }
    lastReaderTapRef.current = { x: touch.clientX, y: touch.clientY, time: now };
  }

  function moveBibleChapter(delta: number) {
    if (!selectedBook) return;
    const nextChapter = selectedChapter + delta;
    if (nextChapter >= 1 && nextChapter <= selectedBook.chapters) {
      setSelectedChapter(nextChapter);
      setFocusVerseStart(null);
      setFocusVerseEnd(null);
      return;
    }
    const index = visibleBibleBooks.findIndex(book => book.slug.en === selectedBook.slug.en);
    const nextBook = visibleBibleBooks[index + delta];
    if (!nextBook) return;
    setSelectedBookSlug(nextBook.slug.en || nextBook.slug['pt-br']);
    setSelectedChapter(delta > 0 ? 1 : nextBook.chapters);
    setFocusVerseStart(null);
    setFocusVerseEnd(null);
  }
  function isFavorite(reference: string, version: string) {
    return favoriteVerses.some(item => item.reference === reference && item.version === version);
  }
  function toggleBibleFavorite(reference: string, text: string, version: string, versionName: string, copyright: string) {
    const existing = favoriteVerses.find(item => item.reference === reference && item.version === version);
    if (existing) setFavoriteVerses(current => current.filter(item => item.id !== existing.id));
    else setFavoriteVerses(current => [{ id: makeId(), reference, text, version, versionName, copyright, folder: favoriteFolders.includes(activeFavoriteFolder) ? activeFavoriteFolder : 'Geral' }, ...current]);
  }

  function saveBibleVerseToNotebook(reference: string, text: string, version: string) {
    const existing = verses.find(item => item.reference === reference && item.version === version);
    if (existing) {
      window.alert('Esta passagem já está no seu Caderno pessoal.');
      return;
    }
    setVerses(current => [{ id: makeId(), reference, text, note: '', version, category: 'Geral' }, ...current]);
    window.alert('Passagem salva no Caderno pessoal.');
  }
  async function copyBibleVerse(reference: string, text: string, versionName: string) {
    try {
      await navigator.clipboard.writeText(reference + ' — ' + text + ' (' + versionName + ')');
      window.alert('Versículo copiado.');
    } catch {
      window.alert('Não foi possível copiar automaticamente neste navegador.');
    }
  }

  function normalizeBibleSearchText(value: string) {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR')
      .replace(/[’‘`]/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokenizeBibleSearch(value: string) {
    return normalizeBibleSearchText(value).match(/[\p{L}\p{N}]+/gu) ?? [];
  }

  function matchesWholeBibleSearch(text: string, terms: string[]) {
    if (!text || terms.length === 0) return false;
    const normalizedText = normalizeBibleSearchText(text);
    return terms.every(term => {
      const wholeWord = new RegExp('(^|[^\\p{L}\\p{N}])' + term + '($|[^\\p{L}\\p{N}])', 'u');
      return wholeWord.test(normalizedText);
    });
  }
  async function searchWholeBible() {
    const query = wholeBibleSearchQuery.trim();
    const terms = tokenizeBibleSearch(query);
    if (query.length < 2 || terms.length === 0) {
      setWholeBibleSearchError('Digite uma palavra ou expressão válida com pelo menos duas letras.');
      setWholeBibleSearchDone(false);
      return;
    }

    const versionInfo = OPEN_BIBLE_VERSIONS.find(version => version.id === wholeBibleSearchVersion);
    if (!versionInfo) {
      setWholeBibleSearchError('Esta tradução ainda não está disponível para pesquisa.');
      setWholeBibleSearchDone(false);
      return;
    }

    setWholeBibleSearchLoading(true);
    setWholeBibleSearchError('');
    setWholeBibleSearchDone(false);
    setWholeBibleSearchCopyright('');
    setWholeBibleVisibleCount(40);

    try {
      if (wholeBibleSearchVersion === 'onbv' || wholeBibleSearchVersion === 'jfaal' || wholeBibleSearchVersion === 'ntbbr' || wholeBibleSearchVersion === 'bpm' || wholeBibleSearchVersion === 'tb1917') {
        const localData = wholeBibleSearchVersion === 'onbv' ? onbvData : wholeBibleSearchVersion === 'jfaal' ? jfaalData : wholeBibleSearchVersion === 'ntbbr' ? ntbbrData : wholeBibleSearchVersion === 'bpm' ? bpmData : tbData;
        const localError = wholeBibleSearchVersion === 'onbv' ? onbvError : wholeBibleSearchVersion === 'jfaal' ? jfaalError : wholeBibleSearchVersion === 'ntbbr' ? ntbbrError : wholeBibleSearchVersion === 'bpm' ? bpmError : tbError;
        if (localError) throw new Error(localError);
        if (!localData) throw new Error('A edição ' + versionInfo.short + ' ainda está sendo carregada. Aguarde e tente novamente.');

        const localResults: BibleTextSearchResult[] = [];
        for (const book of localData.books) {
          for (let chapterIndex = 0; chapterIndex < book.chapters.length; chapterIndex += 1) {
            const chapter = book.chapters[chapterIndex];
            for (let verseIndex = 0; verseIndex < chapter.length; verseIndex += 1) {
              const text = chapter[verseIndex];
              if (typeof text === 'string' && text.trim() && matchesWholeBibleSearch(text, terms)) {
                localResults.push({
                  book: { name: book.name, abbrev: { pt: book.short, en: book.code }, testament: book.testament },
                  chapter: chapterIndex + 1,
                  number: verseIndex + 1,
                  text
                });
              }
            }
          }
        }
        setWholeBibleSearchCopyright(localData.copyright);
        setWholeBibleSearchResults(localResults);
        setWholeBibleSearchTotal(localResults.length);
        setWholeBibleSearchDone(true);
        return;
      }

      const searchBooks = versionInfo.testament === 'new'
        ? bibleBooks.filter(book => book.testament === 'new')
        : bibleBooks;
      if (searchBooks.length === 0) throw new Error('Não foi possível carregar a lista de livros desta tradução.');

      // A API aceita até 50 referências por chamada. Agrupamos capítulos para
      // pesquisar a Bíblia inteira sem disparar uma requisição por versículo.
      const references = searchBooks.flatMap(book =>
        Array.from({ length: book.chapters }, (_, index) => (book.slug.en || book.slug['pt-br']) + ' ' + (index + 1))
      );
      const batches: string[][] = [];
      for (let index = 0; index < references.length; index += 50) {
        batches.push(references.slice(index, index + 50));
      }

      const passages: any[] = [];
      let copyright = '';
      for (let index = 0; index < batches.length; index += 4) {
        const batchResults = await Promise.all(batches.slice(index, index + 4).map(async refs => {
          const url = BIBLE_API + '/passages?refs=' + encodeURIComponent(refs.join(',')) + '&version=' + encodeURIComponent(wholeBibleSearchVersion);
          const response = await fetch(url);
          const payload = await response.json();
          if (!response.ok || !Array.isArray(payload.data)) {
            throw new Error(payload?.error?.message || 'A fonte bíblica não retornou todos os capítulos para a pesquisa.');
          }
          if ((payload.meta?.failed ?? 0) > 0 || (payload.meta?.resolved !== undefined && payload.meta.resolved !== refs.length)) {
            throw new Error('A fonte não conseguiu resolver todos os capítulos de ' + versionInfo.short + '. Nenhum resultado parcial foi apresentado.');
          }
          return { data: payload.data as any[], copyright: payload.meta?.copyright || '' };
        }));
        for (const result of batchResults) {
          passages.push(...result.data);
          if (!copyright && result.copyright) copyright = result.copyright;
        }
      }

      const results: BibleTextSearchResult[] = [];
      const seen = new Set<string>();
      for (const passage of passages) {
        if (!Array.isArray(passage.verses)) continue;
        const normalizedApiBook = normalizeBibleSearchText(String(passage.book || ''));
        const normalizedApiBookName = normalizeBibleSearchText(String(passage.bookName || ''));
        const sourceBook = searchBooks.find(book =>
          normalizeBibleSearchText(book.slug.en || '') === normalizedApiBook ||
          normalizeBibleSearchText(book.slug['pt-br'] || '') === normalizedApiBook ||
          normalizeBibleSearchText(book.name['pt-br'] || '') === normalizedApiBookName ||
          normalizeBibleSearchText(book.name.en || '') === normalizedApiBookName ||
          normalizeBibleSearchText(book.abbrev.pt || '') === normalizedApiBook ||
          normalizeBibleSearchText(book.abbrev.en || '') === normalizedApiBook
        );
        const bookName = passage.bookName || sourceBook?.name['pt-br'] || sourceBook?.name.en;
        if (!bookName) continue;
        const firstVerse = Number(passage.verse || 1);
        passage.verses.forEach((text: string, index: number) => {
          if (typeof text !== 'string' || !text.trim() || !matchesWholeBibleSearch(text, terms)) return;
          const number = firstVerse + index;
          const key = (passage.book || bookName) + '-' + passage.chapter + '-' + number;
          if (seen.has(key)) return;
          seen.add(key);
          results.push({
            book: {
              name: bookName,
              abbrev: {
                pt: sourceBook?.abbrev.pt || sourceBook?.abbrev['pt-br'] || bookName,
                en: sourceBook?.abbrev.en || sourceBook?.slug.en || passage.book
              },
              testament: sourceBook?.testament || (versionInfo.testament === 'new' ? 'new' : 'unknown')
            },
            chapter: Number(passage.chapter),
            number,
            text
          });
        });
      }

      setWholeBibleSearchCopyright(copyright);
      setWholeBibleSearchResults(results);
      setWholeBibleSearchTotal(results.length);
      setWholeBibleSearchDone(true);
    } catch (error) {
      setWholeBibleSearchResults([]);
      setWholeBibleSearchTotal(0);
      setWholeBibleSearchCopyright('');
      setWholeBibleSearchError(error instanceof Error ? error.message : 'Não foi possível pesquisar agora. Tente novamente.');
    } finally {
      setWholeBibleSearchLoading(false);
    }
  }

  function buildCurrentStudy(): StudyRecord {
    return {
      id: activeStudyId || makeId(),
      title: studyTitle.trim() || studyTheme.trim() || (studyReference.trim() ? 'Estudo de ' + studyReference.trim() : 'Estudo sem título'),
      theme: studyTheme.trim(),
      reference: studyReference.trim(),
      method: studyMethod,
      audience: studyAudience,
      objective: studyObjective.trim(),
      context: studyContext.trim(),
      observations: studyObservations.trim(),
      interpretation: studyInterpretation.trim(),
      application: studyApplication.trim(),
      conclusion: studyConclusion.trim(),
      aiResponse: studyAiResponse.trim(),
      updatedAt: new Date().toISOString()
    };
  }

  function resetStudyForm() {
    setActiveStudyId('');
    setStudyTitle('');
    setStudyTheme('');
    setStudyReference('');
    setStudyMethod('Expositivo');
    setStudyAudience('Igreja');
    setStudyObjective('');
    setStudyContext('');
    setStudyObservations('');
    setStudyInterpretation('');
    setStudyApplication('');
    setStudyConclusion('');
    setStudyAiResponse('');
    setStudyPromptPreview('');
  }

  function exportStudyPdf(item: StudyRecord) {
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
    const sections: Array<[string, string]> = [
      ['Objetivo', item.objective], ['Contexto da passagem', item.context],
      ['Observações do texto', item.observations], ['Interpretação / explicação', item.interpretation],
      ['Aplicação prática', item.application], ['Conclusão', item.conclusion],
      ['Material complementar', item.aiResponse]
    ];
    const content = sections.filter(([, value]) => value.trim()).map(([title, value]) =>
      '<section><h2>' + escapeHtml(title) + '</h2><p>' + escapeHtml(value).replace(/\\n/g, '<br>') + '</p></section>'
    ).join('');
    const popup = window.open('', '_blank');
    if (!popup) { window.alert('Permita pop-ups para exportar o estudo em PDF.'); return; }
    popup.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(item.title)} — Meu Púlpito</title><style>
      @page{size:A4;margin:22mm 18mm}body{font:14px/1.65 Georgia,serif;color:#263244;margin:0}
      .cover{min-height:235mm;display:flex;flex-direction:column;justify-content:center;text-align:center;page-break-after:always}
      .brand{font:700 12px Arial,sans-serif;letter-spacing:3px;color:#9b7947;text-transform:uppercase}
      h1{font: bold 30px Arial,sans-serif;line-height:1.2;margin:24px 0 12px;color:#17263d}
      .meta{font:14px Arial,sans-serif;color:#64748b}.cover .ref{font:18px Arial,sans-serif;margin-top:20px}
      h2{font: bold 17px Arial,sans-serif;color:#8b6b3d;border-bottom:1px solid #d8d0c2;padding-bottom:6px;margin:26px 0 10px}
      p{white-space:pre-wrap;margin:0 0 14px}.study-info{background:#f5f1e9;padding:14px 18px;border-radius:8px;margin:24px 0}
      .study-info p{margin:4px 0;font:13px Arial,sans-serif}.content{page-break-before:always}
      .footer{margin-top:36px;padding-top:10px;border-top:1px solid #ddd;color:#888;font:10px Arial,sans-serif}
      @media print{.no-print{display:none}}
    </style></head><body><header class="cover"><div class="brand">Meu Púlpito</div><h1>${escapeHtml(item.title || 'Estudo bíblico')}</h1><div class="ref">${escapeHtml(item.reference || 'Referência não informada')}</div><p class="meta">${escapeHtml(item.theme || 'Estudo bíblico')} · Método ${escapeHtml(item.method)} · Público: ${escapeHtml(item.audience)}</p><div class="study-info"><p><b>Objetivo:</b> ${escapeHtml(item.objective || 'Não informado')}</p><p><b>Atualizado em:</b> ${escapeHtml(formatDate(item.updatedAt.slice(0,10)))}</p></div></header><main class="content">${content || '<p>Este estudo ainda não possui conteúdo registrado.</p>'}<div class="footer">Documento pessoal gerado pelo Meu Púlpito.</div></main><button class="no-print" onclick="window.print()">Imprimir / Salvar como PDF</button></body></html>`);
    popup.document.close();
  }

  function saveStudy() {
    const item = buildCurrentStudy();
    const hasStudyContent = [studyTitle, studyTheme, studyReference, studyObjective, studyContext, studyObservations, studyInterpretation, studyApplication, studyConclusion, studyAiResponse].some(value => value.trim());
    if (!hasStudyContent) {
      window.alert('Preencha pelo menos o título, tema, referência ou conteúdo antes de salvar.');
      return;
    }
    try {
      // Persiste imediatamente, sem depender do próximo ciclo de renderização do React.
      const current = loadData<StudyRecord[]>(KEYS.studies, []);
      const next = current.some(study => study.id === item.id)
        ? current.map(study => study.id === item.id ? item : study)
        : [item, ...current];
      localStorage.setItem(KEYS.studies, JSON.stringify(next));
      setSavedStudies(next);
      setActiveStudyId(item.id);
      window.alert('Estudo salvo neste dispositivo. Se sua conta estiver conectada, ele também será sincronizado com a nuvem.');
    } catch (error) {
      console.error('Falha ao salvar estudo:', error);
      window.alert('Não foi possível salvar o estudo neste navegador. Verifique o espaço disponível e as permissões de armazenamento.');
    }
  }

  function openStudy(item: StudyRecord) {
    setActiveStudyId(item.id);
    setStudyTitle(item.title);
    setStudyTheme(item.theme);
    setStudyReference(item.reference);
    setStudyMethod(item.method);
    setStudyAudience(item.audience);
    setStudyObjective(item.objective);
    setStudyContext(item.context);
    setStudyObservations(item.observations);
    setStudyInterpretation(item.interpretation);
    setStudyApplication(item.application);
    setStudyConclusion(item.conclusion);
    setStudyAiResponse(item.aiResponse);
    setStudyPromptPreview('');
    setPage('studies');
  }

  function deleteStudy(id: string) {
    if (!window.confirm('Deseja excluir este estudo da sua biblioteca?')) return;
    setSavedStudies(current => current.filter(item => item.id !== id));
    if (activeStudyId === id) resetStudyForm();
  }

  function buildStudyPrompt() {
    const item = buildCurrentStudy();
    return [
      'Atue como assistente de pesquisa e estudo bíblico. Ajude a preparar um estudo fiel ao texto das Escrituras, com linguagem clara em português.',
      '',
      'DADOS DO ESTUDO',
      'Tema: ' + (item.theme || item.title),
      'Passagem principal: ' + (item.reference || 'Ainda não definida'),
      'Método desejado: ' + item.method,
      'Público: ' + item.audience,
      'Objetivo: ' + (item.objective || 'Ajudar a compreender e aplicar a passagem'),
      '',
      'MATERIAL JÁ LEVANTADO',
      'Contexto: ' + (item.context || 'A pesquisar'),
      'Observações: ' + (item.observations || 'A desenvolver'),
      'Interpretação: ' + (item.interpretation || 'A desenvolver'),
      'Aplicação: ' + (item.application || 'A desenvolver'),
      'Conclusão: ' + (item.conclusion || 'A desenvolver'),
      '',
      'INSTRUÇÕES DE QUALIDADE',
      '1. Respeite o contexto literário e histórico da passagem. Não invente autoria, datas, costumes, significados de palavras originais ou fatos históricos.',
      '2. Diferencie claramente o que o texto afirma, o que é interpretação e o que é aplicação.',
      '3. Use referências bíblicas para apoiar afirmações; não invente capítulos ou versículos.',
      '4. Se houver mais de uma interpretação cristã relevante, apresente as principais com respeito e explique os argumentos, sem tratar hipótese como certeza.',
      '5. Não atribua ao texto ideias que ele não contém e não retire versículos do contexto.',
      '6. Não reproduza longos trechos de traduções bíblicas protegidas por direitos autorais. Prefira referências e paráfrases curtas.',
      '7. Quando não houver informação suficiente, diga isso claramente.',
      '',
      'ENTREGA',
      '- Título e ideia central',
      '- Objetivo do estudo',
      '- Contexto da passagem',
      '- Observações do texto',
      '- Explicação e interpretação por versículo ou seção',
      '- Palavras e expressões importantes, somente quando houver base confiável',
      '- Referências bíblicas relacionadas e por que se conectam ao tema',
      '- Aplicações práticas para o público indicado',
      '- Perguntas para reflexão e discussão',
      '- Conclusão',
      '- Um esboço de pregação expositivo com introdução, três pontos e conclusão',
      '',
      'Organize a resposta com títulos e tópicos, sem transformar opinião em doutrina bíblica.'
    ].join('\n');
  }

  function openStudyWithAI() {
    const prompt = buildStudyPrompt();
    setStudyPromptPreview(prompt);
    const chatTab = window.open('https://chatgpt.com/', '_blank');
    if (chatTab) chatTab.opener = null;
    if (!navigator.clipboard?.writeText) {
      window.alert('O roteiro está exibido abaixo. Selecione e copie o texto para usar no ChatGPT.');
      return;
    }
    void navigator.clipboard.writeText(prompt).then(() => {
      window.alert('Roteiro copiado! No ChatGPT que foi aberto, cole o texto para preparar seu estudo.');
    }).catch(() => {
      window.alert('O roteiro está exibido abaixo. Selecione e copie o texto para usar no ChatGPT.');
    });
  }

  function createSermonFromStudy(item = buildCurrentStudy()) {
    const base = blankMessage();
    const topics: Topic[] = [
      { ...blankTopic(), title: 'Contexto e observações', verse: item.reference, explanation: [item.context, item.observations].filter(Boolean).join('\n\n') },
      { ...blankTopic(), title: 'Interpretação bíblica', verse: item.reference, explanation: item.interpretation, application: item.application },
      { ...blankTopic(), title: 'Desenvolvimento e aplicação', verse: item.reference, explanation: item.aiResponse, application: item.application }
    ];
    setDraft({
      ...base,
      title: item.title || item.theme || 'Novo esboço bíblico',
      reference: item.reference,
      category: 'Estudo bíblico',
      introduction: item.objective || 'Objetivo do estudo: desenvolver a ideia central da passagem.',
      topics,
      conclusion: item.conclusion,
      notes: item.aiResponse ? 'Material de apoio gerado com auxílio de IA:\n\n' + item.aiResponse : ''
    });
    setPage('editor');
  }

  function openStudyFromBible(reference: string) {
    resetStudyForm();
    setStudyReference(reference);
    setStudyTitle('Estudo de ' + reference);
    setPage('studies');
  }

  function addVerse() {
    if (!verseRef.trim() || !verseText.trim()) return;
    setVerses(current => [{ id: makeId(), reference: verseRef.trim(), text: verseText.trim(), note: verseNote.trim(), version: selectedBibleVersion, category: 'Geral' }, ...current]);
    setVerseRef(''); setVerseText(''); setVerseNote('');
  }

  const sections = useMemo(() => activeMessage ? [
    { id: 'introduction', verse: '', title: 'Introdução', text: activeMessage.introduction || 'Adicione a introdução no editor da mensagem.' },
    ...activeMessage.topics.map(topic => ({
      id: topic.id, verse: topic.verse,
      title: topic.title || 'Tópico',
      text: [topic.explanation, topic.application, topic.illustration].filter(Boolean).join('\n\n') || (!topic.verse ? 'Sem conteúdo neste tópico.' : '')
    })),
    { id: 'conclusion', verse: '', title: 'Conclusão', text: activeMessage.conclusion || 'Adicione a conclusão no editor da mensagem.' }
  ] : [], [activeMessage]);
  const slideItems = useMemo(() => activeMessage ? [
    { title: activeMessage.title, text: activeMessage.reference },
    { title: 'Introdução', text: activeMessage.introduction },
    ...activeMessage.topics.map(topic => ({ title: topic.title || 'Tópico', text: [topic.verse, topic.explanation, topic.application].filter(Boolean).join('\n\n') })),
    { title: 'Conclusão', text: activeMessage.conclusion }
  ] : [], [activeMessage]);
  const projectorPresentation = useMemo<ProjectorPresentation | null>(() => {
    if (!activeMessage) return null;
    if (page === 'preach' && sections.length) {
      const index = Math.min(sectionIndex, sections.length - 1);
      const current = sections[index];
      const referenceLines = preachReferenceText.split('\n').filter(Boolean);
      return { mode: 'preach', messageTitle: activeMessage.title,
        reference: preachReferenceVisible ? preachReferenceLabel : activeMessage.reference,
        referenceVersion: readerVersionInfo.short + ' — ' + readerVersionInfo.label,
        referenceVisible: preachReferenceVisible, referenceText: referenceLines[preachReferenceVerseIndex] || '',
        referenceVerseIndex: preachReferenceVerseIndex, referenceVerseTotal: referenceLines.length,
        referenceLoading: preachReferenceLoading, referenceError: preachReferenceError,
        title: preachReferenceVisible && preachReferenceSourceId === 'main' ? 'Referência bíblica' : current.title,
        text: current.text, index, total: sections.length, fontSize: preachFontSize };
    }
    if (page === 'slides' && slideItems.length) {
      const index = Math.min(slideIndex, slideItems.length - 1);
      const current = slideItems[index];
      return { mode: 'slides', messageTitle: activeMessage.title, reference: activeMessage.reference,
        referenceVersion: readerVersionInfo.short + ' — ' + readerVersionInfo.label,
        referenceVisible: true, referenceText: '', referenceVerseIndex: 0, referenceVerseTotal: 0, referenceLoading: false, referenceError: '',
        title: current.title, text: current.text || '', index, total: slideItems.length, fontSize: preachFontSize };
    }
    return null;
  }, [page, activeMessage, sections, slideItems, sectionIndex, slideIndex, preachFontSize,
    preachReferenceVisible, preachReferenceLabel, preachReferenceText, preachReferenceVerseIndex, preachReferenceLoading, preachReferenceError, readerVersion]);
  projectorPayloadRef.current = projectorPresentation;

  // No modo de pregação o texto é contínuo. Acompanhar a rolagem atualiza
  // a seção selecionada e, consequentemente, o conteúdo enviado ao Data Show.
  useEffect(() => {
    if (page !== 'preach' || !activeMessageId) return;
    const updateSectionFromScroll = () => {
      const sectionElements = Array.from(document.querySelectorAll<HTMLElement>('.preach-continuous-reading .preach-section'));
      if (!sectionElements.length) return;
      const markerY = Math.min(window.innerHeight * 0.34, 260);
      let bestIndex = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      sectionElements.forEach((element, index) => {
        const rect = element.getBoundingClientRect();
        const distance = rect.top <= markerY && rect.bottom >= markerY
          ? 0
          : Math.min(Math.abs(rect.top - markerY), Math.abs(rect.bottom - markerY));
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      });
      setSectionIndex(previous => previous === bestIndex ? previous : bestIndex);
    };
    updateSectionFromScroll();
    window.addEventListener('scroll', updateSectionFromScroll, { passive: true });
    window.addEventListener('resize', updateSectionFromScroll);
    return () => {
      window.removeEventListener('scroll', updateSectionFromScroll);
      window.removeEventListener('resize', updateSectionFromScroll);
    };
  }, [page, activeMessageId, sections.length]);

  // Ao mudar de seção (rolagem, navegação ou atalhos), recolhe a referência
  // que estava aberta para não deixar o versículo anterior preso no Data Show.
  // A referência bíblica principal continua independente enquanto a seção não muda.
  useEffect(() => {
    if (previousPreachSectionIndexRef.current !== sectionIndex) {
      previousPreachSectionIndexRef.current = sectionIndex;
      if (preachReferenceVisible) {
        preachReferenceRequestRef.current += 1;
        setPreachReferenceVisible(false);
        setPreachReferenceText('');
        setPreachReferenceLoading(false);
        setPreachReferenceError('');
      }
    }
  }, [sectionIndex, preachReferenceVisible]);

  const timerPercent = duration > 0 ? secondsLeft / (duration * 60) : 1;
  const timerTone = timerPercent <= 0.2 ? 'timer-danger' : timerPercent <= 0.5 ? 'timer-warning' : 'timer-normal';
  const timerLabel = String(Math.floor(secondsLeft / 60)).padStart(2, '0') + ':' + String(secondsLeft % 60).padStart(2, '0');

  useEffect(() => {
    if (!projectorRoomCode || (page !== 'preach' && page !== 'slides')) return;
    let active = true;
    const channel = supabase.channel('meu-pulpito-projector-' + projectorRoomCode, {
      config: { broadcast: { self: false }, presence: { key: 'controller' } }
    });
    projectorChannelRef.current = channel;
    const sendCurrentPresentation = () => {
      const payload = projectorPayloadRef.current;
      if (payload) void channel.send({ type: 'broadcast', event: 'presentation_state', payload });
    };
    channel
      .on('presence', { event: 'sync' }, () => {
        const presence = channel.presenceState() as Record<string, Array<{ role?: string }>>;
        const displayConnected = Object.values(presence).some(entries => entries.some(entry => entry.role === 'display'));
        if (active) setProjectorRoomStatus(displayConnected ? 'connected' : 'waiting');
        if (displayConnected) sendCurrentPresentation();
      })
      .on('broadcast', { event: 'display_ready' }, sendCurrentPresentation)
      .subscribe(async status => {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          setProjectorRoomStatus('waiting');
          await channel.track({ role: 'controller' });
          sendCurrentPresentation();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // O Realtime do Supabase tenta restabelecer a assinatura automaticamente.
          setProjectorRoomStatus('reconnecting');
        }
      });
    return () => {
      active = false;
      if (projectorChannelRef.current === channel) projectorChannelRef.current = null;
      const removeChannel = () => {
        void channel.untrack();
        void supabase.removeChannel(channel);
      };
      void channel.send({ type: 'broadcast', event: 'presentation_end', payload: { ended: true } })
        .then(removeChannel, removeChannel);
    };
  }, [projectorRoomCode, page]);

  useEffect(() => {
    if (!projectorRoomCode || !projectorPresentation || (projectorRoomStatus !== 'waiting' && projectorRoomStatus !== 'connected')) return;
    const channel = projectorChannelRef.current;
    if (channel) void channel.send({ type: 'broadcast', event: 'presentation_state', payload: projectorPresentation });
  }, [projectorRoomCode, projectorPresentation, projectorRoomStatus]);

  useEffect(() => {
    if (!projectorLocalMode || projectorLocalRole !== 'controller' || !projectorPresentation) return;
    const channel = projectorLocalDataChannelRef.current;
    if (channel?.readyState === 'open') {
      try { channel.send(JSON.stringify(projectorPresentation)); } catch { /* conexão local em encerramento */ }
    }
  }, [projectorLocalMode, projectorLocalRole, projectorPresentation]);

  useEffect(() => {
    if (!projectorDisplayCode) return;
    let active = true;
    const channel = supabase.channel('meu-pulpito-projector-' + projectorDisplayCode, {
      config: { broadcast: { self: false }, presence: { key: 'display' } }
    });
    channel
      .on('broadcast', { event: 'presentation_state' }, ({ payload }) => {
        const next = payload as ProjectorPresentation;
        if (!active || !next || typeof next.title !== 'string' || typeof next.text !== 'string') return;
        setProjectorDisplayData(next);
        setProjectorDisplayStatus('connected');
      })
      .on('broadcast', { event: 'presentation_end' }, () => {
        if (!active) return;
        setProjectorDisplayData(null);
        setProjectorDisplayStatus('ended');
      })
      .on('presence', { event: 'sync' }, () => {
        const presence = channel.presenceState() as Record<string, Array<{ role?: string }>>;
        const controllerConnected = Object.values(presence).some(entries => entries.some(entry => entry.role === 'controller'));
        if (active && !controllerConnected) {
          // Mantém o último slide visível enquanto o Realtime tenta reconectar.
          setProjectorDisplayStatus(previous => previous === 'ended' ? 'ended' : previous === 'connected' || previous === 'reconnecting' ? 'reconnecting' : 'waiting');
        }
      })
      .subscribe(async status => {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          setProjectorDisplayStatus(previous => previous === 'ended' ? 'ended' : previous === 'connected' || previous === 'reconnecting' ? 'reconnecting' : 'waiting');
          await channel.track({ role: 'display' });
          await channel.send({ type: 'broadcast', event: 'display_ready', payload: { role: 'display' } });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Mantém o conteúdo já projetado enquanto a biblioteca tenta reconectar.
          setProjectorDisplayStatus('reconnecting');
        }
      });
    return () => {
      active = false;
      void channel.untrack();
      void supabase.removeChannel(channel);
    };
  }, [projectorDisplayCode]);

  function exportAnnualPreachingReport(year: string) {
    const records = preachingHistory.filter(item => item.date.startsWith(year)).sort((a,b) => a.date.localeCompare(b.date));
    const places = [...new Set(records.map(item => item.place.trim()).filter(Boolean))];
    const esc = (value: string) => value.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char] || char));
    const rows = records.map(item => `<tr><td>${esc(formatDate(item.date))}</td><td>${esc(item.title)}</td><td>${esc(item.reference || '—')}</td><td>${esc(item.place || '—')}</td><td>${esc(item.notes || '—')}</td></tr>`).join('');
    const popup = window.open('', '_blank');
    if (!popup) { window.alert('Permita pop-ups para gerar o relatório.'); return; }
    popup.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório anual — Meu Púlpito — ${esc(year)}</title><style>body{font:14px Arial,sans-serif;color:#17263d;margin:32px}h1{margin-bottom:4px}p{color:#64748b}.summary{display:flex;gap:24px;margin:24px 0}.summary div{padding:14px;border:1px solid #ddd;border-radius:8px;flex:1}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #ddd;padding:9px;text-align:left;vertical-align:top}th{background:#f2eee6}@media print{button{display:none}body{margin:12mm}}</style></head><body><h1>Meu Púlpito — Relatório anual</h1><p>Ano: ${esc(year)} · Gerado em ${esc(new Date().toLocaleDateString('pt-BR'))}</p><div class="summary"><div><b>${records.length}</b><br>Ministrações</div><div><b>${places.length}</b><br>Locais visitados</div></div><h2>Ministrações registradas</h2><table><thead><tr><th>Data</th><th>Mensagem</th><th>Referência</th><th>Igreja/local</th><th>Observações</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Nenhuma ministração registrada neste ano.</td></tr>'}</tbody></table><p>Para salvar em PDF, use Imprimir e escolha “Salvar como PDF”.</p><button onclick="window.print()">Imprimir / Salvar em PDF</button></body></html>`);
    popup.document.close();
  }

  function renderDashboard() {
    const now = new Date();
    const currentYear = dashboardYear;
    const yearRecords = preachingHistory.filter(item => item.date.startsWith(currentYear));
    const places = [...new Set(preachingHistory.map(item => item.place.trim()).filter(Boolean))];
    const themes = messages.reduce<Record<string, number>>((acc, item) => { const theme=(item.category || 'Sem categoria').trim(); acc[theme]=(acc[theme] || 0)+1; return acc; }, {});
    const topThemes = Object.entries(themes).sort((a,b)=>b[1]-a[1]).slice(0,5);
    const monthly = Array.from({length:12},(_,i)=>({month:new Date(Number(currentYear),i,1).toLocaleDateString('pt-BR',{month:'short'}),count:yearRecords.filter(item=>Number(item.date.slice(5,7))===i+1).length}));
    const maxMonthly = Math.max(1,...monthly.map(item=>item.count));
    const nextEvents = upcomingEvents.filter(item => item.date >= today()).slice(0,5);
    return <div className="page-stack">
      <section className="welcome-strip"><div className="welcome-strip-icon"><Library size={28}/></div><div><h3>Painel do Pregador</h3><p>Uma visão geral das ministrações registradas e da sua preparação.</p></div></section>
      <section className="stats-grid">
        <div className="stat-card"><span>Total de ministrações</span><strong>{preachingHistory.length}</strong><BookMarked size={20}/></div>
        <div className="stat-card"><span>Ministrações em {currentYear}</span><strong>{yearRecords.length}</strong><CalendarDays size={20}/></div>
        <div className="stat-card"><span>Locais visitados</span><strong>{places.length}</strong><BookOpen size={20}/></div>
        <div className="stat-card"><span>Mensagens preparadas</span><strong>{messages.length}</strong><FileText size={20}/></div>
      </section>
      <section className="panel">
        <div className="section-heading"><div><span className="eyebrow">ATIVIDADE ANUAL</span><h3>Ministrações por mês — {currentYear}</h3></div><div className="section-actions"><select aria-label="Selecionar ano do relatório" value={dashboardYear} onChange={e=>setDashboardYear(e.target.value)}>{[...new Set([String(new Date().getFullYear()),...preachingHistory.map(item=>item.date.slice(0,4))])].sort((a,b)=>b.localeCompare(a)).map(year=><option key={year} value={year}>{year}</option>)}</select><Button variant="secondary" onClick={()=>exportAnnualPreachingReport(currentYear)}><Download size={15}/> Exportar relatório PDF</Button></div></div>
        {yearRecords.length ? <div style={{display:'grid',gridTemplateColumns:'repeat(12,minmax(0,1fr))',gap:8,alignItems:'end',minHeight:150}}>
          {monthly.map(item=><div key={item.month} style={{display:'flex',flexDirection:'column',alignItems:'center',gap:6,minWidth:0}}><strong style={{fontSize:12}}>{item.count || ''}</strong><div title={item.count+' ministração(ões)'} style={{width:'100%',height:Math.max(5,item.count/maxMonthly*95),background:'var(--accent, #b38a4c)',borderRadius:5,opacity:item.count?1:.18}}/><small style={{fontSize:10,textTransform:'capitalize'}}>{item.month}</small></div>)}
        </div> : <div className="chart-empty-state"><CalendarDays size={25}/><strong>Nenhuma ministração registrada em {currentYear}</strong><span>Quando você registrar uma ministração, a atividade mensal aparecerá neste gráfico.</span><div className="chart-empty-months">{monthly.map(item=><small key={item.month}>{item.month}</small>)}</div></div>}
      </section>
      <div className="content-columns">
        <section className="panel"><div className="section-heading"><div><span className="eyebrow">TEMAS</span><h3>Temas mais preparados</h3></div></div>
          {topThemes.length ? topThemes.map(([name,count])=><div className="agenda-row" key={name}><div className="list-main"><strong>{name}</strong><small>{count} mensagem(ns) na biblioteca</small></div><span className="count-pill">{count}</span></div>) : <EmptyState icon={<BookOpen/>} title="Sem temas cadastrados" text="As categorias das suas mensagens aparecerão aqui."/>}
        </section>
        <section className="panel"><div className="section-heading"><div><span className="eyebrow">PRÓXIMAS DATAS</span><h3>Agenda de ministrações</h3></div><button className="text-link" onClick={()=>setPage('agenda')}>Ver agenda <ChevronRight size={15}/></button></div>
          {nextEvents.length ? nextEvents.map(item=><div className="agenda-row" key={item.id}><div className="date-tile"><b>{item.date.slice(8,10)}</b><small>{new Date(item.date+'T12:00:00').toLocaleDateString('pt-BR',{month:'short'})}</small></div><div className="list-main"><strong>{item.title}</strong><small>{formatDate(item.date)} · {item.place || 'Local não informado'}</small></div></div>) : <EmptyState icon={<CalendarDays/>} title="Nenhum compromisso futuro" text="Os próximos compromissos cadastrados na agenda aparecerão aqui."/>}
        </section>
      </div>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">LOCAIS REGISTRADOS</span><h3>Igrejas e locais visitados</h3></div><span className="count-pill">{places.length}</span></div>
        {places.length ? <div className="quick-grid">{places.map(place=><div className="quick-card" key={place}><span className="quick-icon"><BookOpen/></span><strong>{place}</strong></div>)}</div> : <EmptyState icon={<BookOpen/>} title="Nenhum local registrado" text="Os locais serão contabilizados quando você salvar ministrações no histórico."/>}
        <Button variant="secondary" onClick={()=>setPage('history')}>Abrir histórico de pregações</Button>
      </section>
    </div>;
  }

  function renderHome() {
    return <div className="page-stack">
      <section className="home-greeting">
        <div className="home-avatar">{accountInitials}</div>
        <div className="home-greeting-copy"><span className="eyebrow">BEM-VINDO AO MEU PÚLPITO</span><h2>Olá, <strong>{accountName}</strong></h2><p>Seu espaço para estudar, organizar e ministrar.</p></div>
        <div className="home-greeting-date"><span>HOJE</span><strong>{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</strong></div>
      </section>
      <section className="daily-verse-card" aria-label="Versículo do dia">
        <div className="daily-verse-mark"><BookOpen size={19} /></div>
        <div className="daily-verse-content">
          <div className="daily-verse-topline">
            <span className="eyebrow">VERSÍCULO DO DIA</span>
            <span className="daily-verse-source">ALMEIDA 1911 · DOMÍNIO PÚBLICO</span>
          </div>
          <p className="daily-verse-quote">“{dailyVerse.text}”</p>
          <div className="daily-verse-bottom">
            <strong>{dailyVerse.reference}</strong>
            <button className="daily-verse-link" type="button" onClick={openDailyVerseInReader} aria-label={'Ir para ' + dailyVerse.reference + ' na Bíblia'} title="Abrir este livro na Bíblia"><BookOpen size={13} /> Ir para o livro</button>
          </div>
        </div>
      </section>
      <section className="welcome-card">
        <div className="welcome-copy">
          <span className="eyebrow">COMECE POR AQUI</span>
          <h2>Sua próxima <em>mensagem</em> começa aqui.</h2>
          <p>Reúna referências, organize suas ideias e prepare-se para ministrar com confiança.</p>
          <Button onClick={openNewMessage}><Plus size={17} /> Criar nova mensagem</Button>
        </div>
        <div className="welcome-mark"><BookOpen size={74} strokeWidth={1.15} /><span>MEU PÚLPITO</span></div>
      </section>
      <section className="stats-grid">
        <div className="stat-card"><span>Mensagens salvas</span><strong>{messages.length}</strong><FileText size={20} /></div>
        <div className="stat-card"><span>Compromissos</span><strong>{events.length}</strong><CalendarDays size={20} /></div>
        <div className="stat-card"><span>Anotações</span><strong>{notes.length}</strong><NotebookPen size={20} /></div>
      </section>
      <div className="section-heading"><div><span className="eyebrow">ACESSO RÁPIDO</span><h3>O que você deseja fazer?</h3></div></div>
      <section className="quick-grid">
        <button className="quick-card" onClick={openNewMessage}><span className="quick-icon"><FileText /></span><strong>Nova mensagem</strong><small>Comece um novo esboço</small></button>
        <button className="quick-card" onClick={() => setPage('bible')}><span className="quick-icon"><BookOpen /></span><strong>Estudar referências</strong><small>Guarde textos e observações</small></button>
        <button className="quick-card" onClick={() => setPage('agenda')}><span className="quick-icon"><CalendarDays /></span><strong>Adicionar compromisso</strong><small>Organize sua agenda</small></button>
        <button className="quick-card" onClick={() => setPage('notes')}><span className="quick-icon"><Lightbulb /></span><strong>Anotar uma ideia</strong><small>Não perca uma inspiração</small></button>
        <button className="quick-card" onClick={() => setPage('studies')}><span className="quick-icon"><GraduationCap /></span><strong>Estudos bíblicos</strong><small>Pesquise e organize por tema</small></button>
      </section>
      <div className="content-columns">
        <section className="panel">
          <div className="section-heading"><div><span className="eyebrow">SEU CONTEÚDO</span><h3>Mensagens recentes</h3></div><button className="text-link" onClick={() => setPage('messages')}>Ver todas <ChevronRight size={15} /></button></div>
          {messages.length === 0 ? <EmptyState icon={<Library />} title="Sua biblioteca começa aqui" text="Crie sua primeira mensagem para organizar seus estudos neste espaço." /> :
            messages.slice().sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0,4).map(item =>
              <div className="list-row" key={item.id}><div className="list-icon"><FileText size={18} /></div><div className="list-main"><strong>{item.title}</strong><small>{item.reference || item.category} · {formatDate(item.date)}</small></div><button className="icon-button" onClick={() => openEditor(item)} aria-label="Abrir mensagem"><ChevronRight size={18} /></button></div>
            )}
        </section>
        <section className="panel">
          <div className="section-heading"><div><span className="eyebrow">PRÓXIMOS DIAS</span><h3>Agenda</h3></div><button className="text-link" onClick={() => setPage('agenda')}>Abrir agenda <ChevronRight size={15} /></button></div>
          {upcomingEvents.length === 0 ? <EmptyState icon={<CalendarDays />} title="Nenhum compromisso cadastrado" text="Adicione datas e locais das próximas ministrações." /> :
            upcomingEvents.slice(0,4).map(item => <div className="list-row" key={item.id}><div className="date-tile"><b>{item.date.slice(8,10)}</b><small>{new Date(item.date + 'T12:00:00').toLocaleDateString('pt-BR',{month:'short'})}</small></div><div className="list-main"><strong>{item.title}</strong><small>{item.time || 'Horário a definir'} · {item.place || 'Local não informado'}</small></div></div>)}
        </section>
      </div>
    </div>;
  }

  function renderMessages() {
    return <div className="page-stack">
      <div className="toolbar"><div className="search-box"><Search size={18} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por título ou referência..." /></div><Button onClick={openNewMessage}><Plus size={17} /> Nova mensagem</Button></div>
      <section className="panel">
        <div className="section-heading"><div><span className="eyebrow">ORGANIZAÇÃO</span><h3>Pastas de pregações</h3></div></div>
        <div className="form-row">
          <label className="field-label">Mostrar pasta<select value={activeMessageFolder} onChange={e => setActiveMessageFolder(e.target.value)}><option>Todas</option>{messageFolders.map(folder => <option key={folder}>{folder}</option>)}</select></label>
          <label className="field-label">Nova pasta<input value={newMessageFolder} onChange={e => setNewMessageFolder(e.target.value)} placeholder="Ex.: Casamento, Família..." /></label>
          <div style={{display:'flex',alignItems:'end'}}><Button variant="secondary" onClick={() => { const name=newMessageFolder.trim(); if(name && !messageFolders.some(x=>x.toLowerCase()===name.toLowerCase())) { setMessageFolders(v=>[...v,name]); setNewMessageFolder(''); setActiveMessageFolder(name); } }} disabled={!newMessageFolder.trim()}><Plus size={15}/> Criar pasta</Button></div>
        </div>
      </section>
      {filteredMessages.length === 0 ? <EmptyState icon={<FileText />} title={search ? 'Nenhum resultado encontrado' : 'Ainda não há mensagens'} text={search ? 'Tente outro título ou referência bíblica.' : 'Crie uma mensagem para começar sua biblioteca pessoal.'} /> :
        <div className="message-grid">{filteredMessages.map(item => <article className="message-card" key={item.id}>
          <div className="message-card-top"><span className="category-pill">{item.category}</span><button className="icon-button danger-icon" onClick={() => deleteMessage(item.id)} aria-label="Excluir"><Trash2 size={17} /></button></div>
          <label className="field-label">Pasta<select value={item.folder || 'Geral'} onChange={e => setMessages(current => current.map(m => m.id === item.id ? { ...m, folder: e.target.value } : m))}>{messageFolders.map(folder => <option key={folder}>{folder}</option>)}</select></label>
          <h3>{item.title}</h3><p className="message-reference">{item.reference || 'Sem referência bíblica'}</p>
          <p className="message-preview">{item.introduction || item.topics[0]?.explanation || 'Abra para continuar organizando esta mensagem.'}</p>
          <div className="message-card-footer"><small>Atualizada em {formatDate(item.date)}</small><div className="card-actions"><Button variant="secondary" onClick={() => openEditor(item)}>Editar</Button><Button onClick={() => beginPreaching(item.id)}><Play size={14} /> Pregar</Button></div></div>
          <button className="slide-link" onClick={() => beginSlides(item.id)}><Presentation size={15} /> Preparar apresentação</button>
          <div className="card-actions"><Button variant="secondary" onClick={() => exportMessageFile(item)}><Download size={14}/> Arquivo Meu Púlpito</Button><Button variant="secondary" onClick={() => exportMessageWord(item)}>Word</Button><Button variant="secondary" onClick={() => downloadMessagePdf(item)}><Download size={14}/> PDF</Button><Button variant="secondary" onClick={() => shareMessagePdfWhatsApp(item)}><MessageCircle size={14}/> WhatsApp PDF</Button><Button variant="secondary" onClick={() => printMessage(item)}><Printer size={14}/> Imprimir</Button></div>
        </article>)}</div>}
    </div>;
  }


  useEffect(() => {
    if (page !== 'editor' || !draft?.reference.trim()) {
      setDraftVerseText(''); setDraftVerseStatus(''); setDraftVerseLoadedReference('');
      return;
    }
    const raw = draft.reference.trim().replace(/\s+/g, ' ');
    const plain = raw.match(/^(.+?)\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/);
    const query = plain ? plain[1] + ' ' + plain[2] + ':' + plain[3] + (plain[4] ? '-' + plain[4] : '') : raw;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setDraftVerseLoading(true); setDraftVerseStatus('Buscando versículo na tradução selecionada...');
      try {
        const parseResponse = await fetch(BIBLE_API + '/parse?q=' + encodeURIComponent(query) + '&version=' + encodeURIComponent(readerVersion) + '&locale=pt-br', {signal:controller.signal});
        const parsePayload = await parseResponse.json();
        if (!parseResponse.ok) throw new Error(parsePayload?.error?.message || 'Referência bíblica não encontrada.');
        const parsed = parsePayload.data;
        const passageResponse = await fetch(BIBLE_API + '/' + encodeURIComponent(readerVersion) + '/' + encodeURIComponent(parsed.book_slug) + '/' + parsed.chapter + '?locale=pt-br', {signal:controller.signal});
        const passagePayload = await passageResponse.json();
        if (!passageResponse.ok) throw new Error(passagePayload?.error?.message || 'Não foi possível carregar o capítulo.');
        const allVerses: string[] = passagePayload.data?.verses || [];
        const start = parsed.verse_start ?? 1;
        const end = parsed.verse_end ?? parsed.verse_start ?? allVerses.length;
        const text = allVerses.slice(start - 1, end).filter(Boolean).join(' ');
        if (!text) throw new Error('Não encontrei o texto para essa referência.');
        const canonicalRaw = (parsed.book_name || parsed.book || plain?.[1] || '').toString().trim();
        const canonicalBook = canonicalRaw ? canonicalRaw.charAt(0).toLocaleUpperCase('pt-BR') + canonicalRaw.slice(1) : '';
        const formattedReference = canonicalBook ? canonicalBook + ' ' + parsed.chapter + ':' + start + (end > start ? '-' + end : '') : query;
        setDraftVerseText(text);
        setDraftVerseLoadedReference(formattedReference);
        setDraftVerseStatus('Versículo carregado automaticamente.');
        // Padroniza o próprio campo: "joao 3 16" passa a "João 3:16".
        if (formattedReference && formattedReference !== draft.reference.trim()) {
          setDraft(current => current && current.id === draft.id ? { ...current, reference: formattedReference } : current);
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
        setDraftVerseText(''); setDraftVerseLoadedReference('');
        setDraftVerseStatus(error instanceof Error ? error.message : 'Não foi possível carregar o versículo.');
      } finally {
        if (!controller.signal.aborted) setDraftVerseLoading(false);
      }
    }, 550);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [page, draft?.id, draft?.reference, readerVersion]);

  function renderEditor() {
    if (!draft) return <EmptyState icon={<FileText />} title="Nenhuma mensagem selecionada" text="Volte à biblioteca e escolha uma mensagem." />;
    return <div className="page-stack editor-page">
      <div className="editor-toolbar"><Button variant="ghost" onClick={() => setPage('messages')}><ArrowLeft size={17} /> Voltar</Button><span className={'save-hint' + (draftSaveStatus === 'error' ? ' save-hint-error' : '')}>{draftSaveStatus === 'saving' ? <RefreshCw size={15} /> : <CheckCircle2 size={15} />}{draftSaveStatus === 'saving' ? 'Salvando rascunho...' : draftSaveStatus === 'saved' ? 'Rascunho salvo neste aparelho' : draftSaveStatus === 'error' ? 'Não foi possível salvar automaticamente' : 'Salvamento automático ativo'}</span><Button onClick={saveDraft} disabled={!draft.title.trim()}>Salvar mensagem</Button></div>
      <section className="panel form-panel"><span className="eyebrow">EXPORTAR E COMPARTILHAR</span><h3>Esta mensagem</h3><div className="settings-actions"><Button variant="secondary" onClick={() => exportMessageWord(draft)}>Exportar Word</Button><Button variant="secondary" onClick={() => downloadMessagePdf(draft)}><Download size={16}/> Baixar PDF</Button><Button variant="secondary" onClick={() => shareMessagePdfWhatsApp(draft)}><MessageCircle size={16}/> WhatsApp PDF</Button><Button variant="secondary" onClick={() => printMessage(draft)}><Printer size={16}/> Imprimir</Button></div><small className="muted">As notas particulares não são enviadas pelo WhatsApp.</small></section>
      <section className="panel form-panel">
        <span className="eyebrow">IDENTIFICAÇÃO</span><h3>Informações principais</h3>
        <label className="field-label">Título da mensagem<input value={draft.title} onChange={e => updateDraft({title:e.target.value})} placeholder="Ex.: A fé que permanece" /></label>
        <div className="form-row">
          <label className="field-label">Referência bíblica<input value={draft.reference} onChange={e => updateDraft({reference:e.target.value})} placeholder="Ex.: João 3:16 ou João 3 16" /></label>
          <label className="field-label">Tradução do versículo<select value={readerVersion} onChange={e => setReaderVersion(e.target.value)}>{OPEN_BIBLE_VERSIONS.map(version => <option key={version.id} value={version.id}>{version.short} — {version.label}</option>)}</select></label>
          <div className="bible-reference-preview">
            <div className="section-heading"><strong>Texto bíblico</strong>{draftVerseLoading && <span className="muted">Carregando...</span>}</div>
            {draftVerseText ? <><small className="muted">{draftVerseLoadedReference} · {readerVersion.toUpperCase()}</small><p>{draftVerseText}</p><Button variant="secondary" onClick={() => updateDraft({introduction: (draft.introduction.trim() ? draft.introduction.trim() + '\\n\\n' : '') + draftVerseLoadedReference + '\\n' + draftVerseText})}>Adicionar à introdução</Button></> : <small className="muted">{draftVerseStatus || 'Digite uma referência para carregar o texto automaticamente.'}</small>}
          </div>
          <label className="field-label">Categoria<select value={draft.category} onChange={e => updateDraft({category:e.target.value})}><option>Sermão</option><option>Estudo bíblico</option><option>Mensagem</option><option>Devocional</option></select></label>
          <label className="field-label">Data<input type="date" value={draft.date} onChange={e => updateDraft({date:e.target.value})} /></label>
        </div>
      </section>
      <section className="panel form-panel"><span className="eyebrow">ABERTURA</span><h3>Introdução</h3><textarea rows={4} value={draft.introduction} onChange={e => updateDraft({introduction:e.target.value})} placeholder="Apresente o tema, o contexto e a ideia central da mensagem..." /></section>
      <section className="panel form-panel">
        <div className="section-heading"><div><span className="eyebrow">DESENVOLVIMENTO</span><h3>Tópicos da mensagem</h3></div><Button variant="secondary" onClick={() => updateDraft({topics:[...draft.topics,blankTopic()]})}><Plus size={16} /> Adicionar tópico</Button></div>
        {draft.topics.map((topic,index) => <div className="topic-editor" key={topic.id}>
          <div className="topic-heading"><strong>Tópico {index + 1}</strong><button className="icon-button danger-icon" onClick={() => updateDraft({topics:draft.topics.filter(item => item.id !== topic.id)})} aria-label="Remover tópico"><Trash2 size={16} /></button></div>
          <label className="field-label">Título do tópico<input value={topic.title} onChange={e => updateTopic(topic.id,{title:e.target.value})} placeholder="Ex.: A confiança em Deus" /></label>
          <label className="field-label">Versículo base<input value={topic.verse} onChange={e => updateTopic(topic.id,{verse:e.target.value})} placeholder="Referência ou texto bíblico" /></label>
          <label className="field-label">Explicação e observações<textarea rows={3} value={topic.explanation} onChange={e => updateTopic(topic.id,{explanation:e.target.value})} placeholder="Desenvolva a ideia principal..." /></label>
          <div className="form-row">
            <label className="field-label">Aplicação<textarea rows={3} value={topic.application} onChange={e => updateTopic(topic.id,{application:e.target.value})} placeholder="Como aplicar à vida?" /></label>
            <label className="field-label">Ilustração ou exemplo<textarea rows={3} value={topic.illustration} onChange={e => updateTopic(topic.id,{illustration:e.target.value})} placeholder="História, exemplo ou comparação..." /></label>
          </div>
        </div>)}
      </section>
      <section className="panel form-panel"><span className="eyebrow">ENCERRAMENTO</span><h3>Conclusão e apelo</h3><textarea rows={4} value={draft.conclusion} onChange={e => updateDraft({conclusion:e.target.value})} placeholder="Registre a conclusão, o convite e os pontos finais..." /></section>
      <section className="panel form-panel"><span className="eyebrow">USO PESSOAL</span><h3>Notas particulares</h3><textarea rows={3} value={draft.notes} onChange={e => updateDraft({notes:e.target.value})} placeholder="Lembretes para sua preparação..." /></section>
      <div className="bottom-save"><Button onClick={saveDraft} disabled={!draft.title.trim()}>Salvar mensagem</Button></div>
    </div>;
  }

  function startProjectorSession() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    if (!window.crypto?.getRandomValues) {
      setProjectorRoomStatus('error');
      return;
    }
    const random = new Uint8Array(10);
    window.crypto.getRandomValues(random);
    const code = Array.from(random, value => alphabet[value % alphabet.length]).join('');
    setProjectorDisplayData(null);
    setProjectorCopyNotice('');
    setProjectorRoomStatus('connecting');
    setProjectorRoomCode(code);
  }

  function stopProjectorSession() {
    // O efeito do canal envia o encerramento antes de desconectar o telão.
    if (projectorLocalMode) stopLocalProjectorConnection();
    setProjectorRoomCode('');
    setProjectorRoomStatus('idle');
    setProjectorCopyNotice('');
  }

  async function copyProjectorLink() {
    if (!projectorRoomCode) return;
    // Usa sempre o endereço público do PWA: no APK Android, a origem local
    // do WebView não pode ser aberta pelo computador conectado ao projetor.
    const url = new URL('https://ademirrosa.github.io/Meu-Pulpito/');
    url.searchParams.set('data-show', '1');
    try {
      await navigator.clipboard.writeText(url.toString());
      setProjectorCopyNotice('Link da tela copiado! Abra no computador do Data Show e digite o código acima.');
    } catch {
      window.prompt('Copie este link, abra no computador do Data Show e digite o código acima:', url.toString());
    }
  }

  function renderProjectorConnectionPanel() {
    if (projectorLocalRole === 'controller' && projectorLocalMode) {
      const localStatusText = projectorLocalStatus === 'connected' ? 'Conectado pela rede local. A apresentação está sincronizada sem internet.'
        : projectorLocalStatus === 'reconnecting' ? 'A conexão caiu momentaneamente. Tentando reconectar automaticamente; o último versículo permanece no telão.'
        : projectorLocalStatus === 'waiting-answer' ? 'Mostre o QR abaixo para a câmera do computador do Data Show.'
        : projectorLocalStatus === 'error' ? 'Não foi possível concluir a conexão local.'
        : 'Aponte a câmera para o QR exibido na tela do Data Show.';
      return <section className="projector-connect-panel is-active projector-local-controller">
        <div className="projector-connect-copy">
          <span className="projector-connect-eyebrow">MODO LOCAL • SEM INTERNET</span>
          <strong className="projector-local-status-title">{projectorLocalStatus === 'connected' ? 'Data Show conectado' : projectorLocalStatus === 'reconnecting' ? 'Reconectando Data Show' : 'Conectar pela rede Wi-Fi'}</strong>
          <p className="projector-connect-status">{localStatusText}</p>
          {projectorQrScanPurpose === 'offer' && renderProjectorQrScanner('Aponte a câmera do aparelho para o QR exibido no computador do telão.')}
          {projectorLocalStatus === 'scanning' && !projectorQrScanPurpose && <Button variant="secondary" onClick={() => { setProjectorLocalError(''); setProjectorQrScanPurpose('offer'); }}><Wifi size={15}/> Ler QR do Data Show</Button>}
          {projectorLocalAnswerQr && <div className="projector-local-qr-card"><img src={projectorLocalAnswerQr} alt="QR de resposta para conectar o Data Show"/><p>Mostre este QR para a câmera do computador do telão.</p></div>}
          {projectorLocalError && <small className="projector-local-error" role="alert">{projectorLocalError}</small>}
        </div>
        <div className="projector-connect-actions">
          {projectorLocalStatus === 'error' && <Button onClick={startLocalProjectorController}><Wifi size={15}/> Tentar novamente</Button>}
          <Button variant="secondary" onClick={stopLocalProjectorConnection}>Encerrar modo local</Button>
        </div>
      </section>;
    }
    if (!projectorRoomCode) {
      return <section className="projector-connect-panel">
        <div className="projector-connect-copy">
          <strong><MonitorPlay size={17} /> Projetar em uma segunda tela</strong>
          <p>Copie o link para o computador conectado ao projetor. Na tela que abrir, digite o código mostrado aqui. Não precisa do Holyrics.</p>
          <p className="projector-local-hint">Antes do culto, abra o MEU PÚLPITO nos dois aparelhos enquanto houver internet. Depois, conecte ambos à mesma rede Wi-Fi; ela não precisa ter acesso à internet.</p>
        </div>
        <div className="projector-connect-actions">
          <Button onClick={startProjectorSession}><Presentation size={16} /> Conectar Data Show</Button>
          <Button variant="secondary" onClick={startLocalProjectorController}><Wifi size={16}/> Conectar sem internet</Button>
        </div>
      </section>;
    }
    const statusText = projectorRoomStatus === 'connected'
      ? 'Data Show conectado e sincronizado.'
      : projectorRoomStatus === 'reconnecting'
        ? 'Conexão interrompida. Tentando reconectar automaticamente...'
        : projectorRoomStatus === 'error'
          ? 'Não foi possível conectar. Verifique a internet e tente novamente.'
          : projectorRoomStatus === 'connecting'
            ? 'Preparando a conexão...'
            : 'Aguardando o dispositivo do Data Show entrar.';
    return <section className="projector-connect-panel is-active">
      <div className="projector-connect-copy">
        <span className="projector-connect-eyebrow">CÓDIGO DE CONEXÃO</span>
        <strong className="projector-connect-code">{projectorRoomCode}</strong>
        <p className={'projector-connect-status ' + projectorRoomStatus}><span />{statusText}</p>
        {projectorCopyNotice && <small className="projector-copy-notice">{projectorCopyNotice}</small>}
      </div>
      <div className="projector-connect-actions">
        <Button onClick={() => void copyProjectorLink()}><Copy size={15} /> Copiar link do telão</Button>
        <Button variant="secondary" onClick={stopProjectorSession}>Encerrar</Button>
      </div>
    </section>;
  }

  function enterProjectorFullscreen() {
    if (document.fullscreenElement) return;
    const request = document.documentElement.requestFullscreen;
    if (request) void request.call(document.documentElement).catch(() => {});
  }

  function closeLocalProjectorPeer() {
    const channel = projectorLocalDataChannelRef.current;
    projectorLocalDataChannelRef.current = null;
    if (channel && channel.readyState !== 'closed') channel.close();
    const peer = projectorLocalPeerRef.current;
    projectorLocalPeerRef.current = null;
    if (peer) peer.close();
  }

  function stopLocalProjectorConnection() {
    closeLocalProjectorPeer();
    setProjectorLocalMode(false);
    setProjectorLocalRole(null);
    setProjectorLocalStatus('idle');
    setProjectorLocalOfferQr('');
    setProjectorLocalAnswerQr('');
    setProjectorLocalError('');
    setProjectorQrScanPurpose(null);
    setProjectorDisplayData(null);
    setProjectorDisplayStatus('connecting');
  }

  async function waitForLocalIceGathering(peer: RTCPeerConnection) {
    if (peer.iceGatheringState === 'complete') return;
    await new Promise<void>(resolve => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timeout);
        peer.removeEventListener('icegatheringstatechange', onChange);
        resolve();
      };
      const onChange = () => { if (peer.iceGatheringState === 'complete') finish(); };
      const timeout = window.setTimeout(finish, 15000);
      peer.addEventListener('icegatheringstatechange', onChange);
    });
  }

  async function createLocalPairingQr(type: 'offer' | 'answer', sdp: string) {
    return QRCode.toDataURL(JSON.stringify({ type, sdp }), {
      errorCorrectionLevel: 'L', margin: 2, width: 560, color: { dark: '#071426', light: '#FFFFFF' }
    });
  }

  function renderProjectorQrScanner(instruction: string) {
    if (!projectorQrScanPurpose) return null;
    return <div className="projector-local-scanner">
      <video ref={projectorQrVideoRef} autoPlay muted playsInline />
      <p>{instruction}</p>
      <button type="button" onClick={() => setProjectorQrScanPurpose(null)}>Cancelar leitura</button>
    </div>;
  }

  function watchLocalProjectorPeer(peer: RTCPeerConnection, role: 'controller' | 'display') {
    peer.onconnectionstatechange = () => {
      if (projectorLocalPeerRef.current !== peer) return;
      if (peer.connectionState === 'connected') {
        setProjectorLocalStatus('connected');
        setProjectorLocalError('');
        if (role === 'display') setProjectorDisplayStatus('connected');
        else {
          // Ao recuperar a rede, reenvia imediatamente a posição atual da pregação.
          const channel = projectorLocalDataChannelRef.current;
          const payload = projectorPayloadRef.current;
          if (channel?.readyState === 'open' && payload) {
            try { channel.send(JSON.stringify(payload)); } catch { /* nova tentativa na próxima atualização */ }
          }
        }
      } else if (peer.connectionState === 'disconnected') {
        setProjectorLocalStatus('reconnecting');
        setProjectorLocalError('');
        if (role === 'display') setProjectorDisplayStatus('reconnecting');
      } else if (peer.connectionState === 'failed') {
        setProjectorLocalStatus('error');
        setProjectorLocalError('A conexão não conseguiu se recuperar. Para restabelecer, será necessário fazer o pareamento novamente pelo QR Code.');
        if (role === 'display') setProjectorDisplayStatus('error');
      } else if (peer.connectionState === 'connecting') {
        setProjectorLocalStatus(previous => previous === 'reconnecting' ? 'reconnecting' : 'connecting');
      }
    };
  }

  async function startLocalProjectorDisplay() {
    enterProjectorFullscreen();
    closeLocalProjectorPeer();
    setProjectorLocalMode(true);
    setProjectorLocalRole('display');
    setProjectorLocalStatus('preparing');
    setProjectorLocalOfferQr('');
    setProjectorLocalAnswerQr('');
    setProjectorLocalError('');
    setProjectorDisplayData(null);
    try {
      const peer = new RTCPeerConnection({ iceServers: [] });
      projectorLocalPeerRef.current = peer;
      const channel = peer.createDataChannel('meu-pulpito-presentation', { ordered: true });
      projectorLocalDataChannelRef.current = channel;
      channel.onopen = () => {
        setProjectorLocalStatus('connected');
        setProjectorLocalError('');
      };
      channel.onclose = () => {
        if (projectorLocalPeerRef.current !== peer) return;
        setProjectorLocalStatus('error');
        setProjectorLocalError('O canal de apresentação foi encerrado. Gere um novo QR para conectar novamente.');
      };
      watchLocalProjectorPeer(peer, 'display');
      channel.onmessage = event => {
        try {
          const next = JSON.parse(String(event.data)) as ProjectorPresentation;
          if (typeof next?.title !== 'string' || typeof next?.text !== 'string') return;
          setProjectorDisplayData(next);
          setProjectorDisplayStatus('connected');
        } catch { /* ignora pacotes inválidos */ }
      };
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await waitForLocalIceGathering(peer);
      const sdp = peer.localDescription?.sdp;
      if (!sdp) throw new Error('Não foi possível preparar o convite de conexão local.');
      setProjectorLocalOfferQr(await createLocalPairingQr('offer', sdp));
      setProjectorLocalStatus('waiting-answer');
      setProjectorQrScanPurpose('answer');
    } catch (error) {
      setProjectorLocalStatus('error');
      setProjectorLocalError(error instanceof Error ? error.message : 'Não foi possível iniciar a conexão local.');
    }
  }

  function startLocalProjectorController() {
    closeLocalProjectorPeer();
    setProjectorLocalMode(true);
    setProjectorLocalRole('controller');
    setProjectorLocalStatus('scanning');
    setProjectorLocalOfferQr('');
    setProjectorLocalAnswerQr('');
    setProjectorLocalError('');
    setProjectorQrScanPurpose('offer');
  }

  async function acceptLocalProjectorOffer(raw: string) {
    try {
      const signal = JSON.parse(raw) as { type?: string; sdp?: string };
      if (signal.type !== 'offer' || typeof signal.sdp !== 'string') throw new Error('Este QR não contém um convite válido do Data Show.');
      closeLocalProjectorPeer();
      setProjectorLocalStatus('connecting');
      setProjectorLocalError('');
      const peer = new RTCPeerConnection({ iceServers: [] });
      projectorLocalPeerRef.current = peer;
      watchLocalProjectorPeer(peer, 'controller');
      peer.ondatachannel = event => {
        const channel = event.channel;
        projectorLocalDataChannelRef.current = channel;
        channel.onopen = () => {
          setProjectorLocalStatus('connected');
          setProjectorLocalError('');
          setProjectorLocalAnswerQr('');
          const payload = projectorPayloadRef.current;
          if (payload) {
            try { channel.send(JSON.stringify(payload)); } catch { /* aguarda próxima atualização */ }
          }
        };
        channel.onclose = () => {
          if (projectorLocalPeerRef.current !== peer) return;
          setProjectorLocalStatus('error');
          setProjectorLocalError('O canal de apresentação foi encerrado. Faça o pareamento novamente pelo QR Code.');
        };
      };
      await peer.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await waitForLocalIceGathering(peer);
      const sdp = peer.localDescription?.sdp;
      if (!sdp) throw new Error('Não foi possível preparar a resposta de conexão local.');
      setProjectorLocalAnswerQr(await createLocalPairingQr('answer', sdp));
      setProjectorLocalStatus('waiting-answer');
    } catch (error) {
      setProjectorLocalStatus('error');
      setProjectorLocalError(error instanceof Error ? error.message : 'Não foi possível ler o QR do Data Show.');
    }
  }

  async function acceptLocalProjectorAnswer(raw: string) {
    try {
      const signal = JSON.parse(raw) as { type?: string; sdp?: string };
      if (signal.type !== 'answer' || typeof signal.sdp !== 'string') throw new Error('Este QR não contém uma resposta válida do aparelho do pregador.');
      const peer = projectorLocalPeerRef.current;
      if (!peer) throw new Error('A conexão local foi reiniciada. Gere um novo QR.');
      await peer.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
      setProjectorLocalStatus('connecting');
      setProjectorLocalError('');
    } catch (error) {
      setProjectorLocalStatus('error');
      setProjectorLocalError(error instanceof Error ? error.message : 'Não foi possível concluir o pareamento local.');
    }
  }

  function connectProjectorDisplay() {
    enterProjectorFullscreen();
    const code = projectorCodeInput.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (code.length !== 10) {
      setProjectorCodeError('Digite o código completo de 10 caracteres exibido no tablet.');
      return;
    }
    setProjectorCodeError('');
    setProjectorDisplayData(null);
    setProjectorDisplayStatus('connecting');
    setProjectorDisplayCode(code);
    const url = new URL(window.location.href);
    url.searchParams.delete('data-show');
    url.searchParams.set('projector', code);
    window.history.replaceState({}, '', url.toString());
  }

  function resetProjectorDisplayCode() {
    setProjectorDisplayCode('');
    setProjectorCodeInput('');
    setProjectorCodeError('');
    setProjectorDisplayData(null);
    setProjectorDisplayStatus('connecting');
    const url = new URL(window.location.href);
    url.searchParams.delete('projector');
    url.searchParams.set('data-show', '1');
    window.history.replaceState({}, '', url.toString());
  }

  function renderProjectorDisplay() {
    const current = projectorDisplayData;
    const statusText = projectorLocalMode
      ? projectorLocalStatus === 'connected' ? 'AO VIVO • REDE LOCAL'
        : projectorLocalStatus === 'reconnecting' ? 'TENTANDO RECONEXÃO • REDE LOCAL'
        : projectorLocalStatus === 'error' ? 'FALHA NA CONEXÃO LOCAL'
        : projectorLocalStatus === 'waiting-answer' ? 'AGUARDANDO RESPOSTA'
        : 'PREPARANDO CONEXÃO LOCAL'
      : !projectorDisplayCode ? 'AGUARDANDO CÓDIGO'
      : projectorDisplayStatus === 'connected' ? 'AO VIVO'
      : projectorDisplayStatus === 'ended' ? 'APRESENTAÇÃO ENCERRADA'
      : projectorDisplayStatus === 'reconnecting' ? 'TENTANDO RECONEXÃO'
      : projectorDisplayStatus === 'error' ? 'FALHA NA CONEXÃO' : 'AGUARDANDO CONEXÃO';
    const contentSize = current ? Math.min(5.2, Math.max(2.8, current.fontSize / 10)) : 3.4;
    return <main className={'projector-screen' + (current?.mode === 'preach' ? ' projector-screen-preach-only' : '')} onPointerDownCapture={enterProjectorFullscreen} aria-live="polite">
      <div className="projector-screen-top">
        <span className="projector-screen-brand">MEU PÚLPITO</span>
        <span className="projector-screen-label">PALAVRA • FÉ • EDIFICAÇÃO</span>
      </div>
      {!projectorDisplayCode && !projectorLocalMode ? <section className="projector-screen-entry">
        <div className="projector-screen-waiting-mark"><MonitorPlay size={34} /></div>
        <span className="projector-screen-reference">TELA DE PROJEÇÃO</span>
        <h1>Conectar ao Data Show</h1>
        <p>Digite o código de 10 caracteres que aparece no tablet do pregador.</p>
        <form className="projector-code-form" onSubmit={event => { event.preventDefault(); connectProjectorDisplay(); }}>
          <input
            aria-label="Código de conexão do MEU PÚLPITO"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={10}
            value={projectorCodeInput}
            onChange={event => { setProjectorCodeInput(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)); setProjectorCodeError(''); }}
            placeholder="DIGITE O CÓDIGO"
          />
          <button type="submit"><MonitorPlay size={18} /> CONECTAR</button>
        </form>
        {projectorCodeError && <p className="projector-code-error" role="alert">{projectorCodeError}</p>}
        <p className="projector-screen-entry-hint">Não precisa do Holyrics. A conexão é feita diretamente pelo MEU PÚLPITO.</p>
        <button type="button" className="projector-offline-start" onClick={() => void startLocalProjectorDisplay()}><Wifi size={17}/> Conectar sem internet</button>
      </section> : current ? <section className={'projector-screen-content' + (current.mode === 'preach' ? ' projector-screen-preach-content' : '')}>
        {current.mode === 'preach' ? <>
          <h1>{current.title}</h1>
          {current.referenceVisible && current.reference && <div className="projector-screen-reference-panel">
            <span className="projector-screen-reference">{current.reference}</span>
            <small className="projector-screen-translation">TRADUÇÃO: {current.referenceVersion}</small>
            {current.referenceLoading ? <p>Carregando texto bíblico…</p>
              : current.referenceError ? <p>{current.referenceError}</p>
               : current.referenceText && <>
                <p className="projector-screen-reference-text">{current.referenceText}</p>
                <small className="projector-screen-verse-counter">VERSÍCULO {current.referenceVerseIndex + 1} DE {current.referenceVerseTotal}</small>
              </>}
          </div>}
        </> : <>
          <span className="projector-screen-reference">{current.reference}</span>
          <h1>{current.title}</h1>
          <div className="projector-screen-text" style={{ fontSize: 'clamp(25px, ' + contentSize + 'vw, 68px)' }}>{current.text}</div>
          <div className="projector-screen-footer">
            <span>{current.messageTitle}</span>
            <strong>{String(current.index + 1).padStart(2, '0')} / {String(current.total).padStart(2, '0')}</strong>
          </div>
        </>}
      </section> : projectorLocalMode ? <section className="projector-screen-local-pairing">
        <span className="projector-screen-reference">MODO LOCAL • SEM INTERNET</span>
        <h1>Conectar pela rede Wi-Fi</h1>
        <p>Deixe este QR visível. No aparelho do pregador, escolha “Conectar sem internet” e leia o código. Os dois aparelhos precisam estar na mesma rede Wi-Fi; o roteador não precisa ter internet.</p>
        {projectorLocalOfferQr && <img className="projector-screen-pairing-qr" src={projectorLocalOfferQr} alt="QR para parear o aparelho do pregador"/>}
        {projectorQrScanPurpose === 'answer' && renderProjectorQrScanner('A câmera do computador está pronta. Mostre a ela o QR de resposta que aparecerá no aparelho do pregador.')}
        {projectorLocalStatus === 'waiting-answer' && !projectorQrScanPurpose && <button type="button" className="projector-offline-start" onClick={() => { setProjectorLocalError(''); setProjectorQrScanPurpose('answer'); }}><Wifi size={16}/> Ler QR de resposta</button>}
        {projectorLocalError && <p className="projector-local-error" role="alert">{projectorLocalError}</p>}
        {projectorLocalStatus === 'error' && <button type="button" className="projector-offline-start" onClick={() => void startLocalProjectorDisplay()}><Wifi size={16}/> Gerar novo QR</button>}
      </section> : <section className="projector-screen-waiting">
        <div className="projector-screen-waiting-mark"><BookOpen size={34} /></div>
        <h1>{projectorDisplayStatus === 'ended' ? 'Apresentação encerrada' : 'Aguardando o pregador'}</h1>
        <p>{projectorDisplayStatus === 'error'
          ? 'Não foi possível conectar ao canal de apresentação. Verifique a internet e tente novamente.'
          : projectorDisplayStatus === 'ended'
            ? 'O pregador encerrou esta transmissão.'
            : 'Código conectado. A apresentação aparecerá aqui assim que o pregador iniciar.'}</p>
      </section>}
      <div className="projector-screen-bottom">
        <span className={'projector-screen-live ' + (projectorLocalMode ? (projectorLocalStatus === 'connected' ? 'connected' : projectorLocalStatus === 'error' ? 'error' : 'waiting') : projectorDisplayStatus)}><i />{statusText}</span>
        {projectorDisplayCode && <button className="projector-change-code" type="button" onClick={resetProjectorDisplayCode}>Trocar código</button>}
        {projectorLocalMode && <button className="projector-change-code" type="button" onClick={stopLocalProjectorConnection}>Encerrar conexão local</button>}
      </div>
    </main>;
  }

  function renderPreach() {
    if (!activeMessage) return <EmptyState icon={<MonitorPlay />} title="Mensagem não encontrada" text="Escolha uma mensagem na biblioteca." />;
    const current = sections[Math.min(sectionIndex, Math.max(0, sections.length - 1))];
    const referenceLines = preachReferenceText.split('\n').filter(Boolean);
    const selectedReferenceLine = referenceLines[preachReferenceVerseIndex] || '';
    const normalizedPreachReference = preachReferenceLabel.trim().replace(/\s+/g, ' ').split(/\s+[—–]\s+/)[0].trim().replace(/[–—]/g, '-').replace(/^(.+?)\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/, (_match, book, chapter, start, end) => book + ' ' + chapter + ':' + start + (end ? '-' + end : ''));
    const canChangePreachReferenceVersion = /^(.+?)\s+(\d+)(?::(\d+)(?:-(\d+))?)?$/.test(normalizedPreachReference);
    const referenceVersionSelector = canChangePreachReferenceVersion ? <label className="preach-reference-version-select">
      <span>TRADUÇÃO BÍBLICA</span>
      <select value={readerVersion} onChange={event => changePreachReferenceVersion(event.target.value)}>
        {OPEN_BIBLE_VERSIONS.map(version => <option value={version.id} key={version.id}>{version.short} — {version.label}</option>)}
      </select>
    </label> : null;
    const referenceVerseControls = referenceLines.length > 1 ? <div className="preach-reference-verse-controls">
      <Button variant="secondary" onClick={() => setPreachReferenceVerseIndex(value => Math.max(0, value - 1))} disabled={preachReferenceVerseIndex <= 0}><ChevronLeft size={15} /> Anterior</Button>
      <span>Versículo {preachReferenceVerseIndex + 1} de {referenceLines.length}</span>
      <Button variant="secondary" onClick={() => setPreachReferenceVerseIndex(value => Math.min(referenceLines.length - 1, value + 1))} disabled={preachReferenceVerseIndex >= referenceLines.length - 1}>Próximo <ChevronRight size={15} /></Button>
    </div> : null;
    return <div className={'preach-layout preach-accent-' + preachAccent + (preachFocusMode ? ' preach-focus-mode' : '')}>
      <div className="preach-top"><Button variant="ghost" onClick={() => {stopProjectorSession();setTimerRunning(false);setPage('messages');setPreachFocusMode(false);}}><ArrowLeft size={17} /> Sair do modo pregação</Button><span className="live-label"><span /> MODO PREGAÇÃO</span><span className="preach-clock"><strong>{clockNow.toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit',hour12:false})}</strong><small>{clockNow.toLocaleDateString('pt-BR', {weekday:'long',day:'2-digit',month:'long'})}</small></span><Button variant="secondary" onClick={() => setPreachAccent(value => value === 'red' ? 'gold' : 'red')}>Acento: {preachAccent === 'red' ? 'Vermelho' : 'Dourado'}</Button><Button variant="secondary" onClick={() => { setHistoryDate(today()); setHistoryPlace(''); setHistoryNotes(''); setPage('history'); }}><BookMarked size={15}/> Registrar ministração</Button><Button variant="secondary" onClick={() => setPreachFocusMode(value => !value)}>{preachFocusMode ? 'Mostrar painel' : 'Tela limpa'}</Button><button className="icon-button" onClick={() => document.documentElement.requestFullscreen?.()} aria-label="Tela cheia"><MonitorPlay size={18} /></button></div>
      {renderProjectorConnectionPanel()}
      <div className="preach-content">
        {!preachFocusMode && <p className="presentation-shortcuts">Atalhos: ← → ou Page Up / Page Down para navegar · Espaço para iniciar/pausar o cronômetro · Home/End para início/fim</p>}
        <div className="preach-message-title">
          {activeMessage.reference.trim() && <button type="button" className="preach-reference-toggle" aria-expanded={preachReferenceVisible && preachReferenceSourceId === 'main'} onClick={() => void togglePreachReference(activeMessage.reference, 'main')}>
            <BookOpen size={14} /> <span>{activeMessage.reference}</span><small>{preachReferenceVisible && preachReferenceSourceId === 'main' ? 'Ocultar texto' : 'Ver texto completo'}</small>
          </button>}
          {preachReferenceVisible && preachReferenceSourceId === 'main' && <div className="preach-reference-expanded" aria-live="polite">
            <strong>{preachReferenceLabel}</strong>
            {referenceVersionSelector}
            {preachReferenceLoading ? <p>Carregando texto bíblico…</p>
              : preachReferenceError ? <p className="preach-reference-error">{preachReferenceError}</p>
              : selectedReferenceLine && <p>{selectedReferenceLine}</p>}
            {referenceVerseControls}
          </div>}
          <h2>{activeMessage.title}</h2>
        </div>
        <div className="preach-reading-tools"><span className="eyebrow">TAMANHO DO TEXTO</span><Button variant="secondary" onClick={() => setPreachFontSize(value => Math.max(20,value-2))} disabled={preachFontSize<=20}>A−</Button><strong>{preachFontSize}px</strong><Button variant="secondary" onClick={() => setPreachFontSize(value => Math.min(48,value+2))} disabled={preachFontSize>=48}>A+</Button><Button variant="ghost" onClick={() => setPreachFontSize(30)}>Restaurar</Button></div>
        <nav className="preach-section-nav" aria-label="Navegação rápida da pregação">
          {sections.map((section, index) => <button className={index > 0 ? 'preach-topic-nav-item' : undefined} key={index} type="button" onClick={() => { setSectionIndex(index); document.getElementById('preach-section-' + index)?.scrollIntoView({behavior:'smooth',block:'start'}); }}>{String(index + 1).padStart(2,'0')} · {section.title}</button>)}
        </nav>
        <div className="preach-continuous-reading">
          {sections.map((section, index) => <section className={'preach-section' + (index > 0 && index < sections.length - 1 ? ' preach-topic-section' : index === sections.length - 1 ? ' preach-conclusion-section' : '')} id={'preach-section-' + index} key={index}>
            <span className="eyebrow">PARTE {index + 1} DE {sections.length}</span>
            <h1>{section.title}</h1>
            {section.verse?.trim() && <button type="button" className="preach-topic-verse-toggle"
              aria-expanded={preachReferenceVisible && preachReferenceSourceId === section.id}
              onClick={() => void togglePreachReference(section.verse!, section.id)}>
              <BookOpen size={15} /><span>{section.verse}</span>
              <small>{preachReferenceVisible && preachReferenceSourceId === section.id ? 'Ocultar texto' : 'Ver texto completo'}</small>
            </button>}
            {preachReferenceVisible && preachReferenceSourceId === section.id && <div className="preach-reference-expanded preach-topic-reference-expanded" aria-live="polite">
              <strong>{preachReferenceLabel}</strong>
              {referenceVersionSelector}
              {preachReferenceLoading ? <p>Carregando texto bíblico…</p>
                : preachReferenceError ? <p className="preach-reference-error">{preachReferenceError}</p>
                : selectedReferenceLine && <p>{selectedReferenceLine}</p>}
              {referenceVerseControls}
            </div>}
            {section.text && <p style={{fontSize:preachFontSize,lineHeight:1.65,whiteSpace:'pre-wrap'}}>{section.text}</p>}
          </section>)}
        </div>
      </div>
      <aside className={'timer-panel ' + timerTone + (preachVisualAlerts && timerRunning && secondsLeft > 0 && secondsLeft <= 300 && !preachPulseOnly ? ' timer-alert-pulse' : '')}>
        <span className="eyebrow">TEMPO RESTANTE</span><strong>{timerLabel}</strong>{preachVisualAlerts && timerRunning && secondsLeft <= 300 && secondsLeft > 0 && !preachPulseOnly && <span className="timer-alert-caption">{secondsLeft <= 60 ? 'ÚLTIMO MINUTO' : secondsLeft <= 120 ? 'FALTAM 2 MINUTOS' : 'FALTAM 5 MINUTOS'}</span>}
        <label>Duração <select value={duration} onChange={e => resetTimer(Number(e.target.value))}><option value={5}>5 minutos</option><option value={10}>10 minutos</option><option value={15}>15 minutos</option><option value={20}>20 minutos</option><option value={25}>25 minutos</option><option value={30}>30 minutos</option><option value={40}>40 minutos</option><option value={45}>45 minutos</option><option value={60}>60 minutos</option></select></label>
        <div className="timer-actions"><Button onClick={() => setTimerRunning(value => !value)} disabled={secondsLeft===0}>{timerRunning ? <Pause size={16} /> : <Play size={16} />}{timerRunning ? 'Pausar' : 'Iniciar'}</Button><Button variant="secondary" onClick={() => resetTimer()}><RotateCcw size={16} /> Zerar</Button></div>
        {secondsLeft === 0 && <p className="timer-finished">Tempo encerrado</p>}
      </aside>
    </div>;
  }

  function renderSlides() {
    if (!activeMessage || slideItems.length === 0) return <EmptyState icon={<Presentation />} title="Apresentação indisponível" text="Escolha uma mensagem para preparar os slides." />;
    const current = slideItems[Math.min(slideIndex, slideItems.length - 1)];
    return <div className="slides-page">
      <div className="editor-toolbar"><Button variant="ghost" onClick={() => { stopProjectorSession(); setPage('messages'); }}><ArrowLeft size={17} /> Voltar</Button><span className="save-hint">Controle da apresentação · {slideIndex + 1}/{slideItems.length}</span><Button variant="secondary" onClick={() => document.documentElement.requestFullscreen?.()}><MonitorPlay size={16} /> Tela cheia</Button></div>
      {renderProjectorConnectionPanel()}
      <p className="presentation-shortcuts">Atalhos: ← → ou Page Up / Page Down para navegar · Home/End para primeiro/último slide</p>
      <div className="slide-canvas"><span className="slide-brand">MEU PÚLPITO</span><div><span className="eyebrow">{activeMessage.reference}</span><h1>{current.title}</h1><p>{current.text || 'Adicione o conteúdo deste slide no editor da mensagem.'}</p></div><span className="slide-number">{String(slideIndex + 1).padStart(2,'0')}</span></div>
      <div className="preach-controls"><Button variant="secondary" onClick={() => setSlideIndex(value => Math.max(0,value - 1))} disabled={slideIndex === 0}><ChevronLeft /> Anterior</Button><span>Slide {slideIndex + 1} de {slideItems.length}</span><Button onClick={() => setSlideIndex(value => Math.min(slideItems.length - 1,value + 1))} disabled={slideIndex >= slideItems.length - 1}>Próximo <ChevronRight /></Button></div>
      <p className="muted center-text">Esta tela fica com o pregador como controle. Ao conectar o Data Show acima, o telão exibirá a apresentação separadamente.</p>
    </div>;
  }

  async function refreshOfflineBibleCache() {
    if (!('caches' in window)) return;
    try {
      const cache = await caches.open(OFFLINE_BIBLE_CACHE);
      const cachedEntries = await Promise.all(OFFLINE_BIBLE_FILES.map(async item => {
        const url = new URL(import.meta.env.BASE_URL + 'data/' + item.file, window.location.origin).toString();
        const response = await cache.match(url);
        if (!response) return null;
        const size = (await response.blob()).size;
        return { id: item.id, size };
      }));
      const savedEntries = cachedEntries.filter((entry): entry is { id: typeof OFFLINE_BIBLE_FILES[number]['id']; size: number } => entry !== null);
      setOfflineBibleCached(savedEntries.map(entry => entry.id));
      setOfflineBibleSizes(Object.fromEntries(savedEntries.map(entry => [entry.id, entry.size])));
      if (navigator.storage && typeof navigator.storage.estimate === 'function') {
        const estimate = await navigator.storage.estimate();
        setOfflineBibleStorage({ usage: estimate.usage, quota: estimate.quota });
      }
    } catch {
      setOfflineBibleMessage('Não foi possível consultar o armazenamento offline neste navegador.');
    }
  }

  async function downloadBibleOffline(versionId: string) {
    const version = OFFLINE_BIBLE_FILES.find(item => item.id === versionId);
    if (!version || offlineBibleProgress) return;
    if (!('caches' in window)) {
      setOfflineBibleMessage('Este navegador não oferece armazenamento offline compatível.');
      return;
    }
    setOfflineBibleProgress(versionId);
    setOfflineBibleProgressInfo({ id: versionId, loaded: 0, total: 0 });
    setOfflineBibleMessage('Preparando ' + version.label + ' para uso sem internet…');
    try {
      const url = new URL(import.meta.env.BASE_URL + 'data/' + version.file, window.location.origin).toString();
      const response = await fetch(url, { cache: 'reload' });
      if (!response.ok) throw new Error('O arquivo da tradução não está disponível no servidor.');
      const total = Number(response.headers.get('content-length')) || 0;
      let loaded = 0;
      const chunks: ArrayBuffer[] = [];
      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            const chunk = new Uint8Array(value);
            chunks.push(chunk.buffer as ArrayBuffer);
            loaded += chunk.byteLength;
            setOfflineBibleProgressInfo({ id: versionId, loaded, total });
          }
        }
      } else {
        const buffer = await response.arrayBuffer();
        chunks.push(buffer);
        loaded = buffer.byteLength;
        setOfflineBibleProgressInfo({ id: versionId, loaded, total });
      }
      const blob = new Blob(chunks, { type: response.headers.get('content-type') || 'application/json' });
      const manifestUrl = new URL(import.meta.env.BASE_URL + 'data/offline-manifest.json', window.location.origin);
      const manifestResponse = await fetch(manifestUrl.toString(), { cache: 'no-store' });
      if (!manifestResponse.ok) throw new Error('Não foi possível validar a Bíblia com o catálogo oficial de integridade.');
      const manifest = await manifestResponse.json() as { files?: Record<string, { sha256?: string; books?: number; chapters?: number }> };
      const manifestEntry = manifest.files?.[versionId];
      if (!manifestEntry?.sha256 || Number(manifestEntry.books) !== version.books || Number(manifestEntry.chapters) !== version.chapters) {
        throw new Error('O catálogo da Bíblia não passou pela validação de integridade.');
      }
      const blobHash = await getBibleSha256(await blob.arrayBuffer());
      if (blobHash !== manifestEntry.sha256) throw new Error('O arquivo baixado não corresponde à versão oficial. Nenhuma cópia foi salva.');
      const payload = JSON.parse(await blob.text()) as LocalBibleData;
      validateOfflineBiblePayload(payload, version);
      const cache = await caches.open(OFFLINE_BIBLE_CACHE);
      await cache.put(url, new Response(blob, { status: 200, headers: { 'Content-Type': response.headers.get('content-type') || 'application/json' } }));
      setOfflineBibleCached(current => current.includes(versionId) ? current : [...current, versionId]);
      setOfflineBibleSizes(current => ({ ...current, [versionId]: blob.size }));
      setOfflineBibleMessage(version.label + ' foi salva neste dispositivo (' + formatBibleStorageSize(blob.size) + ') e poderá ser aberta sem internet.');
      await refreshOfflineBibleCache();
    } catch (error) {
      setOfflineBibleMessage(error instanceof Error ? error.message : 'Não foi possível preparar esta Bíblia offline.');
    } finally {
      setOfflineBibleProgress(null);
      setOfflineBibleProgressInfo(null);
    }
  }

  async function checkOfflineBibleUpdates() {
    if (!navigator.onLine) {
      setOfflineBibleMessage('Conecte-se à internet para verificar atualizações das Bíblias.');
      return;
    }
    if (!('caches' in window)) {
      setOfflineBibleMessage('Este navegador não oferece armazenamento offline compatível.');
      return;
    }
    setOfflineBibleChecking(true);
    setOfflineBibleMessage('Verificando se há novas versões das Bíblias salvas…');
    try {
      const manifestUrl = new URL(import.meta.env.BASE_URL + 'data/offline-manifest.json', window.location.origin);
      manifestUrl.searchParams.set('check', String(Date.now()));
      const manifestResponse = await fetch(manifestUrl.toString(), { cache: 'no-store' });
      if (!manifestResponse.ok) throw new Error('Não foi possível consultar o catálogo de atualizações.');
      const manifest = await manifestResponse.json() as { files?: Record<string, { sha256?: string; size?: number; books?: number; chapters?: number }> };
      const remoteFiles: Record<string, { sha256: string; size: number; books: number; chapters: number }> = {};
      for (const item of OFFLINE_BIBLE_FILES) {
        const entry = manifest.files?.[item.id];
        if (!entry?.sha256 || Number(entry.books) !== item.books || Number(entry.chapters) !== item.chapters) {
          throw new Error('O catálogo de atualização da ' + item.label + ' não passou pela validação de integridade.');
        }
        remoteFiles[item.id] = {
          sha256: entry.sha256,
          size: Number(entry.size) || 0,
          books: Number(entry.books),
          chapters: Number(entry.chapters)
        };
      }
      setOfflineBibleRemoteFiles(remoteFiles);

      const cache = await caches.open(OFFLINE_BIBLE_CACHE);
      const updates: Record<string, boolean> = {};
      for (const item of OFFLINE_BIBLE_FILES) {
        const url = new URL(import.meta.env.BASE_URL + 'data/' + item.file, window.location.origin).toString();
        const savedResponse = await cache.match(url);
        if (!savedResponse || !remoteFiles[item.id]) continue;
        const localHash = await getBibleSha256(await savedResponse.arrayBuffer());
        updates[item.id] = localHash !== remoteFiles[item.id].sha256;
      }
      setOfflineBibleUpdates(updates);
      setOfflineBibleCheckedAt(new Date().toLocaleString('pt-BR'));
      const hasUpdates = Object.values(updates).some(Boolean);
      setOfflineBibleMessage(hasUpdates
        ? 'Há atualização disponível para uma ou mais Bíblias salvas. Você pode atualizar sem apagar a cópia atual antes da validação.'
        : 'As Bíblias salvas estão atualizadas.');
    } catch (error) {
      setOfflineBibleMessage(error instanceof Error ? error.message : 'Não foi possível verificar as atualizações.');
    } finally {
      setOfflineBibleChecking(false);
    }
  }

  async function updateBibleOffline(versionId: string) {
    const version = OFFLINE_BIBLE_FILES.find(item => item.id === versionId);
    const remote = offlineBibleRemoteFiles[versionId];
    if (!version || !remote || offlineBibleProgress) return;
    if (!navigator.onLine) {
      setOfflineBibleMessage('Conecte-se à internet para atualizar esta Bíblia.');
      return;
    }
    setOfflineBibleProgress(versionId);
    setOfflineBibleProgressInfo({ id: versionId, loaded: 0, total: remote.size });
    setOfflineBibleMessage('Baixando e validando a atualização da ' + version.label + '…');
    try {
      const url = new URL(import.meta.env.BASE_URL + 'data/' + version.file, window.location.origin).toString();
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error('A nova versão não está disponível no servidor.');
      const blob = await response.blob();
      setOfflineBibleProgressInfo({ id: versionId, loaded: blob.size, total: remote.size || blob.size });
      const buffer = await blob.arrayBuffer();
      const receivedHash = await getBibleSha256(buffer);
      if (receivedHash !== remote.sha256) throw new Error('A atualização não passou na verificação de integridade. A cópia atual foi preservada.');
      const payload = JSON.parse(await blob.text()) as LocalBibleData;
      validateOfflineBiblePayload(payload, version);
      if (remote.books !== version.books || remote.chapters !== version.chapters) {
        throw new Error('O catálogo da atualização não confirma os dois testamentos e 1.189 capítulos. A cópia atual foi preservada.');
      }
      const cache = await caches.open(OFFLINE_BIBLE_CACHE);
      await cache.put(url, new Response(blob, { status: 200, headers: { 'Content-Type': 'application/json' } }));
      setOfflineBibleUpdates(current => ({ ...current, [versionId]: false }));
      setOfflineBibleSizes(current => ({ ...current, [versionId]: blob.size }));
      setOfflineBibleMessage(version.label + ' foi atualizada e validada. A nova cópia está pronta para leitura offline.');
      await refreshOfflineBibleCache();
    } catch (error) {
      setOfflineBibleMessage(error instanceof Error ? error.message : 'Não foi possível atualizar esta Bíblia.');
    } finally {
      setOfflineBibleProgress(null);
      setOfflineBibleProgressInfo(null);
    }
  }

  async function removeBibleOffline(versionId: string) {
    const version = OFFLINE_BIBLE_FILES.find(item => item.id === versionId);
    if (!version || !('caches' in window)) return;
    const url = new URL(import.meta.env.BASE_URL + 'data/' + version.file, window.location.origin).toString();
    const cache = await caches.open(OFFLINE_BIBLE_CACHE);
    await cache.delete(url);
    setOfflineBibleCached(current => current.filter(id => id !== versionId));
    setOfflineBibleSizes(current => {
      const next = { ...current };
      delete next[versionId];
      return next;
    });
    setOfflineBibleUpdates(current => {
      const next = { ...current };
      delete next[versionId];
      return next;
    });
    setOfflineBibleRemoveConfirm(null);
    setOfflineBibleMessage(version.label + ' foi removida do armazenamento offline.');
    await refreshOfflineBibleCache();
  }

  useEffect(() => {
    const updateConnection = () => setOfflineBibleOnline(navigator.onLine);
    window.addEventListener('online', updateConnection);
    window.addEventListener('offline', updateConnection);
    return () => {
      window.removeEventListener('online', updateConnection);
      window.removeEventListener('offline', updateConnection);
    };
  }, []);

  useEffect(() => {
    if (!('caches' in window)) return;
    // Remove o cache duplicado antigo do Workbox. As Bíblias locais passam a
    // ser controladas apenas pelo cache gerenciável OFFLINE_BIBLE_CACHE.
    void caches.delete('meu-pulpito-biblias-locais-v2');
    const removedPartialBibleUrl = new URL(import.meta.env.BASE_URL + 'data/blpt.json', window.location.origin).toString();
    void caches.keys().then(names => Promise.all(names.map(async name => {
      const cache = await caches.open(name);
      await cache.delete(removedPartialBibleUrl);
    })));
  }, []);

  useEffect(() => {
    if (page === 'bible') {
      void refreshOfflineBibleCache();
      if (navigator.onLine) void checkOfflineBibleUpdates();
    }
  }, [page]);

  function renderBible() {
    const currentBookName = selectedBook?.name['pt-br'] || selectedBook?.name.en || chapterData?.bookName || 'Bíblia';
    const actualVersion = chapterData?.version || readerVersion;
    const actualVersionInfo = OPEN_BIBLE_VERSIONS.find(item => item.id === actualVersion);
    const actualVersionName = actualVersionInfo?.label || actualVersion;
    const searchVersionInfo = OPEN_BIBLE_VERSIONS.find(item => item.id === wholeBibleSearchVersion) || OPEN_BIBLE_VERSIONS[0];
    const localSearchLoading = (wholeBibleSearchVersion === 'onbv' && onbvLoading) || (wholeBibleSearchVersion === 'jfaal' && jfaalLoading) || (wholeBibleSearchVersion === 'ntbbr' && ntbbrLoading) || (wholeBibleSearchVersion === 'bpm' && bpmLoading) || (wholeBibleSearchVersion === 'tb1917' && tbLoading);
    const visibleVerses = chapterVerseItems;
    const compareVerses = compareData?.verses ?? [];
    const chapterStart = chapterData?.verse ?? 1;

    return <div className="page-stack">
      <section className="welcome-strip">
        <div className="welcome-strip-icon"><BookOpen size={28} /></div>
        <div><h3>Leitor bíblico do Meu Púlpito</h3><p>Abra livros e capítulos, pesquise referências, compare traduções abertas e guarde seus versículos favoritos.</p></div>
      </section>

      <section className="panel form-panel offline-bible-panel">
        <div className="section-heading">
          <div><span className="eyebrow">ACESSO SEM INTERNET</span><h3>Preparar Bíblias Offline</h3></div>
          <span className="count-pill">{offlineBibleCached.length}/{OFFLINE_BIBLE_FILES.length}</span>
        </div>
        <p className="muted">Baixe uma tradução enquanto estiver conectado. O arquivo completo ficará guardado neste aparelho para leitura mesmo depois de fechar o Meu Púlpito.</p>
        <div className="offline-bible-storage-summary">
          <div><strong>{formatBibleStorageSize(Object.values(offlineBibleSizes).reduce((total, size) => total + size, 0))}</strong><span>ocupados pelas Bíblias salvas</span></div>
          {offlineBibleStorage?.usage !== undefined && <div><strong>{formatBibleStorageSize(offlineBibleStorage.usage)}{offlineBibleStorage.quota ? ' / ' + formatBibleStorageSize(offlineBibleStorage.quota) : ''}</strong><span>uso total do armazenamento deste site</span></div>}
        </div>
        <div className="offline-bible-manager-toolbar">
          <span className={offlineBibleOnline ? 'offline-bible-connection online' : 'offline-bible-connection offline'}>
            <span/>{offlineBibleOnline ? 'Conectado à internet' : 'Sem conexão'}
          </span>
          <Button variant="secondary" onClick={() => void checkOfflineBibleUpdates()} disabled={!offlineBibleOnline || offlineBibleChecking || !!offlineBibleProgress}>
            <RefreshCw size={14}/>{offlineBibleChecking ? 'Verificando…' : 'Verificar atualizações'}
          </Button>
        </div>
        {offlineBibleCheckedAt && <small className="offline-bible-last-check">Última verificação: {offlineBibleCheckedAt}</small>}
        <div className="bible-version-grid">
          {OFFLINE_BIBLE_FILES.map(version => {
            const isSaved = offlineBibleCached.includes(version.id);
            const isBusy = offlineBibleProgress === version.id;
            const progress = offlineBibleProgressInfo?.id === version.id ? offlineBibleProgressInfo : null;
            const progressPercent = progress && progress.total > 0 ? Math.min(100, Math.round(progress.loaded / progress.total * 100)) : 0;
            return <article className="bible-version-card" key={version.id}>
              <span className="bible-version-code">{version.label}</span>
              <strong>{version.title}</strong>
              <small className="bible-version-owner">{version.books} livros · Antigo e Novo Testamento</small>
              <span className="bible-version-status">{isSaved ? 'Pronta para leitura offline' : 'Disponível para preparar'}</span>
              {isSaved && <small className="offline-bible-file-size">Tamanho: {formatBibleStorageSize(offlineBibleSizes[version.id] || 0)}</small>}
              {isSaved && offlineBibleUpdates[version.id] && <span className="offline-bible-update-badge">Atualização disponível</span>}
              {isBusy && progress && <div className="offline-bible-progress">
                <div className="offline-bible-progress-label">
                  <span>{progress.total > 0 ? progressPercent + '%' : 'Baixando…'}</span>
                  <small>{formatBibleStorageSize(progress.loaded)}{progress.total > 0 ? ' / ' + formatBibleStorageSize(progress.total) : ' recebidos'}</small>
                </div>
                <div className="offline-bible-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.total > 0 ? progressPercent : undefined}>
                  <div className={progress.total > 0 ? '' : 'indeterminate'} style={progress.total > 0 ? { width: progressPercent + '%' } : undefined}/>
                </div>
              </div>}
              <div className="settings-actions">
                <Button onClick={() => void downloadBibleOffline(version.id)} disabled={!!offlineBibleProgress || isSaved}>
                  <Download size={15}/>{isBusy ? 'Baixando…' : isSaved ? 'Disponível offline' : 'Baixar para offline'}
                </Button>
                {isSaved && offlineBibleUpdates[version.id] && <Button onClick={() => void updateBibleOffline(version.id)} disabled={!!offlineBibleProgress || !offlineBibleOnline}>
                  <RefreshCw size={14}/>Atualizar Bíblia
                </Button>}
                {isSaved && offlineBibleRemoveConfirm !== version.id && <Button variant="secondary" onClick={() => setOfflineBibleRemoveConfirm(version.id)} disabled={!!offlineBibleProgress}>Remover</Button>}
                {isSaved && offlineBibleRemoveConfirm === version.id && <>
                  <span className="offline-bible-remove-warning">Confirme para apagar a cópia salva deste aparelho.</span>
                  <Button variant="danger" onClick={() => void removeBibleOffline(version.id)} disabled={!!offlineBibleProgress}>Confirmar remoção</Button>
                  <Button variant="secondary" onClick={() => setOfflineBibleRemoveConfirm(null)} disabled={!!offlineBibleProgress}>Cancelar</Button>
                </>}
              </div>
            </article>;
          })}
        </div>
        {offlineBibleMessage && <p className="muted" role="status">{offlineBibleMessage}</p>}
        <Button variant="secondary" onClick={() => void refreshOfflineBibleCache()}>Atualizar status dos downloads</Button>
      </section>

      <section
        className={'panel bible-reader-panel' + (readerNightMode ? ' reader-night' : '')}
        onTouchStart={handleReaderTouchStart}
        onTouchEnd={handleReaderTouchEnd}
        onTouchCancel={() => { readerTouchStartRef.current = null; lastReaderTapRef.current = null; }}
      >
        <div className="section-heading">
          <div><span className="eyebrow">LEITURA DAS ESCRITURAS</span><h3>Escolha sua passagem</h3></div>
          <span className="reader-source-pill">Traduções de acesso aberto</span>
        </div>
        <div className={'reader-offline-status ' + (offlineBibleCached.includes(readerVersion) ? 'ready' : OFFLINE_BIBLE_FILES.some(version => version.id === readerVersion) ? 'download-needed' : 'online-only')}>
          {offlineBibleCached.includes(readerVersion)
            ? <><CheckCircle2 size={15}/><span><strong>{OPEN_BIBLE_VERSIONS.find(version => version.id === readerVersion)?.short || readerVersion.toUpperCase()} pronta para leitura offline.</strong> Seu último livro e capítulo ficam salvos neste dispositivo.</span></>
            : OFFLINE_BIBLE_FILES.some(version => version.id === readerVersion)
              ? <><Download size={15}/><span>Para ler esta tradução sem internet, baixe-a no painel Preparar Bíblias Offline.</span></>
              : <><BookOpen size={15}/><span>Esta tradução não oferece download integral neste painel. Capítulos consultados anteriormente podem permanecer no cache do navegador para leitura offline.</span></>}
        </div>
        <div className="reader-controls-grid">
          <label className="field-label">Tradução para leitura
            <select value={readerVersion} onChange={e => { setReaderVersion(e.target.value); if (!bibleBooks.length) { setBooksLoaded(false); setBooksError(''); } setChapterSearch(''); }}>
              {OPEN_BIBLE_VERSIONS.map(version => <option value={version.id} key={version.id}>{version.short} — {version.label} ({version.testament === 'new' ? 'somente NT' : 'AT + NT'})</option>)}
              {PENDING_BIBLE_VERSIONS.map(version => <option value={version.id} key={version.id} disabled>{version.short} — {version.label} (importação pendente)</option>)}
            </select>
          </label>
          <label className="field-label">Livro
            <select value={selectedBookSlug} disabled={!bibleBooks.length} onChange={e => { setSelectedBookSlug(e.target.value); setSelectedChapter(1); setFocusVerseStart(null); setFocusVerseEnd(null); }}>
              {visibleBibleBooks.map(book => <option value={book.slug.en || book.slug['pt-br']} key={book.slug.en}>{book.name['pt-br'] || book.name.en}</option>)}
            </select>
          </label>
          <label className="field-label">Capítulo
            <select value={selectedChapter} disabled={!selectedBook} onChange={e => { setSelectedChapter(Number(e.target.value)); setFocusVerseStart(null); setFocusVerseEnd(null); }}>
              {Array.from({ length: selectedBook?.chapters || 1 }, (_, index) => <option value={index + 1} key={index + 1}>{index + 1}</option>)}
            </select>
          </label>
          <div style={{ display: 'flex', alignItems: 'end', gap: '8px', minWidth: 0 }}>
            <label className="field-label" style={{ flex: 1, minWidth: 0 }}>Versículo
              <select value={focusVerseStart ?? ''} disabled={!chapterData || chapterLoading} onChange={e => { const verse = e.target.value ? Number(e.target.value) : null; setFocusVerseStart(verse); setFocusVerseEnd(verse); }}>
                <option value="">Todos</option>
                {Array.from({ length: chapterData?.verses?.length || chapterData?.verseEnd || 1 }, (_, index) => <option value={index + 1} key={index + 1}>{index + 1}</option>)}
              </select>
            </label>
            <Button variant="secondary" onClick={() => { if (focusVerseStart !== null) document.getElementById('bible-verse-' + focusVerseStart)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} disabled={!chapterData || chapterLoading || focusVerseStart === null}><Search size={15} /> Localizar e ir</Button>
          </div>
        </div>
        <div className="reader-reference-search">
          <label className="field-label">Ir diretamente para uma referência
            <input value={referenceInput} onChange={e => { setReferenceInput(e.target.value); if (referenceError) setReferenceError(''); }} onKeyDown={e => { if (e.key === 'Enter') void goToBibleReference(); }} placeholder="Ex.: Mateus 6:5-15 ou Mateus 6 5 15" />
          </label>
          <Button variant="secondary" onClick={() => void goToBibleReference()} disabled={!booksLoaded}><Search size={16} /> Localizar e ir</Button>
        </div>
        {referenceError && <p className="reader-error">{referenceError}</p>}
        <div className="reader-tools-row">
          <div className="search-box reader-chapter-search"><Search size={17} /><input value={chapterSearch} onChange={e => setChapterSearch(e.target.value)} placeholder="Buscar palavra neste capítulo..." /></div>
          <label className="compare-toggle"><input type="checkbox" checked={compareEnabled} onChange={e => setCompareEnabled(e.target.checked)} /> Comparar traduções</label>
        </div>
        {compareEnabled && <div className="compare-settings">
          <label className="field-label">Comparar com
            <select value={compareVersion} onChange={e => setCompareVersion(e.target.value)}>
              {OPEN_BIBLE_VERSIONS.filter(version => version.id !== readerVersion && (version.testament !== 'new' || selectedBook?.testament === 'new')).map(version => <option value={version.id} key={version.id}>{version.short} — {version.label} ({version.testament === 'new' ? 'somente NT' : 'AT + NT'})</option>)}
            </select>
          </label>
          <p className="muted">As traduções que contêm somente o Novo Testamento aparecem na comparação apenas quando você estiver em um livro do Novo Testamento.</p>
        </div>}
        {(booksLoading || chapterLoading) && <div className="reader-loading"><span className="loading-spinner" /> Carregando a passagem bíblica...</div>}
        {booksError && <div className="reader-error-panel"><strong>Não foi possível abrir a Bíblia.</strong><p>{booksError}</p><Button variant="secondary" onClick={() => { setBooksLoaded(false); setBooksError(''); }}>Tentar novamente</Button></div>}
        {chapterError && <div className="reader-error-panel"><strong>Não foi possível carregar este capítulo.</strong><p>{chapterError}</p><Button variant="secondary" onClick={() => setChapterRefresh(value => value + 1)}>Tentar novamente</Button></div>}
        {compareError && compareEnabled && <p className="reader-error">{compareError}</p>}
        {compareLoading && compareEnabled && <div className="reader-loading"><span className="loading-spinner" /> Carregando a segunda tradução...</div>}
        {chapterData && !chapterLoading && <div className="reader-sticky-reference" aria-live="polite">
          <span>
            <small className="reader-sticky-version-name">{actualVersionInfo?.label || actualVersion.toUpperCase()}</small>
            <strong>{chapterData.bookName}</strong>
          </span>
          <span><small>CAPÍTULO</small><strong>{chapterData.chapter}</strong></span>
          <span className="reader-sticky-verse-info">
            <small>VERSÍCULO</small>
            <div className="reader-sticky-verse-row">
              <strong>{currentReadingVerse}</strong>
              <select
                className="reader-sticky-version-switch"
                aria-label="Trocar tradução da Bíblia"
                defaultValue=""
                disabled={chapterLoading}
                onChange={e => {
                  const version = e.target.value;
                  if (!version) return;
                  setReaderVersion(version);
                  if (!bibleBooks.length) { setBooksLoaded(false); setBooksError(''); }
                  setChapterSearch('');
                  e.target.value = '';
                }}
              >
                <option value="">Trocar tradução</option>
                {OPEN_BIBLE_VERSIONS.map(version => <option value={version.id} key={version.id}>{version.short} — {version.label}</option>)}
                {PENDING_BIBLE_VERSIONS.map(version => <option value={version.id} key={version.id} disabled>{version.short} — {version.label} (importação pendente)</option>)}
              </select>
            </div>
          </span>
          <div className="reader-sticky-font-controls" aria-label="Ajustar tamanho do texto">
            <button type="button" className="button button-secondary reader-font-size-button" onClick={() => setReaderFontSize(value => Math.max(14,value-1))} disabled={readerFontSize<=14} aria-label="Diminuir tamanho do texto">A−</button>
            <small className="reader-sticky-font-size">{readerFontSize}px</small>
            <button type="button" className="button button-secondary reader-font-size-button" onClick={() => setReaderFontSize(value => Math.min(30,value+1))} disabled={readerFontSize>=30} aria-label="Aumentar tamanho do texto">A+</button>
          </div>
        </div>}
        {chapterData && !chapterLoading && <div className="bible-reader-body">
          <div className="reader-passage-heading">
            <div><span className="eyebrow">{actualVersionInfo?.short || actualVersion.toUpperCase()}</span><h2>{chapterData.bookName} {chapterData.chapter}</h2></div>
            <div className="reader-reading-tools">
              <Button variant="secondary" onClick={() => setReaderNightMode(value => !value)}>{readerNightMode ? "Modo claro" : "Modo noturno"}</Button>
            </div>
            <div className="reader-chapter-nav">
              <Button variant="secondary" onClick={() => moveBibleChapter(-1)}><ChevronLeft size={15} /> Anterior</Button>
              <Button variant="secondary" onClick={() => moveBibleChapter(1)}>Próximo <ChevronRight size={15} /></Button>
            </div>
          </div>
          {chapterSearch && <p className="reader-result-count">{visibleVerses.length} versículo(s) encontrado(s) neste capítulo.</p>}
          {compareEnabled && compareData ? <div className="bible-compare-heading"><span>{actualVersionInfo?.short || actualVersion.toUpperCase()}</span><span>{compareMeta?.shortName || compareVersion.toUpperCase()}</span></div> : null}
          <div className={compareEnabled && compareData ? 'bible-compare-list' : 'bible-verses-list'}>
            {visibleVerses.length === 0 ? <div className="empty-state"><strong>Nenhum versículo encontrado</strong><p>Tente outra palavra ou expressão neste capítulo.</p></div> :
              visibleVerses.map(item => {
                const reference = currentBookName + ' ' + chapterData.chapter + ':' + item.number;
                const favored = isFavorite(reference, actualVersion);
                const compareText = compareVerses[item.number - chapterStart] || '';
                const focus = focusVerseStart !== null && item.number >= focusVerseStart && item.number <= (focusVerseEnd ?? focusVerseStart);
                return <div id={'bible-verse-' + item.number} className={compareEnabled && compareData ? 'bible-compare-row' : 'bible-verse-row'} key={item.number}>
                  <div className={'bible-verse-main ' + (focus ? 'focused-verse' : '')}>
                    <span className="bible-verse-number">{item.number}</span>
                    <p style={{fontSize:readerFontSize,lineHeight:1.8}}>{item.text}</p>
                    <div className="bible-verse-actions">
                      <button className={'verse-action ' + (favored ? 'is-favorite' : '')} onClick={() => toggleBibleFavorite(reference, item.text, actualVersion, actualVersionName, chapterMeta?.copyright || '')} aria-label={favored ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} title={favored ? 'Remover dos favoritos' : 'Favoritar versículo'}><Star size={15} fill={favored ? 'currentColor' : 'none'} /></button>
                      <button className="verse-action" onClick={() => { setArtMessageId(''); setArtTitle('Uma palavra para o seu coração'); setArtSubtitle(''); setArtReference(reference); setArtBibleVersion(actualVersion); setArtVerseText(item.text); setArtPreview(''); setArtReferenceStatus('Versículo selecionado no leitor bíblico.'); setPage('artstudio'); }} aria-label="Criar arte com o versículo" title="Criar arte com o versículo"><Sparkles size={15} /></button>
                      <button className="verse-action" onClick={() => void copyBibleVerse(reference, item.text, actualVersionName)} aria-label="Copiar versículo" title="Copiar versículo"><Copy size={15} /></button>
                      <button className="verse-action" onClick={() => saveBibleVerseToNotebook(reference, item.text, actualVersion)} aria-label="Guardar no caderno pessoal" title="Guardar no Caderno pessoal"><BookMarked size={15} /></button>
                    </div>
                  </div>
                  {compareEnabled && compareData && <div className="bible-compare-secondary"><span className="bible-verse-number">{item.number}</span><p>{compareText || 'Este versículo não está disponível na segunda tradução.'}</p></div>}
                </div>;
              })}
          </div>
          {chapterMeta?.copyright && <div className="bible-copyright"><strong>Crédito e licença da tradução principal</strong><p>{chapterMeta.copyright}</p>{actualVersionInfo?.source && <a href={actualVersionInfo.source} target="_blank" rel="noreferrer">Consultar fonte e licença oficial <ChevronRight size={13} /></a>}</div>}
          {compareEnabled && compareMeta?.copyright && <div className="bible-copyright"><strong>Crédito e licença da tradução comparada</strong><p>{compareMeta.copyright}</p>{OPEN_BIBLE_VERSIONS.find(item => item.id === compareVersion)?.source && <a href={OPEN_BIBLE_VERSIONS.find(item => item.id === compareVersion)?.source} target="_blank" rel="noreferrer">Consultar fonte e licença oficial <ChevronRight size={13} /></a>}</div>}
          {chapterMeta?.versionNotice && <div className="reader-error">A fonte informou uma substituição de tradução: {chapterMeta.versionNotice.message}</div>}
          <div className="reader-chapter-nav reader-chapter-nav-bottom" aria-label="Navegação entre capítulos">
            <Button variant="secondary" onClick={() => moveBibleChapter(-1)}><ChevronLeft size={15} /> Anterior</Button>
            <Button variant="secondary" onClick={() => moveBibleChapter(1)}>Próximo <ChevronRight size={15} /></Button>
          </div>
        </div>}
      </section>

      <section className="panel form-panel whole-bible-search-panel">
        <div className="section-heading"><div><span className="eyebrow">PESQUISA EM TODA A BÍBLIA</span><h3>Encontre palavras e expressões</h3></div><span className="category-pill">{searchVersionInfo.short} · {searchVersionInfo.license} · {searchVersionInfo.testament === 'new' ? 'somente NT' : 'AT + NT'}</span></div>
        <div className="reader-controls-grid">
          <label className="field-label">Tradução para pesquisa
            <select value={wholeBibleSearchVersion} onChange={e => { setWholeBibleSearchVersion(e.target.value); setWholeBibleSearchResults([]); setWholeBibleSearchTotal(0); setWholeBibleSearchCopyright(''); setWholeBibleSearchDone(false); setWholeBibleSearchError(''); }}>
              {OPEN_BIBLE_VERSIONS.map(version => <option value={version.id} key={version.id}>{version.short} — {version.label} ({version.testament === 'new' ? 'somente NT' : 'AT + NT'})</option>)}
              {PENDING_BIBLE_VERSIONS.map(version => <option value={version.id} key={version.id} disabled>{version.short} — {version.label} (importação pendente)</option>)}
            </select>
          </label>
          <label className="field-label">O que deseja pesquisar?
            <input value={wholeBibleSearchQuery} onChange={e => setWholeBibleSearchQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void searchWholeBible(); }} placeholder="Ex.: fé, esperança, amor, perdão..." />
          </label>
        </div>
        <p className="muted">A pesquisa percorre {searchVersionInfo.books} livros de {searchVersionInfo.short}, confirma palavras inteiras e não diferencia maiúsculas, minúsculas ou acentos. Em expressões com mais de uma palavra, todos os termos precisam aparecer no mesmo versículo.</p>
        <div className="settings-actions"><Button onClick={() => void searchWholeBible()} disabled={wholeBibleSearchLoading || localSearchLoading || (!booksLoaded && wholeBibleSearchVersion !== 'onbv' && wholeBibleSearchVersion !== 'jfaal' && wholeBibleSearchVersion !== 'ntbbr' && wholeBibleSearchVersion !== 'bpm' && wholeBibleSearchVersion !== 'tb1917') || wholeBibleSearchQuery.trim().length < 2}><Search size={16} /> {localSearchLoading ? 'Carregando ' + searchVersionInfo.short + '...' : wholeBibleSearchLoading ? 'Pesquisando...' : 'Pesquisar em toda a Bíblia'}</Button><Button variant="ghost" onClick={() => { setWholeBibleSearchQuery(''); setWholeBibleSearchResults([]); setWholeBibleSearchTotal(0); setWholeBibleSearchCopyright(''); setWholeBibleSearchDone(false); setWholeBibleSearchError(''); }}>Limpar</Button></div>
        {wholeBibleSearchLoading && <div className="reader-loading"><span className="loading-spinner" /> Pesquisando nos {searchVersionInfo.books} livros de {searchVersionInfo.short}...</div>}
        {wholeBibleSearchError && <div className="reader-error-panel"><strong>Não foi possível concluir a pesquisa.</strong><p>{wholeBibleSearchError}</p><Button variant="secondary" onClick={() => void searchWholeBible()}>Tentar novamente</Button></div>}
        {wholeBibleSearchDone && <div className="whole-search-results">
          <div className="section-heading"><div><strong className="whole-search-total">{wholeBibleSearchTotal.toLocaleString('pt-BR')} ocorrência(s)</strong><small className="whole-search-caption">Encontradas em {searchVersionInfo.label} ({searchVersionInfo.short})</small></div></div>
          {wholeBibleSearchResults.length === 0 ? <EmptyState icon={<Search />} title="Nenhuma ocorrência encontrada" text="Tente outra palavra ou expressão." /> :
            wholeBibleSearchResults.slice(0, wholeBibleVisibleCount).map((item,index) => {
              const reference = item.book.name + ' ' + item.chapter + ':' + item.number;
              return <article className="whole-search-result" key={reference + '-' + index}>
                <div className="whole-search-result-head"><strong>{reference}</strong><span>{searchVersionInfo.short} · {item.book.testament === 'old' ? 'Antigo Testamento' : item.book.testament === 'new' ? 'Novo Testamento' : 'Testamento não identificado pela fonte'}</span></div>
                <p>{item.text}</p>
                <button className="text-link" onClick={() => openStudyFromBible(reference)}><Lightbulb size={14} /> Estudar esta passagem</button>
              </article>;
            })}
          {wholeBibleSearchResults.length > wholeBibleVisibleCount && <Button variant="secondary" onClick={() => setWholeBibleVisibleCount(value => value + 40)}>Mostrar mais resultados ({wholeBibleSearchResults.length - wholeBibleVisibleCount} restantes)</Button>}
          <div className="bible-copyright"><strong>Crédito e licença da tradução pesquisada</strong><p>{wholeBibleSearchCopyright || searchVersionInfo.license}</p><a href={searchVersionInfo.source} target="_blank" rel="noreferrer">Consultar fonte e licença oficial <ChevronRight size={13} /></a></div>
        </div>}
      </section>

      {isAdmin && <section className="panel form-panel">
        <span className="eyebrow">BIBLIOTECA GRATUITA</span><h3>Traduções abertas integradas</h3>
        <p className="muted">O catálogo abaixo reúne as traduções em português brasileiro que o Meu Púlpito oferece para leitura, comparação e pesquisa. A cobertura é identificada por versão: “AT + NT” indica a Bíblia completa; “somente NT” indica apenas os 27 livros do Novo Testamento.</p>
        <div className="bible-version-grid">
          {OPEN_BIBLE_VERSIONS.map(version => <article key={version.id} className="bible-version-card">
            <span className="bible-version-code">{version.short}</span><strong>{version.label}</strong>
            <small className="bible-version-owner">{version.books} livros · {version.chapters.toLocaleString('pt-BR')} capítulos · {version.testament === 'new' ? 'Somente Novo Testamento' : 'Antigo e Novo Testamento'}</small>
            <span className="bible-version-status">{version.license}</span>
            <p>{version.description}</p>
            <div className="bible-version-links"><a href={version.source} target="_blank" rel="noreferrer">Fonte e licença <ChevronRight size={13} /></a></div>
          </article>)}
          {PENDING_BIBLE_VERSIONS.map(version => <article key={version.id} className="bible-version-card">
            <span className="bible-version-code">{version.short}</span><strong>{version.label}</strong>
            <small className="bible-version-owner">{version.books} livros · {version.coverage}</small>
            <span className="bible-version-status">{version.status}</span>
            <p>{version.description}</p>
            <div className="bible-version-links"><a href={version.source} target="_blank" rel="noreferrer">Fonte e condições oficiais <ChevronRight size={13} /></a></div>
          </article>)}
        </div>
        <div className="bible-license-note">
          <div className="bible-license-top"><strong>Critérios de inclusão</strong><span>Texto e licença identificados</span></div>
          <p>O leitor mantém apenas traduções que cobrem o Antigo e o Novo Testamento. A Tradução Brasileira de 1917 foi incluída a partir de um pacote identificado como domínio público, com validação de 66 livros, 39 do Antigo Testamento, 27 do Novo Testamento e 1.189 capítulos. A NTB-BR também está integrada a partir do pacote USFM oficial, com autorização de distribuição digital e leitura offline da BibliaTodo, preservando o texto e a atribuição. As versões comerciais, como NTLH, KJA e KJF, permanecem no catálogo de solicitações e dependem de autorização específica antes da reprodução integral.</p>
        </div>
        <a className="bible-source-link" href="https://api.midvash.com/pt-br" target="_blank" rel="noreferrer">Consultar o catálogo de traduções abertas da Midvash <ChevronRight size={15} /></a>
      </section>}

      {isAdmin && <section className="panel form-panel">
        <span className="eyebrow">TRADUÇÕES COM DIREITOS RESERVADOS</span><h3>Versões comerciais solicitadas</h3>
        <p className="muted">ARC, ARA, NVI, NBV comercial, ACF e NVT continuam separadas das edições abertas. Só serão ativadas se houver licença ou autorização específica para o uso integral no aplicativo.</p>
        <div className="bible-version-grid">
          {BIBLE_VERSIONS.map(version => <article key={version.id} className="bible-version-card">
            <span className="bible-version-code">{version.id}</span><strong>{version.name}</strong><small className="bible-version-owner">{version.owner}</small>
            <span className="bible-version-status">{version.status}</span>
            <p>{version.access}</p>
            <div className="bible-version-links">
              <a href={version.permissionUrl} target="_blank" rel="noreferrer">{version.permissionLabel} <ChevronRight size={13} /></a>
              <a href={version.contactUrl} target="_blank" rel="noreferrer">{version.contactLabel} <ChevronRight size={13} /></a>
            </div>
          </article>)}
        </div>
      </section>}

      <section className="panel form-panel">
        <span className="eyebrow">CADERNO DE ESTUDO</span><h3>Guardar uma referência pessoal</h3>
        <label className="field-label">Livro, capítulo e versículo<input value={verseRef} onChange={e => setVerseRef(e.target.value)} placeholder="Ex.: Salmos 23:1-6" /></label>
        <label className="field-label">Texto bíblico na versão selecionada<textarea rows={4} value={verseText} onChange={e => setVerseText(e.target.value)} placeholder="Digite ou cole um trecho da sua Bíblia..." /></label>
        <label className="field-label">Sua observação<textarea rows={2} value={verseNote} onChange={e => setVerseNote(e.target.value)} placeholder="O que chamou sua atenção nesta passagem?" /></label>
        <div className="bible-save-meta"><span>Versão vinculada ao registro manual</span><strong>{selectedBibleVersion}</strong></div>
        <Button onClick={addVerse} disabled={!verseRef.trim() || !verseText.trim()}><Plus size={16} /> Salvar referência</Button>
      </section>

      

      <section className="panel">
        <div className="section-heading"><div><span className="eyebrow">REFERÊNCIAS GUARDADAS</span><h3>Caderno pessoal</h3></div><span className="count-pill">{verses.length}</span></div>
        <label className="field-label">Filtrar por tema
          <select value={notebookCategoryFilter} onChange={e => setNotebookCategoryFilter(e.target.value)}>
            <option>Todas</option>
            {['Geral', 'Fé', 'Oração', 'Salvação', 'Amor', 'Família', 'Perdão', 'Esperança', 'Vida cristã', 'Pregações'].map(category => <option key={category}>{category}</option>)}
          </select>
        </label>
        {verses.length === 0 ? <EmptyState icon={<BookMarked />} title="Nenhuma referência salva" text="Suas passagens e observações pessoais aparecerão aqui." /> : verses.filter(item => notebookCategoryFilter === 'Todas' || (item.category || 'Geral') === notebookCategoryFilter).map(item => <article className="verse-card" key={item.id}>
          <div className="verse-card-head"><strong>{item.reference}</strong><div className="verse-card-actions"><span className="category-pill">{item.version || 'Versão não informada'}</span><button className="icon-button danger-icon" onClick={() => setVerses(current => current.filter(v => v.id !== item.id))} aria-label="Excluir referência"><Trash2 size={16} /></button></div></div>
          <p>{item.text}</p>
          <label className="field-label">Tema ou categoria
            <select value={item.category || 'Geral'} onChange={e => setVerses(current => current.map(v => v.id === item.id ? { ...v, category: e.target.value } : v))}>
              {['Geral', 'Fé', 'Oração', 'Salvação', 'Amor', 'Família', 'Perdão', 'Esperança', 'Vida cristã', 'Pregações'].map(category => <option key={category}>{category}</option>)}
            </select>
          </label>
          <label className="field-label notebook-note-label">Minha observação
            <textarea rows={2} value={item.note} onChange={e => setVerses(current => current.map(v => v.id === item.id ? { ...v, note: e.target.value } : v))} placeholder="Adicione uma reflexão ou aplicação pessoal..." />
          </label>
        </article>)}
      </section>
    </div>;
  }

  function savePreachingRecord() {
    if (!activeMessage || !historyDate) return;
    setPreachingHistory(current => [{ id: makeId(), messageId: activeMessage.id, title: activeMessage.title, reference: activeMessage.reference, date: historyDate, place: historyPlace.trim(), notes: historyNotes.trim() }, ...current]);
    setHistoryNotes('');
    setPage('history');
    window.alert('Ministração registrada no histórico.');
  }

  function renderHistory() {
    const q = historySearch.trim().toLocaleLowerCase('pt-BR');
    const filtered = preachingHistory.filter(item => [item.title, item.reference, item.place, item.notes].some(value => value.toLocaleLowerCase('pt-BR').includes(q))).sort((a,b) => b.date.localeCompare(a.date));
    return <div className="page-stack">
      <section className="welcome-strip"><div className="welcome-strip-icon"><BookMarked size={28}/></div><div><h3>Histórico de pregações</h3><p>Registre onde e quando ministrou cada mensagem e guarde aprendizados para as próximas ocasiões.</p></div></section>
      <section className="panel form-panel">
        <span className="eyebrow">REGISTRAR MINISTRAÇÃO</span><h3>Nova ministração</h3>
        <label className="field-label">Mensagem<select value={activeMessageId} onChange={e => setActiveMessageId(e.target.value)}><option value="">Selecione uma mensagem</option>{messages.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <div className="form-row"><label className="field-label">Data<input type="date" value={historyDate} onChange={e => setHistoryDate(e.target.value)}/></label><label className="field-label">Igreja ou local<input value={historyPlace} onChange={e => setHistoryPlace(e.target.value)} placeholder="Nome da igreja ou local"/></label></div>
        <label className="field-label">Observações após a ministração<textarea rows={3} value={historyNotes} onChange={e => setHistoryNotes(e.target.value)} placeholder="Como foi a ministração? O que deseja lembrar?"/></label>
        <Button onClick={savePreachingRecord} disabled={!activeMessageId || !historyDate}><Plus size={16}/> Salvar no histórico</Button>
      </section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">REGISTROS ANTERIORES</span><h3>Ministrações realizadas</h3></div><span className="count-pill">{preachingHistory.length}</span></div>
        <div className="search-box"><Search size={17}/><input value={historySearch} onChange={e => setHistorySearch(e.target.value)} placeholder="Buscar por mensagem, referência ou local..."/></div>
        {filtered.length === 0 ? <EmptyState icon={<BookMarked/>} title="Nenhuma ministração registrada" text="Registre sua primeira ministração para começar seu histórico."/> : filtered.map(item => <article className="verse-card" key={item.id}><div className="verse-card-head"><strong>{item.title}</strong><button className="icon-button danger-icon" onClick={() => setPreachingHistory(current => current.filter(x => x.id !== item.id))} aria-label="Excluir registro"><Trash2 size={16}/></button></div><p>{item.reference || 'Sem referência bíblica'} · {formatDate(item.date)}</p><p>{item.place || 'Local não informado'}</p>{item.notes && <p>{item.notes}</p>}</article>)}
      </section>
    </div>;
  }

  function renderAgenda() {
    return <div className="page-stack">
      <section className="panel form-panel"><span className="eyebrow">NOVO COMPROMISSO</span><h3>Agendar ministração</h3>
        <label className="field-label">Nome do compromisso<input value={eventTitle} onChange={e => setEventTitle(e.target.value)} placeholder="Ex.: Culto de domingo" /></label>
        <div className="form-row"><label className="field-label">Data<input type="date" value={eventDate} onChange={e => setEventDate(e.target.value)} /></label><label className="field-label">Horário<input type="time" value={eventTime} onChange={e => setEventTime(e.target.value)} /></label></div>
        <label className="field-label">Local<input value={eventPlace} onChange={e => setEventPlace(e.target.value)} placeholder="Nome da igreja ou endereço" /></label>
        <label className="field-label">Vincular mensagem<select value={eventMessageId} onChange={e => setEventMessageId(e.target.value)}><option value="">Nenhuma mensagem selecionada</option>{messages.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}</select></label>
        <Button onClick={addEvent} disabled={!eventTitle.trim()}><Plus size={16} /> Adicionar à agenda</Button>
      </section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">SEUS COMPROMISSOS</span><h3>Agenda organizada</h3></div><span className="count-pill">{events.length}</span></div>
        {upcomingEvents.length === 0 ? <EmptyState icon={<CalendarDays />} title="Sua agenda está vazia" text="Cadastre os próximos cultos, estudos e compromissos." /> : upcomingEvents.map(item => <div className="agenda-row" key={item.id}><div className="date-tile large-date"><b>{item.date.slice(8,10)}</b><small>{new Date(item.date + 'T12:00:00').toLocaleDateString('pt-BR',{month:'short'})}</small></div><div className="list-main"><strong>{item.title}</strong><small>{formatDate(item.date)} {item.time ? 'às ' + item.time : ''}</small><small>{item.place || 'Local não informado'}</small>{item.messageId && <small>Mensagem: {messages.find(m => m.id === item.messageId)?.title || 'Não encontrada'}</small>}</div><button className="icon-button danger-icon" onClick={() => setEvents(current => current.filter(e => e.id !== item.id))} aria-label="Excluir compromisso"><Trash2 size={17} /></button></div>)}
      </section>
    </div>;
  }

  function renderStudies() {
    return <div className="page-stack">
      <section className="welcome-strip">
        <div className="welcome-strip-icon"><GraduationCap size={28} /></div>
        <div><h3>Estude com profundidade e propósito</h3><p>Organize pesquisas bíblicas por tema, registre suas descobertas e transforme o estudo em uma mensagem para ministrar.</p></div>
      </section>
      <section className="panel form-panel study-editor-panel">
        <div className="section-heading"><div><span className="eyebrow">NOVO ESTUDO OU EDIÇÃO</span><h3>{activeStudyId ? 'Editar estudo' : 'Preparar estudo bíblico'}</h3></div><Button variant="ghost" onClick={resetStudyForm}><Plus size={15} /> Novo</Button></div>
        <div className="form-row">
          <label className="field-label">Título do estudo<input value={studyTitle} onChange={e => setStudyTitle(e.target.value)} placeholder="Ex.: A perseverança na fé" /></label>
          <label className="field-label">Tema / categoria<input value={studyTheme} onChange={e => setStudyTheme(e.target.value)} placeholder="Ex.: Fé, oração, família..." /></label>
          <label className="field-label">Passagem principal<input value={studyReference} onChange={e => setStudyReference(e.target.value)} placeholder="Ex.: Hebreus 11:1-6" /></label>
        </div>
        <div className="form-row">
          <label className="field-label">Método de estudo<select value={studyMethod} onChange={e => setStudyMethod(e.target.value)}><option>Expositivo</option><option>Indutivo</option><option>Temático</option><option>Biográfico</option><option>Devocional</option></select></label>
          <label className="field-label">Público<select value={studyAudience} onChange={e => setStudyAudience(e.target.value)}><option>Igreja</option><option>Jovens</option><option>Mulheres</option><option>Homens</option><option>Novos convertidos</option><option>Crianças</option><option>Pequeno grupo</option></select></label>
          <label className="field-label">Objetivo do estudo<input value={studyObjective} onChange={e => setStudyObjective(e.target.value)} placeholder="O que deseja ensinar?" /></label>
        </div>
        <label className="field-label">Contexto da passagem<textarea rows={3} value={studyContext} onChange={e => setStudyContext(e.target.value)} placeholder="Autor, destinatários, situação e contexto literário — registre apenas o que estiver fundamentado..." /></label>
        <label className="field-label">Observações do texto<textarea rows={3} value={studyObservations} onChange={e => setStudyObservations(e.target.value)} placeholder="O que o texto diz? Quais palavras, repetições, contrastes ou acontecimentos chamam a atenção?" /></label>
        <label className="field-label">Interpretação / explicação<textarea rows={4} value={studyInterpretation} onChange={e => setStudyInterpretation(e.target.value)} placeholder="O que a passagem significava no contexto original? Como as partes se conectam?" /></label>
        <label className="field-label">Aplicação prática<textarea rows={3} value={studyApplication} onChange={e => setStudyApplication(e.target.value)} placeholder="Como essa mensagem pode ser vivida hoje?" /></label>
        <label className="field-label">Conclusão<textarea rows={3} value={studyConclusion} onChange={e => setStudyConclusion(e.target.value)} placeholder="Registre a ideia final e o convite à reflexão..." /></label>
        <div className="study-ai-box">
          <div className="study-ai-heading"><Sparkles size={19} /><div><strong>Assistente de estudo com IA</strong><small>Prepara um roteiro para usar no ChatGPT, sem exigir chave de API.</small></div></div>
          <p className="muted">O aplicativo copia um pedido detalhado e abre o ChatGPT. Depois, cole a resposta no campo abaixo para guardá-la junto do estudo.</p>
          <Button onClick={openStudyWithAI}><Sparkles size={16} /> Preparar estudo com ChatGPT</Button>
          <label className="field-label">Resposta do ChatGPT (cole aqui)
            <textarea rows={5} value={studyAiResponse} onChange={e => setStudyAiResponse(e.target.value)} placeholder="Cole aqui o estudo ou esboço preparado pelo ChatGPT..." />
          </label>
          {studyPromptPreview && <div className="study-prompt-preview"><div className="section-heading"><strong>Roteiro copiado para a IA</strong><button className="text-link" onClick={() => setStudyPromptPreview('')}>Ocultar</button></div><textarea rows={7} readOnly value={studyPromptPreview} /></div>}
        </div>
        <div className="settings-actions study-actions">
          <Button onClick={saveStudy}><CheckCircle2 size={16} /> Salvar estudo</Button>
          <Button variant="secondary" onClick={() => createSermonFromStudy()}><FileText size={16} /> Transformar em esboço</Button>
        </div>
      </section>
      <section className="panel">
        <div className="section-heading"><div><span className="eyebrow">BIBLIOTECA TEMÁTICA</span><h3>Meus estudos salvos</h3></div><span className="count-pill">{savedStudies.length}</span></div>
        <div className="search-box study-library-search"><Search size={17} /><input value={studySearch} onChange={e => setStudySearch(e.target.value)} placeholder="Buscar por título, tema ou referência..." /></div>
        <div className="form-row study-library-filters">
          <label className="field-label">Filtrar por tema<select value={studyThemeFilter} onChange={e=>setStudyThemeFilter(e.target.value)}><option>Todos</option>{studyThemes.map(theme=><option key={theme}>{theme}</option>)}</select></label>
          <label className="field-label">Filtrar por livro bíblico<select value={studyBookFilter} onChange={e=>setStudyBookFilter(e.target.value)}><option>Todos</option>{studyBooks.map(book=><option key={book}>{book}</option>)}</select></label>
        </div>
        {filteredStudies.length === 0 ? <EmptyState icon={<BookMarked />} title={studySearch ? 'Nenhum estudo encontrado' : 'Sua biblioteca está começando'} text={studySearch ? 'Tente outro termo de busca.' : 'Salve seu primeiro estudo para organizar sua biblioteca por tema.'} /> :
          <div className="study-library-grid">{filteredStudies.map(item => <article className="study-library-card" key={item.id}>
            <div className="study-library-card-top"><span className="category-pill">{item.theme || 'Sem categoria'}</span><button className="icon-button danger-icon" onClick={() => deleteStudy(item.id)} aria-label="Excluir estudo"><Trash2 size={16} /></button></div>
            <h3>{item.title}</h3>
            {item.reference && <p className="study-reference"><BookOpen size={14} /> {item.reference}</p>}
            <p className="study-preview">{item.objective || item.interpretation || item.context || 'Estudo pessoal salvo.'}</p>
            <div className="study-library-meta"><span>{item.method}</span><span>{formatDate(item.updatedAt.slice(0,10))}</span></div>
            <div className="study-library-actions"><Button variant="secondary" onClick={() => openStudy(item)}>Editar</Button><Button variant="secondary" onClick={() => exportStudyPdf(item)}><FileText size={14} /> Exportar PDF</Button><Button onClick={() => createSermonFromStudy(item)}><FileText size={14} /> Criar esboço</Button></div>
          </article>)}</div>}
      </section>
    </div>;
  }

  function createFavoriteFolder() {
    const name = newFavoriteFolder.trim();
    if (!name) return;
    if (favoriteFolders.some(folder => folder.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
      window.alert('Já existe uma pasta com esse nome.');
      return;
    }
    setFavoriteFolders(current => [...current, name]);
    setNewFavoriteFolder('');
    setActiveFavoriteFolder(name);
  }

  function removeFavoriteFolder(folder: string) {
    if (folder === 'Geral') return;
    if (!window.confirm('Excluir a pasta "' + folder + '"? Os versículos serão movidos para Geral.')) return;
    setFavoriteFolders(current => current.filter(item => item !== folder));
    setFavoriteVerses(current => current.map(item => item.folder === folder ? { ...item, folder: 'Geral' } : item));
    if (activeFavoriteFolder === folder) setActiveFavoriteFolder('Todas');
  }

  function generateFavoriteShareImage(item: BibleFavorite) {
    setShareImageError('');
    if (!item.text?.trim()) {
      setShareImageData('');
      setShareImageError('Este favorito não possui texto para montar a arte.');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('O navegador não disponibilizou o recurso de desenho.');

      const palettes: Record<string, { top: string; bottom: string; accent: string; text: string; muted: string }> = {
        'preto-dourado': { top: '#050505', bottom: '#17130a', accent: '#d4af37', text: '#fff9e8', muted: '#e7d7a5' },
        oliva: { top: '#172d27', bottom: '#526b50', accent: '#d8c58b', text: '#fffdf5', muted: '#e4e8d9' },
        amanhecer: { top: '#f3d8bd', bottom: '#b86f60', accent: '#fff4d9', text: '#382b2a', muted: '#604744' },
        azul: { top: '#142b49', bottom: '#47718a', accent: '#e8c98a', text: '#fffdf7', muted: '#dce8ef' },
        papel: { top: '#f5efdf', bottom: '#e4d6b9', accent: '#92784e', text: '#342f27', muted: '#655b4c' }
      };
      const palette = palettes[shareTheme] || palettes['preto-dourado'];
      const gradient = ctx.createLinearGradient(0, 0, 1080, 1350);
      gradient.addColorStop(0, palette.top);
      gradient.addColorStop(1, palette.bottom);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 1080, 1350);

      // Moldura dupla e detalhes dourados para uma composição mais refinada.
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.72;
      ctx.strokeRect(42, 42, 996, 1266);
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.3;
      ctx.strokeRect(58, 58, 964, 1234);
      ctx.globalAlpha = 0.14;
      ctx.lineWidth = 2;
      for (let i = 0; i < 7; i += 1) {
        ctx.beginPath();
        ctx.arc(920, 190, 68 + i * 35, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(120, 1160, 155, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = palette.accent;
      ctx.fillRect(92, 112, 90, 4);
      ctx.textAlign = 'center';
      ctx.fillStyle = palette.text;
      ctx.font = '700 28px Arial, sans-serif';
      ctx.fillText('MEU PÚLPITO', 540, 166);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(460, 202, 160, 3);

      const maxWidth = 860;
      const words = item.text.trim().split(/\s+/);
      let fontSize = 62;
      const wrap = (size: number) => {
        ctx.font = '500 ' + size + 'px Georgia, serif';
        const result: string[] = [];
        let line = '';
        for (const word of words) {
          const candidate = line ? line + ' ' + word : word;
          if (ctx.measureText(candidate).width > maxWidth && line) {
            result.push(line);
            line = word;
          } else {
            line = candidate;
          }
        }
        if (line) result.push(line);
        return result;
      };
      let lines = wrap(fontSize);
      while (lines.length * fontSize * 1.34 > 650 && fontSize > 36) {
        fontSize -= 2;
        lines = wrap(fontSize);
      }
      const lineHeight = fontSize * 1.34;
      const totalHeight = lines.length * lineHeight;
      let y = 650 - totalHeight / 2;
      ctx.fillStyle = palette.text;
      ctx.font = '500 ' + fontSize + 'px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      for (const line of lines) {
        ctx.fillText(line, 540, y, maxWidth);
        y += lineHeight;
      }

      const referenceY = Math.min(1090, Math.max(1010, y + 62));
      ctx.fillStyle = palette.accent;
      ctx.fillRect(430, referenceY - 42, 220, 3);
      ctx.fillStyle = palette.text;
      ctx.font = '700 38px Arial, sans-serif';
      ctx.fillText(item.reference, 540, referenceY + 12, 860);
      ctx.fillStyle = palette.muted;
      ctx.font = '24px Arial, sans-serif';
      ctx.fillText(item.versionName, 540, referenceY + 58, 860);

      ctx.fillStyle = palette.muted;
      ctx.font = '600 22px Arial, sans-serif';
      const footer = shareChurchName.trim()
        ? shareChurchName.trim().toLocaleUpperCase('pt-BR')
        : 'COMPARTILHE A PALAVRA';
      ctx.fillText(footer, 540, 1235, 860);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(92, 1274, 896, 2);

      const imageData = canvas.toDataURL('image/png');
      if (!imageData || imageData === 'data:,') throw new Error('A imagem não pôde ser finalizada.');
      setShareImageData(imageData);
    } catch {
      setShareImageData('');
      setShareImageError('Não foi possível gerar a arte neste dispositivo. Tente novamente ou use outro navegador.');
    }
  }

  function downloadFavoriteShareImage() {
    if (!shareImageData) return;
    const link = document.createElement('a');
    link.href = shareImageData;
    link.download = 'meu-pulpito-versiculo.png';
    link.click();
  }

  async function shareFavoriteImage() {
    if (!shareImageData) return;
    try {
      const response = await fetch(shareImageData);
      const blob = await response.blob();
      const file = new File([blob], 'meu-pulpito-versiculo.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Versículo bíblico', text: 'Compartilhado pelo Meu Púlpito' });
      } else {
        downloadFavoriteShareImage();
        window.alert('Imagem salva. Agora você pode anexá-la ao WhatsApp ou a outra rede social.');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') window.alert('Não foi possível compartilhar automaticamente. Tente baixar a imagem.');
    }
  }

  function readArtImage(event: ChangeEvent<HTMLInputElement>, setter: (value: string) => void) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      window.alert('Escolha um arquivo de imagem.');
      event.target.value = '';
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      window.alert('A imagem deve ter até 8 MB.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setter(typeof reader.result === 'string' ? reader.result : '');
      setArtPreview('');
    };
    reader.onerror = () => window.alert('Não foi possível carregar essa imagem.');
    reader.readAsDataURL(file);
    event.target.value = '';
  }

  function useMessageForArt(messageId: string) {
    setArtMessageId(messageId);
    const item = messages.find(message => message.id === messageId);
    if (!item) return;
    setArtTitle(item.title || 'Uma palavra para o seu coração');
    setArtSubtitle(item.introduction || '');
    setArtReference(item.reference || '');
    setArtVerseText(item.topics.map(topic => [topic.verse, topic.explanation].filter(Boolean).join('\n')).filter(Boolean).join('\n\n'));
    setArtPreview('');
  }

  async function formatArtReference() {
    const raw = artReference.trim().replace(/\s+/g, ' ');
    if (!raw) return;
    const plain = raw.match(/^(.+?)\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/);
    const query = plain ? plain[1] + ' ' + plain[2] + ':' + plain[3] + (plain[4] ? '-' + plain[4] : '') : raw;
    try {
      const response = await fetch(BIBLE_API + '/parse?q=' + encodeURIComponent(query) + '&version=' + encodeURIComponent(artBibleVersion) + '&locale=pt-br');
      const payload = await response.json();
      if (!response.ok) return;
      const parsed = payload.data;
      const typed = raw.match(/^(.+?)\s+(\d+)\s*[:.]\s*(\d+)(?:\s*[-–]\s*(\d+))?$/) || plain;
      const book = (parsed.book_name || parsed.book || typed?.[1] || '').toString().trim();
      const formattedBook = book.replace(/^(\d+\s*)?([a-zà-ú])/i, (_match: string, number: string = '', initial: string = '') => number + initial.toLocaleUpperCase('pt-BR'));
      const chapter = Number(parsed.chapter || typed?.[2]);
      const start = Number(parsed.verse_start || typed?.[3] || 0);
      const end = Number(parsed.verse_end || typed?.[4] || 0);
      if (!formattedBook || !chapter) return;
      setArtReference(formattedBook + ' ' + chapter + (start ? ':' + start + (end > start ? '-' + end : '') : ''));
    } catch {
      // Mantém o texto digitado se a consulta de formatação não estiver disponível.
    }
  }

  async function generateSermonArt() {
    setArtGenerating(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas indisponível');

      const palettes: Record<string, { top: string; bottom: string; accent: string; text: string; muted: string; panel: string }> = {
        // Paletas refinadas: cores mais profundas, dourado mais luminoso e cartões com contraste melhor.
        oliva: { top: '#14241f', bottom: '#293f34', accent: '#e2c98b', text: '#fffdf7', muted: '#e1e5da', panel: 'rgba(5, 13, 10, .68)' },
        azul: { top: '#101e38', bottom: '#294663', accent: '#e9cc93', text: '#fffdf8', muted: '#e1e9f1', panel: 'rgba(5, 12, 26, .68)' },
        vinho: { top: '#281722', bottom: '#583442', accent: '#ebcba5', text: '#fff9f5', muted: '#eadce0', panel: 'rgba(18, 7, 14, .68)' },
        areia: { top: '#f5f0e5', bottom: '#e4d7c0', accent: '#9b7b4d', text: '#342d25', muted: '#6c6254', panel: 'rgba(255, 253, 248, .82)' },
        preto: { top: '#000000', bottom: '#08090b', accent: '#f4d98f', text: '#fffdf7', muted: '#d8d2c7', panel: 'rgba(0, 0, 0, .82)' }
      };
      const palette = palettes[artTheme] || palettes.oliva;
      const isLight = artTheme === 'areia';

      const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      });
      const roundedRect = (x: number, y: number, width: number, height: number, radius: number) => {
        const r = Math.min(radius, width / 2, height / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + width - r, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + r);
        ctx.lineTo(x + width, y + height - r);
        ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
        ctx.lineTo(x + r, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };
      const wrapText = (text: string, font: string, maxWidth: number) => {
        ctx.font = font;
        const lines: string[] = [];
        for (const paragraph of text.split('\n')) {
          if (!paragraph.trim()) {
            if (lines.length && lines[lines.length - 1] !== '') lines.push('');
            continue;
          }
          let line = '';
          for (const word of paragraph.trim().split(/\s+/)) {
            const candidate = line ? line + ' ' + word : word;
            if (ctx.measureText(candidate).width > maxWidth && line) {
              lines.push(line);
              line = word;
            } else line = candidate;
          }
          if (line) lines.push(line);
        }
        return lines;
      };
      const drawLines = (lines: string[], x: number, y: number, lineHeight: number, maxWidth: number) => {
        for (const line of lines) {
          if (line) ctx.fillText(line, x, y, maxWidth);
          y += lineHeight;
        }
        return y;
      };

      // Nas paletas coloridas, o degradê vertical mantém a cor uniforme e elegante.
      // O modelo preto conserva exatamente a direção já aprovada.
      const baseGradient = artTheme === 'preto'
        ? ctx.createLinearGradient(0, 0, 1080, 1350)
        : ctx.createLinearGradient(0, 0, 0, 1350);
      baseGradient.addColorStop(0, palette.top);
      baseGradient.addColorStop(1, palette.bottom);
      ctx.fillStyle = baseGradient;
      ctx.fillRect(0, 0, 1080, 1350);

      if (artBackgroundImage) {
        const bg = await loadImage(artBackgroundImage);
        const scale = Math.max(canvas.width / bg.width, canvas.height / bg.height);
        const width = bg.width * scale;
        const height = bg.height * scale;
        ctx.drawImage(bg, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
        const photoOverlay = ctx.createLinearGradient(0, 0, 0, 1350);
        if (isLight) {
          photoOverlay.addColorStop(0, 'rgba(247, 240, 224, .84)');
          photoOverlay.addColorStop(1, 'rgba(239, 228, 205, .78)');
        } else if (artTheme === 'preto') {
          photoOverlay.addColorStop(0, 'rgba(0, 0, 0, .84)');
          photoOverlay.addColorStop(1, 'rgba(0, 0, 0, .92)');
        } else {
          const photoTints: Record<string, [string, string]> = {
            oliva: ['rgba(7, 18, 14, .62)', 'rgba(7, 18, 14, .80)'],
            azul: ['rgba(7, 15, 31, .62)', 'rgba(7, 15, 31, .80)'],
            vinho: ['rgba(22, 7, 16, .62)', 'rgba(22, 7, 16, .80)']
          };
          const tint = photoTints[artTheme] || photoTints.oliva;
          photoOverlay.addColorStop(0, tint[0]);
          photoOverlay.addColorStop(1, tint[1]);
        }
        ctx.fillStyle = photoOverlay;
        ctx.fillRect(0, 0, 1080, 1350);
      }

      // Sem gradiente radial: evita manchas no centro e preserva a identidade de cada paleta.

      // Moldura dupla e detalhes geométricos discretos.
      ctx.strokeStyle = artTheme === 'preto' ? '#f4d98f' : palette.accent;
      ctx.globalAlpha = .68;
      ctx.lineWidth = 2;
      roundedRect(34, 34, 1012, 1282, 24);
      ctx.stroke();
      ctx.globalAlpha = .24;
      ctx.lineWidth = 1;
      roundedRect(49, 49, 982, 1252, 18);
      ctx.stroke();
      ctx.globalAlpha = .16;
      ctx.beginPath();
      ctx.arc(930, 270, 170, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(930, 270, 205, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Cabeçalho da marca.
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.moveTo(92, 105);
      ctx.lineTo(106, 119);
      ctx.lineTo(92, 133);
      ctx.lineTo(78, 119);
      ctx.closePath();
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = palette.text;
      ctx.font = '700 25px Arial, sans-serif';
      ctx.letterSpacing = '4px';
      ctx.fillText('MEU PÚLPITO', 126, 127);
      ctx.letterSpacing = '2.5px';
      ctx.fillStyle = palette.muted;
      ctx.font = '500 14px Arial, sans-serif';
      ctx.fillText('PALAVRA  •  FÉ  •  PROPÓSITO', 126, 157);
      ctx.letterSpacing = '0px';

      if (artLogoImage) {
        const logo = await loadImage(artLogoImage);
        const maxW = 116, maxH = 116;
        const scale = Math.min(maxW / logo.width, maxH / logo.height);
        const w = logo.width * scale, h = logo.height * scale;
        ctx.globalAlpha = .96;
        ctx.drawImage(logo, 872 + (116 - w) / 2, 76 + (116 - h) / 2, w, h);
        ctx.globalAlpha = 1;
      } else {
        ctx.strokeStyle = palette.accent;
        ctx.globalAlpha = .72;
        ctx.lineWidth = 2;
        roundedRect(900, 82, 76, 76, 18);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = palette.accent;
        ctx.font = '600 34px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('✦', 938, 132);
        ctx.textAlign = 'left';
      }

      // Título com hierarquia editorial.
      ctx.fillStyle = palette.accent;
      ctx.font = '700 17px Arial, sans-serif';
      ctx.letterSpacing = '5px';
      ctx.fillText('MENSAGEM', 92, 278);
      ctx.letterSpacing = '0px';
      ctx.fillRect(92, 300, 64, 3);

      const titleText = artTitle.trim() || 'Uma palavra para o seu coração';
      let titleSize = 68;
      let titleLines = wrapText(titleText, '700 ' + titleSize + 'px Georgia, serif', 890);
      while ((titleLines.length > 3 || titleLines.length * titleSize * 1.12 > 232) && titleSize > 48) {
        titleSize -= 2;
        titleLines = wrapText(titleText, '700 ' + titleSize + 'px Georgia, serif', 890);
      }
      if (titleLines.length > 3) {
        titleLines = titleLines.slice(0, 3);
        titleLines[2] = titleLines[2].replace(/[.,;:]?$/, '…');
      }
      const titleLineHeight = titleSize * 1.12;
      const titleY = 385;
      ctx.fillStyle = palette.text;
      ctx.font = '700 ' + titleSize + 'px Georgia, serif';
      ctx.textAlign = 'left';
      let y = drawLines(titleLines, 92, titleY, titleLineHeight, 890);

      if (artSubtitle.trim()) {
        y += 28;
        let subtitleSize = 28;
        let subtitleLines = wrapText(artSubtitle.trim(), '400 ' + subtitleSize + 'px Arial, sans-serif', 850);
        while (subtitleLines.length > 2 && subtitleSize > 22) {
          subtitleSize -= 2;
          subtitleLines = wrapText(artSubtitle.trim(), '400 ' + subtitleSize + 'px Arial, sans-serif', 850);
        }
        if (subtitleLines.length > 2) {
          subtitleLines = subtitleLines.slice(0, 2);
          subtitleLines[1] = subtitleLines[1].replace(/[.,;:]?$/, '…');
        }
        ctx.fillStyle = palette.muted;
        ctx.font = '400 ' + subtitleSize + 'px Arial, sans-serif';
        y = drawLines(subtitleLines, 92, y, subtitleSize * 1.42, 850);
      }

      // Cartão de leitura em destaque.
      let referenceY = 1175;
      if (artVerseText.trim()) {
        const cardY = Math.min(790, Math.max(710, y + 48));
        const cardBottom = 1110;
        const cardHeight = cardBottom - cardY;
        roundedRect(76, cardY, 928, cardHeight, 22);
        ctx.fillStyle = artTheme === 'preto' ? 'rgba(0, 0, 0, .88)' : palette.panel;
        ctx.fill();
        ctx.strokeStyle = palette.accent;
        ctx.globalAlpha = .52;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = palette.accent;
        ctx.font = '700 78px Georgia, serif';
        ctx.textAlign = 'left';
        ctx.fillText('“', 126, cardY + 100);

        let verseSize = 36;
        let verseLines = wrapText(artVerseText.trim(), '400 ' + verseSize + 'px Georgia, serif', 800);
        const verseMaxHeight = cardHeight - 145;
        while (verseLines.length * verseSize * 1.34 > verseMaxHeight && verseSize > 23) {
          verseSize -= 1;
          verseLines = wrapText(artVerseText.trim(), '400 ' + verseSize + 'px Georgia, serif', 800);
        }
        const maxVerseLines = Math.max(3, Math.floor(verseMaxHeight / (verseSize * 1.34)));
        if (verseLines.length > maxVerseLines) {
          verseLines = verseLines.slice(0, maxVerseLines);
          verseLines[maxVerseLines - 1] = verseLines[maxVerseLines - 1].replace(/[.,;:]?$/, '…');
        }
        const verseHeight = verseLines.length * verseSize * 1.34;
        const verseStartY = cardY + 118 + Math.max(0, (verseMaxHeight - verseHeight) / 2);
        ctx.fillStyle = palette.text;
        ctx.font = '400 ' + verseSize + 'px Georgia, serif';
        ctx.textAlign = 'left';
        drawLines(verseLines, 142, verseStartY, verseSize * 1.34, 800);
        referenceY = 1175;
      }

      if (artReference.trim()) {
        const referenceForArt = artReference.trim().replace(/^(\d+\s*)?([a-zà-ú])/i, (_match: string, number: string = '', initial: string = '') => number + initial.toLocaleUpperCase('pt-BR'));
        roundedRect(290, referenceY - 42, 500, 62, 31);
        ctx.fillStyle = isLight ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.16)';
        ctx.fill();
        ctx.strokeStyle = palette.accent;
        ctx.globalAlpha = .72;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = artTheme === 'preto' ? '#f4d98f' : palette.accent;
        ctx.font = '700 28px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(referenceForArt, 540, referenceY, 460);
      }

      // Rodapé discreto para identificação da igreja.
      ctx.strokeStyle = palette.accent;
      ctx.globalAlpha = .58;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(92, 1242);
      ctx.lineTo(988, 1242);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.muted;
      ctx.font = '600 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.letterSpacing = '2px';
      const footer = (artFooter.trim() || 'COMPARTILHE A PALAVRA').toLocaleUpperCase('pt-BR');
      ctx.fillText(footer, 540, 1284, 850);
      ctx.letterSpacing = '0px';
      ctx.textAlign = 'left';

      setArtPreview(canvas.toDataURL('image/png'));
    } catch {
      window.alert('Não foi possível gerar a arte. Verifique as imagens escolhidas e tente novamente.');
    } finally {
      setArtGenerating(false);
    }
  }

  async function shareGeneratedArt(dataUrl: string) {
    try {
      const response = await fetch(dataUrl);
      const blob = await response.blob();
      const file = new File([blob], 'meu-pulpito-arte-pregacao.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Arte para pregação', text: 'Criado no Meu Púlpito' });
      } else {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = 'meu-pulpito-arte-pregacao.png';
        link.click();
        window.alert('Imagem salva. Agora você pode anexá-la ao WhatsApp ou a outra rede social.');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') window.alert('Não foi possível compartilhar automaticamente. Baixe a imagem e envie pelo aplicativo desejado.');
    }
  }

  function downloadSermonArt() {
    if (!artPreview) return;
    const link = document.createElement('a');
    link.href = artPreview;
    link.download = 'meu-pulpito-arte-pregacao.png';
    link.click();
  }

  function renderArtStudio() {
    return <div className="page-stack">
      <section className="welcome-strip"><div className="welcome-strip-icon"><Sparkles size={28} /></div><div><h3>Crie artes para divulgar suas pregações</h3><p>Monte uma imagem vertical com tema, versículo, referência, logomarca da igreja e foto de fundo. A arte é criada no próprio dispositivo.</p></div></section>
      <section className="panel form-panel art-studio-panel">
        <span className="eyebrow">COMECE PELO SEU CONTEÚDO</span>
        <label className="field-label">Usar uma mensagem já salva (opcional)<select value={artMessageId} onChange={e => useMessageForArt(e.target.value)}><option value="">Criar arte do zero</option>{messages.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label className="field-label">Título principal<input value={artTitle} onChange={e => { setArtTitle(e.target.value); setArtPreview(''); }} placeholder="Ex.: Deus renova suas forças" /></label>
        <label className="field-label">Texto complementar<textarea rows={2} value={artSubtitle} onChange={e => { setArtSubtitle(e.target.value); setArtPreview(''); }} placeholder="Convite, tema da pregação ou mensagem curta..." /></label>
        <label className="field-label">Versículo ou texto bíblico<textarea rows={5} value={artVerseText} onChange={e => { setArtVerseText(e.target.value); setArtPreview(''); }} placeholder="Digite o texto bíblico que deseja destacar..." /></label>
        <label className="field-label">Tradução bíblica<select value={artBibleVersion} onChange={e => { setArtBibleVersion(e.target.value); setArtPreview(''); }}>{OPEN_BIBLE_VERSIONS.map(version => <option key={version.id} value={version.id}>{version.label}</option>)}</select></label>
        <label className="field-label">Referência bíblica<input value={artReference} onChange={e => { setArtReference(e.target.value); setArtPreview(''); }} onBlur={() => void formatArtReference()} placeholder="Ex.: João 3 16 ou Mateus 6 5 15" /><small>Digite com ou sem pontuação. O texto será buscado na tradução escolhida.</small>{artReferenceStatus && <small className="muted">{artReferenceStatus}</small>}</label>
        <label className="field-label">Nome da igreja / rodapé<input value={artFooter} onChange={e => { setArtFooter(e.target.value); setArtPreview(''); }} placeholder="Ex.: Universal Catu III - Aruanha" /></label>
        <label className="field-label">Modelo de cores<select value={artTheme} onChange={e => { setArtTheme(e.target.value); setArtPreview(''); }}><option value="preto">Preto e dourado</option><option value="oliva">Verde oliva e dourado</option><option value="azul">Azul profundo e dourado</option><option value="vinho">Vinho elegante</option><option value="areia">Areia clássico</option></select></label>
        <div className="art-upload-grid">
          <label className="field-label">Foto de fundo (opcional)<input type="file" accept="image/*" onChange={e => readArtImage(e, setArtBackgroundImage)} /><small>JPG ou PNG, até 8 MB. A imagem será ajustada ao formato vertical.</small>{artBackgroundImage && <button type="button" className="text-link" onClick={() => { setArtBackgroundImage(''); setArtPreview(''); }}>Remover foto de fundo</button>}</label>
          <label className="field-label">Logomarca da igreja (opcional)<input type="file" accept="image/*" onChange={e => readArtImage(e, setArtLogoImage)} /><small>PNG transparente recomendado, até 8 MB.</small>{artLogoImage && <button type="button" className="text-link" onClick={() => { setArtLogoImage(''); setArtPreview(''); }}>Remover logomarca</button>}</label>
        </div>
        <div className="settings-actions"><Button onClick={() => void generateSermonArt()} disabled={artGenerating}><Sparkles size={16} /> {artGenerating ? 'Gerando arte...' : 'Gerar prévia da arte'}</Button></div>
        {artPreview && <div className="art-studio-preview"><div className="art-studio-preview-heading"><div><span>PRÉVIA FINAL</span><small>Formato vertical · 1080 × 1350 px</small></div><span className="art-preview-format">PNG</span></div><img src={artPreview} alt="Prévia da arte para pregação" /><div className="settings-actions"><Button onClick={downloadSermonArt}><Download size={16} /> Baixar PNG</Button><Button variant="secondary" onClick={() => void shareGeneratedArt(artPreview)}><Upload size={16} /> Compartilhar</Button></div></div>}
      </section>
    </div>;
  }

  function renderFavorites() {
    const filteredFavorites = favoriteVerses.filter(item => activeFavoriteFolder === 'Todas' || (item.folder || 'Geral') === activeFavoriteFolder);
    return <div className="page-stack">
      <section className="welcome-strip"><div className="welcome-strip-icon"><Star size={28} /></div><div><h3>Sua biblioteca de versículos</h3><p>Organize os textos bíblicos por assunto e encontre rapidamente os versículos que deseja usar nas pregações.</p></div></section>
      <section className="panel form-panel favorite-folder-creator">
        <span className="eyebrow">ORGANIZAÇÃO PESSOAL</span><h3>Criar uma pasta</h3>
        <div className="favorite-folder-create-row"><label className="field-label">Nome da pasta<input value={newFavoriteFolder} onChange={e => setNewFavoriteFolder(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createFavoriteFolder(); }} placeholder="Ex.: Gratidão, Esperança..." /></label><Button onClick={createFavoriteFolder} disabled={!newFavoriteFolder.trim()}><Plus size={16} /> Criar pasta</Button></div>
        <div className="favorite-folder-chips">
          {favoriteFolders.map(folder => <span className="favorite-folder-chip" key={folder}><button onClick={() => setActiveFavoriteFolder(folder)}>{folder}</button>{folder !== 'Geral' && <button className="favorite-folder-remove" onClick={() => removeFavoriteFolder(folder)} aria-label={'Excluir pasta ' + folder}><X size={12} /></button>}</span>)}
        </div>
      </section>
      <section className="panel">
        <div className="section-heading"><div><span className="eyebrow">VERSÍCULOS MARCADOS</span><h3>Meus favoritos</h3></div><span className="count-pill">{filteredFavorites.length} / {favoriteVerses.length}</span></div>
        <label className="field-label favorite-filter-label">Exibir pasta
          <select value={activeFavoriteFolder} onChange={e => setActiveFavoriteFolder(e.target.value)}><option value="Todas">Todas as pastas</option>{favoriteFolders.map(folder => <option value={folder} key={folder}>{folder}</option>)}</select>
        </label>
        {filteredFavorites.length === 0 ? <EmptyState icon={<Star />} title={favoriteVerses.length === 0 ? 'Nenhum versículo favoritado' : 'Esta pasta está vazia'} text={favoriteVerses.length === 0 ? 'Toque na estrela ao lado de um versículo no leitor para guardá-lo aqui.' : 'Mova um versículo para esta pasta ou escolha outra pasta.'} /> : filteredFavorites.map(item => <article className="favorite-verse-card" key={item.id}>
          <div className="favorite-verse-head"><strong>{item.reference}</strong><span className="category-pill">{item.versionName}</span></div>
          <p>{item.text}</p>
          <div className="favorite-verse-foot"><small>{item.version}</small><label className="favorite-move-label">Pasta<select aria-label={'Mover ' + item.reference + ' para uma pasta'} value={item.folder || 'Geral'} onChange={e => setFavoriteVerses(current => current.map(v => v.id === item.id ? { ...v, folder: e.target.value } : v))}>{favoriteFolders.map(folder => <option value={folder} key={folder}>{folder}</option>)}</select></label><button className="text-link" onClick={() => openFavoriteInReader(item)}>Abrir no leitor <ChevronRight size={14} /></button><button className="icon-button danger-icon" onClick={() => setFavoriteVerses(current => current.filter(v => v.id !== item.id))} aria-label="Remover favorito"><Trash2 size={16} /></button></div>
          <div className="favorite-share-actions"><button className="text-link" onClick={() => { setShareFavoriteId(item.id); setShareImageData(''); setShareImageError(''); generateFavoriteShareImage(item); }}><Sparkles size={14} /> Criar arte</button></div>
          {item.copyright && <small className="favorite-copyright">{item.copyright}</small>}
        </article>)}
        {shareFavoriteId && favoriteVerses.some(item => item.id === shareFavoriteId) && <section className="panel form-panel favorite-share-panel">
          <div className="section-heading"><div><span className="eyebrow">ARTE PARA COMPARTILHAR</span><h3>Personalize seu versículo</h3></div><button className="icon-button" onClick={() => { setShareFavoriteId(''); setShareImageData(''); }} aria-label="Fechar criador de arte"><X size={18} /></button></div>
          <label className="field-label">Nome da igreja (opcional)<input value={shareChurchName} onChange={e => { setShareChurchName(e.target.value); setShareImageData(''); setShareImageError(''); }} placeholder="Ex.: Igreja Universal Catu III" /></label>
          <label className="field-label">Estilo do fundo<select value={shareTheme} onChange={e => { setShareTheme(e.target.value); setShareImageData(''); setShareImageError(''); }}><option value="preto-dourado">Preto e dourado</option><option value="oliva">Verde oliva elegante</option><option value="amanhecer">Amanhecer suave</option><option value="azul">Azul profundo</option><option value="papel">Papel clássico</option></select></label>
          <Button onClick={() => { const item = favoriteVerses.find(value => value.id === shareFavoriteId); if (item) generateFavoriteShareImage(item); }}><Sparkles size={16} /> {shareImageData ? 'Gerar novamente' : 'Gerar imagem'}</Button>
          {shareImageError && <p className="favorite-share-error" role="alert">{shareImageError}</p>}
          {shareImageData && <div className="favorite-share-preview"><img src={shareImageData} alt="Prévia da arte do versículo" /><div className="settings-actions"><Button onClick={downloadFavoriteShareImage}><Download size={16} /> Baixar PNG</Button><Button variant="secondary" onClick={() => void shareFavoriteImage()}><Upload size={16} /> Compartilhar</Button></div></div>}
        </section>}
      </section>
    </div>;
  }

  function renderNotes() {
    return <div className="page-stack">
      <section className="panel form-panel"><span className="eyebrow">CAPTURE UMA IDEIA</span><h3>Nova anotação</h3><label className="field-label">Título<input value={noteTitle} onChange={e => setNoteTitle(e.target.value)} placeholder="Ex.: Uma reflexão para o próximo estudo" /></label><label className="field-label">Anotação<textarea rows={5} value={noteContent} onChange={e => setNoteContent(e.target.value)} placeholder="Escreva uma ideia, uma frase, uma pergunta ou um lembrete..." /></label><Button onClick={addNote} disabled={!noteTitle.trim() && !noteContent.trim()}><Plus size={16} /> Guardar anotação</Button></section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">SEU ARQUIVO</span><h3>Anotações guardadas</h3></div><span className="count-pill">{notes.length}</span></div>
        {notes.length === 0 ? <EmptyState icon={<Lightbulb />} title="Nenhuma anotação ainda" text="Guarde aqui pensamentos e ideias para desenvolver depois." /> : notes.map(item => <article className="note-card" key={item.id}><div><h4>{item.title}</h4><small>{formatDate(item.updatedAt.slice(0,10))}</small></div><p>{item.content}</p><button className="icon-button danger-icon" onClick={() => setNotes(current => current.filter(note => note.id !== item.id))} aria-label="Excluir anotação"><Trash2 size={16} /></button></article>)}
      </section>
    </div>;
  }

  function normalizeCloudPayload(payload: Record<string, unknown>) {
    return {
      messages: Array.isArray(payload.messages) ? payload.messages : [],
      events: Array.isArray(payload.events) ? payload.events : [],
      notes: Array.isArray(payload.notes) ? payload.notes : [],
      verses: Array.isArray(payload.verses) ? payload.verses : [],
      favoriteVerses: Array.isArray(payload.favoriteVerses) ? payload.favoriteVerses : [],
      favoriteFolders: Array.isArray(payload.favoriteFolders) ? payload.favoriteFolders : [],
      studies: Array.isArray(payload.studies) ? payload.studies : []
    };
  }

  function applyCloudPayload(payload: Record<string, unknown>) {
    if (Array.isArray(payload.messages)) setMessages(payload.messages as Message[]);
    if (Array.isArray(payload.events)) setEvents(payload.events as AgendaEvent[]);
    if (Array.isArray(payload.notes)) setNotes(payload.notes as Note[]);
    if (Array.isArray(payload.verses)) setVerses(payload.verses as SavedVerse[]);
    if (Array.isArray(payload.favoriteVerses)) setFavoriteVerses(payload.favoriteVerses as BibleFavorite[]);
    if (Array.isArray(payload.favoriteFolders)) setFavoriteFolders(payload.favoriteFolders as string[]);
    if (Array.isArray(payload.studies)) setSavedStudies(payload.studies as StudyRecord[]);
  }

  function loadRemoteCloudVersion() {
    if (!remoteCloudPayload) return;
    const normalized = normalizeCloudPayload(remoteCloudPayload);
    lastSyncedCloudPayloadJsonRef.current = JSON.stringify(normalized);
    try { localStorage.removeItem(CLOUD_PENDING_SYNC_KEY); } catch { /* versão recebida aplicada */ }
    applyCloudPayload(normalized);
    setRemoteCloudPayload(null);
    setCloudError('');
    setCloudStatus('A versão do outro dispositivo foi carregada neste aparelho.');
  }

  async function keepLocalCloudVersion() {
    if (!authUser || !networkOnline) return;
    const payload = cloudSyncPayload;
    setCloudStatus('Mantendo a versão deste aparelho na nuvem...');
    const { error } = await supabase.from('user_backups').upsert({ user_id: authUser.id, payload }, { onConflict: 'user_id' });
    if (error) {
      setCloudError(error.message);
      setCloudStatus('Não foi possível manter esta versão. As alterações locais continuam preservadas.');
      return;
    }
    lastSyncedCloudPayloadJsonRef.current = JSON.stringify(payload);
    try { localStorage.removeItem(CLOUD_PENDING_SYNC_KEY); } catch { /* versão atual enviada */ }
    setRemoteCloudPayload(null);
    setCloudError('');
    setCloudStatus('A versão deste aparelho foi mantida e sincronizada com a nuvem.');
  }

  async function syncCloudNow() {
    if (!authUser) {
      setCloudStatus('Entre na sua conta para sincronizar seus dados.');
      return;
    }
    if (!networkOnline) {
      setCloudStatus('Sem internet. Suas alterações continuam guardadas neste aparelho e serão sincronizadas quando a conexão voltar.');
      return;
    }
    setCloudError('');
    setCloudStatus('Enviando seus dados para a nuvem...');
    const payload = cloudSyncPayload;
    const { error } = await supabase.from('user_backups').upsert(
      { user_id: authUser.id, payload },
      { onConflict: 'user_id' }
    );
    if (error) {
      try { localStorage.setItem(CLOUD_PENDING_SYNC_KEY, JSON.stringify(payload)); } catch { /* os dados locais permanecem salvos */ }
      setCloudError(error.message);
      setCloudStatus('Não foi possível concluir a sincronização. Suas alterações ficaram guardadas para nova tentativa.');
      return;
    }
    try { localStorage.removeItem(CLOUD_PENDING_SYNC_KEY); } catch { /* backup atualizado */ }
    lastSyncedCloudPayloadJsonRef.current = JSON.stringify(payload);
    setRemoteCloudPayload(null);
    const { error: snapshotError } = await supabase.rpc('create_daily_user_backup_snapshot');
    if (snapshotError) setHistoryError('Backup diário: ' + snapshotError.message);
    await refreshBackupHistory();
    setSyncReady(true);
    setCloudStatus('Backup atualizado na nuvem. Seus dados estão prontos para outros dispositivos.');
  }

  function renderSettings() {
    return <div className="page-stack">
      <section className="welcome-strip"><div className="welcome-strip-icon"><Settings size={28} /></div><div><h3>Seu aplicativo, do seu jeito</h3><p>Seus conteúdos ficam neste dispositivo e podem ser sincronizados com sua conta pessoal na nuvem.</p></div></section>

      <section className="panel form-panel profile-name-panel">
        <span className="eyebrow">SEU PERFIL</span>
        <h3>Nome que aparece no aplicativo</h3>
        <p className="muted">Esse nome será exibido na saudação e na identificação do seu perfil nos seus dispositivos.</p>
        <label className="field-label">Nome completo<input value={displayName} onChange={event => { setDisplayName(event.target.value); setProfileNameNotice(''); setProfileNameError(''); }} placeholder="Ex.: Erick França" /></label>
        <Button onClick={() => void saveDisplayName()} disabled={!displayName.trim()}>Salvar nome</Button>
        {profileNameNotice && <p className="cloud-notice">{profileNameNotice}</p>}
        {profileNameError && <p className="cloud-error">{profileNameError}</p>}
      </section>

      <section className="panel form-panel appearance-settings">
        <span className="eyebrow">PERSONALIZAÇÃO</span>
        <h3>Aparência do aplicativo</h3>
        <p className="muted">Escolha como deseja visualizar o Meu Púlpito neste dispositivo. A preferência fica salva e não altera seus conteúdos.</p>
        <div className="settings-actions">
          <Button variant={appTheme === 'dark' ? 'primary' : 'secondary'} onClick={() => setAppTheme('dark')}>Tema escuro</Button>
          <Button variant={appTheme === 'light' ? 'primary' : 'secondary'} onClick={() => setAppTheme('light')}>Tema claro</Button>
        </div>

        <div className="settings-actions">
          <Button variant={preachVisualAlerts ? 'primary' : 'secondary'} onClick={() => setPreachVisualAlerts(value => !value)}>{preachVisualAlerts ? 'Alertas visuais ativados' : 'Ativar alertas visuais'}</Button>
          <Button variant={preachPulseOnly ? 'primary' : 'secondary'} onClick={() => setPreachPulseOnly(value => !value)}>{preachPulseOnly ? 'Somente pulsar luz vermelha: ativado' : 'Somente pulsar luz vermelha'}</Button>
          <Button variant={preachVibration ? 'primary' : 'secondary'} onClick={() => setPreachVibration(value => !value)}>{preachVibration ? 'Vibração ativada' : 'Ativar vibração'}</Button>
        </div>
        <p className="muted">Alertas aos 5, 2 e 1 minuto e ao finalizar. No modo somente pulsar, apenas a moldura vermelha pulsa com brilho intenso, sem piscar o conteúdo nem o cronômetro. A vibração depende do suporte do aparelho e do navegador.</p>
      </section>

      <section className="panel form-panel">
        <span className="eyebrow">ACESSO AO MEU PÚLPITO</span>
        <h3>Solicitar autorização de uso</h3>
        <p className="muted">Quer utilizar o Meu Púlpito em seu celular, tablet ou computador? Envie seu pedido ao administrador. O acesso só será liberado após análise e aprovação.</p>
        <label className="field-label">Nome completo<input value={accessName} onChange={e => setAccessName(e.target.value)} placeholder="Seu nome" /></label>
        <label className="field-label">E-mail<input type="email" value={accessEmail} onChange={e => setAccessEmail(e.target.value)} placeholder="seuemail@exemplo.com" /></label>
        <label className="field-label">Celular / WhatsApp (obrigatório, com DDD)<input type="tel" autoComplete="tel" inputMode="tel" value={accessPhone} onChange={e => setAccessPhone(e.target.value)} placeholder="(11) 99999-9999" required /></label>
        <label className="field-label">Qual dispositivo você pretende utilizar?<select value={accessDevice} onChange={e => setAccessDevice(e.target.value)}><option value="">Selecione</option><option>Android (celular)</option><option>iPhone (celular)</option><option>Tablet</option><option>Windows / PC</option><option>Mais de um dispositivo</option></select><small className="muted">Você poderá acessar o MEU PÚLPITO em outros dispositivos compatíveis. Esta informação serve apenas para conhecermos sua preferência de uso.</small></label>
        <label className="field-label">Mensagem (opcional)<textarea value={accessMessage} onChange={e => setAccessMessage(e.target.value)} placeholder="Conte brevemente como pretende utilizar o aplicativo." rows={3} /></label>
        <Button onClick={() => void submitAccessRequest()} disabled={accessSending}><Mail size={16}/>{accessSending ? 'Enviando...' : 'Enviar pedido de autorização'}</Button>
        {accessNotice && <p className="cloud-notice">{accessNotice}</p>}
        {accessError && <p className="cloud-error">{accessError}</p>}
      </section>
      {authUser?.id === ADMIN_USER_ID && <section className="panel form-panel">
        <div className="section-heading"><div><span className="eyebrow">PAINEL EXCLUSIVO DO ADMINISTRADOR</span><h3>Pedidos de autorização</h3><p className="muted">Administrador: {ADMIN_EMAIL}</p></div><Button variant="secondary" onClick={() => void loadAccessRequests()} disabled={accessLoading}><RefreshCw size={15}/> Atualizar</Button></div>
        {accessLoading ? <p className="muted">Carregando pedidos...</p> : accessRequests.length === 0 ? <p className="muted">Nenhum pedido recebido ainda.</p> : accessRequests.map(request => <div className="backup-history-item admin-access-request" key={request.id}><div className="backup-history-info"><strong className="admin-customer-name">{request.full_name}</strong><small className="admin-meta admin-email">{request.email}</small><small className="admin-meta admin-device">{request.device}</small><small className="admin-meta admin-phone">Celular / WhatsApp: {request.phone || "Não informado"}</small>{request.phone && <a className="text-link admin-whatsapp-link" href={"https://wa.me/" + request.phone.replace(/\D/g, "")} target="_blank" rel="noreferrer">Conversar pelo WhatsApp</a>}<small className={'admin-meta admin-status admin-status-' + request.status}>{new Date(request.created_at).toLocaleString('pt-BR')} · {request.status === 'pending' ? 'Aguardando' : request.status === 'approved' ? 'Aprovado' : request.status === 'suspended' ? 'Suspenso' : 'Recusado'}</small>{request.trial_ends_at && <small className="admin-meta admin-trial-date">Experiência até: {new Date(request.trial_ends_at).toLocaleString('pt-BR')} · {request.trial_days_granted || 7} dias concedidos</small>}{request.status === 'pending' && request.message && <small className="admin-meta admin-message">{request.message}</small>}{request.status === 'suspended' && <div className="cloud-error"><strong>Orientação ao usuário:</strong><small>O usuário foi informado de que pode entrar em contato para solicitar esclarecimentos ou verificar a possibilidade de reativação do acesso.</small><small>Contato administrativo: {ADMIN_EMAIL}</small></div>}</div>{request.status === 'pending' ? <div className="settings-actions"><Button onClick={() => void reviewAccessRequest(request.id,'approved')}>Aprovar · 7 dias grátis</Button><Button variant="secondary" onClick={() => void reviewAccessRequest(request.id,'rejected')}>Recusar</Button></div> : request.status === 'approved' ? <><div className="settings-actions"><Button variant="secondary" className="admin-action-suspend" onClick={() => void reviewAccessRequest(request.id,'suspended')}>Suspender acesso</Button></div><div className="settings-actions"><Button variant="secondary" className="admin-action-trial admin-action-3" onClick={() => void extendTrial(request,3)}>+3 dias</Button><Button variant="secondary" className="admin-action-trial admin-action-7" onClick={() => void extendTrial(request,7)}>+7 dias</Button><Button variant="secondary" className="admin-action-trial admin-action-15" onClick={() => void extendTrial(request,15)}>+15 dias</Button><Button variant="secondary" className="admin-action-trial admin-action-30" onClick={() => void extendTrial(request,30)}>+30 dias</Button></div></> : request.status === 'suspended' ? <div className="settings-actions"><Button onClick={() => void reviewAccessRequest(request.id,'approved')}>Reativar acesso</Button></div> : null}{request.email.trim().toLowerCase() !== ADMIN_EMAIL && <div className="settings-actions"><Button variant="danger" className="admin-action-delete" onClick={() => void excludeAccessRequest(request)}><Trash2 size={16}/> Excluir acesso</Button></div>}</div>)}
        {accessError && <p className="cloud-error">{accessError}</p>}
         <div className="section-heading" style={{ marginTop: 24 }}><div><span className="eyebrow">AUDITORIA</span><h3>Histórico comercial</h3><p className="muted">Prorrogações de períodos gratuitos registradas pelo administrador.</p></div><Button variant="secondary" onClick={() => void loadTrialHistory()} disabled={trialHistoryLoading}><RefreshCw size={15}/> Atualizar histórico</Button></div>
         {trialHistoryLoading ? <p className="muted">Carregando histórico...</p> : trialHistory.length === 0 ? <p className="muted">Nenhuma prorrogação registrada ainda. As próximas alterações aparecerão aqui.</p> : trialHistory.map(item => <div className="backup-history-item" key={item.log_id}><div className="backup-history-info"><strong>{item.customer_name || item.customer_email}</strong><small>{item.customer_email} · +{item.days_added} dias concedidos</small><small>Vencimento anterior: {item.previous_trial_ends_at ? new Date(item.previous_trial_ends_at).toLocaleString('pt-BR') : 'Sem prazo anterior'}</small><small>Novo vencimento: {new Date(item.new_trial_ends_at).toLocaleString('pt-BR')}</small><small>Alterado em {new Date(item.changed_at).toLocaleString('pt-BR')} por {item.administrator_email || 'Administrador'}</small></div></div>)} 
          {(() => {
            const subscriptionRows = accessRequests
              .filter(request => request.status === 'approved' || request.status === 'suspended')
              .map(request => {
                const latestPayment = commercialPayments
                  .filter(payment => payment.access_request_id === request.id && payment.status === 'confirmed')
                  .sort((a, b) => new Date(b.confirmed_at || b.created_at).getTime() - new Date(a.confirmed_at || a.created_at).getTime())[0];
                const expiry = request.trial_ends_at ? new Date(request.trial_ends_at) : null;
                const daysRemaining = expiry ? Math.ceil((expiry.getTime() - Date.now()) / 86400000) : null;
                const state = request.status === 'suspended' ? 'suspended'
                  : latestPayment?.plan_type === 'lifetime' ? 'lifetime'
                  : daysRemaining !== null && daysRemaining <= 0 ? 'expired'
                  : daysRemaining !== null && daysRemaining <= 7 ? 'expiring'
                  : expiry ? 'active' : 'active_no_expiry';
                return { request, latestPayment, expiry, daysRemaining, state };
              });
            const count = (state: string) => subscriptionRows.filter(row => row.state === state).length;
            const activeCount = count('active') + count('active_no_expiry');
            const statusLabel: Record<string, string> = {
              active: 'Ativo', active_no_expiry: 'Ativo · sem vencimento cadastrado',
              expiring: 'Vence em até 7 dias', expired: 'Acesso vencido',
              lifetime: 'Vitalício', suspended: 'Suspenso'
            };
            const statusColor: Record<string, string> = {
              active: '#4ade80', active_no_expiry: '#4ade80', expiring: '#fbbf24',
              expired: '#f87171', lifetime: '#60a5fa', suspended: '#f87171'
            };
            return <div style={{ marginBottom: 28 }}>
              <div className="section-heading"><div><span className="eyebrow">ASSINATURAS</span><h3>Controle de assinaturas e vencimentos</h3><p className="muted">Acompanhe acessos ativos, vencimentos próximos, acessos vencidos e planos vitalícios.</p></div><Button variant="secondary" onClick={() => void Promise.all([loadAccessRequests(), loadCommercialPayments()])} disabled={accessLoading || commercialPaymentsLoading}><RefreshCw size={15}/> Atualizar assinaturas</Button></div>
              <div className="commercial-settings-grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))'}}>
                <div><small className="muted">Ativos</small><h2 style={{color:'#4ade80',margin:'8px 0'}}>{activeCount}</h2></div>
                <div><small className="muted">Vencem em até 7 dias</small><h2 style={{color:'#fbbf24',margin:'8px 0'}}>{count('expiring')}</h2></div>
                <div><small className="muted">Acessos vencidos</small><h2 style={{color:'#f87171',margin:'8px 0'}}>{count('expired')}</h2></div>
                <div><small className="muted">Vitalícios</small><h2 style={{color:'#60a5fa',margin:'8px 0'}}>{count('lifetime')}</h2></div>
                <div><small className="muted">Suspensos</small><h2 style={{margin:'8px 0'}}>{count('suspended')}</h2></div>
              </div>
              {subscriptionRows.length === 0 ? <p className="muted">Nenhum acesso aprovado ou suspenso encontrado. Atualize a lista para consultar os clientes.</p> :
                <div style={{display:'grid',gap:12,marginTop:14}}>
                  {subscriptionRows.map(({request,latestPayment,expiry,daysRemaining,state}) => <div className="backup-history-item" key={request.id}>
                    <div className="backup-history-info">
                      <strong>{request.full_name}</strong>
                      <small>{request.email}</small>
                      <small>Plano: {latestPayment ? (latestPayment.plan_type === 'monthly' ? 'Mensal' : latestPayment.plan_type === 'annual' ? 'Anual' : 'Vitalício') : 'Experiência / sem pagamento confirmado'}</small>
                      <small style={{color:statusColor[state],fontWeight:700}}>{statusLabel[state]}</small>
                      {expiry && <small>Vencimento: {expiry.toLocaleString('pt-BR')}{daysRemaining !== null && daysRemaining > 0 ? ' · faltam ' + daysRemaining + ' dia(s)' : daysRemaining !== null && daysRemaining <= 0 ? ' · vencido há ' + Math.abs(daysRemaining) + ' dia(s)' : ''}</small>}
                      {!expiry && state === 'active_no_expiry' && <small>Não há data de vencimento cadastrada para este acesso antigo.</small>}
                    </div>
                    {(state === 'active' || state === 'active_no_expiry' || state === 'expiring' || state === 'expired') && <div className="settings-actions">
                      <Button variant="secondary" onClick={() => {
                        setPaymentRequestId(String(request.id));
                        setPaymentPlan('monthly');
                        setPaymentAmount(monthlyPrice);
                        document.getElementById('commercial-payment-form')?.scrollIntoView({behavior:'smooth',block:'center'});
                      }}>Preparar renovação</Button>
                    </div>}
                  </div>)}
                </div>}
              <p className="muted" style={{marginTop:10}}>A renovação é registrada como pagamento pendente. O prazo só é atualizado depois que você confirmar o recebimento do PIX. “Ativo sem vencimento cadastrado” identifica acessos antigos sem data de expiração; não significa automaticamente plano vitalício.</p>
            </div>;
          })()}
          <div style={{ marginTop: 22, marginBottom: 22 }}>
            <div className="section-heading"><div><span className="eyebrow">VISÃO GERAL</span><h3>Painel financeiro</h3><p className="muted">Indicadores consolidados de todos os pagamentos registrados.</p></div></div>
            <div className="commercial-settings-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
              <div><small className="muted">Total recebido</small><h2 style={{ color: '#4ade80', margin: '8px 0' }}>{commercialSummary ? Number(commercialSummary.confirmed_revenue).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}) : 'R$ 0,00'}</h2></div>
              <div><small className="muted">Pagamentos confirmados</small><h2 style={{ margin: '8px 0' }}>{commercialSummary?.confirmed_count ?? 0}</h2></div>
              <div><small className="muted">Aguardando confirmação</small><h2 style={{ color: '#fbbf24', margin: '8px 0' }}>{commercialSummary?.pending_count ?? 0}</h2></div>
              <div><small className="muted">Cancelados</small><h2 style={{ color: '#f87171', margin: '8px 0' }}>{commercialSummary?.cancelled_count ?? 0}</h2></div>
            </div>
            <div className="commercial-settings-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', marginTop: 0 }}>
              <div><small className="muted">Planos mensais confirmados</small><h3 style={{ margin: '8px 0' }}>{commercialSummary?.monthly_confirmed_count ?? 0}</h3></div>
              <div><small className="muted">Planos anuais confirmados</small><h3 style={{ margin: '8px 0' }}>{commercialSummary?.annual_confirmed_count ?? 0}</h3></div>
              <div><small className="muted">Planos vitalícios confirmados</small><h3 style={{ margin: '8px 0' }}>{commercialSummary?.lifetime_confirmed_count ?? 0}</h3></div>
            </div>
          </div>
          <div className="section-heading" style={{ marginTop: 30 }}><div><span className="eyebrow">RELATÓRIOS</span><h3>Relatório financeiro detalhado</h3><p className="muted">Consulte pagamentos por ano e mês e exporte os registros para Excel ou PDF.</p></div></div>
           <div className="commercial-settings-grid">
             <label className="field-label">Ano<select value={commercialReportYear} onChange={e => setCommercialReportYear(e.target.value)}><option value="all">Todos os anos</option>{Array.from(new Set([String(new Date().getFullYear()), ...commercialPayments.map(item => String(new Date(item.created_at).getFullYear()))])).sort((a,b) => Number(b)-Number(a)).map(year => <option key={year} value={year}>{year}</option>)}</select></label>
             <label className="field-label">Mês<select value={commercialReportMonth} onChange={e => setCommercialReportMonth(e.target.value)}><option value="all">Todos os meses</option>{['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'].map((month,index) => <option key={index+1} value={String(index+1)}>{month}</option>)}</select></label>
           </div>
           <div className="settings-actions"><Button onClick={() => void loadCommercialReport()} disabled={commercialReportLoading}><RefreshCw size={16}/>{commercialReportLoading ? 'Gerando...' : 'Gerar relatório'}</Button><Button variant="secondary" onClick={exportCommercialReportCsv} disabled={commercialReportRows.length === 0}><Download size={16}/> Exportar para Excel (CSV)</Button><Button variant="secondary" onClick={printCommercialReport} disabled={commercialReportRows.length === 0}><Printer size={16}/> Exportar para PDF</Button></div>
           {commercialReportError && <p className="cloud-error">{commercialReportError}</p>}
           {commercialReportNotice && <p className="cloud-notice">{commercialReportNotice}</p>}
           {commercialReportRows.length > 0 && <div className="commercial-settings-grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))'}}>
             <div><small className="muted">Total recebido no período</small><h3 style={{color:'#4ade80'}}>{commercialReportRows.filter(item => item.status === 'confirmed').reduce((sum,item) => sum + Number(item.amount),0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</h3></div>
             <div><small className="muted">Confirmados</small><h3>{commercialReportRows.filter(item => item.status === 'confirmed').length}</h3></div>
             <div><small className="muted">Pendentes</small><h3>{commercialReportRows.filter(item => item.status === 'pending').length}</h3></div>
             <div><small className="muted">Cancelados</small><h3>{commercialReportRows.filter(item => item.status === 'cancelled').length}</h3></div>
           </div>}
           {commercialReportRows.length > 0 && <div className="backup-history-item"><div className="backup-history-info"><strong>Registros do período</strong>{commercialReportRows.map(item => <small key={item.payment_id}>{new Date(item.report_date + 'T12:00:00').toLocaleDateString('pt-BR')} · {item.customer_name} · {item.plan_type === 'monthly' ? 'Mensal' : item.plan_type === 'annual' ? 'Anual' : 'Vitalício'} · R$ {Number(item.amount).toLocaleString('pt-BR',{minimumFractionDigits:2})} · {item.status === 'confirmed' ? 'Confirmado' : item.status === 'pending' ? 'Pendente' : 'Cancelado'}</small>)}</div></div>}           {commercialAnnualRows.length > 0 && <div style={{marginTop:24}}>
             <div className="section-heading"><div><span className="eyebrow">DESEMPENHO</span><h3>Faturamento mensal</h3><p className="muted">Somente pagamentos confirmados · {commercialReportYear === 'all' ? 'Todos os anos' : commercialReportYear}</p></div></div>
             <div className="commercial-settings-grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))'}}>
               {Array.from({length:12},(_,index) => {
                 const month=index+1;
                 const amount=commercialAnnualRows.filter(item => item.status==='confirmed' && new Date(item.report_date+'T12:00:00').getMonth()+1===month).reduce((sum,item)=>sum+Number(item.amount),0);
                 const max=Math.max(1,...Array.from({length:12},(_,m)=>commercialAnnualRows.filter(item=>item.status==='confirmed'&&new Date(item.report_date+'T12:00:00').getMonth()===m).reduce((sum,item)=>sum+Number(item.amount),0)));
                 return <div key={month} style={{padding:12,border:'1px solid var(--border)',borderRadius:10}}>
                   <small className="muted">{['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][index]}</small>
                   <div style={{height:90,display:'flex',alignItems:'end',margin:'8px 0'}}><div title={amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} style={{height:Math.max(4,amount/max*90),width:'100%',background:'#4ade80',borderRadius:'6px 6px 2px 2px'}}/></div>
                   <strong>{amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong>
                 </div>;
               })}
             </div>
             <div className="commercial-settings-grid" style={{marginTop:12}}>
               <div><small className="muted">Total acumulado no ano</small><h2 style={{color:'#4ade80'}}>{commercialAnnualRows.filter(item=>item.status==='confirmed').reduce((sum,item)=>sum+Number(item.amount),0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</h2></div>
               <div><small className="muted">Clientes com pagamentos confirmados</small><h2>{new Set(commercialAnnualRows.filter(item=>item.status==='confirmed').map(item=>item.customer_email)).size}</h2></div>
             </div>
           </div>}
           {commercialReportRows.length > 0 && <div style={{marginTop:24}}>
             <div className="section-heading"><div><span className="eyebrow">CLIENTES</span><h3>Histórico de clientes e pagamentos</h3></div></div>
             <div style={{overflowX:'auto'}}>
               <table style={{width:'100%',borderCollapse:'collapse',minWidth:720}}>
                 <thead><tr>{['Data','Cliente','E-mail','Plano','Valor','Situação'].map(label=><th key={label} style={{textAlign:'left',padding:12,borderBottom:'1px solid var(--border)'}}>{label}</th>)}</tr></thead>
                 <tbody>{commercialReportRows.map(item=><tr key={item.payment_id}>
                   <td style={{padding:12,borderBottom:'1px solid var(--border)'}}>{new Date(item.report_date+'T12:00:00').toLocaleDateString('pt-BR')}</td>
                   <td style={{padding:12,borderBottom:'1px solid var(--border)'}}>{item.customer_name}</td>
                   <td style={{padding:12,borderBottom:'1px solid var(--border)'}}>{item.customer_email}</td>
                   <td style={{padding:12,borderBottom:'1px solid var(--border)'}}>{item.plan_type==='monthly'?'Mensal':item.plan_type==='annual'?'Anual':'Vitalício'}</td>
                   <td style={{padding:12,borderBottom:'1px solid var(--border)'}}>{Number(item.amount).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</td>
                   <td style={{padding:12,borderBottom:'1px solid var(--border)',color:item.status==='confirmed'?'#4ade80':item.status==='pending'?'#fbbf24':'#f87171'}}>{item.status==='confirmed'?'Confirmado':item.status==='pending'?'Pendente':'Cancelado'}</td>
                 </tr>)}</tbody>
               </table>
             </div>
           </div>}
           {commercialReportRows.length === 0 && commercialReportNotice && <p className="muted">Nenhum pagamento encontrado para os filtros selecionados.</p>}
           <div className="section-heading" style={{ marginTop: 30 }}><div><span className="eyebrow">FINANCEIRO</span><h3>Gerenciamento de pagamentos</h3><p className="muted">Registre o pagamento informado pelo cliente e confirme somente após conferir o PIX recebido.</p></div><Button variant="secondary" onClick={() => void loadCommercialPayments()} disabled={commercialPaymentsLoading}><RefreshCw size={15}/>{commercialPaymentsLoading ? 'Atualizando...' : 'Atualizar pagamentos'}</Button></div>
          <div className="commercial-settings-grid" id="commercial-payment-form">
            <label className="field-label">Cliente<select value={paymentRequestId} onChange={e => setPaymentRequestId(e.target.value)}><option value="">Selecione um pedido de autorização</option>{accessRequests.filter(item => item.status !== 'rejected' && item.status !== 'deleted').map(item => <option key={item.id} value={item.id}>{item.full_name} · {item.email}</option>)}</select></label>
            <label className="field-label">Plano<select value={paymentPlan} onChange={e => { const plan = e.target.value as 'monthly' | 'annual' | 'lifetime'; setPaymentPlan(plan); const price = plan === 'monthly' ? monthlyPrice : plan === 'annual' ? annualPrice : lifetimePrice; setPaymentAmount(price); }}><option value="monthly">Mensal (30 dias)</option><option value="annual">Anual (365 dias)</option><option value="lifetime">Vitalício</option></select></label>
            <label className="field-label">Valor recebido (R$)<input type="number" min="0.01" max="999999" step="0.01" value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)} /></label>
            <label className="field-label">Observação (opcional)<select value={paymentNotes} onChange={e => setPaymentNotes(e.target.value)}><option value="">Sem observação</option><option value="Comprovante recebido">Comprovante recebido</option><option value="PIX conferido no banco">PIX conferido no banco</option><option value="Pagamento antecipado">Pagamento antecipado</option><option value="Renovação de plano">Renovação de plano</option><option value="Desconto autorizado pelo administrador">Desconto autorizado pelo administrador</option><option value="Cortesia autorizada pelo administrador">Cortesia autorizada pelo administrador</option></select></label>
          </div>
          <Button onClick={() => void createCommercialPayment()} disabled={commercialPaymentsSaving || accessRequests.length === 0}><Plus size={16}/>{commercialPaymentsSaving ? 'Registrando...' : 'Registrar pagamento pendente'}</Button>
          {commercialPaymentsNotice && <p className="cloud-notice">{commercialPaymentsNotice}</p>}
          {commercialPaymentsError && <p className="cloud-error">{commercialPaymentsError}</p>}
          {commercialPaymentsLoading ? <p className="muted">Carregando pagamentos...</p> : commercialPayments.length === 0 ? <p className="muted">Nenhum pagamento registrado ainda. Atualize a lista depois de executar a migração 012.</p> : commercialPayments.map(payment => <div className="backup-history-item admin-access-request" key={payment.payment_id}><div className="backup-history-info"><strong className="admin-customer-name">{payment.customer_name}</strong><small className="admin-meta admin-email">{payment.customer_email}</small><small className="admin-meta admin-device">{payment.plan_type === 'monthly' ? 'Plano mensal · 30 dias' : payment.plan_type === 'annual' ? 'Plano anual · 365 dias' : 'Plano vitalício'}</small><small className="admin-meta admin-trial-date">R$ {Number(payment.amount).toLocaleString('pt-BR',{minimumFractionDigits:2})} · PIX</small><small className={'admin-meta admin-status admin-status-' + payment.status}>{payment.status === 'pending' ? 'Aguardando confirmação' : payment.status === 'confirmed' ? 'Pagamento confirmado' : 'Cancelado'} · {new Date(payment.created_at).toLocaleString('pt-BR')}</small>{payment.confirmed_at && <small className="admin-meta admin-phone">Confirmado em {new Date(payment.confirmed_at).toLocaleString('pt-BR')}</small>}{payment.notes && <small className="admin-meta admin-message">{payment.notes}</small>}</div>{payment.status === 'pending' && <div className="settings-actions"><Button onClick={() => void confirmCommercialPayment(payment)}>Confirmar pagamento</Button></div>}</div>)}
          <div className="section-heading" style={{ marginTop: 30 }}><div><span className="eyebrow">COMERCIALIZAÇÃO</span><h3>Planos e recebimento por PIX</h3><p className="muted">Configure os preços e a chave PIX. O pagamento continuará sendo conferido manualmente pelo administrador.</p></div><Button variant="secondary" onClick={() => void loadCommercialSettings()} disabled={commercialSettingsLoading}><RefreshCw size={15}/> {commercialSettingsLoading ? 'Carregando...' : 'Carregar dados'}</Button></div>
          <div className="commercial-settings-grid">
            <label className="field-label">Plano mensal (R$)<input type="number" min="0" max="999999" step="0.01" value={monthlyPrice} onChange={e => setMonthlyPrice(e.target.value)} placeholder="Definir depois" /></label>
            <label className="field-label">Plano anual (R$)<input type="number" min="0" max="999999" step="0.01" value={annualPrice} onChange={e => setAnnualPrice(e.target.value)} placeholder="Definir depois" /></label>
            <label className="field-label">Plano vitalício (R$)<input type="number" min="0" max="999999" step="0.01" value={lifetimePrice} onChange={e => setLifetimePrice(e.target.value)} placeholder="Definir depois" /></label>
            <label className="field-label">Tipo da chave PIX<select value={pixKeyType} onChange={e => setPixKeyType(e.target.value)}><option value="">Ainda não cadastrada</option><option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="email">E-mail</option><option value="phone">Celular</option><option value="random">Chave aleatória</option></select></label>
            <label className="field-label">Chave PIX<input value={pixKey} onChange={e => setPixKey(e.target.value)} placeholder="Você poderá cadastrar depois" autoComplete="off" /></label>
            <label className="field-label">Nome do titular da chave<input value={pixReceiverName} onChange={e => setPixReceiverName(e.target.value)} placeholder="Nome que aparece no banco" /></label>
          </div>
          <p className="muted">Os preços podem ficar em branco até você decidir os valores. Esta etapa apenas guarda as configurações: não gera cobrança, não confirma pagamento e não altera automaticamente o acesso dos clientes.</p>
          <Button onClick={() => void saveCommercialSettings()} disabled={commercialSettingsSaving}><CheckCircle2 size={16}/>{commercialSettingsSaving ? 'Salvando...' : 'Salvar configurações comerciais'}</Button>
          {commercialSettingsNotice && <p className="cloud-notice">{commercialSettingsNotice}</p>}
          {commercialSettingsError && <p className="cloud-error">{commercialSettingsError}</p>}

      </section>}
      <section className="panel form-panel cloud-account-panel">
        <span className="eyebrow">CONTA E SINCRONIZAÇÃO</span>
        <div className="cloud-status-line"><Cloud size={21} /><div><h3>{authUser ? 'Conta conectada' : 'Acesse sua biblioteca em outros dispositivos'}</h3><p className="muted">{authUser?.email || 'Crie sua conta ou entre para ativar o backup em nuvem.'}</p></div></div>
        {authLoading ? <p className="muted">Verificando sua sessão...</p> : authUser ? <>
          <div className="cloud-sync-status"><span className={networkOnline && syncReady && !cloudError ? 'cloud-status-dot online' : !networkOnline ? 'cloud-status-dot offline' : 'cloud-status-dot'} />{cloudStatus}</div>
          {cloudError && <p className="cloud-error">{cloudError}</p>}
          <div className="settings-actions"><Button onClick={() => void syncCloudNow()} disabled={!syncReady || !networkOnline}><Cloud size={16} /> Sincronizar agora</Button><Button variant="secondary" onClick={() => { setSyncReady(false); setCloudStatus('Reconectando...'); void supabase.from('user_backups').select('payload').eq('user_id', authUser.id).maybeSingle().then(({data,error}) => { if(error) { setCloudError(error.message); setCloudStatus('Falha ao consultar o backup.'); } else if(data?.payload) { const cloud=data.payload as Record<string,unknown>; lastSyncedCloudPayloadJsonRef.current = JSON.stringify(normalizeCloudPayload(cloud)); setRemoteCloudPayload(null); if(Array.isArray(cloud.messages)) setMessages(cloud.messages as Message[]); if(Array.isArray(cloud.events)) setEvents(cloud.events as AgendaEvent[]); if(Array.isArray(cloud.notes)) setNotes(cloud.notes as Note[]); if(Array.isArray(cloud.verses)) setVerses(cloud.verses as SavedVerse[]); if(Array.isArray(cloud.favoriteVerses)) setFavoriteVerses(cloud.favoriteVerses as BibleFavorite[]); if(Array.isArray(cloud.favoriteFolders)) setFavoriteFolders(cloud.favoriteFolders as string[]); if(Array.isArray(cloud.studies)) setSavedStudies(cloud.studies as StudyRecord[]); setSyncReady(true); setCloudStatus('Biblioteca atualizada da nuvem.'); } else { setSyncReady(true); setCloudStatus('Ainda não existe backup na nuvem.'); } }); }} disabled={!networkOnline || !syncReady || Boolean(localStorage.getItem(CLOUD_PENDING_SYNC_KEY))}><RefreshCw size={16} /> Atualizar agora</Button><Button variant="secondary" onClick={signOutCloud} disabled={authBusy}><LogOut size={16} /> Sair da conta</Button></div>
        </> : <>
          <label className="field-label">E-mail<input type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="seuemail@exemplo.com" /></label>
          <label className="field-label">Senha<div className="password-input-wrap"><input type={showAuthPassword ? "text" : "password"} autoComplete="current-password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" /><button type="button" className="password-visibility-toggle" onClick={() => setShowAuthPassword(value => !value)} aria-label={showAuthPassword ? "Ocultar senha" : "Mostrar senha"} title={showAuthPassword ? "Ocultar senha" : "Mostrar senha"}>{showAuthPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
          <div className="settings-actions"><Button onClick={signInWithEmail} disabled={authBusy}><LockKeyhole size={16} /> Entrar</Button><Button variant="secondary" onClick={signUpWithEmail} disabled={authBusy}><Mail size={16} /> Criar conta</Button></div>
          <button className="text-link" onClick={sendPasswordReset} disabled={authBusy}>Esqueci minha senha</button>
          <button className="text-link" onClick={resendSignupConfirmation} disabled={authBusy}>Reenviar e-mail de confirmação</button>
        </>}
        {authNotice && <><p className="cloud-notice">{authNotice}</p>{!authUser && authNotice.toLocaleLowerCase('pt-BR').includes('confirma') && <button className="text-link" onClick={resendSignupConfirmation} disabled={authBusy}>Reenviar e-mail de confirmação</button>}</>}
        {authError && <p className="cloud-error">{authError}</p>}
        <small className="muted">Seus dados são privados: cada conta só pode acessar seu próprio backup. Use a mesma conta em todos os seus dispositivos.</small>
      </section>
      <section className="panel form-panel"><span className="eyebrow">SEUS DADOS</span><h3>Backup e restauração</h3><p className="muted">Faça uma cópia de segurança dos seus esboços, estudos bíblicos, agenda, anotações e referências. Guarde o arquivo em um local seguro.</p><div className="settings-actions"><Button onClick={exportBackup}><Download size={17} /> Exportar backup</Button><label className="button button-secondary file-button"><Upload size={17} /> Restaurar backup<input type="file" accept="application/json,.json" onChange={importBackup} /></label></div></section>
      {authUser && <section className="panel form-panel backup-history-panel">
        <div className="section-heading"><div><span className="eyebrow">PROTEÇÃO DOS SEUS DADOS</span><h3>Histórico de versões</h3><p className="muted">Guardamos versões anteriores antes de alterações e uma cópia diária quando você abre o aplicativo. Até 30 versões são mantidas.</p></div><Button variant="secondary" onClick={() => void refreshBackupHistory()} disabled={historyLoading}><RefreshCw size={15} /> Atualizar</Button></div>
        {historyLoading ? <p className="muted">Carregando histórico...</p> : backupHistory.length === 0 ? <p className="muted">Ainda não há versões anteriores. Uma cópia diária será criada quando houver um backup salvo na nuvem.</p> : <div className="backup-history-list">
          {backupHistory.map(version => <div className="backup-history-item" key={version.id}>
            <div className="backup-history-info"><strong>{version.snapshot_reason}</strong><small>{new Date(version.created_at).toLocaleString('pt-BR')}</small><small><strong>Títulos dos temas:</strong> {getBackupVersionTitles(version.payload).length ? getBackupVersionTitles(version.payload).join(' · ') : 'Nenhum título registrado nesta versão'}</small><small>{Array.isArray(version.payload.messages) ? version.payload.messages.length : 0} mensagens · {Array.isArray(version.payload.studies) ? version.payload.studies.length : 0} estudos</small></div>
            <Button variant="secondary" onClick={() => void restoreBackupVersion(version)} disabled={restoringBackupId !== null}>{restoringBackupId === version.id ? 'Restaurando...' : 'Restaurar'}</Button>
          </div>)}
        </div>}
        {historyError && <p className="cloud-error">{historyError}</p>}
      </section>}
      <section className="panel form-panel"><span className="eyebrow">DISPONIBILIDADE</span><h3>Instalar no seu dispositivo</h3><p className="muted">No Android e Windows, use a opção de instalar aplicativo no navegador. No iPhone e iPad, abra no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.</p><div className="platform-tags"><span>Android</span><span>iPhone e iPad</span><span>Tablet</span><span>Windows</span></div></section>
      <section className="panel form-panel"><span className="eyebrow">EVOLUÇÃO DO APLICATIVO</span><h3>Recursos disponíveis e próximos passos</h3><ul className="roadmap-list"><li><CheckCircle2 size={17} /> Biblioteca pessoal e editor de mensagens</li><li><CheckCircle2 size={17} /> Modo pregação com cronômetro e apresentação</li><li><CheckCircle2 size={17} /> Agenda, anotações, favoritos e backup</li><li><CheckCircle2 size={17} /> Leitor bíblico, navegação e busca de referências</li><li><CheckCircle2 size={17} /> Pesquisa textual em toda a Bíblia (BLIVRE)</li><li><CheckCircle2 size={17} /> Biblioteca temática de estudos e criação de esboços</li><li><CheckCircle2 size={17} /> Roteiro de estudo com ChatGPT</li><li><Clock3 size={17} /> Licenças e integração das seis edições bíblicas escolhidas</li><li><Clock3 size={17} /> Assistente de IA conectado dentro do aplicativo</li><li><Clock3 size={17} /> Sincronização em nuvem e projeção remota por QR Code</li></ul></section>
      <p className="muted tiny">Meu Púlpito · Versão inicial de desenvolvimento · Seus dados ficam salvos neste navegador.</p>
    </div>;
  }

  if (projectorDisplayMode) return renderProjectorDisplay();

  if (authLoading || (authUser && accessApprovalStatus === 'checking')) {
    return <main className="auth-gate"><section className="panel form-panel"><h2>Meu Púlpito</h2><p className="muted">Verificando sua autorização de acesso...</p></section></main>;
  }
  if (recoveryMode) {
    return <main className="auth-gate"><section className="panel form-panel">
      <div className="brand"><div className="brand-icon"><BookOpen size={24}/></div><div><strong>Meu Púlpito</strong><small>RECUPERAÇÃO DE SENHA</small></div></div>
      <h2>Crie uma nova senha</h2><p className="muted">Digite sua nova senha para recuperar o acesso à sua conta.</p>
      <label className="field-label">Nova senha<div className="password-input-wrap"><input type={showNewPassword ? "text" : "password"} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="Mínimo de 8 caracteres"/><button type="button" className="password-visibility-toggle" onClick={() => setShowNewPassword(value => !value)} aria-label={showNewPassword ? "Ocultar senha" : "Mostrar senha"} title={showNewPassword ? "Ocultar senha" : "Mostrar senha"}>{showNewPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
      <Button onClick={()=>void saveNewPassword()} disabled={authBusy}>{authBusy?'Salvando...':'Salvar nova senha'}</Button>
      {authNotice && <p className="cloud-notice">{authNotice}</p>}{authError && <p className="cloud-error">{authError}</p>}
    </section></main>;
  }
  if (!authUser || (authUser.email?.toLowerCase() !== ADMIN_EMAIL && accessApprovalStatus !== 'approved')) {
    const gateMessage = !authUser ? 'Para utilizar o Meu Púlpito, solicite autorização e entre com sua conta.' : accessApprovalStatus === 'pending' ? 'Sua solicitação está aguardando a aprovação do administrador.' : accessApprovalStatus === 'rejected' ? 'Sua solicitação não foi aprovada. Entre em contato com o administrador.' : accessApprovalStatus === 'suspended' ? 'Seu acesso está temporariamente suspenso. Entre em contato com o administrador.' : accessApprovalStatus === 'deleted' ? 'Seu acesso foi removido pelo administrador. Entre em contato para solicitar nova autorização.' : accessApprovalStatus === 'error' ? 'Não foi possível verificar sua autorização. Tente novamente mais tarde.' : 'Não encontramos uma solicitação aprovada para este e-mail. Envie seu pedido abaixo.';
    return <main className="auth-gate"><section className="panel form-panel">
      <div className="brand"><div className="brand-icon"><BookOpen size={24}/></div><div><strong>Meu Púlpito</strong><small>PREPARAÇÃO E PALAVRA</small></div></div>
      <h2>Acesso mediante autorização</h2><p className="muted">{gateMessage}</p>
      {accessApprovalStatus === 'suspended' && <div className="cloud-error" role="alert"><strong>ACESSO SUSPENSO</strong><p>Sua autorização de uso do Meu Púlpito foi suspensa temporariamente pelo administrador.</p><p>Para solicitar esclarecimentos ou verificar a possibilidade de reativação, entre em contato com o administrador:</p><a href="mailto:ade1000r2010@gmail.com">ade1000r2010@gmail.com</a></div>}
      <label className="field-label">Nome completo<input value={accessName} onChange={e=>setAccessName(e.target.value)} placeholder="Seu nome"/></label>
      <label className="field-label">E-mail para autorização<input type="email" value={accessEmail} onChange={e=>setAccessEmail(e.target.value)} placeholder="seuemail@exemplo.com"/></label>
      <label className="field-label">Celular / WhatsApp (obrigatório)<input type="tel" autoComplete="tel" inputMode="tel" value={accessPhone} onChange={e=>setAccessPhone(e.target.value)} placeholder="(11) 99999-9999" required/></label>
      <label className="field-label">Qual dispositivo você pretende utilizar?<select value={accessDevice} onChange={e=>setAccessDevice(e.target.value)}><option value="">Selecione</option><option>Android (celular)</option><option>iPhone (celular)</option><option>Tablet</option><option>Windows / PC</option><option>Mais de um dispositivo</option></select><small className="muted">Você poderá acessar o MEU PÚLPITO em outros dispositivos compatíveis. Esta informação serve apenas para conhecermos sua preferência de uso.</small></label>
      <label className="field-label">Mensagem (opcional)<textarea rows={3} value={accessMessage} onChange={e=>setAccessMessage(e.target.value)} placeholder="Conte como pretende utilizar o aplicativo."/></label>
      <Button onClick={()=>void submitAccessRequest()} disabled={accessSending}><Mail size={16}/>{accessSending?'Enviando...':'Solicitar autorização'}</Button>
      {accessNotice && <p className="cloud-notice">{accessNotice}</p>}{accessError && <p className="cloud-error">{accessError}</p>}
      <hr/>
      <h3>Já tem uma conta?</h3>
      <label className="field-label">E-mail da conta<input type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="seuemail@exemplo.com"/></label>
      <label className="field-label">Senha<div className="password-input-wrap"><input type={showAuthPassword ? "text" : "password"} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="Sua senha"/><button type="button" className="password-visibility-toggle" onClick={() => setShowAuthPassword(value => !value)} aria-label={showAuthPassword ? "Ocultar senha" : "Mostrar senha"} title={showAuthPassword ? "Ocultar senha" : "Mostrar senha"}>{showAuthPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
      <div className="settings-actions"><Button onClick={signInWithEmail} disabled={authBusy}>Entrar</Button><Button variant="secondary" onClick={signUpWithEmail} disabled={authBusy}>Criar conta</Button></div>
      <button className="text-link" onClick={()=>void sendPasswordReset()} disabled={authBusy}>Esqueci minha senha</button>
      {authNotice && <p className="cloud-notice">{authNotice}</p>}{authError && <p className="cloud-error">{authError}</p>}
      <small className="muted">Acesso liberado somente após aprovação do administrador.</small>
    </section></main>;
  }

  return <div className="app-shell" data-theme={appTheme}>
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><BookOpen size={24} /></div><div><strong>Meu Púlpito</strong><small>PREPARAÇÃO E PALAVRA</small></div></div>
      <div className="sidebar-label">MENU PRINCIPAL</div>
      <nav>{navItems.map(item => <button key={item.id} className={'nav-item ' + (page === item.id || (page === 'editor' && item.id === 'messages') ? 'active' : '')} onClick={() => navigateToPage(item.id)}>{item.icon}<span>{item.label}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="offline-indicator"><span /> Disponível neste dispositivo</div></div>
      <div className="sidebar-quote">“Tudo seja feito com decência e ordem.”<small>1 Coríntios 14:40</small></div>
    </aside>
    <main className="main-area">
      <header className={'topbar' + (page === 'preach' ? ' topbar-preach' : page === 'bible' ? ' topbar-bible' : '')}>
        <div className="topbar-standard">
          <div><span className="eyebrow">MEU ESPAÇO</span><h1>{pageTitle[page]}</h1></div>
          <div className="topbar-actions"><button type="button" className="topbar-utility-button" onClick={() => setAppTheme(value => value === 'dark' ? 'light' : 'dark')} aria-label={appTheme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'} title={appTheme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}>{appTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}<span>{appTheme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span></button><div className="profile-chip"><span className="profile-avatar">{accountInitials}</span><span className="profile-chip-name">{accountName}</span></div>{page !== 'editor' && page !== 'preach' && page !== 'slides' && <Button onClick={openNewMessage}><Plus size={17} /> Nova mensagem</Button>}</div>
        </div>
        {page === 'preach' && <div className={'topbar-preach-timer ' + timerTone + (preachVisualAlerts && timerRunning && secondsLeft > 0 && secondsLeft <= 300 ? ' is-alert' : '')}>
          <div className="topbar-preach-readout"><span>TEMPO RESTANTE</span><strong>{timerLabel}</strong></div>
          <select className="topbar-preach-duration" aria-label="Duração do cronômetro" value={duration} onChange={e => resetTimer(Number(e.target.value))}>
            <option value={5}>5 min</option><option value={10}>10 min</option><option value={15}>15 min</option><option value={20}>20 min</option><option value={25}>25 min</option><option value={30}>30 min</option><option value={40}>40 min</option><option value={45}>45 min</option><option value={60}>60 min</option>
          </select>
          <div className="topbar-preach-actions">
            <Button onClick={() => setTimerRunning(value => !value)} disabled={secondsLeft===0}>{timerRunning ? <Pause size={14} /> : <Play size={14} />}{timerRunning ? 'Pausar' : 'Iniciar'}</Button>
            <Button variant="secondary" onClick={() => resetTimer()}><RotateCcw size={14} /> Zerar</Button>
          </div>
        </div>}
      </header>
      {remoteCloudPayload && <section className="draft-recovery-banner cloud-conflict-banner" role="alert" aria-live="assertive">
        <div className="draft-recovery-copy">
          <span>ATUALIZAÇÃO EM OUTRO DISPOSITIVO</span>
          <strong>Há uma versão mais recente da sua biblioteca</strong>
          <p>Para proteger suas alterações, a sincronização automática foi pausada até você escolher qual versão manter.</p>
        </div>
        <div className="draft-recovery-actions">
          <Button onClick={loadRemoteCloudVersion}>Carregar versão recebida</Button>
          <Button variant="secondary" onClick={() => void keepLocalCloudVersion()} disabled={!networkOnline}>Manter esta versão</Button>
        </div>
      </section>}
      {recoveredDraft && page !== 'editor' && <section className="draft-recovery-banner" role="status" aria-live="polite">
        <div className="draft-recovery-copy">
          <span>RASCUNHO RECUPERADO</span>
          <strong>{recoveredDraft.title.trim() || 'Mensagem em preparação'}</strong>
          <p>Encontramos uma mensagem que não foi salva na biblioteca. A cópia automática está neste aparelho.</p>
        </div>
        <div className="draft-recovery-actions">
          <Button onClick={() => { setDraft({ ...recoveredDraft, topics: recoveredDraft.topics.map(topic => ({ ...topic })) }); setDraftSaveStatus('saved'); setRecoveredDraft(null); setPage('editor'); }}>Continuar rascunho</Button>
          <Button variant="secondary" onClick={() => { try { localStorage.removeItem(DRAFT_RECOVERY_KEY); } catch { /* a cópia deixa de ser oferecida nesta sessão */ } setRecoveredDraft(null); }}>Descartar</Button>
        </div>
      </section>}
      <div className="page-content">
        {page === 'home' && renderHome()}
        {page === 'dashboard' && renderDashboard()}
        {page === 'messages' && renderMessages()}
        {page === 'editor' && renderEditor()}
        {page === 'preach' && renderPreach()}
        {page === 'slides' && renderSlides()}
        {page === 'bible' && renderBible()}
        {page === 'favorites' && renderFavorites()}
        {page === 'artstudio' && renderArtStudio()}
        {page === 'studies' && renderStudies()}
        {page === 'agenda' && renderAgenda()}
      {page === 'history' && renderHistory()}
        {page === 'notes' && renderNotes()}
        {page === 'settings' && renderSettings()}
        {page === 'exports' && renderExports()}
      </div>
      <footer className="mobile-nav">{navItems.filter(item => ['home','messages','bible','favorites','artstudio','studies','agenda','notes','settings','exports'].includes(item.id)).map(item => <button key={item.id} className={page === item.id ? 'mobile-active' : ''} onClick={() => navigateToPage(item.id)}>{item.icon}<small>{item.label === 'Minhas mensagens' ? 'Mensagens' : item.label === 'Bíblia e referências' ? 'Bíblia' : item.label === 'Estudos bíblicos' ? 'Estudos' : item.label === 'Versículos favoritos' ? 'Favoritos' : item.label === 'Artes para pregação' ? 'Artes' : item.label === 'Exportações' ? 'Exportar' : item.label}</small></button>)}</footer>
    </main>
  </div>;
}

function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><strong>{title}</strong><p>{text}</p></div>;
}
