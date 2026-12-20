import { expect, it, vi } from 'vitest'

const desktop = vi.hoisted(() => ({
  confirm: vi.fn(),
  events: new Map<string, (event: { preventDefault: () => void }) => void>()
}))
vi.mock('electron', () => ({
  app: { requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(), on: vi.fn(), getPath: () => '.' },
  dialog: { showMessageBoxSync: desktop.confirm },
  BrowserWindow: class {
    on = vi.fn()
    loadFile = vi.fn()
    webContents = { setWindowOpenHandler: vi.fn(), on: desktop.events.set.bind(desktop.events) }
  }
}))
vi.mock('@electron-toolkit/utils', () => ({ electronApp: { setAppUserModelId: vi.fn() }, is: { dev: false } }))
vi.mock('../src/main/ipc-handlers', () => ({ registerIpcHandlers: vi.fn() }))
vi.mock('../src/main/storage', () => ({ cleanTempFiles: vi.fn() }))

it('04 menahan penutupan kecuali operator memilih keluar tanpa menyimpan', async () => {
  await import('../src/main/index')
  const unload = desktop.events.get('will-prevent-unload')
  expect(unload).toBeDefined()
  const event = { preventDefault: vi.fn() }
  desktop.confirm.mockReturnValueOnce(0).mockReturnValueOnce(1)
  unload!(event)
  expect(event.preventDefault).not.toHaveBeenCalled()
  expect(desktop.confirm).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ cancelId: 0, defaultId: 0 }))
  unload!(event)
  expect(event.preventDefault).toHaveBeenCalledOnce()
})
