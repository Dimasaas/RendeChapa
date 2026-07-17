'use server';

import { getDb } from '../db';
import { admins, companies, users, sessions } from '../db/schema';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { scryptSync, randomBytes, timingSafeEqual } from 'crypto';

// --- Password Hashing Helpers ---

/**
 * Hashes a plaintext password using scrypt with a random salt.
 * Ensures robust protection against brute-force and rainbow table attacks.
 */
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verifies a password against a stored hash using a constant-time comparison.
 * Uses `timingSafeEqual` to prevent timing attacks where an attacker might
 * deduce the hash based on the time it takes to compare characters.
 */
function verifyPassword(password: string, stored: string): boolean {
  try {
    const [salt, key] = stored.split(':');
    const hash = scryptSync(password, salt, 64).toString('hex');
    return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(key, 'hex'));
  } catch {
    return false;
  }
}

// --- Auto-Seeding ---

export async function ensureAdminSeed() {
  const db = await getDb();
  
  // Seed Super Admin
  const existingAdmins = await db.select().from(admins).all();
  if (existingAdmins.length === 0) {
    const passwordHash = hashPassword('admin');
    await db.insert(admins).values({
      name: 'Administrador ERP',
      email: 'admin@rendechapa.com',
      passwordHash,
    });
    console.log('Seed: Administrador padrão criado (admin@rendechapa.com / admin)');
  }

  // Seed default Company and Client User for presentation
  const existingUsers = await db.select().from(users).all();
  if (existingUsers.length === 0) {
    // 1. Create a company
    const newCompany = await db.insert(companies).values({
      name: 'Marcenaria Silva',
      cnpj: '12.345.678/0001-99',
      email: 'contato@marcenariasilva.com',
      phone: '(11) 98765-4321',
      address: 'Rua das Madeiras, 123 - São Paulo/SP'
    }).returning().get();

    if (newCompany) {
      // 2. Create the company admin user
      const userPasswordHash = hashPassword('123456');
      await db.insert(users).values({
        name: 'Dima Silva',
        email: 'dimasilva@gmail.com',
        passwordHash: userPasswordHash,
        companyId: newCompany.id,
        role: 'admin', // Admin da empresa
        status: 'active' // Ativo
      });
      console.log('Seed: Empresa e usuário de demonstração criados (dimasilva@gmail.com / 123456)');
    }
  }
}

// --- Session Management ---

const SESSION_COOKIE_NAME = 'rendechapa_session';

/**
 * Creates a secure session for a user or admin.
 * Uses a cryptographically secure random token (32 bytes).
 */
async function createSession(userId: number | null, adminId: number | null) {
  const db = await getDb();
  const token = randomBytes(32).toString('hex');
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days

  await db.insert(sessions).values({ id: token, userId, adminId, expiresAt });

  const cookieStore = await cookies();
  // IMPORTANT SECURITY FLAGS:
  // - httpOnly: prevents client-side JS (XSS) from reading the cookie
  // - secure: ensures the cookie is only sent over HTTPS in production
  // - sameSite: 'lax' protects against Cross-Site Request Forgery (CSRF)
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: false, // Set to false to support local HTTP environments and prevent local session dropouts
    sameSite: 'lax',
    expires: new Date(expiresAt),
    path: '/',
  });

  return token;
}

export async function logout() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.id, token));
    cookieStore.delete(SESSION_COOKIE_NAME);
  }
  revalidatePath('/');
  return { success: true };
}

export async function getSessionUser() {
  await ensureAdminSeed();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = await getDb();
  const activeSession = await db.select().from(sessions).where(eq(sessions.id, token)).get();
  if (!activeSession || activeSession.expiresAt < Date.now()) {
    if (activeSession) await db.delete(sessions).where(eq(sessions.id, token));
    return null;
  }

  if (activeSession.adminId) {
    const admin = await db.select().from(admins).where(eq(admins.id, activeSession.adminId)).get();
    if (admin) {
      return { type: 'superadmin' as const, user: { id: admin.id, name: admin.name, email: admin.email } };
    }
  }

  if (activeSession.userId) {
    const user = await db.select().from(users).where(eq(users.id, activeSession.userId)).get();
    if (user) {
      const company = user.companyId
        ? await db.select().from(companies).where(eq(companies.id, user.companyId)).get()
        : null;
      return {
        type: user.role === 'admin' ? ('companyadmin' as const) : ('user' as const),
        user: { id: user.id, name: user.name, email: user.email, status: user.status, role: user.role },
        company: company || null,
      };
    }
  }

  return null;
}

// --- Auth Actions ---

export async function login(formData: FormData) {
  await ensureAdminSeed();
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  if (!email || !password) return { error: 'E-mail e senha são obrigatórios.' };

  const db = await getDb();

  // Super Admin login
  const admin = await db.select().from(admins).where(eq(admins.email, email)).get();
  if (admin && verifyPassword(password, admin.passwordHash)) {
    await createSession(null, admin.id);
    return { success: true, type: 'superadmin' };
  }

  // Regular / Company Admin login
  const user = await db.select().from(users).where(eq(users.email, email)).get();
  if (user && verifyPassword(password, user.passwordHash)) {
    if (user.status === 'pending') return { error: 'Sua conta ainda não foi aprovada pelo administrador.' };
    if (user.status === 'suspended') return { error: 'Sua conta está suspensa. Entre em contato com o suporte.' };
    await createSession(user.id, null);
    return { success: true, type: user.role === 'admin' ? 'companyadmin' : 'user' };
  }

  return { error: 'E-mail ou senha incorretos.' };
}

