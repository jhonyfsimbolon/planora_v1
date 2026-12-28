import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.js'

type Role = 'admin' | 'manager' | 'member'
interface AuthUser {
  id: string
  name: string
  email: string
  role: Role
  password_hash: string
  is_active: boolean
  must_change_password: boolean
}
interface AuthRequest extends Request {
  user?: AuthUser
}

const app = express()
app.disable('x-powered-by')
app.use(helmet())
app.use(cors({
  origin: (origin, callback) => {
    const allowed = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(value => value.trim())
    callback(null, !origin || allowed.includes(origin))
  },
  credentials: true,
}))
app.use(express.json())

const jwtSecret = process.env.JWT_SECRET
if (!jwtSecret && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET wajib diset pada production.')
}
const resolvedJwtSecret = jwtSecret || 'planora-dev-secret-change-in-production'
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Terjadi terlalu banyak percobaan login. Coba lagi nanti.' },
})
const jsonStore = resolve('server/data/users.json')
const workspaceStore = resolve('server/data/workspace.json')
const seedUsers: AuthUser[] = [
  { id: 'u1', name: 'Nadia Admin', email: 'admin@planora.local', role: 'admin', password_hash: bcrypt.hashSync('Admin123!', 10), is_active: true, must_change_password: false },
  { id: 'u2', name: 'Rafi Manager', email: 'manager@planora.local', role: 'manager', password_hash: bcrypt.hashSync('Manager123!', 10), is_active: true, must_change_password: false },
  { id: 'u3', name: 'Dina Member', email: 'member@planora.local', role: 'member', password_hash: bcrypt.hashSync('Member123!', 10), is_active: true, must_change_password: false },
]

const prisma = process.env.DATABASE_URL
  ? new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })
  : null

const mapPrismaUser = (user: {
  id: string
  name: string
  email: string
  role: Role
  passwordHash: string
  isActive: boolean
  mustChangePassword: boolean
}): AuthUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  password_hash: user.passwordHash,
  is_active: user.isActive,
  must_change_password: user.mustChangePassword,
})

