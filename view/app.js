const { ipcRenderer } = require('electron')

// %% dom_elements
const chat_input = document.getElementById('chat-input')
const chat_history = document.getElementById('chat-history')
const indexing_indicator = document.getElementById('indexing-indicator')
const project_badge = document.getElementById('project-badge')
const project_name = document.getElementById('project-name')
const system_status = document.getElementById('system-status')
const log_console = document.getElementById('log-console')
const toggle_logs_btn = document.getElementById('toggle-logs')

// %% logging
const add_log = (msg, type = 'info') => {
    const el = document.createElement('div')
    const time = new Date().toLocaleTimeString([], { hour12: false })
    el.className = `mb-1 ${type === 'error' ? 'text-red-400' : 'text-gray-400'}`
    el.textContent = `[${time}] ${msg}`
    log_console.appendChild(el)
    log_console.scrollTop = log_console.scrollHeight
}

toggle_logs_btn.addEventListener('click', () => {
    log_console.classList.toggle('hidden')
})

// %% chat_logic
const render_message = (role, text) => {
    const is_user = role === 'user'

    // Clear initial empty state if present
    if (chat_history.querySelector('svg')) {
        chat_history.innerHTML = ''
    }

    const wrapper = document.createElement('div')
    wrapper.className = `flex w-full ${is_user ? 'justify-end' : 'justify-start'}`

    const bubble = document.createElement('div')
    bubble.className = `max-w-[85%] rounded-2xl px-4 py-2 text-sm leading-relaxed ${is_user
        ? 'bg-blue-500 text-white rounded-br-none'
        : 'bg-white/10 text-gray-200 rounded-bl-none border border-white/5'
        }`

    // Simple markdown parsing for code blocks could go here later
    bubble.innerText = text

    wrapper.appendChild(bubble)
    chat_history.appendChild(wrapper)

    // Scroll to bottom
    chat_history.scrollTop = chat_history.scrollHeight
}

chat_input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const query = chat_input.value.trim()
        if (!query) return

        // Render User Message
        render_message('user', query)

        // Send to Backend
        ipcRenderer.send('chat_message', query)

        // Clear input
        chat_input.value = ''

        // Show typing indicator via status (optional, or render a temp loading bubble)
        update_system_status({ text: 'THINKING...', color: 'blue' })
    }
})

// %% ipc_handlers
ipcRenderer.on('chat_response', (event, response) => {
    render_message('assistant', response)
    update_system_status({ text: 'CLOUDBRAIN CONNECTED', color: 'blue' })
})

ipcRenderer.on('indexing_status', (event, is_indexing) => {
    if (is_indexing) {
        indexing_indicator.classList.remove('hidden')
        update_system_status({ text: 'INDEXING...', color: 'yellow' })
    } else {
        setTimeout(() => {
            indexing_indicator.classList.add('hidden')
            update_system_status({ text: 'CLOUDBRAIN CONNECTED', color: 'blue' })
        }, 1000)
    }
})

ipcRenderer.on('project_tag', (event, tag_text) => {
    project_badge.classList.remove('hidden')
    project_badge.classList.add('flex')
    project_name.textContent = tag_text.replace('Project: ', '').toUpperCase()
})

// %% handlers
search_input.addEventListener('input', (e) => {
    handle_search(e.target.value)
})

ipcRenderer.on('search_results', (event, results) => {
    render_results(results)
})

ipcRenderer.on('indexing_status', (event, is_indexing) => {
    set_indexing_status(is_indexing)
})

ipcRenderer.on('project_tag', (event, tag) => {
    update_project_badge(tag)
})

ipcRenderer.on('active_app', (event, app_name) => {
    // "Searching for code context..." vs "Searching for research notes..."
    if (!app_name) return

    if (app_name.includes('code')) {
        search_input.placeholder = "Searching code context (VS Code active)..."
    } else if (app_name.includes('chrome') || app_name.includes('edge')) {
        search_input.placeholder = "Searching research notes (Browser active)..."
    } else {
        search_input.placeholder = `Asking context (${app_name})...`
    }
})

ipcRenderer.on('system_status', (event, status) => {
    update_system_status(status)
    if (status.color === 'red') add_log(status.text, 'error')
    else add_log(status.text)
})
