import type { FC } from 'react'
import { NavPill } from '@/components/topbar/NavPill'
import { TopBarActions } from '@/components/topbar/TopBarActions'
import { BoardSwitcherPill } from '@/features/board/controls'

export const TopBar: FC = () => {
  return (
    <header className="relative z-30 flex min-h-14 shrink-0 items-center justify-between gap-2 px-3 pt-2 pb-1.5 md:h-16 md:gap-3 md:px-4 md:py-0">
      <NavPill />
      <div className="hidden md:block"><BoardSwitcherPill /></div>
      <TopBarActions />
    </header>
  )
}
