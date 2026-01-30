// %% imports
const { app, BrowserWindow, ipcMain, globalShortcut } = require('electron')
const path = require('path')
const { spawn, exec } = require('child_process')
const chokidar = require('chokidar')
const fs = require('fs')
const os = require('os')

// %% config
const config_path = path.join(__dirname, 'antigravity.config.json')
let config = { window_width: 800, window_height: 500, frameless: true }

try {
    if (fs.existsSync(config_path)) {
        config = JSON.parse(fs.readFileSync(config_path, 'utf-8'))
    }
} catch (e) {
    console.error('config_load_error', e)
}

const python_executable = 'python' // Or 'python3' depending on environment, sticking to 'python' for Windows usually
const indexer_script = path.join(__dirname, 'brain', 'indexer.py')

let main_window = null
let python_process = null
let shutdown_triggers = []

// %% ollama_logic
const check_ollama_status = (callback) => {
    // 1. Try generic command
    exec('ollama --version', (error, stdout, stderr) => {
        if (!error) {
            console.log('ollama_found_global')
            callback(true)
            return
        }

        // 2. Try default Windows path
        const local_app_data = process.env.LOCALAPPDATA
        const ollama_path = path.join(local_app_data, 'Programs', 'Ollama', 'ollama.exe')

        if (fs.existsSync(ollama_path)) {
            console.log('ollama_found_local', ollama_path)
            global.ollama_cmd = `"${ollama_path}"`
            callback(true)
        } else {
            console.error('ollama_not_found')
            callback(false)
        }
    })
}

const ensure_model_exists = (model_name, callback) => {
    const cmd = global.ollama_cmd || 'ollama'

    exec(`${cmd} list`, (error, stdout, stderr) => {
        if (stdout && stdout.includes(model_name)) {
            console.log('model_found', model_name)
            callback(true)
        } else {
            console.log('pulling_model', model_name)
            if (main_window) main_window.webContents.send('system_status', { text: 'Pulling AI Model...', color: 'yellow' })

            exec(`${cmd} pull ${model_name}`, (err, out, serr) => {
                if (err) {
                    console.error('pull_failed', err)
                    callback(false)
                } else {
                    console.log('pull_success')
                    callback(true)
                }
            })
        }
    })
}

// %% lifecycle_init
const init_system = () => {
    check_ollama_status((has_ollama) => {
        if (!has_ollama) {
            if (main_window) main_window.webContents.send('system_status', { text: 'Ollama Not Found', color: 'red' })
            return
        }

        ensure_model_exists('nomic-embed-text', (has_model) => {
            if (!has_model) {
                if (main_window) main_window.webContents.send('system_status', { text: 'Model Install Failed', color: 'red' })
                return
            }

            if (main_window) main_window.webContents.send('system_status', { text: 'System Ready', color: 'green' })
            start_python_process()
            start_file_watcher()
        })
    })
}

// %% process_manager
const start_python_process = () => {
    python_process = spawn(python_executable, ['-u', indexer_script], {
        stdio: ['pipe', 'pipe', 'pipe']
    })

    let stdout_buffer = ''

    python_process.stdout.on('data', (data) => {
        stdout_buffer += data.toString()
        const lines = stdout_buffer.split('\n')
        stdout_buffer = lines.pop() // Keep the incomplete line in buffer

        for (const line of lines) {
            if (!line.trim()) continue
            try {
                const message = JSON.parse(line)
                handle_python_message(message)
            } catch (e) {
                console.error('python_parse_error', e, line)
            }
        }
    })

    python_process.stderr.on('data', (data) => {
        console.error('python_stderr:', data.toString())
    })

    python_process.on('close', (code) => {
        console.log(`python_process_exited with code ${code}`)
        // Optional: restart logic could go here
    })
}

const send_to_python = (message) => {
    if (python_process && python_process.stdin) {
        const json_str = JSON.stringify(message) + '\n'
        python_process.stdin.write(json_str)
    }
}

