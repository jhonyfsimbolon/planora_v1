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
    const allowed = (process.env.CORS_ORIGINS || 'http://localhost:5173').split(',').map(value => value.trim())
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

app.use((_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }))

repository.init().then(() => {
  const port = Number(process.env.PORT || 4000)
  app.listen(port, () => console.log(`Planora API running on http://localhost:${port} (${prisma ? 'postgresql' : 'json'})`))
}).catch(error => {
  console.error('Gagal menginisialisasi database:', error)
  process.exit(1)
})