const repository = {
  async init() {
    if (prisma) {
      for (const seed of seedUsers) {
        await prisma.user.upsert({
          where: { email: seed.email },
          update: {},
          create: {
            id: seed.id,
            name: seed.name,
            email: seed.email,
            role: seed.role,
            passwordHash: seed.password_hash,
            isActive: seed.is_active,
            mustChangePassword: seed.must_change_password,
          },
        })
      }

      interface WorkspaceProject {
        id: string
        name: string
        key_prefix: string
        description: string
        color: string
        created_at: string
      }
      interface WorkspaceTask {
        id: string
        task_key: string
        title: string
        description: string
        project_id: string
        owner_id?: string
        priority: 'Low' | 'Medium' | 'High' | 'Critical'
        status: 'To Do' | 'In Progress' | 'In Review' | 'Done'
        due_date: string
        created_at: string
        started_at?: string
        completed_at?: string
        import_batch_id?: string
      }
      interface WorkspaceData {
        projects: WorkspaceProject[]
        tasks: WorkspaceTask[]
      }

      const _workspaceRepository = {
        async init() {
          if (prisma) return
          if (prisma) return
          try {
            await readFile(workspaceStore, 'utf8')
          } catch {
            await mkdir(dirname(workspaceStore), { recursive: true })
            await writeFile(workspaceStore, JSON.stringify({ projects: [], tasks: [] }, null, 2))
          }
        },
        async read(): Promise<WorkspaceData> {
          return JSON.parse(await readFile(workspaceStore, 'utf8')) as WorkspaceData
        },
        async write(data: WorkspaceData) {
          await writeFile(workspaceStore, JSON.stringify(data, null, 2))
        },
        async projects(): Promise<WorkspaceProject[]> {
          if (prisma) {
            return (await prisma.project.findMany({ orderBy: { createdAt: 'asc' } })).map(project => ({
              id: project.id,
              name: project.name,
              key_prefix: project.keyPrefix,
              description: project.description,
              color: project.color,
              created_at: project.createdAt.toISOString(),
            }))
          }
          return (await this.read()).projects
        },
        async createProject(project: WorkspaceProject): Promise<WorkspaceProject> {
          if (prisma) {
            const created = await prisma.project.create({
              data: {
                id: project.id,
                name: project.name,
                keyPrefix: project.key_prefix,
                description: project.description,
                color: project.color,
              },
            })
            return { ...project, id: created.id, created_at: created.createdAt.toISOString() }
          }
          const data = await this.read()
          data.projects.push(project)
          await this.write(data)
          return project
        },
        async updateProject(id: string, patch: Partial<WorkspaceProject>): Promise<WorkspaceProject | undefined> {
          if (prisma) {
            const updated = await prisma.project.update({
              where: { id },
              data: {
                ...(patch.name !== undefined ? { name: patch.name } : {}),
                ...(patch.key_prefix !== undefined ? { keyPrefix: patch.key_prefix } : {}),
                ...(patch.description !== undefined ? { description: patch.description } : {}),
                ...(patch.color !== undefined ? { color: patch.color } : {}),
              },
            })
            return {
              id: updated.id,
              name: updated.name,
              key_prefix: updated.keyPrefix,
              description: updated.description,
              color: updated.color,
              created_at: updated.createdAt.toISOString(),
            }
          }
          const data = await this.read()
          const index = data.projects.findIndex(project => project.id === id)
          if (index < 0) return undefined
          data.projects[index] = { ...data.projects[index], ...patch }
          await this.write(data)
          return data.projects[index]
        },
        async deleteProject(id: string) {
          if (prisma) {
            await prisma.project.delete({ where: { id } })
            return
          }
          const data = await this.read()
          data.projects = data.projects.filter(project => project.id !== id)
          data.tasks = data.tasks.filter(task => task.project_id !== id)
          await this.write(data)
        },
        async tasks(): Promise<WorkspaceTask[]> {
          if (prisma) {
            return (await prisma.task.findMany({ orderBy: { createdAt: 'asc' } })).map(task => ({
              id: task.id,
              task_key: task.taskKey,
              title: task.title,
              description: task.description,
              project_id: task.projectId,
              owner_id: task.ownerId || undefined,
              priority: task.priority.charAt(0).toUpperCase() + task.priority.slice(1) as WorkspaceTask['priority'],
              status: ({ to_do: 'To Do', in_progress: 'In Progress', in_review: 'In Review', done: 'Done' } as const)[task.status],
              due_date: task.dueDate?.toISOString().slice(0, 10) || '',
              created_at: task.createdAt.toISOString(),
              started_at: task.startedAt?.toISOString(),
              completed_at: task.completedAt?.toISOString(),
              import_batch_id: task.importBatchId || undefined,
            }))
          }
          return (await this.read()).tasks
        },
        async createTask(task: WorkspaceTask): Promise<WorkspaceTask> {
          if (prisma) {
            const created = await prisma.task.create({
              data: {
                id: task.id,
                taskKey: task.task_key,
                title: task.title,
                description: task.description,
                projectId: task.project_id,
                ownerId: task.owner_id,
                priority: task.priority.toLowerCase() as 'low' | 'medium' | 'high' | 'critical',
                status: ({ 'To Do': 'to_do', 'In Progress': 'in_progress', 'In Review': 'in_review', Done: 'done' } as const)[task.status],
                dueDate: task.due_date ? new Date(task.due_date) : null,
                startedAt: task.started_at ? new Date(task.started_at) : null,
                completedAt: task.completed_at ? new Date(task.completed_at) : null,
              },
            })
            return { ...task, id: created.id }
          }
          const data = await this.read()
          data.tasks.push(task)
          await this.write(data)
          return task
        },
        async updateTask(id: string, patch: Partial<WorkspaceTask>): Promise<WorkspaceTask | undefined> {
          if (prisma) {
            const updated = await prisma.task.update({
              where: { id },
              data: {
                ...(patch.title !== undefined ? { title: patch.title } : {}),
                ...(patch.description !== undefined ? { description: patch.description } : {}),
                ...(patch.project_id !== undefined ? { projectId: patch.project_id } : {}),
                ...(patch.owner_id !== undefined ? { ownerId: patch.owner_id || null } : {}),
                ...(patch.priority !== undefined ? { priority: patch.priority.toLowerCase() as 'low' | 'medium' | 'high' | 'critical' } : {}),
                ...(patch.status !== undefined ? { status: ({ 'To Do': 'to_do', 'In Progress': 'in_progress', 'In Review': 'in_review', Done: 'done' } as const)[patch.status] } : {}),
                ...(patch.due_date !== undefined ? { dueDate: patch.due_date ? new Date(patch.due_date) : null } : {}),
              },
            })
            return (await this.tasks()).find(task => task.id === updated.id)
          }
          const data = await this.read()
          const index = data.tasks.findIndex(task => task.id === id)
          if (index < 0) return undefined
          data.tasks[index] = { ...data.tasks[index], ...patch }
          await this.write(data)
          return data.tasks[index]
        },
        async deleteTask(id: string) {
          if (prisma) {
            await prisma.task.delete({ where: { id } })
            return
          }
          const data = await this.read()
          data.tasks = data.tasks.filter(task => task.id !== id)
          await this.write(data)
        },
      }
      return
    }
    try {
      await readFile(jsonStore, 'utf8')
    } catch {
      await mkdir(dirname(jsonStore), { recursive: true })
      await writeFile(jsonStore, JSON.stringify(seedUsers, null, 2))
    }
  },
  async findMany(): Promise<AuthUser[]> {
    if (prisma) return (await prisma.user.findMany({ orderBy: { createdAt: 'asc' } })).map(mapPrismaUser)
    return JSON.parse(await readFile(jsonStore, 'utf8')) as AuthUser[]
  },
  async findById(id: string): Promise<AuthUser | undefined> {
    if (prisma) {
      const user = await prisma.user.findUnique({ where: { id } })
      return user ? mapPrismaUser(user) : undefined
    }
    return (await this.findMany()).find(user => user.id === id)
  },
  async findByEmail(email: string): Promise<AuthUser | undefined> {
    if (prisma) {
      const user = await prisma.user.findUnique({ where: { email } })
      return user ? mapPrismaUser(user) : undefined
    }
    return (await this.findMany()).find(user => user.email.toLowerCase() === email.toLowerCase())
  },
  async create(user: AuthUser): Promise<AuthUser> {
    if (prisma) {
      const created = await prisma.user.create({
        data: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          passwordHash: user.password_hash,
          isActive: user.is_active,
          mustChangePassword: user.must_change_password,
        },
      })
      return mapPrismaUser(created)
    }
    const users = await this.findMany()
    users.push(user)
    await writeFile(jsonStore, JSON.stringify(users, null, 2))
    return user
  },
  async update(id: string, patch: Partial<AuthUser>): Promise<AuthUser | undefined> {
    if (prisma) {
      const updated = await prisma.user.update({
        where: { id },
        data: {
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.role !== undefined ? { role: patch.role } : {}),
          ...(patch.is_active !== undefined ? { isActive: patch.is_active } : {}),
          ...(patch.password_hash !== undefined ? { passwordHash: patch.password_hash } : {}),
          ...(patch.must_change_password !== undefined ? { mustChangePassword: patch.must_change_password } : {}),
        },
      })
      return mapPrismaUser(updated)
    }
    const users = await this.findMany()
    const index = users.findIndex(user => user.id === id)
    if (index < 0) return undefined
    users[index] = { ...users[index], ...patch }
    await writeFile(jsonStore, JSON.stringify(users, null, 2))
    return users[index]
  },
}

