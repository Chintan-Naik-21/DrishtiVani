export type UserRole = "teacher" | "student";

export interface AuthSession {
  name: string;
  email: string;
  role: UserRole;
  subject?: string;
  signedInAt: string;
}

interface StoredAccount {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  subject?: string;
}

const SESSION_KEY = "drishtivani_session_v1";
const ACCOUNTS_KEY = "drishtivani_accounts_v1";

export const ENGINEERING_SUBJECTS = [
  "Basic Electronics / Circuit Theory",
  "Analog & Digital Circuits",
  "Signals & Systems",
  "Network Analysis",
  "Power Electronics",
] as const;

const SEEDED_ACCOUNTS: StoredAccount[] = [
  {
    name: "Prof. Sharma",
    email: "teacher@drishtivani.edu",
    password: "password123",
    role: "teacher",
    subject: ENGINEERING_SUBJECTS[0],
  },
  {
    name: "Aarav (Student)",
    email: "student@drishtivani.edu",
    password: "password123",
    role: "student",
  },
];

function readAccounts(): StoredAccount[] {
  if (typeof window === "undefined") return [...SEEDED_ACCOUNTS];
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) {
      window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(SEEDED_ACCOUNTS));
      return [...SEEDED_ACCOUNTS];
    }
    const parsed = JSON.parse(raw) as StoredAccount[];
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : [...SEEDED_ACCOUNTS];
  } catch {
    return [...SEEDED_ACCOUNTS];
  }
}

function writeAccounts(accounts: StoredAccount[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota issues
  }
}

function saveSession(session: AuthSession): AuthSession {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage quota issues
    }
  }
  return session;
}

export function getCurrentSession(): AuthSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function logoutUser(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function registerUser(input: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  subject?: string;
}): AuthSession {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!name) throw new Error("Please enter your full name.");
  if (!email.includes("@")) throw new Error("Please enter a valid email address.");
  if (input.password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  const accounts = readAccounts();
  if (accounts.some((acc) => acc.email.toLowerCase() === email)) {
    throw new Error("An account with this email already exists. Please log in.");
  }

  const created: StoredAccount = {
    name,
    email,
    password: input.password,
    role: input.role,
    subject: input.role === "teacher" ? input.subject : undefined,
  };
  writeAccounts([...accounts, created]);

  return saveSession({
    name: created.name,
    email: created.email,
    role: created.role,
    subject: created.subject,
    signedInAt: new Date().toISOString(),
  });
}

export function loginUser(input: {
  email: string;
  password: string;
  role: UserRole;
  subject?: string;
}): AuthSession {
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) throw new Error("Please enter a valid email address.");
  if (input.password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  const accounts = readAccounts();
  const match = accounts.find((acc) => acc.email.toLowerCase() === email);
  if (!match) {
    throw new Error(
      "No account found for this email. Click Sign up to create one or use Quick Demo Sign-In below.",
    );
  }
  if (match.password !== input.password) {
    throw new Error("Incorrect password. Please try again.");
  }

  return saveSession({
    name: match.name,
    email: match.email,
    role: input.role,
    subject:
      input.role === "teacher"
        ? input.subject || match.subject || ENGINEERING_SUBJECTS[0]
        : undefined,
    signedInAt: new Date().toISOString(),
  });
}

export function quickSignIn(role: UserRole, subject?: string): AuthSession {
  return saveSession({
    name: role === "teacher" ? "Prof. Sharma" : "Aarav (Student)",
    email:
      role === "teacher"
        ? "teacher@drishtivani.edu"
        : "student@drishtivani.edu",
    role,
    subject:
      role === "teacher" ? subject || ENGINEERING_SUBJECTS[0] : undefined,
    signedInAt: new Date().toISOString(),
  });
}
