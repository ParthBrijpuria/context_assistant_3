const { ipcRenderer } = require('electron')

// %% dom_elements
const search_input = document.getElementById('search-input')
const results_container = document.getElementById('results-container')
const indexing_indicator = document.getElementById('indexing-indicator')
const project_badge = document.getElementById('project-badge')
const project_name = document.getElementById('project-name')
const system_status = document.getElementById('system-status')
const ai_insight_box = document.getElementById('ai-insight-box')
const ai_insight_text = document.getElementById('ai-insight-text')

// %% util
const debounce = (func, wait) => {
    let timeout
    return (...args) => {
        clearTimeout(timeout)
        timeout = setTimeout(() => func.apply(this, args), wait)
    }
}

const update_system_status = (status) => {
    // status: { text: "Ready", color: "green" }
    system_status.textContent = status.text.toUpperCase()

    // Reset colors
    system_status.classList.remove('text-green-400', 'text-red-400', 'text-yellow-400', 'text-white/20')

    if (status.color === 'green') system_status.classList.add('text-green-400')
    else if (status.color === 'red') system_status.classList.add('text-red-400')
    else if (status.color === 'yellow') system_status.classList.add('text-yellow-400')
    else system_status.classList.add('text-white/20')
}

// %% update_ui
const render_results = (results) => {
    results_container.innerHTML = ''

    if (!results || results.length === 0) {
        if (search_input.value.trim().length > 0) {
            results_container.innerHTML = `
                <div class="p-4 text-center text-white/40 text-sm">
                    No results found.
                </div>`
        } else {
            results_container.innerHTML = `
                <div class="h-full flex flex-col items-center justify-center text-white/30 select-none">
                     <p class="text-sm">Start typing to search local files...</p>
                </div>`
        }
        return
    }

    results.forEach(result => {
        const el = document.createElement('div')
        el.className = 'p-3 hover:bg-white/5 rounded-lg border border-transparent hover:border-white/10 transition-all cursor-default mb-1 group'

        const path_short = result.path.split(/[/\\]/).pop() // Just filename

        el.innerHTML = `
            <div class="flex items-center justify-between mb-1">
                <span class="text-xs font-semibold text-blue-400 font-mono">${path_short}</span>
                <span class="text-[10px] text-white/20 opacity-0 group-hover:opacity-100 transition-opacity truncate max-w-[150px]">${result.path}</span>
            </div>
            <p class="text-sm text-gray-300 line-clamp-2 leading-relaxed">${escape_html(result.content)}</p>
        `
        results_container.appendChild(el)
    })
}

const escape_html = (str) => {
    if (!str) return ''
    return str.replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;")
}

const set_indexing_status = (is_indexing) => {
    if (is_indexing) {
        indexing_indicator.classList.remove('hidden')
    } else {
        indexing_indicator.classList.add('hidden')
    }
}

const update_project_badge = (tag) => {
    project_badge.classList.remove('hidden')
    // tag comes as "Project: Name"
    const name = tag.replace('Project:', '').trim()
    project_name.textContent = name.toUpperCase()
}

// %% logic
const handle_search = debounce((text) => {
    ipcRenderer.send('search_query', text)
}, 200)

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
})
