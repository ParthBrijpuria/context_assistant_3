const { contextBridge, ipcRenderer } = require('electron');

// Whitelist of allowed IPC channels
const ALLOWED_SEND = [
    'file:import_dialog',
    'file:remove',
    'file:reindex',
    'chat:send',
    'chat:cancel'
];

const ALLOWED_RECEIVE = [
    'file:imported',
    'file:indexed',
    'file:removed',
    'chat:thinking',
    'chat:response',
    'system:status'
];

// Secure API exposed to renderer
contextBridge.exposeInMainWorld('electronAPI', {
    // File operations
    importFiles: () => ipcRenderer.invoke('file:import_dialog', { type: 'file' }),
    importFolder: () => ipcRenderer.invoke('file:import_dialog', { type: 'folder' }),
    removeFile: (file_id) => ipcRenderer.send('file:remove', { file_id }),
    reindexFile: (file_id) => ipcRenderer.send('file:reindex', { file_id }),

    // Chat operations
    sendChat: (message) => ipcRenderer.send('chat:send', { message }),
    cancelChat: () => ipcRenderer.send('chat:cancel'),

    // Event listeners with cleanup
    on: (channel, callback) => {
        if (!ALLOWED_RECEIVE.includes(channel)) {
            throw new Error(`IPC channel "${channel}" is not allowed`);
        }

        const listener = (_, data) => callback(data);
        ipcRenderer.on(channel, listener);

        // Return cleanup function
        return () => ipcRenderer.removeListener(channel, listener);
    },

    // One-time listeners
    once: (channel, callback) => {
        if (!ALLOWED_RECEIVE.includes(channel)) {
            throw new Error(`IPC channel "${channel}" is not allowed`);
        }
        ipcRenderer.once(channel, (_, data) => callback(data));
    }
});
