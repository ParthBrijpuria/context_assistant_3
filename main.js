// %% imports
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
const { spawn } = require('child_process')

// %% local_modules
const { start_file_watcher } = require('./system/file_watcher')

// %% config
const python_executable = 'python'
const indexer_path = path.join(__dirname, 'brain', 'indexer.py')

let main_window = null

// %% window
const create_main_window = () => {
    main_window = new BrowserWindow({
        width: 720,
        height: 420,
        resizable: false,
        backgroundColor: '#0a0a0a',
        webPreferences: {
            preload: path.join(__dirname, 'system', 'preload.js')
        }
    })

    main_window.loadFile(path.join(__dirname, 'app', 'index.html'))
}

// %% python_bridge
const run_semantic_search = (query, reply) => {
    const python_process = spawn(
        python_executable,
        [indexer_path, '--search', query],
        { stdio: ['ignore', 'pipe', 'pipe'] }
    )

    let stdout_buffer = ''
    let stderr_buffer = ''

    python_process.stdout.on('data', (data) => {
        stdout_buffer += data.toString()
    })

    python_process.stderr.on('data', (data) => {
        stderr_buffer += data.toString()
    })

    python_process.on('close', () => {
        if (stderr_buffer) {
            console.error('indexer_error', stderr_buffer.trim())
            reply('search_results', [])
            return
        }

        try {
            const results = JSON.parse(stdout_buffer)
            reply('search_results', results)
        } catch (error) {
            console.error('indexer_parse_failed', error.message)
            reply('search_results', [])
        }
    })

    python_process.on('error', (error) => {
        console.error('python_spawn_failed', error.message)
        reply('search_results', [])
    })
}

// %% ipc
ipcMain.on('search_query', (event, query) => {
    if (!query || !query.trim()) {
        event.reply('search_results', [])
        return
    }

    run_semantic_search(query, event.reply)
})

// %% lifecycle
app.whenReady().then(() => {
    create_main_window()
    start_file_watcher()

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            create_main_window()
        }
    })
})

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit()
    }
})
