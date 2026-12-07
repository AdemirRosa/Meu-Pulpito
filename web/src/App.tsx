import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { User as SupabaseUser } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import {
  ArrowLeft, BookMarked, BookOpen, CalendarDays, CheckCircle2, ChevronLeft,
  ChevronRight, Clock3, Download, FileText, Home, Library, Lightbulb,
  MonitorPlay, NotebookPen, Pause, Play, Plus, Presentation, RotateCcw,
  Search, Settings, MoreHorizontal, Trash2, Upload, X, Star, Copy, GraduationCap, Sparkles, Cloud, LogOut, Mail, LockKeyhole, RefreshCw, Printer, MessageCircle
} from 'lucide-react';

const ADMIN_EMAIL = 'ade1000r2010@gmail.com';
const ADMIN_USER_ID = 'ae970030-1d26-4f48-b2bd-c8464589d7b3';

type AccessRequest = { id: number; full_name: string; email: string; device: string; message: string; status: 'pending' | 'approved' | 'rejected' | 'suspended'; created_at: string; reviewed_at?: string | null };

type Page = 'home' | 'dashboard' | 'messages' | 'editor' | 'bible' | 'favorites' | 'artstudio' | 'studies' | 'agenda' | 'notes' | 'history' | 'settings' | 'preach' | 'slides' | 'exports';
type Topic = { id: string; title: string; verse: string; explanation: string; application: string; illustration: string };
type Message = {
  id: string; title: string; reference: string; date: string; category: string; folder?: string;
  introduction: string; topics: Topic[]; conclusion: string; notes: string; updatedAt: string;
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
type BackupVersion = { id: number; created_at: string; snapshot_reason: string; payload: Record<string, unknown> };
type LocalMessageSnapshot = { id: string; savedAt: string; messages: Message[] };
type PendingCloudSync = { userId: string; payload: Record<string, unknown>; baseUpdatedAt: string | null; queuedAt: string };
type CloudSyncMeta = { userId: string; updatedAt: string };
type CachedAccessApproval = { userId: string; email: string; status: 'approved' | 'pending' | 'rejected' | 'suspended' | 'missing'; checkedAt: string };
type CloudWriteResult = { status: 'saved'; updatedAt: string } | { status: 'offline' } | { status: 'conflict' } | { status: 'error'; message: string };
type StudyRecord = {
  id: string; title: string; theme: string; reference: string; method: string; audience: string;
  objective: string; context: string; observations: string; interpretation: string;
  application: string; conclusion: string; aiResponse: string; updatedAt: string;
};

const KEYS = { messages: 'meu-pulpito-messages-v1', draft: 'meu-pulpito-unsaved-draft-v1', events: 'meu-pulpito-events-v1', notes: 'meu-pulpito-notes-v1', verses: 'meu-pulpito-verses-v1', favorites: 'meu-pulpito-bible-favorites-v1', studies: 'meu-pulpito-studies-v1' };
const LOCAL_MESSAGE_HISTORY_KEY = 'meu-pulpito-message-history-v1';
const PENDING_CLOUD_SYNC_PREFIX = 'meu-pulpito-pending-cloud-sync-v1:';
const CLOUD_SYNC_META_PREFIX = 'meu-pulpito-cloud-sync-meta-v1:';
const ACCESS_APPROVAL_CACHE_PREFIX = 'meu-pulpito-access-approval-v1:';
function loadCachedAccessApproval(userId: string, email: string): CachedAccessApproval | null {
  try {
    const raw = localStorage.getItem(ACCESS_APPROVAL_CACHE_PREFIX + userId);
    if (!raw) return null;
    const value = JSON.parse(raw) as CachedAccessApproval;
    return value?.userId === userId && value.email === email ? value : null;
  } catch { return null; }
}
function saveCachedAccessApproval(userId: string, email: string, status: CachedAccessApproval['status']) {
  try { localStorage.setItem(ACCESS_APPROVAL_CACHE_PREFIX + userId, JSON.stringify({ userId, email, status, checkedAt: new Date().toISOString() } satisfies CachedAccessApproval)); }
  catch { /* o acesso online continua funcionando mesmo sem cache local */ }
}
function loadPendingCloudSync(userId: string): PendingCloudSync | null {
  try {
    const raw = localStorage.getItem(PENDING_CLOUD_SYNC_PREFIX + userId);
    if (!raw) return null;
    const value = JSON.parse(raw) as PendingCloudSync;
    return value?.userId === userId && value.payload && typeof value.payload === 'object' ? value : null;
  } catch { return null; }
}
function queuePendingCloudSync(userId: string, payload: Record<string, unknown>) {
  const existing = loadPendingCloudSync(userId);
  const meta = loadCloudSyncMeta(userId);
  const pending: PendingCloudSync = { userId, payload, baseUpdatedAt: existing ? existing.baseUpdatedAt : (meta?.updatedAt ?? null), queuedAt: existing?.queuedAt || new Date().toISOString() };
  try { localStorage.setItem(PENDING_CLOUD_SYNC_PREFIX + userId, JSON.stringify(pending)); return true; }
  catch { return false; }
}
function clearPendingCloudSync(userId: string) {
  try { localStorage.removeItem(PENDING_CLOUD_SYNC_PREFIX + userId); } catch { /* mantém a cópia local principal */ }
}
function loadCloudSyncMeta(userId: string): CloudSyncMeta | null {
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_META_PREFIX + userId);
    if (!raw) return null;
    const value = JSON.parse(raw) as CloudSyncMeta;
    return value?.userId === userId && typeof value.updatedAt === 'string' ? value : null;
  } catch { return null; }
}
function saveCloudSyncMeta(userId: string, updatedAt: string) {
  try { localStorage.setItem(CLOUD_SYNC_META_PREFIX + userId, JSON.stringify({ userId, updatedAt } satisfies CloudSyncMeta)); }
  catch { /* a sincronização continua; a próxima abertura fará nova conferência */ }
}
const BIBLE_API = 'https://api.midvash.com/v1';
const LOCAL_BIBLE_VERSION_IDS = ['onbv', 'jfaal', 'ntbbr', 'bpm', 'blpt'] as const;
const LOCAL_BIBLE_CACHE_NAME = 'meu-pulpito-biblias-locais';
const API_BIBLE_CACHE_NAME = 'meu-pulpito-bible-content';
const BIBLE_BOOKS_API_URL = BIBLE_API + '/books';
function isLocalBibleVersion(versionId: string) { return (LOCAL_BIBLE_VERSION_IDS as readonly string[]).includes(versionId); }
function localBibleAssetUrl(versionId: string) { return new URL(import.meta.env.BASE_URL + 'data/' + encodeURIComponent(versionId) + '.json', window.location.origin).toString(); }
function apiBibleChapterUrl(versionId: string, bookSlug: string, chapter: number) { return BIBLE_API + '/' + encodeURIComponent(versionId) + '/' + encodeURIComponent(bookSlug) + '/' + chapter + '?locale=pt-br'; }
const OPEN_BIBLE_VERSIONS = [
  { id: 'alm1911', label: 'Almeida 1911', short: 'ALM1911', testament: 'both', books: 66, chapters: 1189, license: 'Domínio público', source: 'https://api.midvash.com/v1/versions/alm1911', description: 'Edição histórica de João Ferreira de Almeida, com grafia da época.' },
  { id: 'almeida-livre', label: 'Bíblia Livre (Almeida 1819)', short: 'BL', testament: 'both', books: 66, chapters: 1189, license: 'CC BY 4.0 Brasil', source: 'https://api.midvash.com/v1/versions/almeida-livre', description: 'Atualizada a partir da tradução de 1819; exige atribuição.' },
  { id: 'blpt', label: 'Bíblia Livre Para Todos', short: 'BLPT', testament: 'new', books: 27, chapters: 260, license: 'CC BY-SA 4.0', source: 'https://ebible.org/find/details.php?id=porblt', description: 'Somente Novo Testamento; tradução do Free Bible Version com consulta ao hebraico e grego.' },
  { id: 'bpm', label: 'Bíblia Portuguesa Mundial', short: 'BPM', testament: 'both', books: 66, chapters: 1189, license: 'Domínio público', source: 'https://ebible.org/Scriptures/details.php?id=porbrbsl', description: 'Tradução em português disponibilizada pelo eBible.org.' },
  { id: 'jfaal', label: 'João Ferreira de Almeida Atualizada Livre', short: 'JFAAL', testament: 'both', books: 66, chapters: 1189, license: 'CC BY 3.0 Brasil', source: 'https://github.com/BibliaJFAAL/JFAAL', description: 'Texto atualizado a partir da Almeida 1911; a documentação informa uso de IA na atualização.' },
  { id: 'nva', label: 'Bíblia Nova Versão de Acesso Livre', short: 'NVA', testament: 'both', books: 66, chapters: 1189, license: 'CC BY-SA 4.0', source: 'https://api.midvash.com/v1/versions/nva', description: 'Tradução baseada na Unlocked Literal Bible.' },
  { id: 'onbv', label: 'Biblica® Open Nova Bíblia Viva 2007', short: 'ONBV', testament: 'both', books: 66, chapters: 1189, license: 'CC BY-SA 4.0', source: 'https://open.bible/bibles/biblica-open-nova-b%C3%ADblia-viva-2007', description: 'Edição aberta da Biblica, distinta da edição comercial NBV.' },
  { id: 'tft', label: 'A Bíblia Sagrada, Tradução para Tradutores', short: 'TFT', testament: 'new', books: 27, chapters: 260, license: 'CC BY-SA 4.0', source: 'https://ebible.org/portft/about.html', description: 'Somente Novo Testamento; tradução de Ellis W. Deibler Jr.' },
  { id: 'ntbbr', label: 'Nova Tradução BibliaTodo', short: 'NTB-BR', testament: 'both', books: 66, chapters: 1189, license: 'Licença gratuita de uso e distribuição', source: 'https://www.bibliatodo.org/pt/ntb-br/', description: 'Bíblia completa em português brasileiro; preservar a redação e incluir a atribuição oficial da BibliaTodo Bible Society.' },
  { id: 'bpm', label: 'Bíblia Portuguesa Mundial', short: 'BPM', testament: 'both', books: 66, chapters: 1189, license: 'Domínio público', source: 'https://ebible.org/Scriptures/details.php?id=porbrbsl', description: 'Tradução em português brasileiro ainda em revisão; texto de domínio público.' },
  { id: 'blpt', label: 'Biblia Livre Para Todos', short: 'BLPT', testament: 'new', books: 27, chapters: 260, license: 'CC BY-SA 4.0', source: 'https://ebible.org/find/details.php?id=porblt', description: 'Somente Novo Testamento; Free Bible Ministry, Inc.' }
] as const;
const PENDING_BIBLE_VERSIONS = [
  { id: 'nt-a1819a', label: 'Novo Testamento Almeida 1819 Atualizada', short: 'NT-A1819A', books: 27, coverage: 'Somente Novo Testamento', license: 'CC BY-NC-ND 3.0', source: 'https://sites.google.com/site/ntalmeida1819a/', status: 'Leitura pública; redistribuição e adaptação não autorizadas sem permissão específica', description: 'Edição com somente os 27 livros do Novo Testamento. Está catalogada para transparência, mas não será copiada nem convertida para o leitor enquanto a licença não permitir.' }
] as const;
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
function loadData<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; }
  catch { return fallback; }
}
const LAST_PAGE_KEY = 'meu-pulpito-last-page-v1';
const ACTIVE_MESSAGE_KEY = 'meu-pulpito-active-message-v1';
const PREACH_SECTION_KEY = 'meu-pulpito-preach-section-v1';
const PREACH_DURATION_KEY = 'meu-pulpito-preach-duration-v1';
const PREACH_SECONDS_KEY = 'meu-pulpito-preach-seconds-v1';
const SLIDE_INDEX_KEY = 'meu-pulpito-slide-index-v1';
function loadLastPage(): Page {
  const savedPage = loadData<Page | null>(LAST_PAGE_KEY, null);
  const draft = loadData<Message | null>(KEYS.draft, null);
  const validPages: Page[] = ['home', 'dashboard', 'messages', 'editor', 'bible', 'favorites', 'artstudio', 'studies', 'agenda', 'notes', 'history', 'settings', 'preach', 'slides', 'exports'];
  if (!savedPage || !validPages.includes(savedPage)) return draft ? 'editor' : 'home';
  if (savedPage === 'editor' && !draft) return 'messages';
  if (savedPage === 'preach' || savedPage === 'slides') {
    const activeId = loadData<string>(ACTIVE_MESSAGE_KEY, '');
    const localMessages = loadData<Message[]>(KEYS.messages, []);
    if (!activeId || (localMessages.length > 0 && !localMessages.some(message => message.id === activeId))) return 'messages';
  }
  return savedPage;
}
function persistMessagesLocally(messages: Message[]) {
  const serialized = JSON.stringify(messages);
  const current = localStorage.getItem(KEYS.messages);
  if (current && current !== serialized) {
    try {
      const previous = JSON.parse(current) as Message[];
      if (Array.isArray(previous) && previous.length) {
        const history = loadData<LocalMessageSnapshot[]>(LOCAL_MESSAGE_HISTORY_KEY, []);
        const snapshot: LocalMessageSnapshot = { id: makeId(), savedAt: new Date().toISOString(), messages: previous };
        const nextHistory = [snapshot, ...history].slice(0, 3);
        try {
          localStorage.setItem(LOCAL_MESSAGE_HISTORY_KEY, JSON.stringify(nextHistory));
        } catch {
          try { localStorage.setItem(LOCAL_MESSAGE_HISTORY_KEY, JSON.stringify(nextHistory.slice(0, 1))); } catch { /* mantém o salvamento principal */ }
        }
      }
    } catch { /* ignora uma cópia anterior inválida e preserva o salvamento atual */ }
  }
  localStorage.setItem(KEYS.messages, serialized);
}

function mergeMessages(localMessages: Message[], cloudMessages: Message[]) {
  const byId = new Map<string, Message>();
  const timestamp = (item: Message) => {
    const value = Date.parse(item.updatedAt || item.date || '');
    return Number.isFinite(value) ? value : 0;
  };
  cloudMessages.forEach(item => byId.set(item.id, item));
  localMessages.forEach(item => {
    const cloudItem = byId.get(item.id);
    if (!cloudItem || timestamp(item) > timestamp(cloudItem)) byId.set(item.id, item);
  });
  return Array.from(byId.values()).sort((a, b) => timestamp(b) - timestamp(a));
}

function hasNewerLocalMessages(localMessages: Message[], cloudMessages: Message[]) {
  const cloudById = new Map(cloudMessages.map(item => [item.id, item]));
  return localMessages.some(item => {
    const cloudItem = cloudById.get(item.id);
    if (!cloudItem) return true;
    const localTime = Date.parse(item.updatedAt || item.date || '') || 0;
    const cloudTime = Date.parse(cloudItem.updatedAt || cloudItem.date || '') || 0;
    return localTime > cloudTime;
  });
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
  { id: 'favorites', label: 'Versículos favoritos', icon: <Star size={19} /> },
  { id: 'artstudio', label: 'Artes para pregação', icon: <Sparkles size={19} /> },
  { id: 'studies', label: 'Estudos bíblicos', icon: <GraduationCap size={19} /> },
  { id: 'agenda', label: 'Agenda', icon: <CalendarDays size={19} /> },
  { id: 'history', label: 'Histórico de pregações', icon: <BookMarked size={19} /> },
  { id: 'notes', label: 'Anotações', icon: <NotebookPen size={19} /> },

];

const mobilePrimaryNavIds: Page[] = ['home', 'messages', 'bible', 'studies', 'agenda'];