const handle_python_message = (message) => {
    if (message.type === 'search_results') {
        if (main_window) {
            main_window.webContents.send('search_results', message.data)

            // RAG Trigger
            if (message.data && message.data.length > 0) {
                const top_result = message.data[0]
                // We need the query. Since we don't persist it, we rely on the flow 
                // where the SEARCH just happened.
                if (global.last_query) {
                    send_to_python({
                        type: 'summarize',
                        query: global.last_query,
                        path: top_result.path
                    })
                }
            }
        }
    } else if (message.type === 'flash_summary') {
        if (main_window) {
            main_window.webContents.send('flash_summary', message.data)
        }
    } else if (message.type === 'indexing_status') {
        // Forward indexing status to UI for the visual pulse
        if (main_window) {
            main_window.webContents.send('indexing_status', message.data)
        }
    } else if (message.type === 'project_tag') {
        if (main_window) {
            main_window.webContents.send('project_tag', message.data)
        }
    }
}

// %% file_watcher
const start_file_watcher = () => {
    const documents_path = path.join(os.homedir(), 'Documents')
    console.log('watching_path', documents_path)

    // We can't watch the WHOLE documents folder efficiently without ignoring a lot, 
    // but per prompt we do this. Chokidar defaults are decent.
    const watcher = chokidar.watch(documents_path, {
        ignored: [
            /(^|[\/\\])\../,
            '**/node_modules/**',
            '**/*.tmp',
            '**/*.log'
        ],
        persistent: true,
        depth: 5 // Safety limit
    })

    const handle_change = (action, file_path) => {
        console.log(`file_${action}`, file_path)
        // Send status update to UI
        if (main_window) main_window.webContents.send('indexing_status', true)

        // Read file content for add/change
        let content = ''
        let mtime = Date.now() / 1000 // Default to now

        if (action !== 'unlink') {
            try {
                content = fs.readFileSync(file_path, 'utf-8')
                const stats = fs.statSync(file_path)
                mtime = stats.mtimeMs / 1000
            } catch (e) {
                console.error('read_file_error', e)
                return
            }
        }

        send_to_python({
            type: 'file_change',
            action: action,
            path: file_path,
            content: content,
            timestamp: mtime
        })

        // Simple timeout to "simulate" end of indexing for UI pulse if python doesn't send explicit done
        // Real implementation would wait for Python confirmation, but for now we rely on Python sending status back
    }

    watcher
        .on('add', path => handle_change('add', path))
        .on('change', path => handle_change('change', path))
        .on('unlink', path => handle_change('unlink', path))
}

// %% window_management
const create_window = () => {
    main_window = new BrowserWindow({
        width: config.window_width,
        height: config.window_height,
        frame: !config.frameless,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false // For simple prototyping as requested in "Hackathon" style
        },
        backgroundColor: '#00000000', // Transparent bg for glassmorphism if needed
        transparent: true
    })

    main_window.loadFile(path.join(__dirname, 'view', 'index.html'))
    // main_window.webContents.openDevTools() // For debugging
}


// %% active_window_logic
let current_app_context = ''

const poll_active_window = () => {
    const ps_script = `
      try {
        $code = @"
    using System;
    using System.Runtime.InteropServices;
    public class Win32 {
        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll", SetLastError=true)]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    }
"@
        Add-Type $code -ErrorAction SilentlyContinue
        $hwnd = [Win32]::GetForegroundWindow()
        $pid = 0
        [Win32]::GetWindowThreadProcessId($hwnd, [ref] $pid)
        (Get-Process -Id $pid).ProcessName
      } catch { "unknown" }
    `

    exec(`powershell -Command "${ps_script.replace(/\n/g, ';')}"`, (err, stdout, stderr) => {
        if (!err && stdout.trim()) {
            const app = stdout.trim().toLowerCase()
            current_app_context = app
            // Send to UI
            if (main_window) main_window.webContents.send('active_app', app)
        }
    })
}

// %% ipc
ipcMain.on('search_query', (event, query) => {
    global.last_query = query
    send_to_python({
        type: 'search',
        query: query,
        active_app: current_app_context
    })
})

// %% main
app.whenReady().then(() => {
    create_window()

    // Register Hotkey
    globalShortcut.register('Alt+Space', () => {
        if (main_window) {
            if (main_window.isVisible()) {
                main_window.hide()
            } else {
                main_window.show()
                main_window.focus()
            }
        }
    })

    // Start Polling Loop
    setInterval(poll_active_window, 5000)

    // Defer system start until window is ready to receive status updates
    main_window.once('ready-to-show', () => {
        main_window.show()
    })

    // Start the heavy lifting
    init_system()

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) create_window()
    })
})

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        // Kill python process before quitting
        if (python_process) python_process.kill()
        app.quit()
    }
})
