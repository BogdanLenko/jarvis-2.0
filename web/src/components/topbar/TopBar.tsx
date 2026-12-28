import type { FC } from 'react'
import { NavPill } from '@/components/topbar/NavPill'
import { TopBarActions } from '@/components/topbar/TopBarActions'
import { BoardSwitcherPill } from '@/features/board/controls'

export const TopBar: FC = () => {
  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center justify-between gap-3 px-4">
      <NavPill />
      <BoardSwitcherPill />
      <TopBarActions />
    </header>
  )
}
