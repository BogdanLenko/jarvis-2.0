import type { FC } from 'react'
import { TopBar } from '@/components/topbar'
import { ToastHost } from '@/components/ui'
import { BoardView } from '@/features/board'
import { DashboardView } from '@/features/dashboard'
import { FilesModal } from '@/features/files'
import { LabView } from '@/features/lab'
import { PreferencesModal } from '@/features/preferences'
import { StudyView } from '@/features/study'
import { useHubSync } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum } from '@/store'

export const WorkspaceShell: FC = () => {
  useHubSync()
  const activeTab = useWorkspaceStore((state) => state.activeTab)

  return (
    <div className="safe-pt flex h-full w-full flex-col overflow-hidden bg-bg text-ink">
      <TopBar />
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div key={activeTab} className="anim-view-in flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeTab === WorkspaceTabEnum.Lab && <LabView />}
          {activeTab === WorkspaceTabEnum.Board && <BoardView />}
          {activeTab === WorkspaceTabEnum.Study && <StudyView />}
          {activeTab === WorkspaceTabEnum.Dashboard && <DashboardView />}
        </div>
      </main>
      <FilesModal />
      <PreferencesModal />
      <ToastHost />
    </div>
  )
}
