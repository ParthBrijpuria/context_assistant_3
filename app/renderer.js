// %% dom_refs
const search_input = document.getElementById('search_input')
const results_container = document.getElementById('results_container')

// %% helpers
const clear_results = () => {
    results_container.innerHTML = ''
}

const render_results = (results) => {
    clear_results()

    if (!results || results.length === 0) {
        return
    }

    results.forEach((item) => {
        const result_row = document.createElement('div')

        result_row.className = `
            px-4
            py-3
            rounded-lg
            bg-white/5
            backdrop-blur-xl
            border
            border-white/10
            flex
            justify-between
            items-center
        `

        result_row.innerHTML = `
            <span class="truncate">${item.file_path}</span>
            <span class="text-neutral-400 ml-4">${item.score.toFixed(3)}</span>
        `

        results_container.appendChild(result_row)
    })
}

// %% events
search_input.addEventListener('input', (event) => {
    const query = event.target.value.trim()

    if (!query) {
        clear_results()
        return
    }

    window.electron_api.send_query(query)
})

// %% ipc_listener
window.electron_api.on_search_results((results) => {
    render_results(results)
})
