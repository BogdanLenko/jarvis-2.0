import { useEffect, useState, type FC } from 'react'
import { Brain, Cpu, Settings2, ShieldCheck, X } from 'lucide-react'
import { Modal } from '@/components/ui'
import { PrefsGeneralTab } from '@/features/preferences/PrefsGeneralTab'
import { PrefsAssistantTab, PrefsMemoryTab, PrefsSystemTab } from '@/features/preferences/tabs'
import type { IPrefsStats } from '@/features/preferences/tabs/PrefsSystemTab'
import { apiClient, cn, useT, type TTranslationKey } from '@/lib'
import { useWorkspaceStore, type TPrefsSection } from '@/store'

interface IPrefsPayload {
  prefs: { exportFps: number; exportDurationSec: number; defaultProject: string; memoryNotes: string }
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
  const lowPowerMode = useWorkspaceStore((state) => state.lowPowerMode)
  const setLowPowerMode = useWorkspaceStore((state) => state.setLowPowerMode)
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

  return (
    <Modal isOpen={isOpen} title={t('prefs.title')} onClose={() => setPrefsOpen(false)} size="lg" hideHeader>
      <div className="flex flex-col overflow-hidden md:flex-row" style={{ height: 'min(72vh, 580px)' }}>
        <nav className="flex shrink-0 flex-col gap-2 bg-surface-2/50 p-3 md:w-48 md:gap-1 md:p-4">
          <div className="flex items-center justify-between px-2 md:pb-2">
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
                    'flex h-9 shrink-0 items-center gap-2 rounded-xl px-3 text-left text-sm whitespace-nowrap',
                    isActive ? 'bg-surface text-ink font-medium shadow-soft' : 'text-ink-secondary hover:bg-surface/50 hover:text-ink',
                  )}
                >
                  <Icon size={16} />
                  <span>{t(item.key)}</span>
                </button>
              )
            })}
          </div>
        </nav>
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <button
            type="button"
            onClick={() => setPrefsOpen(false)}
            aria-label={t('common.close')}
            className="absolute right-4 top-4 z-10 hidden h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink md:flex"
          >
            <X size={16} aria-hidden="true" />
          </button>
          <div key={section} className="anim-view-in smooth-scroll min-h-0 flex-1 overflow-y-auto md:pr-10">
            {section === 'general' && (
              <PrefsGeneralTab
                lowPowerMode={lowPowerMode}
                exportFps={data?.prefs.exportFps ?? 30}
                exportDurationSec={data?.prefs.exportDurationSec ?? 6}
                onChangeLowPower={setLowPowerMode}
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