interface WorkspaceProject {
  id: string
  name: string
  key_prefix: string
  description: string
  color: string
  created_at: string
}
interface WorkspaceTask {
  id: string
  task_key: string
  title: string
  description: string
  project_id: string
  owner_id?: string
  priority: 'Low' | 'Medium' | 'High' | 'Critical'
  status: 'To Do' | 'In Progress' | 'In Review' | 'Done'
  due_date: string
  created_at: string
  started_at?: string
  completed_at?: string
  import_batch_id?: string
}
interface WorkspaceData {
  projects: WorkspaceProject[]
  tasks: WorkspaceTask[]
}

const workspaceRepository = {
  async init() {
    try {
      await readFile(workspaceStore, 'utf8')
    } catch {
      await mkdir(dirname(workspaceStore), { recursive: true })
      await writeFile(workspaceStore, JSON.stringify({ projects: [], tasks: [] }, null, 2))
    }
  },
  async read(): Promise<WorkspaceData> {
    return JSON.parse(await readFile(workspaceStore, 'utf8')) as WorkspaceData
  },
  async write(data: WorkspaceData) {
    await writeFile(workspaceStore, JSON.stringify(data, null, 2))
  },
  async projects(): Promise<WorkspaceProject[]> {
    if (prisma) {
      return (await prisma.project.findMany({ orderBy: { createdAt: 'asc' } })).map(project => ({
        id: project.id,
        name: project.name,
        key_prefix: project.keyPrefix,
        description: project.description,
        color: project.color,
        created_at: project.createdAt.toISOString(),
      }))
    }
    return (await this.read()).projects
  },
  async createProject(project: WorkspaceProject): Promise<WorkspaceProject> {
    if (prisma) {
      const created = await prisma.project.create({
        data: {
          id: project.id,
          name: project.name,
          keyPrefix: project.key_prefix,
          description: project.description,
          color: project.color,
        },
      })
      return { ...project, id: created.id, created_at: created.createdAt.toISOString() }
    }
    const data = await this.read()
    data.projects.push(project)
    await this.write(data)
    return project
  },
  async updateProject(id: string, patch: Partial<WorkspaceProject>): Promise<WorkspaceProject | undefined> {
    if (prisma) {
      const updated = await prisma.project.update({
        where: { id },
        data: {
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.key_prefix !== undefined ? { keyPrefix: patch.key_prefix } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.color !== undefined ? { color: patch.color } : {}),
        },
      })
      return {
        id: updated.id,
        name: updated.name,
        key_prefix: updated.keyPrefix,
        description: updated.description,
        color: updated.color,
        created_at: updated.createdAt.toISOString(),
      }
    }
    const data = await this.read()
    const index = data.projects.findIndex(project => project.id === id)
    if (index < 0) return undefined
    data.projects[index] = { ...data.projects[index], ...patch }
    await this.write(data)
    return data.projects[index]
  },
  async deleteProject(id: string) {
    if (prisma) {
      await prisma.project.delete({ where: { id } })
      return
    }
    const data = await this.read()
    data.projects = data.projects.filter(project => project.id !== id)
    data.tasks = data.tasks.filter(task => task.project_id !== id)
    await this.write(data)
  },
  async tasks(): Promise<WorkspaceTask[]> {
    if (prisma) {
      return (await prisma.task.findMany({ orderBy: { createdAt: 'asc' } })).map(task => ({
        id: task.id,
        task_key: task.taskKey,
        title: task.title,
        description: task.description,
        project_id: task.projectId,
        owner_id: task.ownerId || undefined,
        priority: (task.priority.charAt(0).toUpperCase() + task.priority.slice(1)) as WorkspaceTask['priority'],
        status: ({ to_do: 'To Do', in_progress: 'In Progress', in_review: 'In Review', done: 'Done' } as const)[task.status],
        due_date: task.dueDate?.toISOString().slice(0, 10) || '',
        created_at: task.createdAt.toISOString(),
        started_at: task.startedAt?.toISOString(),
        completed_at: task.completedAt?.toISOString(),
        import_batch_id: task.importBatchId || undefined,
      }))
    }
    return (await this.read()).tasks
  },
  async createTask(task: WorkspaceTask): Promise<WorkspaceTask> {
    if (prisma) {
      const created = await prisma.task.create({
        data: {
          id: task.id,
          taskKey: task.task_key,
          title: task.title,
          description: task.description,
          projectId: task.project_id,
          ownerId: task.owner_id,
          priority: task.priority.toLowerCase() as 'low' | 'medium' | 'high' | 'critical',
          status: ({ 'To Do': 'to_do', 'In Progress': 'in_progress', 'In Review': 'in_review', Done: 'done' } as const)[task.status],
          dueDate: task.due_date ? new Date(task.due_date) : null,
          startedAt: task.started_at ? new Date(task.started_at) : null,
          completedAt: task.completed_at ? new Date(task.completed_at) : null,
        },
      })
      return { ...task, id: created.id }
    }
    const data = await this.read()
    data.tasks.push(task)
    await this.write(data)
    return task
  },
  async updateTask(id: string, patch: Partial<WorkspaceTask>): Promise<WorkspaceTask | undefined> {
    if (prisma) {
      const updated = await prisma.task.update({
        where: { id },
        data: {
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.project_id !== undefined ? { projectId: patch.project_id } : {}),
          ...(patch.owner_id !== undefined ? { ownerId: patch.owner_id || null } : {}),
          ...(patch.priority !== undefined ? { priority: patch.priority.toLowerCase() as 'low' | 'medium' | 'high' | 'critical' } : {}),
          ...(patch.status !== undefined ? { status: ({ 'To Do': 'to_do', 'In Progress': 'in_progress', 'In Review': 'in_review', Done: 'done' } as const)[patch.status] } : {}),
          ...(patch.due_date !== undefined ? { dueDate: patch.due_date ? new Date(patch.due_date) : null } : {}),
        },
      })
      return (await this.tasks()).find(task => task.id === updated.id)
    }
    const data = await this.read()
    const index = data.tasks.findIndex(task => task.id === id)
    if (index < 0) return undefined
    data.tasks[index] = { ...data.tasks[index], ...patch }
    await this.write(data)
    return data.tasks[index]
  },
  async deleteTask(id: string) {
    if (prisma) {
      await prisma.task.delete({ where: { id } })
      return
    }
    const data = await this.read()
    data.tasks = data.tasks.filter(task => task.id !== id)
    await this.write(data)
  },
}

