import { useState, type FC, type FormEvent } from 'react'
import { Eye, EyeOff, Lock, LogIn } from 'lucide-react'
import { Button } from '@/components/ui'
import { apiClient, useT } from '@/lib'

export interface ILoginViewProps {
  webLoginEnabled: boolean
  onAuthenticated: () => void
}

export const LoginView: FC<ILoginViewProps> = ({ webLoginEnabled, onAuthenticated }) => {
  const { t } = useT()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!username.trim() || !password || isSubmitting) return
    setIsSubmitting(true)
    setError(null)
    try {
      await apiClient.post<{ ok: boolean }>('/api/auth/login', { username: username.trim(), password })
      setPassword('')
      onAuthenticated()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      if (/too many/i.test(msg)) setError(t('auth.rateLimited'))
      else if (/not configured/i.test(msg)) setError(t('auth.notConfigured'))
      else setError(t('auth.invalidCredentials'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-bg p-4 text-ink">
      <div className="anim-pop-in flex w-full max-w-sm flex-col gap-6 rounded-2xl border border-hairline bg-surface p-6 shadow-float">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-soft text-slate">
            <Lock size={20} aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold text-ink">{t('auth.title')}</h1>
            <p className="text-sm text-ink-muted">{t('auth.subtitle')}</p>
          </div>
        </div>

        {!webLoginEnabled ? (
          <div role="alert" className="rounded-xl border border-amber/40 bg-amber-soft p-3 text-center text-sm text-amber">
            {t('auth.notConfigured')}
          </div>
        ) : (
          <form onSubmit={(event) => { void handleSubmit(event) }} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-ink-secondary">{t('auth.username')}</span>
              <input
                type="text"
                name="username"
                autoComplete="username"
                required
                autoFocus
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="h-10 rounded-xl border border-hairline bg-surface-2 px-3 text-sm text-ink outline-none transition-colors focus:border-slate"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-ink-secondary">{t('auth.password')}</span>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="h-10 w-full rounded-xl border border-hairline bg-surface-2 pl-3 pr-10 text-sm text-ink outline-none transition-colors focus:border-slate"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink"
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </label>

            {error && (
              <div role="alert" className="rounded-xl border border-coral/40 bg-coral-soft px-3 py-2 text-sm text-coral">
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" disabled={isSubmitting || !username.trim() || !password} className="w-full">
              <LogIn size={16} aria-hidden="true" />
              <span>{isSubmitting ? t('auth.signingIn') : t('auth.signIn')}</span>
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
