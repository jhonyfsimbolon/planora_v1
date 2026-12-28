import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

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
app.use(cors({ origin: true }))
app.use(express.json())

const jwtSecret = process.env.JWT_SECRET || 'planora-dev-secret-change-in-production'
const users: AuthUser[] = [
  { id: 'u1', name: 'Nadia Admin', email: 'admin@planora.local', role: 'admin', password_hash: bcrypt.hashSync('Admin123!', 10), is_active: true, must_change_password: false },
  { id: 'u2', name: 'Rafi Manager', email: 'manager@planora.local', role: 'manager', password_hash: bcrypt.hashSync('Manager123!', 10), is_active: true, must_change_password: false },
  { id: 'u3', name: 'Dina Member', email: 'member@planora.local', role: 'member', password_hash: bcrypt.hashSync('Member123!', 10), is_active: true, must_change_password: false },
]

const publicUser = (user: AuthUser) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  password: '',
  is_active: user.is_active,
  must_change_password: user.must_change_password,
})

const authenticate = (req: AuthRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Token diperlukan.' })
  try {
    const payload = jwt.verify(token, jwtSecret) as { sub: string }
    const user = users.find(u => u.id === payload.sub && u.is_active)
    if (!user) return res.status(401).json({ error: 'Sesi tidak valid.' })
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

app.get('/api/health', (_req, res) => res.json({ ok: true }))

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string }
  const user = users.find(u => u.email.toLowerCase() === email?.toLowerCase())
  if (!user || !user.is_active || !password || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Email atau password salah, atau akun dinonaktifkan.' })
  }
  const token = jwt.sign({ role: user.role }, jwtSecret, { subject: user.id, expiresIn: '8h' })
  res.json({ token, user: publicUser(user) })
})

app.get('/api/auth/me', authenticate, (req: AuthRequest, res) => res.json({ user: publicUser(req.user!) }))

app.post('/api/auth/change-password', authenticate, async (req: AuthRequest, res) => {
  const password = String(req.body.password || '')
  if (password.length < 8) return res.status(400).json({ error: 'Password minimal 8 karakter.' })
  req.user!.password_hash = await bcrypt.hash(password, 10)
  req.user!.must_change_password = false
  res.json({ user: publicUser(req.user!) })
})

app.get('/api/users', authenticate, requireRole('admin'), (_req, res) => res.json({ users: users.map(publicUser) }))

app.post('/api/users', authenticate, requireRole('admin'), async (req: AuthRequest, res) => {
  const { name, email, role, password } = req.body as { name?: string; email?: string; role?: Role; password?: string }
  if (!name || !email || !role || !password || !['admin', 'manager', 'member'].includes(role)) {
    return res.status(400).json({ error: 'Data pengguna tidak lengkap.' })
  }
  if (users.some(u => u.email.toLowerCase() === email.toLowerCase())) return res.status(409).json({ error: 'Email sudah digunakan.' })
  const user: AuthUser = {
    id: `u${Date.now()}`,
    name,
    email,
    role,
    password_hash: await bcrypt.hash(password, 10),
    is_active: true,
    must_change_password: true,
  }
  users.push(user)
  res.status(201).json({ user: publicUser(user) })
})

app.patch('/api/users/:id', authenticate, requireRole('admin'), async (req: AuthRequest, res) => {
  const user = users.find(u => u.id === req.params.id)
  if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
  const { role, is_active, password } = req.body as { role?: Role; is_active?: boolean; password?: string }
  if (role && ['admin', 'manager', 'member'].includes(role)) user.role = role
  if (typeof is_active === 'boolean') user.is_active = is_active
  if (password) {
    user.password_hash = await bcrypt.hash(password, 10)
    user.must_change_password = true
  }
  res.json({ user: publicUser(user) })
})

app.use((_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }))

const port = Number(process.env.PORT || 4000)
app.listen(port, () => console.log(`Planora API running on http://localhost:${port}`))