const publicUser = (user: AuthUser) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  password: '',
  is_active: user.is_active,
  must_change_password: user.must_change_password,
})

const strongPassword = (password: string) =>
  password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /\d/.test(password)

const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Token diperlukan.' })
  try {
    const payload = jwt.verify(token, resolvedJwtSecret) as { sub: string }
    const user = await repository.findById(payload.sub)
    if (!user || !user.is_active) return res.status(401).json({ error: 'Sesi tidak valid.' })
    req.user = user
    next()
  } catch {
    res.status(401).json({ error: 'Token tidak valid.' })
  }
}

const requireRole = (...roles: Role[]) => (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'Akses ditolak.' })
  next()
}

app.get('/api/health', (_req, res) => res.json({ ok: true, storage: prisma ? 'postgresql' : 'json' }))

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string }
  const user = email ? await repository.findByEmail(email.trim()) : undefined
  if (!user || !user.is_active || !password || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Email atau password salah, atau akun dinonaktifkan.' })
  }
  const token = jwt.sign({ role: user.role }, resolvedJwtSecret, { subject: user.id, expiresIn: '8h' })
  res.json({ token, user: publicUser(user) })
})

app.get('/api/auth/me', authenticate, (req: AuthRequest, res) => res.json({ user: publicUser(req.user!) }))

