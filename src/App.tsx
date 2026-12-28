import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AreaChart, Area, BarChart, Bar, CartesianGrid, Cell, Legend, PieChart, Pie,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  AlertCircle, BarChart3, Bell, CalendarDays, CheckCircle2, ChevronDown, ClipboardList, Copy,
  Download, FileSpreadsheet, FolderKanban, LayoutDashboard, List, LogOut, Menu,
  MoreHorizontal, Plus, Printer, RotateCcw, Search, Settings, ShieldCheck,
  Moon, Sparkles, Sun, Upload, UserRound, Users, X,
} from 'lucide-react'
import {
  DndContext, PointerSensor, closestCorners, useSensor, useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import * as XLSX from '@e965/xlsx'
import Papa from 'papaparse'
import { normalizeDate, normalizePriority, normalizeStatus, validDate } from './import-utils'
import { localDateKey } from './date-utils'
import './App.css'

type Role = 'admin' | 'manager' | 'member'
type Status = 'To Do' | 'In Progress' | 'In Review' | 'Done'
type Priority = 'Low' | 'Medium' | 'High' | 'Critical'
type Page = 'dashboard' | 'projects' | 'import' | 'reports' | 'users'

interface User { id: string; name: string; email: string; role: Role; password: string; is_active: boolean; must_change_password: boolean }
interface Project { id: string; name: string; key_prefix: string; description: string; color: string; created_at: string }
interface StatusEvent { status: Status; at: string }
interface TaskComment { id: string; author_id: string; author_name: string; text: string; created_at: string }
interface TaskAttachment { id: string; name: string; type: string; size: number; data_url: string; uploaded_by: string; created_at: string }
interface ChecklistItem { id: string; text: string; done: boolean }
interface ActivityEvent { id: string; field: string; from: string; to: string; actor: string; at: string }
interface Task { id: string; task_key: string; title: string; description: string; project_id: string; owner_id?: string; priority: Priority; status: Status; due_date: string; created_at: string; started_at?: string; completed_at?: string; estimate_hours?: number; labels?: string[]; watchers?: string[]; dependencies?: string[]; status_history?: StatusEvent[]; activity_log?: ActivityEvent[]; comments?: TaskComment[]; attachments?: TaskAttachment[]; checklist?: ChecklistItem[]; import_batch_id?: string }
interface ImportBatch { id: string; filename: string; uploader: string; created_at: string; success: number; failed: number; task_ids: string[]; rolled_back_by?: string; rolled_back_at?: string }
interface SavedView {
  id: string
  name: string
  page: 'projects' | 'reports'
  projectId?: string
  query?: string
  boardView?: 'dashboard' | 'board' | 'list' | 'manage'
  owner?: string
  priority?: string
  status?: string
  fromDate?: string
  toDate?: string
  batch?: string
}
interface Toast { id: number; text: string; kind: 'success' | 'error' }

const seedUsers: User[] = [
  { id: 'u1', name: 'Nadia Admin', email: 'admin@planora.local', role: 'admin', password: 'Admin123!', is_active: true, must_change_password: false },
  { id: 'u2', name: 'Rafi Manager', email: 'manager@planora.local', role: 'manager', password: 'Manager123!', is_active: true, must_change_password: false },
  { id: 'u3', name: 'Dina Member', email: 'member@planora.local', role: 'member', password: 'Member123!', is_active: true, must_change_password: false },
]
const seedProjects: Project[] = [
  { id: 'p1', name: 'Website Redesign', key_prefix: 'WEB', description: 'Pembaruan pengalaman website dan sistem desain utama.', color: '#6c5ce7', created_at: '2026-12-01' },
  { id: 'p2', name: 'Mobile App', key_prefix: 'APP', description: 'Pengembangan aplikasi mobile lintas platform.', color: '#00b894', created_at: '2026-12-05' },
  { id: 'p3', name: 'Marketing Growth', key_prefix: 'MKT', description: 'Program pertumbuhan kanal pemasaran dan kampanye.', color: '#f59e0b', created_at: '2026-12-08' },
]
const seedTasks: Task[] = [
  { id: 't1', task_key: 'WEB-101', title: 'Audit pengalaman onboarding', description: 'Tinjau alur pertama pengguna dan catat friction utama.', project_id: 'p1', owner_id: 'u2', priority: 'High', status: 'In Progress', due_date: '2026-12-31', created_at: '2026-12-20', started_at: '2026-12-21', status_history: [{ status: 'To Do', at: '2026-12-20' }, { status: 'In Progress', at: '2026-12-21' }] },
  { id: 't2', task_key: 'WEB-102', title: 'Siapkan sistem desain', description: 'Konsolidasi warna, spacing, dan komponen inti.', project_id: 'p1', owner_id: 'u3', priority: 'Medium', status: 'In Review', due_date: '2027-01-04', created_at: '2026-12-21', started_at: '2026-12-22', status_history: [{ status: 'To Do', at: '2026-12-21' }, { status: 'In Progress', at: '2026-12-22' }, { status: 'In Review', at: '2026-12-24' }] },
  { id: 't3', task_key: 'WEB-103', title: 'Riset navigasi utama', description: 'Validasi struktur menu dengan 5 pengguna.', project_id: 'p1', owner_id: 'u3', priority: 'Critical', status: 'To Do', due_date: '2026-12-29', created_at: '2026-12-22', status_history: [{ status: 'To Do', at: '2026-12-22' }] },
  { id: 't4', task_key: 'APP-201', title: 'Implementasi notifikasi push', description: 'Sambungkan provider dan logika preferensi.', project_id: 'p2', owner_id: 'u2', priority: 'High', status: 'In Progress', due_date: '2027-01-08', created_at: '2026-12-18', started_at: '2026-12-19', status_history: [{ status: 'To Do', at: '2026-12-18' }, { status: 'In Progress', at: '2026-12-19' }] },
  { id: 't5', task_key: 'APP-202', title: 'Perbaiki sinkronisasi offline', description: 'Tangani konflik data saat koneksi kembali.', project_id: 'p2', owner_id: 'u3', priority: 'Critical', status: 'Done', due_date: '2026-12-28', created_at: '2026-12-15', started_at: '2026-12-16', completed_at: '2026-12-27', status_history: [{ status: 'To Do', at: '2026-12-15' }, { status: 'In Progress', at: '2026-12-16' }, { status: 'In Review', at: '2026-12-22' }, { status: 'Done', at: '2026-12-27' }] },
  { id: 't6', task_key: 'MKT-301', title: 'Brief kampanye Q1', description: 'Susun positioning, channel, dan KPI.', project_id: 'p3', owner_id: 'u2', priority: 'Medium', status: 'To Do', due_date: '2027-01-12', created_at: '2026-12-24', status_history: [{ status: 'To Do', at: '2026-12-24' }] },
]

const statusList: Status[] = ['To Do', 'In Progress', 'In Review', 'Done']
const priorityList: Priority[] = ['Low', 'Medium', 'High', 'Critical']
const colorMap: Record<Status, string> = { 'To Do': '#64748b', 'In Progress': '#5b5bd6', 'In Review': '#f59e0b', Done: '#10b981' }
const priorityColor: Record<Priority, string> = { Low: '#64748b', Medium: '#3b82f6', High: '#f59e0b', Critical: '#ef4444' }
const todayAtLoad = new Date()
todayAtLoad.setHours(0, 0, 0, 0)
const todayISO = localDateKey(todayAtLoad)

function buildCompletionTrend(tasks: Task[]) {
  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(todayAtLoad)
    date.setDate(date.getDate() - (13 - index))
    const day = localDateKey(date)
    const completedOnDay = (task: Task) => {
      if (task.completed_at && localDateKey(task.completed_at) === day) return true
      return (task.status_history || []).some(event =>
        event.status === 'Done' && localDateKey(event.at) === day
      )
    }
    return {
      day: date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
      created: tasks.filter(task => localDateKey(task.created_at) === day).length,
      completed: tasks.filter(completedOnDay).length,
    }
  })
}

function changeTaskStatus(task: Task, status: Status, at = new Date().toISOString(), actor = 'System') {
  if (task.status === status) return task
  const history = task.status_history || [{ status: 'To Do', at: task.created_at }]
  const targetIndex = statusList.indexOf(status)
  const truncated = history.filter(event => statusList.indexOf(event.status) <= targetIndex)
  const existing = truncated.find(event => event.status === status)
  const nextHistory = existing
    ? truncated.map(event => event.status === status ? { status, at } : event)
    : [...truncated, { status, at }]
  const activity: ActivityEvent = {
    id: `a${Date.now()}`,
    field: 'status',
    from: task.status,
    to: status,
    actor,
    at,
  }
  return {
    ...task,
    status,
    status_history: nextHistory,
    started_at: targetIndex >= 1 ? (task.started_at || at) : undefined,
    completed_at: status === 'Done' ? at : undefined,
    activity_log: [...(task.activity_log || []), activity],
  }
}

function buildTaskActivityLog(task: Task, draft: Task, actor: string, projects: Project[], users: User[]) {
  const projectName = (id: string) => projects.find(p => p.id === id)?.name || '—'
  const ownerName = (id?: string) => users.find(u => u.id === id)?.name || 'Unassigned'
  const fields: Array<{ field: string; from: string; to: string }> = [
    { field: 'Judul', from: task.title, to: draft.title },
    { field: 'Description', from: task.description, to: draft.description },
    { field: 'Project', from: projectName(task.project_id), to: projectName(draft.project_id) },
    { field: 'Owner', from: ownerName(task.owner_id), to: ownerName(draft.owner_id) },
    { field: 'Priority', from: task.priority, to: draft.priority },
    { field: 'Due date', from: task.due_date, to: draft.due_date },
  ]
  const at = new Date().toISOString()
  return fields.filter(item => item.from !== item.to).map(item => ({
    id: `a${Date.now()}-${item.field}`,
    field: item.field,
    from: item.from,
    to: item.to,
    actor,
    at,
  }))
}

function readStore<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || '') as T } catch { return fallback }
}

class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:4000'
  const token = localStorage.getItem('planora-token')
  if (!token) throw new ApiError('Sesi login belum tersedia. Silakan login ulang.', 401)
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  })
  const data = await response.json().catch(() => ({ error: 'Respons API tidak valid.' }))
  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem('planora-token')
      window.dispatchEvent(new Event('planora-session-expired'))
      throw new ApiError('Sesi login berakhir. Silakan login ulang.', 401)
    }
    throw new ApiError(data.error || 'Permintaan API gagal.', response.status)
  }
  return data as T
}

function canAccessPage(role: Role, page: Page) {
  if (role === 'admin') return true
  if (role === 'manager') return page !== 'users'
  return page === 'dashboard' || page === 'projects'
}

