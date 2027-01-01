import { useEffect, useRef, useState, type FC } from 'react'
import { ChevronRight, FolderOpen, LayoutDashboard, LogOut, Palette, SlidersHorizontal, User } from 'lucide-react'
import { ThemePickerSubmenu } from '@/components/topbar/menu/ThemePickerSubmenu'
import { apiClient, cn, LANGUAGE_OPTIONS, THEME_OPTIONS, transitionTheme, useT, type TLanguage } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum, type TThemeMode } from '@/store'

const EXIT_MS = 140

export const TopBarActions: FC = () => {
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const theme = useWorkspaceStore((state) => state.theme)
  const language = useWorkspaceStore((state) => state.language)
  const authMode = useWorkspaceStore((state) => state.authMode)
  const setActiveTab = useWorkspaceStore((state) => state.setActiveTab)
  const setFilesOpen = useWorkspaceStore((state) => state.setFilesOpen)
  const openPrefsAt = useWorkspaceStore((state) => state.openPrefsAt)
  const setTheme = useWorkspaceStore((state) => state.setTheme)
  const setLanguage = useWorkspaceStore((state) => state.setLanguage)
  const setAuthMode = useWorkspaceStore((state) => state.setAuthMode)
  const { t } = useT()

  const [isOpen, setIsOpen] = useState(false); const [isRendered, setIsRendered] = useState(false)
  const [isThemePickerOpen, setIsThemePickerOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null); const isDashboard = activeTab === WorkspaceTabEnum.Dashboard
  const activeLangIndex = Math.max(0, LANGUAGE_OPTIONS.findIndex((option) => option.id === language))
  const currentThemeOption = THEME_OPTIONS.find((option) => option.id === theme) ?? THEME_OPTIONS[2]!

  useEffect(() => {
    if (isOpen) { setIsRendered(true); return }
    setIsThemePickerOpen(false)
    if (!isRendered) return
    if (document.documentElement.dataset.lowPower === 'true') { setIsRendered(false); return }
    const timer = window.setTimeout(() => setIsRendered(false), EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [isOpen, isRendered])

  useEffect(() => {
    if (!isOpen) return
    const onDown = (event: MouseEvent): void => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setIsOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') setIsOpen(false) }
    document.addEventListener('mousedown', onDown); window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [isOpen])

  const changeLanguage = (next: TLanguage): void => { setLanguage(next); void apiClient.put('/api/prefs', { language: next }).catch(() => {}) }
  const selectTheme = (next: TThemeMode): void => { transitionTheme(next, setTheme); void apiClient.put('/api/prefs', { theme: next }).catch(() => {}) }
  const handleLogout = async (): Promise<void> => {
    setIsOpen(false); try { await apiClient.post('/api/auth/logout', {}) } catch { /* clear local state anyway */ }; setAuthMode(null)
  }

  return (
    <div ref={wrapRef} className="relative flex shrink-0 items-center gap-1.5 md:gap-2">
      <button
        type="button" onClick={() => setActiveTab(isDashboard ? WorkspaceTabEnum.Lab : WorkspaceTabEnum.Dashboard)}
        aria-label={t('nav.dashboard')} aria-current={isDashboard ? 'page' : undefined}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-full shadow-soft backdrop-blur-md active:scale-95 md:h-10 md:w-10',
          isDashboard ? 'bg-slate-soft text-slate' : 'bg-surface/90 text-ink-secondary hover:bg-surface hover:text-ink',
        )}
      >
        <LayoutDashboard size={15} aria-hidden="true" />
      </button>

      <button
        type="button" onClick={() => setIsOpen((prev) => !prev)}
        aria-label={t('nav.settings')} aria-expanded={isOpen} aria-haspopup="menu"
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-full shadow-soft backdrop-blur-md active:scale-95 md:h-10 md:w-10',
          isOpen ? 'bg-surface-2 text-ink' : 'bg-surface/90 text-ink-secondary hover:bg-surface hover:text-ink',
        )}
      >
        <User size={15} aria-hidden="true" />
      </button>

      {isRendered && (
        <div
          role="menu"
          className={cn(
            'absolute right-0 top-full z-50 mt-2 flex w-60 flex-col gap-1.5 rounded-2xl p-2.5 apple-glass-menu',
            isOpen ? 'apple-popover-in' : 'apple-popover-out pointer-events-none',
          )}
        >
          {isThemePickerOpen ? (
            <ThemePickerSubmenu theme={theme} onSelect={selectTheme} onBack={() => setIsThemePickerOpen(false)} />
          ) : (
            <>
              <div className="relative grid grid-cols-3 rounded-full bg-surface-2/75 p-1">
                <span
                  aria-hidden="true"
                  className="lang-pill-thumb pointer-events-none absolute top-1 bottom-1 left-1 rounded-full bg-surface shadow-soft"
                  style={{ width: 'calc((100% - 8px) / 3)', transform: `translateX(${activeLangIndex * 100}%)` }}
                />
                {LANGUAGE_OPTIONS.map((option) => (
                  <button
                    key={option.id} type="button" onClick={() => changeLanguage(option.id)}
                    className={cn('relative z-10 h-7 rounded-full text-xs font-medium', language === option.id ? 'text-ink' : 'text-ink-muted hover:text-ink')}
                  >
                    {option.id.toUpperCase()}
                  </button>
                ))}
              </div>
              <button type="button" role="menuitem" onClick={() => setIsThemePickerOpen(true)} className="flex h-9 items-center justify-between rounded-xl px-3 text-sm text-ink hover:bg-surface-2/75">
                <span className="flex items-center gap-2.5"><Palette size={15} className="text-slate" aria-hidden="true" /><span>{t('prefs.theme')}</span></span>
                <span className="flex items-center gap-1 text-xs text-ink-muted"><span>{t(currentThemeOption.labelKey)}</span><ChevronRight size={14} aria-hidden="true" /></span>
              </button>
              <button type="button" role="menuitem" onClick={() => { setIsOpen(false); setFilesOpen(true) }} className="flex h-9 items-center gap-2.5 rounded-xl px-3 text-sm text-ink hover:bg-surface-2/75">
                <FolderOpen size={15} className="text-slate" aria-hidden="true" /><span>{t('nav.files')}</span>
              </button>
              <button type="button" role="menuitem" onClick={() => { setIsOpen(false); openPrefsAt('general') }} className="flex h-9 items-center gap-2.5 rounded-xl px-3 text-sm text-ink hover:bg-surface-2/75">
                <SlidersHorizontal size={15} className="text-ink-secondary" aria-hidden="true" /><span>{t('prefs.title')}</span>
              </button>
              {authMode === 'session' && (
                <button type="button" role="menuitem" onClick={() => { void handleLogout() }} className="flex h-9 items-center gap-2.5 rounded-xl px-3 text-sm text-coral hover:bg-coral-soft">
                  <LogOut size={15} aria-hidden="true" /><span>{t('auth.logout')}</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