app.post('/api/auth/change-password', authenticate, async (req: AuthRequest, res) => {
  const password = String(req.body.password || '')
  if (!strongPassword(password)) return res.status(400).json({ error: 'Password minimal 8 karakter dengan huruf besar, kecil, dan angka.' })
  const updated = await repository.update(req.user!.id, {
    password_hash: await bcrypt.hash(password, 10),
    must_change_password: false,
  })
  res.json({ user: publicUser(updated!) })
})

app.get('/api/users', authenticate, requireRole('admin'), async (_req, res) => {
  res.json({ users: (await repository.findMany()).map(publicUser) })
})

app.post('/api/users', authenticate, requireRole('admin'), async (req: AuthRequest, res) => {
  const name = String(req.body.name || '').trim()
  const email = String(req.body.email || '').trim().toLowerCase()
  const role = req.body.role as Role
  const password = String(req.body.password || '')
  if (!name || !email || !role || !password || !['admin', 'manager', 'member'].includes(role)) {
    return res.status(400).json({ error: 'Data pengguna tidak lengkap.' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Format email tidak valid.' })
  if (!strongPassword(password)) return res.status(400).json({ error: 'Password minimal 8 karakter dengan huruf besar, kecil, dan angka.' })
  if (await repository.findByEmail(email)) return res.status(409).json({ error: 'Email sudah digunakan.' })
  const user = await repository.create({
    id: `u${Date.now()}`,
    name,
    email,
    role,
    password_hash: await bcrypt.hash(password, 10),
    is_active: true,
    must_change_password: true,
  })
  res.status(201).json({ user: publicUser(user) })
})

app.patch('/api/users/:id', authenticate, requireRole('admin'), async (req: AuthRequest, res) => {
  const userId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const user = await repository.findById(userId)
  if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
  const role = req.body.role as Role | undefined
  const is_active = req.body.is_active as boolean | undefined
  const password = req.body.password ? String(req.body.password) : undefined
  if (role && !['admin', 'manager', 'member'].includes(role)) return res.status(400).json({ error: 'Role tidak valid.' })
  if (is_active !== undefined && typeof is_active !== 'boolean') return res.status(400).json({ error: 'Status aktif tidak valid.' })
  if (password && !strongPassword(password)) return res.status(400).json({ error: 'Password minimal 8 karakter dengan huruf besar, kecil, dan angka.' })
  const removingOwnAdmin = req.user!.id === user.id && (role !== undefined && role !== 'admin' || is_active === false)
  if (removingOwnAdmin) return res.status(400).json({ error: 'Admin tidak dapat menonaktifkan atau menurunkan akun sendiri.' })
  if (user.role === 'admin' && (role !== undefined && role !== 'admin' || is_active === false)) {
    const activeAdmins = (await repository.findMany()).filter(u => u.role === 'admin' && u.is_active)
    if (activeAdmins.length <= 1) return res.status(400).json({ error: 'Minimal satu admin aktif harus tetap tersedia.' })
  }
  const updated = await repository.update(user.id, {
    ...(role ? { role } : {}),
    ...(is_active !== undefined ? { is_active } : {}),
    ...(password ? { password_hash: await bcrypt.hash(password, 10), must_change_password: true } : {}),
  })
  res.json({ user: publicUser(updated!) })
})

app.get('/api/projects', authenticate, async (_req, res) => {
  res.json({ projects: await workspaceRepository.projects() })
})

app.post('/api/projects', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const name = String(req.body.name || '').trim()
  const key_prefix = String(req.body.key_prefix || '').trim().toUpperCase()
  if (!name || !key_prefix || key_prefix.length > 5) return res.status(400).json({ error: 'Nama dan key prefix proyek wajib diisi.' })
  const project = await workspaceRepository.createProject({
    id: `p${Date.now()}`,
    name,
    key_prefix,
    description: String(req.body.description || '').trim(),
    color: String(req.body.color || '#6c5ce7'),
    created_at: new Date().toISOString(),
  })
  res.status(201).json({ project })
})

app.patch('/api/projects/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const project = await workspaceRepository.updateProject(id, {
    ...(req.body.name !== undefined ? { name: String(req.body.name).trim() } : {}),
    ...(req.body.key_prefix !== undefined ? { key_prefix: String(req.body.key_prefix).trim().toUpperCase() } : {}),
    ...(req.body.description !== undefined ? { description: String(req.body.description) } : {}),
    ...(req.body.color !== undefined ? { color: String(req.body.color) } : {}),
  })
  if (!project) return res.status(404).json({ error: 'Proyek tidak ditemukan.' })
  res.json({ project })
})

