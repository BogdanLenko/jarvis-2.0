import { useEffect, useState, type FC } from 'react'
import { Brain, Cpu, Settings2, ShieldCheck, X } from 'lucide-react'
import { Modal } from '@/components/ui'
import { PrefsGeneralTab } from '@/features/preferences/PrefsGeneralTab'
import { PrefsAssistantTab, PrefsMemoryTab, PrefsSystemTab } from '@/features/preferences/tabs'
import type { IPrefsStats } from '@/features/preferences/tabs/PrefsSystemTab'
import { apiClient, cn, useT, type TLanguage, type TTranslationKey } from '@/lib'
import { useWorkspaceStore, type TPrefsSection } from '@/store'

interface IPrefsPayload {
  prefs: { theme: 'light' | 'dark'; language?: TLanguage; exportFps: number; exportDurationSec: number; defaultProject: string; memoryNotes: string }
  stats: IPrefsStats
  skills: string[]
  providers: string
}

const NAV_ITEMS: Array<{ id: TPrefsSection; key: TTranslationKey; icon: FC<{ size?: number }> }> = [
  { id: 'general', key: 'prefs.general', icon: Settings2 },
  { id: 'assistant', key: 'prefs.assistant', icon: Cpu },
  { id: 'memory', key: 'prefs.memory', icon: Brain },
  { id: 'system', key: 'prefs.system', icon: ShieldCheck },
]

export const PreferencesModal: FC = () => {
  const isOpen = useWorkspaceStore((state) => state.isPrefsOpen)
  const initialSection = useWorkspaceStore((state) => state.prefsInitialSection)
  const theme = useWorkspaceStore((state) => state.theme)
  const language = useWorkspaceStore((state) => state.language)
  const setTheme = useWorkspaceStore((state) => state.setTheme)
  const setLanguage = useWorkspaceStore((state) => state.setLanguage)
  const authMode = useWorkspaceStore((state) => state.authMode)
  const setAuthMode = useWorkspaceStore((state) => state.setAuthMode)
  const setPrefsOpen = useWorkspaceStore((state) => state.setPrefsOpen)
  const pushToast = useWorkspaceStore((state) => state.pushToast)
  const { t } = useT()

  const [section, setSection] = useState<TPrefsSection>(initialSection)
  const [data, setData] = useState<IPrefsPayload | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setSection(initialSection)
    apiClient.get<IPrefsPayload>('/api/prefs')
      .then((res) => setData(res))
      .catch((err: unknown) => pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Failed to load preferences' }))
  }, [isOpen, initialSection, pushToast])

  const updatePrefs = async (patch: Partial<IPrefsPayload['prefs']>): Promise<void> => {
    const res = await apiClient.put<{ prefs: IPrefsPayload['prefs'] }>('/api/prefs', patch)
    setData((prev) => (prev ? { ...prev, prefs: res.prefs } : prev))
    pushToast({ tone: 'success', message: t('common.save') })
  }

  const handleLogout = async (): Promise<void> => {
    try { await apiClient.post('/api/auth/logout', {}) } catch { /* clear local state anyway */ }
    setPrefsOpen(false)
    setAuthMode(null)
  }

  return (
    <Modal isOpen={isOpen} title={t('prefs.title')} onClose={() => setPrefsOpen(false)} size="lg" hideHeader>
      <div className="grid h-full min-h-96 grid-cols-1 md:grid-cols-4">
        <nav className="flex flex-col gap-2 border-b border-hairline bg-surface-2 p-3 md:gap-1 md:border-b-0 md:border-r md:p-4">
          <div className="flex items-center justify-between px-2 md:pb-3">
            <span className="text-sm font-semibold text-ink">{t('prefs.title')}</span>
            <button
              type="button"
              onClick={() => setPrefsOpen(false)}
              aria-label={t('common.close')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface hover:text-ink md:hidden"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-row gap-1 overflow-x-auto md:flex-col">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const isActive = section === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={cn(
                    'flex h-9 shrink-0 items-center gap-2 rounded-xl px-3 text-left text-sm whitespace-nowrap transition-colors',
                    isActive ? 'bg-surface text-ink font-medium shadow-soft' : 'text-ink-secondary hover:text-ink',
                  )}
                >
                  <Icon size={16} />
                  <span>{t(item.key)}</span>
                </button>
              )
            })}
          </div>
        </nav>
        <div className="flex min-h-0 flex-col md:col-span-3">
          <div className="hidden h-12 shrink-0 items-center justify-end border-b border-hairline px-4 md:flex">
            <button
              type="button"
              onClick={() => setPrefsOpen(false)}
              aria-label={t('common.close')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-2 hover:text-ink"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div key={section} className="anim-view-in min-h-0 flex-1 overflow-y-auto">
            {section === 'general' && (
              <PrefsGeneralTab
                language={language}
                theme={theme}
                exportFps={data?.prefs.exportFps ?? 30}
                exportDurationSec={data?.prefs.exportDurationSec ?? 6}
                showLogout={authMode === 'session'}
                onLogout={() => { void handleLogout() }}
                onChangeLanguage={(next) => { setLanguage(next); void updatePrefs({ language: next }) }}
                onChangeTheme={(next) => { setTheme(next); void updatePrefs({ theme: next }) }}
                onChangeFps={(exportFps) => void updatePrefs({ exportFps })}
                onChangeDuration={(exportDurationSec) => void updatePrefs({ exportDurationSec })}
              />
            )}
            {section === 'assistant' && <PrefsAssistantTab skills={data?.skills ?? []} providersState={data?.providers ?? 'standalone'} />}
            {section === 'memory' && <PrefsMemoryTab initialNotes={data?.prefs.memoryNotes ?? ''} onSave={(memoryNotes) => updatePrefs({ memoryNotes })} />}
            {section === 'system' && <PrefsSystemTab stats={data?.stats ?? null} />}
          </div>
        </div>
      </div>
    </Modal>
  )
}
