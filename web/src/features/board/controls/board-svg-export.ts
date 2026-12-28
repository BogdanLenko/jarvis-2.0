import { apiClient } from '@/lib'

interface IFormulaSvgResponse {
  ok: boolean
  fileName: string
  svg: string
  sent: boolean
}

export async function exportFormulaSvg(latex: string, title: string): Promise<{ sent: boolean; fileName: string }> {
  const res = await apiClient.post<IFormulaSvgResponse>('/api/boards/formula-svg', {
    latex,
    title,
    sendToTelegram: true,
  })
  if (!res.sent) {
    const blob = new Blob([res.svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = res.fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }
  return { sent: res.sent, fileName: res.fileName }
}