export default function App() {
  const [page, setPage] = useState<Page>(() => loadLastPage());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [appTheme, setAppTheme] = useState<'dark' | 'light'>(() => localStorage.getItem('meu-pulpito-theme-v1') === 'light' ? 'light' : 'dark');
  const preachAccent = 'red';
  const [preachVibration, setPreachVibration] = useState(() => localStorage.getItem('meu-pulpito-preach-vibration-v1') !== 'false');
  const [preachVisualAlerts, setPreachVisualAlerts] = useState(() => localStorage.getItem('meu-pulpito-preach-visual-alerts-v1') !== 'false');
  const [clockNow, setClockNow] = useState(() => new Date());
  const [firedTimerAlerts, setFiredTimerAlerts] = useState<number[]>([]);
  const [authUser, setAuthUser] = useState<SupabaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authError, setAuthError] = useState('');
  const [accessName, setAccessName] = useState('');
  const [accessEmail, setAccessEmail] = useState('');
  const [accessDevice, setAccessDevice] = useState('');
  const [accessMessage, setAccessMessage] = useState('');
  const [accessSending, setAccessSending] = useState(false);
  const [accessNotice, setAccessNotice] = useState('');
  const [accessError, setAccessError] = useState('');
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessApprovalStatus, setAccessApprovalStatus] = useState<'checking' | 'approved' | 'pending' | 'rejected' | 'suspended' | 'missing' | 'error'>('checking');
  const [syncReady, setSyncReady] = useState(false);
  const [cloudStatus, setCloudStatus] = useState('Entre na sua conta para ativar a sincronização.');
  const [cloudError, setCloudError] = useState('');
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
  const [syncConflict, setSyncConflict] = useState(false);
  const [syncRetryCount, setSyncRetryCount] = useState(0);
  const [backupHistory, setBackupHistory] = useState<BackupVersion[]>([]);
  const [localMessageHistory, setLocalMessageHistory] = useState<LocalMessageSnapshot[]>(() => loadData(LOCAL_MESSAGE_HISTORY_KEY, []));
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
  const [readerVersion, setReaderVersion] = useState<string>(() => loadData('meu-pulpito-reader-version-v1', 'almeida-livre'));
  const [readerNightMode, setReaderNightMode] = useState(() => loadData('meu-pulpito-reader-night-v1', false));
  const [readerFontSize, setReaderFontSize] = useState(() => loadData('meu-pulpito-reader-font-v1', 18));
  const [markedBibleVerses, setMarkedBibleVerses] = useState<string[]>(() => loadData('meu-pulpito-marked-verses-v1', []));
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
  const [blptData, setBlptData] = useState<LocalBibleData | null>(null);
  const [blptLoading, setBlptLoading] = useState(false);
  const [blptError, setBlptError] = useState('');
  const [bibleBooks, setBibleBooks] = useState<BibleBook[]>([]);
  const [booksLoaded, setBooksLoaded] = useState(false);
  const [booksLoading, setBooksLoading] = useState(false);
  const [booksError, setBooksError] = useState('');
  const [selectedBookSlug, setSelectedBookSlug] = useState('genesis');
  const [selectedChapter, setSelectedChapter] = useState(1);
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
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareVersion, setCompareVersion] = useState('onbv');
  const [compareData, setCompareData] = useState<BiblePassageData | null>(null);
  const [compareMeta, setCompareMeta] = useState<BiblePassageMeta | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState('');
  const [offlineBibleStatus, setOfflineBibleStatus] = useState<'checking' | 'ready' | 'missing' | 'preparing' | 'error'>('checking');
  const [offlineBibleMessage, setOfflineBibleMessage] = useState('Verificando disponibilidade offline...');
  const [favoriteVerses, setFavoriteVerses] = useState<BibleFavorite[]>(() => loadData(KEYS.favorites, []));
  const [favoriteFolders, setFavoriteFolders] = useState<string[]>(() => loadData('meu-pulpito-favorite-folders-v1', ['Geral', 'Pregações', 'Fé', 'Família', 'Oração', 'Salvação']));
  const [activeFavoriteFolder, setActiveFavoriteFolder] = useState('Todas');
  const [newFavoriteFolder, setNewFavoriteFolder] = useState('');
  const [shareFavoriteId, setShareFavoriteId] = useState('');
  const [shareChurchName, setShareChurchName] = useState('');
  const [shareTheme, setShareTheme] = useState('oliva');
  const [shareImageData, setShareImageData] = useState('');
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
  const [draft, setDraft] = useState<Message | null>(() => loadData<Message | null>(KEYS.draft, null));
  const [draftVerseText, setDraftVerseText] = useState('');
  const [draftVerseStatus, setDraftVerseStatus] = useState('');
  const [draftVerseLoading, setDraftVerseLoading] = useState(false);
  const [draftVerseLoadedReference, setDraftVerseLoadedReference] = useState('');
  const [activeMessageId, setActiveMessageId] = useState(() => loadData(ACTIVE_MESSAGE_KEY, ''));
  const [search, setSearch] = useState('');
  const [duration, setDuration] = useState(() => loadData(PREACH_DURATION_KEY, 30));
  const [secondsLeft, setSecondsLeft] = useState(() => loadData(PREACH_SECONDS_KEY, 30 * 60));
  const [timerRunning, setTimerRunning] = useState(false);
  const [sectionIndex, setSectionIndex] = useState(() => loadData(PREACH_SECTION_KEY, 0));
  const [preachFontSize, setPreachFontSize] = useState(30);
  const [preachFocusMode, setPreachFocusMode] = useState(false);
  const [slideIndex, setSlideIndex] = useState(() => loadData(SLIDE_INDEX_KEY, 0));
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

  useEffect(() => { localStorage.setItem('meu-pulpito-theme-v1', appTheme); }, [appTheme]);
  useEffect(() => { try { localStorage.setItem(LAST_PAGE_KEY, JSON.stringify(page)); } catch { /* mantém a navegação atual */ } }, [page]);
  useEffect(() => { try { localStorage.setItem(ACTIVE_MESSAGE_KEY, JSON.stringify(activeMessageId)); } catch { /* mantém a mensagem atual */ } }, [activeMessageId]);
  useEffect(() => { try { localStorage.setItem(PREACH_SECTION_KEY, JSON.stringify(sectionIndex)); } catch { /* mantém a seção atual */ } }, [sectionIndex]);
  useEffect(() => { try { localStorage.setItem(PREACH_DURATION_KEY, JSON.stringify(duration)); } catch { /* mantém a duração atual */ } }, [duration]);
  useEffect(() => { try { localStorage.setItem(PREACH_SECONDS_KEY, JSON.stringify(secondsLeft)); } catch { /* mantém o cronômetro atual */ } }, [secondsLeft]);
  useEffect(() => { try { localStorage.setItem(SLIDE_INDEX_KEY, JSON.stringify(slideIndex)); } catch { /* mantém o slide atual */ } }, [slideIndex]);
  useEffect(() => { localStorage.setItem('meu-pulpito-preach-vibration-v1', String(preachVibration)); }, [preachVibration]);
  useEffect(() => { localStorage.setItem('meu-pulpito-preach-visual-alerts-v1', String(preachVisualAlerts)); }, [preachVisualAlerts]);
  useEffect(() => { const clock = window.setInterval(() => setClockNow(new Date()), 1000); return () => window.clearInterval(clock); }, []);
  useEffect(() => {
    if (!preachVibration || ![300, 120, 60, 0].includes(secondsLeft)) return;
    if (secondsLeft !== 0 && !timerRunning) return;
    if (firedTimerAlerts.includes(secondsLeft)) return;
    setFiredTimerAlerts(previous => [...previous, secondsLeft]);
    if ('vibrate' in navigator) navigator.vibrate(secondsLeft === 0 ? [250, 120, 250, 120, 400] : [180, 100, 180]);
  }, [secondsLeft, timerRunning, preachVibration, firedTimerAlerts]);
  useEffect(() => {
    try {
      persistMessagesLocally(messages);
      setLocalMessageHistory(loadData<LocalMessageSnapshot[]>(LOCAL_MESSAGE_HISTORY_KEY, []));
    } catch (error) {
      console.error('Não foi possível guardar a biblioteca localmente.', error);
    }
  }, [messages]);
  useEffect(() => {
    try {
      if (draft) localStorage.setItem(KEYS.draft, JSON.stringify(draft));
      else localStorage.removeItem(KEYS.draft);
    } catch (error) {
      console.error('Não foi possível guardar o rascunho localmente.', error);
    }
  }, [draft]);
  useEffect(() => { localStorage.setItem('meu-pulpito-message-folders-v1', JSON.stringify(messageFolders)); }, [messageFolders]);
  useEffect(() => { localStorage.setItem(KEYS.events, JSON.stringify(events)); }, [events]);
  useEffect(() => { localStorage.setItem('meu-pulpito-preaching-history-v1', JSON.stringify(preachingHistory)); }, [preachingHistory]);
  useEffect(() => { localStorage.setItem(KEYS.notes, JSON.stringify(notes)); }, [notes]);
  useEffect(() => { localStorage.setItem(KEYS.verses, JSON.stringify(verses)); }, [verses]);
  useEffect(() => { localStorage.setItem(BIBLE_VERSION_KEY, selectedBibleVersion); }, [selectedBibleVersion]);
  useEffect(() => { localStorage.setItem('meu-pulpito-reader-version-v1', JSON.stringify(readerVersion)); }, [readerVersion]);
  useEffect(() => { localStorage.setItem('meu-pulpito-reader-night-v1', JSON.stringify(readerNightMode)); }, [readerNightMode]);
  useEffect(() => { localStorage.setItem('meu-pulpito-reader-font-v1', JSON.stringify(readerFontSize)); }, [readerFontSize]);
  useEffect(() => { localStorage.setItem('meu-pulpito-marked-verses-v1', JSON.stringify(markedBibleVerses)); }, [markedBibleVerses]);
  useEffect(() => {
    if (page !== 'bible' || chapterLoading || !chapterData || focusVerseStart === null) return;
    const target = document.getElementById('bible-verse-' + focusVerseStart);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [page, chapterLoading, chapterData, focusVerseStart]);
  useEffect(() => { localStorage.setItem(KEYS.favorites, JSON.stringify(favoriteVerses)); }, [favoriteVerses]);
  useEffect(() => { localStorage.setItem('meu-pulpito-favorite-folders-v1', JSON.stringify(favoriteFolders)); }, [favoriteFolders]);
  useEffect(() => { localStorage.setItem(KEYS.studies, JSON.stringify(savedStudies)); }, [savedStudies]);
  useEffect(() => {
    let retryTimer: number | undefined;
    const handleOnline = () => {
      setIsOnline(true); setSyncReady(false);
      setCloudStatus('Conexão restaurada. Conferindo alterações pendentes...');
      setSyncRetryCount(value => value + 1);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setCloudStatus('Sem internet. Suas alterações continuam salvas neste dispositivo.');
    };
    const retryWhenVisible = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        if (retryTimer) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          setIsOnline(true); setSyncReady(false);
          setSyncRetryCount(value => value + 1);
        }, 300);
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', retryWhenVisible);
    document.addEventListener('visibilitychange', retryWhenVisible);
    return () => {
      if (retryTimer) window.clearTimeout(retryTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', retryWhenVisible);
      document.removeEventListener('visibilitychange', retryWhenVisible);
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
    let active = true;
    async function checkAccess() {
      if (!authUser) { setAccessApprovalStatus('missing'); return; }
      if (authUser.id === ADMIN_USER_ID) { setAccessApprovalStatus('approved'); return; }
      const email = (authUser.email || '').toLowerCase();
      const cached = loadCachedAccessApproval(authUser.id, email);
      if (!isOnline || !navigator.onLine) {
        setAccessApprovalStatus(cached?.status || 'error');
        return;
      }
      setAccessApprovalStatus('checking');
      const { data, error } = await supabase.from('access_requests').select('status').eq('email', email).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (error) {
        setAccessApprovalStatus(cached?.status || 'error');
        return;
      }
      const status = data?.status === 'approved' ? 'approved' : data?.status === 'rejected' ? 'rejected' : data?.status === 'suspended' ? 'suspended' : data?.status === 'pending' ? 'pending' : 'missing';
      saveCachedAccessApproval(authUser.id, email, status);
      setAccessApprovalStatus(status);
    }
    void checkAccess();
    return () => { active = false; };
  }, [authUser?.id, authUser?.email, isOnline, syncRetryCount]);

  useEffect(() => {
    if (authUser?.id === ADMIN_USER_ID) void loadAccessRequests();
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

  async function writeCloudBackup(payload: Record<string, unknown>): Promise<CloudWriteResult> {
    if (!authUser) return { status: 'error', message: 'Entre na sua conta para sincronizar.' };
    if (!queuePendingCloudSync(authUser.id, payload)) return { status: 'error', message: 'Não foi possível guardar a fila de sincronização neste dispositivo. Libere espaço no navegador e tente novamente.' };
    if (!navigator.onLine) return { status: 'offline' };
    const pending = loadPendingCloudSync(authUser.id);
    const baseUpdatedAt = pending ? pending.baseUpdatedAt : (loadCloudSyncMeta(authUser.id)?.updatedAt ?? null);
    const { data: current, error: readError } = await supabase.from('user_backups').select('updated_at').eq('user_id', authUser.id).maybeSingle();
    if (readError) return { status: 'error', message: readError.message };
    if ((current && (!baseUpdatedAt || current.updated_at !== baseUpdatedAt)) || (!current && baseUpdatedAt)) {
      setSyncConflict(true);
      return { status: 'conflict' };
    }
    const { data: saved, error } = await supabase.from('user_backups').upsert({ user_id: authUser.id, payload }, { onConflict: 'user_id' }).select('updated_at').single();
    if (error) return { status: 'error', message: error.message };
    if (!saved?.updated_at) return { status: 'error', message: 'A nuvem não confirmou a data da atualização.' };
    saveCloudSyncMeta(authUser.id, saved.updated_at);
    clearPendingCloudSync(authUser.id);
    setSyncConflict(false);
    return { status: 'saved', updatedAt: saved.updated_at };
  }
  function restoreLocalMessageSnapshot(snapshot: LocalMessageSnapshot) {
    if (!window.confirm('Recuperar esta cópia local? A biblioteca atual será guardada antes da restauração.')) return;
    try {
      persistMessagesLocally(snapshot.messages);
      setMessages(snapshot.messages);
      setLocalMessageHistory(loadData<LocalMessageSnapshot[]>(LOCAL_MESSAGE_HISTORY_KEY, []));
      setCloudStatus('Cópia local recuperada neste dispositivo.');
      if (authUser && syncReady) setCloudStatus(isOnline ? 'Cópia local recuperada. Preparando sincronização segura...' : 'Cópia local recuperada e aguardando internet para sincronizar.');
    } catch {
      window.alert('Não foi possível recuperar esta cópia local.');
    }
  }

  async function restoreBackupVersion(version: BackupVersion) {
    if (!authUser) return;
    const confirmed = window.confirm('Restaurar esta versão? O conteúdo atual será preservado no histórico antes da restauração.');
    if (!confirmed) return;
    setRestoringBackupId(version.id);
    setCloudError('');
    setSyncReady(false);
    const payload = version.payload;

    if (Array.isArray(payload.messages)) setMessages(payload.messages as Message[]);
    if (Array.isArray(payload.events)) setEvents(payload.events as AgendaEvent[]);
    if (Array.isArray(payload.notes)) setNotes(payload.notes as Note[]);
    if (Array.isArray(payload.verses)) setVerses(payload.verses as SavedVerse[]);
    if (Array.isArray(payload.favoriteVerses)) setFavoriteVerses(payload.favoriteVerses as BibleFavorite[]);
    if (Array.isArray(payload.favoriteFolders)) setFavoriteFolders(payload.favoriteFolders as string[]);
    if (Array.isArray(payload.studies)) setSavedStudies(payload.studies as StudyRecord[]);
    setSyncReady(true);
    setCloudStatus(isOnline ? 'Versão anterior restaurada neste dispositivo. Preparando sincronização...' : 'Versão restaurada neste dispositivo e aguardando internet para sincronizar.');
    setRestoringBackupId(null);
    await refreshBackupHistory();
  }

  useEffect(() => {
    if (!authUser) { setSyncReady(false); setSyncConflict(false); return; }
    let active = true;
    async function loadCloudBackup() {
      if (!isOnline || !navigator.onLine) {
        setCloudError('');
        setCloudStatus('Sem internet. Seus dados locais estão disponíveis; alterações serão sincronizadas quando a conexão voltar.');
        setSyncReady(true);
        return;
      }
      const pending = loadPendingCloudSync(authUser!.id);
      if (pending) {
        setCloudStatus('Enviando alterações que ficaram pendentes...');
        const result = await writeCloudBackup(pending.payload);
        if (!active) return;
        if (result.status === 'saved') {
          setCloudError('');
          setCloudStatus('Alterações pendentes sincronizadas com sucesso.');
          const { error: snapshotError } = await supabase.rpc('create_daily_user_backup_snapshot');
          if (snapshotError) setHistoryError('Backup diário: ' + snapshotError.message);
          await refreshBackupHistory();
        } else if (result.status === 'conflict') {
          setCloudError('A cópia na nuvem foi alterada em outro dispositivo desde a última sincronização. Seus dados locais foram preservados e a nuvem não foi sobrescrita.');
          setCloudStatus('Sincronização pausada para proteger seus dados.');
        } else if (result.status === 'offline') {
          setCloudStatus('Sem internet. As alterações continuam na fila deste dispositivo.');
        } else {
          setCloudError(result.message);
          setCloudStatus('Não foi possível enviar as alterações pendentes. Elas continuam guardadas neste dispositivo.');
        }
        setSyncReady(true);
        return;
      }
      setCloudStatus('Buscando seus dados na nuvem...');
      setCloudError('');
      const { data, error } = await supabase
        .from('user_backups')
        .select('payload, updated_at')
        .eq('user_id', authUser!.id)
        .maybeSingle();
      if (!active) return;
      if (error) {
        setCloudError(error.message);
        setCloudStatus('Não foi possível acessar a nuvem agora. Seus dados locais foram preservados e uma nova tentativa será feita ao reconectar.');
        setSyncReady(true);
        return;
      }
      setSyncConflict(false);
      if (data?.payload && typeof data.payload === 'object') {
        if (data.updated_at) saveCloudSyncMeta(authUser!.id, data.updated_at);
        const cloud = data.payload as Record<string, unknown>;
        const cloudMessages = Array.isArray(cloud.messages) ? cloud.messages as Message[] : [];
        const localMessages = loadData<Message[]>(KEYS.messages, messages);
        const reconciledMessages = mergeMessages(localMessages, cloudMessages);
        setMessages(reconciledMessages);
        try {
          persistMessagesLocally(reconciledMessages);
          setLocalMessageHistory(loadData<LocalMessageSnapshot[]>(LOCAL_MESSAGE_HISTORY_KEY, []));
        } catch (storageError) {
          console.error('Não foi possível atualizar a cópia local conciliada.', storageError);
        }
        if (Array.isArray(cloud.events)) setEvents(cloud.events as AgendaEvent[]);
        if (Array.isArray(cloud.notes)) setNotes(cloud.notes as Note[]);
        if (Array.isArray(cloud.verses)) setVerses(cloud.verses as SavedVerse[]);
        if (Array.isArray(cloud.favoriteVerses)) setFavoriteVerses(cloud.favoriteVerses as BibleFavorite[]);
        if (Array.isArray(cloud.favoriteFolders) && cloud.favoriteFolders.length) setFavoriteFolders(cloud.favoriteFolders as string[]);
        if (Array.isArray(cloud.studies)) setSavedStudies(cloud.studies as StudyRecord[]);
        if (hasNewerLocalMessages(localMessages, cloudMessages)) {
          const result = await writeCloudBackup({ ...cloud, messages: reconciledMessages });
          if (!active) return;
          if (result.status === 'saved') setCloudStatus('Biblioteca local e nuvem conciliadas sem descartar mensagens.');
          else if (result.status === 'conflict') {
            setCloudError('A nuvem recebeu outra atualização durante a conferência. Suas mensagens locais foram preservadas.');
            setCloudStatus('Conferência pausada para proteger seus dados.');
          } else if (result.status === 'offline') setCloudStatus('Biblioteca local disponível; conciliação aguardando internet.');
          else { setCloudError(result.message); setCloudStatus('As mensagens locais foram preservadas; a conciliação será repetida.'); }
        } else {
          setCloudStatus('Biblioteca recuperada e conferida com a cópia local.');
        }
      } else {
        const initialPayload = { messages, events, notes, verses, favoriteVerses, favoriteFolders, studies: savedStudies };
        const result = await writeCloudBackup(initialPayload);
        if (!active) return;
        if (result.status === 'saved') setCloudStatus('Seus dados deste dispositivo foram enviados para a nuvem.');
        else if (result.status === 'conflict') {
          setCloudError('A nuvem mudou durante a criação do backup. Seus dados locais foram preservados e nenhum dado foi sobrescrito.');
          setCloudStatus('Sincronização pausada para proteger seus dados.');
        } else if (result.status === 'offline') setCloudStatus('Seus dados estão guardados neste dispositivo e aguardam internet.');
        else { setCloudError(result.message); setCloudStatus('Não foi possível criar seu primeiro backup na nuvem. A cópia local foi preservada.'); }
      }
      if (active) {
        if (!loadPendingCloudSync(authUser!.id)) {
          const { error: snapshotError } = await supabase.rpc('create_daily_user_backup_snapshot');
          if (snapshotError) setHistoryError('Backup diário: ' + snapshotError.message);
          await refreshBackupHistory();
        }
        setSyncReady(true);
      }
    }
    void loadCloudBackup();
    return () => { active = false; };
  }, [authUser?.id, isOnline, syncRetryCount]);

  useEffect(() => {
    if (!authUser || !syncReady) return;
    const payload = { messages, events, notes, verses, favoriteVerses, favoriteFolders, studies: savedStudies };
    if (!queuePendingCloudSync(authUser.id, payload)) {
      setCloudError('Não foi possível guardar a fila de sincronização. Seus dados principais continuam salvos neste dispositivo.');
      return;
    }
    if (!isOnline || !navigator.onLine) {
      setCloudStatus('Sem internet. Alterações salvas neste dispositivo e aguardando sincronização.');
      return;
    }
    if (syncConflict) return;
    const timer = window.setTimeout(async () => {
      setCloudStatus('Sincronizando alterações...');
      const result = await writeCloudBackup(payload);
      if (result.status === 'saved') {
        setCloudError('');
        setCloudStatus('Tudo sincronizado com a nuvem.');
      } else if (result.status === 'offline') {
        setCloudStatus('Sem internet. Alterações mantidas na fila deste dispositivo.');
      } else if (result.status === 'conflict') {
        setCloudError('A nuvem foi alterada em outro dispositivo. A sincronização foi pausada para evitar perda de dados.');
        setCloudStatus('Conflito de versões: suas alterações locais estão protegidas.');
      } else {
        setCloudError(result.message);
        setCloudStatus('Falha na sincronização. As alterações continuam guardadas para nova tentativa.');
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authUser?.id, syncReady, isOnline, syncConflict, messages, events, notes, verses, favoriteVerses, favoriteFolders, savedStudies]);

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
    fetch(import.meta.env.BASE_URL + 'data/onbv.json', { signal: controller.signal })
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
    fetch(import.meta.env.BASE_URL + 'data/jfaal.json', { signal: controller.signal })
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
    fetch(import.meta.env.BASE_URL + 'data/ntbbr.json', { signal: controller.signal })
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
    fetch(import.meta.env.BASE_URL + 'data/bpm.json', { signal: controller.signal })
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
    const needsBlpt = page === 'bible' && (readerVersion === 'blpt' || (compareEnabled && compareVersion === 'blpt') || wholeBibleSearchVersion === 'blpt');
    if (!needsBlpt || blptData) return;
    const controller = new AbortController();
    setBlptLoading(true); setBlptError('');
    fetch(import.meta.env.BASE_URL + 'data/blpt.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar a Biblia Livre Para Todos.');
        const payload = await response.json();
        if (!Array.isArray(payload.books) || payload.books.length !== 27) throw new Error('A BLPT não passou pela validação dos 27 livros do Novo Testamento.');
        return payload as LocalBibleData;
      })
      .then(payload => setBlptData(payload))
      .catch(error => { if (error.name !== 'AbortError') setBlptError(error.message || 'Erro ao carregar a BLPT.'); })
      .finally(() => { if (!controller.signal.aborted) setBlptLoading(false); });
    return () => controller.abort();
  }, [page, readerVersion, compareEnabled, compareVersion, wholeBibleSearchVersion, blptData]);

  useEffect(() => {
    if (page !== 'bible' || booksLoaded) return;
    const controller = new AbortController();
    setBooksLoading(true);
    setBooksError('');
    fetch(BIBLE_API + '/books', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar a lista de livros.');
        return response.json();
      })
      .then(payload => {
        const books = Array.isArray(payload.data) ? payload.data as BibleBook[] : [];
        setBibleBooks(books);
        const genesis = books.find(book => book.slug.en === 'genesis') ?? books[0];
        if (genesis) setSelectedBookSlug(genesis.slug.en || genesis.slug['pt-br']);
      })
      .catch(error => {
        if (error.name !== 'AbortError') setBooksError('Não foi possível conectar à biblioteca bíblica. Verifique sua internet e tente novamente.');
      })
      .finally(() => {
        if (!controller.signal.aborted) { setBooksLoading(false); setBooksLoaded(true); }
      });
    return () => controller.abort();
  }, [page, booksLoaded]);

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
    if (readerVersion === 'onbv' || readerVersion === 'jfaal' || readerVersion === 'ntbbr' || readerVersion === 'bpm' || readerVersion === 'blpt') {
      const localData = readerVersion === 'onbv' ? onbvData : readerVersion === 'jfaal' ? jfaalData : readerVersion === 'ntbbr' ? ntbbrData : readerVersion === 'bpm' ? bpmData : blptData;
      const localError = readerVersion === 'onbv' ? onbvError : readerVersion === 'jfaal' ? jfaalError : readerVersion === 'ntbbr' ? ntbbrError : readerVersion === 'bpm' ? bpmError : blptError;
      const localShortName = readerVersion === 'onbv' ? 'ONBV' : readerVersion === 'jfaal' ? 'JFAAL' : readerVersion === 'ntbbr' ? 'NTB-BR' : readerVersion === 'bpm' ? 'BPM' : 'BLPT';
      setChapterLoading(true);
      if (localError) {
        setChapterError(localError);
        setChapterLoading(false);
        return;
      }
      if (!localData) return;
      const currentBook = bibleBooks.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug) ?? null;
      const selectedName = currentBook?.name['pt-br'] || currentBook?.name.en || '';
      const selectedAbbrev = currentBook?.abbrev.pt || currentBook?.abbrev.en || '';
      const normalizeBook = (value: string) => normalizeBibleSearchText(value).replace(/[^a-z0-9]/g, '');
      const localBook = localData.books.find(book =>
        book.slug === selectedBookSlug ||
        normalizeBook(book.name) === normalizeBook(selectedName) ||
        normalizeBook(book.short) === normalizeBook(selectedAbbrev) ||
        normalizeBook(book.code) === normalizeBook(selectedAbbrev)
      );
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
  }, [page, booksLoaded, readerVersion, selectedBookSlug, selectedChapter, chapterRefresh, onbvData, onbvError, jfaalData, jfaalError, ntbbrData, ntbbrError, bpmData, bpmError, blptData, blptError, bibleBooks]);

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
    if (compareVersion === 'onbv' || compareVersion === 'jfaal' || compareVersion === 'ntbbr' || compareVersion === 'bpm' || compareVersion === 'blpt') {
      const localData = compareVersion === 'onbv' ? onbvData : compareVersion === 'jfaal' ? jfaalData : compareVersion === 'ntbbr' ? ntbbrData : compareVersion === 'bpm' ? bpmData : blptData;
      const localError = compareVersion === 'onbv' ? onbvError : compareVersion === 'jfaal' ? jfaalError : compareVersion === 'ntbbr' ? ntbbrError : compareVersion === 'bpm' ? bpmError : blptError;
      const localShortName = compareVersion === 'onbv' ? 'ONBV' : compareVersion === 'jfaal' ? 'JFAAL' : compareVersion === 'ntbbr' ? 'NTB-BR' : compareVersion === 'bpm' ? 'BPM' : 'BLPT';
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
      const selectedName = currentBook?.name['pt-br'] || currentBook?.name.en || '';
      const selectedAbbrev = currentBook?.abbrev.pt || currentBook?.abbrev.en || '';
      const normalizeBook = (value: string) => normalizeBibleSearchText(value).replace(/[^a-z0-9]/g, '');
      const localBook = localData.books.find(book =>
        book.slug === selectedBookSlug ||
        normalizeBook(book.name) === normalizeBook(selectedName) ||
        normalizeBook(book.short) === normalizeBook(selectedAbbrev) ||
        normalizeBook(book.code) === normalizeBook(selectedAbbrev)
      );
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
  }, [page, compareEnabled, booksLoaded, compareVersion, readerVersion, selectedBookSlug, selectedChapter, onbvData, onbvError, jfaalData, jfaalError, ntbbrData, ntbbrError, bpmData, bpmError, blptData, blptError, bibleBooks]);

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
  const selectedBibleInfo = BIBLE_VERSIONS.find(version => version.id === selectedBibleVersion) ?? BIBLE_VERSIONS[0];
  const readerVersionInfo = OPEN_BIBLE_VERSIONS.find(version => version.id === readerVersion) ?? OPEN_BIBLE_VERSIONS[0];
  const visibleBibleBooks = useMemo(() => readerVersionInfo.testament === 'new' ? bibleBooks.filter(book => book.testament === 'new') : bibleBooks, [bibleBooks, readerVersion]);
  const selectedBook = visibleBibleBooks.find(book => book.slug.en === selectedBookSlug || book.slug['pt-br'] === selectedBookSlug) ?? null;
  useEffect(() => {
    if (page !== 'bible') return;
    let active = true;
    async function checkOfflineBibleAvailability() {
      if (!booksLoaded || chapterLoading || !chapterData) {
        setOfflineBibleStatus('checking');
        setOfflineBibleMessage('Aguardando a passagem bíblica para verificar a disponibilidade offline...');
        return;
      }
      if (typeof caches === 'undefined') {
        setOfflineBibleStatus('error');
        setOfflineBibleMessage('Este navegador não oferece armazenamento de conteúdo offline.');
        return;
      }
      setOfflineBibleStatus('checking');
      try {
        const apiCache = await caches.open(API_BIBLE_CACHE_NAME);
        const booksAvailable = Boolean(await apiCache.match(BIBLE_BOOKS_API_URL));
        const primaryIsLocal = isLocalBibleVersion(readerVersion);
        const primaryCache = primaryIsLocal ? await caches.open(LOCAL_BIBLE_CACHE_NAME) : apiCache;
        const primaryUrl = primaryIsLocal ? localBibleAssetUrl(readerVersion) : apiBibleChapterUrl(readerVersion, selectedBookSlug, selectedChapter);
        const primaryAvailable = Boolean(await primaryCache.match(primaryUrl));
        let comparisonAvailable = true;
        if (compareEnabled && compareVersion !== readerVersion) {
          const comparisonIsLocal = isLocalBibleVersion(compareVersion);
          const comparisonCache = comparisonIsLocal ? await caches.open(LOCAL_BIBLE_CACHE_NAME) : apiCache;
          const comparisonUrl = comparisonIsLocal ? localBibleAssetUrl(compareVersion) : apiBibleChapterUrl(compareVersion, selectedBookSlug, selectedChapter);
          comparisonAvailable = Boolean(await comparisonCache.match(comparisonUrl));
        }
        const available = booksAvailable && primaryAvailable && comparisonAvailable;
        if (!active) return;
        setOfflineBibleStatus(available ? 'ready' : 'missing');
        if (available) {
          const mainLabel = primaryIsLocal ? 'Bíblia completa ' + readerVersionInfo.short : chapterData.bookName + ' ' + chapterData.chapter + ' (' + readerVersionInfo.short + ')';
          setOfflineBibleMessage(mainLabel + ' preparada neste dispositivo' + (compareEnabled ? ' com a tradução de comparação.' : '.'));
        } else {
          setOfflineBibleMessage('Ainda não preparado. Conecte-se à internet e toque no botão para guardar este conteúdo neste dispositivo.');
        }
      } catch {
        if (!active) return;
        setOfflineBibleStatus('error');
        setOfflineBibleMessage('Não foi possível verificar o armazenamento offline neste navegador.');
      }
    }
    void checkOfflineBibleAvailability();
    return () => { active = false; };
  }, [page, booksLoaded, chapterLoading, chapterData?.version, chapterData?.bookName, chapterData?.chapter, readerVersion, selectedBookSlug, selectedChapter, compareEnabled, compareVersion, readerVersionInfo.short]);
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
  const pageTitle: Record<Page, string> = {
    home: 'Painel inicial', dashboard: 'Painel do Pregador', messages: 'Minhas mensagens', editor: draft?.id && messages.some(m => m.id === draft.id) ? 'Editar mensagem' : 'Nova mensagem',
    bible: 'Bíblia e referências', favorites: 'Versículos favoritos', artstudio: 'Artes para pregação', studies: 'Estudos bíblicos', agenda: 'Agenda de pregações', history: 'Histórico de pregações', notes: 'Minhas anotações', settings: 'Configurações',
    preach: 'Modo pregação', slides: 'Apresentação', exports: 'Exportações e compartilhamento'
  };

  function openNewMessage() { setDraft(blankMessage()); setPage('editor'); }
  function openEditor(item: Message) { setDraft({ ...item, topics: item.topics.map(topic => ({ ...topic })) }); setPage('editor'); }
  function saveDraft() {
    if (!draft) return;
    if (!draft.title.trim()) {
      window.alert('Informe um título para a pregação antes de salvar.');
      return;
    }
    const saved = { ...draft, updatedAt: new Date().toISOString() };
    const nextMessages = mergeMessages(messages, [saved]);
    try {
      persistMessagesLocally(nextMessages);
      localStorage.removeItem(KEYS.draft);
    } catch (error) {
      window.alert('Não foi possível salvar neste dispositivo. Verifique o espaço disponível no navegador e tente novamente.');
      return;
    }
    setMessages(nextMessages);
    setDraft(null);
    setPage('messages');
    if (authUser && syncReady) {
      setCloudStatus(isOnline ? 'Pregação salva neste dispositivo. Preparando sincronização...' : 'Pregação salva neste dispositivo e aguardando internet para sincronizar.');
    }
  }
  function updateDraft(patch: Partial<Message>) { setDraft(current => current ? { ...current, ...patch } : current); }
  function updateTopic(id: string, patch: Partial<Topic>) {
    setDraft(current => current ? { ...current, topics: current.topics.map(topic => topic.id === id ? { ...topic, ...patch } : topic) } : current);
  }
  function deleteMessage(id: string) {
    if (!window.confirm('Deseja excluir esta mensagem?')) return;
    const nextMessages = messages.filter(item => item.id !== id);
    try {
      persistMessagesLocally(nextMessages);
      setMessages(nextMessages);
      setLocalMessageHistory(loadData<LocalMessageSnapshot[]>(LOCAL_MESSAGE_HISTORY_KEY, []));
    } catch {
      window.alert('Não foi possível atualizar a biblioteca neste dispositivo. A mensagem não foi excluída.');
      return;
    }
    setEvents(current => current.map(event => event.messageId === id ? { ...event, messageId: '' } : event));
    if (authUser && syncReady) {
      setCloudStatus(isOnline ? 'Exclusão salva neste dispositivo. Preparando sincronização...' : 'Exclusão salva neste dispositivo e aguardando internet para sincronizar.');
    }
  }
  function beginPreaching(id: string) {
    const item = messages.find(message => message.id === id);
    if (!item) return;
    setActiveMessageId(id); setSectionIndex(0); setDuration(30); setSecondsLeft(30 * 60); setTimerRunning(false); setPage('preach');
  }
  function beginSlides(id: string) { setActiveMessageId(id); setSlideIndex(0); setPage('slides'); }
  function resetTimer(nextDuration = duration) { setTimerRunning(false); setDuration(nextDuration); setSecondsLeft(nextDuration * 60); setFiredTimerAlerts([]); }


  async function submitAccessRequest() {
    if (accessName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accessEmail.trim())) {
      setAccessError('Informe seu nome e um e-mail válido para solicitar autorização.');
      return;
    }
    setAccessSending(true); setAccessError(''); setAccessNotice('');
    const { error } = await supabase.from('access_requests').insert({
      full_name: accessName.trim(), email: accessEmail.trim().toLowerCase(),
      device: accessDevice.trim() || 'Não informado', message: accessMessage.trim(), status: 'pending'
    });
    setAccessSending(false);
    if (error) { setAccessError('Não foi possível enviar a solicitação. Tente novamente mais tarde.'); return; }
    setAccessNotice('Solicitação enviada! O administrador analisará seu pedido.');
    setAccessName(''); setAccessEmail(''); setAccessDevice(''); setAccessMessage('');
  }

  async function loadAccessRequests() {
    if (authUser?.id !== ADMIN_USER_ID) return;
    setAccessLoading(true);
    const { data, error } = await supabase.from('access_requests').select('*').order('created_at', { ascending: false }).limit(100);
    setAccessLoading(false);
    if (error) { setAccessError('Não foi possível carregar os pedidos. Confira a configuração do banco.'); return; }
    setAccessRequests((data || []) as AccessRequest[]);
  }

  async function reviewAccessRequest(id: number, status: 'approved' | 'rejected' | 'suspended') {
    const { error } = await supabase.from('access_requests').update({ status, reviewed_at: new Date().toISOString(), reviewed_by: ADMIN_EMAIL }).eq('id', id);
    if (error) { setAccessError('Não foi possível atualizar esta solicitação.'); return; }
    setAccessRequests(current => current.map(request => request.id === id ? { ...request, status } : request));
  }

  async function signUpWithEmail() {
    if (!authEmail.trim() || authPassword.length < 8) {
      setAuthError('Informe um e-mail válido e uma senha com pelo menos 8 caracteres.');
      return;
    }
    setAuthBusy(true); setAuthError(''); setAuthNotice('');
    const { data, error } = await supabase.auth.signUp({
      email: authEmail.trim(),
      password: authPassword,
      options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL }
    });
    setAuthBusy(false);
    if (error) { setAuthError(error.message); return; }
    if (data.session) {
      setAuthNotice('Conta criada! Sua biblioteca será sincronizada.');
    } else {
      setAuthNotice('Cadastro iniciado! Confira seu e-mail para confirmar a conta e depois entre no Meu Púlpito.');
    }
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

  async function createEditorialCoverJpeg(item: Message): Promise<Uint8Array> {
    const escapeXml = (value:string) => value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
    const wrapTitle = (value:string, limit=23) => {
      const lines:string[]=[]; let line='';
      (value||'Mensagem sem título').split(/\s+/).forEach(word=>{
        if(line && (line+' '+word).length>limit){lines.push(line);line=word;}
        else line=line?line+' '+word:word;
      });
      if(line) lines.push(line);
      return lines.slice(0,4);
    };
    const titleLines=wrapTitle(item.title);
    const titleSvg=titleLines.map((line,index)=>'<text x="88" y="'+(490+index*82)+'" fill="#fffaf0" font-family="Georgia,serif" font-size="65" font-weight="bold" letter-spacing="-1.4">'+escapeXml(line)+'</text>').join('');
    const refY=490+titleLines.length*82+28;
    const metaDate=escapeXml(item.date||'PREPARAÇÃO E PALAVRA');
    const category=escapeXml((item.category||'SERMÃO').toLocaleUpperCase('pt-BR'));
    const reference=escapeXml(item.reference||'MENSAGEM BÍBLICA');
    const storm=/tempest|mar\b|barco|vento|ondas|naufr|tormenta|chuva/i.test((item.title||'')+' '+(item.reference||''));
    const stormArt='<g opacity=".98">'+
      '<path d="M555 485 C650 370 770 410 820 330 C900 235 1040 270 1090 390 C1180 415 1220 510 1200 600 L1200 990 L530 990Z" fill="#102943"/>'+
      '<path d="M650 530 C720 435 825 468 870 400 C950 330 1055 380 1080 485 C1150 505 1185 580 1170 665 L1170 900 L650 900Z" fill="#183750" opacity=".85"/>'+
      '<path d="M1000 170 L1160 720 L940 720Z" fill="url(#goldBeam)" opacity=".48"/>'+
      '<path d="M1140 130 L1050 700 L1195 700Z" fill="url(#goldBeam)" opacity=".28"/>'+
      '<path d="M0 1050 C190 960 350 1000 520 1080 C700 1165 880 1030 1200 1080 L1200 1697 L0 1697Z" fill="#0b2943"/>'+
      '<path d="M0 1150 C220 1045 360 1105 540 1170 C760 1250 950 1110 1200 1170 L1200 1697 L0 1697Z" fill="#123b57"/>'+
      '<path d="M0 1300 C210 1190 370 1265 570 1325 C790 1390 1010 1265 1200 1325" fill="none" stroke="#52758a" stroke-width="8" opacity=".48"/>'+
      '<path d="M0 1430 C250 1320 390 1410 600 1450 C820 1490 1020 1385 1200 1440" fill="none" stroke="#d5a34c" stroke-width="4" opacity=".48"/>'+
      '<path d="M720 1215 L1000 1215 L960 1285 Q850 1320 760 1280Z" fill="#071523" stroke="#d6a64e" stroke-width="5"/>'+
      '<path d="M858 1210 L858 880" stroke="#e6c47c" stroke-width="8"/>'+
      '<path d="M870 905 L870 1180 L1015 1180Z" fill="#e8d9b5" opacity=".82"/>'+
      '<path d="M845 945 L845 1180 L750 1180Z" fill="#c8d4d7" opacity=".68"/>'+
      '<path d="M858 870 L858 815" stroke="#e6c47c" stroke-width="5"/>'+
      '<circle cx="858" cy="810" r="13" fill="#e6c47c"/>'+
      '<path d="M740 1320 C830 1285 930 1325 1010 1290" fill="none" stroke="#d9b76b" stroke-width="5" opacity=".65"/>'+
      '<path d="M580 1510 C760 1440 930 1520 1110 1460" fill="none" stroke="#7893a1" stroke-width="5" opacity=".4"/>'+
      '</g>';
    const bibleArt='<g opacity=".98">'+
      '<path d="M710 370 L1200 170 L1200 1260 L710 1450Z" fill="url(#goldBeam)" opacity=".2"/>'+
      '<path d="M890 730 C990 650 1080 680 1200 740 L1200 1390 C1090 1300 980 1280 890 1370Z" fill="#d9c9a5" stroke="#e6c47c" stroke-width="9"/>'+
      '<path d="M890 730 C810 655 720 685 620 745 L620 1390 C730 1300 815 1280 890 1370Z" fill="#f1e4c8" stroke="#e6c47c" stroke-width="9"/>'+
      '<path d="M890 745 L890 1365" stroke="#987849" stroke-width="8"/>'+
      '<path d="M650 820 Q770 760 850 830 M650 885 Q770 825 850 895 M650 950 Q770 890 850 960 M650 1015 Q770 955 850 1025 M930 830 Q1030 760 1160 820 M930 895 Q1030 825 1160 885 M930 960 Q1030 890 1160 950 M930 1025 Q1030 955 1160 1015" fill="none" stroke="#9d8968" stroke-width="5" opacity=".62"/>'+
      '<path d="M600 1390 Q760 1300 890 1380 Q1030 1300 1200 1395 L1200 1500 Q1030 1410 890 1490 Q760 1410 600 1500Z" fill="#071523" stroke="#d6a64e" stroke-width="6"/>'+
      '<path d="M770 610 L870 745 M1000 560 L910 740 M1120 490 L950 735" stroke="#d9ad5b" stroke-width="8" opacity=".24"/>'+
      '</g>';
    const scene=storm?stormArt:bibleArt;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1697" viewBox="0 0 1200 1697">'+
      '<defs>'+
      '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#061321"/><stop offset=".55" stop-color="#0a2037"/><stop offset="1" stop-color="#142f47"/></linearGradient>'+
      '<linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#061321" stop-opacity=".98"/><stop offset=".58" stop-color="#061321" stop-opacity=".82"/><stop offset="1" stop-color="#061321" stop-opacity=".06"/></linearGradient>'+
      '<linearGradient id="goldBeam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7df9a" stop-opacity=".08"/><stop offset=".48" stop-color="#e3b65e" stop-opacity=".72"/><stop offset="1" stop-color="#f7df9a" stop-opacity=".04"/></linearGradient>'+
      '<radialGradient id="glow"><stop offset="0" stop-color="#f1cf83" stop-opacity=".8"/><stop offset="1" stop-color="#e0ad52" stop-opacity="0"/></radialGradient>'+
      '<pattern id="grain" width="44" height="44" patternUnits="userSpaceOnUse"><circle cx="4" cy="7" r="1" fill="#fff" opacity=".08"/><circle cx="27" cy="31" r=".8" fill="#e4c27d" opacity=".1"/></pattern>'+
      '</defs>'+
      '<rect width="1200" height="1697" fill="url(#bg)"/>'+
      '<circle cx="1010" cy="480" r="420" fill="url(#glow)" opacity=".55"/>'+
      '<path d="M680 0 L1200 0 L1200 1697 L900 1697Z" fill="#17344d" opacity=".22"/>'+
      '<g opacity=".18" stroke="#d9b36b" fill="none"><path d="M700 0 L1200 780 M850 0 L1200 600 M1000 0 L1200 420" stroke-width="3"/><circle cx="1020" cy="450" r="300" stroke-width="2"/><circle cx="1020" cy="450" r="360" stroke-width="1"/></g>'+
      scene+
      '<rect width="1200" height="1697" fill="url(#shade)"/><rect width="1200" height="1697" fill="url(#grain)"/>'+
      '<rect x="0" y="0" width="1200" height="13" fill="#d6a64e"/><rect x="78" y="105" width="5" height="54" fill="#d6a64e"/>'+
      '<text x="105" y="130" fill="#f0d28e" font-family="Arial,sans-serif" font-size="29" font-weight="bold" letter-spacing="5">MEU PÚLPITO 2.0</text>'+
      '<text x="105" y="173" fill="#bdc8d2" font-family="Arial,sans-serif" font-size="17" letter-spacing="4">REVISTA DE PREGAÇÃO · PREPARAÇÃO E PALAVRA</text>'+
      '<path d="M88 300 H290" stroke="#d6a64e" stroke-width="5"/>'+
      '<text x="88" y="365" fill="#e8c77d" font-family="Arial,sans-serif" font-size="22" font-weight="bold" letter-spacing="5">'+category+'</text>'+
      titleSvg+
      '<text x="90" y="'+refY+'" fill="#f0d28e" font-family="Georgia,serif" font-size="30" font-weight="bold">'+reference+'</text>'+
      '<path d="M88 '+(refY+52)+' H720" stroke="#d6a64e" stroke-width="3" opacity=".9"/>'+
      '<text x="88" y="1575" fill="#e8c77d" font-family="Arial,sans-serif" font-size="18" letter-spacing="3">UMA MENSAGEM · UMA PALAVRA · UM PROPÓSITO</text>'+
      '<text x="88" y="1618" fill="#b9c4ce" font-family="Arial,sans-serif" font-size="17" letter-spacing="2">'+metaDate+'</text>'+
      '<rect x="1120" y="0" width="80" height="1697" fill="#061321" opacity=".12"/>'+
      '</svg>';
    const objectUrl=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
    try {
      const image=new Image();
      await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('Não foi possível preparar a capa editorial.'));image.src=objectUrl;});
      const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=1697;
      const context=canvas.getContext('2d');
      if(!context) throw new Error('Não foi possível preparar a imagem da capa.');
      context.drawImage(image,0,0,1200,1697);
      const jpeg=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Falha ao converter a capa.')),'image/jpeg',0.9));
      return new Uint8Array(await jpeg.arrayBuffer());
    } finally { URL.revokeObjectURL(objectUrl); }
  }

  async function buildMessagePdf(items: Message[]): Promise<Blob> {
    const encoder=new TextEncoder();
    const coverImages=await Promise.all(items.map(item=>createEditorialCoverJpeg(item)));
    const pages:string[][]=[];
    const bodyPages=new Set<number>();
    const coverPageItemIndexes=new Map<number,number>();
    let page=-1, y=0;
    const add=(command:string)=>pages[page].push(command);
    const rect=(x:number,top:number,w:number,h:number,color:string)=>add(color+' rg '+x+' '+(842-top-h)+' '+w+' '+h+' re f');
    const text=(value:string,x:number,top:number,size:number,font='F1',color='0.12 0.17 0.24')=>{
      let result='';
      const cp1252:Record<number,number>={8364:128,8218:130,402:131,8222:132,8230:133,8224:134,8225:135,710:136,8240:137,352:138,8249:139,338:140,381:142,8216:145,8217:146,8220:147,8221:148,8226:149,8211:150,8212:151,732:152,8482:153,353:154,8250:155,339:156,382:158,376:159};
      for(const char of value){
        const code=char.codePointAt(0)||63, byte=code>255?(cp1252[code]||63):code;
        if(byte===40||byte===41||byte===92) result+='\\'+String.fromCharCode(byte);
        else if(byte<32||byte>126) result+='\\'+byte.toString(8).padStart(3,'0');
        else result+=String.fromCharCode(byte);
      }
      add('BT /'+font+' '+size+' Tf '+color+' rg 1 0 0 1 '+x+' '+(842-top-size)+' Tm ('+result+') Tj ET');
    };
    const wrap=(value:string,max:number)=>{
      const result:string[]=[];
      (value||'').split(/\r?\n/).forEach(paragraph=>{
        if(!paragraph.trim()){result.push('');return;}
        let current='';
        paragraph.split(/\s+/).forEach(word=>{
          if(current&&(current+' '+word).length>max){result.push(current);current=word;}
          else current=current?current+' '+word:word;
        });
        if(current) result.push(current);
      });
      return result;
    };
    const startCover=(item:Message,itemIndex:number)=>{
      pages.push([]);page=pages.length-1;
      coverPageItemIndexes.set(page,itemIndex);
      add('q 595 0 0 842 0 0 cm /Cover Do Q');
    };
    const startBodyPage=()=>{
      pages.push([]);page=pages.length-1;bodyPages.add(page);
      rect(0,0,595,47,'0.035 0.075 0.13');
      rect(0,47,595,3,'0.88 0.63 0.25');
      rect(42,15,3,18,'0.88 0.63 0.25');
      text('MEU PÚLPITO 2.0',54,15,8,'F2','0.96 0.79 0.47');
      text('REVISTA DE PREGAÇÃO',420,16,7,'F1','0.78 0.82 0.88');
      y=68;
    };
    const ensure=(height:number)=>{if(y+height>790)startBodyPage();};
    const paragraph=(value:string,opts:{size?:number;indent?:number;max?:number;leading?:number;color?:string;bold?:boolean}={})=>{
      const size=opts.size||10.5,leading=opts.leading||13.5,indent=opts.indent||0,lines=wrap(value,opts.max||94);
      lines.forEach(part=>{ensure(leading+2);if(part)text(part,48+indent,y,size,opts.bold?'F2':'F1',opts.color||'0.14 0.18 0.24');y+=leading;});
      y+=4;
    };
    const sectionHeight=(label:string)=>19+wrap(label.toLocaleUpperCase('pt-BR'),74).length*9;
    const section=(number:string,label:string)=>{
      const parts=wrap(label.toLocaleUpperCase('pt-BR'),74),h=19+parts.length*9;
      ensure(h+9);rect(42,y,511,h,'0.055 0.12 0.20');rect(42,y,5,h,'0.88 0.63 0.25');
      if(number)text(number,56,y+6,8,'F2','0.96 0.79 0.47');
      parts.forEach((part,i)=>text(part,number?88:58,y+5+i*9,8,'F2','1 1 1'));
      y+=h+9;
    };
    const verseCard=(value:string)=>{
      const parts=wrap(value,78),h=24+parts.length*12;
      ensure(h+8);rect(48,y,495,h,'0.96 0.94 0.88');rect(48,y,4,h,'0.88 0.63 0.25');
      text('REFERÊNCIA BÍBLICA',63,y+6,6.5,'F2','0.55 0.39 0.17');
      parts.forEach((part,i)=>text(part,63,y+15+i*12,9,i===0?'F2':'F1','0.18 0.20 0.22'));
      y+=h+8;
    };
    const estimateTopic=(topic:Topic)=>{
      const count=(value:string,max:number)=>wrap(value||'',max).filter(Boolean).length;
      return sectionHeight('TÓPICO — '+(topic.title||'Sem título'))+9+
        (topic.verse?32+count(topic.verse,78)*12:0)+
        (topic.explanation?count(topic.explanation,94)*13.5+4:0)+
        (topic.application?12+count(topic.application,88)*13.5+4:0)+
        (topic.illustration?12+count(topic.illustration,88)*13.5+4:0);
    };
    items.forEach((item,index)=>{
      startCover(item,index);
      startBodyPage();
      text('PREPARAÇÃO E PALAVRA',42,y,7,'F2','0.58 0.40 0.18');
      text('DATA  '+(item.date||'NÃO INFORMADA'),430,y,7,'F1','0.43 0.48 0.55');
      y+=22;section('01','Introdução');paragraph(item.introduction||'Sem conteúdo registrado.');
      item.topics.forEach((topic,i)=>{
        const estimate=estimateTopic(topic);
        if(y+estimate>790&&estimate<700)startBodyPage();
        section(String(i+2).padStart(2,'0'),'Tópico '+(i+1)+(topic.title?'  /  '+topic.title:''));
        if(topic.verse)verseCard(topic.verse);
        if(topic.explanation)paragraph(topic.explanation);
        if(topic.application){ensure(12+wrap(topic.application,88).length*13.5+4);text('APLICAÇÃO',48,y,7,'F2','0.58 0.40 0.18');y+=12;paragraph(topic.application,{indent:9});}
        if(topic.illustration){ensure(12+wrap(topic.illustration,88).length*13.5+4);text('ILUSTRAÇÃO OU EXEMPLO',48,y,7,'F2','0.58 0.40 0.18');y+=12;paragraph(topic.illustration,{indent:9});}
      });
      const conclusionHeight=sectionHeight('Conclusão e apelo')+wrap(item.conclusion||'Sem conteúdo registrado.',94).length*13.5+13;
      if(y+conclusionHeight>790&&conclusionHeight<700)startBodyPage();
      section('','Conclusão e apelo');paragraph(item.conclusion||'Sem conteúdo registrado.');
      if(item.notes?.trim()){
        const noteHeight=sectionHeight('Notas particulares')+wrap(item.notes,94).length*13.5+13;
        if(y+noteHeight>790&&noteHeight<700)startBodyPage();
        section('','Notas particulares');paragraph(item.notes);
      }
    });
    bodyPages.forEach(pageIndex=>{
      const commands=pages[pageIndex];
      commands.push('0.88 0.63 0.25 RG 42 42 m 553 42 l S');
      commands.push('BT /F1 7 Tf 0.43 0.48 0.55 rg 1 0 0 1 42 27 Tm (MEU PULPITO 2.0  |  REVISTA DE PREGACAO) Tj ET');
      commands.push('BT /F2 7 Tf 0.43 0.48 0.55 rg 1 0 0 1 520 27 Tm ('+(pageIndex+1)+' / '+pages.length+') Tj ET');
    });
    const pageIds=pages.map((_,i)=>7+i*2);
    const imageIds=items.map((_,i)=>7+pages.length*2+i);
    type PdfObject=string|{prefix:string;data:Uint8Array;suffix:string};
    const objects:PdfObject[]=[];
    objects[1]='<< /Type /Catalog /Pages 2 0 R >>';
    objects[2]='<< /Type /Pages /Kids ['+pageIds.map(id=>id+' 0 R').join(' ')+'] /Count '+pages.length+' >>';
    objects[3]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[4]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    objects[5]='<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>';
    objects[6]='<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>';
    pages.forEach((commands,i)=>{
      const pageId=pageIds[i],contentId=pageId+1,stream=commands.join('\n'),coverIndex=coverPageItemIndexes.get(i);
      const imageResource=coverIndex===undefined?'':' /XObject << /Cover '+imageIds[coverIndex]+' 0 R >>';
      objects[pageId]='<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >>'+imageResource+' >> /Contents '+contentId+' 0 R >>';
      objects[contentId]='<< /Length '+encoder.encode(stream).length+' >>\nstream\n'+stream+'\nendstream';
    });
    coverImages.forEach((image,index)=>{
      objects[imageIds[index]]={prefix:'<< /Type /XObject /Subtype /Image /Width 1200 /Height 1697 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.length+' >>\nstream\n',data:image,suffix:'\nendstream'};
    });
    const chunks:Uint8Array[]=[];let byteLength=0;
    const append=(chunk:Uint8Array)=>{chunks.push(chunk);byteLength+=chunk.length;};
    const ascii=(value:string)=>encoder.encode(value);
    append(ascii('%PDF-1.4\n'));
    const offsets:number[]=[0];
    for(let i=1;i<objects.length;i++){
      offsets[i]=byteLength;append(ascii(i+' 0 obj\n'));
      const object=objects[i];
      if(typeof object==='string')append(ascii(object));
      else {append(ascii(object.prefix));append(object.data);append(ascii(object.suffix));}
      append(ascii('\nendobj\n'));
    }
    const xref=byteLength;
    let trailer='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
    for(let i=1;i<objects.length;i++)trailer+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';
    trailer+='trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
    append(ascii(trailer));
    const pdfBytes=new Uint8Array(byteLength);let cursor=0;
    chunks.forEach(chunk=>{pdfBytes.set(chunk,cursor);cursor+=chunk.length;});
    return new Blob([pdfBytes],{type:'application/pdf'});
  }
  async function downloadMessagePdf(item: Message) {
    try {
      const blob=await buildMessagePdf([item]);
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download=(item.title||'mensagem').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-')+'.pdf';link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),2000);
    } catch(error) {
      console.error('Falha ao gerar PDF editorial.',error);
      window.alert('Não foi possível gerar o PDF agora. Tente novamente.');
    }
  }
  async function shareMessagePdfWhatsApp(item: Message) {
    try {
      const blob=await buildMessagePdf([item]);
      const file=new File([blob],(item.title||'mensagem')+'.pdf',{type:'application/pdf'});
      const shareText='Mensagem: '+(item.title||'Mensagem')+(item.reference?' — '+item.reference:'');
      if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
        try { await navigator.share({files:[file],title:item.title||'Meu Púlpito',text:shareText});return; }
        catch(error){if(error instanceof Error&&error.name==='AbortError')return;}
      }
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download=(item.title||'mensagem')+'.pdf';link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),2000);
      window.open('https://wa.me/?text='+encodeURIComponent(shareText),'_blank','noopener,noreferrer');
      window.alert('O PDF foi baixado. No WhatsApp, abra a conversa e anexe o arquivo PDF baixado.');
    } catch(error) {
      console.error('Falha ao preparar PDF para WhatsApp.',error);
      window.alert('Não foi possível preparar o PDF para compartilhar. Tente novamente.');
    }
  }
  async function downloadAllMessagesPdf() {
    if(!messages.length){window.alert('Ainda não há mensagens para exportar.');return;}
    try {
      const blob=await buildMessagePdf(messages);
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download='meu-pulpito-biblioteca.pdf';link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),2000);
    } catch(error) {
      console.error('Falha ao gerar PDF da biblioteca.',error);
      window.alert('Não foi possível gerar o PDF da biblioteca. Tente novamente.');
    }
  }
  async function shareAllMessagesPdfWhatsApp() {
    if(!messages.length){window.alert('Ainda não há mensagens para compartilhar.');return;}
    try {
      const blob=await buildMessagePdf(messages);
      const file=new File([blob],'meu-pulpito-biblioteca.pdf',{type:'application/pdf'});
      if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
        try { await navigator.share({files:[file],title:'Biblioteca Meu Púlpito',text:'Biblioteca de mensagens do Meu Púlpito'});return; }
        catch(error){if(error instanceof Error&&error.name==='AbortError')return;}
      }
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download='meu-pulpito-biblioteca.pdf';link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),2000);
      window.open('https://wa.me/?text='+encodeURIComponent('Minha biblioteca de mensagens do Meu Púlpito está em PDF.'),'_blank','noopener,noreferrer');
      window.alert('O PDF da biblioteca foi baixado. No WhatsApp, abra a conversa e anexe o arquivo PDF baixado.');
    } catch(error) {
      console.error('Falha ao preparar biblioteca em PDF.',error);
      window.alert('Não foi possível preparar o PDF da biblioteca. Tente novamente.');
    }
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
      const nextMessages = mergeMessages(messages, [imported]);
      persistMessagesLocally(nextMessages);
      setMessages(nextMessages);
      setMessageFolders(current => current.includes(imported.folder || 'Geral') ? current : [...current, imported.folder || 'Geral']);
      setActiveMessageFolder('Todas');
      setActiveMessageId('');
      setPage('messages');
      if (authUser && syncReady) {
        setCloudStatus(isOnline ? 'Pregação importada neste dispositivo. Preparando sincronização...' : 'Pregação importada neste dispositivo e aguardando internet para sincronizar.');
      }
      window.alert('Pregação importada para sua biblioteca com sucesso!');
    } catch {
      window.alert('Não foi possível importar. Escolha um arquivo de pregação exportado pelo Meu Púlpito.');
    }
    event.target.value = '';
  }

  async function exportMessageWord(item: Message) {
    try {
      const coverImage=await createEditorialCoverJpeg(item);
      const xmlEsc=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
      const run=(value:string,opts:{bold?:boolean;color?:string;size?:number;font?:string;italic?:boolean}={})=>{
        const props=(opts.bold?'<w:b/>':'')+(opts.italic?'<w:i/>':'')+(opts.color?'<w:color w:val="'+opts.color+'"/>':'')+(opts.size?'<w:sz w:val="'+(opts.size*2)+'"/>':'')+(opts.font?'<w:rFonts w:ascii="'+opts.font+'" w:hAnsi="'+opts.font+'"/>':'');
        return '<w:r><w:rPr>'+props+'</w:rPr><w:t xml:space="preserve">'+xmlEsc(value)+'</w:t></w:r>';
      };
      const para=(value:string,opts:{style?:string;bold?:boolean;color?:string;size?:number;font?:string;italic?:boolean;align?:string;before?:number;after?:number;keep?:boolean;keepLines?:boolean;shade?:string;leftBorder?:string}={})=>{
        const ppr=(opts.style?'<w:pStyle w:val="'+opts.style+'"/>':'')+
          '<w:spacing w:before="'+(opts.before??0)+'" w:after="'+(opts.after??90)+'" w:line="300" w:lineRule="auto"/>'+
          (opts.align?'<w:jc w:val="'+opts.align+'"/>':'')+(opts.keep?'<w:keepNext/>':'')+(opts.keepLines===false?'':'<w:keepLines/>')+
          (opts.shade?'<w:shd w:val="clear" w:color="auto" w:fill="'+opts.shade+'"/>':'')+
          (opts.leftBorder?'<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="'+opts.leftBorder+'"/></w:pBdr>':'');
        const pieces=(value||'').split(/\r?\n/);
        const runs=pieces.map((part,i)=>(i?'<w:r><w:br/></w:r>':'')+run(part,opts)).join('');
        return '<w:p><w:pPr>'+ppr+'</w:pPr>'+runs+'</w:p>';
      };
      const cell=(paragraphs:string[],fill:string,leftColor='D6A544')=>{
        return '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblCellMar><w:top w:w="130" w:type="dxa"/><w:left w:w="220" w:type="dxa"/><w:bottom w:w="130" w:type="dxa"/><w:right w:w="240" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="9000"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="9000" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="'+fill+'"/><w:tcBorders><w:left w:val="single" w:sz="28" w:color="'+leftColor+'"/></w:tcBorders></w:tcPr>'+paragraphs.join('')+'</w:tc></w:tr></w:tbl>';
      };
      const heading=(label:string,number?:string)=>cell([
        para((number?number+'   ':'')+label.toLocaleUpperCase('pt-BR'),{bold:true,color:'FFFFFF',size:10,font:'Arial',after:40,keep:true})
      ],'10243B');
      const verse=(value:string)=>cell([
        para('REFERÊNCIA BÍBLICA',{bold:true,color:'98702D',size:8,font:'Arial',after:30,keep:true}),
        para(value,{bold:true,color:'342C20',size:11,font:'Georgia',after:40})
      ],'F5F0E5');
      const body=(value:string)=>para(value||'Conteúdo não registrado.',{size:11,font:'Calibri',color:value?'263445':'8993A0',after:90});
      const parts:string[]=[];
      const coverDrawing='<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing>'+
        '<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="6355080" cy="8961120"/><wp:docPr id="1" name="Capa editorial do sermão"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'+
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="capa-editorial.jpg"/><pic:cNvPicPr/></pic:nvPicPr>'+
        '<pic:blipFill><a:blip r:embed="rId3"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'+
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6355080" cy="8961120"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'+
        '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
      parts.push(coverDrawing);
      parts.push('<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:t></w:t></w:r></w:p>');
      parts.push(para('MEU PÚLPITO 2.0  /  REVISTA DE PREGAÇÃO',{bold:true,color:'A77724',size:8,font:'Arial',after:60}));
      parts.push(para(item.title||'Mensagem sem título',{bold:true,color:'10243B',size:23,font:'Georgia',after:80,keep:true}));
      parts.push(para((item.reference||'Sem referência bíblica')+'     ·     '+(item.date||'Data não informada'),{bold:true,color:'98702D',size:10,font:'Arial',after:220}));
      parts.push(heading('Introdução','01'));
      parts.push(body(item.introduction));
      item.topics.forEach((topic,index)=>{
        parts.push(heading(topic.title||('Tópico '+(index+1)),String(index+2).padStart(2,'0')));
        if(topic.verse)parts.push(verse(topic.verse));
        if(topic.explanation){parts.push(para('REFLEXÃO',{bold:true,color:'A77724',size:8,font:'Arial',after:40,keep:true}));parts.push(body(topic.explanation));}
        if(topic.application){parts.push(para('APLICAÇÃO',{bold:true,color:'A77724',size:8,font:'Arial',after:40,keep:true}));parts.push(body(topic.application));}
        if(topic.illustration){parts.push(para('ILUSTRAÇÃO OU EXEMPLO',{bold:true,color:'A77724',size:8,font:'Arial',after:40,keep:true}));parts.push(body(topic.illustration));}
      });
      parts.push(heading('Conclusão e apelo'));
      parts.push(body(item.conclusion));
      if(item.notes?.trim()){parts.push(heading('Notas particulares'));parts.push(body(item.notes));}
      const documentXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'+parts.join('')+
        '<w:sectPr><w:titlePg/><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="780" w:right="820" w:bottom="820" w:left="820" w:header="420" w:footer="420" w:gutter="0"/></w:sectPr></w:body></w:document>';
      const stylesXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:color w:val="263445"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="340" w:lineRule="auto"/><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
      const footerXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="8" w:space="7" w:color="D6A544"/></w:pBdr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="87909B"/><w:sz w:val="16"/></w:rPr><w:t>MEU PÚLPITO 2.0  •  REVISTA DE PREGAÇÃO     |     </w:t></w:r><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>';
      const contentTypes='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>';
      const rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
      const docRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/cover.jpg"/></Relationships>';
      const encoder=new TextEncoder();
      const crcTable=(()=>{const table:number[]=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);table[n]=c>>>0;}return table;})();
      const crc32=(data:Uint8Array)=>{let crc=0xFFFFFFFF;for(let i=0;i<data.length;i++)crc=crcTable[(crc^data[i])&0xFF]^(crc>>>8);return (crc^0xFFFFFFFF)>>>0;};
      const bytes:number[]=[],central:number[]=[];
      const put16=(target:number[],value:number)=>{target.push(value&255,(value>>>8)&255);};
      const put32=(target:number[],value:number)=>{target.push(value&255,(value>>>8)&255,(value>>>16)&255,(value>>>24)&255);};
      const files=[
        {name:'[Content_Types].xml',content:contentTypes},
        {name:'_rels/.rels',content:rootRels},
        {name:'word/document.xml',content:documentXml},
        {name:'word/styles.xml',content:stylesXml},
        {name:'word/footer1.xml',content:footerXml},
        {name:'word/_rels/document.xml.rels',content:docRels},
        {name:'word/media/cover.jpg',content:coverImage}
      ];
      files.forEach(file=>{
        const name=encoder.encode(file.name),data=typeof file.content==='string'?encoder.encode(file.content):file.content,crc=crc32(data),offset=bytes.length;
        put32(bytes,0x04034B50);put16(bytes,20);put16(bytes,0x0800);put16(bytes,0);put16(bytes,0);put16(bytes,0x21);
        put32(bytes,crc);put32(bytes,data.length);put32(bytes,data.length);put16(bytes,name.length);put16(bytes,0);
        for(const byte of name)bytes.push(byte);
        for(const byte of data)bytes.push(byte);
        put32(central,0x02014B50);put16(central,20);put16(central,20);put16(central,0x0800);put16(central,0);put16(central,0);put16(central,0x21);
        put32(central,crc);put32(central,data.length);put32(central,data.length);put16(central,name.length);put16(central,0);put16(central,0);
        put16(central,0);put16(central,0);put32(central,0);put32(central,offset);central.push(...name);
      });
      const centralOffset=bytes.length;
      bytes.push(...central);
      put32(bytes,0x06054B50);put16(bytes,0);put16(bytes,0);put16(bytes,files.length);put16(bytes,files.length);
      put32(bytes,central.length);put32(bytes,centralOffset);put16(bytes,0);
      const blob=new Blob([new Uint8Array(bytes)],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download=(item.title||'mensagem').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-')+'.docx';a.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),2000);
    } catch(error) {
      console.error('Falha ao gerar DOCX editorial.',error);
      window.alert('Não foi possível gerar o arquivo Word agora. Tente novamente.');
    }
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
    const rawQuery = value.trim().replace(/\s+/g, ' ');
    if (!rawQuery) { setReferenceError('Digite uma referência, como Mateus 6:5-15 ou Mateus 6 5 15.'); return; }
    // Aceita também a referência digitada apenas com espaços:
    // "Mateus 6 5" => "Mateus 6:5" e "Mateus 6 5 15" => "Mateus 6:5-15".
    const plainReference = rawQuery.match(/^(.+?)\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/);
    const query = plainReference
      ? plainReference[1] + ' ' + plainReference[2] + ':' + plainReference[3] + (plainReference[4] ? '-' + plainReference[4] : '')
      : rawQuery;
    setReferenceError('');
    try {
      const url = BIBLE_API + '/parse?q=' + encodeURIComponent(query) + '&version=' + encodeURIComponent(readerVersion) + '&locale=pt-br';
      const response = await fetch(url);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message || 'Referência não reconhecida.');
      const parsed = payload.data;
      const matchingBook = bibleBooks.find(book => book.slug.en === parsed.book_slug || book.slug['pt-br'] === parsed.book_slug);
      if (!matchingBook) throw new Error('Não encontrei esse livro na lista bíblica.');
      if (readerVersionInfo.testament === 'new' && matchingBook.testament === 'old') throw new Error('A tradução ' + readerVersionInfo.short + ' contém somente o Novo Testamento. Escolha um livro do Novo Testamento.');
      setSelectedBookSlug(matchingBook.slug.en || matchingBook.slug['pt-br']);
      setSelectedChapter(parsed.chapter);
      setFocusVerseStart(parsed.verse_start ?? null);
      setFocusVerseEnd(parsed.verse_end ?? parsed.verse_start ?? null);
      setReferenceInput(query);
      setChapterSearch('');
    } catch (error) {
      setReferenceError(error instanceof Error ? error.message : 'Não foi possível localizar essa referência.');
    }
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
      if (wholeBibleSearchVersion === 'onbv' || wholeBibleSearchVersion === 'jfaal' || wholeBibleSearchVersion === 'ntbbr' || wholeBibleSearchVersion === 'bpm' || wholeBibleSearchVersion === 'blpt') {
        const localData = wholeBibleSearchVersion === 'onbv' ? onbvData : wholeBibleSearchVersion === 'jfaal' ? jfaalData : wholeBibleSearchVersion === 'ntbbr' ? ntbbrData : wholeBibleSearchVersion === 'bpm' ? bpmData : blptData;
        const localError = wholeBibleSearchVersion === 'onbv' ? onbvError : wholeBibleSearchVersion === 'jfaal' ? jfaalError : wholeBibleSearchVersion === 'ntbbr' ? ntbbrError : wholeBibleSearchVersion === 'bpm' ? bpmError : blptError;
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

  const sections = activeMessage ? [
    { title: 'Introdução', verse: '', text: activeMessage.introduction || 'Adicione a introdução no editor da mensagem.' },
    ...activeMessage.topics.map(topic => ({ title: topic.title || 'Tópico', verse: topic.verse || '', text: [topic.explanation, topic.application, topic.illustration].filter(Boolean).join('\n\n') || 'Sem conteúdo neste tópico.' })),
    { title: 'Conclusão', verse: '', text: activeMessage.conclusion || 'Adicione a conclusão no editor da mensagem.' }
  ] : [];
  const slideItems = activeMessage ? [
    { title: activeMessage.title, text: activeMessage.reference },
    { title: 'Introdução', text: activeMessage.introduction },
    ...activeMessage.topics.map(topic => ({ title: topic.title || 'Tópico', text: [topic.verse, topic.explanation, topic.application].filter(Boolean).join('\n\n') })),
    { title: 'Conclusão', text: activeMessage.conclusion }
  ] : [];
  const timerPercent = duration > 0 ? secondsLeft / (duration * 60) : 1;
  const timerTone = timerPercent <= 0.2 ? 'timer-danger' : timerPercent <= 0.5 ? 'timer-warning' : 'timer-normal';
  const timerLabel = String(Math.floor(secondsLeft / 60)).padStart(2, '0') + ':' + String(secondsLeft % 60).padStart(2, '0');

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
        <div style={{display:'grid',gridTemplateColumns:'repeat(12,minmax(0,1fr))',gap:8,alignItems:'end',minHeight:150}}>
          {monthly.map(item=><div key={item.month} style={{display:'flex',flexDirection:'column',alignItems:'center',gap:6,minWidth:0}}><strong style={{fontSize:12}}>{item.count || ''}</strong><div title={item.count+' ministração(ões)'} style={{width:'100%',height:Math.max(5,item.count/maxMonthly*95),background:'var(--accent, #b38a4c)',borderRadius:5,opacity:item.count?1:.18}}/><small style={{fontSize:10,textTransform:'capitalize'}}>{item.month}</small></div>)}
        </div>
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
      <section className="welcome-card">
        <div className="welcome-copy">
          <span className="eyebrow">SEU ESPAÇO DE PREPARAÇÃO</span>
          <h2>Prepare a mensagem. <em>Cuide do propósito.</em></h2>
          <p>Organize seus estudos, guarde suas ideias e tenha tudo à mão quando chegar a hora de ministrar.</p>
          <Button onClick={openNewMessage}><Plus size={17} /> Criar mensagem</Button>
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
      <div className="editor-toolbar"><Button variant="ghost" onClick={() => setPage('messages')}><ArrowLeft size={17} /> Voltar</Button><span className="save-hint"><CheckCircle2 size={15} /> Rascunho guardado automaticamente neste dispositivo</span><Button onClick={saveDraft} disabled={!draft.title.trim()}>Salvar mensagem</Button></div>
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
        <div className="section-heading"><div><span className="eyebrow">DESENVOLVIMENTO</span><h3>Tópicos da mensagem</h3></div></div>
        {draft.topics.map((topic,index) => <div className="topic-editor" key={topic.id}>
          <div className="topic-heading"><strong>Tópico {index + 1}</strong><button className="icon-button danger-icon" onClick={() => updateDraft({topics:draft.topics.filter(item => item.id !== topic.id)})} aria-label="Remover tópico"><Trash2 size={16} /></button></div>
          <label className="field-label">Título do tópico<input value={topic.title} onChange={e => updateTopic(topic.id,{title:e.target.value})} placeholder="Ex.: A confiança em Deus" /></label>
          <label className="field-label">Versículo base<input value={topic.verse} onChange={e => updateTopic(topic.id,{verse:e.target.value})} placeholder="Referência ou texto bíblico" /></label>
          <label className="field-label">Explicação e observações<textarea rows={3} value={topic.explanation} onChange={e => updateTopic(topic.id,{explanation:e.target.value})} placeholder="Desenvolva a ideia principal..." /></label>
          <div className="form-row">
            <label className="field-label">Aplicação<textarea rows={3} value={topic.application} onChange={e => updateTopic(topic.id,{application:e.target.value})} placeholder="Como aplicar à vida?" /></label>
            <label className="field-label">Ilustração ou exemplo<textarea rows={3} value={topic.illustration} onChange={e => updateTopic(topic.id,{illustration:e.target.value})} placeholder="História, exemplo ou comparação..." /></label>
          </div>
          <div className="topic-add-below"><Button variant="secondary" onClick={() => updateDraft({topics:[...draft.topics.slice(0,index+1),blankTopic(),...draft.topics.slice(index+1)]})}><Plus size={16} /> Adicionar tópico abaixo</Button></div>
        </div>)}
        {draft.topics.length === 0 && <Button variant="secondary" onClick={() => updateDraft({topics:[blankTopic()]})}><Plus size={16} /> Adicionar primeiro tópico</Button>}
      </section>
      <section className="panel form-panel"><span className="eyebrow">ENCERRAMENTO</span><h3>Conclusão e apelo</h3><textarea rows={4} value={draft.conclusion} onChange={e => updateDraft({conclusion:e.target.value})} placeholder="Registre a conclusão, o convite e os pontos finais..." /></section>
      <section className="panel form-panel"><span className="eyebrow">USO PESSOAL</span><h3>Notas particulares</h3><textarea rows={3} value={draft.notes} onChange={e => updateDraft({notes:e.target.value})} placeholder="Lembretes para sua preparação..." /></section>
      <div className="bottom-save"><Button onClick={saveDraft} disabled={!draft.title.trim()}>Salvar mensagem</Button></div>
    </div>;
  }

  function renderPreach() {
    if (!activeMessage) return <EmptyState icon={<MonitorPlay />} title="Mensagem não encontrada" text="Escolha uma mensagem na biblioteca." />;
    const current = sections[Math.min(sectionIndex, Math.max(0, sections.length - 1))];
    return <div className={'preach-layout preach-accent-' + preachAccent + (preachFocusMode ? ' preach-focus-mode' : '') + (preachVisualAlerts && secondsLeft <= 300 ? ' timer-alert-glow' : '')}>
      <div className="preach-top"><Button variant="ghost" onClick={() => {setTimerRunning(false);setPage('messages');setPreachFocusMode(false);}}><ArrowLeft size={17} /> Sair do modo pregação</Button><span className="live-label"><span /> MODO PREGAÇÃO</span><Button variant="secondary" onClick={() => { setHistoryDate(today()); setHistoryPlace(''); setHistoryNotes(''); setPage('history'); }}><BookMarked size={15}/> Registrar ministração</Button><Button variant="secondary" onClick={() => setPreachFocusMode(value => !value)}>{preachFocusMode ? 'Mostrar painel' : 'Tela limpa'}</Button><button className="icon-button" onClick={() => document.documentElement.requestFullscreen?.()} aria-label="Tela cheia"><MonitorPlay size={18} /></button></div>
      <div className="preach-content">
        {!preachFocusMode && <p className="presentation-shortcuts">Atalhos: ← → ou Page Up / Page Down para navegar · Espaço para iniciar/pausar o cronômetro · Home/End para início/fim</p>}
        <div className="preach-reading-tools"><span className="eyebrow">TAMANHO DO TEXTO</span><Button variant="secondary" onClick={() => setPreachFontSize(value => Math.max(20,value-2))} disabled={preachFontSize<=20}>A−</Button><strong>{preachFontSize}px</strong><Button variant="secondary" onClick={() => setPreachFontSize(value => Math.min(48,value+2))} disabled={preachFontSize>=48}>A+</Button><Button variant="ghost" onClick={() => setPreachFontSize(30)}>Restaurar</Button></div>
        <nav className="preach-section-nav" aria-label="Navegação rápida da pregação">
          {sections.map((section, index) => <button key={index} type="button" onClick={() => document.getElementById('preach-section-' + index)?.scrollIntoView({behavior:'smooth',block:'start'})}>{String(index + 1).padStart(2,'0')} · {section.title}</button>)}
        </nav>
        <div className="preach-continuous-reading">
          {sections.map((section, index) => <section className="preach-section" id={'preach-section-' + index} key={index}>
            <span className="eyebrow">PARTE {index + 1} DE {sections.length}</span>
            <h1>{section.title}</h1>
            {section.verse && <div className="preach-verse-reference" style={{display:"flex",alignItems:"center",gap:12,margin:"18px 0",padding:"14px 18px",borderLeft:"4px solid var(--accent, #c9a45a)",borderRadius:10,background:"rgba(201,164,90,.10)",color:"var(--text, inherit)"}}><BookOpen size={20} /><span style={{display:"grid",gap:5}}><strong style={{fontSize:".72em",letterSpacing:".12em",textTransform:"uppercase"}}>Referência bíblica</strong><span>{section.verse}</span></span></div>}
            <p style={{fontSize:preachFontSize,lineHeight:1.65,whiteSpace:'pre-wrap'}}>{section.text}</p>
          </section>)}
        </div>
      </div>
      <div className="preach-message-title">
        <div className="preach-message-reference"><span className="eyebrow">VERSÍCULO-BASE</span><strong>{activeMessage.reference}</strong></div>
        <div className="preach-message-theme"><span className="eyebrow">TEMA DA MENSAGEM</span><h2>{activeMessage.title}</h2></div>
      </div>
      <aside className={'timer-panel ' + timerTone}>
        <div className="timer-readouts"><div className="timer-remaining"><span className="eyebrow">TEMPO RESTANTE</span><strong>{timerLabel}</strong></div><div className="preach-current-time"><span className="eyebrow">HORA ATUAL</span><strong>{clockNow.toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit',hour12:false})}</strong></div></div>{preachVisualAlerts && secondsLeft <= 300 && secondsLeft > 0 && <span className="timer-alert-caption">{secondsLeft <= 60 ? 'ÚLTIMO MINUTO' : secondsLeft <= 120 ? 'FALTAM 2 MINUTOS' : 'FALTAM 5 MINUTOS'}</span>}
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
      <div className="editor-toolbar"><Button variant="ghost" onClick={() => setPage('messages')}><ArrowLeft size={17} /> Voltar</Button><span className="save-hint">Prévia da apresentação · {slideIndex + 1}/{slideItems.length}</span><Button variant="secondary" onClick={() => document.documentElement.requestFullscreen?.()}><MonitorPlay size={16} /> Tela cheia</Button></div>
      <p className="presentation-shortcuts">Atalhos: ← → ou Page Up / Page Down para navegar · Home/End para primeiro/último slide</p>
      <div className="slide-canvas"><span className="slide-brand">MEU PÚLPITO</span><div><span className="eyebrow">{activeMessage.reference}</span><h1>{current.title}</h1><p>{current.text || 'Adicione o conteúdo deste slide no editor da mensagem.'}</p></div><span className="slide-number">{String(slideIndex + 1).padStart(2,'0')}</span></div>
      <div className="preach-controls"><Button variant="secondary" onClick={() => setSlideIndex(value => Math.max(0,value - 1))} disabled={slideIndex === 0}><ChevronLeft /> Anterior</Button><span>Slide {slideIndex + 1} de {slideItems.length}</span><Button onClick={() => setSlideIndex(value => Math.min(slideItems.length - 1,value + 1))} disabled={slideIndex >= slideItems.length - 1}>Próximo <ChevronRight /></Button></div>
      <p className="muted center-text">Esta versão cria uma prévia local dos slides. A projeção sincronizada entre dispositivos será adicionada na etapa de conexão em nuvem.</p>
    </div>;
  }

  async function prepareBibleOffline() {
    if (!chapterData || !booksLoaded) return;
    if (!isOnline || !navigator.onLine) {
      setOfflineBibleStatus('missing');
      setOfflineBibleMessage('Conecte-se à internet para preparar este conteúdo para uso offline.');
      return;
    }
    if (typeof caches === 'undefined') {
      setOfflineBibleStatus('error');
      setOfflineBibleMessage('Este navegador não oferece armazenamento de conteúdo offline.');
      return;
    }
    setOfflineBibleStatus('preparing');
    setOfflineBibleMessage('Preparando a lista de livros e baixando o conteúdo selecionado...');
    try {
      const apiCache = await caches.open(API_BIBLE_CACHE_NAME);
      const booksResponse = await fetch(BIBLE_BOOKS_API_URL);
      if (!booksResponse.ok) throw new Error('Não foi possível preparar a lista de livros da Bíblia.');
      const booksCopy = booksResponse.clone();
      const booksPayload = await booksResponse.json();
      if (!Array.isArray(booksPayload.data) || booksPayload.data.length === 0) throw new Error('A fonte não retornou a lista de livros.');
      await apiCache.put(BIBLE_BOOKS_API_URL, booksCopy);
      const prepareVersion = async (versionId: string) => {
        const versionInfo = OPEN_BIBLE_VERSIONS.find(version => version.id === versionId);
        if (isLocalBibleVersion(versionId)) {
          const url = localBibleAssetUrl(versionId);
          const response = await fetch(url);
          if (!response.ok) throw new Error('Não foi possível baixar o arquivo completo da tradução ' + (versionInfo?.short || versionId) + '.');
          const copy = response.clone();
          const payload = await response.json();
          if (!Array.isArray(payload.books) || !versionInfo || payload.books.length !== versionInfo.books) throw new Error('O arquivo da tradução ' + (versionInfo?.short || versionId) + ' não passou pela validação de integridade.');
          const localCache = await caches.open(LOCAL_BIBLE_CACHE_NAME);
          await localCache.put(url, copy);
          return { short: versionInfo.short, complete: true };
        }
        const url = apiBibleChapterUrl(versionId, selectedBookSlug, selectedChapter);
        const response = await fetch(url);
        const copy = response.clone();
        const payload = await response.json();
        if (!response.ok || !payload?.data) throw new Error(payload?.error?.message || 'Não foi possível baixar o capítulo da tradução ' + (versionInfo?.short || versionId) + '.');
        await apiCache.put(url, copy);
        return { short: versionInfo?.short || versionId, complete: false };
      };
      const primary = await prepareVersion(readerVersion);
      const comparison = compareEnabled && compareVersion !== readerVersion ? await prepareVersion(compareVersion) : null;
      const labels = [primary.complete ? 'Bíblia completa ' + primary.short : chapterData.bookName + ' ' + chapterData.chapter + ' (' + primary.short + ')'];
      if (comparison) labels.push(comparison.complete ? 'Bíblia completa ' + comparison.short : 'capítulo para comparação ' + comparison.short);
      setOfflineBibleStatus('ready');
      setOfflineBibleMessage(labels.join(' e ') + ' disponível para leitura offline neste dispositivo.');
    } catch (error) {
      setOfflineBibleStatus('error');
      setOfflineBibleMessage(error instanceof Error ? error.message : 'Não foi possível preparar o conteúdo offline. Tente novamente.');
    }
  }

  function renderBible() {
    const currentBookName = selectedBook?.name['pt-br'] || selectedBook?.name.en || chapterData?.bookName || 'Bíblia';
    const actualVersion = chapterData?.version || readerVersion;
    const actualVersionInfo = OPEN_BIBLE_VERSIONS.find(item => item.id === actualVersion);
    const actualVersionName = actualVersionInfo?.label || actualVersion;
    const searchVersionInfo = OPEN_BIBLE_VERSIONS.find(item => item.id === wholeBibleSearchVersion) || OPEN_BIBLE_VERSIONS[0];
    const localSearchLoading = (wholeBibleSearchVersion === 'onbv' && onbvLoading) || (wholeBibleSearchVersion === 'jfaal' && jfaalLoading) || (wholeBibleSearchVersion === 'ntbbr' && ntbbrLoading) || (wholeBibleSearchVersion === 'bpm' && bpmLoading) || (wholeBibleSearchVersion === 'blpt' && blptLoading);
    const visibleVerses = chapterVerseItems;
    const compareVerses = compareData?.verses ?? [];
    const chapterStart = chapterData?.verse ?? 1;

    return <div className="page-stack">
      <section className="welcome-strip">
        <div className="welcome-strip-icon"><BookOpen size={28} /></div>
        <div><h3>Leitor bíblico do Meu Púlpito</h3><p>Abra livros e capítulos, pesquise referências, compare traduções abertas e guarde seus versículos favoritos.</p></div>
      </section>

      <section className={'panel bible-reader-panel ' + (readerNightMode ? 'reader-night' : '')}>
        <div className="section-heading">
          <div><span className="eyebrow">LEITURA DAS ESCRITURAS</span><h3>Escolha sua passagem</h3></div>
          <span className="reader-source-pill">Traduções de acesso aberto</span>
        </div>
        <div className="reader-controls-grid">
          <label className="field-label">Tradução para leitura
            <select value={readerVersion} onChange={e => { setReaderVersion(e.target.value); setFocusVerseStart(null); setFocusVerseEnd(null); setChapterSearch(''); }}>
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
        <div className="offline-bible-tools">
          <div className="offline-bible-status">
            <span className={'offline-bible-dot ' + offlineBibleStatus} />
            <div><strong>{offlineBibleStatus === 'ready' ? 'Disponível offline' : offlineBibleStatus === 'preparing' ? 'Preparando conteúdo' : offlineBibleStatus === 'error' ? 'Verificação offline' : 'Disponibilidade offline'}</strong><small>{offlineBibleMessage}</small></div>
          </div>
          <Button variant="secondary" onClick={() => void prepareBibleOffline()} disabled={!isOnline || !chapterData || chapterLoading || offlineBibleStatus === 'preparing'}><Download size={15} /> {offlineBibleStatus === 'preparing' ? 'Preparando...' : isLocalBibleVersion(readerVersion) ? 'Preparar Bíblia completa' : 'Salvar capítulo offline'}</Button>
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
        {chapterData && !chapterLoading && <div className="bible-reader-body">
          <div className="reader-passage-heading">
            <div><span className="eyebrow">{actualVersionInfo?.short || actualVersion.toUpperCase()}</span><h2>{chapterData.bookName} {chapterData.chapter}</h2></div>
            <div className="reader-reading-tools"><Button variant="secondary" onClick={() => setReaderNightMode(value => !value)}>{readerNightMode ? "Modo claro" : "Modo noturno"}</Button><Button variant="secondary" onClick={() => setReaderFontSize(value => Math.max(14,value-1))} disabled={readerFontSize<=14}>A−</Button><span>{readerFontSize}px</span><Button variant="secondary" onClick={() => setReaderFontSize(value => Math.min(30,value+1))} disabled={readerFontSize>=30}>A+</Button></div>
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
                  <div className={'bible-verse-main ' + (focus ? 'focused-verse' : '') + (markedBibleVerses.includes(actualVersion + ':' + reference) ? ' verse-marked' : '')}>
                    <span className="bible-verse-number">{item.number}</span>
                    <p style={{fontSize:readerFontSize,lineHeight:1.8}}>{item.text}</p>
                    <div className="bible-verse-actions">
                      <button className={'verse-action ' + (favored ? 'is-favorite' : '')} onClick={() => toggleBibleFavorite(reference, item.text, actualVersion, actualVersionName, chapterMeta?.copyright || '')} aria-label={favored ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} title={favored ? 'Remover dos favoritos' : 'Favoritar versículo'}><Star size={15} fill={favored ? 'currentColor' : 'none'} /></button>
                      <button className={'verse-action verse-mark-action ' + (markedBibleVerses.includes(actualVersion + ':' + reference) ? 'is-marked' : '')} onClick={() => { const key = actualVersion + ':' + reference; setMarkedBibleVerses(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key]); }} aria-label={markedBibleVerses.includes(actualVersion + ':' + reference) ? 'Remover marcação' : 'Marcar versículo'} title={markedBibleVerses.includes(actualVersion + ':' + reference) ? 'Remover marcação' : 'Marcar versículo'}>✦</button>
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
        <div className="settings-actions"><Button onClick={() => void searchWholeBible()} disabled={wholeBibleSearchLoading || localSearchLoading || (!booksLoaded && wholeBibleSearchVersion !== 'onbv' && wholeBibleSearchVersion !== 'jfaal' && wholeBibleSearchVersion !== 'ntbbr' && wholeBibleSearchVersion !== 'bpm' && wholeBibleSearchVersion !== 'blpt') || wholeBibleSearchQuery.trim().length < 2}><Search size={16} /> {localSearchLoading ? 'Carregando ' + searchVersionInfo.short + '...' : wholeBibleSearchLoading ? 'Pesquisando...' : 'Pesquisar em toda a Bíblia'}</Button><Button variant="ghost" onClick={() => { setWholeBibleSearchQuery(''); setWholeBibleSearchResults([]); setWholeBibleSearchTotal(0); setWholeBibleSearchCopyright(''); setWholeBibleSearchDone(false); setWholeBibleSearchError(''); }}>Limpar</Button></div>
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

      <section className="panel form-panel">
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
          <p>BLPT e TFT aparecem somente nos livros do Novo Testamento. A NTB-BR está integrada ao leitor a partir do pacote USFM oficial; a distribuição digital em aplicativos e leitura offline é autorizada diretamente pela BibliaTodo, preservando o texto e a atribuição. O importador valida os 66 livros e 1.189 capítulos antes de disponibilizar a edição no leitor. A NT-A1819A também contém somente o Novo Testamento, porém sua licença CC BY-NC-ND 3.0 não autoriza redistribuição nem adaptação; por isso aparece apenas no catálogo informativo e não será incorporada ao leitor sem permissão específica. A “Versão Fácil de Ler” do World Bible Translation Center não foi incluída integralmente: a permissão pública encontrada limita as citações a 50 versículos sem autorização escrita.</p>
        </div>
        <a className="bible-source-link" href="https://api.midvash.com/pt-br" target="_blank" rel="noreferrer">Consultar o catálogo de traduções abertas da Midvash <ChevronRight size={15} /></a>
      </section>

      <section className="panel form-panel">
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
      </section>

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
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      window.alert('Não foi possível preparar a imagem neste dispositivo.');
      return;
    }
    const palettes: Record<string, { top: string; bottom: string; accent: string; text: string; muted: string }> = {
      oliva: { top: '#172d27', bottom: '#526b50', accent: '#d8c58b', text: '#fffdf5', muted: '#e4e8d9' },
      amanhecer: { top: '#f3d8bd', bottom: '#b86f60', accent: '#fff4d9', text: '#382b2a', muted: '#604744' },
      azul: { top: '#142b49', bottom: '#47718a', accent: '#e8c98a', text: '#fffdf7', muted: '#dce8ef' },
      papel: { top: '#f5efdf', bottom: '#e4d6b9', accent: '#92784e', text: '#342f27', muted: '#655b4c' }
    };
    const palette = palettes[shareTheme] || palettes.oliva;
    const gradient = ctx.createLinearGradient(0, 0, 1080, 1350);
    gradient.addColorStop(0, palette.top);
    gradient.addColorStop(1, palette.bottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1080, 1350);
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i += 1) {
      ctx.beginPath();
      ctx.arc(930, 170, 70 + i * 34, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(100, 1190, 170, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.accent;
    ctx.fillRect(92, 104, 78, 5);
    ctx.font = '600 26px Arial, sans-serif';
    ctx.letterSpacing = '5px';
    ctx.fillText('MEU PÚLPITO', 92, 165);
    ctx.letterSpacing = '0px';

    const maxWidth = 880;
    const words = item.text.trim().split(/\s+/);
    let fontSize = 62;
    let lines: string[] = [];
    const wrap = (size: number) => {
      ctx.font = '500 ' + size + 'px Georgia, serif';
      const result: string[] = [];
      let line = '';
      for (const word of words) {
        const candidate = line ? line + ' ' + word : word;
        if (ctx.measureText(candidate).width > maxWidth && line) {
          result.push(line);
          line = word;
        } else line = candidate;
      }
      if (line) result.push(line);
      return result;
    };
    lines = wrap(fontSize);
    while (lines.length * fontSize * 1.38 > 690 && fontSize > 38) {
      fontSize -= 2;
      lines = wrap(fontSize);
    }
    const lineHeight = fontSize * 1.38;
    const totalHeight = lines.length * lineHeight;
    let y = 620 - totalHeight / 2;
    ctx.fillStyle = palette.text;
    ctx.font = '500 ' + fontSize + 'px Georgia, serif';
    ctx.textAlign = 'center';
    for (const line of lines) {
      ctx.fillText(line, 540, y, maxWidth);
      y += lineHeight;
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.accent;
    ctx.fillRect(430, Math.min(1030, y + 34), 220, 3);
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.text;
    ctx.font = '700 38px Arial, sans-serif';
    ctx.fillText(item.reference, 540, Math.min(1100, y + 105));
    ctx.fillStyle = palette.muted;
    ctx.font = '24px Arial, sans-serif';
    ctx.fillText(item.versionName, 540, Math.min(1150, y + 150));
    if (shareChurchName.trim()) {
      ctx.fillStyle = palette.text;
      ctx.font = '600 26px Arial, sans-serif';
      ctx.fillText(shareChurchName.trim().toLocaleUpperCase('pt-BR'), 540, 1230, 880);
    } else {
      ctx.fillStyle = palette.muted;
      ctx.font = '22px Arial, sans-serif';
      ctx.fillText('COMPARTILHE A PALAVRA', 540, 1230);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.accent;
    ctx.fillRect(92, 1280, 896, 2);
    setShareImageData(canvas.toDataURL('image/png'));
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
      const palettes: Record<string, { top: string; bottom: string; accent: string; text: string }> = {
        oliva: { top: '#172d27', bottom: '#526b50', accent: '#d8c58b', text: '#fffdf5' },
        azul: { top: '#142b49', bottom: '#47718a', accent: '#e8c98a', text: '#fffdf7' },
        vinho: { top: '#351c2b', bottom: '#80505a', accent: '#e7c8a0', text: '#fffaf4' },
        areia: { top: '#f5efdf', bottom: '#d8c5a5', accent: '#92784e', text: '#342f27' }
      };
      const palette = palettes[artTheme] || palettes.oliva;
      const gradient = ctx.createLinearGradient(0, 0, 1080, 1350);
      gradient.addColorStop(0, palette.top);
      gradient.addColorStop(1, palette.bottom);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 1080, 1350);
      const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      });
      if (artBackgroundImage) {
        const bg = await loadImage(artBackgroundImage);
        const scale = Math.max(canvas.width / bg.width, canvas.height / bg.height);
        const width = bg.width * scale;
        const height = bg.height * scale;
        ctx.drawImage(bg, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
        ctx.fillStyle = artTheme === 'areia' ? 'rgba(28, 23, 17, .43)' : 'rgba(8, 17, 19, .56)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.strokeStyle = palette.accent;
      ctx.globalAlpha = .3;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(930, 160, 180, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(120, 1200, 210, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.accent;
      ctx.fillRect(92, 92, 86, 5);
      if (artLogoImage) {
        const logo = await loadImage(artLogoImage);
        const maxW = 132, maxH = 132;
        const scale = Math.min(maxW / logo.width, maxH / logo.height);
        const w = logo.width * scale, h = logo.height * scale;
        ctx.drawImage(logo, 856, 76, w, h);
      }
      ctx.fillStyle = palette.text;
      ctx.textAlign = 'left';
      ctx.font = '600 25px Arial, sans-serif';
      ctx.fillText('MEU PÚLPITO', 92, 150);
      const wrapText = (text: string, font: string, maxWidth: number) => {
        ctx.font = font;
        const lines: string[] = [];
        for (const paragraph of text.split('\n')) {
          if (!paragraph.trim()) { lines.push(''); continue; }
          let line = '';
          for (const word of paragraph.split(/\s+/)) {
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
      const titleLines = wrapText(artTitle.trim() || 'Uma palavra para o seu coração', '700 58px Georgia, serif', 890);
      let y = 330;
      ctx.fillStyle = palette.accent;
      ctx.font = '700 58px Georgia, serif';
      for (const line of titleLines.slice(0, 3)) {
        ctx.fillText(line, 92, y, 890);
        y += 72;
      }
      if (artSubtitle.trim()) {
        const subLines = wrapText(artSubtitle.trim(), '400 30px Arial, sans-serif', 890);
        ctx.fillStyle = palette.text;
        ctx.globalAlpha = .94;
        ctx.font = '400 30px Arial, sans-serif';
        for (const line of subLines.slice(0, 3)) {
          y += 52;
          ctx.fillText(line, 92, y, 890);
        }
        ctx.globalAlpha = 1;
      }
      if (artVerseText.trim()) {
        y += 76;
        ctx.fillStyle = palette.text;
        let fontSize = 38;
        let verseLines = wrapText(artVerseText.trim(), '400 ' + fontSize + 'px Georgia, serif', 890);
        while (verseLines.length * fontSize * 1.42 > 430 && fontSize > 26) {
          fontSize -= 2;
          verseLines = wrapText(artVerseText.trim(), '400 ' + fontSize + 'px Georgia, serif', 890);
        }
        ctx.font = '400 ' + fontSize + 'px Georgia, serif';
        for (const line of verseLines.slice(0, 11)) {
          y += fontSize * 1.42;
          ctx.fillText(line, 92, y, 890);
        }
      }
      if (artReference.trim()) {
        const referenceForArt = artReference.trim().replace(/^(\d+\s*)?([a-zà-ú])/i, (_match: string, number: string = '', initial: string = '') => number + initial.toLocaleUpperCase('pt-BR'));
        ctx.fillStyle = palette.accent;
        ctx.font = '700 32px Arial, sans-serif';
        ctx.fillText(referenceForArt, 92, 1160, 890);
      }
      ctx.fillStyle = palette.text;
      ctx.globalAlpha = .92;
      ctx.font = '600 25px Arial, sans-serif';
      ctx.fillText((artFooter.trim() || 'COMPARTILHE A PALAVRA').toLocaleUpperCase('pt-BR'), 92, 1250, 890);
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.accent;
      ctx.fillRect(92, 1280, 896, 3);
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
        <label className="field-label">Modelo de cores<select value={artTheme} onChange={e => { setArtTheme(e.target.value); setArtPreview(''); }}><option value="oliva">Verde oliva e dourado</option><option value="azul">Azul profundo e dourado</option><option value="vinho">Vinho elegante</option><option value="areia">Areia clássico</option></select></label>
        <div className="art-upload-grid">
          <label className="field-label">Foto de fundo (opcional)<input type="file" accept="image/*" onChange={e => readArtImage(e, setArtBackgroundImage)} /><small>JPG ou PNG, até 8 MB. A imagem será ajustada ao formato vertical.</small>{artBackgroundImage && <button type="button" className="text-link" onClick={() => { setArtBackgroundImage(''); setArtPreview(''); }}>Remover foto de fundo</button>}</label>
          <label className="field-label">Logomarca da igreja (opcional)<input type="file" accept="image/*" onChange={e => readArtImage(e, setArtLogoImage)} /><small>PNG transparente recomendado, até 8 MB.</small>{artLogoImage && <button type="button" className="text-link" onClick={() => { setArtLogoImage(''); setArtPreview(''); }}>Remover logomarca</button>}</label>
        </div>
        <div className="settings-actions"><Button onClick={() => void generateSermonArt()} disabled={artGenerating}><Sparkles size={16} /> {artGenerating ? 'Gerando arte...' : 'Gerar prévia da arte'}</Button></div>
        {artPreview && <div className="art-studio-preview"><img src={artPreview} alt="Prévia da arte para pregação" /><div className="settings-actions"><Button onClick={downloadSermonArt}><Download size={16} /> Baixar PNG</Button><Button variant="secondary" onClick={() => void shareGeneratedArt(artPreview)}><Upload size={16} /> Compartilhar</Button></div></div>}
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
          <div className="favorite-verse-foot"><small>{item.version}</small><label className="favorite-move-label">Pasta<select aria-label={'Mover ' + item.reference + ' para uma pasta'} value={item.folder || 'Geral'} onChange={e => setFavoriteVerses(current => current.map(v => v.id === item.id ? { ...v, folder: e.target.value } : v))}>{favoriteFolders.map(folder => <option value={folder} key={folder}>{folder}</option>)}</select></label><button className="text-link" onClick={() => { setReaderVersion(item.version); void goToBibleReference(item.reference); }}>Abrir no leitor <ChevronRight size={14} /></button><button className="icon-button danger-icon" onClick={() => setFavoriteVerses(current => current.filter(v => v.id !== item.id))} aria-label="Remover favorito"><Trash2 size={16} /></button></div>
          <div className="favorite-share-actions"><button className="text-link" onClick={() => { setShareFavoriteId(item.id); setShareImageData(''); }}><Sparkles size={14} /> Criar arte</button></div>
          {item.copyright && <small className="favorite-copyright">{item.copyright}</small>}
        </article>)}
        {shareFavoriteId && favoriteVerses.some(item => item.id === shareFavoriteId) && <section className="panel form-panel favorite-share-panel">
          <div className="section-heading"><div><span className="eyebrow">ARTE PARA COMPARTILHAR</span><h3>Personalize seu versículo</h3></div><button className="icon-button" onClick={() => { setShareFavoriteId(''); setShareImageData(''); }} aria-label="Fechar criador de arte"><X size={18} /></button></div>
          <label className="field-label">Nome da igreja (opcional)<input value={shareChurchName} onChange={e => { setShareChurchName(e.target.value); setShareImageData(''); }} placeholder="Ex.: Igreja Universal Catu III" /></label>
          <label className="field-label">Estilo do fundo<select value={shareTheme} onChange={e => { setShareTheme(e.target.value); setShareImageData(''); }}><option value="oliva">Verde oliva elegante</option><option value="amanhecer">Amanhecer suave</option><option value="azul">Azul profundo</option><option value="papel">Papel clássico</option></select></label>
          <Button onClick={() => { const item = favoriteVerses.find(value => value.id === shareFavoriteId); if (item) generateFavoriteShareImage(item); }}><Sparkles size={16} /> Gerar imagem</Button>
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

  async function syncCloudNow() {
    if (!authUser) { setCloudStatus('Entre na sua conta para sincronizar seus dados.'); return; }
    setCloudError('');
    setSyncReady(false);
    setCloudStatus('Preparando sincronização segura...');
    const payload = { messages, events, notes, verses, favoriteVerses, favoriteFolders, studies: savedStudies };
    const result = await writeCloudBackup(payload);
    if (result.status === 'saved') {
      const { error: snapshotError } = await supabase.rpc('create_daily_user_backup_snapshot');
      if (snapshotError) setHistoryError('Backup diário: ' + snapshotError.message);
      await refreshBackupHistory();
      setSyncReady(true); setCloudError('');
      setCloudStatus('Backup atualizado na nuvem. Seus dados estão prontos para outros dispositivos.');
    } else if (result.status === 'offline') {
      setSyncReady(true);
      setCloudStatus('Sem internet. Suas alterações foram guardadas na fila e serão enviadas quando a conexão voltar.');
    } else if (result.status === 'conflict') {
      setSyncReady(true);
      setCloudError('A cópia na nuvem foi alterada desde a última sincronização. Nada foi sobrescrito; exporte a cópia local antes de resolver o conflito.');
      setCloudStatus('Sincronização pausada para proteger seus dados.');
    } else {
      setSyncReady(true);
      setCloudError(result.message);
      setCloudStatus('Não foi possível concluir a sincronização. A fila local foi preservada.');
    }
  }

  function refreshCloudNow() {
    if (!authUser) return;
    setSyncReady(false);
    setCloudStatus('Conferindo a nuvem e eventuais alterações pendentes...');
    setSyncRetryCount(value => value + 1);
  }
  function renderSettings() {
    return <div className="page-stack">
      <section className="welcome-strip"><div className="welcome-strip-icon"><Settings size={28} /></div><div><h3>Seu aplicativo, do seu jeito</h3><p>Seus conteúdos ficam neste dispositivo e podem ser sincronizados com sua conta pessoal na nuvem.</p></div></section>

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
          <Button variant={preachVibration ? 'primary' : 'secondary'} onClick={() => setPreachVibration(value => !value)}>{preachVibration ? 'Vibração ativada' : 'Ativar vibração'}</Button>
        </div>
        <p className="muted">Alertas aos 5, 2 e 1 minuto e ao finalizar. A vibração depende do suporte do aparelho e do navegador.</p>
      </section>

      <section className="panel form-panel">
        <span className="eyebrow">ACESSO AO MEU PÚLPITO</span>
        <h3>Solicitar autorização de uso</h3>
        <p className="muted">Quer utilizar o Meu Púlpito em seu celular, tablet ou computador? Envie seu pedido ao administrador. O acesso só será liberado após análise e aprovação.</p>
        <label className="field-label">Nome completo<input value={accessName} onChange={e => setAccessName(e.target.value)} placeholder="Seu nome" /></label>
        <label className="field-label">E-mail<input type="email" value={accessEmail} onChange={e => setAccessEmail(e.target.value)} placeholder="seuemail@exemplo.com" /></label>
        <label className="field-label">Dispositivo<select value={accessDevice} onChange={e => setAccessDevice(e.target.value)}><option value="">Selecione</option><option>Android</option><option>iPhone / iPad</option><option>Tablet</option><option>Windows / PC</option><option>Outro dispositivo</option></select></label>
        <label className="field-label">Mensagem (opcional)<textarea value={accessMessage} onChange={e => setAccessMessage(e.target.value)} placeholder="Conte brevemente como pretende utilizar o aplicativo." rows={3} /></label>
        <Button onClick={() => void submitAccessRequest()} disabled={accessSending}><Mail size={16}/>{accessSending ? 'Enviando...' : 'Enviar pedido de autorização'}</Button>
        {accessNotice && <p className="cloud-notice">{accessNotice}</p>}
        {accessError && <p className="cloud-error">{accessError}</p>}
      </section>
      {authUser?.id === ADMIN_USER_ID && <section className="panel form-panel">
        <div className="section-heading"><div><span className="eyebrow">PAINEL EXCLUSIVO DO ADMINISTRADOR</span><h3>Pedidos de autorização</h3><p className="muted">Administrador: {ADMIN_EMAIL}</p></div><Button variant="secondary" onClick={() => void loadAccessRequests()} disabled={accessLoading}><RefreshCw size={15}/> Atualizar</Button></div>
        {accessLoading ? <p className="muted">Carregando pedidos...</p> : accessRequests.length === 0 ? <p className="muted">Nenhum pedido recebido ainda.</p> : accessRequests.map(request => <div className="backup-history-item" key={request.id}><div className="backup-history-info"><strong>{request.full_name}</strong><small>{request.email} · {request.device}</small><small>{new Date(request.created_at).toLocaleString('pt-BR')} · {request.status === 'pending' ? 'Aguardando' : request.status === 'approved' ? 'Aprovado' : request.status === 'suspended' ? 'Suspenso' : 'Recusado'}</small>{request.message && <small>{request.message}</small>}{request.status === 'suspended' && <div className="cloud-error"><strong>Orientação ao usuário:</strong><small>O usuário foi informado de que pode entrar em contato para solicitar esclarecimentos ou verificar a possibilidade de reativação do acesso.</small><small>Contato administrativo: {ADMIN_EMAIL}</small></div>}</div>{request.status === 'pending' ? <div className="settings-actions"><Button onClick={() => void reviewAccessRequest(request.id,'approved')}>Aprovar</Button><Button variant="secondary" onClick={() => void reviewAccessRequest(request.id,'rejected')}>Recusar</Button></div> : request.status === 'approved' ? <div className="settings-actions"><Button variant="secondary" onClick={() => void reviewAccessRequest(request.id,'suspended')}>Suspender acesso</Button></div> : request.status === 'suspended' ? <div className="settings-actions"><Button onClick={() => void reviewAccessRequest(request.id,'approved')}>Reativar acesso</Button></div> : null}</div>)}
        {accessError && <p className="cloud-error">{accessError}</p>}
      </section>}
      <section className="panel form-panel cloud-account-panel">
        <span className="eyebrow">CONTA E SINCRONIZAÇÃO</span>
        <div className="cloud-status-line"><Cloud size={21} /><div><h3>{authUser ? 'Conta conectada' : 'Acesse sua biblioteca em outros dispositivos'}</h3><p className="muted">{authUser?.email || 'Crie sua conta ou entre para ativar o backup em nuvem.'}</p></div></div>
        {authLoading ? <p className="muted">Verificando sua sessão...</p> : authUser ? <>
          <div className="cloud-sync-status"><span className={isOnline && syncReady && !cloudError ? 'cloud-status-dot online' : 'cloud-status-dot'} />{isOnline ? cloudStatus : 'Sem internet. Alterações locais protegidas e aguardando sincronização.'}</div>
          {cloudError && <p className="cloud-error">{cloudError}</p>}
          {syncConflict && <div className="cloud-error"><strong>Proteção contra conflito entre dispositivos</strong><small>A cópia da nuvem mudou desde a última sincronização. O Meu Púlpito pausou o envio para não apagar alterações. Seus dados locais continuam guardados; exporte um backup antes de escolher qual versão manter.</small></div>}
          <div className="settings-actions"><Button onClick={() => void syncCloudNow()} disabled={!syncReady}><Cloud size={16} /> Sincronizar agora</Button><Button variant="secondary" onClick={refreshCloudNow}><RefreshCw size={16} /> Atualizar agora</Button><Button variant="secondary" onClick={signOutCloud} disabled={authBusy}><LogOut size={16} /> Sair da conta</Button></div>
        </> : <>
          <label className="field-label">E-mail<input type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="seuemail@exemplo.com" /></label>
          <label className="field-label">Senha<input type="password" autoComplete="current-password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" /></label>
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
            <div className="backup-history-info"><strong>{version.snapshot_reason}</strong><small>{new Date(version.created_at).toLocaleString('pt-BR')}</small><small>{Array.isArray(version.payload.messages) ? version.payload.messages.length : 0} mensagens · {Array.isArray(version.payload.studies) ? version.payload.studies.length : 0} estudos</small></div>
            <Button variant="secondary" onClick={() => void restoreBackupVersion(version)} disabled={restoringBackupId !== null}>{restoringBackupId === version.id ? 'Restaurando...' : 'Restaurar'}</Button>
          </div>)}
        </div>}
        {historyError && <p className="cloud-error">{historyError}</p>}
      </section>}
      {localMessageHistory.length > 0 && <section className="panel form-panel backup-history-panel">
        <div className="section-heading"><div><span className="eyebrow">SEGURANÇA NESTE DISPOSITIVO</span><h3>Cópias locais de pregações</h3><p className="muted">O aplicativo guarda até 3 versões anteriores da biblioteca antes de substituir os dados. Você pode recuperar uma delas sem apagar a cópia atual.</p></div></div>
        <div className="backup-history-list">
          {localMessageHistory.map(snapshot => <div className="backup-history-item" key={snapshot.id}>
            <div className="backup-history-info"><strong>Cópia local anterior</strong><small>{new Date(snapshot.savedAt).toLocaleString('pt-BR')}</small><small>{snapshot.messages.length} mensagens</small></div>
            <Button variant="secondary" onClick={() => restoreLocalMessageSnapshot(snapshot)}>Recuperar</Button>
          </div>)}
        </div>
      </section>}
      <section className="panel form-panel"><span className="eyebrow">DISPONIBILIDADE</span><h3>Instalar no seu dispositivo</h3><p className="muted">No Android e Windows, use a opção de instalar aplicativo no navegador. No iPhone e iPad, abra no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.</p><div className="platform-tags"><span>Android</span><span>iPhone e iPad</span><span>Tablet</span><span>Windows</span></div></section>
      <section className="panel form-panel"><span className="eyebrow">EVOLUÇÃO DO APLICATIVO</span><h3>Recursos disponíveis e próximos passos</h3><ul className="roadmap-list"><li><CheckCircle2 size={17} /> Biblioteca pessoal e editor de mensagens</li><li><CheckCircle2 size={17} /> Modo pregação com cronômetro e apresentação</li><li><CheckCircle2 size={17} /> Agenda, anotações, favoritos e backup</li><li><CheckCircle2 size={17} /> Leitor bíblico, navegação e busca de referências</li><li><CheckCircle2 size={17} /> Pesquisa textual em toda a Bíblia (BLIVRE)</li><li><CheckCircle2 size={17} /> Biblioteca temática de estudos e criação de esboços</li><li><CheckCircle2 size={17} /> Roteiro de estudo com ChatGPT</li><li><Clock3 size={17} /> Licenças e integração das seis edições bíblicas escolhidas</li><li><Clock3 size={17} /> Assistente de IA conectado dentro do aplicativo</li><li><Clock3 size={17} /> Sincronização em nuvem e projeção remota por QR Code</li></ul></section>
      <p className="muted tiny">Meu Púlpito · Versão inicial de desenvolvimento · Seus dados ficam salvos neste navegador.</p>
    </div>;
  }

  if (authLoading || (authUser && accessApprovalStatus === 'checking')) {
    return <main className="auth-gate"><section className="panel form-panel"><h2>Meu Púlpito</h2><p className="muted">Verificando sua autorização de acesso...</p></section></main>;
  }
  if (recoveryMode) {
    return <main className="auth-gate"><section className="panel form-panel">
      <div className="brand"><div className="brand-icon"><BookOpen size={24}/></div><div><strong>Meu Púlpito</strong><small>RECUPERAÇÃO DE SENHA</small></div></div>
      <h2>Crie uma nova senha</h2><p className="muted">Digite sua nova senha para recuperar o acesso à sua conta.</p>
      <label className="field-label">Nova senha<input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="Mínimo de 8 caracteres"/></label>
      <Button onClick={()=>void saveNewPassword()} disabled={authBusy}>{authBusy?'Salvando...':'Salvar nova senha'}</Button>
      {authNotice && <p className="cloud-notice">{authNotice}</p>}{authError && <p className="cloud-error">{authError}</p>}
    </section></main>;
  }
  if (!authUser || (authUser.email?.toLowerCase() !== ADMIN_EMAIL && accessApprovalStatus !== 'approved')) {
    const gateMessage = !authUser ? 'Para utilizar o Meu Púlpito, solicite autorização e entre com sua conta.' : accessApprovalStatus === 'pending' ? 'Sua solicitação está aguardando a aprovação do administrador.' : accessApprovalStatus === 'rejected' ? 'Sua solicitação não foi aprovada. Entre em contato com o administrador.' : accessApprovalStatus === 'suspended' ? 'Seu acesso está temporariamente suspenso. Entre em contato com o administrador.' : accessApprovalStatus === 'error' ? 'Não foi possível verificar sua autorização. Tente novamente mais tarde.' : 'Não encontramos uma solicitação aprovada para este e-mail. Envie seu pedido abaixo.';
    return <main className="auth-gate"><section className="panel form-panel">
      <div className="brand"><div className="brand-icon"><BookOpen size={24}/></div><div><strong>Meu Púlpito</strong><small>PREPARAÇÃO E PALAVRA</small></div></div>
      <h2>Acesso mediante autorização</h2><p className="muted">{gateMessage}</p>
      {accessApprovalStatus === 'suspended' && <div className="cloud-error" role="alert"><strong>ACESSO SUSPENSO</strong><p>Sua autorização de uso do Meu Púlpito foi suspensa temporariamente pelo administrador.</p><p>Para solicitar esclarecimentos ou verificar a possibilidade de reativação, entre em contato com o administrador:</p><a href="mailto:ade1000r2010@gmail.com">ade1000r2010@gmail.com</a></div>}
      <label className="field-label">Nome completo<input value={accessName} onChange={e=>setAccessName(e.target.value)} placeholder="Seu nome"/></label>
      <label className="field-label">E-mail para autorização<input type="email" value={accessEmail} onChange={e=>setAccessEmail(e.target.value)} placeholder="seuemail@exemplo.com"/></label>
      <label className="field-label">Dispositivo<select value={accessDevice} onChange={e=>setAccessDevice(e.target.value)}><option value="">Selecione</option><option>Android</option><option>iPhone / iPad</option><option>Tablet</option><option>Windows / PC</option><option>Outro dispositivo</option></select></label>
      <label className="field-label">Mensagem (opcional)<textarea rows={3} value={accessMessage} onChange={e=>setAccessMessage(e.target.value)} placeholder="Conte como pretende utilizar o aplicativo."/></label>
      <Button onClick={()=>void submitAccessRequest()} disabled={accessSending}><Mail size={16}/>{accessSending?'Enviando...':'Solicitar autorização'}</Button>
      {accessNotice && <p className="cloud-notice">{accessNotice}</p>}{accessError && <p className="cloud-error">{accessError}</p>}
      <hr/>
      <h3>Já tem uma conta?</h3>
      <label className="field-label">E-mail da conta<input type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="seuemail@exemplo.com"/></label>
      <label className="field-label">Senha<input type="password" value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="Sua senha"/></label>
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
      <nav>{navItems.map(item => <button key={item.id} className={'nav-item ' + (page === item.id || (page === 'editor' && item.id === 'messages') ? 'active' : '')} onClick={() => setPage(item.id)}>{item.icon}<span>{item.label}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="offline-indicator"><span /> Disponível neste dispositivo</div></div>
      <div className="sidebar-quote">“Tudo seja feito com decência e ordem.”<small>1 Coríntios 14:40</small></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div><span className="eyebrow">MEU ESPAÇO</span><h1>{pageTitle[page]}</h1></div><div className="topbar-actions"><span className="device-chip"><span /> Modo pessoal</span>{page !== 'editor' && page !== 'preach' && page !== 'slides' && <Button onClick={openNewMessage}><Plus size={17} /> Nova mensagem</Button>}</div></header>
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
      {mobileMenuOpen && <div className="mobile-more-backdrop" onClick={() => setMobileMenuOpen(false)}>
        <section className="mobile-more-sheet" role="dialog" aria-modal="true" aria-label="Mais opções de navegação" onClick={event => event.stopPropagation()}>
          <div className="mobile-more-heading"><div><span className="eyebrow">MEU PÚLPITO 2.0</span><h3>Mais opções</h3></div><button className="mobile-more-close" onClick={() => setMobileMenuOpen(false)} aria-label="Fechar menu"><X size={18} /></button></div>
          <div className="mobile-more-grid">{navItems.filter(item => !mobilePrimaryNavIds.includes(item.id)).map(item => <button key={item.id} className={'mobile-more-item ' + (page === item.id ? 'mobile-more-active' : '')} onClick={() => { setPage(item.id); setMobileMenuOpen(false); }}>{item.icon}<span>{item.label}</span></button>)}</div>
        </section>
      </div>}
      <footer className="mobile-nav">
        {navItems.filter(item => mobilePrimaryNavIds.includes(item.id)).map(item => <button key={item.id} className={page === item.id || (page === 'editor' && item.id === 'messages') ? 'mobile-active' : ''} onClick={() => { setPage(item.id); setMobileMenuOpen(false); }}>{item.icon}<small>{item.label === 'Minhas mensagens' ? 'Mensagens' : item.label === 'Bíblia e referências' ? 'Bíblia' : item.label}</small></button>)}
        <button className={mobileMenuOpen || !mobilePrimaryNavIds.includes(page) ? 'mobile-active' : ''} onClick={() => setMobileMenuOpen(open => !open)} aria-expanded={mobileMenuOpen}><MoreHorizontal size={20} /><small>Mais</small></button>
      </footer>
    </main>
  </div>;
}

function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><strong>{title}</strong><p>{text}</p></div>;
}