function App() {
  const [users, setUsers] = useState(() => readStore('planora-users', seedUsers))
  const [projects, setProjects] = useState(() => readStore('planora-projects', seedProjects))
  const [tasks, setTasks] = useState(() => readStore('planora-tasks', seedTasks))
  const [batches, setBatches] = useState<ImportBatch[]>(() => readStore('planora-batches', []))
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => readStore('planora-saved-views', []))
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    if (!import.meta.env.DEV && !localStorage.getItem('planora-token')) return null
    return readStore<User | null>('planora-current', null)
  })
  const [page, setPage] = useState<Page>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [drawerTask, setDrawerTask] = useState<Task | null>(null)
  const [passwordModal, setPasswordModal] = useState(false)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [dismissedNotifications, setDismissedNotifications] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [targetProjectId, setTargetProjectId] = useState('')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('planora-theme') === 'dark' ? 'dark' : 'light')
  const activePage = currentUser && canAccessPage(currentUser.role, page) ? page : 'dashboard'
  const activeTasks = useMemo(() => tasks.filter(t => projects.some(p => p.id === t.project_id)), [tasks, projects])
  const activeBatches = useMemo(() => batches.map(batch => {
    const task_ids = batch.task_ids.filter(id => activeTasks.some(t => t.id === id))
    return task_ids.length === batch.task_ids.length && task_ids.length === batch.success
      ? batch
      : { ...batch, task_ids, success: task_ids.length }
  }), [batches, activeTasks])
  const reminderItems = useMemo(() => {
    if (!currentUser) return []
    const today = todayAtLoad
    return activeTasks
      .filter(task => task.status !== 'Done' && (currentUser.role !== 'member' || task.owner_id === currentUser.id))
      .map(task => {
        const due = new Date(`${task.due_date}T00:00:00`)
        const days = Math.ceil((due.getTime() - today.getTime()) / 86400000)
        if (days > 3) return null
        return {
          id: task.id,
          task,
          kind: days < 0 ? 'overdue' : 'soon',
          text: days < 0 ? `${Math.abs(days)} hari lewat jatuh tempo` : days === 0 ? 'Jatuh tempo hari ini' : `Jatuh tempo ${days} hari lagi`,
        }
      })
      .filter((item): item is NonNullable<typeof item> => !!item && !dismissedNotifications.includes(item.id))
  }, [activeTasks, currentUser, dismissedNotifications])
  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return []
    const projectResults = projects
      .filter(p => `${p.name} ${p.key_prefix} ${p.description}`.toLowerCase().includes(query))
      .map(p => ({ kind: 'project' as const, id: p.id, label: p.name, detail: `${p.key_prefix} · Project` }))
    const taskResults = activeTasks
      .filter(t => `${t.task_key} ${t.title} ${t.description}`.toLowerCase().includes(query))
      .map(t => ({ kind: 'task' as const, id: t.id, label: t.title, detail: `${t.task_key} · Task` }))
    const userResults = currentUser?.role === 'admin'
      ? users.filter(u => `${u.name} ${u.email}`.toLowerCase().includes(query)).map(u => ({ kind: 'user' as const, id: u.id, label: u.name, detail: `${u.email} · ${u.role}` }))
      : []
    return [...projectResults, ...taskResults, ...userResults].slice(0, 10)
  }, [searchQuery, projects, activeTasks, users, currentUser])

  useEffect(() => { localStorage.setItem('planora-users', JSON.stringify(users)) }, [users])
  useEffect(() => { localStorage.setItem('planora-projects', JSON.stringify(projects)) }, [projects])
  useEffect(() => { localStorage.setItem('planora-tasks', JSON.stringify(activeTasks)) }, [activeTasks])
  useEffect(() => { localStorage.setItem('planora-batches', JSON.stringify(activeBatches)) }, [activeBatches])
  useEffect(() => { localStorage.setItem('planora-saved-views', JSON.stringify(savedViews)) }, [savedViews])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('planora-theme', theme)
  }, [theme])
  useEffect(() => { localStorage.setItem('planora-current', JSON.stringify(currentUser)) }, [currentUser])
  const notify = useCallback((text: string, kind: 'success' | 'error' = 'success') => {
    const id = Date.now()
    setToasts(v => [...v, { id, text, kind }])
    setTimeout(() => setToasts(v => v.filter(t => t.id !== id)), 3200)
  }, [])
  useEffect(() => {
    const handleSessionExpired = () => {
      setCurrentUser(null)
      notify('Sesi login berakhir. Silakan login ulang.', 'error')
    }
    window.addEventListener('planora-session-expired', handleSessionExpired)
    return () => window.removeEventListener('planora-session-expired', handleSessionExpired)
  }, [notify])

  const logout = () => {
    setCurrentUser(null)
    localStorage.removeItem('planora-token')
    setPage('dashboard')
    notify('Anda telah keluar')
  }
  const login = async (email: string, password: string) => {
    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:4000'
      const response = await fetch(`${apiUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      if (response.ok) {
        const data = await response.json() as { token: string; user: User }
        localStorage.setItem('planora-token', data.token)
        setCurrentUser(data.user)
        if (data.user.must_change_password) setPasswordModal(true)
        else notify(`Selamat datang, ${data.user.name}`)
        return
      }
      const error = await response.json() as { error?: string }
      notify(error.error || 'Login API gagal.', 'error')
      return
    } catch {
      if (!import.meta.env.DEV) {
        notify('API tidak tersedia. Pastikan server Planora berjalan.', 'error')
        return
      }
      const user = users.find(u => u.email.toLowerCase() === email.toLowerCase())
      if (!user || user.password !== password || !user.is_active) {
        notify('Email atau password salah, atau akun dinonaktifkan.', 'error')
        return
      }
      setCurrentUser(user)
      if (user.must_change_password) setPasswordModal(true)
      else notify(`Selamat datang, ${user.name}`)
    }
  }

  if (!currentUser) return <LoginPage login={login} />

  const nav: { id: Page; label: string; icon: typeof LayoutDashboard; admin?: boolean }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects / Kanban', icon: FolderKanban },
    { id: 'import', label: 'Bulk Import', icon: Upload },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'users', label: 'Manajemen Pengguna', icon: Users, admin: true },
  ]

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="mobile-overlay" aria-label="Tutup menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand"><div className="brand-mark"><Sparkles size={19} /></div><span>Planora</span></div>
        <nav>
          <span className="nav-label">WORKSPACE</span>
          {nav.filter(n => canAccessPage(currentUser.role, n.id)).map(item => (
            <button key={item.id} className={activePage === item.id ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(item.id); setSidebarOpen(false) }}>
              <item.icon size={18} /><span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="workspace-card"><div className="avatar">{currentUser.name.slice(0, 1)}</div><div><b>{currentUser.name}</b><small>{currentUser.role}</small></div></div>
          <button className="nav-item logout" onClick={logout}><LogOut size={18} />Logout</button>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <div className="topbar-search"><Search size={17} /><input value={searchQuery} onFocus={() => setSearchOpen(true)} onChange={e => { setSearchQuery(e.target.value); setSearchOpen(true) }} placeholder="Cari task, proyek, atau orang..." />{searchOpen && searchQuery && <div className="global-search-results">{searchResults.length ? searchResults.map(result => <button key={`${result.kind}-${result.id}`} onMouseDown={e => e.preventDefault()} onClick={() => {
            if (result.kind === 'task') {
              const task = activeTasks.find(t => t.id === result.id)
              if (task) setDrawerTask(task)
              setPage('projects')
            } else if (result.kind === 'project') {
              setTargetProjectId(result.id)
              setPage('projects')
            } else if (result.kind === 'user') {
              setPage('users')
            }
            setSearchOpen(false)
            setSearchQuery('')
          }}><span className={`search-kind ${result.kind}`}>{result.kind === 'task' ? <ClipboardList size={14} /> : result.kind === 'project' ? <FolderKanban size={14} /> : <UserRound size={14} />}</span><span><b>{result.label}</b><small>{result.detail}</small></span></button>) : <div className="search-empty">Tidak ada hasil untuk "{searchQuery}".</div>}</div>}</div>
          <div className="topbar-actions">
            <button className="icon-button notification-button" onClick={() => setNotificationOpen(v => !v)}><Bell size={19} />{reminderItems.length > 0 && <span>{reminderItems.length}</span>}</button>
            <button className="icon-button" aria-label={theme === 'light' ? 'Aktifkan dark mode' : 'Aktifkan light mode'} onClick={() => setTheme(v => v === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}</button>
            <button className="icon-button"><Settings size={19} /></button><div className="avatar small">{currentUser.name.slice(0, 1)}</div>
            {notificationOpen && <div className="notification-panel"><div className="notification-head"><b>Reminder Task</b><span>{reminderItems.length} aktif</span></div>{reminderItems.length ? reminderItems.map(item => <div className={`notification-item ${item.kind}`} key={item.id}><div><b>{item.task.task_key}</b><span>{item.task.title}</span><small>{item.text}</small></div><button onClick={() => setDismissedNotifications(v => [...v, item.id])}><X size={14} /></button></div>) : <div className="notification-empty"><CheckCircle2 size={28} /><p>Tidak ada reminder aktif.</p></div>}</div>}
          </div>
        </header>
        <div className="content">
          {activePage === 'dashboard' && <Dashboard tasks={activeTasks} projects={projects} users={users} />}
          {activePage === 'projects' && <ProjectsPage key={targetProjectId} initialProjectId={targetProjectId} tasks={activeTasks} setTasks={setTasks} projects={projects} setProjects={setProjects} setBatches={setBatches} users={users} savedViews={savedViews} setSavedViews={setSavedViews} onTaskClick={setDrawerTask} notify={notify} currentUser={currentUser} />}
          {activePage === 'import' && <ImportPage tasks={activeTasks} setTasks={setTasks} projects={projects} setProjects={setProjects} users={users} batches={activeBatches} setBatches={setBatches} currentUser={currentUser} notify={notify} />}
          {activePage === 'reports' && <ReportsPage tasks={activeTasks} projects={projects} users={users} batches={activeBatches} savedViews={savedViews} setSavedViews={setSavedViews} />}
          {activePage === 'users' && currentUser.role === 'admin' && <UsersPage users={users} setUsers={setUsers} currentUser={currentUser} notify={notify} />}
        </div>
      </main>
      {drawerTask && <TaskDrawer task={drawerTask} tasks={activeTasks} setTasks={setTasks} projects={projects} users={users} currentUser={currentUser} onClose={() => setDrawerTask(null)} notify={notify} />}
      {passwordModal && <PasswordModal user={currentUser} setUsers={setUsers} setCurrentUser={setCurrentUser} onClose={() => setPasswordModal(false)} notify={notify} />}
      <div className="toast-stack">{toasts.map(t => <div key={t.id} className={`toast ${t.kind}`}>{t.kind === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}{t.text}</div>)}</div>
    </div>
  )
}

function LoginPage({ login }: { login: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState('admin@planora.local')
  const [password, setPassword] = useState('Admin123!')
  return <div className="login-page">
    <div className="login-art"><div className="login-orb one" /><div className="login-orb two" /><div className="login-copy"><div className="brand light"><div className="brand-mark"><Sparkles size={19} /></div><span>Planora</span></div><h1>Kerja tim jadi lebih <em>terarah.</em></h1><p>Rencana, eksekusi, dan analitik dalam satu ruang kerja yang tenang.</p></div></div>
    <div className="login-form-wrap"><form className="login-form" onSubmit={e => { e.preventDefault(); void login(email, password) }}>
      <div className="login-mobile-brand brand"><div className="brand-mark"><Sparkles size={19} /></div><span>Planora</span></div>
      <h2>Masuk ke Planora</h2><p>Gunakan akun yang telah disediakan administrator.</p>
      <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
      <button className="primary wide" type="submit">Masuk ke workspace</button>
      <div className="demo-accounts"><b>Akun demo</b><span>Admin: admin@planora.local / Admin123!</span><span>Manager: manager@planora.local / Manager123!</span><span>Member: member@planora.local / Member123!</span></div>
    </form></div>
  </div>
}

function PageHead({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function Dashboard({ tasks, projects, users }: { tasks: Task[]; projects: Project[]; users: User[] }) {
  const [projectFilter, setProjectFilter] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const filtered = tasks.filter(t =>
    (projectFilter === 'all' || t.project_id === projectFilter) &&
    (!fromDate || t.due_date >= fromDate) &&
    (!toDate || t.due_date <= toDate)
  )
  const done = filtered.filter(t => t.status === 'Done').length
  const overdue = filtered.filter(t => t.status !== 'Done' && t.due_date && t.due_date < todayISO).length
  const critical = filtered.filter(t => t.priority === 'Critical' && t.status !== 'Done').length
  const statusData = statusList.map(s => ({ name: s, value: filtered.filter(t => t.status === s).length }))
  const priorityData = priorityList.map(p => ({ name: p, value: filtered.filter(t => t.priority === p).length }))
  const workload = users.filter(u => u.role !== 'admin' && u.is_active).map(u => {
    const own = filtered.filter(t => t.owner_id === u.id)
    return { name: u.name.split(' ')[0], ...Object.fromEntries(statusList.map(s => [s, own.filter(t => t.status === s).length])) }
  }).filter(user => statusList.some(status => Number((user as Record<string, unknown>)[status]) > 0))
  const trend = buildCompletionTrend(filtered)
  return <>
    <PageHead title="Dashboard" subtitle="Ringkasan progres kerja dan beban tim." action={<div className="dashboard-filters">
      <div className="filter-inline"><CalendarDays size={17} /><select value={projectFilter} onChange={e => setProjectFilter(e.target.value)}><option value="all">Semua proyek</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <label>Dari<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} /></label>
      <label>Sampai<input type="date" value={toDate} onChange={e => setToDate(e.target.value)} /></label>
      {(fromDate || toDate) && <button className="secondary" onClick={() => { setFromDate(''); setToDate('') }}><RotateCcw size={14} />Reset</button>}
    </div>} />
    <div className="kpi-grid">
      <Kpi title="Total Tasks" value={filtered.length} detail="Semua task aktif" icon={<ClipboardList />} color="#6c5ce7" />
      <Kpi title="Completion Rate" value={`${filtered.length ? Math.round(done / filtered.length * 100) : 0}%`} detail={`${done} task selesai`} icon={<CheckCircle2 />} color="#10b981" />
      <Kpi title="Overdue Tasks" value={overdue} detail="Perlu tindak lanjut" icon={<AlertCircle />} color="#ef4444" />
      <Kpi title="Critical Aktif" value={critical} detail="Prioritas tertinggi" icon={<ShieldCheck />} color="#f59e0b" />
    </div>
    <div className="chart-grid">
      <ChartCard title="Distribusi Status" subtitle="Task berdasarkan tahapan"><ResponsiveContainer width="100%" height={250}><PieChart><Pie data={statusData} dataKey="value" innerRadius={55} outerRadius={82} paddingAngle={3}>{statusData.map(x => <Cell key={x.name} fill={colorMap[x.name as Status]} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer></ChartCard>
      <ChartCard title="Beban Kerja Pemilik" subtitle="Status per anggota tim"><ResponsiveContainer width="100%" height={250}><BarChart layout="vertical" data={workload} margin={{ left: 18 }}><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" hide /><YAxis type="category" dataKey="name" width={55} /><Tooltip /><Legend />{statusList.map(s => <Bar key={s} dataKey={s} stackId="a" fill={colorMap[s]} radius={[0, 3, 3, 0]} />)}</BarChart></ResponsiveContainer></ChartCard>
      <ChartCard title="Prioritas" subtitle="Sebaran tingkat urgensi"><ResponsiveContainer width="100%" height={250}><BarChart data={priorityData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="value" radius={[6, 6, 0, 0]}>{priorityData.map(x => <Cell key={x.name} fill={priorityColor[x.name as Priority]} />)}</Bar></BarChart></ResponsiveContainer></ChartCard>
      <ChartCard title="Tren Penyelesaian" subtitle="14 hari terakhir"><ResponsiveContainer width="100%" height={250}><AreaChart data={trend}><defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#6c5ce7" stopOpacity={0.3}/><stop offset="95%" stopColor="#6c5ce7" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" /><YAxis /><Tooltip /><Area type="monotone" dataKey="created" stroke="#6c5ce7" fill="url(#g1)" /><Area type="monotone" dataKey="completed" stroke="#10b981" fill="#10b981" fillOpacity={0.08} /></AreaChart></ResponsiveContainer></ChartCard>
    </div>
  </>
}

function Kpi({ title, value, detail, icon, color }: { title: string; value: string | number; detail: string; icon: React.ReactNode; color: string }) {
  return <div className="kpi-card"><div className="kpi-icon" style={{ background: `${color}16`, color }}>{icon}</div><div><span>{title}</span><strong>{value}</strong><small>{detail}</small></div></div>
}
function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="chart-card"><div className="card-head"><div><h3>{title}</h3><p>{subtitle}</p></div><button className="icon-button"><MoreHorizontal size={18} /></button></div>{children}</section>
}

function ProjectsPage({ initialProjectId, tasks, setTasks, projects, setProjects, setBatches, users, savedViews, setSavedViews, onTaskClick, notify, currentUser }: {
  initialProjectId?: string
  tasks: Task[]; setTasks: React.Dispatch<React.SetStateAction<Task[]>>; projects: Project[]; setProjects: React.Dispatch<React.SetStateAction<Project[]>>;
  setBatches: React.Dispatch<React.SetStateAction<ImportBatch[]>>; users: User[]; savedViews: SavedView[]; setSavedViews: React.Dispatch<React.SetStateAction<SavedView[]>>;
  onTaskClick: (t: Task) => void; notify: (s: string, k?: 'success' | 'error') => void; currentUser: User
}) {
  const [projectId, setProjectId] = useState(initialProjectId || projects[0]?.id || '')
  const [view, setView] = useState<'dashboard' | 'board' | 'list' | 'manage'>('board')
  const [projectModal, setProjectModal] = useState<Project | 'new' | null>(null)
  const [duplicateProject, setDuplicateProject] = useState<Project | null>(null)
  const [taskModal, setTaskModal] = useState(false)
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
  const [bulkAction, setBulkAction] = useState<'status' | 'owner' | 'priority'>('status')
  const [bulkValue, setBulkValue] = useState('To Do')
  const [query, setQuery] = useState('')
  const projectTasks = tasks.filter(t => t.project_id === projectId && t.title.toLowerCase().includes(query.toLowerCase()))
  const selectedProjectTasks = tasks.filter(t => t.project_id === projectId)
  const saveProjectView = () => {
    const name = window.prompt('Nama Saved View')
    if (!name?.trim()) return
    setSavedViews(v => [...v, { id: `v${Date.now()}`, name: name.trim(), page: 'projects', projectId, query, boardView: view }])
    notify(`Saved view "${name.trim()}" disimpan`)
  }
  const loadProjectView = (id: string) => {
    const saved = savedViews.find(v => v.id === id)
    if (!saved) return
    setProjectId(saved.projectId || projects[0]?.id || '')
    setQuery(saved.query || '')
    setView(saved.boardView || 'board')
    notify(`Saved view "${saved.name}" dimuat`)
  }
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const onDragEnd = (e: DragEndEvent) => {
    const status = e.over?.id as Status
    if (!status || !statusList.includes(status)) return
    setTasks(v => v.map(t => t.id === e.active.id ? changeTaskStatus(t, status, new Date().toISOString(), currentUser.name) : t))
    notify('Status task diperbarui')
  }
  const saveProject = (name: string, prefix: string, description: string) => {
    const normalizedPrefix = prefix.toUpperCase()
    const existing = projectModal !== 'new' && projectModal ? projectModal : null
    if (projects.some(p => p.id !== existing?.id && p.key_prefix === normalizedPrefix)) {
      notify(`Key prefix ${normalizedPrefix} sudah digunakan.`, 'error')
      return
    }
    if (existing) {
      setProjects(v => v.map(p => p.id === existing.id ? { ...p, name, key_prefix: normalizedPrefix, description } : p))
      setTasks(v => v.map(t => t.project_id === existing.id ? { ...t, task_key: `${normalizedPrefix}-${t.task_key.split('-').pop()}` } : t))
      notify('Proyek berhasil diperbarui')
    } else {
      const p = { id: `p${Date.now()}`, name, key_prefix: normalizedPrefix, description, color: '#6c5ce7', created_at: new Date().toISOString().slice(0, 10) }
      setProjects(v => [...v, p]); setProjectId(p.id); notify('Proyek berhasil dibuat')
    }
    setProjectModal(null)
  }
  const deleteProject = (project: Project) => {
    const taskCount = tasks.filter(t => t.project_id === project.id).length
    if (!window.confirm(`Hapus proyek ${project.name}?${taskCount ? ` ${taskCount} task terkait juga akan dihapus.` : ''}`)) return
    const remainingProjects = projects.filter(p => p.id !== project.id)
    const deletedTaskIds = tasks.filter(t => t.project_id === project.id).map(t => t.id)
    setProjects(remainingProjects)
    setTasks(v => v.filter(t => t.project_id !== project.id))
    setBatches(v => v.map(batch => {
      const task_ids = batch.task_ids.filter(id => !deletedTaskIds.includes(id))
      return task_ids.length === batch.task_ids.length ? batch : { ...batch, task_ids, success: task_ids.length }
    }))
    if (projectId === project.id) setProjectId(remainingProjects[0]?.id || '')
    notify(`Proyek ${project.name} dan task terkait berhasil dihapus`)
  }
  const duplicateProjectWithTasks = (source: Project, name: string, prefix: string, resetStatuses: boolean) => {
    const normalizedPrefix = prefix.toUpperCase()
    if (projects.some(p => p.key_prefix === normalizedPrefix)) {
      notify(`Key prefix ${normalizedPrefix} sudah digunakan.`, 'error')
      return
    }
    const newProject: Project = {
      id: `p${Date.now()}`,
      name,
      key_prefix: normalizedPrefix,
      description: source.description,
      color: source.color,
      created_at: new Date().toISOString().slice(0, 10),
    }
    const sourceTasks = tasks.filter(t => t.project_id === source.id)
    const duplicatedTasks = sourceTasks.map((task, index) => ({
      ...task,
      id: `t${Date.now()}-${index}`,
      task_key: `${normalizedPrefix}-${task.task_key.split('-').pop()}`,
      project_id: newProject.id,
      status: resetStatuses ? 'To Do' as Status : task.status,
      status_history: resetStatuses ? [{ status: 'To Do' as Status, at: new Date().toISOString() }] : task.status_history,
      started_at: resetStatuses ? undefined : task.started_at,
      completed_at: resetStatuses ? undefined : task.completed_at,
      import_batch_id: undefined,
      created_at: new Date().toISOString().slice(0, 10),
    }))
    setProjects(v => [...v, newProject])
    setTasks(v => [...v, ...duplicatedTasks])
    setProjectId(newProject.id)
    setDuplicateProject(null)
    notify(`Proyek ${name} berhasil diduplikasi dengan ${duplicatedTasks.length} task`)
  }
  const createTask = (draft: Omit<Task, 'id' | 'task_key' | 'created_at' | 'status_history'>) => {
    const project = projects.find(p => p.id === draft.project_id)
    if (!project) {
      notify('Proyek task tidak ditemukan.', 'error')
      return
    }
    const createdAt = new Date().toISOString()
    const targetIndex = statusList.indexOf(draft.status)
    const statusHistory = statusList.slice(0, targetIndex + 1).map(status => ({ status, at: createdAt }))
    const nextNumber = tasks
      .filter(t => t.project_id === project.id)
      .reduce((max, task) => Math.max(max, Number(task.task_key.split('-').pop()) || 0), 100) + 1
    const task: Task = {
      ...draft,
      id: `t${Date.now()}`,
      task_key: `${project.key_prefix}-${nextNumber}`,
      created_at: createdAt,
      started_at: targetIndex >= 1 ? createdAt : undefined,
      completed_at: draft.status === 'Done' ? createdAt : undefined,
      status_history: statusHistory,
    }
    setTasks(v => [...v, task])
    setProjectId(project.id)
    setTaskModal(false)
    notify(`${task.task_key} berhasil dibuat`)
  }
  const toggleSelectedTask = (id: string) => {
    setSelectedTaskIds(v => v.includes(id) ? v.filter(item => item !== id) : [...v, id])
  }
  const applyBulkAction = () => {
    if (!selectedTaskIds.length || !bulkValue) return
    setTasks(v => v.map(task => {
      if (!selectedTaskIds.includes(task.id)) return task
      if (bulkAction === 'status') return changeTaskStatus(task, bulkValue as Status, new Date().toISOString(), currentUser.name)
      if (bulkAction === 'owner') return { ...task, owner_id: bulkValue || undefined }
      return { ...task, priority: bulkValue as Priority }
    }))
    notify(`${selectedTaskIds.length} task berhasil diperbarui`)
    setSelectedTaskIds([])
  }
  return <>
    <PageHead title="Projects / Kanban" subtitle="Kelola pekerjaan dan pantau progres setiap proyek." action={currentUser.role !== 'member' ? <div className="page-actions"><button className="secondary" onClick={() => setTaskModal(true)}><Plus size={17} />Tambah Task</button><button className="primary" onClick={() => setProjectModal('new')}><Plus size={17} />Proyek Baru</button></div> : undefined} />
    <div className="project-toolbar">
      <select value={projectId} onChange={e => setProjectId(e.target.value)}>{projects.map(p => <option key={p.id} value={p.id}>{p.name} · {p.key_prefix}</option>)}</select>
      <div className="toolbar-search"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter task..." /></div>
      <select className="saved-view-select" value="" onChange={e => e.target.value && loadProjectView(e.target.value)}><option value="">Saved Views</option>{savedViews.filter(v => v.page === 'projects').map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
      <button className="secondary" onClick={saveProjectView}><Settings size={15} />Simpan View</button>
      <div className="segmented"><button className={view === 'dashboard' ? 'active' : ''} onClick={() => setView('dashboard')}><LayoutDashboard size={16} />Dashboard</button><button className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}><FolderKanban size={16} />Board</button><button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}><List size={16} />List</button>{currentUser.role !== 'member' && <button className={view === 'manage' ? 'active' : ''} onClick={() => setView('manage')}><Settings size={16} />Kelola</button>}</div>
    </div>
    {currentUser.role !== 'member' && selectedTaskIds.length > 0 && <div className="bulk-toolbar">
      <b>{selectedTaskIds.length} task dipilih</b>
      <select value={bulkAction} onChange={e => {
        const action = e.target.value as 'status' | 'owner' | 'priority'
        setBulkAction(action)
        setBulkValue(action === 'status' ? 'To Do' : action === 'priority' ? 'Medium' : '')
      }}><option value="status">Ubah Status</option><option value="owner">Ubah Owner</option><option value="priority">Ubah Priority</option></select>
      {bulkAction === 'status' && <select value={bulkValue} onChange={e => setBulkValue(e.target.value)}>{statusList.map(s => <option key={s}>{s}</option>)}</select>}
      {bulkAction === 'owner' && <select value={bulkValue} onChange={e => setBulkValue(e.target.value)}><option value="">Unassigned</option>{users.filter(u => u.is_active).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>}
      {bulkAction === 'priority' && <select value={bulkValue} onChange={e => setBulkValue(e.target.value)}>{priorityList.map(p => <option key={p}>{p}</option>)}</select>}
      <button className="primary" onClick={applyBulkAction}>Terapkan</button>
      <button className="secondary" onClick={() => setSelectedTaskIds([])}>Batal</button>
    </div>}
    {view === 'dashboard' ? <div className="project-dashboard"><Dashboard tasks={selectedProjectTasks} projects={projects.filter(p => p.id === projectId)} users={users} /></div> :
      view === 'manage' ? <div className="table-card"><table><thead><tr><th>Proyek</th><th>Description</th><th>Key</th><th>Total Task</th><th>Dibuat</th><th>Aksi</th></tr></thead><tbody>{projects.map(p => <tr key={p.id}><td><b>{p.name}</b></td><td className="description-cell">{p.description || '—'}</td><td><span className="key-chip">{p.key_prefix}</span></td><td>{tasks.filter(t => t.project_id === p.id).length}</td><td>{p.created_at}</td><td><div className="row-actions"><button className="secondary" onClick={() => setProjectModal(p)}>Edit</button><button className="secondary" onClick={() => setDuplicateProject(p)}><Copy size={14} />Duplicate</button><button className="danger-text" onClick={() => deleteProject(p)}>Hapus</button></div></td></tr>)}</tbody></table></div> :
      view === 'board' ? <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}><div className="kanban">{statusList.map(status => <KanbanColumn key={status} status={status} tasks={projectTasks.filter(t => t.status === status)} users={users} onTaskClick={onTaskClick} />)}</div></DndContext> :
      <div className="table-card"><table><thead><tr>{currentUser.role !== 'member' && <th><input type="checkbox" aria-label="Pilih semua task" checked={projectTasks.length > 0 && projectTasks.every(t => selectedTaskIds.includes(t.id))} onChange={e => setSelectedTaskIds(e.target.checked ? projectTasks.map(t => t.id) : [])} /></th>}<th>Task</th><th>Project</th><th>Owner</th><th>Priority</th><th>Status</th><th>Due Date</th></tr></thead><tbody>{projectTasks.map(t => <tr key={t.id} onClick={() => onTaskClick(t)}>{currentUser.role !== 'member' && <td><input type="checkbox" checked={selectedTaskIds.includes(t.id)} onClick={e => e.stopPropagation()} onChange={() => toggleSelectedTask(t.id)} /></td>}<td><b>{t.task_key}</b><span>{t.title}</span></td><td>{projects.find(p => p.id === t.project_id)?.name}</td><td>{users.find(u => u.id === t.owner_id)?.name || 'Unassigned'}</td><td><Badge text={t.priority} kind="priority" /></td><td><Badge text={t.status} kind="status" /></td><td>{t.due_date}</td></tr>)}</tbody></table></div>}
    {projectModal && <ProjectModal project={projectModal === 'new' ? undefined : projectModal} onClose={() => setProjectModal(null)} onSave={saveProject} />}
    {duplicateProject && <DuplicateProjectModal project={duplicateProject} onClose={() => setDuplicateProject(null)} onDuplicate={duplicateProjectWithTasks} />}
    {taskModal && <TaskModal projectId={projectId} projects={projects} users={users} onClose={() => setTaskModal(false)} onCreate={createTask} />}
  </>
}

function KanbanColumn({ status, tasks, users, onTaskClick }: { status: Status; tasks: Task[]; users: User[]; onTaskClick: (t: Task) => void }) {
  const { setNodeRef } = useSortable({ id: status })
  return <section ref={setNodeRef} className="kanban-column"><div className="column-head"><span className="status-dot" style={{ background: colorMap[status] }} /><b>{status}</b><small>{tasks.length}</small><button><Plus size={15} /></button></div>
    <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>{tasks.map(t => <TaskCard key={t.id} task={t} owner={users.find(u => u.id === t.owner_id)} onClick={() => onTaskClick(t)} />)}</SortableContext>
  </section>
}
function TaskCard({ task, owner, onClick }: { task: Task; owner?: User; onClick: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id })
  return <article ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }} className="task-card" onClick={onClick} {...attributes} {...listeners}>
    <div className="task-card-top"><span>{task.task_key}</span><Badge text={task.priority} kind="priority" /></div><h4>{task.title}</h4><div className="task-card-bottom"><div className="avatar tiny">{owner?.name.slice(0, 1) || '?'}</div><span><CalendarDays size={13} />{task.due_date}</span></div>
  </article>
}

function Badge({ text, kind }: { text: string; kind: 'priority' | 'status' }) {
  const color = kind === 'priority' ? priorityColor[text as Priority] : colorMap[text as Status]
  return <span className={`badge ${kind}`} style={{ color, background: `${color}16` }}>{text}</span>
}

function ProjectModal({ project, onClose, onSave }: { project?: Project; onClose: () => void; onSave: (name: string, prefix: string, description: string) => void }) {
  const [name, setName] = useState(project?.name || '')
  const [prefix, setPrefix] = useState(project?.key_prefix || '')
  const [description, setDescription] = useState(project?.description || '')
  return <div className="modal-backdrop"><form className="modal" onSubmit={e => { e.preventDefault(); onSave(name, prefix, description) }}><div className="modal-head"><h3>{project ? 'Edit Proyek' : 'Proyek Baru'}</h3><button type="button" onClick={onClose}><X size={18} /></button></div><label>Nama proyek<input value={name} onChange={e => setName(e.target.value)} required /></label><label>Key prefix<input value={prefix} onChange={e => setPrefix(e.target.value.toUpperCase())} maxLength={5} placeholder="DEV" required /></label><label>Description<textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Deskripsi singkat proyek..." /></label><div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary" type="submit">{project ? 'Simpan Perubahan' : 'Buat Proyek'}</button></div></form></div>
}

function TaskModal({ projectId, projects, users, onClose, onCreate }: {
  projectId: string
  projects: Project[]
  users: User[]
  onClose: () => void
  onCreate: (draft: Omit<Task, 'id' | 'task_key' | 'created_at' | 'status_history'>) => void
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [selectedProject, setSelectedProject] = useState(projectId || projects[0]?.id || '')
  const [ownerId, setOwnerId] = useState('')
  const [priority, setPriority] = useState<Priority>('Medium')
  const [dueDate, setDueDate] = useState('')
  const [status, setStatus] = useState<Status>('To Do')
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    onCreate({ title, description, project_id: selectedProject, owner_id: ownerId || undefined, priority, due_date: dueDate, status })
  }
  return <div className="modal-backdrop"><form className="modal task-modal" onSubmit={submit}>
    <div className="modal-head"><h3>Tambah Task Baru</h3><button type="button" onClick={onClose}><X size={18} /></button></div>
    <label>Judul task<input value={title} onChange={e => setTitle(e.target.value)} required placeholder="Contoh: Siapkan desain halaman utama" /></label>
    <label>Description<textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Deskripsi, tujuan, atau catatan task..." /></label>
    <div className="form-grid">
      <label>Project<select value={selectedProject} onChange={e => setSelectedProject(e.target.value)} required>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Owner<select value={ownerId} onChange={e => setOwnerId(e.target.value)}><option value="">Unassigned</option>{users.filter(u => u.is_active).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label>Priority<select value={priority} onChange={e => setPriority(e.target.value as Priority)}>{priorityList.map(p => <option key={p}>{p}</option>)}</select></label>
      <label>Status<select value={status} onChange={e => setStatus(e.target.value as Status)}>{statusList.map(s => <option key={s}>{s}</option>)}</select></label>
    </div>
    <label>Due date<input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} /></label>
    <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary" type="submit">Buat Task</button></div>
  </form></div>
}

function DuplicateProjectModal({ project, onClose, onDuplicate }: {
  project: Project
  onClose: () => void
  onDuplicate: (source: Project, name: string, prefix: string, resetStatuses: boolean) => void
}) {
  const [name, setName] = useState(`${project.name} (Copy)`)
  const [prefix, setPrefix] = useState(`${project.key_prefix.slice(0, 3)}CP`)
  const [resetStatuses, setResetStatuses] = useState(true)
  return <div className="modal-backdrop"><form className="modal" onSubmit={e => { e.preventDefault(); onDuplicate(project, name, prefix, resetStatuses) }}>
    <div className="modal-head"><h3>Duplicate Proyek</h3><button type="button" onClick={onClose}><X size={18} /></button></div>
    <p className="modal-description">Salin proyek <b>{project.name}</b> beserta seluruh task dan detailnya.</p>
    <label>Nama proyek baru<input value={name} onChange={e => setName(e.target.value)} required /></label>
    <label>Key prefix baru<input value={prefix} onChange={e => setPrefix(e.target.value.toUpperCase())} maxLength={5} required /></label>
    <fieldset className="status-choice"><legend>Status task hasil duplikasi</legend>
      <label><input type="radio" name="status-choice" checked={resetStatuses} onChange={() => setResetStatuses(true)} /><span><b>Set semua task menjadi To Do</b><small>Mulai ulang alur pekerjaan dari awal.</small></span></label>
      <label><input type="radio" name="status-choice" checked={!resetStatuses} onChange={() => setResetStatuses(false)} /><span><b>Pertahankan status seperti as is</b><small>Salin status task apa adanya.</small></span></label>
    </fieldset>
    <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary" type="submit"><Copy size={15} />Duplicate Proyek</button></div>
  </form></div>
}

function TaskDrawer({ task, tasks, setTasks, projects, users, currentUser, onClose, notify }: {
  task: Task; tasks: Task[]; setTasks: React.Dispatch<React.SetStateAction<Task[]>>; projects: Project[]; users: User[]; currentUser: User; onClose: () => void; notify: (s: string, k?: 'success' | 'error') => void
}) {
  const [draft, setDraft] = useState(task)
  const [comment, setComment] = useState('')
  const [checklistText, setChecklistText] = useState('')
  const [watchersOpen, setWatchersOpen] = useState(false)
  const [dependenciesOpen, setDependenciesOpen] = useState(false)
  const canEditDetails = currentUser.role !== 'member'
  const save = () => {
    const changed = task.status === draft.status
      ? draft
      : changeTaskStatus({ ...task, ...draft, status: task.status }, draft.status, new Date().toISOString(), currentUser.name)
    const updated = {
      ...changed,
      activity_log: [...(changed.activity_log || []), ...buildTaskActivityLog(task, draft, currentUser.name, projects, users)],
    }
    setTasks(v => v.map(t => t.id === updated.id ? updated : t))
    notify('Perubahan task disimpan')
    onClose()
  }
  const update = (key: keyof Task, value: string) => setDraft(v => ({ ...v, [key]: value }))
  const updateNumber = (key: keyof Task, value: string) => setDraft(v => ({ ...v, [key]: value ? Number(value) : undefined }))
  const toggleArrayValue = (key: 'watchers' | 'dependencies', value: string) => {
    setDraft(v => ({
      ...v,
      [key]: (v[key] || []).includes(value)
        ? (v[key] || []).filter(item => item !== value)
        : [...(v[key] || []), value],
    }))
  }
  const addComment = () => {
    if (!comment.trim()) return
    setDraft(v => ({
      ...v,
      comments: [...(v.comments || []), {
        id: `c${Date.now()}`,
        author_id: currentUser.id,
        author_name: currentUser.name,
        text: comment.trim(),
        created_at: new Date().toISOString(),
      }],
    }))
    setComment('')
  }
  const addAttachment = (file?: File) => {
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      notify('Attachment maksimal 2 MB.', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setDraft(v => ({
        ...v,
        attachments: [...(v.attachments || []), {
          id: `a${Date.now()}`,
          name: file.name,
          type: file.type,
          size: file.size,
          data_url: String(reader.result),
          uploaded_by: currentUser.name,
          created_at: new Date().toISOString(),
        }],
      }))
      notify(`${file.name} berhasil dilampirkan`)
    }
    reader.onerror = () => notify('Gagal membaca attachment.', 'error')
    reader.readAsDataURL(file)
  }
  const downloadAttachment = (attachment: TaskAttachment) => {
    const link = document.createElement('a')
    link.href = attachment.data_url
    link.download = attachment.name
    link.click()
  }
  const addChecklistItem = () => {
    if (!checklistText.trim()) return
    setDraft(v => ({ ...v, checklist: [...(v.checklist || []), { id: `c${Date.now()}`, text: checklistText.trim(), done: false }] }))
    setChecklistText('')
  }
  const toggleChecklistItem = (id: string) => {
    setDraft(v => ({ ...v, checklist: (v.checklist || []).map(item => item.id === id ? { ...item, done: !item.done } : item) }))
  }
  const removeChecklistItem = (id: string) => {
    setDraft(v => ({ ...v, checklist: (v.checklist || []).filter(item => item.id !== id) }))
  }
  return <div className="drawer-backdrop" onMouseDown={onClose}><aside className="drawer" onMouseDown={e => e.stopPropagation()}><div className="drawer-head"><div><small>{draft.task_key}</small><h3>Detail Task</h3></div><button onClick={onClose}><X size={20} /></button></div><div className="drawer-body">
    <label>Judul<input value={draft.title} disabled={!canEditDetails} onChange={e => update('title', e.target.value)} /></label>
    <label>Deskripsi<textarea value={draft.description} disabled={!canEditDetails} onChange={e => update('description', e.target.value)} /></label>
    <div className="form-grid"><label>Project<select value={draft.project_id} disabled={!canEditDetails} onChange={e => update('project_id', e.target.value)}>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Owner<select value={draft.owner_id || ''} disabled={!canEditDetails} onChange={e => update('owner_id', e.target.value)}><option value="">Unassigned</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label></div>
    <div className="form-grid"><label>Priority<select value={draft.priority} disabled={!canEditDetails} onChange={e => update('priority', e.target.value)}>{priorityList.map(p => <option key={p}>{p}</option>)}</select></label><label>Status<select value={draft.status} onChange={e => update('status', e.target.value)}>{statusList.map(s => <option key={s}>{s}</option>)}</select></label></div>
    <label>Due date<input type="date" value={draft.due_date} disabled={!canEditDetails} onChange={e => update('due_date', e.target.value)} /></label>
    <div className="form-grid">
      <label>Estimasi waktu (jam)<input type="number" min="0" step="0.5" value={draft.estimate_hours ?? ''} disabled={!canEditDetails} onChange={e => updateNumber('estimate_hours', e.target.value)} placeholder="Contoh: 8" /></label>
      <label>Label / Tag<input value={(draft.labels || []).join(', ')} disabled={!canEditDetails} onChange={e => setDraft(v => ({ ...v, labels: e.target.value.split(',').map(s => s.trim()).filter(Boolean) }))} placeholder="frontend, urgent" /></label>
    </div>
    <div className={`task-section collapsible ${watchersOpen ? 'open' : ''}`}>
      <button className="section-toggle" type="button" aria-expanded={watchersOpen} onClick={() => setWatchersOpen(v => !v)}>
        <span><b>Watchers</b><small>{(draft.watchers || []).length} dipilih</small></span><ChevronDown size={18} />
      </button>
      {watchersOpen && <div className="option-grid">{users.filter(u => u.is_active).map(user => <label key={user.id} className="option-check"><input type="checkbox" checked={(draft.watchers || []).includes(user.id)} disabled={!canEditDetails} onChange={() => toggleArrayValue('watchers', user.id)} /><span>{user.name}</span></label>)}</div>}
    </div>
    <div className={`task-section collapsible ${dependenciesOpen ? 'open' : ''}`}>
      <button className="section-toggle" type="button" aria-expanded={dependenciesOpen} onClick={() => setDependenciesOpen(v => !v)}>
        <span><b>Task Dependencies</b><small>{(draft.dependencies || []).length} dipilih</small></span><ChevronDown size={18} />
      </button>
      {dependenciesOpen && <div className="option-grid">{tasks.filter(t => t.id !== draft.id).map(task => <label key={task.id} className="option-check"><input type="checkbox" checked={(draft.dependencies || []).includes(task.id)} disabled={!canEditDetails} onChange={() => toggleArrayValue('dependencies', task.id)} /><span><b>{task.task_key}</b> · {task.title}</span></label>)}</div>}
    </div>
    <div className="history"><h4>Riwayat Status</h4><div><span className="timeline-dot" /><p><b>Task dibuat</b><small>{new Date(draft.created_at).toLocaleString('id-ID')}</small></p></div>{(draft.status_history || []).map(event => <div key={`${event.status}-${event.at}`}><span className={`timeline-dot ${event.status === 'Done' ? 'done' : ''}`} /><p><b>{event.status === 'In Progress' ? 'Mulai dikerjakan' : event.status === 'Done' ? 'Diselesaikan' : event.status}</b><small>{new Date(event.at).toLocaleString('id-ID')} · {event.status === 'In Progress' ? 'started_at' : event.status === 'Done' ? 'completed_at' : 'status_at'}</small></p></div>)}</div>
    <div className="task-section"><h4>Checklist / Subtask</h4>{(draft.checklist || []).length > 0 && <div className="checklist-progress"><span><b>{(draft.checklist || []).filter(i => i.done).length}/{(draft.checklist || []).length}</b> selesai</span><div><i style={{ width: `${(draft.checklist || []).length ? (draft.checklist || []).filter(i => i.done).length / (draft.checklist || []).length * 100 : 0}%` }} /></div></div>}{(draft.checklist || []).map(item => <div className="checklist-item" key={item.id}><input type="checkbox" checked={item.done} onChange={() => toggleChecklistItem(item.id)} /><span className={item.done ? 'done' : ''}>{item.text}</span><button type="button" onClick={() => removeChecklistItem(item.id)}><X size={14} /></button></div>)}<div className="checklist-form"><input value={checklistText} onChange={e => setChecklistText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addChecklistItem() } }} placeholder="Tambahkan checklist..." /><button className="secondary" type="button" onClick={addChecklistItem}><Plus size={15} />Tambah</button></div></div>
    <div className="task-section"><h4>Komentar</h4>{(draft.comments || []).map(item => <div className="comment-item" key={item.id}><div className="avatar tiny">{item.author_name.slice(0, 1)}</div><div><b>{item.author_name}</b><small>{new Date(item.created_at).toLocaleString('id-ID')}</small><p>{item.text}</p></div></div>)}<div className="comment-form"><textarea value={comment} onChange={e => setComment(e.target.value)} placeholder="Tulis komentar..." /><button className="primary" type="button" onClick={addComment}>Tambah Komentar</button></div></div>
    <div className="task-section"><h4>Attachment</h4><label className="attachment-upload"><Upload size={16} />Pilih file (maks. 2 MB)<input type="file" onChange={e => addAttachment(e.target.files?.[0])} /></label>{(draft.attachments || []).map(item => <button className="attachment-item" key={item.id} type="button" onClick={() => downloadAttachment(item)}><FileSpreadsheet size={17} /><span><b>{item.name}</b><small>{Math.ceil(item.size / 1024)} KB · {item.uploaded_by}</small></span><Download size={15} /></button>)}</div>
    <div className="task-section activity-log"><h4>Activity Log</h4>{(draft.activity_log || []).length ? [...(draft.activity_log || [])].reverse().map(item => <div className="activity-item" key={item.id}><span className="activity-dot" /><p><b>{item.actor}</b> mengubah <b>{item.field}</b><small>{item.from || 'Kosong'} → {item.to || 'Kosong'}</small><small>{new Date(item.at).toLocaleString('id-ID')}</small></p></div>) : <p className="empty-log">Belum ada perubahan.</p>}</div>
  </div><div className="drawer-footer"><button className="secondary" onClick={onClose}>Batal</button><button className="primary" onClick={save}>Simpan Perubahan</button></div></aside></div>
}

function ImportPage({ tasks, setTasks, projects, setProjects, users, batches, setBatches, currentUser, notify }: {
  tasks: Task[]; setTasks: React.Dispatch<React.SetStateAction<Task[]>>; projects: Project[]; setProjects: React.Dispatch<React.SetStateAction<Project[]>>;
  users: User[]; batches: ImportBatch[]; setBatches: React.Dispatch<React.SetStateAction<ImportBatch[]>>; currentUser: User; notify: (s: string, k?: 'success' | 'error') => void
}) {
  const [step, setStep] = useState(1)
  const [rows, setRows] = useState<Record<string, string>[]>([])
  const [headers, setHeaders] = useState<string[]>([])
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [filename, setFilename] = useState('')
  const [autoCreate, setAutoCreate] = useState(true)
  const [rollbackConfirm, setRollbackConfirm] = useState<ImportBatch | null>(null)
  const parseFile = (file: File) => {
    if (file.size > 10 * 1024 * 1024) return notify('Ukuran file melebihi 10 MB.', 'error')
    setFilename(file.name)
    const done = (data: Record<string, string>[]) => { setRows(data); setHeaders(Object.keys(data[0] || {})); setMapping({ title: Object.keys(data[0] || {}).find(h => /task|judul|name/i.test(h)) || '', description: Object.keys(data[0] || {}).find(h => /description|deskripsi/i.test(h)) || '', project_id: Object.keys(data[0] || {}).find(h => /project/i.test(h)) || '', owner_id: Object.keys(data[0] || {}).find(h => /owner|pic/i.test(h)) || '', priority: Object.keys(data[0] || {}).find(h => /priority|urgent/i.test(h)) || '', due_date: Object.keys(data[0] || {}).find(h => /due|tanggal/i.test(h)) || '', status: Object.keys(data[0] || {}).find(h => /status/i.test(h)) || '' }); setStep(2) }
    if (file.name.toLowerCase().endsWith('.csv')) Papa.parse(file, { header: true, skipEmptyLines: true, complete: r => done(r.data as Record<string, string>[]), error: () => notify('Gagal membaca CSV.', 'error') })
    else { const reader = new FileReader(); reader.onload = e => { const wb = XLSX.read(e.target?.result, { type: 'array' }); done(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]])) }; reader.readAsArrayBuffer(file) }
  }
  const normalizedRows = rows.map(r => ({
    title: r[mapping.title] || '', description: r[mapping.description] || '', project: r[mapping.project_id] || '', owner: r[mapping.owner_id] || '',
    priority: r[mapping.priority] || 'Medium', due: r[mapping.due_date] || '', status: r[mapping.status] || 'To Do',
  }))
  const existingTaskKeys = new Set(tasks.map(t => {
    const project = projects.find(p => p.id === t.project_id)
    return `${t.title.toLowerCase()}|${project?.name.toLowerCase() || ''}`
  }))
  const seenTaskKeys = new Set<string>()
  const duplicateIndexes = new Set<number>()
  normalizedRows.forEach((row, index) => {
    const key = `${row.title.trim().toLowerCase()}|${row.project.trim().toLowerCase()}`
    if (existingTaskKeys.has(key) || seenTaskKeys.has(key)) duplicateIndexes.add(index)
    seenTaskKeys.add(key)
  })
  const invalidIndexes = new Set(normalizedRows
    .map((row, index) => !row.title || !row.project || (row.due && !validDate(row.due)) || duplicateIndexes.has(index) ? index : -1)
    .filter(index => index >= 0))
  const invalid = normalizedRows.filter((_row, index) => invalidIndexes.has(index))
  const newProjectNames = [...new Set(normalizedRows
    .map(row => row.project.trim())
    .filter(name => name && !projects.some(p => p.name.toLowerCase() === name.toLowerCase())))]
  const updatePreviewRow = (index: number, field: string, value: string) => {
    const header = mapping[field]
    if (!header) return
    setRows(v => v.map((row, rowIndex) => rowIndex === index ? { ...row, [header]: value } : row))
  }
  const downloadFailedRows = () => {
    const failedRows = normalizedRows.filter((_row, index) => invalidIndexes.has(index))
    const ws = XLSX.utils.json_to_sheet(failedRows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Baris Gagal')
    XLSX.writeFile(wb, 'planora-import-gagal.xlsx')
  }
  const execute = () => {
    const batchId = `batch-${Date.now()}`
    const added: Task[] = []
    const nextProjects = [...projects]
    normalizedRows.forEach((r, i) => {
      if (invalidIndexes.has(i)) return
      let project = nextProjects.find(p => p.name.toLowerCase() === r.project.toLowerCase())
      if (!project && autoCreate) { project = { id: `p${Date.now()}-${i}`, name: r.project, key_prefix: r.project.replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase(), description: '', color: '#6c5ce7', created_at: new Date().toISOString().slice(0, 10) }; nextProjects.push(project) }
      if (!project) return
      const owner = users.find(u => u.name.toLowerCase() === r.owner.toLowerCase() || u.email.toLowerCase() === r.owner.toLowerCase())
      const priority = normalizePriority(r.priority)
      const status = normalizeStatus(r.status)
      const id = `t${Date.now()}-${i}`
      const createdAt = new Date().toISOString()
      const targetIndex = statusList.indexOf(status)
      const statusHistory = statusList.slice(0, targetIndex + 1).map(s => ({ status: s, at: createdAt }))
      added.push({ id, task_key: `${project.key_prefix}-${101 + tasks.length + i}`, title: r.title, description: r.description, project_id: project.id, owner_id: owner?.id, priority, status, due_date: r.due ? normalizeDate(r.due) : '', created_at: createdAt, started_at: targetIndex >= 1 ? createdAt : undefined, completed_at: status === 'Done' ? createdAt : undefined, status_history: statusHistory, import_batch_id: batchId })
    })
    setProjects(nextProjects); setTasks(v => [...v, ...added])
    setBatches(v => [{ id: batchId, filename, uploader: currentUser.name, created_at: new Date().toISOString(), success: added.length, failed: rows.length - added.length, task_ids: added.map(t => t.id) }, ...v])
    notify(`${added.length} task berhasil diimpor`)
    setStep(4)
  }
  const rollback = (b: ImportBatch) => {
    setTasks(v => v.filter(t => !b.task_ids.includes(t.id)))
    setBatches(v => v.map(batch => batch.id === b.id ? {
      ...batch,
      rolled_back_by: currentUser.name,
      rolled_back_at: new Date().toISOString(),
    } : batch))
    setRollbackConfirm(null)
    notify(`Batch ${b.filename} berhasil di-rollback`)
  }
  return <>
    <PageHead title="Bulk Import" subtitle="Impor task dari Excel atau CSV dengan validasi dan rollback." />
    <div className="wizard">
      <div className="steps">{['Upload & Template', 'Mapping Kolom', 'Preview', 'Eksekusi'].map((s, i) => <div key={s} className={step >= i + 1 ? 'step active' : 'step'}><span>{i + 1}</span><b>{s}</b></div>)}</div>
      {step === 1 && <div className="wizard-panel"><div className="upload-zone" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) parseFile(f) }}><Upload size={34} /><h3>Unggah file Excel atau CSV</h3><p>Format .xlsx, .xls, .csv · Maks. 10 MB</p><label className="primary">Pilih File<input type="file" accept=".xlsx,.xls,.csv" onChange={e => e.target.files?.[0] && parseFile(e.target.files[0])} /></label></div><div className="template-actions"><button className="secondary" onClick={() => downloadTemplate('xlsx')}><Download size={16} />Download Template Excel</button><button className="secondary" onClick={() => downloadTemplate('csv')}><Download size={16} />Download Template CSV</button></div><div className="format-help"><b>Format:</b> Task name dan Project wajib. Due date opsional. Priority kosong → Medium. Status kosong → To Do.</div></div>}
      {step === 2 && <div className="wizard-panel"><h3>Pemetaan Kolom</h3><p>Sesuaikan setiap field sistem dengan kolom pada file.</p><div className="mapping-grid">{['title','description','project_id','owner_id','priority','due_date','status'].map(f => <label key={f}>{fieldLabel(f)}<select value={mapping[f] || ''} onChange={e => setMapping(v => ({ ...v, [f]: e.target.value }))}><option value="">— Tidak dipetakan —</option>{headers.map(h => <option key={h}>{h}</option>)}</select></label>)}</div><label className="checkbox"><input type="checkbox" checked={autoCreate} onChange={e => setAutoCreate(e.target.checked)} />Auto-create Project jika belum ada</label><div className="wizard-actions"><button className="secondary" onClick={() => setStep(1)}>Kembali</button><button className="primary" onClick={() => setStep(3)}>Lanjut ke Preview</button></div></div>}
      {step === 3 && <div className="wizard-panel">
        <div className="validation-summary"><span><b>{rows.length - invalid.length}</b> siap impor</span><span className="danger"><b>{invalid.length}</b> perlu perbaikan</span><span><b>{autoCreate ? newProjectNames.length : 0}</b> project baru</span></div>
        {invalid.length > 0 && <button className="secondary failed-download" onClick={downloadFailedRows}><Download size={15} />Download Baris Gagal</button>}
        <div className="table-card import-preview"><table><thead><tr><th>Task</th><th>Description</th><th>Project</th><th>Owner</th><th>Priority</th><th>Due date</th><th>Status</th></tr></thead><tbody>{normalizedRows.slice(0, 10).map((r, i) => {
          const issue = duplicateIndexes.has(i) ? 'Duplikat' : !r.title || !r.project ? 'Wajib' : r.due && !validDate(r.due) ? 'Tanggal' : ''
          return <tr key={i} className={issue === 'Wajib' ? 'row-error' : issue ? 'row-warning' : ''}>
            <td><input value={r.title} onChange={e => updatePreviewRow(i, 'title', e.target.value)} />{issue && <small className="issue-label">{issue}</small>}</td>
            <td><input value={r.description} onChange={e => updatePreviewRow(i, 'description', e.target.value)} /></td>
            <td><input value={r.project} onChange={e => updatePreviewRow(i, 'project_id', e.target.value)} /></td>
            <td>{r.owner || 'Unassigned'}</td>
            <td>{normalizePriority(r.priority)}</td>
            <td><input type="text" value={r.due} onChange={e => updatePreviewRow(i, 'due_date', e.target.value)} /></td>
            <td>{r.status}</td>
          </tr>
        })}</tbody></table></div>
        {autoCreate && newProjectNames.length > 0 && <div className="project-preview"><b>Project yang akan dibuat:</b>{newProjectNames.join(', ')}</div>}
        <div className="wizard-actions"><button className="secondary" onClick={() => setStep(2)}>Kembali</button><button className="primary" disabled={rows.length - invalid.length === 0} onClick={execute}>Impor {rows.length - invalid.length} Task</button></div>
      </div>}
      {step === 4 && <div className="wizard-panel success-panel"><CheckCircle2 size={46} /><h3>Impor selesai</h3><p>Task baru telah langsung tersedia di Kanban, Dashboard, dan Report.</p><button className="primary" onClick={() => { setStep(1); setRows([]) }}>Impor Lagi</button></div>}
    </div>
    <section className="history-card"><div className="card-head"><div><h3>Riwayat Import Batch</h3><p>Rollback akan menghapus semua task dalam batch.</p></div></div><div className="table-card"><table><thead><tr><th>File</th><th>Pengunggah</th><th>Waktu</th><th>Sukses</th><th>Gagal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{batches.map(b => <tr key={b.id}><td><FileSpreadsheet size={16} />{b.filename}</td><td>{b.uploader}</td><td>{new Date(b.created_at).toLocaleString('id-ID')}</td><td>{b.success}</td><td>{b.failed}</td><td>{b.rolled_back_at ? <span className="rollback-status">Rolled back oleh {b.rolled_back_by}</span> : <span className="status-active">Aktif</span>}</td><td>{b.rolled_back_at ? <span className="muted-text">{new Date(b.rolled_back_at).toLocaleString('id-ID')}</span> : <button className="danger-text" onClick={() => setRollbackConfirm(b)}><RotateCcw size={15} />Rollback</button>}</td></tr>)}</tbody></table></div></section>
    {rollbackConfirm && <RollbackModal batch={rollbackConfirm} tasks={tasks} onClose={() => setRollbackConfirm(null)} onConfirm={() => rollback(rollbackConfirm)} />}
  </>
}

function RollbackModal({ batch, tasks, onClose, onConfirm }: {
  batch: ImportBatch
  tasks: Task[]
  onClose: () => void
  onConfirm: () => void
}) {
  const previewTasks = tasks.filter(t => batch.task_ids.includes(t.id))
  return <div className="modal-backdrop"><div className="modal rollback-modal">
    <div className="modal-head"><h3>Konfirmasi Rollback Batch</h3><button type="button" onClick={onClose}><X size={18} /></button></div>
    <p className="modal-description">Batch <b>{batch.filename}</b> berisi <b>{previewTasks.length} task aktif</b>. Semua task tersebut akan dihapus dari Kanban, Dashboard, dan Report.</p>
    <div className="rollback-preview">{previewTasks.slice(0, 8).map(task => <div key={task.id}><b>{task.task_key}</b><span>{task.title}</span></div>)}{previewTasks.length > 8 && <small>+{previewTasks.length - 8} task lainnya</small>}</div>
    <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary danger-button" type="button" onClick={onConfirm}><RotateCcw size={15} />Rollback Batch</button></div>
  </div></div>
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[character] || character)
}
function fieldLabel(f: string) { return ({ title:'Task name', description:'Description', project_id:'Project', owner_id:'Owner', priority:'Priority', due_date:'Due date', status:'Status' } as Record<string,string>)[f] }
function downloadTemplate(type: 'xlsx' | 'csv') {
  const template = [{ 'Task name':'Contoh task', Description:'Deskripsi singkat task', Project:'Website Redesign', Owner:'Dina Member', Priority:'P1', 'Due date':'31/12/2026', Status:'To Do' }]
  if (type === 'csv') {
    const blob = new Blob([Papa.unparse(template)], { type: 'text/csv;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'planora-template.csv'
    link.click()
    URL.revokeObjectURL(link.href)
    return
  }
  const ws = XLSX.utils.json_to_sheet(template)
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Template'); XLSX.writeFile(wb, 'planora-template.xlsx')
}

function ReportsPage({ tasks, projects, users, batches, savedViews, setSavedViews }: {
  tasks: Task[]; projects: Project[]; users: User[]; batches: ImportBatch[]; savedViews: SavedView[]; setSavedViews: React.Dispatch<React.SetStateAction<SavedView[]>>
}) {
  const [tab, setTab] = useState<'progress'|'risk'|'audit'>('progress')
  const [project, setProject] = useState('all')
  const [owner, setOwner] = useState('all')
  const [priority, setPriority] = useState('all')
  const [status, setStatus] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [batch, setBatch] = useState('all')
  const selectedProject = project !== 'all' && !projects.some(p => p.id === project) ? 'all' : project
  const liveProjectIds = useMemo(() => new Set(projects.map(p => p.id)), [projects])
  const liveTasks = useMemo(() => tasks.filter(t => liveProjectIds.has(t.project_id)), [tasks, liveProjectIds])
  const filtered = liveTasks.filter(t =>
    (selectedProject === 'all' || t.project_id === selectedProject) &&
    (owner === 'all' || t.owner_id === owner) &&
    (priority === 'all' || t.priority === priority) &&
    (status === 'all' || t.status === status) &&
    (!fromDate || t.due_date >= fromDate) &&
    (!toDate || t.due_date <= toDate) &&
    (batch === 'all' || t.import_batch_id === batch)
  )
  const visibleBatches = batches.filter(b => batch === 'all' || b.id === batch)
  const resetFilters = () => {
    setProject('all'); setOwner('all'); setPriority('all'); setStatus('all')
    setFromDate(''); setToDate(''); setBatch('all')
  }
  const saveReportView = () => {
    const name = window.prompt('Nama Saved View')
    if (!name?.trim()) return
    setSavedViews(v => [...v, {
      id: `v${Date.now()}`, name: name.trim(), page: 'reports', projectId: selectedProject,
      owner, priority, status, fromDate, toDate, batch,
    }])
  }
  const loadReportView = (id: string) => {
    const saved = savedViews.find(v => v.id === id)
    if (!saved) return
    setProject(saved.projectId || 'all'); setOwner(saved.owner || 'all'); setPriority(saved.priority || 'all')
    setStatus(saved.status || 'all'); setFromDate(saved.fromDate || ''); setToDate(saved.toDate || '')
    setBatch(saved.batch || 'all')
  }
  const printProject = (project: Project) => {
    const projectTasks = filtered.filter(t => t.project_id === project.id)
    const today = new Date().toISOString().slice(0, 10)
    const done = projectTasks.filter(t => t.status === 'Done').length
    const overdue = projectTasks.filter(t => t.status !== 'Done' && t.due_date < today).length
    const critical = projectTasks.filter(t => t.priority === 'Critical' && t.status !== 'Done').length
    const completion = projectTasks.length ? Math.round(done / projectTasks.length * 100) : 0
    const statusData = statusList.map(status => ({ status, count: projectTasks.filter(t => t.status === status).length }))
    const priorityData = priorityList.map(priority => ({ priority, count: projectTasks.filter(t => t.priority === priority).length }))
    const workload = users.filter(u => u.role !== 'admin' && u.is_active).map(user => {
      const owned = projectTasks.filter(t => t.owner_id === user.id)
      return { name: user.name, counts: statusList.map(status => owned.filter(t => t.status === status).length), total: owned.length }
    }).filter(item => item.total > 0)
    const circumference = 2 * Math.PI * 45
    let offset = 0
    const donutSegments = statusData.map(item => {
      if (!item.count) return ''
      const segment = item.count / Math.max(projectTasks.length, 1) * circumference
      const circle = `<circle cx="60" cy="60" r="45" fill="none" stroke="${colorMap[item.status]}" stroke-width="18" stroke-dasharray="${segment} ${circumference}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"/>`
      offset += segment
      return circle
    }).join('')
    const donutSvg = projectTasks.length
      ? `<svg class="donut-svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="45" fill="none" stroke="#e5e7eb" stroke-width="18"/>${donutSegments}<circle cx="60" cy="60" r="28" fill="#fff"/><text x="60" y="64" text-anchor="middle" font-size="15" font-weight="bold" fill="#1f2937">${projectTasks.length}</text></svg>`
      : `<svg class="donut-svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="45" fill="none" stroke="#e5e7eb" stroke-width="18"/><text x="60" y="64" text-anchor="middle" font-size="15" fill="#64748b">0</text></svg>`
    const statusLegend = statusData.map(item => `<div><i style="background:${colorMap[item.status]}"></i>${item.status}<b>${item.count}</b></div>`).join('')
    const priorityMax = Math.max(...priorityData.map(p => p.count), 1)
    const prioritySvg = `<svg class="chart-svg" viewBox="0 0 420 180">${priorityData.map((item, index) => {
      const barHeight = item.count / priorityMax * 115
      const x = 35 + index * 92
      return `<rect x="${x}" y="${145 - barHeight}" width="54" height="${barHeight}" rx="5" fill="${priorityColor[item.priority]}"/><text x="${x + 27}" y="${138 - barHeight}" text-anchor="middle" font-size="11" fill="#334155">${item.count}</text><text x="${x + 27}" y="165" text-anchor="middle" font-size="10" fill="#64748b">${item.priority}</text>`
    }).join('')}<line x1="20" y1="145" x2="405" y2="145" stroke="#e5e7eb"/></svg>`
    const workloadSvg = workload.length
      ? `<svg class="chart-svg" viewBox="0 0 420 ${workload.length * 34 + 20}">${workload.map((item, rowIndex) => {
        const y = rowIndex * 34 + 8
        let x = 112
        const segments = item.counts.map((count, statusIndex) => {
          const width = count / item.total * 230
          const rect = `<rect x="${x}" y="${y}" width="${width}" height="18" fill="${colorMap[statusList[statusIndex]]}"/>`
          x += width
          return rect
        }).join('')
        return `<text x="0" y="${y + 13}" font-size="11" fill="#334155">${escapeHtml(item.name)}</text>${segments}<text x="355" y="${y + 13}" font-size="11" fill="#334155">${item.total}</text>`
      }).join('')}</svg>`
      : '<div class="empty-chart">Tidak ada task dengan owner.</div>'
    const trend = buildCompletionTrend(projectTasks)
    const maxTrend = Math.max(...trend.map(item => Math.max(item.created, item.completed)), 1)
    const chartLeft = 42
    const chartRight = 492
    const chartTop = 12
    const chartBottom = 98
    const chartWidth = chartRight - chartLeft
    const chartHeight = chartBottom - chartTop
    const step = chartWidth / (trend.length - 1)
    const pointFor = (value: number, index: number) =>
      `${chartLeft + index * step},${chartBottom - value / maxTrend * chartHeight}`
    const createdPoints = trend.map((item, i) => pointFor(item.created, i)).join(' ')
    const completedPoints = trend.map((item, i) => pointFor(item.completed, i)).join(' ')
    const yTicks = Array.from({ length: maxTrend + 1 }, (_, value) => {
      const y = chartBottom - value / maxTrend * chartHeight
      return `<line x1="${chartLeft}" y1="${y}" x2="${chartRight}" y2="${y}" stroke="#e5e7eb" stroke-dasharray="3 3"/><text x="${chartLeft - 8}" y="${y + 4}" text-anchor="end" font-size="9" fill="#64748b">${value}</text>`
    }).join('')
    const xLabels = trend.map((item, index) => {
      const x = chartLeft + index * step
      const showLabel = index === 0 || index === trend.length - 1 || index % 3 === 0
      return showLabel ? `<text x="${x}" y="${chartBottom + 18}" text-anchor="middle" font-size="9" fill="#64748b">${escapeHtml(item.day)}</text>` : ''
    }).join('')
    const createdValues = trend.map((item, index) => {
      const x = chartLeft + index * step
      const y = chartBottom - item.created / maxTrend * chartHeight
      return `<circle cx="${x}" cy="${y}" r="2.5" fill="#6c5ce7"/><text x="${x}" y="${y - 7}" text-anchor="middle" font-size="8" fill="#4f46e5">${item.created}</text>`
    }).join('')
    const completedValues = trend.map((item, index) => {
      const x = chartLeft + index * step
      const y = chartBottom - item.completed / maxTrend * chartHeight
      return `<circle cx="${x}" cy="${y}" r="2.5" fill="#10b981"/><text x="${x}" y="${y - 7}" text-anchor="middle" font-size="8" fill="#047857">${item.completed}</text>`
    }).join('')
    const taskRows = projectTasks.map(t => {
      const isOverdue = t.status !== 'Done' && t.due_date < today
      const owner = users.find(u => u.id === t.owner_id)?.name || 'Unassigned'
      const history = t.status_history || []
      const lastStatusChange = history.length ? history[history.length - 1].at : t.created_at
      const formattedStatusChange = new Date(lastStatusChange).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })
      return `<tr><td>${escapeHtml(t.task_key)}</td><td>${escapeHtml(t.title)}</td><td>${escapeHtml(owner)}</td><td>${escapeHtml(formattedStatusChange)}</td><td>${escapeHtml(t.status)}</td><td>${escapeHtml(t.due_date)}</td><td class="${isOverdue ? 'overdue' : 'ontime'}">${isOverdue ? 'Overdue' : t.status === 'Done' ? 'Selesai' : 'On Time'}</td></tr>`
    }).join('')
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>PDF Dashboard - ${escapeHtml(project.name)}</title><style>
      body{font-family:Arial,sans-serif;color:#1f2937;margin:36px;font-size:12px}h1{margin:0 0 5px;font-size:25px}.muted{color:#64748b}.project-key{color:#6c5ce7;font-weight:bold}.description{margin:14px 0 24px;line-height:1.5}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px}.kpi{border:1px solid #e5e7eb;border-radius:8px;padding:14px}.kpi b{display:block;font-size:22px;margin-top:5px}.chart-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:24px}.chart{border:1px solid #e5e7eb;border-radius:8px;padding:16px;break-inside:avoid}.chart h3{font-size:14px;margin:0}.chart p{color:#64748b;margin:4px 0 14px;font-size:10px}.donut-wrap{display:flex;align-items:center;gap:18px}.donut-svg,.chart-svg{width:100%;height:auto}.legend{flex:1}.legend div{display:flex;align-items:center;gap:6px;margin:7px 0}.legend i{width:8px;height:8px;border-radius:50%}.legend b{margin-left:auto}.trend-svg{width:100%;height:155px}.trend-svg polyline{fill:none;stroke-width:3}.chart-legend{display:flex;gap:14px;color:#64748b;font-size:10px}.chart-legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}.empty-chart{color:#94a3b8;text-align:center;padding:25px}table{width:100%;border-collapse:collapse}th{background:#f3f4f6;text-align:left;padding:9px;border-bottom:2px solid #d1d5db}td{padding:9px;border-bottom:1px solid #e5e7eb}.overdue{color:#dc2626;font-weight:bold}.ontime{color:#047857;font-weight:bold}.footer{margin-top:24px;color:#64748b;font-size:10px}@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:12px}.kpis,.chart-grid{break-inside:avoid}table{break-inside:auto}tr{break-inside:avoid}}
      </style></head><body><div class="project-key">${escapeHtml(project.key_prefix)}</div><h1>${escapeHtml(project.name)}</h1><div class="muted">PDF Dashboard Proyek · Dicetak ${new Date().toLocaleString('id-ID')}</div><div class="description">${escapeHtml(project.description || 'Tidak ada description.')}</div>
      <div class="kpis"><div class="kpi">Total Tasks<b>${projectTasks.length}</b></div><div class="kpi">Completion Rate<b>${completion}%</b></div><div class="kpi">Overdue Tasks<b>${overdue}</b></div><div class="kpi">Critical Aktif<b>${critical}</b></div></div>
      <div class="chart-grid">
        <section class="chart"><h3>Distribusi Status</h3><p>Task berdasarkan tahapan</p><div class="donut-wrap">${donutSvg}<div class="legend">${statusLegend}</div></div></section>
        <section class="chart"><h3>Beban Kerja Pemilik</h3><p>Status per anggota tim</p>${workloadSvg}</section>
        <section class="chart"><h3>Prioritas</h3><p>Sebaran tingkat urgensi</p>${prioritySvg}</section>
        <section class="chart"><h3>Tren Penyelesaian</h3><p>14 hari terakhir · jumlah task</p><svg class="trend-svg" viewBox="0 0 510 135">${yTicks}<line x1="${chartLeft}" y1="${chartBottom}" x2="${chartRight}" y2="${chartBottom}" stroke="#94a3b8"/><polyline points="${createdPoints}" stroke="#6c5ce7"/><polyline points="${completedPoints}" stroke="#10b981"/>${createdValues}${completedValues}${xLabels}<text x="${chartLeft - 30}" y="${chartTop - 4}" font-size="9" fill="#64748b">Jumlah</text></svg><div class="chart-legend"><span><i style="background:#6c5ce7"></i>Task dibuat</span><span><i style="background:#10b981"></i>Task selesai</span></div></section>
      </div>
      <h2>Daftar Task</h2><table><thead><tr><th>Task</th><th>Judul</th><th>Owner</th><th>Perubahan Status Terakhir</th><th>Status</th><th>Due Date</th><th>Kondisi</th></tr></thead><tbody>${taskRows || '<tr><td colspan="7">Tidak ada task.</td></tr>'}</tbody></table><div class="footer">Dihasilkan oleh Planora</div><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`
    const popup = window.open('', '_blank', 'width=1100,height=800')
    if (!popup) return
    popup.document.open()
    popup.document.write(html)
    popup.document.close()
  }
  const exportRows = (type: 'xlsx' | 'csv') => {
    const rows = filtered.map(t => ({ Task:t.task_key, Judul:t.title, Project:projects.find(p => p.id === t.project_id)?.name, Owner:users.find(u => u.id === t.owner_id)?.name || 'Unassigned', Priority:t.priority, Status:t.status, Due:t.due_date }))
    const ws = XLSX.utils.json_to_sheet(rows)
    if (type === 'xlsx') { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Report'); XLSX.writeFile(wb, 'planora-report.xlsx') }
    else { const csv = Papa.unparse(rows); const blob = new Blob([csv], { type:'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download='planora-report.csv'; a.click(); URL.revokeObjectURL(a.href) }
  }
  return <>
    <PageHead title="Reports" subtitle="Analisis progres, risiko, dan audit impor." action={<div className="export-actions"><button className="secondary" onClick={() => exportRows('xlsx')}><Download size={16} />Excel</button><button className="secondary" onClick={() => exportRows('csv')}><Download size={16} />CSV</button><button className="secondary" onClick={() => window.print()}><Printer size={16} />Print/PDF</button></div>} />
    <div className="report-filter">
      <select value={selectedProject} onChange={e => setProject(e.target.value)}><option value="all">Semua proyek</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <select value={owner} onChange={e => setOwner(e.target.value)}><option value="all">Semua Owner</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
      <select value={priority} onChange={e => setPriority(e.target.value)}><option value="all">Semua Priority</option>{priorityList.map(p => <option key={p}>{p}</option>)}</select>
      <select value={status} onChange={e => setStatus(e.target.value)}><option value="all">Semua Status</option>{statusList.map(s => <option key={s}>{s}</option>)}</select>
      <select value={batch} onChange={e => setBatch(e.target.value)}><option value="all">Semua Import Batch</option>{batches.map(b => <option key={b.id} value={b.id}>{b.filename}</option>)}</select>
      <label className="date-filter">Dari<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} /></label>
      <label className="date-filter">Sampai<input type="date" value={toDate} onChange={e => setToDate(e.target.value)} /></label>
      <button className="secondary reset-filter" onClick={resetFilters}><RotateCcw size={14} />Reset</button>
      <select className="saved-view-select" value="" onChange={e => e.target.value && loadReportView(e.target.value)}><option value="">Saved Views</option>{savedViews.filter(v => v.page === 'reports').map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
      <button className="secondary" onClick={saveReportView}><Settings size={14} />Simpan View</button>
      <span className="filter-count">{filtered.length} task ditemukan</span>
    </div>
    <div className="tabs"><button className={tab==='progress'?'active':''} onClick={()=>setTab('progress')}>Project Progress Summary</button><button className={tab==='risk'?'active':''} onClick={()=>setTab('risk')}>Overdue & At-Risk</button><button className={tab==='audit'?'active':''} onClick={()=>setTab('audit')}>Import Batch Audit</button></div>
    {tab==='progress' && <div className="table-card"><table><thead><tr><th>Proyek</th><th>Total</th><th>Done</th><th>In Progress</th><th>Overdue</th><th>% Selesai</th><th>PDF</th></tr></thead><tbody>{projects.filter(p=>selectedProject==='all'||p.id===selectedProject).map(p=>{const ts=filtered.filter(t=>t.project_id===p.id), done=ts.filter(t=>t.status==='Done').length, overdue=ts.filter(t=>t.status!== 'Done'&&t.due_date<new Date().toISOString().slice(0,10)).length; return <tr key={p.id}><td><b>{p.name}</b><span>{p.key_prefix}</span></td><td>{ts.length}</td><td>{done}</td><td>{ts.filter(t=>t.status==='In Progress').length}</td><td className="danger-text">{overdue}</td><td><div className="progress"><span style={{width:`${ts.length?done/ts.length*100:0}%`}} /></div>{ts.length?Math.round(done/ts.length*100):0}%</td><td><button className="secondary pdf-button" onClick={()=>printProject(p)}><Printer size={14}/>Export PDF</button></td></tr>})}</tbody></table></div>}
    {tab==='risk' && <div className="table-card"><table><thead><tr><th>Task</th><th>Project</th><th>Owner</th><th>Due date</th><th>Prioritas</th></tr></thead><tbody>{filtered.filter(t=>{
      if (!liveProjectIds.has(t.project_id) || t.status === 'Done' || !t.due_date) return false
      const due = new Date(`${t.due_date}T00:00:00`)
      const limit = new Date(todayAtLoad)
      limit.setDate(limit.getDate() + 3)
      return due <= limit
    }).map(t=> <tr key={t.id}><td><b>{t.task_key}</b><span>{t.title}</span></td><td>{projects.find(p=>p.id===t.project_id)?.name}</td><td>{users.find(u=>u.id===t.owner_id)?.name||'Unassigned'}</td><td className="danger-text">{t.due_date}</td><td><Badge text={t.priority} kind="priority"/></td></tr>)}</tbody></table></div>}
    {tab==='audit' && <div className="table-card"><table><thead><tr><th>File</th><th>Pengunggah</th><th>Task</th><th>Sukses</th><th>Gagal</th><th>Progres</th></tr></thead><tbody>{visibleBatches.map(b=>{const liveIds=b.task_ids.filter(id=>filtered.some(t=>t.id===id)); const done=filtered.filter(t=>liveIds.includes(t.id)&&t.status==='Done').length; return <tr key={b.id}><td><FileSpreadsheet size={16}/>{b.filename}</td><td>{b.uploader}</td><td>{liveIds.length}</td><td>{liveIds.length}</td><td>{b.failed}</td><td>{liveIds.length?Math.round(done/liveIds.length*100):0}% selesai</td></tr>})}</tbody></table></div>}
  </>
}

function UsersPage({ users, setUsers, currentUser, notify }: {
  users: User[]
  setUsers: React.Dispatch<React.SetStateAction<User[]>>
  currentUser: User
  notify: (s: string, k?: 'success'|'error')=>void
}) {
  const [showCreate, setShowCreate] = useState(false)
  const [resetUser, setResetUser] = useState<User | null>(null)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  useEffect(() => {
    void apiRequest<{ users: User[] }>('/api/users')
      .then(data => setUsers(data.users))
      .catch(error => notify((error as Error).message || 'Gagal memuat pengguna.', 'error'))
  }, [setUsers, notify])
  const visibleUsers = users.filter(user =>
    `${user.name} ${user.email}`.toLowerCase().includes(query.toLowerCase()) &&
    (roleFilter === 'all' || user.role === roleFilter) &&
    (statusFilter === 'all' || (statusFilter === 'active' ? user.is_active : !user.is_active))
  )
  const toggle = async (u: User) => {
    if (u.id === currentUser.id) {
      notify('Admin tidak dapat menonaktifkan akun sendiri.', 'error')
      return
    }
    const action = u.is_active ? 'menonaktifkan' : 'mengaktifkan'
    if (!window.confirm(`Yakin ingin ${action} akun ${u.name}?`)) return
    try {
      const data = await apiRequest<{ user: User }>(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      })
      setUsers(v => v.map(x => x.id === u.id ? data.user : x))
      notify(`Akun ${u.name} ${u.is_active ? 'dinonaktifkan' : 'diaktifkan'}`)
    } catch (error) {
      notify((error as Error).message, 'error')
    }
  }
  const changeRole = async (u: User, role: Role) => {
    if (u.id === currentUser.id && role !== 'admin') {
      notify('Admin tidak dapat menurunkan akun sendiri.', 'error')
      return
    }
    try {
      const data = await apiRequest<{ user: User }>(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      })
      setUsers(v => v.map(x => x.id === u.id ? data.user : x))
      notify('Role diperbarui')
    } catch (error) {
      notify((error as Error).message, 'error')
    }
  }
  const create = async (name:string,email:string,role:Role,password:string) => {
    try {
      const data = await apiRequest<{ user: User }>('/api/users', {
        method: 'POST',
        body: JSON.stringify({ name, email, role, password }),
      })
      setUsers(v => [...v, data.user])
      setShowCreate(false)
      notify('Akun baru dibuat')
    } catch (error) {
      notify((error as Error).message, 'error')
    }
  }
  const resetPassword = async (u: User, password: string) => {
    try {
      const data = await apiRequest<{ user: User }>(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ password }),
      })
      setUsers(v => v.map(x => x.id === u.id ? data.user : x))
      setResetUser(null)
      notify(`Password ${u.name} berhasil direset`)
    } catch (error) {
      notify((error as Error).message, 'error')
    }
  }
  return <>
    <PageHead title="Manajemen Pengguna" subtitle="Kelola akun, role, dan akses workspace." action={<button className="primary" onClick={()=>setShowCreate(true)}><Plus size={17}/>Tambah Pengguna</button>} />
    <div className="user-filters"><div className="toolbar-search"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari nama atau email..." /></div><select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}><option value="all">Semua Role</option><option>admin</option><option>manager</option><option>member</option></select><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">Semua Status</option><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select><span>{visibleUsers.length} pengguna</span></div>
    <div className="table-card"><table><thead><tr><th>Pengguna</th><th>Email</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{visibleUsers.map(u=><tr key={u.id}><td><div className="user-cell"><div className="avatar">{u.name.slice(0,1)}</div><b>{u.name}</b></div></td><td>{u.email}</td><td><select value={u.role} disabled={u.id === currentUser.id} onChange={e=>void changeRole(u,e.target.value as Role)}><option>admin</option><option>manager</option><option>member</option></select></td><td><span className={u.is_active?'status-active':'status-inactive'}>{u.is_active?'Aktif':'Nonaktif'}</span></td><td><div className="row-actions"><button className="secondary" onClick={()=>setResetUser(u)}>Reset Password</button><button className="secondary" disabled={u.id === currentUser.id} onClick={()=>void toggle(u)}>{u.is_active?'Nonaktifkan':'Aktifkan'}</button></div></td></tr>)}</tbody></table></div>
    {showCreate && <UserModal onClose={()=>setShowCreate(false)} onCreate={create}/>}
    {resetUser && <ResetPasswordModal user={resetUser} onClose={()=>setResetUser(null)} onReset={resetPassword}/>}
  </>
}
function UserModal({onClose,onCreate}:{onClose:()=>void;onCreate:(n:string,e:string,r:Role,p:string)=>void}) {
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[role,setRole]=useState<Role>('member'),[password,setPassword]=useState(''),[confirm,setConfirm]=useState('')
  const validPassword = password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /\d/.test(password)
  return <div className="modal-backdrop"><form className="modal" onSubmit={e=>{e.preventDefault();if(!validPassword||password!==confirm)return;void onCreate(name,email.trim().toLowerCase(),role,password)}}><div className="modal-head"><h3>Tambah Pengguna</h3><button type="button" onClick={onClose}><X size={18}/></button></div><label>Nama<input value={name} onChange={e=>setName(e.target.value)} required/></label><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Role<select value={role} onChange={e=>setRole(e.target.value as Role)}><option>admin</option><option>manager</option><option>member</option></select></label><label>Password sementara<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/><small className={validPassword?'password-valid':'password-help'}>Minimal 8 karakter, huruf besar, kecil, dan angka.</small></label><label>Konfirmasi password<input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/><small className={confirm && confirm===password?'password-valid':'password-help'}>{confirm && confirm!==password?'Password tidak sama.':'Ulangi password sementara.'}</small></label><div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary" disabled={!validPassword||password!==confirm}>Buat Akun</button></div></form></div>
}

function ResetPasswordModal({user,onClose,onReset}:{user:User;onClose:()=>void;onReset:(u:User,p:string)=>void}) {
  const [password,setPassword]=useState('')
  const [confirm,setConfirm]=useState('')
  const validPassword=password.length>=8&&/[A-Z]/.test(password)&&/[a-z]/.test(password)&&/\d/.test(password)
  return <div className="modal-backdrop"><form className="modal" onSubmit={e=>{e.preventDefault();if(validPassword&&password===confirm)onReset(user,password)}}><div className="modal-head"><h3>Reset Password</h3><button type="button" onClick={onClose}><X size={18}/></button></div><p className="modal-description">Password baru untuk <b>{user.name}</b>. Akun akan wajib mengganti password saat login berikutnya.</p><label>Password baru<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/><small className={validPassword?'password-valid':'password-help'}>Minimal 8 karakter, huruf besar, kecil, dan angka.</small></label><label>Konfirmasi password<input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/></label><div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary" disabled={!validPassword||password!==confirm}>Reset Password</button></div></form></div>
}

function PasswordModal({user,setUsers,setCurrentUser,onClose,notify}:{user:User;setUsers:React.Dispatch<React.SetStateAction<User[]>>;setCurrentUser:React.Dispatch<React.SetStateAction<User|null>>;onClose:()=>void;notify:(s:string,k?:'success'|'error')=>void}) {
  const [password,setPassword]=useState('')
  const [confirm,setConfirm]=useState('')
  const validPassword=password.length>=8&&/[A-Z]/.test(password)&&/[a-z]/.test(password)&&/\d/.test(password)
  const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!validPassword||password!==confirm)return;try{const data=await apiRequest<{user:User}>('/api/auth/change-password',{method:'POST',body:JSON.stringify({password})});setUsers(v=>v.map(u=>u.id===user.id?data.user:u));setCurrentUser(data.user);onClose();notify('Password berhasil diperbarui')}catch(error){notify((error as Error).message,'error')}}
  return <div className="modal-backdrop"><form className="modal" onSubmit={submit}><div className="modal-head"><h3>Ganti Password Wajib</h3></div><p>Untuk keamanan, buat password baru sebelum melanjutkan.</p><label>Password baru<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/><small className={validPassword?'password-valid':'password-help'}>Minimal 8 karakter, huruf besar, kecil, dan angka.</small></label><label>Konfirmasi password<input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/></label><button className="primary wide" disabled={!validPassword||password!==confirm}>Perbarui Password</button></form></div>
}

export default App
