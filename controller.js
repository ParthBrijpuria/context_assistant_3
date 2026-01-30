// %% imports
require('dotenv').config()
const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('path')
const { spawn } = require('child_process')
const fs = require('fs')
const crypto = require('crypto')

// %% config
app.disableHardwareAcceleration()

const python_executable = 'python'
const indexer_script = path.join(__dirname, 'brain', 'indexer.py')

let main_window = null
let python_process = null

// Permission tracking
const granted_permissions = new Map() // file_id -> {path, type, granted_at}

// %% groq_config
// Load API key from environment variable
const GROQ_API_KEY = process.env.GROQ_API_KEY || ''
if (!GROQ_API_KEY) {
    console.warn('WARNING: GROQ_API_KEY not set. Please set it in your environment.')
}

// %% window_manager
function createWindow() {
    main_window = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1000,
        minHeight: 600,
        frame: false,
        backgroundColor: '#000000',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false
        }
    })

    // Load React app (development or production)
    if (process.env.NODE_ENV === 'development') {
        main_window.loadURL('http://localhost:3000')
    } else {
        main_window.loadFile(path.join(__dirname, 'dist', 'index.html'))
    }

    main_window.on('closed', () => {
        main_window = null
    })
}

// %% python_process_manager
function start_python_process() {
    python_process = spawn(python_executable, ['-u', indexer_script], {
        stdio: ['pipe', 'pipe', 'pipe']
    })

    let stdout_buffer = ''

    python_process.stdout.on('data', (data) => {
        stdout_buffer += data.toString()
        const lines = stdout_buffer.split('\n')
        stdout_buffer = lines.pop() || ''

        lines.forEach(line => {
            if (!line.trim()) return

            try {
                const message = JSON.parse(line)
                console.log('[Python] Received message:', message.type, JSON.stringify(message).substring(0, 100))

                // Forward Python messages to renderer
                if (message.type === 'chat_response') {
                    console.log('[Main] Forwarding chat response to renderer')
                    main_window?.webContents.send('chat:response', {
                        message: message.data,
                        timestamp: Date.now()
                    })
                } else if (message.type === 'chat_cancelled') {
                    console.log('[Main] Chat cancelled by Python')
                    main_window?.webContents.send('chat:thinking', { status: false })
                } else if (message.type === 'file_indexed') {
                    main_window?.webContents.send('file:indexed', message.data)
                } else if (message.type === 'error') {
                    console.log('[Main] Received error from Python:', message.data)
                    main_window?.webContents.send('chat:thinking', { status: false })
                    main_window?.webContents.send('chat:response', {
                        message: {
                            answer: `I encountered an internal error: ${message.data.message}`,
                            sources: []
                        },
                        timestamp: Date.now()
                    })
                }
            } catch (e) {
                console.log('[Python Output]:', line)
            }
        })
    })

    python_process.stderr.on('data', (data) => {
        const error = data.toString()
        console.error('[Python Stderr]:', error) // Log everything
        if (error.includes('gen_error:') || error.includes('chat_error:')) {
            // Can add specific logic here if needed
        }
    })

    python_process.on('close', (code) => {
        console.log(`Python process exited with code ${code}`)
        python_process = null
    })
}

function send_to_python(message) {
    if (python_process && python_process.stdin.writable) {
        python_process.stdin.write(JSON.stringify(message) + '\n')
    }
}

// %% ipc_handlers

// File import dialog
ipcMain.handle('file:import_dialog', async (event, { type }) => {
    const result = await dialog.showOpenDialog(main_window, {
        properties: type === 'folder'
            ? ['openDirectory']
            : ['openFile', 'multiSelections'],
        title: `Select ${type === 'folder' ? 'Folder' : 'Files'} to Import`
    })

    if (result.canceled) return null

    const imported_files = []

    for (const file_path of result.filePaths) {
        const file_id = crypto.randomUUID()
        const file_name = path.basename(file_path)

        // Track permission
        granted_permissions.set(file_id, {
            path: file_path,
            type,
            granted_at: Date.now()
        })

        // Send to Python for indexing
        send_to_python({
            type: 'file_add',
            file_id,
            path: file_path,
            timestamp: Date.now()
        })

        imported_files.push({
            id: file_id,
            name: file_name,
            path: file_path,
            type,
            indexed_at: Date.now(),
            status: 'indexing'
        })
    }

    // Notify renderer
    event.sender.send('file:imported', imported_files)
    return imported_files
})

// File removal
ipcMain.on('file:remove', (event, { file_id }) => {
    const permission = granted_permissions.get(file_id)
    if (!permission) return

    // Tell Python to remove from index
    send_to_python({
        type: 'file_remove',
        file_id
    })

    // Revoke permission
    granted_permissions.delete(file_id)

    event.sender.send('file:removed', { file_id })
})

// File re-index
ipcMain.on('file:reindex', (event, { file_id }) => {
    const permission = granted_permissions.get(file_id)
    if (!permission) return

    // Tell Python to re-index
    send_to_python({
        type: 'file_reindex',
        file_id,
        path: permission.path,
        timestamp: Date.now()
    })
})

// Chat message
// Chat message
ipcMain.on('chat:send', (event, { message }) => {
    console.log('[Main] Received chat message:', message)

    // Notify thinking state
    event.sender.send('chat:thinking', { status: true })

    // Send to Python
    send_to_python({
        type: 'chat',
        query: message,
        active_app: ''
    })
})

// Chat cancellation
ipcMain.on('chat:cancel', (event) => {
    console.log('[Main] Sending chat:cancel to Python')
    send_to_python({ type: 'chat_cancel' })
    // Immediately stop thinking state in UI
    event.sender.send('chat:thinking', { status: false })
})

// %% app_lifecycle
app.whenReady().then(() => {
    createWindow()
    start_python_process()

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow()
        }
    })
})

app.on('window-all-closed', () => {
    // Clean up Python process
    if (python_process) {
        python_process.kill()
    }

    if (process.platform !== 'darwin') {
        app.quit()
    }
})

app.on('will-quit', () => {
    if (python_process) {
        python_process.kill()
    }
})
