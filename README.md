# Planora

Planora adalah prototype project management berbasis React/Vite dengan API Express, autentikasi JWT, RBAC, dan manajemen pengguna.

## Menjalankan aplikasi

```bash
npm install
npm run server
npm run dev
```

- Frontend: `http://localhost:5173`
- API: `http://localhost:4000`

## Akun demo

- Admin: `admin@planora.local` / `Admin123!`
- Manager: `manager@planora.local` / `Manager123!`
- Member: `member@planora.local` / `Member123!`

## Storage API

Tanpa `DATABASE_URL`, API menggunakan `server/data/users.json` untuk persistensi lokal.

Untuk PostgreSQL:

1. Salin `.env.example` menjadi `.env`.
2. Isi `DATABASE_URL`.
3. Jalankan `npm run db:generate`.
4. Jalankan `npm run db:migrate`.
5. Jalankan `npm run server`.

API akan otomatis menggunakan Prisma/PostgreSQL ketika `DATABASE_URL` tersedia.

## Manajemen pengguna

- Hanya admin yang dapat membuka menu Manajemen Pengguna.
- Admin dapat membuat akun, mengubah role, reset password, dan mengaktifkan/nonaktifkan akun.
- Akun baru dan reset password wajib mengganti password saat login berikutnya.
- Password minimal 8 karakter dengan huruf besar, huruf kecil, dan angka.
- Admin tidak dapat menonaktifkan atau menurunkan akun sendiri.
- Minimal satu admin aktif harus tetap tersedia.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