export async function registerUser(formData: FormData) {
  const name = formData.get('name') as string;
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;
  const companyName = formData.get('companyName') as string;
  const cnpj = formData.get('cnpj') as string;

  if (!name || !email || !password || !companyName) {
    return { error: 'Nome, E-mail, Senha e Nome da Empresa são obrigatórios.' };
  }

  const db = await getDb();

  const existingUser = await db.select().from(users).where(eq(users.email, email)).get();
  const existingAdmin = await db.select().from(admins).where(eq(admins.email, email)).get();
  if (existingUser || existingAdmin) return { error: 'Este e-mail já está sendo utilizado.' };

  try {
    const newCompany = await db.insert(companies).values({ name: companyName, cnpj: cnpj || null }).returning().get();
    const passwordHash = hashPassword(password);
    await db.insert(users).values({ name, email, passwordHash, companyId: newCompany.id, status: 'pending', role: 'user' });
    return { success: true, message: 'Cadastro realizado! Aguarde a aprovação do administrador.' };
  } catch (err: any) {
    return { error: err?.message || 'Falha ao registrar usuário.' };
  }
}

// ==========================================
// SUPER ADMIN — User Moderation
// ==========================================

async function requireSuperAdmin() {
  const session = await getSessionUser();
  if (!session || session.type !== 'superadmin') throw new Error('Acesso negado. Somente Super Admin.');
  return session;
}

export async function getAllUsersWithCompanies() {
  await requireSuperAdmin();
  const db = await getDb();
  const allUsers = await db.select().from(users).all();
  const allCompanies = await db.select().from(companies).all();
  return allUsers.map(u => ({
    ...u,
    passwordHash: undefined,
    company: allCompanies.find(c => c.id === u.companyId) || null,
  }));
}

export async function updateUserStatus(userId: number, status: 'active' | 'suspended' | 'pending') {
  await requireSuperAdmin();
  const db = await getDb();
  await db.update(users).set({ status }).where(eq(users.id, userId));
  revalidatePath('/admin');
  return { success: true };
}

export async function deleteUser(userId: number) {
  await requireSuperAdmin();
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.userId, userId));
  await db.delete(users).where(eq(users.id, userId));
  revalidatePath('/admin');
  return { success: true };
}

export async function promoteToCompanyAdmin(userId: number) {
  await requireSuperAdmin();
  const db = await getDb();
  await db.update(users).set({ role: 'admin' }).where(eq(users.id, userId));
  revalidatePath('/admin');
  return { success: true };
}

export async function demoteToUser(userId: number) {
  await requireSuperAdmin();
  const db = await getDb();
  await db.update(users).set({ role: 'user' }).where(eq(users.id, userId));
  revalidatePath('/admin');
  return { success: true };
}

// ==========================================
// SUPER ADMIN — RendeChapa Admin Management
// ==========================================

export async function getAllAdmins() {
  await requireSuperAdmin();
  const db = await getDb();
  const result = await db.select().from(admins).all();
  return result.map(a => ({ id: a.id, name: a.name, email: a.email, createdAt: a.createdAt }));
}

export async function createAdmin(data: { name: string; email: string; password: string }) {
  await requireSuperAdmin();
  if (!data.name || !data.email || !data.password) return { error: 'Nome, e-mail e senha são obrigatórios.' };
  const db = await getDb();
  const existing = await db.select().from(admins).where(eq(admins.email, data.email)).get();
  if (existing) return { error: 'Este e-mail já está cadastrado como administrador.' };
  const passwordHash = hashPassword(data.password);
  await db.insert(admins).values({ name: data.name, email: data.email, passwordHash });
  revalidatePath('/admin');
  return { success: true };
}

export async function deleteAdmin(adminId: number) {
  await requireSuperAdmin();
  const db = await getDb();
  // Prevent deleting the last admin
  const allAdmins = await db.select().from(admins).all();
  if (allAdmins.length <= 1) return { error: 'Não é possível excluir o único administrador do sistema.' };
  await db.delete(sessions).where(eq(sessions.adminId, adminId));
  await db.delete(admins).where(eq(admins.id, adminId));
  revalidatePath('/admin');
  return { success: true };
}

// ==========================================
// SUPER ADMIN — Company Management
// ==========================================

export async function getAdminCompanies() {
  await requireSuperAdmin();
  const db = await getDb();
  return db.select().from(companies).all();
}

export async function adminCreateCompany(data: { name: string; cnpj?: string; email?: string; phone?: string; address?: string }) {
  await requireSuperAdmin();
  const db = await getDb();
  await db.insert(companies).values(data);
  revalidatePath('/admin');
  return { success: true };
}

export async function adminUpdateCompany(id: number, data: Partial<{ name: string; cnpj: string; email: string; phone: string; address: string }>) {
  await requireSuperAdmin();
  const db = await getDb();
  await db.update(companies).set(data).where(eq(companies.id, id));
  revalidatePath('/admin');
  return { success: true };
}

export async function adminDeleteCompany(id: number) {
  await requireSuperAdmin();
  const db = await getDb();
  await db.update(users).set({ companyId: null }).where(eq(users.companyId, id));
  await db.delete(companies).where(eq(companies.id, id));
  revalidatePath('/admin');
  return { success: true };
}

export async function getPendingUsers() {
  await requireSuperAdmin();
  const db = await getDb();
  return db.select().from(users).where(eq(users.status, 'pending')).all();
}
