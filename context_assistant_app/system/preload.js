// %% imports
const { contextBridge, ipcRenderer } = require('electron')

// %% exposed_api
contextBridge.exposeInMainWorld('electron_api', {
    send_query: (query) => {
        ipcRenderer.send('semantic_search_query', query)
    },

    on_search_results: (callback) => {
        ipcRenderer.on('semantic_search_results', (_event, results) => {
            callback(results)
        })
    }
})
