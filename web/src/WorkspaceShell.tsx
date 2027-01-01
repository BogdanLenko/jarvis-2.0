import { useEffect, type FC } from 'react'
import { TopBar } from '@/components/topbar'
import { ToastHost } from '@/components/ui'
import { BoardView } from '@/features/board'
import { DashboardView } from '@/features/dashboard'
import { FilesModal } from '@/features/files'
import { LabView } from '@/features/lab'
import { PreferencesModal } from '@/features/preferences'
import { StudyView } from '@/features/study'
import { cn, installSmoothWheelScroll, useHubSync } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum } from '@/store'

export const WorkspaceShell: FC = () => {
  useHubSync()
  useEffect(() => installSmoothWheelScroll(), [])
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const isLabActive = activeTab === WorkspaceTabEnum.Lab

  return (
    <div className="safe-pt flex h-full w-full flex-col overflow-hidden bg-bg text-ink">
      <TopBar />
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className={cn('min-h-0 flex-1 flex-col overflow-hidden', isLabActive ? 'flex' : 'hidden')}>
          <LabView isVisible={isLabActive} />
        </div>
        {!isLabActive && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {activeTab === WorkspaceTabEnum.Board && <BoardView />}
            {activeTab === WorkspaceTabEnum.Study && <StudyView />}
            {activeTab === WorkspaceTabEnum.Dashboard && <DashboardView />}
          </div>
        )}
      </main>
      <FilesModal />
      <PreferencesModal />
      <ToastHost />
    </div>
  )
}