app.delete('/api/projects/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const project = (await workspaceRepository.projects()).find(item => item.id === id)
  if (!project) return res.status(404).json({ error: 'Proyek tidak ditemukan.' })
  await workspaceRepository.deleteProject(id)
  res.status(204).send()
})

app.get('/api/tasks', authenticate, async (_req, res) => {
  res.json({ tasks: await workspaceRepository.tasks() })
})

app.post('/api/tasks', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const title = String(req.body.title || '').trim()
  const project_id = String(req.body.project_id || '')
  if (!title || !project_id) return res.status(400).json({ error: 'Judul dan project task wajib diisi.' })
  const task = await workspaceRepository.createTask({
    id: `t${Date.now()}`,
    task_key: String(req.body.task_key || `TASK-${Date.now()}`),
    title,
    description: String(req.body.description || ''),
    project_id,
    owner_id: req.body.owner_id ? String(req.body.owner_id) : undefined,
    priority: ['Low', 'Medium', 'High', 'Critical'].includes(req.body.priority) ? req.body.priority : 'Medium',
    status: ['To Do', 'In Progress', 'In Review', 'Done'].includes(req.body.status) ? req.body.status : 'To Do',
    due_date: req.body.due_date ? String(req.body.due_date) : '',
    created_at: new Date().toISOString(),
  })
  res.status(201).json({ task })
})

