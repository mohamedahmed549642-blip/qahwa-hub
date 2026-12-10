'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth-context';
import { Button, Input } from '@/components/ui';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { AuthHero } from '@/components/AuthHero';

export default function LoginPage() {
  const { login } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.signInFailed'));
      setSubmitting(false);
    }
  }

  // Fast login with the seeded demo cafe account (dev convenience)
  async function demoLogin() {
    setError(null);
    setSubmitting(true);
    try {
      await login('demo@wassally.com', 'Demo123!');
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.signInFailed'));
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-background">
      <AuthHero />

      <div className="relative flex flex-1 items-center justify-center px-4 py-10">
        <div className="accent-glow -top-20 end-[-10%] h-72 w-72 lg:hidden" />
        <div className="absolute top-4 end-4">
          <LanguageSwitcher />
        </div>

        <div className="w-full max-w-md animate-scale-in rounded-2xl border border-slate-200 bg-white p-8 shadow-xl">
          <div className="mb-6 flex items-center gap-3">
            <div className="accent-gradient flex h-11 w-11 items-center justify-center rounded-2xl text-lg font-extrabold text-white shadow-accent lg:hidden">
              W
            </div>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">Wassally</h1>
              <p className="text-sm text-slate-500">{t('auth.signInToBusiness')}</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label={t('common.email')}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@cafe.com"
            />
            <Input
              label={t('common.password')}
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />

            {error && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600 ring-1 ring-red-100">{error}</p>
            )}

            <Button type="submit" className="w-full py-3 text-base" disabled={submitting}>
              {submitting ? t('auth.signingIn') : t('auth.signIn')}
            </Button>

            <div className="flex items-center gap-3 py-1">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                {t('auth.or')}
              </span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>

            <Button
              type="button"
              variant="secondary"
              className="w-full py-3 text-base"
              disabled={submitting}
              onClick={demoLogin}
            >
              {t('auth.demoLogin')}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500">
            {t('auth.newHere')}{' '}
            <Link href="/register" className="font-semibold text-brand hover:underline">
              {t('auth.createAccount')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}