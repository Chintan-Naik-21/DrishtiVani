"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import {
  ENGINEERING_SUBJECTS,
  loginUser,
  quickSignIn,
  registerUser,
  type UserRole,
} from "@/lib/auth";

const emptySubscribe = () => () => {};
const getRoleFromQuery = (): UserRole => {
  if (typeof window === "undefined") return "student";
  const selected = new URLSearchParams(window.location.search).get("role");
  return selected === "teacher" ? "teacher" : "student";
};
const getServerRole = (): UserRole => "student";

export default function LoginPage() {
  const router = useRouter();
  const initialRole = useSyncExternalStore(
    emptySubscribe,
    getRoleFromQuery,
    getServerRole,
  );
  const [roleOverride, setRoleOverride] = useState<UserRole | null>(null);
  const role = roleOverride ?? initialRole;

  const [isSignup, setIsSignup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [subject, setSubject] = useState<string>(ENGINEERING_SUBJECTS[0]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const iconSrc =
    role === "teacher"
      ? "/icons/meeting-presentation.svg"
      : "/icons/headphones-human.svg";

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const session = isSignup
        ? registerUser({ name, email, password, role, subject })
        : loginUser({ email, password, role, subject });
      router.push(session.role === "teacher" ? "/teacher" : "/student");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
      setSubmitting(false);
    }
  }

  function handleQuickDemo(targetRole: UserRole) {
    quickSignIn(targetRole, subject);
    router.push(targetRole === "teacher" ? "/teacher" : "/student");
  }

  function fillDemoCredentials() {
    setIsSignup(false);
    setError(null);
    setEmail(
      role === "teacher"
        ? "teacher@drishtivani.edu"
        : "student@drishtivani.edu",
    );
    setPassword("password123");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10">
      <section className="paper-card reveal w-full max-w-md p-6 sm:p-9">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Link
            href="/choose-role"
            aria-label="Go back to role selection"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-transparent transition-colors hover:border-slate-200 hover:bg-slate-100"
          >
            <Image
              src="/icons/keyboard-arrow-return.svg"
              alt=""
              width={24}
              height={24}
              aria-hidden="true"
              draggable={false}
            />
          </Link>
          <Link href="/" className="flex items-center gap-2 font-extrabold text-slate-900">
            <Image
              src="/icons/book-bookmark.svg"
              alt=""
              width={28}
              height={28}
              aria-hidden="true"
              draggable={false}
            />
            <span>DrishtiVani</span>
          </Link>
          <span className="w-11" aria-hidden="true" />
        </div>

        {/* Role switcher pill */}
        <div
          role="tablist"
          aria-label="Select role"
          className="mt-6 grid grid-cols-2 rounded-full border border-slate-200 bg-slate-100 p-1"
        >
          {(["student", "teacher"] as const).map((r) => {
            const active = role === r;
            return (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setRoleOverride(r);
                  setError(null);
                }}
                className={`rounded-full py-2 text-sm font-semibold capitalize transition-all duration-200 ${
                  active
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {r}
              </button>
            );
          })}
        </div>

        {/* Role icon + title */}
        <div className="mt-7 flex flex-col items-center gap-3">
          <div className="icon-medallion h-20 w-20">
            <Image
              src={iconSrc}
              alt=""
              width={48}
              height={48}
              aria-hidden="true"
              draggable={false}
            />
          </div>
          <h1 className="ink-heading text-3xl capitalize text-slate-900">
            {role} {isSignup ? "Sign Up" : "Log In"}
          </h1>
          <p className="text-sm text-slate-600">
            {isSignup
              ? "Create your DrishtiVani portal account"
              : "Sign in to access your engineering workspace"}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
          >
            {error}
          </div>
        )}

        {/* Form */}
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          {isSignup && (
            <label className="block text-sm font-semibold text-slate-800">
              Name
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                placeholder={role === "teacher" ? "Prof. Sharma" : "Your name"}
                className="paper-input mt-1.5 w-full px-4 py-3 text-sm"
              />
            </label>
          )}

          {role === "teacher" && (
            <label className="block text-sm font-semibold text-slate-800">
              Engineering Subject
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="paper-input mt-1.5 w-full px-3.5 py-3 text-sm"
              >
                {ENGINEERING_SUBJECTS.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block text-sm font-semibold text-slate-800">
            Email
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder={
                role === "teacher"
                  ? "teacher@drishtivani.edu"
                  : "student@drishtivani.edu"
              }
              className="paper-input mt-1.5 w-full px-4 py-3 text-sm"
            />
          </label>

          <label className="block text-sm font-semibold text-slate-800">
            Password
            <span className="paper-input mt-1.5 flex items-center">
              <input
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type={showPassword ? "text" : "password"}
                autoComplete={isSignup ? "new-password" : "current-password"}
                placeholder="••••••••"
                className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-3 text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-r-xl transition-colors hover:bg-slate-100"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                <Image
                  src={
                    showPassword
                      ? "/icons/view-eye-off.svg"
                      : "/icons/view-eye-1.svg"
                  }
                  alt=""
                  width={22}
                  height={22}
                  aria-hidden="true"
                  draggable={false}
                />
              </button>
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="sketch-button mt-2 min-h-[48px] w-full"
          >
            <span>
              {submitting
                ? "Signing in..."
                : isSignup
                  ? "Create account & continue"
                  : "Log in"}
            </span>
          </button>
        </form>

        {/* Toggle signup/login & fill sample credentials */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <p>
            {isSignup ? "Have an account?" : "New here?"}{" "}
            <button
              type="button"
              onClick={() => {
                setIsSignup(!isSignup);
                setError(null);
              }}
              className="font-bold text-blue-600 underline underline-offset-4 hover:text-blue-700"
            >
              {isSignup ? "Log in" : "Sign up"}
            </button>
          </p>
          <button
            type="button"
            onClick={fillDemoCredentials}
            className="font-semibold text-slate-700 underline underline-offset-4 hover:text-blue-600"
          >
            Fill sample {role} login
          </button>
        </div>

        {/* One-Click Quick Access */}
        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Instant Workspace Access
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Sample credentials: <code className="font-mono">{role}@drishtivani.edu</code> /{" "}
            <code className="font-mono">password123</code>
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleQuickDemo("teacher")}
              className="sketch-button min-h-[42px] px-3 py-2 text-xs"
            >
              Enter as Teacher
            </button>
            <button
              type="button"
              onClick={() => handleQuickDemo("student")}
              className="sketch-button-secondary min-h-[42px] px-3 py-2 text-xs"
            >
              Enter as Student
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