app.patch('/api/tasks/:id', authenticate, async (req: AuthRequest, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const task = (await workspaceRepository.tasks()).find(item => item.id === id)
  if (!task) return res.status(404).json({ error: 'Task tidak ditemukan.' })
  if (req.user!.role === 'member' && req.body.status === undefined) {
    return res.status(403).json({ error: 'Member hanya dapat mengubah status task.' })
  }
  const updated = await workspaceRepository.updateTask(id, {
    ...(req.body.title !== undefined ? { title: String(req.body.title) } : {}),
    ...(req.body.description !== undefined ? { description: String(req.body.description) } : {}),
    ...(req.body.project_id !== undefined ? { project_id: String(req.body.project_id) } : {}),
    ...(req.body.owner_id !== undefined ? { owner_id: req.body.owner_id ? String(req.body.owner_id) : undefined } : {}),
    ...(req.body.priority !== undefined ? { priority: req.body.priority } : {}),
    ...(req.body.status !== undefined ? { status: req.body.status } : {}),
    ...(req.body.due_date !== undefined ? { due_date: String(req.body.due_date) } : {}),
  })
  res.json({ task: updated })
})

app.delete('/api/tasks/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const task = (await workspaceRepository.tasks()).find(item => item.id === id)
  if (!task) return res.status(404).json({ error: 'Task tidak ditemukan.' })
  await workspaceRepository.deleteTask(id)
  res.status(204).send()
})

app.use((_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }))

Promise.all([repository.init(), workspaceRepository.init()]).then(() => {
  const port = Number(process.env.PORT || 4000)
  app.listen(port, () => console.log(`Planora API running on http://localhost:${port} (${prisma ? 'postgresql' : 'json'})`))
}).catch(error => {
  console.error('Gagal menginisialisasi database:', error)
  process.exit(1)
})
